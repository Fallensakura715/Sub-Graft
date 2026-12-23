import { resolveLocale } from "../../shared/i18n.js";
import { CLIENTS, isSingboxClient } from "../../shared/model.js";
import { availableNavItems } from "../../utils/nav.js";
import { saveNavState } from "./state.js";

export function createNavigationController({ state, locale, getHandlers }) {
  const currentLocale = () => locale?.value ?? resolveLocale(state?.project?.preferences?.locale);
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
    state.modal.open = false;
    state.modal.kind = "";
    state.modal.title = "";
    state.modal.props = {};
  }

  function navigate(view, page, settingsTarget = "") {
    state.settingsTarget = view === "settings" ? settingsTarget : "";
    state.appView = view;
    if (page) state.page = page;
    if (
      view === "config" &&
      !availableNavItems(state.project, currentLocale()).some(([id]) => id === state.page)
    ) {
      state.page = "general";
    }
    if (state.appView === "config" && state.page === "preview") {
      if (!state.previewEdited) {
        void getHandlers().generatePreview(undefined, false);
      }
    } else {
      getHandlers().resetCompileTimer();
    }
    saveNavState(state);
    return true;
  }

  function switchClient(id, { deferSave = false } = {}) {
    if (!CLIENTS[id] || state.project.client === id) return;
    const handlers = getHandlers();
    state.project.client = id;
    if (isSingboxClient(id)) state.lastSingboxVariant = id;
    state.sectionEditMode = false;
    if (!availableNavItems(state.project, currentLocale()).some(([navId]) => navId === state.page)) {
      state.page = "general";
    }
    state.repoError = "";
    state.compileResult = null;
    state.previewDraft = "";
    state.previewEdited = false;
    state.previewVerified = "";
    handlers.resetCompileTimer();
    const nextRepoId = isSingboxClient(id) ? "sing" : "meta";
    if (state.repoId !== nextRepoId) {
      state.repoId = nextRepoId;
      handlers.resetRepo?.();
    }
    state.selectedFiles.clear();
    state.activeRuleId = null;
    saveNavState(state);
    if (!deferSave) handlers.save({ switchingClient: true });
    void handlers.hydrateInitialPreset?.(id);
  }

  function switchUiClient(uiId, opts) {
    if (uiId === "singbox") {
      if (isSingboxClient(state.project.client)) return;
      const target = isSingboxClient(state.lastSingboxVariant)
        ? state.lastSingboxVariant
        : "singbox";
      switchClient(target, opts);
      return;
    }
    switchClient(uiId, opts);
  }

  function jumpToValidationSection(target, issue = {}) {
    if (!target) return;
    if (target === "subscriptions" || target === "convert") {
      navigate("convert");
    } else {
      if (state.project.client === "clash") {
        const { setTab, revealEntry } = getHandlers();
        if (target === "dns") {
          const policy = issue.field === "proxyPolicies";
          setTab("clash-dns", policy ? "policies" : "resolvers");
          if (policy && issue.entryId != null) revealEntry("dns.proxyPolicies", issue.entryId);
        } else if (target === "inbounds" && ["redirPort", "tproxyPort"].includes(issue.field)) {
          revealEntry("more", "clash-inbound-more");
        }
      }
      navigate("config", target);
    }
  }

  return {
    openModal,
    closeModal,
    navigate,
    switchClient,
    switchUiClient,
    jumpToValidationSection,
  };
}
