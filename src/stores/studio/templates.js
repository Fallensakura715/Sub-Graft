import { BUILTIN_TEMPLATE_NAMES, applyTemplate, publicTemplate, uid } from "../../shared/model.js";

export function createTemplateController({
  state,
  cfg,
  api,
  save,
  toast,
  navigate,
  closeModal,
}) {
  function clearPreviewState(client) {
    if (state.pendingDnsServer?.client === client) state.pendingDnsServer = null;
    if (state.project.client !== client) return;
    state.pendingMitmHost = false;
    state.pendingMitmHostIndex = null;
    state.compileResult = null;
    state.committedPreview = undefined;
    state.previewDraft = "";
    state.previewVerified = "";
    state.previewEdited = false;
    state.sectionPreviewResult = null;
    state.sectionDraft = "";
    state.sectionBaseline = "";
    state.sectionEditMode = false;
  }

  async function installTemplate(id) {
    const client = state.project.client;
    const custom = state.project.customTemplates.some(
      (t) => t.id === id && t.client === client,
    );
    if (custom) {
      return applyTemplate(state.project, id);
    }
    const previous = cfg.value;
    const result = await api(
      "/api/default-template?client=" +
        encodeURIComponent(client) +
        "&mode=" +
        encodeURIComponent(id),
    );
    result.config.nodes = previous.nodes;
    result.config.nodeWarnings = previous.nodeWarnings;
    if (Object.hasOwn(BUILTIN_TEMPLATE_NAMES, id)) {
      result.config.templateName = BUILTIN_TEMPLATE_NAMES[id];
    }
    state.project.clients[client] = result.config;
    return result.config;
  }

  async function chooseTemplate(id) {
    const client = state.project.client;
    const installed = await installTemplate(id);
    clearPreviewState(client);
    save({ immediatePersist: true });
    if (state.appView === "config" && installed?.templateName) {
      toast("已切换模板「" + installed.templateName + "」。");
    }
  }

  async function resetTemplate(id) {
    const client = state.project.client;
    await installTemplate(id);
    clearPreviewState(client);
    save({ immediatePersist: true });
  }

  function saveCustomTemplate(name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) throw Error("请填写模板名称");
    const id = uid();
    state.project.customTemplates.push({
      id,
      client: state.project.client,
      name: trimmed,
      config: publicTemplate(cfg.value),
    });
    cfg.value.templateId = id;
    cfg.value.templateName = trimmed;
    save({ immediatePersist: true });
    toast("已保存并切换至模板「" + trimmed + "」。");
  }

  function newBlankTemplate() {
    applyTemplate(state.project, "custom");
    save({ immediatePersist: true });
    navigate("config", "general");
  }

  async function createFromTemplate(id) {
    const client = state.project.client;
    const installed = await installTemplate(id);
    installed.templateName += " · 副本";
    installed.templateId = "custom";
    clearPreviewState(client);
    save({ immediatePersist: true });
    closeModal();
    if (state.project.client === client) {
      navigate("config", "general");
    }
  }

  return {
    installTemplate,
    chooseTemplate,
    resetTemplate,
    saveCustomTemplate,
    newBlankTemplate,
    createFromTemplate,
  };
}
