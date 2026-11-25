import { $, esc } from "./helpers.js";
import { clone } from "../shared/model.js";
import { download } from "./backup.js";

export function compileMessages(result) {
  const { errors = [], warnings = [] } = result || {};
  if (!errors.length && !warnings.length) return "";
  const notice = (message, severity, label) =>
    '<li class="compile-notice ' + severity + '"><strong>' + label + '</strong><span>' + esc(message) + '</span></li>';
  const messages = [
    ...errors.map((message) => notice(message, "error", "错误")),
    ...warnings.map((message) => notice(message, "warning", "提示")),
  ].join("");
  return '<ul class="compile-notices" aria-label="配置提示">' + messages + "</ul>";
}

export function createPreview({
  state,
  layout: layoutFeature,
  session: sessionFeature,
  forms: formsFeature,
}) {
  async function generatePreview(mode = "template", notify = true) {
    const key = state.project.client,
      seq = ++state.compileSeq;
    state.compileBusy = true;
    if (state.page !== "preview") {
      state.page = "preview";
      layoutFeature.render();
    }
    const out = $("#config-preview");
    if (out)
      out.value = "正在生成 " + (mode === "full" ? "完整配置" : "模板") + "…";
    try {
      const configPayload = clone(state.project.clients[key]);
      if (!configPayload.templateId) configPayload.templateId = "custom";
      const result = await sessionFeature.api("/api/compile", {
        client: key,
        config: configPayload,
        mode,
      });
      if (seq !== state.compileSeq || key !== state.project.client) return null;
      state.compileResult = { ...result, mode, client: key };
      state.previewDraft = result.text || "";
      state.previewEdited = false;
      state.committedPreview = undefined;
      state.previewDirty = false;
      state.previewEditMode = false;
      state.previewBaseline = state.previewDraft;
      state.previewEditBaselineEdited = false;
      state.previewVerified = "";
      layoutFeature.render();
      if (result.errors.length)
        layoutFeature.showValidationTarget(result.errors);
      if (notify)
        sessionFeature.toast(
          result.errors.length ? "请先修正配置问题。" : "配置已生成。",
        );
      return result;
    } catch (e) {
      if (seq !== state.compileSeq) return null;
      state.compileResult = {
        errors: [e.message],
        warnings: [],
        text: "",
        mode,
        client: key,
      };
      state.previewDraft = "";
      state.previewEdited = false;
      state.previewDirty = false;
      state.previewEditMode = false;
      state.previewBaseline = "";
      state.previewEditBaselineEdited = false;
      state.previewVerified = "";
      layoutFeature.render();
      return state.compileResult;
    } finally {
      state.compileBusy = false;
    }
  }

  async function generateSectionPreview(section) {
    const client = state.project.client,
      seq = ++state.compileSeq;
    state.sectionEditMode = false;
    state.sectionPreviewResult = { errors: [], warnings: [], text: "" };
    state.sectionDraft = "";
    try {
      const configPayload = clone(formsFeature.cfg());
      if (!configPayload.templateId) configPayload.templateId = "custom";
      const result = await sessionFeature.api("/api/compile-section", {
        client,
        config: configPayload,
        section,
      });
      if (
        seq !== state.compileSeq ||
        client !== state.project.client ||
        state.previewSection !== section
      )
        return null;
      state.sectionPreviewResult = result;
      state.sectionDraft = result.text ?? "";
      state.sectionBaseline = state.sectionDraft;
      return result;
    } catch (error) {
      if (seq !== state.compileSeq) return null;
      state.sectionPreviewResult = {
        errors: [error.message],
        warnings: [],
        text: "",
      };
      state.sectionDraft = "";
      return state.sectionPreviewResult;
    }
  }

  function updatePreview() {
    requestAnimationFrame(() => {
      const el = $("#config-preview");
      if (el && el.value !== (state.previewDraft || ""))
        el.value = state.previewDraft || "";
      if (
        el &&
        state.previewVerified &&
        state.previewVerified === state.previewDraft
      )
        el.closest(".code-editor-wrap")
          ?.querySelector("[data-editor-status]")
          ?.replaceChildren("配置有效");
    });
  }

  function downloadConfig() {
    if (state.previewEditMode) throw Error("请先保存或取消预览编辑");
    if (
      !state.compileResult?.text ||
      state.compileResult.errors.length ||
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

  return {
    generatePreview,
    generateSectionPreview,
    updatePreview,
    downloadConfig,
  };
}
