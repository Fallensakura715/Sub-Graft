import { computed, ref, toRaw } from "vue";
import { resolveLocale, tx } from "../../shared/i18n.js";
import { BUILTIN_TEMPLATE_NAMES, CLIENTS, clone, embedsSubscriptionNodes, publicTemplate, SUBSCRIPTION_MANUAL_ID, usesRemoteSubscriptions } from "../../shared/model.js";
import { createTokenManager, createTokenRegistry, validToken } from "./publication-tokens.js";
import { download } from "../../utils/backup.js";
import { buildImportUrl } from "../../utils/subscriptions.js";
import { hasActiveBackend, resolveApiBase, turnstileEnabled, turnstileUnavailableText } from "../../utils/api.js";
import { hydratePublishedSources, mergeSubscriptionNodes, subscriptionNodes, snapshotNodes } from "./subscriptions.js";

const HEALTH_TTL_MS = 5 * 60 * 1000;
const SYNC_THROTTLE_MS = 30 * 1000;
const BATCH_PUBLISH_CONCURRENCY = 3;
function isManualNode(node) {
  const raw = toRaw(node);
  const ids = raw?._subIds || (raw?._subId ? [raw._subId] : []);
  return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID);
}

function writeCanonical(value, out) {
  if (value === null || typeof value !== "object") {
    out.push(JSON.stringify(value));
    return;
  }
  const raw = toRaw(value);
  if (typeof raw.toJSON === "function") {
    writeCanonical(raw.toJSON(), out);
    return;
  }
  if (Array.isArray(raw)) {
    out.push("[");
    for (let i = 0; i < raw.length; i++) {
      if (i > 0) out.push(",");
      const item = raw[i];
      if (item === undefined || typeof item === "function" || typeof item === "symbol") {
        out.push("null");
      } else {
        writeCanonical(item, out);
      }
    }
    out.push("]");
    return;
  }
  const keys = Object.keys(raw).sort();
  out.push("{");
  let first = true;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const val = raw[key];
    if (val === undefined || typeof val === "function" || typeof val === "symbol") continue;
    if (!first) out.push(",");
    first = false;
    out.push(JSON.stringify(key), ":");
    writeCanonical(val, out);
  }
  out.push("}");
}

function signature(value) {
  if (value === undefined || typeof value === "function" || typeof value === "symbol") return undefined;
  const out = [];
  writeCanonical(value, out);
  return out.join("");
}

function publicationVersion({ client, config, sources }) {
  const cleanNode = (node) => {
    const raw = toRaw(node);
    if (!raw || typeof raw !== "object") return raw;
    const { _subId, _subIds, ...clean } = raw;
    return clean;
  };
  const rawConfig = toRaw(config);
  return signature({
    client,
    config: {
      ...rawConfig,
      inlineNodes: Boolean(rawConfig.inlineNodes),
      excludeSubscriptionNodes: Boolean(rawConfig.excludeSubscriptionNodes),
      nodes: rawConfig.nodes?.map(cleanNode),
    },
    sources: (toRaw(sources) || []).map((source) => {
      const raw = toRaw(source);
      return { ...raw, nodes: raw.nodes?.map(cleanNode) };
    }),
  });
}

export function createPublicationController({
  state, cfg, prefs, locale, t, api, toast, openModal, closeModal, switchClient, save,
  markClientHydrated, isClientUnhydrated, compilePublishArtifact, ensureSubscriptionNodes, hasUncachedSubscriptionSources,
  replaceBaseline, flushHistory, scheduleCompile,
}) {
  const currentLocale = () => locale?.value ?? resolveLocale(state?.project?.preferences?.locale);
  const tr = (zh, en) => (t ? t(zh, en) : tx(zh, en, currentLocale()));
  const tokens = createTokenRegistry({ state, tr, toast });
  const {
    registry, pendingRegistry, updateRegistry, retryRegistrySave, reloadPublicationRecords,
    warnRegistry, backendPublicationKeys, rememberWorkspace, saveRecord, workspaceKey,
    headers, prepareToken, confirmToken,
  } = tokens;
  const health = new Map();
  const verifications = ref(new Map());
  const verificationTimers = new Map();
  const pendingChallenges = new Map();
  const versions = ref(new Map());
  const lastSyncedAt = new Map();
  const lastWorkspaceSyncedAt = new Map();
  // Only advance the write precondition when this device adopts the content.
  // A cached registry entry or a rotated URL alone is not an editing baseline.
  const draftVersions = new Map();
  function rememberDraft(key, { version, revision }) {
    if (version !== undefined || revision) draftVersions.set(key, { version, revision });
    else draftVersions.delete(key);
  }
  const syncing = ref(false);
  const batchPublishing = ref(false);
  let latestSync = 0;
  let activeSync = null;
  const storageDrafts = new Map();

  function invalidateInFlightSync() {
    latestSync++;
    activeSync = null;
    syncing.value = false;
  }

  const versionKey = (client = state.project.client, base = state.project.backend) =>
    JSON.stringify([state.project.publicationScope, client, resolveApiBase(base)]);
  const scopeBackendKey = (base = state.project.backend) =>
    JSON.stringify([state.project.publicationScope, resolveApiBase(base)]);
  const key = computed(() => versionKey());
  function recordKey(client = state.project.client, base = state.project.backend) {
    const resolved = resolveApiBase(base);
    const shared = JSON.stringify([client, resolved]);
    if (registry.value[shared]) return shared;
    const scoped = JSON.stringify([state.project.publicationScope, client, resolved]);
    if (registry.value[scoped]) return scoped;
    return Object.keys(registry.value).find((entry) => {
      try {
        const parts = JSON.parse(entry);
        return Array.isArray(parts) && parts.length === 3 && parts[1] === client && parts[2] === resolved;
      } catch {
        return false;
      }
    }) || shared;
  }

  const workspaceToken = computed(() => (hasActiveBackend(state.project.backend) ? registry.value[workspaceKey()]?.managementToken || "" : ""));
  function publicationFor(client = state.project.client) {
    if (!hasActiveBackend(state.project.backend)) return undefined;
    const publication = registry.value[recordKey(client)];
    if (!workspaceToken.value || publication?.managementToken === workspaceToken.value) return publication;
  }
  const record = computed(() => publicationFor());
  const publishedClients = computed(() => Object.entries(CLIENTS).flatMap(([client, { name }]) => {
    const published = publicationFor(client);
    return published && !published.stale ? [[client, name]] : [];
  }));
  const savedSyncPublication = computed(() => {
    if (!hasActiveBackend(state.project.backend)) return undefined;
    if (workspaceToken.value) return { managementToken: workspaceToken.value };
    const clientsByKey = new Map(Object.keys(CLIENTS).map((client) => [recordKey(client), client]));
    const saved = Object.entries(registry.value).findLast(([entry, publication]) =>
      clientsByKey.has(entry) && validToken(publication?.managementToken));
    if (saved) return { client: clientsByKey.get(saved[0]), managementToken: saved[1].managementToken };
  });
  const pullUrl = computed(() => record.value?.url || "");
  const storedBackend = computed(() => prefs.value.backends.find(({ url }) => url === state.project.backend));

  function getBackendStorageDraft(backend, mode = backend?.storage) {
    const draft = storageDrafts.get(backend?.id);
    return draft && draft.url === backend.url && draft.mode === mode ? { ...draft.fields } : {};
  }

  function setBackendStorageDraft(backend, fields = {}) {
    if (backend.storage === "default" || !Object.values(fields).some(Boolean)) {
      storageDrafts.delete(backend.id);
    } else {
      storageDrafts.set(backend.id, { url: backend.url, mode: backend.storage, fields: { ...fields } });
    }
  }

  function hasVerification(base = state.project.backend) {
    const cacheKey = resolveApiBase(base);
    return (verifications.value.get(cacheKey)?.expires || 0) > Date.now();
  }

  async function backendApi(path, data, requestHeaders, base = state.project.backend) {
    if (!hasActiveBackend(base)) throw Error(tr("尚未配置发布后端，请先添加自定义后端地址", "No publishing backend configured. Please add a custom backend URL first."));
    if (!["/api/source", "/api/publish", "/api/storage/test", "/api/verify"].includes(path) || requestHeaders?.["X-SubGraft-Management"]) {
      return api(path, data, { base, headers: requestHeaders });
    }
    const cacheKey = resolveApiBase(base);
    const verification = !data.challenge && hasVerification(cacheKey) ? verifications.value.get(cacheKey).token : undefined;
    try {
      const result = await api(path, { ...data, verification }, { base, headers: { ...headers(), ...requestHeaders } });
      if (result.verification) {
        const { token, expires } = result.verification;
        verifications.value.set(cacheKey, { token, expires });
        clearTimeout(verificationTimers.get(cacheKey));
        const timer = setTimeout(() => {
          if (verificationTimers.get(cacheKey) === timer) verificationTimers.delete(cacheKey);
          if (verifications.value.get(cacheKey)?.token === token) verifications.value.delete(cacheKey);
        }, Math.max(0, expires - Date.now()));
        timer?.unref?.();
        verificationTimers.set(cacheKey, timer);
      }
      return result;
    } catch (error) {
      if (verification && error.status === 403) {
        clearTimeout(verificationTimers.get(cacheKey));
        verificationTimers.delete(cacheKey);
        verifications.value.delete(cacheKey);
      }
      throw error;
    }
  }

  async function backendInfo(base = state.project.backend, fresh = false) {
    if (!hasActiveBackend(base)) throw Error(tr("尚未配置发布后端，请先添加自定义后端地址", "No publishing backend configured. Please add a custom backend URL first."));
    const cacheKey = resolveApiBase(base);
    const cached = health.get(cacheKey);
    if (cached?.pending) return cached.promise;
    if (!cached || fresh || Date.now() >= cached.expiresAt) {
      const entry = { pending: true, expiresAt: 0, promise: null };
      entry.promise = backendApi("/api/health", undefined, undefined, base)
        .then((info) => {
          if (!info.ok || info.version !== 2) throw Error(tr("此地址未运行兼容的 SubGraft 后端", "This URL is not running a compatible SubGraft backend"));
          entry.pending = false;
          entry.expiresAt = Date.now() + HEALTH_TTL_MS;
          return info;
        })
        .catch((error) => {
          if (health.get(cacheKey) === entry) health.delete(cacheKey);
          throw error;
        });
      health.set(cacheKey, entry);
    }
    return health.get(cacheKey).promise;
  }

  function requiredSiteKey(info, base = state.project.backend) {
    if (!info.turnstileSiteKey || hasVerification(base)) return "";
    if (!turnstileEnabled) throw Error(turnstileUnavailableText(currentLocale()));
    return info.turnstileSiteKey;
  }

  async function getChallenge(base = state.project.backend) {
    const cacheKey = resolveApiBase(base);
    const existing = pendingChallenges.get(cacheKey);
    if (existing) return existing;
    const task = (async () => {
      const siteKey = requiredSiteKey(await backendInfo(base), base);
      if (!siteKey) return undefined;
      const previous = { ...state.modal };
      return new Promise((resolve, reject) => {
        const restore = () => previous.open ? openModal(previous.kind, previous.title, previous.props) : closeModal();
        openModal("turnstile", tr("人机验证", "Human Verification"), {
          siteKey,
          complete: (value) => { restore(); resolve(value); },
          cancel: () => { restore(); reject(Error(tr("已取消人机验证", "Verification canceled"))); },
        });
      });
    })().finally(() => {
      if (pendingChallenges.get(cacheKey) === task) pendingChallenges.delete(cacheKey);
    });
    pendingChallenges.set(cacheKey, task);
    return task;
  }

  function configPayload({ includeSourceNodes = true, client = state.project.client } = {}) {
    const rawSubs = (toRaw(state.project.subscriptions) || []).map((s) => toRaw(s));
    const rawClient = toRaw(state.project.clients[client]);
    const embedSourceNodes = includeSourceNodes && !usesRemoteSubscriptions(client, rawClient);
    const sources = rawSubs
      .filter((source) => source.url)
      .map(({ id, name, url, nodesByClient }) => {
        const nodes = embedSourceNodes ? toRaw(nodesByClient?.[client]) : undefined;
        return { id, name, url, ...(nodes !== undefined && { nodes }) };
      });
    const urlLessSubIds = new Set(rawSubs.filter((source) => !source.url).map((source) => source.id));
    const filteredNodes = (toRaw(rawClient.nodes) || []).filter((rawNode) => {
      const node = toRaw(rawNode);
      const ids = node?._subIds || (node?._subId ? [node._subId] : []);
      return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.some((id) => urlLessSubIds.has(id));
    });
    const { nodes: _ignoredNodes, ...restConfig } = rawClient;
    const config = clone(restConfig);
    config.nodes = clone(filteredNodes);
    config.nodeWarnings = [];
    return { client, config, sources };
  }

  // Never include refreshed live nodes or usage statistics in edit tracking.
  // Shared subscription edits need one owner; manual/override edits are per client.
  const sourceBaselines = new Map();
  const emptySources = signature({ manual: [], order: [], overrides: [] });

  function sourceListSignature() {
    return signature(state.project.subscriptions.map(({ id, name, url }) => [id, name, url || ""]));
  }

  function clientNodesSignature(client) {
    const config = toRaw(state.project.clients[client]);
    return signature({
      manual: config.nodes?.filter(isManualNode) || [],
      order: config.nodeOrder || [],
      overrides: state.project.subscriptions.flatMap(({ id, nodesByClient }) =>
        Array.isArray(nodesByClient?.[client]) ? [[id, nodesByClient[client]]] : []),
    });
  }

  function captureSources(client) {
    const ids = client ? [client] : Object.keys(CLIENTS);
    return {
      scope: scopeBackendKey(),
      sources: sourceListSignature(),
      clients: ids.map((id) => [id, clientNodesSignature(id)]),
    };
  }

  function rememberSourceBaseline({ scope, sources, clients }) {
    const baseline = sourceBaselines.get(scope) || { clients: new Map() };
    baseline.sources = sources;
    for (const [id, signature] of clients) baseline.clients.set(id, signature);
    sourceBaselines.set(scope, baseline);
  }

  function recomputeSourceEdits() {
    const baseline = sourceBaselines.get(scopeBackendKey());
    state.editedSources.clear();
    if ((baseline?.sources ?? "[]") !== sourceListSignature()) state.editedSources.add(state.project.client);
    for (const client of Object.keys(CLIENTS)) {
      if ((baseline?.clients.get(client) ?? emptySources) !== clientNodesSignature(client)) state.editedSources.add(client);
    }
  }

  rememberSourceBaseline(captureSources());

  function hasPendingEditorEdits() {
    return Boolean(
      state.previewEdited ||
      state.editorDirty ||
      (state.sectionEditMode && state.sectionDraft !== state.sectionBaseline),
    );
  }

  function hasUnpublishedChangesFor(client = state.project.client) {
    const pub = publicationFor(client);
    if (!pub || pub.stale) return false;
    const clientVersionKey = versionKey(client);
    if (versions.value.get(clientVersionKey) !== publicationVersion(configPayload({ client }))) {
      return true;
    }
    return client === state.project.client && hasPendingEditorEdits();
  }

  const currentVersion = computed(() => {
    void state.configRevision;
    void key.value;
    return record.value ? publicationVersion(configPayload()) : "";
  });
  const hasUnpublishedChanges = computed(() => Boolean(record.value && !record.value.stale &&
    (versions.value.get(key.value) !== currentVersion.value || hasPendingEditorEdits())));

  const updatablePublishedClients = computed(() => {
    void state.configRevision;
    void state.project.backend;
    void state.project.publicationScope;
    void state.project.client;
    void state.previewEdited;
    void state.editorDirty;
    void state.sectionEditMode;
    void state.sectionDraft;
    void state.sectionBaseline;
    void versions.value.size;
    return publishedClients.value.filter(([client]) => {
      const pub = publicationFor(client);
      return hasUnpublishedChangesFor(client) || !pub?.url;
    });
  });

  async function publishConfig(storage, challenge, { asNew = false, client: targetClient = state.project.client, silent = false } = {}) {
    if (hasPendingEditorEdits()) {
      throw Error(tr("请先保存各配置段的编辑。整篇预览修改可下载为文件", "Please save section edits first. Full preview edits can be downloaded as a file."));
    }
    if (asNew) tokens.requireSavedRegistry();
    if (!Object.hasOwn(CLIENTS, targetClient)) throw Error(tr("未知客户端", "Unknown client"));
    reloadPublicationRecords();
    const base = state.project.backend;
    const startScopeBackend = scopeBackendKey(base);
    const targetVersionKey = versionKey(targetClient, base);
    const registryKeyForClient = recordKey(targetClient, base);
    const current = publicationFor(targetClient);
    const old = !asNew && !current?.stale && validToken(current?.managementToken) ? current : undefined;
    const expectedRevision = old ? draftVersions.get(targetVersionKey)?.revision ?? null : null;
    const artifact = compilePublishArtifact
      ? await compilePublishArtifact(targetClient)
      : null;
    if (scopeBackendKey() !== startScopeBackend) throw Error(tr("当前项目或后端已切换", "The active project or backend has changed"));
    const payload = configPayload({ client: targetClient });
    const submittedSources = captureSources(targetClient);
    const submittedRevision = state.configRevision;
    const pendingKey = workspaceKey(base);
    let management = workspaceToken.value || old?.managementToken;
    if (!management && !asNew) {
      const saved = savedSyncPublication.value?.managementToken;
      const workspace = saved && await openWorkspace(saved, base, true);
      if (workspace) {
        rememberWorkspace(saved, base, workspace.importedTokens);
        management = saved;
      }
    }
    if (scopeBackendKey() !== startScopeBackend) throw Error(tr("当前项目或后端已切换", "The active project or backend has changed"));
    const newManagementToken = management ? undefined : prepareToken(pendingKey);
    const payloadText = publicationVersion(payload);
    const sourceIds = state.project.subscriptions.map(({ id }) => id);
    const stats = new Map(state.project.subscriptions.map(({ id, info, updatedAt }) => [id, { info, updatedAt }]));
    const sources = payload.sources.map((source) => ({ ...source, ...stats.get(source.id) }));
    const submit = (revision) => backendApi("/api/publish", {
      ...payload, sources, ...(artifact ? { artifact } : {}), storage, challenge, sourceIds, newManagementToken,
      ...(management && { expectedRevision: revision }),
    }, headers(management), base);
    let result;
    try {
      result = await submit(expectedRevision);
    } catch (error) {
      if (error.code !== "PUBLICATION_CONFLICT" || !management) throw error;
      const conflict = Object.assign(Error(tr(
        "远端配置已变化，已保留本地修改。请单独更新此客户端以处理冲突。",
        "The remote config changed. Local edits were kept. Update this client individually to resolve the conflict.",
      )), { status: 409, code: error.code });
      // Never overwrite on a batch update or retry blindly. Even explicit
      // replacement is conditional on the revision inspected before confirming.
      if (silent || !globalThis.confirm || scopeBackendKey() !== startScopeBackend) throw conflict;
      const latest = await fetchDraft(management, base, old, targetClient);
      if (!latest.revision || scopeBackendKey() !== startScopeBackend ||
          publicationVersion(configPayload({ client: targetClient })) !== payloadText) throw conflict;
      const name = CLIENTS[targetClient].name;
      if (!globalThis.confirm(tr(
        `${name} 远端配置已变化（版本 ${latest.version}）。确定用本地配置覆盖远端吗？取消会保留本地修改。`,
        `The remote ${name} config changed (version ${latest.version}). Overwrite it with this local config? Cancel to keep local edits.`,
      ))) throw conflict;
      result = await submit(latest.revision);
      result.url ||= latest.url;
    }
    invalidateInFlightSync();
    const value = {
      url: result.url || old?.url || "", managementToken: result.managementToken || management || newManagementToken,
      storage: result.storage || storage?.mode || old?.storage || "default",
      ...(result.reused ? {} : { sourceIds: payload.sources.map(({ id }) => id) }),
    };
    if (!result.reused) {
      // A later local edit must still undo to exactly the submitted sources.
      rememberSourceBaseline(submittedSources);
      versions.value.set(targetVersionKey, payloadText);
      lastSyncedAt.set(targetVersionKey, Date.now());
      rememberDraft(targetVersionKey, result);
      if (scopeBackendKey() === startScopeBackend && publicationVersion(configPayload({ client: targetClient })) === payloadText) {
        state.editedSources.delete(payload.client);
      }
      // Recheck other clients and any intervening edits (including undo).
      // The common, unchanged single-client case needs no extra node scans.
      if ((state.editedSources.size || state.configRevision !== submittedRevision) && scopeBackendKey() === startScopeBackend) {
        recomputeSourceEdits();
      }
    }
    if (newManagementToken) confirmToken(pendingKey, newManagementToken);
    const { saved } = updateRegistry((next) => {
      if (!old) delete next[registryKeyForClient];
      next[registryKeyForClient] = value;
      if (result.workspace) next[workspaceKey(base)] = { managementToken: value.managementToken };
    });
    // The receipt changes publication metadata, not the displayed config.
    save({ prefsOnly: true, background: true });
    if (!saved) warnRegistry();
    else if (!silent) toast(result.reused ? tr("已恢复订阅链接", "Subscription link restored") : old ? tr("配置已更新", "Config updated") : tr("订阅链接已生成", "Subscription link created"));
    return value.url;
  }

  function publicationStorage() {
    if (record.value && !record.value.stale) return undefined;
    const backend = storedBackend.value;
    return { mode: backend?.storage || "default", ...getBackendStorageDraft(backend) };
  }

  const manage = createTokenManager({
    state, tr, toast, tokens, recordKey, publicationFor, workspaceToken, openWorkspace,
    backendApi, headers, invalidateInFlightSync,
    onRevoke(client, base) {
      const clientVersionKey = versionKey(client, base);
      versions.value.delete(clientVersionKey);
      lastSyncedAt.delete(clientVersionKey);
      draftVersions.delete(clientVersionKey);
    },
  });

  async function publishAllPublished({ onlyDirty = true } = {}) {
    if (batchPublishing.value || syncing.value) return { updated: [], failed: [] };
    if (hasPendingEditorEdits()) {
      throw Error(tr("请先保存各配置段的编辑。整篇预览修改可下载为文件", "Please save section edits first. Full preview edits can be downloaded as a file."));
    }
    reloadPublicationRecords();
    const startScopeBackend = scopeBackendKey();
    const targets = onlyDirty
      ? updatablePublishedClients.value
      : publishedClients.value;
    if (!targets.length) {
      toast(tr("所有已发布客户端的配置均已是最新", "All published client configs are already up to date"));
      return { updated: [], failed: [] };
    }
    batchPublishing.value = true;
    try {
      const needingNodes = targets.filter(([client]) => {
        const config = state.project.clients[client];
        return (
          embedsSubscriptionNodes(client, config) &&
          hasUncachedSubscriptionSources?.(client)
        );
      });
      if (needingNodes.length && ensureSubscriptionNodes) {
        await ensureSubscriptionNodes({
          client: needingNodes[0][0],
          force: false,
          silent: true,
          allClients: needingNodes.length > 1,
        });
        if (scopeBackendKey() !== startScopeBackend) {
          throw Error(tr("当前项目或后端已切换", "The active project or backend has changed"));
        }
      }
      const updated = [];
      const failed = [];
      let cursor = 0;
      const workerCount = Math.min(BATCH_PUBLISH_CONCURRENCY, targets.length);
      async function worker() {
        while (cursor < targets.length) {
          const [client, name] = targets[cursor++];
          if (scopeBackendKey() !== startScopeBackend) {
            failed.push({
              client,
              name,
              error: tr("当前项目或后端已切换", "The active project or backend has changed"),
            });
            continue;
          }
          try {
            let didUpdate = false;
            const pub = publicationFor(client);
            if (!pub || pub.stale) continue;
            if (hasUnpublishedChangesFor(client)) {
              await publishConfig(undefined, undefined, { client, silent: true });
              didUpdate = true;
            }
            if (scopeBackendKey() !== startScopeBackend) {
              if (didUpdate) {
                updated.push({ client, name });
              } else {
                failed.push({
                  client,
                  name,
                  error: tr("当前项目或后端已切换", "The active project or backend has changed"),
                });
              }
              continue;
            }
            if (!publicationFor(client)?.url) {
              await manage("rotate", { client, silent: true });
              didUpdate = true;
            }
            if (didUpdate) updated.push({ client, name });
          } catch (err) {
            failed.push({ client, name, error: err?.message || tr("更新失败", "Update failed") });
          }
        }
      }
      await Promise.all(Array.from({ length: workerCount }, () => worker()));
      if (state.registryDirty) warnRegistry();
      else if (!failed.length) {
        if (!updated.length) {
          toast(tr("所有已发布客户端的配置均已是最新", "All published client configs are already up to date"));
        } else {
          toast(
            updated.length === 1
              ? tr(`已更新 ${updated[0].name} 配置`, `Updated ${updated[0].name} config`)
              : tr(`已更新全部 ${updated.length} 个客户端配置`, `Updated all ${updated.length} client configs`),
          );
        }
      } else if (updated.length) {
        toast(
          tr(
            `已更新 ${updated.length} 个配置，${failed.length} 个失败：${failed.map((item) => `${item.name}（${item.error}）`).join("；")}`,
            `Updated ${updated.length} config(s), ${failed.length} failed: ${failed.map((item) => `${item.name} (${item.error})`).join("; ")}`,
          ),
        );
      } else {
        throw Error(
          failed
            .map((item) => tr(`${item.name}：${item.error}`, `${item.name}: ${item.error}`))
            .join(tr("；", "; ")),
        );
      }
      return { updated, failed };
    } finally {
      batchPublishing.value = false;
    }
  }

  function hasClientSecrets(config) {
    const raw = toRaw(config);
    const normalized = {
      ...raw,
      nodes: raw.nodes || [],
      nodeWarnings: raw.nodeWarnings || [],
      sectionOverrides: raw.sectionOverrides || {},
      ...(raw.panel ? { panel: { secret: "", ...raw.panel } } : {}),
      ...(raw.mitm ? { mitm: { p12: "", passphrase: "", ...raw.mitm } } : {}),
    };
    return signature(normalized) !== signature(publicTemplate(normalized));
  }

  function hasVolatileDraft() {
    if (state.registryDirty || state.previewEdited) return true;
    if (state.editedSources.size > 0) return true;
    const hasActiveSources = state.project.subscriptions.some((source) => Boolean(source?.url));
    let sourcesBackedUp = false;
    for (const client of Object.keys(CLIENTS)) {
      const payload = configPayload({ client });
      const synced = versions.value.get(versionKey(client)) === publicationVersion(payload);
      if (hasActiveSources && synced) sourcesBackedUp = true;
      if (hasClientSecrets(payload.config) && !synced) return true;
    }
    return Boolean(hasActiveSources && !sourcesBackedUp);
  }

  async function copyPullLink() {
    if (!pullUrl.value) throw Error(tr("请先生成订阅链接", "Please generate a subscription link first"));
    await navigator.clipboard.writeText(pullUrl.value);
    toast(tr("订阅链接已复制", "Subscription link copied"));
  }

  async function importPullLink() {
    if (!pullUrl.value) throw Error(tr("请先生成订阅链接", "Please generate a subscription link first"));
    if (state.project.client === "xray") {
      const url = pullUrl.value;
      let sameOrigin = false;
      try {
        sameOrigin =
          Boolean(globalThis.location?.origin) &&
          new URL(url, globalThis.location.href).origin === globalThis.location.origin;
      } catch {
        sameOrigin = false;
      }
      if (sameOrigin) {
        const link = document.createElement("a");
        link.href = url;
        link.download = "xray.json";
        link.click();
        return;
      }
      try {
        const res = await fetch(url);
        if (!res.ok) throw Error(tr(`下载失败（HTTP ${res.status}）`, `Download failed (HTTP ${res.status})`));
        const text = await res.text();
        download("xray.json", text, "application/json");
      } catch {
        window.open(url, "_blank", "noopener,noreferrer");
      }
    } else {
      const target = buildImportUrl(pullUrl.value, state.project.client, state.project.name);
      if (!target) {
        await navigator.clipboard.writeText(pullUrl.value);
        toast(
          state.project.client === "quantumultx"
            ? tr(
                "Quantumult X 不支持一键覆盖完整配置，已复制配置链接，请在客户端「设置 → 下载配置文件」中粘贴导入",
                "Quantumult X does not support one-click full-profile import. Link copied—paste it in Settings → Download Profile.",
              )
            : tr("订阅链接已复制", "Subscription link copied"),
        );
        return;
      }
      location.href = target;
    }
  }

  function publishedSources(draft) {
    const statsById = new Map((draft.sourceStats || []).map((stats) => [stats.id, stats]));
    const nodesById = new Map((draft.sourceNodes || []).map((entry) => [entry.id, entry]));
    return hydratePublishedSources(draft.sources, draft.client).map((source) => {
      const stats = statsById.get(source.id);
      const snapshot = nodesById.get(source.id);
      const nodes = snapshot?.nodes;
      if (!stats && !Array.isArray(nodes)) return source;
      const sourceTs = Date.parse(source.updatedAt);
      const statsTs = Date.parse(stats?.updatedAt);
      const sourceStrictlyNewer =
        Number.isFinite(sourceTs) && Number.isFinite(statsTs) && sourceTs > statsTs;
      if (sourceStrictlyNewer) {
        return {
          ...source,
          info: source.info ?? stats?.info,
          ...(Array.isArray(nodes) && !source.nodesByClient?.[draft.client] && {
            liveNodesByClient: { [draft.client]: snapshotNodes(nodes, source.id, snapshot) },
          }),
        };
      }
      const statsStrictlyNewer =
        Number.isFinite(statsTs) && (!Number.isFinite(sourceTs) || statsTs > sourceTs);
      const nextInfo = statsStrictlyNewer
        ? (stats.info !== undefined ? stats.info : source.info)
        : (stats?.info ?? source.info);
      return {
        ...source,
        info: nextInfo,
        updatedAt: stats?.updatedAt || source.updatedAt,
        ...(stats?.nodeCount !== undefined && { nodeCounts: { ...source.nodeCounts, [draft.client]: stats.nodeCount } }),
        ...(Array.isArray(nodes) && { liveNodesByClient: { [draft.client]: snapshotNodes(nodes, source.id, snapshot) } }),
      };
    });
  }

  function mergePublishedSources(draft, removedIds, { replace, adopt }) {
    const client = draft.client;
    const previous = new Map(state.project.subscriptions.map((source) => [source.id, source]));
    const sources = replace ? new Map() : previous;
    for (const source of publishedSources(draft)) {
      if (removedIds.has(source.id)) continue;
      const existing = previous.get(source.id);
      const changedUrl = existing?.url && existing.url !== source.url;
      if (changedUrl && !replace) continue;
      const current = changedUrl ? undefined : existing;
      // localStorage strips url, nodes, and info while retaining updatedAt; only treat
      // current metadata as live when current.url is still populated in this session.
      const currentHasLiveData = Boolean(current?.url);
      const currentTs = Date.parse(current?.updatedAt);
      const sourceTs = Date.parse(source.updatedAt);
      const currentStrictlyNewer =
        currentHasLiveData &&
        Number.isFinite(currentTs) &&
        (!Number.isFinite(sourceTs) || currentTs > sourceTs);
      const currentSameOrNewer =
        currentHasLiveData &&
        Number.isFinite(currentTs) &&
        (!Number.isFinite(sourceTs) || currentTs >= sourceTs);
      // Two edits of the same upstream snapshot share a timestamp. Once a
      // clean device accepts the new draft, its per-client edits must win.
      const nodesByClient = { ...source.nodesByClient, ...current?.nodesByClient };
      if (adopt && source.nodesByClient?.[client]) nodesByClient[client] = source.nodesByClient[client];
      const liveNodesByClient = { ...current?.liveNodesByClient };
      if (source.liveNodesByClient?.[client] && (
        !currentSameOrNewer || !subscriptionNodes(current, client) || (adopt && !currentStrictlyNewer)
      )) {
        liveNodesByClient[client] = source.liveNodesByClient[client];
      }
      const nextInfo = currentStrictlyNewer
        ? (current.info !== undefined ? current.info : source.info)
        : currentSameOrNewer
          ? (current.info ?? source.info)
          : (source.info ?? current?.info);
      sources.set(source.id, {
        ...source,
        ...current,
        ...(replace && { name: source.name }),
        url: source.url,
        info: nextInfo,
        updatedAt: currentSameOrNewer ? current.updatedAt : (source.updatedAt || current?.updatedAt),
        nodesByClient,
        liveNodesByClient,
        nodeCounts: currentStrictlyNewer || (!adopt && currentSameOrNewer)
          ? { ...source.nodeCounts, ...current?.nodeCounts }
          : { ...current?.nodeCounts, ...source.nodeCounts },
      });
    }
    if (replace) {
      // Never let an old URL's cached nodes follow a reused source ID into
      // another client's preview. Keep manual nodes and unchanged sources.
      const retained = [...sources.values()].filter(({ id, url }) => previous.get(id)?.url === url);
      if (retained.length !== previous.size) {
        for (const [other, config] of Object.entries(state.project.clients)) {
          if (other === client) continue;
          config.nodes = mergeSubscriptionNodes(retained, other, config.nodes, {
            keepUncached: true, nodeOrder: config.nodeOrder,
          });
        }
      }
    }
    state.project.subscriptions = [...sources.values()];
    const targetConfig = state.project.clients[client];
    if (targetConfig) {
      targetConfig.nodes = mergeSubscriptionNodes(state.project.subscriptions, client, targetConfig.nodes, {
        keepUncached: true,
        nodeOrder: targetConfig.nodeOrder,
      });
    }
  }

  async function fetchDraft(managementToken, base, old, client, known) {
    // Older servers only stored the pull token's digest. Enroll a previously saved link when available.
    const readToken = old?.url?.split("/").at(-1);
    const draft = await backendApi("/api/publish/draft", {
      ...(client && { client }),
      ...(validToken(readToken) && { readToken }),
      ...(known?.revision ? { knownRevision: known.revision } : known && { knownVersion: known.version }),
    }, headers(managementToken), base);
    if (draft?.unchanged === true) return draft;
    if (!Object.hasOwn(CLIENTS, draft.client) || !draft.config || !Array.isArray(draft.sources)) throw Error(tr("发布配置无法同步", "Unable to sync published config"));
    return draft;
  }

  function normalizeDraft(draft, base = state.project.backend) {
    if (!draft.url && validToken(draft.readToken)) {
      const origin = resolveApiBase(base) || globalThis.location?.origin || "";
      if (origin) draft.url = origin + "/s/" + draft.readToken;
    }
    if (draft.config && typeof draft.config === "object") {
      delete draft.config.dnsTab;
      delete draft.config.mitmTab;
      if (Object.hasOwn(BUILTIN_TEMPLATE_NAMES, draft.config.templateId)) {
        draft.config.templateName = BUILTIN_TEMPLATE_NAMES[draft.config.templateId];
      }
    }
    return draft;
  }

  async function openWorkspace(managementToken, base, importLegacy, extra = {}) {
    const entries = backendPublicationKeys(registry.value, base);
    const legacyTokens = importLegacy ? [...new Set(entries.map((entry) => registry.value[entry]?.managementToken))]
      .filter(validToken).slice(0, Object.keys(CLIENTS).length) : [];
    const workspace = await backendApi("/api/publish/workspace", { legacyTokens, ...extra }, headers(managementToken), base).catch((error) => {
      if (error.status !== 404 || error.code) throw error;
    });
    if (Array.isArray(workspace?.clients)) {
      return { ...workspace, importedTokens: (workspace.imported || []).map((index) => legacyTokens[index]).filter(validToken) };
    }
  }

  function applySyncedDraft(client, rawDraft, backend, { old, managementToken, restoreSources = false, baseline, beforeMerge }) {
    const clientVersionKey = versionKey(client, backend);
    const registryKeyForClient = recordKey(client, backend);
    const effectiveToken = managementToken || old?.managementToken || "";
    if (rawDraft?.unchanged === true) {
      lastSyncedAt.set(clientVersionKey, Date.now());
      if (rawDraft.version !== undefined || rawDraft.revision) rememberDraft(clientVersionKey, rawDraft);
      const nextUrl = rawDraft.url || (validToken(rawDraft.readToken) ? (resolveApiBase(backend) || globalThis.location?.origin || "") + "/s/" + rawDraft.readToken : "");
      if (old && ((nextUrl && nextUrl !== old.url) || (rawDraft.storage && rawDraft.storage !== old.storage))) {
        saveRecord(registryKeyForClient, {
          ...old,
          ...(nextUrl && { url: nextUrl }),
          ...(rawDraft.storage && { storage: rawDraft.storage }),
        });
      }
      return false;
    }
    const draft = normalizeDraft(rawDraft, backend);
    if (draft.client !== client) return false;
    const current = beforeMerge ?? configPayload({ client });
    const before = publicationVersion(current);
    const previousRevision = draftVersions.get(clientVersionKey)?.revision;
    const changedRemotely = previousRevision && draft.revision && draft.revision !== previousRevision;
    const activeEditing = client === state.project.client && (state.previewEdited || state.editorDirty || state.sectionEditMode);
    if (changedRemotely && (activeEditing || state.editedSources.size ||
        signature(current.config) !== baseline || before !== versions.value.get(clientVersionKey))) {
      // Do not pair a newer URL/revision with an older, locally edited config.
      return false;
    }
    // Pending typing belongs to the pre-sync side of the history boundary.
    flushHistory?.();
    const localIds = new Set(state.project.subscriptions.map(({ id }) => id));
    const removedIds = new Set(restoreSources ? [] : old?.sourceIds?.filter((id) => !localIds.has(id)));
    const canMerge = restoreSources || !state.editedSources.size;
    const { stale: _stale, ...baseOld } = old || {};
    saveRecord(registryKeyForClient, {
      ...baseOld,
      managementToken: effectiveToken,
      url: draft.url || (draft.matches ? old?.url || "" : ""),
      storage: draft.storage || old?.storage || "default",
      ...(canMerge && { sourceIds: draft.sources.map(({ id }) => id) }),
    });
    if (canMerge) {
      // Only a clean, single-client draft owns the entire source list.
      // Shared workspaces and local-only entries still need the non-destructive merge.
      const replace = changedRemotely &&
        !draft.workspaceClients?.some((id) => id !== client) &&
        publishedClients.value.every(([id]) => id === client) &&
        state.project.subscriptions.every((source) => source.url &&
          !Object.keys(source.nodesByClient || {}).some((id) => id !== client));
      mergePublishedSources(draft, removedIds, { replace, adopt: changedRemotely });
    } else {
      const sourcesById = new Map(publishedSources(draft).map((source) => [source.id, source]));
      for (const source of state.project.subscriptions) {
        const saved = sourcesById.get(source.id);
        if (!source.url && saved?.url) {
          source.url = saved.url;
          if (source.info == null && saved.info) source.info = saved.info;
          if (!source.updatedAt && saved.updatedAt) source.updatedAt = saved.updatedAt;
          if (saved.nodeCounts) source.nodeCounts = { ...saved.nodeCounts, ...source.nodeCounts };
        }
      }
    }
    const omitRemoteSourceNodes = usesRemoteSubscriptions(client, draft.config);
    const remote = {
      client,
      config: draft.config,
      sources: draft.sources.map(({ info, updatedAt, nodes, ...source }) => ({
        ...source,
        ...(!omitRemoteSourceNodes && nodes !== undefined && { nodes }),
      })),
    };
    remote.config.nodeWarnings = [];
    const targetCfg = state.project.clients[client];
    const clean = signature(publicTemplate(current.config));
    const untouchedOnDevice = Boolean(isClientUnhydrated?.(client));
    const restoreConfig = changedRemotely || (!activeEditing &&
      signature(current.config) === baseline && !state.editedSources.size && !versions.value.has(clientVersionKey) &&
      (untouchedOnDevice || (signature(current.config) === clean && signature(publicTemplate(remote.config)) === clean)));
    if (restoreConfig) {
      // Local persistence omits credentials, so restore those fields when the saved config still matches.
      const mergedNodes = mergeSubscriptionNodes(state.project.subscriptions, client, remote.config.nodes, {
        keepUncached: true,
        nodeOrder: remote.config.nodeOrder,
      });
      markClientHydrated?.(client);
      state.project.clients[client] = { ...remote.config, nodes: mergedNodes };
      delete state.manualNodesTextByClient[client];
      delete state.manualFormatsByClient[client];
      delete state.manualNodesErrorsByClient[client];
      delete state.manualNodesWarningsByClient[client];
    } else if (!versions.value.has(clientVersionKey) && !current.config.nodes.some(isManualNode)) {
      const manualNodes = (remote.config.nodes || []).filter(isManualNode);
      if (manualNodes.length && targetCfg) {
        targetCfg.nodes = mergeSubscriptionNodes(state.project.subscriptions, client,
          [...manualNodes, ...targetCfg.nodes], { keepUncached: true, nodeOrder: targetCfg.nodeOrder });
        delete state.manualNodesTextByClient[client];
        delete state.manualFormatsByClient[client];
        delete state.manualNodesErrorsByClient[client];
        delete state.manualNodesWarningsByClient[client];
      }
    }
    if (canMerge) rememberSourceBaseline(captureSources(client));
    versions.value.set(clientVersionKey, publicationVersion(remote));
    lastSyncedAt.set(clientVersionKey, Date.now());
    // Shared sources may still contain local changes (e.g. same ID, different
    // URL). Do not silently adopt the remote revision in that case either.
    const after = publicationVersion(configPayload({ client }));
    if (!draft.revision || after === versions.value.get(clientVersionKey)) {
      rememberDraft(clientVersionKey, draft);
    }
    return { contentChanged: before !== after };
  }

  function finishSync(contentChanged) {
    if (!contentChanged || !replaceBaseline?.({ afterSync: true })) state.configRevision++;
    save({ prefsOnly: true, background: true });
    if (!state.previewEdited) scheduleCompile?.();
  }

  async function syncPublication({ restoreSources = false, force = false, auto = false } = {}) {
    const backend = state.project.backend;
    const old = record.value;
    if (!hasActiveBackend(backend) || !old || old.stale) {
      if (!activeSync || !activeSync.isCurrent()) {
        invalidateInFlightSync();
      }
      return;
    }
    const currentKey = key.value;
    const last = lastSyncedAt.get(currentKey);
    if (auto && !force && !restoreSources && last && Date.now() - last < SYNC_THROTTLE_MS) {
      return;
    }
    const request = ++latestSync;
    const registryKeyForClient = recordKey();
    const client = state.project.client;
    const baseline = signature(configPayload({ client }).config);
    const known = !restoreSources && versions.value.has(currentKey) ? draftVersions.get(currentKey) : undefined;
    const isCurrent = () => latestSync === request && key.value === currentKey && record.value === old;
    activeSync = { request, isCurrent };
    syncing.value = true;
    try {
      const rawDraft = await fetchDraft(
        old.managementToken,
        backend,
        old,
        workspaceToken.value ? client : undefined,
        known,
      );
      if (!isCurrent()) return;
      const changed = applySyncedDraft(client, rawDraft, backend, {
        old,
        managementToken: old.managementToken,
        restoreSources,
        baseline,
      });
      if (!changed) return;
      finishSync(changed.contentChanged);
      if (restoreSources) toast(tr("已同步订阅来源和节点", "Synced subscriptions and nodes"));
    } catch (err) {
      if (isCurrent() && err.code === "PUBLICATION_NOT_FOUND") {
        saveRecord(registryKeyForClient, { ...old, url: "", stale: true });
      }
      throw err;
    } finally {
      if (latestSync === request) {
        activeSync = null;
        syncing.value = false;
      }
    }
  }

  async function syncWorkspace({ force = false, auto = false } = {}) {
    reloadPublicationRecords();
    const backend = state.project.backend;
    const token = workspaceToken.value || savedSyncPublication.value?.managementToken;
    if (!hasActiveBackend(backend) || !validToken(token)) {
      if (!activeSync || !activeSync.isCurrent()) {
        invalidateInFlightSync();
      }
      return;
    }
    const wsKey = scopeBackendKey(backend);
    const last = lastWorkspaceSyncedAt.get(wsKey);
    if (auto && !force && last && Date.now() - last < SYNC_THROTTLE_MS) {
      return;
    }
    const request = ++latestSync;
    const isCurrent = () => latestSync === request && scopeBackendKey() === wsKey;
    const baselines = new Map();
    const readTokens = {};
    const knownVersions = {};
    const knownRevisions = {};
    for (const client of Object.keys(CLIENTS)) {
      baselines.set(client, signature(configPayload({ client }).config));
      const existing = publicationFor(client);
      const readToken = existing?.url?.split("/").at(-1);
      if (validToken(readToken)) readTokens[client] = readToken;
      const cvKey = versionKey(client, backend);
      if (versions.value.has(cvKey) && draftVersions.has(cvKey)) {
        const known = draftVersions.get(cvKey);
        if (known.revision) knownRevisions[client] = known.revision;
        else knownVersions[client] = known.version;
      }
    }
    activeSync = { request, isCurrent };
    syncing.value = true;
    try {
      const workspace = await openWorkspace(token, backend, true, {
        includeDrafts: true,
        ...(Object.keys(readTokens).length && { readTokens }),
        ...(Object.keys(knownVersions).length && { knownVersions }),
        ...(Object.keys(knownRevisions).length && { knownRevisions }),
      });
      if (!isCurrent()) return;
      if (!workspace) {
        if (latestSync === request) {
          activeSync = null;
          syncing.value = false;
        }
        if (record.value && !record.value.stale) {
          await syncPublication({ force, auto });
        }
        return;
      }
      rememberWorkspace(token, backend, workspace.importedTokens);
      const activeSet = new Set((workspace.clients || []).filter((id) => Object.hasOwn(CLIENTS, id)));
      for (const client of Object.keys(CLIENTS)) {
        if (activeSet.has(client)) continue;
        const rKey = recordKey(client, backend);
        const existing = registry.value[rKey];
        if (existing && !existing.stale && existing.managementToken === token) {
          saveRecord(rKey, { ...existing, url: "", stale: true });
        }
      }
      const rawBatch = Array.isArray(workspace.drafts)
        ? workspace.drafts
        : workspace.drafts && typeof workspace.drafts === "object"
          ? Object.values(workspace.drafts)
          : [];
      // Compare all changed drafts to the same device state, captured after
      // the request returns but before the first shared source is merged.
      const beforeMerge = new Map();
      for (const item of rawBatch) {
        if (item && !item.unchanged && Object.hasOwn(CLIENTS, item.client)) {
          beforeMerge.set(item.client, configPayload({ client: item.client }));
        }
      }
      let updatedAny = false;
      let contentChanged = false;
      for (const item of rawBatch) {
        if (!item || !Object.hasOwn(CLIENTS, item.client)) continue;
        const client = item.client;
        const old = registry.value[recordKey(client, backend)];
        const changed = applySyncedDraft(client, item, backend, {
          old,
          managementToken: token,
          restoreSources: false,
          baseline: baselines.get(client),
          beforeMerge: beforeMerge.get(client),
        });
        if (changed) {
          updatedAny = true;
          contentChanged ||= changed.contentChanged;
        }
      }
      lastWorkspaceSyncedAt.set(wsKey, Date.now());
      if (updatedAny) finishSync(contentChanged);
    } catch (err) {
      if (isCurrent() && err.code === "PUBLICATION_NOT_FOUND") {
        for (const client of Object.keys(CLIENTS)) {
          const rKey = recordKey(client, backend);
          const existing = registry.value[rKey];
          if (existing && !existing.stale && existing.managementToken === token) {
            saveRecord(rKey, { ...existing, url: "", stale: true });
          }
        }
      }
      throw err;
    } finally {
      if (latestSync === request) {
        activeSync = null;
        syncing.value = false;
      }
    }
  }

  async function claimPublication(managementToken) {
    if (!validToken(managementToken)) throw Error(tr("请输入有效的管理令牌", "Please enter a valid management token"));
    tokens.requireSavedRegistry();
    const backend = state.project.backend;
    const currentKey = key.value;
    const knownToken = savedSyncPublication.value?.managementToken === managementToken;
    const workspace = await openWorkspace(managementToken, backend, knownToken, {
      includeDrafts: true,
    });
    let clients = workspace?.clients;
    let allDrafts = [];
    if (workspace) {
      if (!clients.length) {
        tokens.requireSavedRegistry();
        if (key.value !== currentKey) throw Error(tr("当前项目、客户端或后端已切换", "The active project, client, or backend has changed"));
        invalidateInFlightSync();
        rememberWorkspace(managementToken, backend, workspace.importedTokens);
        if (state.registryDirty) warnRegistry();
        else toast(tr("已保存管理令牌", "Management token saved"));
        return;
      }
      const rawBatch = Array.isArray(workspace.drafts)
        ? workspace.drafts
        : workspace.drafts && typeof workspace.drafts === "object"
          ? Object.values(workspace.drafts)
          : [];
      const batchDrafts = rawBatch
        .filter((item) => item && Object.hasOwn(CLIENTS, item.client) && item.config && Array.isArray(item.sources))
        .map((item) => normalizeDraft(item, backend));
      const seen = new Set(batchDrafts.map((item) => item.client));
      const missing = clients.filter((id) => Object.hasOwn(CLIENTS, id) && !seen.has(id));
      const fetched = missing.length
        ? await Promise.all(
            missing.map(async (id) =>
              normalizeDraft(
                await fetchDraft(managementToken, backend, undefined, id),
                backend,
              ),
            ),
          )
        : [];
      allDrafts = [...batchDrafts, ...fetched];
    } else {
      const firstDraft = await fetchDraft(managementToken, backend, undefined);
      const draft = normalizeDraft(firstDraft, backend);
      clients = draft.workspaceClients;
      const otherDrafts = await Promise.all(
        (clients || [])
          .filter((id) => id !== draft.client)
          .map(async (id) => normalizeDraft(await fetchDraft(managementToken, backend, undefined, id), backend)),
      );
      allDrafts = [draft, ...otherDrafts];
    }
    tokens.requireSavedRegistry();
    if (!allDrafts.length) throw Error(tr("发布不存在或管理凭据无效", "Publication not found or invalid management token"));
    if (key.value !== currentKey) throw Error(tr("当前项目、客户端或后端已切换", "The active project, client, or backend has changed"));
    invalidateInFlightSync();
    const activeDraft = allDrafts.find(({ client }) => client === state.project.client) || allDrafts[0];
    switchClient(activeDraft.client, { deferSave: true });
    const sources = new Map();
    const remotePayloads = new Map();
    const drafts = allDrafts.filter((item) => item !== activeDraft);
    drafts.push(activeDraft);
    for (const item of drafts) {
      const omitRemoteSourceNodes = usesRemoteSubscriptions(item.client, item.config);
      const rawCfg = toRaw(item.config);
      const { nodes: rawConfigNodes, ...restConfig } = rawCfg;
      remotePayloads.set(item.client, {
        client: item.client,
        config: {
          ...clone(restConfig),
          nodes: clone(rawConfigNodes || []),
          nodeWarnings: [],
        },
        sources: (item.sources || [])
          .filter((source) => source?.url)
          .map(({ id, name, url, nodes }) => ({
            id,
            name,
            url,
            ...(!omitRemoteSourceNodes && nodes !== undefined && { nodes }),
          })),
      });
      const published = publishedSources(item);
      for (const source of published) {
        const previous = sources.get(source.id);
        if (!previous || previous.url !== source.url) {
          sources.set(source.id, source);
          continue;
        }
        const prevTs = Date.parse(previous.updatedAt);
        const nextTs = Date.parse(source.updatedAt);
        const keepPrev = Number.isFinite(prevTs) && (!Number.isFinite(nextTs) || prevTs > nextTs);
        sources.set(source.id, {
          ...previous,
          ...source,
          info: keepPrev ? (previous.info ?? source.info) : (source.info ?? previous.info),
          updatedAt: keepPrev ? previous.updatedAt : (source.updatedAt || previous.updatedAt),
          nodesByClient: { ...previous.nodesByClient, ...source.nodesByClient },
          liveNodesByClient: { ...previous.liveNodesByClient, ...source.liveNodesByClient },
          nodeCounts: keepPrev
            ? { ...source.nodeCounts, ...previous.nodeCounts }
            : { ...previous.nodeCounts, ...source.nodeCounts },
        });
      }
      if (published.some((source) => source.nodesByClient || source.liveNodesByClient)) {
        item.config.nodes = mergeSubscriptionNodes(published, item.client, item.config.nodes, {
          keepUncached: true,
          nodeOrder: item.config.nodeOrder,
        });
      }
      markClientHydrated?.(item.client);
      state.project.clients[item.client] = item.config;
      saveRecord(recordKey(item.client), {
        url: item.url || "", managementToken, storage: item.storage || "default",
        sourceIds: item.sources.map(({ id }) => id),
      }, { preferForSync: item === activeDraft });
    }
    state.project.subscriptions = [...sources.values()];
    if (Array.isArray(clients)) rememberWorkspace(managementToken, backend, workspace?.importedTokens);
    rememberSourceBaseline(captureSources());
    state.editedSources.clear();
    state.manualNodesText = "";
    state.manualNodesTextByClient = {};
    state.manualFormatsByClient = {};
    state.manualNodesInputFormat = "uri";
    state.manualNodesErrorsByClient = {};
    state.manualNodesWarningsByClient = {};
    state.compileResult = null;
    state.previewDraft = state.previewVerified = "";
    state.previewEdited = false;
    const syncedNow = Date.now();
    for (const item of drafts) {
      const clientKey = versionKey(item.client, backend);
      versions.value.set(clientKey, publicationVersion(remotePayloads.get(item.client)));
      lastSyncedAt.set(clientKey, syncedNow);
      rememberDraft(clientKey, item);
    }
    lastWorkspaceSyncedAt.set(scopeBackendKey(backend), syncedNow);
    save({ immediatePersist: true });
    if (state.registryDirty) warnRegistry();
    else toast(tr("已载入发布配置、订阅来源和节点", "Loaded published config, subscriptions, and nodes"));
  }

  function dispose() {
    for (const timer of verificationTimers.values()) clearTimeout(timer);
    verificationTimers.clear();
    pendingChallenges.clear();
    health.clear();
    tokens.dispose();
    invalidateInFlightSync();
  }

  return {
    backendApi, backendInfo, getChallenge, requiredSiteKey, hasVerification, storedBackend,
    getBackendStorageDraft, setBackendStorageDraft, record, publishedClients, updatablePublishedClients,
    pullUrl, publishConfig, publishAllPublished, publicationStorage, manage,
    hasVolatileDraft, hasUnpublishedChanges, hasUnpublishedChangesFor, syncing, batchPublishing,
    syncPublication, syncWorkspace, copyPullLink, importPullLink, claimPublication,
    pendingRegistry, retryRegistrySave, recomputeSourceEdits,
    savedSyncPublication, reloadPublicationRecords, workspaceToken, dispose,
  };
}
