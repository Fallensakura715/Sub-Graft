import { ref } from "vue";
import { newProject, validateProject } from "../shared/model.js";

export function loadProject() {
  try {
    return validateProject(
      JSON.parse(localStorage.getItem("subscription-studio-v1")),
    );
  } catch {
    return newProject();
  }
}

export function createStudioState() {
  const state = {};
  Object.assign(state, {
    viewMarkup: ref(""),
    viewVersion: ref(0),
    expandedEntries: new Set(),
    addRowPositions: new Map(),
    pendingMitmHost: false,
    pendingMitmHostIndex: null,
    project: loadProject(),
    pendingImport: null,
    pendingDnsServer: null,
    appView: "convert",
    linkClient: "",
    page: "templates",
    rulesTab: "rules",
    templateTab: "builtin",
    repoId: "",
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
    compileResult: null,
    compileBusy: false,
    compileSeq: 0,
    compileTimer: undefined,
    toastTimer: undefined,
    previewDraft: "",
    previewEdited: false,
    previewDirty: false,
    previewEditMode: false,
    previewBaseline: "",
    previewEditBaselineEdited: false,
    previewVerified: "",
    previewKind: "full",
    previewSection: "",
    sectionReturnPage: "templates",
    sectionPreviewResult: null,
    sectionDraft: "",
    sectionBaseline: "",
    sectionEditMode: false,
  });
  state.linkClient = "";
  if (state.project.preferences) {
    state.project.client = state.project.preferences.defaultClient;
    state.project.backend = state.project.preferences.defaultBackend;
  }
  state.repoId = state.project.client === "singbox" ? "sing" : "meta";
  return state;
}
