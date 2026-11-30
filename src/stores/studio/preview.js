import { CLIENTS, clone } from "../../shared/model.js";
import { download } from "../../utils/backup.js";

export function createPreviewController({
  state,
  cfg,
  api,
  toast,
  checkpoint,
  save,
  closeModal,
}) {
  let compileTimer = null;
  let compileSeq = 0;
  let sectionPreviewSeq = 0;

  function fullPreviewSources(client, mode) {
    if (mode !== "full" || !CLIENTS[client].remoteSubscriptions) return {};
    return {
      sources: state.project.subscriptions
        .filter((source) => source.url)
        .map(({ id, url }) => ({ id, url })),
    };
  }

  function resetCompileTimer() {
    compileSeq++;
    clearTimeout(compileTimer);
  }

  function scheduleCompile() {
    clearTimeout(compileTimer);
    state.compileResult = null;
    compileSeq++;
    if (
      state.appView === "config" &&
      state.page === "preview" &&
      !state.previewEdited
    ) {
      compileTimer = setTimeout(() => generatePreview("template", false), 600);
    }
  }

  async function generatePreview(mode = "template", notify = true) {
    const key = state.project.client;
    const seq = ++compileSeq;
    state.compileBusy = true;
    if (state.appView !== "config" || state.page !== "preview") {
      state.appView = "config";
      state.page = "preview";
    }
    try {
      const configPayload = clone(state.project.clients[key]);
      if (!configPayload.templateId) configPayload.templateId = "custom";
      const result = await api("/api/compile", {
        client: key,
        config: configPayload,
        mode,
        ...fullPreviewSources(key, mode),
      });
      if (seq !== compileSeq || key !== state.project.client) return null;
      state.compileResult = { ...result, mode, client: key };
      state.previewDraft = result.text || "";
      state.previewEdited = false;
      state.committedPreview = undefined;
      state.previewVerified = "";
      if (notify && !result.errors?.length) toast("配置已生成。");
      return result;
    } catch (error) {
      if (seq !== compileSeq) return null;
      state.compileResult = {
        errors: [error.message],
        errorDetails: [{ message: error.message, section: "" }],
        warnings: [],
        text: "",
        mode,
        client: key,
      };
      state.previewDraft = "";
      state.previewEdited = false;
      state.previewVerified = "";
      return state.compileResult;
    } finally {
      if (seq === compileSeq) state.compileBusy = false;
    }
  }

  async function savePreviewEdit(nextText, { closeModal: shouldClose = true } = {}) {
    if (!state.compileResult?.text) throw Error("请先生成配置预览");
    const key = state.project.client;
    const mode = state.compileResult.mode || "template";
    const text = nextText !== undefined ? String(nextText) : state.previewDraft;
    const result = await api("/api/compile", {
      client: key,
      config: clone(cfg.value),
      mode,
      ...fullPreviewSources(key, mode),
      configText: text,
    });
    if (key !== state.project.client) return result;
    if (result.errors?.length) {
      return result;
    }
    state.compileResult = { ...result, mode, client: key };
    state.previewDraft = result.text || text;
    state.previewVerified = state.previewDraft;
    state.previewEdited = true;
    state.committedPreview = state.compileResult;
    checkpoint();
    if (shouldClose) closeModal();
    toast("配置修改已保存。");
    return result;
  }

  async function generateSectionPreview(section) {
    const client = state.project.client;
    const seq = ++sectionPreviewSeq;
    state.previewSection = section;
    state.sectionEditMode = false;
    state.sectionPreviewResult = { errors: [], warnings: [], text: "" };
    state.sectionDraft = "";
    try {
      const configPayload = clone(cfg.value);
      if (!configPayload.templateId) configPayload.templateId = "custom";
      const result = await api("/api/compile-section", {
        client,
        config: configPayload,
        section,
      });
      if (
        seq !== sectionPreviewSeq ||
        client !== state.project.client ||
        state.previewSection !== section
      )
        return null;
      state.sectionPreviewResult = result;
      state.sectionDraft = result.text ?? "";
      state.sectionBaseline = state.sectionDraft;
      return result;
    } catch (error) {
      if (seq !== sectionPreviewSeq) return null;
      state.sectionPreviewResult = {
        errors: [error.message],
        warnings: [],
        text: "",
      };
      state.sectionDraft = "";
      return state.sectionPreviewResult;
    }
  }

  async function applySectionEdit({ closeModal: shouldClose = true } = {}) {
    const nextText = state.sectionDraft;
    const result = await api("/api/apply-section", {
      client: state.project.client,
      section: state.previewSection,
      text: nextText,
      config: clone(cfg.value),
    });
    if (result.errors?.length) return result;
    state.sectionBaseline = nextText;
    const current = cfg.value;
    if (result.config && typeof result.config === "object") {
      Object.assign(current, result.config);
    }
    if (result.exactMatch) {
      if (current.sectionOverrides)
        delete current.sectionOverrides[state.previewSection];
    } else {
      (current.sectionOverrides ??= {})[state.previewSection] = nextText;
    }
    if (shouldClose) {
      state.sectionEditMode = false;
    }
    state.previewEdited = false;
    state.compileResult = null;
    save({ markCustom: true });
    if (shouldClose) closeModal();
    toast(
      result.exactMatch
        ? "本部分配置已同步到表单并保存。"
        : "本部分配置已同步保存（已保留额外自定义字段）。",
    );
    return result;
  }

  function currentPullUrl() {
    try {
      return (
        sessionStorage.getItem(
          "subscription-studio-link:" + state.project.client,
        ) || ""
      );
    } catch {
      return "";
    }
  }

  function currentPullToken() {
    const match = currentPullUrl().match(/\/s\/([A-Za-z0-9_-]{32})$/);
    return match?.[1] || "";
  }

  async function publishConfig(baseInput) {
    const configText =
      state.page === "preview" &&
      state.previewDraft &&
      (state.previewVerified ||
        state.previewDraft !== state.compileResult?.text)
        ? state.previewDraft
        : undefined;
    const result =
      configText !== undefined
        ? await api("/api/compile", {
            client: state.project.client,
            config: clone(cfg.value),
            mode: "full",
            ...fullPreviewSources(state.project.client, "full"),
            configText,
          })
        : await generatePreview("full", false);
    if (!result || result.errors?.length)
      throw Error(result?.errors?.join("；") || "完整配置生成失败");
    const base = (
      baseInput ||
      state.project.publicBaseUrl ||
      location.origin
    ).trim();
    const token = currentPullToken();
    const published = await api("/api/publish", {
      client: state.project.client,
      config: clone(cfg.value),
      ...fullPreviewSources(state.project.client, "full"),
      ...(configText !== undefined ? { configText } : {}),
      token,
      baseUrl: base,
    });
    state.project.publicBaseUrl = base;
    sessionStorage.setItem(
      "subscription-studio-link:" + state.project.client,
      published.url,
    );
    toast(token ? "订阅链接已更新。" : "已发布客户端拉取链接。");
    return published.url;
  }

  async function revokePullLink() {
    const token = currentPullToken();
    if (!token) throw Error("当前没有可撤销的链接");
    await api("/api/publish/revoke", { token });
    sessionStorage.removeItem(
      "subscription-studio-link:" + state.project.client,
    );
    toast("订阅链接已撤销。");
  }

  function downloadConfig() {
    if (
      !state.compileResult?.text ||
      state.compileResult.errors?.length ||
      (state.previewDraft !== state.compileResult.text &&
        state.previewVerified !== state.previewDraft)
    )
      throw Error("请先生成有效配置");
    download(
      state.project.client +
        "-" +
        state.compileResult.mode +
        "." +
        state.compileResult.extension,
      state.previewDraft || state.compileResult.text,
      state.compileResult.extension === "json"
        ? "application/json"
        : "text/plain",
    );
  }

  async function copyConfig() {
    if (
      !state.compileResult?.text ||
      state.compileResult.errors?.length ||
      (state.previewDraft !== state.compileResult.text &&
        state.previewVerified !== state.previewDraft)
    )
      throw Error("请先生成有效配置");
    await navigator.clipboard.writeText(
      state.previewDraft || state.compileResult.text,
    );
    toast("配置已复制。");
  }

  function dispose() {
    clearTimeout(compileTimer);
    compileSeq++;
    sectionPreviewSeq++;
  }

  return {
    resetCompileTimer,
    scheduleCompile,
    generatePreview,
    savePreviewEdit,
    generateSectionPreview,
    applySectionEdit,
    currentPullUrl,
    currentPullToken,
    publishConfig,
    revokePullLink,
    downloadConfig,
    copyConfig,
    dispose,
  };
}
