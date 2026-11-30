import { CLIENTS } from "../../shared/model.js";
import { availableNavItems } from "../../utils/nav.js";
import { saveNavState } from "./state.js";

export function createNavigationController({ state, getHandlers }) {
  function openModal(kind, title, props = {}) {
    state.modal.kind = kind;
    state.modal.title = title;
    state.modal.props = props;
    state.modal.open = true;
  }

  function closeModal() {
    if (state.modal.kind === "section-preview" && state.sectionEditMode) {
      state.sectionDraft = state.sectionBaseline;
      state.sectionEditMode = false;
    }
    if (state.modal.kind === "rule-picker") {
      getHandlers().clearRulePicker();
    }
    if (state.modal.kind === "encrypted-import") {
      state.pendingImport = null;
    }
    state.modal.open = false;
    state.modal.kind = "";
    state.modal.title = "";
    state.modal.props = {};
  }

  function navigate(view, page) {
    state.appView = view;
    if (page) state.page = page;
    if (
      view === "config" &&
      !availableNavItems(state.project).some(([id]) => id === state.page)
    ) {
      state.page = "general";
    }
    if (view === "config" && state.page === "preview" && !state.previewEdited) {
      void getHandlers().generatePreview("template", false);
    }
    saveNavState(state);
    return true;
  }

  function switchClient(id, { deferSave = false } = {}) {
    if (!CLIENTS[id] || state.project.client === id) return;
    const handlers = getHandlers();
    state.project.client = id;
    state.sectionEditMode = false;
    state.committedPreview = undefined;
    if (!availableNavItems(state.project).some(([navId]) => navId === state.page)) {
      state.page = "general";
    }
    state.repoError = "";
    state.compileResult = null;
    state.previewDraft = "";
    state.previewEdited = false;
    state.previewVerified = "";
    handlers.resetCompileTimer();
    state.repoId = id === "singbox" ? "sing" : "meta";
    state.repoFiles = [];
    state.repoFolders = [];
    state.repoFolder = "";
    state.repoLoaded = "";
    state.selectedFiles.clear();
    state.activeRuleId = null;
    saveNavState(state);
    if (!deferSave) handlers.save();
  }

  function jumpToValidationSection(target) {
    if (!target) return;
    if (target === "convert") {
      navigate("convert");
    } else {
      navigate("config", target);
    }
  }

  function showValidationTarget(errorDetails) {
    const target = (errorDetails || [])
      .map((item) => item?.section)
      .find(Boolean);
    if (target) jumpToValidationSection(target);
  }

  return {
    openModal,
    closeModal,
    navigate,
    switchClient,
    jumpToValidationSection,
    showValidationTarget,
  };
}
