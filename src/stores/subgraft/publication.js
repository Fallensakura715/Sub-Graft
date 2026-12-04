import { computed, ref, toRaw } from "vue";
import { BUILTIN_TEMPLATE_NAMES, CLIENTS, clone, publicTemplate, SUBSCRIPTION_MANUAL_ID, usesRemoteSubscriptions } from "../../shared/model.js";
import { buildImportUrl } from "../../utils/subscriptions.js";
import { hasActiveBackend, resolveApiBase, turnstileEnabled, turnstileUnavailable } from "../../utils/api.js";
import { hydratePublishedSources, mergeSubscriptionNodes, subscriptionNodes, tagNodesWithSub } from "./subscriptions.js";

const browserKey = "subgraft-browser-v2";
const registryKey = "subgraft-publications-v2";
const pendingTokensKey = "subgraft-pending-tokens-v1";
const HEALTH_TTL_MS = 5 * 60 * 1000;
const SYNC_THROTTLE_MS = 30 * 1000;
const validToken = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{32}$/.test(value);

function isManualNode(node) {
  const raw = toRaw(node);
  const ids = raw?._subIds || (raw?._subId ? [raw._subId] : []);
  return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID);
}

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function createToken() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_");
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

export function createPublicationController({ state, cfg, prefs, api, toast, openModal, closeModal, switchClient, save, markClientHydrated, compilePublishArtifact, replaceBaseline, scheduleCompile }) {
  const registry = ref(load(registryKey, {}));
  let pendingTokens = load(pendingTokensKey, {});
  const health = new Map();
  const verifications = ref(new Map());
  const versions = ref(new Map());
  const lastSyncedAt = new Map();
  const draftVersions = new Map();
  const syncing = ref(false);
  let latestSync = 0;
  const storageDrafts = new Map();
  const key = computed(() => JSON.stringify([
    state.project.publicationScope, state.project.client, resolveApiBase(state.project.backend),
  ]));
  function recordKey(client = state.project.client) {
    const base = resolveApiBase(state.project.backend);
    const shared = JSON.stringify([client, base]);
    if (registry.value[shared]) return shared;
    const scoped = JSON.stringify([state.project.publicationScope, client, base]);
    if (registry.value[scoped]) return scoped;
    return Object.keys(registry.value).find((entry) => {
      try {
        const parts = JSON.parse(entry);
        return Array.isArray(parts) && parts.length === 3 && parts[1] === client && parts[2] === base;
      } catch {
        return false;
      }
    }) || shared;
  }

  const workspaceKey = (base = state.project.backend) => JSON.stringify(["workspace", resolveApiBase(base)]);
  const workspaceToken = computed(() => (hasActiveBackend(state.project.backend) ? registry.value[workspaceKey()]?.managementToken || "" : ""));
  function publicationFor(client) {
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
    return (verifications.value.get(base)?.expires || 0) > Date.now();
  }

  async function backendApi(path, data, requestHeaders, base = state.project.backend) {
    if (!hasActiveBackend(base)) throw Error("尚未配置发布后端，请先添加自定义后端地址");
    if (!["/api/source", "/api/publish", "/api/storage/test", "/api/verify"].includes(path) || requestHeaders?.["X-SubGraft-Management"]) {
      return api(path, data, { base, headers: requestHeaders });
    }
    const verification = !data.challenge && hasVerification(base) ? verifications.value.get(base).token : undefined;
    try {
      const result = await api(path, { ...data, verification }, { base, headers: { ...headers(), ...requestHeaders } });
      if (result.verification) {
        const { token, expires } = result.verification;
        verifications.value.set(base, { token, expires });
        const timer = setTimeout(() => {
          if (verifications.value.get(base)?.token === token) verifications.value.delete(base);
        }, Math.max(0, expires - Date.now()));
        timer?.unref?.();
      }
      return result;
    } catch (error) {
      if (verification && error.status === 403) verifications.value.delete(base);
      throw error;
    }
  }

  async function backendInfo(base = state.project.backend, fresh = false) {
    if (!hasActiveBackend(base)) throw Error("尚未配置发布后端，请先添加自定义后端地址");
    const cached = health.get(base);
    if (!cached || fresh || Date.now() >= cached.expiresAt) {
      const entry = { expiresAt: Date.now() + HEALTH_TTL_MS, promise: null };
      entry.promise = backendApi("/api/health", undefined, undefined, base)
        .then((info) => {
          if (!info.ok || info.version !== 2) throw Error("此地址未运行兼容的 SubGraft 后端");
          entry.expiresAt = Date.now() + HEALTH_TTL_MS;
          return info;
        })
        .catch((error) => {
          if (health.get(base) === entry) health.delete(base);
          throw error;
        });
      health.set(base, entry);
    }
    return health.get(base).promise;
  }

  function requiredSiteKey(info, base = state.project.backend) {
    if (!info.turnstileSiteKey || hasVerification(base)) return "";
    if (!turnstileEnabled) throw Error(turnstileUnavailable);
    return info.turnstileSiteKey;
  }

  async function getChallenge(base = state.project.backend) {
    const siteKey = requiredSiteKey(await backendInfo(base), base);
    if (!siteKey) return undefined;
    const previous = { ...state.modal };
    return new Promise((resolve, reject) => {
      const restore = () => previous.open ? openModal(previous.kind, previous.title, previous.props) : closeModal();
      openModal("turnstile", "人机验证", {
        siteKey,
        complete: (value) => { restore(); resolve(value); },
        cancel: () => { restore(); reject(Error("已取消人机验证")); },
      });
    });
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

  const currentVersion = computed(() => {
    void state.configRevision;
    void key.value;
    return record.value ? publicationVersion(configPayload()) : "";
  });
  const hasUnpublishedChanges = computed(() => Boolean(record.value &&
    (versions.value.get(key.value) !== currentVersion.value || state.previewEdited || state.editorDirty ||
      state.sectionEditMode && state.sectionDraft !== state.sectionBaseline)));

  function headers(management) {
    let browser = load(browserKey, "");
    if (!validToken(browser)) {
      browser = createToken();
      persist(browserKey, browser);
    }
    return { "X-SubGraft-Browser": browser, ...(management && { "X-SubGraft-Management": management }) };
  }

  async function publishConfig(storage, challenge, { asNew = false } = {}) {
    if (state.previewEdited || state.editorDirty || state.sectionEditMode && state.sectionDraft !== state.sectionBaseline) {
      throw Error("请先保存各配置段的编辑。整篇预览修改可下载为文件");
    }
    reloadPublicationRecords();
    const currentKey = key.value;
    const registryKeyForClient = recordKey();
    const current = record.value;
    const old = !asNew && !current?.stale && validToken(current?.managementToken) ? current : undefined;
    const base = state.project.backend;
    const artifact = compilePublishArtifact
      ? await compilePublishArtifact(state.project.client)
      : null;
    if (key.value !== currentKey) throw Error("当前项目、客户端或后端已切换");
    const payload = configPayload();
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
    if (key.value !== currentKey) throw Error("当前项目、客户端或后端已切换");
    let newManagementToken;
    if (!management) {
      pendingTokens = { ...load(pendingTokensKey, pendingTokens) };
      newManagementToken = pendingTokens[pendingKey];
      if (!validToken(newManagementToken)) {
        newManagementToken = createToken();
        pendingTokens[pendingKey] = newManagementToken;
        persist(pendingTokensKey, pendingTokens);
      }
    }
    const payloadText = publicationVersion(payload);
    const sourceIds = state.project.subscriptions.map(({ id }) => id);
    const stats = new Map(state.project.subscriptions.map(({ id, info, updatedAt }) => [id, { info, updatedAt }]));
    const sources = payload.sources.map((source) => ({ ...source, ...stats.get(source.id) }));
    const result = await backendApi("/api/publish", { ...payload, sources, ...(artifact ? { artifact } : {}), storage, challenge, sourceIds, newManagementToken }, headers(management), base);
    const value = {
      url: result.url || old?.url || "", managementToken: result.managementToken || management || newManagementToken,
      storage: result.storage || storage?.mode || old?.storage || "default",
      ...(result.reused ? {} : { sourceIds: payload.sources.map(({ id }) => id) }),
    };
    if (!result.reused) {
      versions.value.set(currentKey, payloadText);
      lastSyncedAt.set(currentKey, Date.now());
      if (result.version !== undefined) draftVersions.set(currentKey, result.version);
      else draftVersions.delete(currentKey);
      if (key.value === currentKey && publicationVersion(configPayload()) === payloadText) {
        state.editedSources.delete(payload.client);
      }
    }
    const next = { ...load(registryKey, registry.value) };
    if (!old) delete next[registryKeyForClient];
    next[registryKeyForClient] = value;
    if (result.workspace) next[workspaceKey(base)] = { managementToken: value.managementToken };
    registry.value = next;
    const saved = persist(registryKey, next);
    if (saved && newManagementToken) {
      pendingTokens = { ...load(pendingTokensKey, pendingTokens) };
      if (pendingTokens[pendingKey] === newManagementToken) {
        delete pendingTokens[pendingKey];
        persist(pendingTokensKey, pendingTokens);
      }
    }
    state.configRevision++;
    save({ prefsOnly: true });
    toast(result.reused ? "已恢复订阅链接" : old ? "配置已更新" : "订阅链接已生成");
    return value.url;
  }

  function publicationStorage() {
    if (record.value && !record.value.stale) return undefined;
    const backend = storedBackend.value;
    return { mode: backend?.storage || "default", ...getBackendStorageDraft(backend) };
  }

  async function manage(action) {
    const currentKey = recordKey();
    const client = state.project.client;
    const base = state.project.backend;
    const old = record.value;
    const management = workspaceToken.value || old?.managementToken;
    if (!management) throw Error("本浏览器没有该发布的管理凭据");
    if (action === "rotate-management" && !workspaceToken.value) {
      const workspace = await openWorkspace(management, base, true);
      if (workspace) rememberWorkspace(management, base, workspace.importedTokens);
    }
    const refreshLink = action === "rotate-management" && old && !old.stale;
    const result = await backendApi("/api/publish/" + action, {
      ...(action !== "rotate-management" || refreshLink ? { client } : {}),
    }, headers(management), base);
    if (result.revoked) {
      saveRecord(currentKey, undefined);
      const clientVersionKey = JSON.stringify([state.project.publicationScope, client, resolveApiBase(base)]);
      versions.value.delete(clientVersionKey);
      lastSyncedAt.delete(clientVersionKey);
      draftVersions.delete(clientVersionKey);
    } else if (result.managementToken) {
      const next = { ...load(registryKey, registry.value) };
      const workspace = workspaceKey(base);
      for (const entry of backendPublicationKeys(next, base)) {
        if (next[entry]?.managementToken === management) {
          next[entry] = {
            ...next[entry],
            managementToken: result.managementToken,
            ...(entry === currentKey && result.url && { url: result.url }),
          };
        }
      }
      if (next[workspace]) next[workspace] = { managementToken: result.managementToken };
      registry.value = next;
      persist(registryKey, next);
      // Older backends rotate only the management token in this endpoint.
      if (refreshLink && !result.url) {
        const rotated = await backendApi("/api/publish/rotate", { client }, headers(result.managementToken), base);
        const current = registry.value[currentKey];
        if (current?.managementToken === result.managementToken) {
          saveRecord(currentKey, { ...current, url: rotated.url });
        }
        result.url = rotated.url;
      }
    } else {
      saveRecord(currentKey, { ...old, url: result.url });
    }
    if (result.revoked) toast("已撤销链接");
    else if (!result.managementToken) toast("已刷新订阅链接");
    else toast(result.url ? "已刷新管理令牌和订阅链接" : "已刷新管理令牌");
    return result.url || "";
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
    if (state.previewEdited) return true;
    if (state.editedSources.has(state.project.client)) return true;
    const payload = configPayload();
    const hasSecrets = payload.sources.length > 0 || hasClientSecrets(payload.config);
    return Boolean(hasSecrets && versions.value.get(key.value) !== publicationVersion(payload));
  }

  async function copyPullLink() {
    if (!pullUrl.value) throw Error("请先生成订阅链接");
    await navigator.clipboard.writeText(pullUrl.value);
    toast("订阅链接已复制");
  }

  function importPullLink() {
    if (!pullUrl.value) throw Error("请先生成订阅链接");
    if (state.project.client === "xray") {
      const link = document.createElement("a");
      link.href = pullUrl.value;
      link.download = "xray.json";
      link.click();
    } else {
      location.href = buildImportUrl(pullUrl.value, state.project.client, state.project.name);
    }
  }

  function publishedSources(draft) {
    const statsById = new Map((draft.sourceStats || []).map((stats) => [stats.id, stats]));
    const nodesById = new Map((draft.sourceNodes || []).map(({ id, nodes }) => [id, nodes]));
    return hydratePublishedSources(draft.sources, draft.client).map((source) => {
      const stats = statsById.get(source.id);
      if (!stats || Date.parse(source.updatedAt) >= Date.parse(stats.updatedAt)) return source;
      const nodes = nodesById.get(source.id);
      return {
        ...source,
        info: stats.info,
        updatedAt: stats.updatedAt,
        ...(stats.nodeCount !== undefined && { nodeCounts: { ...source.nodeCounts, [draft.client]: stats.nodeCount } }),
        ...(Array.isArray(nodes) && { liveNodesByClient: { [draft.client]: tagNodesWithSub(nodes, source.id) } }),
      };
    });
  }

  function mergePublishedSources(draft, removedIds) {
    const client = draft.client;
    const sources = new Map(state.project.subscriptions.map((source) => [source.id, source]));
    for (const source of publishedSources(draft)) {
      if (removedIds.has(source.id)) continue;
      const current = sources.get(source.id);
      if (current?.url && current.url !== source.url) continue;
      const newer = Date.parse(current?.updatedAt) >= Date.parse(source.updatedAt) ||
        (!source.updatedAt && current?.updatedAt);
      const liveNodesByClient = { ...current?.liveNodesByClient };
      if (source.liveNodesByClient?.[client] && (!newer || !subscriptionNodes(current, client))) {
        liveNodesByClient[client] = source.liveNodesByClient[client];
      }
      sources.set(source.id, {
        ...source,
        ...current,
        url: source.url,
        info: newer ? current.info : source.info,
        updatedAt: newer ? current.updatedAt : source.updatedAt,
        nodesByClient: { ...source.nodesByClient, ...current?.nodesByClient },
        liveNodesByClient,
        nodeCounts: newer
          ? { ...source.nodeCounts, ...current?.nodeCounts }
          : { ...current?.nodeCounts, ...source.nodeCounts },
      });
    }
    state.project.subscriptions = [...sources.values()];
    cfg.value.nodes = mergeSubscriptionNodes(state.project.subscriptions, client, cfg.value.nodes, { keepUncached: true });
  }

  async function fetchDraft(managementToken, base, old, refresh = false, client, knownVersion) {
    // Older servers only stored the pull token's digest. Enroll a previously saved link when available.
    const readToken = old?.url?.split("/").at(-1);
    const draft = await backendApi("/api/publish/draft", {
      ...(client && { client }),
      ...(validToken(readToken) && { readToken }),
      ...(refresh && { refresh: true }),
      ...(knownVersion !== undefined && { knownVersion }),
    }, headers(managementToken), base);
    if (draft?.unchanged === true) return draft;
    if (!Object.hasOwn(CLIENTS, draft.client) || !draft.config || !Array.isArray(draft.sources)) throw Error("发布配置无法同步");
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

  function reloadPublicationRecords() {
    const saved = load(registryKey, registry.value);
    if (JSON.stringify(saved) !== JSON.stringify(registry.value)) registry.value = saved;
  }

  function backendPublicationKeys(records, base) {
    const origin = resolveApiBase(base);
    return Object.keys(records).filter((entry) => {
      try {
        const parts = JSON.parse(entry);
        return Array.isArray(parts) && parts.at(-1) === origin && Object.hasOwn(CLIENTS, parts.at(-2));
      } catch {
        return false;
      }
    });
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

  function rememberWorkspace(managementToken, base, importedTokens = []) {
    const next = { ...load(registryKey, registry.value), [workspaceKey(base)]: { managementToken } };
    for (const entry of backendPublicationKeys(next, base)) {
      if (importedTokens.includes(next[entry]?.managementToken)) next[entry] = { ...next[entry], managementToken };
    }
    registry.value = next;
    persist(registryKey, next);
  }

  function saveRecord(currentKey, value, { preferForSync = false } = {}) {
    const next = { ...load(registryKey, registry.value) };
    // Keep the most recently created or claimed publication last for settings.
    if (preferForSync || !value) delete next[currentKey];
    if (value) next[currentKey] = value;
    registry.value = next;
    return persist(registryKey, next);
  }

  async function syncPublication({ restoreSources = false, refresh = false, force = false, auto = false } = {}) {
    const backend = state.project.backend;
    const old = record.value;
    if (!hasActiveBackend(backend) || !old || old.stale) {
      syncing.value = false;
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
    const baseline = publicationVersion(configPayload());
    const knownVersion = !restoreSources && versions.value.has(currentKey) ? draftVersions.get(currentKey) : undefined;
    const isCurrent = () => latestSync === request && key.value === currentKey && record.value === old;
    syncing.value = true;
    try {
      const rawDraft = await fetchDraft(
        old.managementToken,
        backend,
        old,
        refresh,
        workspaceToken.value ? client : undefined,
        knownVersion,
      );
      if (!isCurrent()) return;
      if (rawDraft?.unchanged === true) {
        lastSyncedAt.set(currentKey, Date.now());
        if (rawDraft.version !== undefined) draftVersions.set(currentKey, rawDraft.version);
        const nextUrl = rawDraft.url || (validToken(rawDraft.readToken) ? (resolveApiBase(backend) || globalThis.location?.origin || "") + "/s/" + rawDraft.readToken : "");
        if ((nextUrl && nextUrl !== old.url) || (rawDraft.storage && rawDraft.storage !== old.storage)) {
          saveRecord(registryKeyForClient, {
            ...old,
            ...(nextUrl && { url: nextUrl }),
            ...(rawDraft.storage && { storage: rawDraft.storage }),
          });
        }
        return;
      }
      const draft = normalizeDraft(rawDraft, backend);
      if (draft.client !== client) return;
      const current = configPayload();
      const localIds = new Set(state.project.subscriptions.map(({ id }) => id));
      const removedIds = new Set(restoreSources ? [] : old.sourceIds?.filter((id) => !localIds.has(id)));
      const canMerge = restoreSources || !state.editedSources.size;
      saveRecord(registryKeyForClient, {
        ...old,
        url: draft.url || (draft.matches ? old.url : ""),
        storage: draft.storage || old.storage,
        ...(canMerge && { sourceIds: draft.sources.map(({ id }) => id) }),
      });
      if (canMerge) {
        mergePublishedSources(draft, removedIds);
      } else {
        const sourcesById = new Map(draft.sources.map((source) => [source.id, source]));
        for (const source of state.project.subscriptions) {
          const saved = sourcesById.get(source.id);
          if (!source.url && saved?.url) {
            source.url = saved.url;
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
      const clean = signature(publicTemplate(current.config));
      const restoreConfig = !state.previewEdited && !state.editorDirty && !state.sectionEditMode &&
        publicationVersion(current) === baseline && !state.editedSources.size && !versions.value.has(currentKey) &&
        signature(current.config) === clean && signature(publicTemplate(remote.config)) === clean;
      if (restoreConfig) {
        // Local persistence omits credentials, so restore those fields when the saved config still matches.
        cfg.value.nodes = mergeSubscriptionNodes(state.project.subscriptions, client, remote.config.nodes, { keepUncached: true });
        markClientHydrated?.(client);
        state.project.clients[client] = { ...remote.config, nodes: cfg.value.nodes };
        delete state.manualNodesTextByClient[client];
        delete state.manualNodesErrorsByClient[client];
        delete state.manualNodesWarningsByClient[client];
      } else if (!versions.value.has(currentKey) && !current.config.nodes.some(isManualNode)) {
        const manualNodes = (remote.config.nodes || []).filter(isManualNode);
        if (manualNodes.length) {
          cfg.value.nodes = mergeSubscriptionNodes(state.project.subscriptions, client,
            [...manualNodes, ...cfg.value.nodes], { keepUncached: true });
          delete state.manualNodesTextByClient[client];
          delete state.manualNodesErrorsByClient[client];
          delete state.manualNodesWarningsByClient[client];
        }
      }
      versions.value.set(currentKey, publicationVersion(remote));
      lastSyncedAt.set(currentKey, Date.now());
      if (draft.version !== undefined) draftVersions.set(currentKey, draft.version);
      state.configRevision++;
      save({ prefsOnly: true });
      if (!state.canUndo && !state.canRedo) {
        replaceBaseline?.();
      }
      if (!state.previewEdited) {
        scheduleCompile?.();
      }
      if (restoreSources) toast("已同步订阅来源和节点");
    } catch (err) {
      if (isCurrent() && err.code === "PUBLICATION_NOT_FOUND") {
        saveRecord(registryKeyForClient, { ...old, url: "", stale: true });
      }
      throw err;
    } finally {
      if (latestSync === request) syncing.value = false;
    }
  }

  async function claimPublication(managementToken) {
    if (!validToken(managementToken)) throw Error("请输入有效的管理令牌");
    const backend = state.project.backend;
    const currentKey = key.value;
    const knownToken = savedSyncPublication.value?.managementToken === managementToken;
    const workspace = await openWorkspace(managementToken, backend, knownToken, {
      includeDrafts: true,
      refresh: true,
    });
    let clients = workspace?.clients;
    let allDrafts = [];
    if (workspace) {
      if (!clients.length) {
        if (key.value !== currentKey) throw Error("当前项目、客户端或后端已切换");
        rememberWorkspace(managementToken, backend, workspace.importedTokens);
        toast("已保存管理令牌");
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
            missing.map(async (id, idx) =>
              normalizeDraft(
                await fetchDraft(managementToken, backend, undefined, !batchDrafts.length && idx === 0, id),
                backend,
              ),
            ),
          )
        : [];
      allDrafts = [...batchDrafts, ...fetched];
    } else {
      const firstDraft = await fetchDraft(managementToken, backend, undefined, true);
      const draft = normalizeDraft(firstDraft, backend);
      clients = draft.workspaceClients;
      const otherDrafts = await Promise.all(
        (clients || [])
          .filter((id) => id !== draft.client)
          .map(async (id) => normalizeDraft(await fetchDraft(managementToken, backend, undefined, false, id), backend)),
      );
      allDrafts = [draft, ...otherDrafts];
    }
    if (!allDrafts.length) throw Error("发布不存在或管理凭据无效");
    if (key.value !== currentKey) throw Error("当前项目、客户端或后端已切换");
    const activeDraft = allDrafts.find(({ client }) => client === state.project.client) || allDrafts[0];
    switchClient(activeDraft.client, { deferSave: true });
    const sources = new Map();
    const drafts = allDrafts.filter((item) => item !== activeDraft);
    drafts.push(activeDraft);
    for (const item of drafts) {
      const published = publishedSources(item);
      for (const source of published) {
        const previous = sources.get(source.id);
        sources.set(source.id, !previous || previous.url !== source.url ? source : {
          ...previous, ...source,
          nodesByClient: { ...previous.nodesByClient, ...source.nodesByClient },
          liveNodesByClient: { ...previous.liveNodesByClient, ...source.liveNodesByClient },
          nodeCounts: { ...previous.nodeCounts, ...source.nodeCounts },
        });
      }
      if (published.some((source) => source.nodesByClient || source.liveNodesByClient)) {
        item.config.nodes = mergeSubscriptionNodes(published, item.client, item.config.nodes, { keepUncached: true });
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
    state.editedSources.clear();
    state.manualNodesText = "";
    state.manualNodesTextByClient = {};
    state.manualNodesErrorsByClient = {};
    state.manualNodesWarningsByClient = {};
    state.compileResult = null;
    state.committedPreview = undefined;
    state.previewDraft = state.previewVerified = "";
    state.previewEdited = false;
    const syncedNow = Date.now();
    for (const item of drafts) {
      const clientKey = JSON.stringify([state.project.publicationScope, item.client, resolveApiBase(backend)]);
      versions.value.set(clientKey, publicationVersion(configPayload({ client: item.client })));
      lastSyncedAt.set(clientKey, syncedNow);
      if (item.version !== undefined) draftVersions.set(clientKey, item.version);
    }
    save({ immediatePersist: true });
    toast("已载入发布配置、订阅来源和节点");
  }

  return { backendApi, backendInfo, getChallenge, requiredSiteKey, hasVerification, storedBackend, getBackendStorageDraft, setBackendStorageDraft, record, publishedClients, pullUrl, publishConfig, publicationStorage, manage,
    hasVolatileDraft, hasUnpublishedChanges, syncing, syncPublication, copyPullLink, importPullLink, claimPublication,
    savedSyncPublication, reloadPublicationRecords, workspaceToken };
}
