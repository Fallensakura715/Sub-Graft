import { applyTemplate, publicTemplate, uid } from "../../shared/model.js";

export function createTemplateController({
  state,
  cfg,
  api,
  save,
  toast,
  navigate,
  closeModal,
}) {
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
    state.project.clients[client] = result.config;
    return result.config;
  }

  async function chooseTemplate(id) {
    const key = state.project.client;
    const installed = await installTemplate(id);
    state.project.clients[key].backendDefault = false;
    if (state.project.client === key) {
      state.compileResult = null;
      state.previewDraft = "";
      state.previewEdited = false;
    }
    save({ immediatePersist: true });
    if (state.appView === "config" && installed?.templateName) {
      toast("已切换模板「" + installed.templateName + "」。");
    }
  }

  async function resetTemplate(id) {
    const client = state.project.client;
    const { backendDefault } = cfg.value;
    const config = await installTemplate(id);
    config.backendDefault = backendDefault;
    if (state.pendingDnsServer?.client === client) state.pendingDnsServer = null;
    if (state.project.client === client) {
      state.pendingMitmHost = false;
      state.pendingMitmHostIndex = null;
      state.committedPreview = undefined;
      state.previewDraft = "";
      state.previewVerified = "";
      state.previewEdited = false;
      state.sectionPreviewResult = null;
      state.sectionDraft = "";
      state.sectionBaseline = "";
      state.sectionEditMode = false;
    }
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
    cfg.value.backendDefault = false;
    save({ immediatePersist: true });
    toast("已保存并切换至模板「" + trimmed + "」。");
  }

  function newBlankTemplate() {
    applyTemplate(state.project, "custom");
    cfg.value.backendDefault = false;
    save({ immediatePersist: true });
    navigate("config", "general");
  }

  async function createFromTemplate(id) {
    await installTemplate(id);
    cfg.value.backendDefault = false;
    cfg.value.templateName += " · 副本";
    cfg.value.templateId = "custom";
    save({ immediatePersist: true });
    closeModal();
    navigate("config", "general");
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
