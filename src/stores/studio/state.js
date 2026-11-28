import { computed, reactive } from "vue";
import { CLIENTS, newProject, validateProject } from "../../shared/model.js";
import { buildBackendLink } from "../../utils/conversion.js";
import { availableNavItems } from "../../utils/nav.js";

export const LOCAL_BACKEND = "http://127.0.0.1:25500";
export const STORAGE_KEY = "subscription-studio-v1";
export const NAV_STORAGE_KEY = "subscription-studio-nav-v1";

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

export function createStudioState() {
  const initialProject = loadProject();
  initialProject.preferences ??= {
    defaultClient: "mihomo",
    defaultBackend: LOCAL_BACKEND,
    theme: "system",
    backends: [{ id: "local", name: "本地 SubConverter", url: LOCAL_BACKEND }],
  };
  const savedNav = loadNavState();
  initialProject.client =
    savedNav?.client && CLIENTS[savedNav.client]
      ? savedNav.client
      : initialProject.preferences.defaultClient;
  initialProject.backend = initialProject.preferences.defaultBackend;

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
    renamingRuleIds: new Set(),
    workspaceTabs: initialTabs,
    tabVersion: 0,
    addRowPositions: new Map(),
    pendingDnsServer: null,
    pendingMitmHost: false,
    pendingMitmHostIndex: null,
    pendingImport: null,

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

    // Conversion link state
    generatedUrl: "",
    linkPending: false,
    linkError: "",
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
  const prefs = computed(() => {
    state.project.preferences ??= {
      defaultClient: "mihomo",
      defaultBackend: LOCAL_BACKEND,
      theme: "system",
      backends: [{ id: "local", name: "本地 SubConverter", url: LOCAL_BACKEND }],
    };
    return state.project.preferences;
  });

  const isBackendDefault = computed(
    () =>
      state.project.client !== "xray" &&
      (cfg.value.backendDefault ?? !cfg.value.templateId),
  );

  const hasNodes = computed(() => {
    const c = cfg.value;
    return Boolean(
      c.nodes?.length ||
        (state.project.client === "xray" &&
          (c.sectionOverrides?.groups ||
            c.nativeExtensionEntries?.groups?.some((e) => e.values.trim()))),
    );
  });

  const conversionUrl = computed(() => {
    try {
      return isBackendDefault.value
        ? buildBackendLink(state.project)
        : state.generatedUrl;
    } catch {
      return "";
    }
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
    isBackendDefault,
    hasNodes,
    conversionUrl,
    navList,
    validationIssues,
  };
}
