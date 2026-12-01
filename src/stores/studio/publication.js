import { computed, ref } from "vue";
import { BUILTIN_TEMPLATE_NAMES, CLIENTS, clone, publicTemplate, SUBSCRIPTION_MANUAL_ID } from "../../shared/model.js";
import { buildImportUrl } from "../../utils/subscriptions.js";
import { resolveApiBase, turnstileEnabled, turnstileUnavailable } from "../../utils/api.js";
import { hydratePublishedSources, mergeSubscriptionNodes, subscriptionNodes, tagNodesWithSub } from "./subscriptions.js";

const browserKey = "subscription-studio-browser-v2";
const registryKey = "subscription-studio-publications-v2";
const syncedClientsKey = "subscription-studio-synced-clients-v1";
const validToken = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{32}$/.test(value);

function isManualNode(node) {
  const ids = node?._subIds || (node?._subId ? [node._subId] : []);
  return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID);
}

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function persist(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

function createBrowserId() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_");
}

function signature(value) {
  return JSON.stringify(value, (_key, item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]));
  });
}

function publicationVersion({ client, config, sources }) {
  const cleanNode = (node) => {
    if (!node || typeof node !== "object") return node;
    const { _subId, _subIds, ...clean } = node;
    return clean;
  };
  return signature({
    client,
    config: { ...config, nodes: config.nodes?.map(cleanNode) },
    sources: sources.map((source) => ({ ...source, nodes: source.nodes?.map(cleanNode) })),
  });
}

export function createPublicationController({ state, cfg, prefs, api, toast, openModal, closeModal, switchClient, save }) {
  const registry = ref(load(registryKey, {}));
  const syncedClients = ref(load(syncedClientsKey, {}));
  const health = new Map();
  const verifications = ref(new Map());
  const versions = ref(new Map());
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

  const publicationFor = (client) => registry.value[recordKey(client)];
  const record = computed(() => publicationFor());
  const publishedClients = computed(() => Object.entries(CLIENTS).flatMap(([client, { name }]) => {
    const published = publicationFor(client);
    return published && !published.stale ? [[client, name]] : [];
  }));
  const tokenSyncClient = computed(() => {
    const client = syncedClients.value[resolveApiBase(state.project.backend)];
    if (Object.hasOwn(CLIENTS, client) && publicationFor(client)) return client;
    const saved = publishedClients.value;
    return saved.length === 1 ? saved[0][0] : state.project.client;
  });
  const savedSyncToken = computed(() => publicationFor(tokenSyncClient.value)?.managementToken || "");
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
    if (!["/api/source", "/api/preview", "/api/publish", "/api/storage/test", "/api/verify"].includes(path) || requestHeaders?.["X-Studio-Management"]) {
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
    if (!health.has(base) || fresh) {
      const result = backendApi("/api/health", undefined, undefined, base).then((info) => {
        if (!info.ok || info.version !== 2) throw Error("此地址未运行兼容的 SubGraft 后端");
        return info;
      }).catch((error) => { health.delete(base); throw error; });
      health.set(base, result);
    }
    return health.get(base);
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

  function configPayload({ includeSourceNodes = true } = {}) {
    const client = state.project.client;
    const sources = state.project.subscriptions.filter((source) => source.url)
      .map(({ id, name, url, nodesByClient }) => ({
        id, name, url, ...(includeSourceNodes && { nodes: nodesByClient?.[client] }),
      }));
    const config = clone(cfg.value);
    config.nodes = (config.nodes || []).filter((node) => {
      const ids = node._subIds || (node._subId ? [node._subId] : []);
      return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.some((id) =>
        state.project.subscriptions.some((source) => source.id === id && !source.url));
    });
    config.nodeWarnings = [];
    return { client, config, sources };
  }

  const currentVersion = computed(() => record.value ? publicationVersion(configPayload()) : "");
  const hasUnpublishedChanges = computed(() => Boolean(record.value &&
    (versions.value.get(key.value) !== currentVersion.value || state.previewEdited || state.editorDirty ||
      state.sectionEditMode && state.sectionDraft !== state.sectionBaseline)));

  function headers(management) {
    let browser = load(browserKey, "");
    if (!validToken(browser)) {
      browser = createBrowserId();
      persist(browserKey, browser);
    }
    return { "X-Studio-Browser": browser, ...(management && { "X-Studio-Management": management }) };
  }

  async function publishConfig(storage, challenge, { asNew = false } = {}) {
    if (state.previewEdited || state.editorDirty || state.sectionEditMode && state.sectionDraft !== state.sectionBaseline) {
      throw Error("请先保存各配置段的编辑。整篇预览修改可下载为文件");
    }
    const currentKey = key.value;
    const registryKeyForClient = recordKey();
    const old = asNew || record.value?.stale ? undefined : record.value;
    const base = state.project.backend;
    const payload = configPayload();
    const payloadText = publicationVersion(payload);
    const sourceIds = state.project.subscriptions.map(({ id }) => id);
    const stats = new Map(state.project.subscriptions.map(({ id, info, updatedAt }) => [id, { info, updatedAt }]));
    const sources = payload.sources.map((source) => ({ ...source, ...stats.get(source.id) }));
    const result = await backendApi("/api/publish", { ...payload, sources, storage, challenge, sourceIds }, headers(old?.managementToken), base);
    const value = {
      url: result.url || old?.url || "", managementToken: result.managementToken || old?.managementToken,
      storage: result.storage || storage?.mode || old?.storage || "default",
      sourceIds: payload.sources.map(({ id }) => id),
    };
    versions.value.set(currentKey, payloadText);
    if (key.value === currentKey && publicationVersion(configPayload()) === payloadText) {
      state.editedSources.delete(payload.client);
    }
    saveRecord(registryKeyForClient, value);
    save({ prefsOnly: true });
    toast(old ? "配置已更新" : "订阅链接已生成");
    return value.url;
  }

  function publicationStorage() {
    if (record.value && !record.value.stale) return undefined;
    const backend = storedBackend.value;
    return { mode: backend?.storage || "default", ...getBackendStorageDraft(backend) };
  }

  async function manage(action) {
    const currentKey = recordKey();
    const old = registry.value[currentKey];
    if (!old) throw Error("本浏览器没有该发布的管理凭据");
    const result = await backendApi("/api/publish/" + action, {}, headers(old.managementToken));
    if (result.revoked) {
      saveRecord(currentKey, undefined);
      versions.value.delete(key.value);
    } else if (result.managementToken) {
      saveRecord(currentKey, { ...old, managementToken: result.managementToken });
    } else {
      saveRecord(currentKey, { ...old, url: result.url });
    }
    toast(result.revoked ? "已撤销链接" : result.managementToken ? "已换发管理令牌" : "已换发链接");
    return result.url || "";
  }

  function hasVolatileDraft() {
    if (state.previewEdited) return true;
    if (state.editedSources.has(state.project.client)) return true;
    const payload = configPayload();
    const config = payload.config;
    const hasSecrets = payload.sources.length || config.nodes?.length || config.advanced ||
      Object.values(config.sectionOverrides || {}).some(Boolean) ||
      Object.values(config.nativeExtensions || {}).some(Boolean) ||
      Object.values(config.nativeExtensionEntries || {}).some((entries) => entries?.some(({ values }) => values)) ||
      config.panel?.secret || config.mitm?.p12 || config.mitm?.passphrase ||
      config.inbound?.socksUsername || config.inbound?.socksPassword ||
      config.inbound?.httpUsername || config.inbound?.httpPassword ||
      config.inbound?.listeners?.some(({ username, password }) => username || password);
    return Boolean(hasSecrets && versions.value.get(key.value) !== publicationVersion(payload));
  }

  async function previewRemote() {
    const base = state.project.backend;
    const data = configPayload({ includeSourceNodes: false });
    const challenge = data.sources.length ? await getChallenge(base) : undefined;
    return data.sources.length
      ? backendApi("/api/preview", { ...data, challenge }, undefined, base)
      : api("/api/compile", { ...data, mode: "full" });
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
        nodeCounts: { ...source.nodeCounts, [draft.client]: stats.nodeCount },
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

  async function fetchDraft(managementToken, base, old, refresh = false) {
    // Older servers only stored the pull token's digest. Enroll a previously saved link when available.
    const readToken = old?.url?.split("/").at(-1);
    const draft = await backendApi("/api/publish/draft", {
      ...(validToken(readToken) && { readToken }),
      ...(refresh && { refresh: true }),
    }, headers(managementToken), base);
    if (!Object.hasOwn(CLIENTS, draft.client) || !draft.config || !Array.isArray(draft.sources)) throw Error("发布配置无法同步");
    return draft;
  }

  function normalizeDraft(draft) {
    if (Object.hasOwn(BUILTIN_TEMPLATE_NAMES, draft.config.templateId)) {
      draft.config.templateName = BUILTIN_TEMPLATE_NAMES[draft.config.templateId];
    }
    return draft;
  }

  function saveRecord(currentKey, value) {
    const next = { ...load(registryKey, registry.value) };
    if (value) next[currentKey] = value;
    else delete next[currentKey];
    registry.value = next;
    persist(registryKey, next);
  }

  async function syncPublication({ restoreSources = false, refresh = false } = {}) {
    const request = ++latestSync;
    const old = record.value;
    if (!old || old.stale) {
      syncing.value = false;
      return;
    }
    const backend = state.project.backend;
    const currentKey = key.value;
    const registryKeyForClient = recordKey();
    const client = state.project.client;
    const baseline = currentVersion.value;
    const isCurrent = () => latestSync === request && key.value === currentKey && record.value === old;
    syncing.value = true;
    try {
      const draft = normalizeDraft(await fetchDraft(old.managementToken, backend, old, refresh));
      if (!isCurrent() || draft.client !== client) return;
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
      const remote = { client, config: draft.config, sources: draft.sources.map(({ info, updatedAt, ...source }) => source) };
      remote.config.nodeWarnings = [];
      const clean = signature(publicTemplate(current.config));
      const restoreConfig = !state.previewEdited && !state.editorDirty && !state.sectionEditMode &&
        publicationVersion(current) === baseline && !state.editedSources.size && !versions.value.has(currentKey) &&
        signature(current.config) === clean && signature(publicTemplate(remote.config)) === clean;
      if (restoreConfig) {
        // Local persistence omits credentials, so restore those fields when the saved config still matches.
        cfg.value.nodes = mergeSubscriptionNodes(state.project.subscriptions, client, remote.config.nodes, { keepUncached: true });
        state.project.clients[client] = { ...remote.config, nodes: cfg.value.nodes };
      } else if (!versions.value.has(currentKey) && !current.config.nodes.some(isManualNode)) {
        const manualNodes = (remote.config.nodes || []).filter(isManualNode);
        if (manualNodes.length) {
          cfg.value.nodes = mergeSubscriptionNodes(state.project.subscriptions, client,
            [...manualNodes, ...cfg.value.nodes], { keepUncached: true });
        }
      }
      versions.value.set(currentKey, publicationVersion(remote));
      save({ prefsOnly: true });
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
    const draft = normalizeDraft(await fetchDraft(managementToken, backend, undefined, true));
    if (key.value !== currentKey) throw Error("当前项目、客户端或后端已切换");
    switchClient(draft.client, { deferSave: true });
    state.project.subscriptions = publishedSources(draft);
    if (state.project.subscriptions.some((source) => source.nodesByClient || source.liveNodesByClient)) {
      draft.config.nodes = mergeSubscriptionNodes(state.project.subscriptions, draft.client, draft.config.nodes, { keepUncached: true });
    }
    state.project.clients[draft.client] = draft.config;
    state.editedSources.clear();
    state.compileResult = null;
    state.committedPreview = undefined;
    state.previewDraft = state.previewVerified = "";
    state.previewEdited = false;
    const claimedKey = key.value;
    saveRecord(recordKey(), {
      url: draft.url || "", managementToken, storage: draft.storage || "default",
      sourceIds: draft.sources.map(({ id }) => id),
    });
    const base = resolveApiBase(backend);
    const nextSyncedClients = { ...load(syncedClientsKey, syncedClients.value), [base]: draft.client };
    syncedClients.value = nextSyncedClients;
    persist(syncedClientsKey, nextSyncedClients);
    versions.value.set(claimedKey, currentVersion.value);
    save({ immediatePersist: true });
    toast("已载入发布配置、订阅来源和节点");
  }

  return { backendApi, backendInfo, getChallenge, requiredSiteKey, hasVerification, storedBackend, getBackendStorageDraft, setBackendStorageDraft, record, publishedClients, pullUrl, publishConfig, publicationStorage, manage, previewRemote,
    hasVolatileDraft, hasUnpublishedChanges, syncing, syncPublication, copyPullLink, importPullLink, claimPublication,
    tokenSyncClient, savedSyncToken };
}
