import { computed, ref } from "vue";
import { CLIENTS, clone, SUBSCRIPTION_MANUAL_ID } from "../../shared/model.js";
import { buildImportUrl } from "../../utils/subscriptions.js";
import { download } from "../../utils/backup.js";

const browserKey = "subscription-studio-browser-v2";
const registryKey = "subscription-studio-publications-v2";
const validToken = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{32}$/.test(value);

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

async function fingerprint(payload) {
  if (!globalThis.crypto.subtle) return null;
  const hash = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(payload)));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createPublicationController({ state, cfg, prefs, api, toast, openModal, closeModal, switchClient, save }) {
  const registry = ref(load(registryKey, {}));
  const health = new Map();
  const versions = new Map();
  const storageDrafts = new Map();
  const key = computed(() => JSON.stringify([state.project.publicationScope, state.project.client, state.project.backend]));
  const record = computed(() => registry.value[key.value]);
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

  const backendApi = (path, data, headers, base = state.project.backend) => api(path, data, { base, headers });

  async function backendInfo(base = state.project.backend, fresh = false) {
    if (!health.has(base) || fresh) {
      const result = backendApi("/api/health", undefined, undefined, base).then((info) => {
        if (!info.ok || info.version !== 2) throw Error("此地址未运行兼容的工坊后端");
        return info;
      }).catch((error) => { health.delete(base); throw error; });
      health.set(base, result);
    }
    return health.get(base);
  }

  async function getChallenge() {
    const info = await backendInfo();
    if (!info.turnstileSiteKey) return undefined;
    const previous = { ...state.modal };
    return new Promise((resolve, reject) => {
      const restore = () => previous.open ? openModal(previous.kind, previous.title, previous.props) : closeModal();
      openModal("turnstile", "人机验证", {
        siteKey: info.turnstileSiteKey,
        complete: (value) => { restore(); resolve(value); },
        cancel: () => { restore(); reject(Error("已取消人机验证")); },
      });
    });
  }

  function sources() {
    return state.project.subscriptions.filter((source) => source.url)
      .map(({ id, name, url, remote }) => ({ id, name, url, ...(remote && { remote }) }));
  }

  function configPayload() {
    const config = clone(cfg.value);
    config.nodes = (config.nodes || []).filter((node) => {
      const ids = node._subIds || (node._subId ? [node._subId] : []);
      return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.some((id) =>
        state.project.subscriptions.some((source) => source.id === id && !source.url));
    });
    config.nodeWarnings = [];
    return { client: state.project.client, config, sources: sources() };
  }

  function headers(management) {
    let browser = load(browserKey, "");
    if (!validToken(browser)) {
      browser = createBrowserId();
      persist(browserKey, browser);
    }
    return { "X-Studio-Browser": browser, ...(management && { "X-Studio-Management": management }) };
  }

  async function publishConfig(storage, challenge) {
    if (state.previewEdited || state.editorDirty || state.sectionEditMode && state.sectionDraft !== state.sectionBaseline) {
      throw Error("请先保存各配置段的编辑。整篇预览修改可下载为文件");
    }
    const currentKey = key.value;
    const old = registry.value[currentKey];
    const base = state.project.backend;
    const payload = configPayload();
    const sourcesEdited = state.editedSources.has(payload.client);
    const sourceIds = sourcesEdited ? state.project.subscriptions.map(({ id }) => id) : undefined;
    const result = await backendApi("/api/publish", { ...payload, storage, challenge, sourceIds }, headers(old?.managementToken), base);
    const value = {
      url: result.url || old?.url || "", managementToken: result.managementToken || old?.managementToken,
      storage: result.storage || storage?.mode || old?.storage || "default", fingerprint: await fingerprint(payload),
    };
    versions.set(currentKey, JSON.stringify(payload));
    state.editedSources.delete(payload.client);
    registry.value[currentKey] = value;
    persist(registryKey, registry.value);
    toast(old ? "已更新发布" : "已发布客户端拉取链接");
    return value.url;
  }

  async function manage(action) {
    const currentKey = key.value;
    const old = registry.value[currentKey];
    if (!old) throw Error("本浏览器没有该发布的管理凭据");
    const result = await backendApi("/api/publish/" + action, {}, headers(old.managementToken));
    if (result.revoked) delete registry.value[currentKey];
    else if (result.managementToken) registry.value[currentKey] = { ...old, managementToken: result.managementToken };
    else registry.value[currentKey] = { ...old, url: result.url };
    persist(registryKey, registry.value);
    toast(result.revoked ? "已撤销链接" : result.managementToken ? "已换发管理 token" : "已换发链接");
    return result.url || "";
  }

  async function hasUnpublishedChanges() {
    return Boolean(record.value && record.value.fingerprint !== await fingerprint(configPayload()));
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
    return Boolean(hasSecrets && versions.get(key.value) !== JSON.stringify(payload));
  }

  async function previewRemote() {
    const base = state.project.backend;
    const data = configPayload();
    const challenge = data.sources.length ? await getChallenge() : undefined;
    return data.sources.length
      ? backendApi("/api/preview", { ...data, challenge }, undefined, base)
      : api("/api/compile", { ...data, mode: "full" });
  }

  async function copyPullLink() {
    if (!pullUrl.value) throw Error("请先发布订阅链接");
    await navigator.clipboard.writeText(pullUrl.value);
    toast("订阅链接已复制");
  }

  function importPullLink() {
    if (!pullUrl.value) throw Error("请先发布订阅链接");
    if (state.project.client === "xray") {
      const link = document.createElement("a");
      link.href = pullUrl.value;
      link.download = "xray.json";
      link.click();
    } else {
      location.href = buildImportUrl(pullUrl.value, state.project.client, state.project.name);
    }
  }

  function exportPublication() {
    if (!record.value) throw Error("当前没有可导出的发布凭据");
    const { url, managementToken, storage } = record.value;
    download("订阅工坊-发布凭据.json", JSON.stringify({ url, managementToken, storage, client: state.project.client, backend: state.project.backend }, null, 2), "application/json");
  }

  async function restorePublishedSources() {
    const old = record.value;
    if (!old) throw Error("当前没有发布记录");
    const data = await backendApi("/api/publish/draft", {}, headers(old.managementToken));
    const sources = new Map(state.project.subscriptions.map((source) => [source.id, source]));
    for (const source of data.sources) {
      if (!sources.get(source.id)?.url) sources.set(source.id, { ...sources.get(source.id), ...source });
    }
    state.project.subscriptions = [...sources.values()];
    if (!cfg.value.nodes?.length) cfg.value.nodes = data.config.nodes;
    if (old.fingerprint === await fingerprint(configPayload())) versions.set(key.value, JSON.stringify(configPayload()));
    toast("已恢复发布的订阅来源");
  }

  async function restorePublication(file) {
    const entry = JSON.parse(await file.text());
    return claimPublication(entry.managementToken, entry.url);
  }

  async function claimPublication(managementToken, pullLink = "") {
    if (!validToken(managementToken)) throw Error("请输入有效的管理 token");
    const backend = state.project.backend;
    const scope = state.project.publicationScope;
    let url;
    if (pullLink) {
      const info = await backendInfo(backend);
      try { url = new URL(pullLink); } catch { throw Error("请输入有效的客户端拉取链接"); }
      if (url.origin !== info.publicUrl || url.username || url.password || url.search || url.hash ||
          !/^\/s\/[\w-]{32}$/.test(url.pathname)) throw Error("客户端拉取链接与当前工坊后端不匹配");
    }
    const knownLink = url?.href || pullUrl.value;
    const readToken = knownLink.split("/").at(-1);
    const draft = await backendApi("/api/publish/draft", { readToken }, headers(managementToken), backend);
    if (state.project.backend !== backend || state.project.publicationScope !== scope) throw Error("当前项目或后端已切换");
    if (!Object.hasOwn(CLIENTS, draft.client) || !draft.config || !Array.isArray(draft.sources)) throw Error("发布配置无法导入");
    if (url && !draft.matches) throw Error("客户端拉取链接已失效，请使用当前链接或仅输入管理 token");

    switchClient(draft.client, { deferSave: true });
    state.project.clients[draft.client] = draft.config;
    state.project.subscriptions = draft.sources;
    state.editedSources.delete(draft.client);
    state.compileResult = null;
    state.committedPreview = undefined;
    state.previewDraft = state.previewVerified = "";
    state.previewEdited = false;
    const currentKey = key.value;
    const payload = configPayload();
    registry.value[currentKey] = {
      url: draft.matches ? knownLink : "",
      managementToken,
      storage: draft.storage || "default",
      fingerprint: await fingerprint(payload),
    };
    versions.set(currentKey, JSON.stringify(payload));
    persist(registryKey, registry.value);
    save({ immediatePersist: true });
    toast("已载入发布配置和订阅来源");
  }

  return { backendApi, backendInfo, getChallenge, storedBackend, getBackendStorageDraft, setBackendStorageDraft, record, pullUrl, publishConfig, manage, previewRemote,
    hasVolatileDraft, hasUnpublishedChanges, copyPullLink, importPullLink, exportPublication, restorePublication, claimPublication, restorePublishedSources };
}
