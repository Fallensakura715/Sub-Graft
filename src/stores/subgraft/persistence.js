import { markRaw, toRaw } from "vue";
import { normalizeLocale, saveSavedLocale, setLocale as setGlobalLocale } from "../../shared/i18n.js";
import { SUBSCRIPTION_MANUAL_ID, clone, nodeSubscriptionIds, stripSecrets } from "../../shared/model.js";
import { createEditHistory } from "../../utils/history.js";
import { availableNavItems } from "../../utils/nav.js";
import { STORAGE_KEY, defaultPreferences, saveNavState, saveUnhydratedClients } from "./state.js";
import { mergeSubscriptionNodes, subscriptionNodes } from "./subscriptions.js";

const PERSIST_DEBOUNCE_MS = 600;
const HISTORY_TYPING_DEBOUNCE_MS = 350;
const SUB_CACHE_LIMIT = 64;

function subCacheKey(sub) {
  if (!sub?.id || !sub?.url) return "";
  return sub.id + "\0" + sub.url;
}

function cloneRawNodeMap(map) {
  const rawMap = toRaw(map);
  if (!rawMap || typeof rawMap !== "object") return undefined;
  const out = {};
  let hasAny = false;
  for (const [clientId, nodes] of Object.entries(rawMap)) {
    const rawArr = toRaw(nodes);
    if (Array.isArray(rawArr)) {
      out[clientId] = markRaw(rawArr);
      hasAny = true;
    }
  }
  return hasAny ? out : undefined;
}

export function createPersistenceController({
  state,
  cfg,
  prefs,
  locale,
  t = (zh) => zh,
  toast,
  scheduleCompile,
  unhydratedClients,
  onClientEdited,
  onRepoReset,
}) {
  const history = createEditHistory(50);
  const subNodeCache = new Map();
  let persistTimer = null;
  let persistDirty = false;
  let historyTimer = null;
  let pendingHistoryGroup = undefined;

  const syncHistoryFlags = () => {
    state.canUndo = history.canUndo();
    state.canRedo = history.canRedo();
  };

  function rememberSubCache(rawSub) {
    const key = subCacheKey(rawSub);
    if (!key) return false;
    const liveNodesByClient = cloneRawNodeMap(rawSub.liveNodesByClient);
    const nodesByClient = cloneRawNodeMap(rawSub.nodesByClient);
    const rawInfo = toRaw(rawSub.info);
    const info = rawInfo && typeof rawInfo === "object" && !Array.isArray(rawInfo)
      ? { ...rawInfo }
      : undefined;
    const updatedAt = rawSub.updatedAt || undefined;
    const rawCounts = toRaw(rawSub.nodeCounts);
    const nodeCounts = rawCounts && typeof rawCounts === "object" && !Array.isArray(rawCounts)
      ? { ...rawCounts }
      : undefined;
    const hasNodes = Boolean(liveNodesByClient || nodesByClient);
    if (!hasNodes && !info && !updatedAt && !nodeCounts) return false;
    const prev = subNodeCache.get(key);
    const prevTs = Date.parse(prev?.updatedAt);
    const nextTs = Date.parse(updatedAt);
    const prevNewer = Number.isFinite(prevTs) && (!Number.isFinite(nextTs) || prevTs > nextTs);
    const merged = {
      liveNodesByClient: prevNewer
        ? (prev?.liveNodesByClient || liveNodesByClient)
        : (liveNodesByClient || prev?.liveNodesByClient),
      nodesByClient: prevNewer
        ? (prev?.nodesByClient || nodesByClient)
        : (nodesByClient || prev?.nodesByClient),
      info: prevNewer ? (prev?.info ?? info) : (info ?? prev?.info),
      updatedAt: prevNewer ? prev?.updatedAt : (updatedAt || prev?.updatedAt),
      nodeCounts: (prev?.nodeCounts || nodeCounts)
        ? (prevNewer ? { ...nodeCounts, ...prev?.nodeCounts } : { ...prev?.nodeCounts, ...nodeCounts })
        : undefined,
    };
    subNodeCache.delete(key);
    subNodeCache.set(key, merged);
    if (subNodeCache.size > SUB_CACHE_LIMIT) {
      const oldest = subNodeCache.keys().next().value;
      subNodeCache.delete(oldest);
    }
    return hasNodes;
  }

  function applyTheme() {
    if (typeof document === "undefined") return;
    const mode = prefs.value.theme;
    const resolved =
      mode === "system"
        ? typeof matchMedia === "function" &&
          matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : mode;
    document.documentElement.dataset.theme = resolved;
  }

  function applyLocale() {
    setGlobalLocale(locale.value);
  }

  function setLocale(next) {
    const normalized = normalizeLocale(next);
    state.project.preferences ??= defaultPreferences();
    state.project.preferences.locale = normalized;
    saveSavedLocale(normalized);
    applyLocale();
    savePrefs();
    if (state.compileResult) scheduleCompile();
    return normalized;
  }

  function toggleLocale() {
    return setLocale(locale.value === "en" ? "zh-CN" : "en");
  }

  function snapshotNow() {
    const rawProject = toRaw(state.project);
    const rawSubs = (toRaw(rawProject.subscriptions) || []).map((s) => toRaw(s));
    const strippedSubIds = new Set();
    const subscriptions = rawSubs.map((sub) => {
      if (!sub?.url) return sub;
      const { liveNodesByClient, nodesByClient, ...meta } = sub;
      if (rememberSubCache(sub)) {
        strippedSubIds.add(sub.id);
      }
      return meta;
    });
    const rawClients = toRaw(rawProject.clients) || {};
    const clients = {};
    for (const [clientId, rawClient] of Object.entries(rawClients)) {
      const c = toRaw(rawClient);
      if (!c || typeof c !== "object") {
        clients[clientId] = c;
        continue;
      }
      const rawNodes = toRaw(c.nodes) || [];
      const keptNodes = strippedSubIds.size
        ? rawNodes.filter((rawNode) => {
            const ids = nodeSubscriptionIds(toRaw(rawNode));
            return (
              !ids.length ||
              ids.includes(SUBSCRIPTION_MANUAL_ID) ||
              ids.some((id) => !strippedSubIds.has(id))
            );
          })
        : rawNodes;
      clients[clientId] = { ...c, nodes: keptNodes };
    }
    const { updatedAt, ...restProject } = rawProject;
    const project = { ...restProject, subscriptions, clients };
    return {
      project,
      pendingDnsServer: toRaw(state.pendingDnsServer),
      pendingMitmHost: state.pendingMitmHost,
      pendingMitmHostIndex: state.pendingMitmHostIndex,
      manualNodesText: state.manualNodesText || "",
      manualNodesInputFormat: state.manualNodesInputFormat || "uri",
      manualNodesTextByClient: { ...(toRaw(state.manualNodesTextByClient) || {}) },
      manualNodesErrorsByClient: { ...(toRaw(state.manualNodesErrorsByClient) || {}) },
      manualNodesWarningsByClient: { ...(toRaw(state.manualNodesWarningsByClient) || {}) },
      preview: toRaw(state.committedPreview),
    };
  }

  function checkpoint(group) {
    clearTimeout(historyTimer);
    historyTimer = null;
    pendingHistoryGroup = undefined;
    history.record(snapshotNow(), group);
    syncHistoryFlags();
  }

  function replaceBaseline() {
    clearTimeout(historyTimer);
    historyTimer = null;
    pendingHistoryGroup = undefined;
    history.replaceCurrent(snapshotNow());
    state.configRevision++;
    syncHistoryFlags();
  }

  function flushHistory() {
    if (historyTimer) {
      clearTimeout(historyTimer);
      historyTimer = null;
      history.record(snapshotNow(), pendingHistoryGroup);
      pendingHistoryGroup = undefined;
      state.configRevision++;
      syncHistoryFlags();
    }
  }

  function endEditGroup() {
    flushHistory();
    history.endGroup();
  }

  function writeStorageNow() {
    clearTimeout(persistTimer);
    persistTimer = null;
    if (typeof localStorage === "undefined") return;
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(stripSecrets(toRaw(state.project))),
      );
      if (unhydratedClients) saveUnhydratedClients(unhydratedClients);
      persistDirty = false;
    } catch {
      toast(t("浏览器存储不可用，请导出项目文件。", "Browser storage is unavailable. Please export your project file."));
    }
  }

  function schedulePersist(immediate = false) {
    state.project.updatedAt = new Date().toISOString();
    persistDirty = true;
    clearTimeout(persistTimer);
    if (immediate) {
      writeStorageNow();
    } else {
      persistTimer = setTimeout(writeStorageNow, PERSIST_DEBOUNCE_MS);
    }
  }

  function flushPersist() {
    flushHistory();
    saveNavState(state);
    if (persistDirty) writeStorageNow();
  }

  function markConfigCustom() {
    const c = cfg.value;
    if (c && !c.templateId) {
      c.templateId = "custom";
      c.templateName = "自定义配置";
    }
  }

  /** Persist user preferences without invalidating preview, adding an undo step */
  function savePrefs() {
    schedulePersist(true);
  }

  /** Discrete change (button click, toggle, select, reorder, delete, import) */
  function save({
    markCustom = false,
    immediatePersist = false,
    prefsOnly = false,
    switchingClient = false,
  } = {}) {
    if (prefsOnly) {
      savePrefs();
      return;
    }
    if (!switchingClient) onClientEdited?.(state.project.client);
    if (markCustom) markConfigCustom();
    state.configRevision++;
    checkpoint();
    schedulePersist(immediatePersist);
    scheduleCompile();
  }

  /** Continuous text typing: coalesced history + debounced storage */
  function saveTyping(groupKey, { markCustom = false } = {}) {
    onClientEdited?.(state.project.client);
    if (markCustom) markConfigCustom();
    pendingHistoryGroup = groupKey || "typing";
    clearTimeout(historyTimer);
    historyTimer = setTimeout(() => {
      historyTimer = null;
      history.record(snapshotNow(), pendingHistoryGroup);
      state.configRevision++;
      syncHistoryFlags();
    }, HISTORY_TYPING_DEBOUNCE_MS);
    schedulePersist(false);
    scheduleCompile();
  }

  function applyHistorySnapshot(snapshot, label) {
    // Capture any live remote subscription caches before replacing state.project
    for (const sub of toRaw(state.project.subscriptions) || []) {
      rememberSubCache(toRaw(sub));
    }

    const { preview, ...projectState } = snapshot;
    const changedClient = state.project.client !== snapshot.project.client;
    const livePrefs = toRaw(state.project.preferences);
    const liveBackend = state.project.backend;
    projectState.project.preferences = livePrefs
      ? clone(livePrefs)
      : defaultPreferences();
    const liveBackends = Array.isArray(projectState.project.preferences.backends)
      ? projectState.project.preferences.backends
      : [];
    const liveBackendValid =
      typeof liveBackend === "string" &&
      (liveBackend === ""
        ? liveBackends.some((b) => b?.url === "") || !liveBackends.length
        : liveBackends.some((b) => b?.url === liveBackend) || liveBackend === projectState.project.backend);
    if (liveBackendValid) {
      projectState.project.backend = liveBackend;
    } else if (!liveBackends.some((b) => b?.url === projectState.project.backend)) {
      projectState.project.backend =
        projectState.project.preferences.defaultBackend ??
        liveBackends[0]?.url ??
        "";
    }

    const restoredSubs = projectState.project.subscriptions || [];
    for (const sub of restoredSubs) {
      const cached = subNodeCache.get(subCacheKey(sub));
      if (!cached) continue;
      if (cached.liveNodesByClient && !sub.liveNodesByClient) {
        sub.liveNodesByClient = { ...cached.liveNodesByClient };
      }
      if (cached.nodesByClient && !sub.nodesByClient) {
        sub.nodesByClient = { ...cached.nodesByClient };
      }
      const cachedTs = Date.parse(cached.updatedAt);
      const subTs = Date.parse(sub.updatedAt);
      const cachedSameOrNewer = Number.isFinite(cachedTs) && (!Number.isFinite(subTs) || cachedTs >= subTs);
      const cachedNewer = Number.isFinite(cachedTs) && (!Number.isFinite(subTs) || cachedTs > subTs);
      if (cached.info && (!sub.info || cachedSameOrNewer)) {
        sub.info = { ...cached.info };
      }
      if (cached.updatedAt && (!sub.updatedAt || cachedNewer)) {
        sub.updatedAt = cached.updatedAt;
      }
      if (cached.nodeCounts) {
        sub.nodeCounts = cachedSameOrNewer
          ? { ...sub.nodeCounts, ...cached.nodeCounts }
          : { ...cached.nodeCounts, ...sub.nodeCounts };
      }
    }
    for (const [clientId, clientCfg] of Object.entries(projectState.project.clients || {})) {
      if (
        clientCfg &&
        typeof clientCfg === "object" &&
        restoredSubs.some((sub) => Array.isArray(subscriptionNodes(sub, clientId)))
      ) {
        clientCfg.nodes = mergeSubscriptionNodes(
          restoredSubs,
          clientId,
          clientCfg.nodes || [],
          { keepUncached: true },
        );
      }
    }

    state.project = projectState.project;
    state.pendingDnsServer = projectState.pendingDnsServer ?? null;
    state.pendingMitmHost = Boolean(projectState.pendingMitmHost);
    state.pendingMitmHostIndex = projectState.pendingMitmHostIndex ?? null;
    state.manualNodesText = projectState.manualNodesText || "";
    state.manualNodesInputFormat = projectState.manualNodesInputFormat || "uri";
    state.manualNodesTextByClient = { ...(projectState.manualNodesTextByClient || {}) };
    state.manualNodesErrorsByClient = { ...(projectState.manualNodesErrorsByClient || {}) };
    state.manualNodesWarningsByClient = { ...(projectState.manualNodesWarningsByClient || {}) };
    state.committedPreview = preview;
    state.previewDraft = preview?.text || "";
    state.previewVerified = preview?.text || "";
    state.previewEdited = Boolean(preview);
    state.configRevision++;
    if (!availableNavItems(state.project).some(([id]) => id === state.page)) {
      state.page = "general";
    }
    if (changedClient) {
      const nextRepoId = state.project.client === "singbox" ? "sing" : "meta";
      if (state.repoId !== nextRepoId) {
        state.repoId = nextRepoId;
        if (onRepoReset) {
          onRepoReset();
        } else {
          state.repoBusy = false;
          state.repoLoaded = state.repoFolder = state.repoError = "";
          state.repoFiles = markRaw([]);
          state.repoFolders = markRaw([]);
        }
      }
    }
    if (preview) state.compileResult = markRaw(preview);
    else scheduleCompile();
    saveNavState(state);
    schedulePersist(true);
    syncHistoryFlags();
    const actions = state.canUndo ? [{ label: t("撤销", "Undo"), onClick: undo }] : [];
    toast(label, { actions });
  }

  function undo() {
    flushHistory();
    const snapshot = history.undo();
    if (!snapshot) return false;
    applyHistorySnapshot(snapshot, t("已撤销上一步修改", "Undid last change"));
    return true;
  }

  function redo() {
    flushHistory();
    const snapshot = history.redo();
    if (!snapshot) return false;
    applyHistorySnapshot(snapshot, t("已重做修改", "Redid change"));
    return true;
  }

  function handleHistoryKeydown(event) {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey)
      return;
    if (!(event.ctrlKey || event.metaKey)) return;
    const key = String(event.key || "").toLowerCase();
    const code = event.code || "";
    const isZ = key === "z" || code === "KeyZ";
    const isY = key === "y" || code === "KeyY";
    const isUndo = isZ && !event.shiftKey;
    const isRedo = (isZ && event.shiftKey) || (isY && !event.shiftKey);
    if (!isUndo && !isRedo) return;
    if (
      state.modal.open ||
      event.target?.closest?.(
        'textarea:not([readonly]), input:not([readonly]):not([type="checkbox"]):not([type="radio"]), [contenteditable="true"]',
      )
    ) {
      return;
    }
    if (isUndo) {
      if (undo()) event.preventDefault();
    } else if (isRedo) {
      const didRedo = redo();
      if (didRedo || event.shiftKey || state.canUndo) {
        event.preventDefault();
      }
    }
  }

  function dispose() {
    flushPersist();
    clearTimeout(persistTimer);
    clearTimeout(historyTimer);
    subNodeCache.clear();
  }

  return {
    applyTheme,
    applyLocale,
    setLocale,
    toggleLocale,
    checkpoint,
    replaceBaseline,
    endEditGroup,
    save,
    savePrefs,
    saveTyping,
    flushPersist,
    hasUnsavedDraft: () => state.editorDirty || persistDirty || state.sectionEditMode && state.sectionDraft !== state.sectionBaseline,
    undo,
    redo,
    handleHistoryKeydown,
    dispose,
  };
}
