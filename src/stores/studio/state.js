import { computed, reactive } from "vue";
import { CLIENTS, newBuiltinBackend, newProject, validateProject } from "../../shared/model.js";
import { availableNavItems } from "../../utils/nav.js";

export const STORAGE_KEY = "subscription-studio-v1";
export const NAV_STORAGE_KEY = "subscription-studio-nav-v1";
const BACKEND_PROMPT_KEY = "subscription-studio-backend-prompt-v1";

export function shouldShowBackendPrompt() {
  try {
    const status = localStorage.getItem(BACKEND_PROMPT_KEY);
    if (status) return status === "pending";
    if (localStorage.getItem(STORAGE_KEY)) return false;
    localStorage.setItem(BACKEND_PROMPT_KEY, "pending");
  } catch {}
  return true;
}

export function dismissBackendPrompt() {
  try {
    localStorage.setItem(BACKEND_PROMPT_KEY, "dismissed");
  } catch {}
}

const VALID_VIEWS = new Set(["convert", "config", "settings"]);

export function loadNavState() {
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(NAV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function saveNavState(state) {
  try {
    if (typeof sessionStorage === "undefined") return;
    const tabs = {};
    if (state.workspaceTabs instanceof Map) {
      for (const [k, v] of state.workspaceTabs.entries()) {
        if (typeof k === "string" && typeof v === "string") tabs[k] = v;
      }
    }
    sessionStorage.setItem(
      NAV_STORAGE_KEY,
      JSON.stringify({
        appView: state.appView,
        page: state.page,
        client: state.project?.client,
        tabs,
      }),
    );
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function loadProject() {
  try {
    if (typeof localStorage === "undefined") return newProject();
    return validateProject(JSON.parse(localStorage.getItem(STORAGE_KEY)));
  } catch {
    return newProject();
  }
}

export const defaultPreferences = () => ({
  defaultClient: "mihomo",
  defaultBackend: "",
  theme: "system",
  backends: [newBuiltinBackend()],
});

export function createStudioState() {
  const initialProject = loadProject();
  initialProject.preferences ??= defaultPreferences();
  const savedNav = loadNavState();
  initialProject.client =
    savedNav?.client && CLIENTS[savedNav.client]
      ? savedNav.client
      : initialProject.client;

  const initialAppView = VALID_VIEWS.has(savedNav?.appView)
    ? savedNav.appView
    : "convert";
  const allowedPages = availableNavItems(initialProject).map(([id]) => id);
  const initialPage =
    typeof savedNav?.page === "string" && allowedPages.includes(savedNav.page)
      ? savedNav.page
      : "general";
  const initialTabs = new Map();
  if (savedNav?.tabs && typeof savedNav.tabs === "object") {
    for (const [k, v] of Object.entries(savedNav.tabs)) {
      if (typeof v === "string") initialTabs.set(k, v);
    }
  }

  const state = reactive({
    project: initialProject,
    appView: initialAppView,
    page: initialPage,
    expandedEntries: new Set(),
    workspaceTabs: initialTabs,
    tabVersion: 0,
    addRowPositions: new Map(),
    pendingDnsServer: null,
    pendingMitmHost: false,
    pendingMitmHostIndex: null,

    // Repository / rule picker state
    repoId: initialProject.client === "singbox" ? "sing" : "meta",
    repoFiles: [],
    repoFolders: [],
    repoFolder: "",
    repoLoaded: "",
    repoSearch: "",
    repoExt: "compatible",
    repoBusy: false,
    repoError: "",
    selectedFiles: new Set(),
    selectionFiles: new Map(),
    activeRuleId: null,

    // Preview & compilation state
    compileResult: null,
    compileBusy: false,
    committedPreview: undefined,
    previewDraft: "",
    previewVerified: "",
    previewEdited: false,
    previewSection: "",
    sectionPreviewResult: null,
    sectionDraft: "",
    sectionBaseline: "",
    sectionEditMode: false,

    editorDirty: false,
    editedSources: new Set(),
    refreshingSourceIds: new Set(),
    refreshingAll: false,

    // Undo / Redo reactive indicators
    canUndo: false,
    canRedo: false,

    // Modal & Toast
    modal: {
      open: false,
      kind: "",
      title: "",
      props: {},
    },
    toast: {
      visible: false,
      message: "",
      actions: [],
    },
  });

  const cfg = computed(() => state.project.clients[state.project.client]);
  const fallbackPrefs = defaultPreferences();
  const prefs = computed(() => state.project.preferences || fallbackPrefs);

  const hasNodes = computed(() => {
    const c = cfg.value;
    return Boolean(
      c.nodes?.length ||
        (state.project.client === "xray" &&
          (c.sectionOverrides?.groups ||
            c.nativeExtensionEntries?.groups?.some((e) => e.values.trim()))),
    );
  });

  const navList = computed(() => availableNavItems(state.project));

  const validationIssues = computed(() => {
    const res = state.compileResult;
    if (!res || res.client !== state.project.client || !res.errors?.length)
      return [];
    if (Array.isArray(res.errorDetails) && res.errorDetails.length) {
      return res.errorDetails;
    }
    return res.errors.map((message) => ({ message, section: "" }));
  });

  return {
    state,
    cfg,
    prefs,
    hasNodes,
    navList,
    validationIssues,
  };
}
