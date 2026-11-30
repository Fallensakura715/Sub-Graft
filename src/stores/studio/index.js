import { inject, provide } from "vue";
import { apiRequest } from "../../utils/api.js";
import { createStudioState, loadProject } from "./state.js";
import { createPersistenceController } from "./persistence.js";
import { createConversionLinkController } from "./conversion-link.js";
import { createNavigationController } from "./navigation.js";
import { createPreviewController } from "./preview.js";
import { createTemplateController } from "./templates.js";
import { createSubscriptionController } from "./subscriptions.js";
import { createRepositoryController } from "./repository.js";
import { createConfigMutations } from "./config-mutations.js";
import { createBackupController } from "./backup.js";

export { loadProject };

export const STUDIO_KEY = Symbol("subscription-studio");

export function createStudioStore() {
  const {
    state,
    cfg,
    prefs,
    isBackendDefault,
    hasNodes,
    conversionUrl,
    navList,
    validationIssues,
  } = createStudioState();

  let toastTimer = null;

  function dismissToast() {
    clearTimeout(toastTimer);
    state.toast.visible = false;
  }

  function toast(message, { actions = [], duration } = {}) {
    state.toast.message = String(message || "");
    state.toast.actions = Array.isArray(actions) ? actions : [];
    state.toast.visible = true;
    clearTimeout(toastTimer);
    const delay =
      duration ?? (state.toast.actions.length ? 4800 : 3600);
    toastTimer = setTimeout(dismissToast, delay);
  }

  const conversionLink = createConversionLinkController({
    state,
    cfg,
    isBackendDefault,
    hasNodes,
    api: apiRequest,
  });

  // Late-bound controller references break mutual dependencies cleanly
  let preview;
  let repository;
  let persistence;

  const navigation = createNavigationController({
    state,
    getHandlers: () => ({
      clearRulePicker: () => repository.clearRulePicker(),
      generatePreview: (mode, notify) => preview.generatePreview(mode, notify),
      resetCompileTimer: () => preview.resetCompileTimer(),
      save: (opts) => persistence.save(opts),
    }),
  });

  persistence = createPersistenceController({
    state,
    cfg,
    prefs,
    toast,
    scheduleCompile: () => preview.scheduleCompile(),
    updateConversionLink: (immediate) =>
      conversionLink.updateConversionLink(immediate),
  });

  preview = createPreviewController({
    state,
    cfg,
    api: apiRequest,
    toast,
    checkpoint: persistence.checkpoint,
    save: persistence.save,
    closeModal: navigation.closeModal,
  });

  const templates = createTemplateController({
    state,
    cfg,
    api: apiRequest,
    save: persistence.save,
    toast,
    navigate: navigation.navigate,
    closeModal: navigation.closeModal,
  });

  const subscriptions = createSubscriptionController({
    state,
    cfg,
    conversionUrl,
    api: apiRequest,
    save: persistence.save,
    toast,
    closeModal: navigation.closeModal,
    updateConversionLink: conversionLink.updateConversionLink,
  });

  repository = createRepositoryController({
    state,
    cfg,
    api: apiRequest,
    save: persistence.save,
    toast,
    openModal: navigation.openModal,
    closeModal: navigation.closeModal,
  });

  const mutations = createConfigMutations({
    state,
    cfg,
    save: persistence.save,
    toast,
    openRulePicker: repository.openRulePicker,
    syncSubscriptionNodes: subscriptions.syncSubscriptionNodes,
  });

  const backup = createBackupController({
    state,
    save: persistence.save,
    toast,
    openModal: navigation.openModal,
    closeModal: navigation.closeModal,
  });

  function dispose() {
    persistence.dispose();
    conversionLink.dispose();
    preview.dispose();
    mutations.dispose();
    clearTimeout(toastTimer);
  }

  // Record initial state baseline for undo/redo
  persistence.checkpoint();

  return {
    state,
    cfg,
    prefs,
    isBackendDefault,
    hasNodes,
    conversionUrl,
    navList,
    validationIssues,
    toast,
    dismissToast,
    api: apiRequest,
    ...persistence,
    ...navigation,
    updateConversionLink: conversionLink.updateConversionLink,
    ...mutations,
    generatePreview: preview.generatePreview,
    savePreviewEdit: preview.savePreviewEdit,
    generateSectionPreview: preview.generateSectionPreview,
    applySectionEdit: preview.applySectionEdit,
    currentPullUrl: preview.currentPullUrl,
    currentPullToken: preview.currentPullToken,
    publishConfig: preview.publishConfig,
    revokePullLink: preview.revokePullLink,
    downloadConfig: preview.downloadConfig,
    copyConfig: preview.copyConfig,
    ...templates,
    nodesText: subscriptions.nodesText,
    refreshSources: subscriptions.refreshSources,
    saveSource: subscriptions.saveSource,
    deleteSource: subscriptions.deleteSource,
    saveNodesFromEditor: subscriptions.saveNodesFromEditor,
    exportNodes: subscriptions.exportNodes,
    copyConversionLink: subscriptions.copyConversionLink,
    importConversionLink: subscriptions.importConversionLink,
    ...repository,
    ...backup,
    dispose,
  };
}

export function provideStudio() {
  const store = createStudioStore();
  provide(STUDIO_KEY, store);
  return store;
}

export function useStudio() {
  const store = inject(STUDIO_KEY);
  if (!store) throw new Error("useStudio() must be used inside provideStudio()");
  return store;
}
