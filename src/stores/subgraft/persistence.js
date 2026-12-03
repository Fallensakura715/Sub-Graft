import { stripSecrets } from "../../shared/model.js";
import { createEditHistory } from "../../utils/history.js";
import { availableNavItems } from "../../utils/nav.js";
import { STORAGE_KEY, defaultPreferences, saveNavState, saveUnhydratedClients } from "./state.js";

const PERSIST_DEBOUNCE_MS = 600;
const HISTORY_TYPING_DEBOUNCE_MS = 350;

export function createPersistenceController({
  state,
  cfg,
  prefs,
  toast,
  scheduleCompile,
  unhydratedClients,
  onClientEdited,
}) {
  const history = createEditHistory(50);
  let persistTimer = null;
  let persistDirty = false;
  let historyTimer = null;
  let pendingHistoryGroup = undefined;

  const syncHistoryFlags = () => {
    state.canUndo = history.canUndo();
    state.canRedo = history.canRedo();
  };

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

  function snapshotNow() {
    const { updatedAt, ...project } = state.project;
    return {
      project,
      pendingDnsServer: state.pendingDnsServer,
      pendingMitmHost: state.pendingMitmHost,
      pendingMitmHostIndex: state.pendingMitmHostIndex,
      manualNodesText: state.manualNodesText || "",
      manualNodesInputFormat: state.manualNodesInputFormat || "uri",
      manualNodesTextByClient: { ...(state.manualNodesTextByClient || {}) },
      manualNodesErrorsByClient: { ...(state.manualNodesErrorsByClient || {}) },
      manualNodesWarningsByClient: { ...(state.manualNodesWarningsByClient || {}) },
      preview: state.committedPreview,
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
    syncHistoryFlags();
  }

  function flushHistory() {
    if (historyTimer) {
      clearTimeout(historyTimer);
      historyTimer = null;
      history.record(snapshotNow(), pendingHistoryGroup);
      pendingHistoryGroup = undefined;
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
        JSON.stringify(stripSecrets(state.project)),
      );
      if (unhydratedClients) saveUnhydratedClients(unhydratedClients);
      persistDirty = false;
    } catch {
      toast("浏览器存储不可用，请导出项目文件。");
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
      syncHistoryFlags();
    }, HISTORY_TYPING_DEBOUNCE_MS);
    schedulePersist(false);
    scheduleCompile();
  }

  function applyHistorySnapshot(snapshot, label) {
    const { preview, ...projectState } = snapshot;
    const changedClient = state.project.client !== snapshot.project.client;
    projectState.project.preferences ??= defaultPreferences();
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
    if (!availableNavItems(state.project).some(([id]) => id === state.page)) {
      state.page = "general";
    }
    if (changedClient) {
      state.repoId = state.project.client === "singbox" ? "sing" : "meta";
      state.repoLoaded = state.repoFolder = state.repoError = "";
      state.repoFiles = [];
      state.repoFolders = [];
    }
    if (preview) state.compileResult = preview;
    else scheduleCompile();
    saveNavState(state);
    schedulePersist(true);
    syncHistoryFlags();
    const actions = state.canUndo ? [{ label: "撤销", onClick: undo }] : [];
    toast(label, { actions });
  }

  function undo() {
    flushHistory();
    const snapshot = history.undo();
    if (!snapshot) return false;
    applyHistorySnapshot(snapshot, "已撤销上一步修改");
    return true;
  }

  function redo() {
    flushHistory();
    const snapshot = history.redo();
    if (!snapshot) return false;
    applyHistorySnapshot(snapshot, "已重做修改");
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
  }

  return {
    applyTheme,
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
