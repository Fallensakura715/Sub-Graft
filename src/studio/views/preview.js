import { CLIENTS } from "../../shared/model.js";
import { icon, esc } from "../helpers.js";
import { compileMessages } from "../preview.js";

export function createPreviewViews({
  state,
  forms: formsFeature,
  layout: layoutFeature,
}) {
  function previewView() {
    const client = CLIENTS[state.project.client],
      fileName = esc(client.name + "." + client.ext),
      disabled = state.previewEditMode ? "disabled" : "",
      editingActions = state.previewEditMode
        ? formsFeature.button("取消", "cancel-preview-edit", "small") +
          formsFeature.button("保存", "save-preview-edit", "small primary")
        : formsFeature.button(
            icon("edit"),
            "begin-preview-edit",
            "ghost icon-button",
            'aria-label="编辑配置" title="编辑配置"' +
              (state.compileResult?.text && !state.compileResult.errors.length ? "" : " disabled"),
          );
    return (
      layoutFeature.heading(
        "完整配置",
        "",
        formsFeature.button("模板预览", "preview-template", "", disabled) +
          formsFeature.button("生成完整配置", "preview-full", "soft-primary", disabled) +
          formsFeature.button("发布 / 导出", "export-open", "primary", disabled),
      ) +
      '<section class="full-config-editor" aria-label="配置文件"><div class="config-file-bar"><h2>' +
        icon("fileCode") + '<span class="config-file-name" title="' + fileName + '">' +
        '<span class="config-file-stem">' + esc(client.name) + '</span><span class="config-file-extension">.' +
        esc(client.ext) + '</span></span></h2><div class="row">' +
        editingActions +
        formsFeature.button(icon("copy"), "copy-config", "ghost icon-button", 'aria-label="复制配置" title="复制配置" ' + disabled) +
        formsFeature.button(icon("download"), "download-config", "ghost icon-button", 'aria-label="下载配置" title="下载配置" ' + disabled) +
        '</div></div><div id="compile-messages" class="config-messages">' +
        compileMessages(state.compileResult) +
        '</div>' +
        formsFeature.codeEditor(
          state.previewDraft,
          client.ext,
          "preview",
          'id="config-preview" placeholder="点击“模板预览”或“生成完整配置”。"',
          24,
        ) +
      "</section>"
    );
  }

  function openSectionPreviewModal() {
    const format = CLIENTS[state.project.client].ext,
      overridden =
        formsFeature.cfg().sectionOverrides?.[state.previewSection] !==
        undefined,
      errors = state.sectionPreviewResult?.errors || [],
      warnings = state.sectionPreviewResult?.warnings || [],
      actions = state.sectionEditMode
        ? formsFeature.button("取消", "cancel-section-edit") +
          formsFeature.button("保存并关闭", "save-section-edit", "primary")
        : formsFeature.button(
            "复制",
            "copy-section",
            "",
            state.sectionDraft ? "" : "disabled",
          ) +
          formsFeature.button("关闭", "close-modal") +
          formsFeature.button(
            "修改",
            "begin-section-edit",
            "primary",
            state.sectionDraft && !errors.length ? "" : "disabled",
          ),
      body =
        '<div class="config-messages">' + compileMessages({ errors, warnings }) + '</div>' +
        formsFeature.codeEditor(
          state.sectionDraft,
          format,
          "section-preview",
          'id="config-section-preview" placeholder="本部分暂无生成配置。"',
          20,
        ),
      footer = state.sectionEditMode
        ? '<p class="section-note">修改仅在当前会话有效。</p>' + actions
        : (overridden
            ? formsFeature.button("恢复表单配置", "reset-section")
            : "") +
          formsFeature.button("重新生成", "refresh-section") +
          actions;
    layoutFeature.modal(
      CLIENTS[state.project.client].name +
        " · " +
        layoutFeature.sectionName(state.previewSection),
      body,
      footer,
      "section-preview",
    );
  }

  return { previewView, openSectionPreviewModal };
}
