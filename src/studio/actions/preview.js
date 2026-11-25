import { $, esc } from "../helpers.js";
import { CLIENTS, clone } from "../../shared/model.js";

export function createPreviewActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
  preview: previewFeature,
  editor: editorFeature,
  previewViews: previewViewsFeature,
}) {
  function openExportModal() {
    const pull = sessionFeature.currentPullUrl();
    const base = state.project.publicBaseUrl || location.origin;
    layoutFeature.modal(
      "发布 / 导出配置",
      '<label class="field"><span>公开站点根地址</span><input id="public-base-url" value="' +
        esc(base) +
        '" placeholder="https://config.example.com"></label>' +
        (pull
          ? '<label class="field"><span>客户端拉取链接</span><input readonly value="' +
            esc(pull) + '"></label><div class="row">' +
            formsFeature.button("复制链接", "copy-subscription-url", "small") +
            formsFeature.button("撤销链接", "revoke-pull-link", "small danger-tint") + "</div>"
          : ""),
      formsFeature.button("生成基础模板", "export-template") +
        formsFeature.button("下载完整配置", "export-full") +
        formsFeature.button("加密备份项目", "export-encrypted") +
        formsFeature.button(pull ? "更新链接" : "发布拉取链接", "publish-config", "primary"),
      "config-export",
    );
  }

  async function handleAction(a, el, c, i) {
    switch (a) {
      case "begin-preview-edit":
        state.previewEditBaselineEdited = state.previewEdited;
        state.previewEditMode = true;
        layoutFeature.render();
        requestAnimationFrame(() => $("#config-preview")?.focus({ preventScroll: true }));
        break;
      case "cancel-preview-edit":
        state.previewDraft = state.previewBaseline;
        state.previewEdited = state.previewEditBaselineEdited;
        state.previewDirty = false;
        state.previewVerified =
          state.previewDraft === state.compileResult?.text
            ? state.previewDraft
            : "";
        state.previewEditMode = false;
        layoutFeature.render();
        previewFeature.updatePreview();
        sessionFeature.toast("已取消本次修改。");
        break;
      case "save-preview-edit": {
        if (!state.compileResult?.text) throw Error("请先生成配置预览");
        const key = state.project.client,
          mode = state.compileResult.mode || "template",
          text = $("#config-preview").value;
        const result = await sessionFeature.api("/api/compile", {
          client: key,
          config: clone(formsFeature.cfg()),
          mode,
          configText: text,
        });
        if (key !== state.project.client) break;
        if (result.errors.length) {
          state.previewVerified = "";
          editorFeature.focusEditorError($("#config-preview"), result.errors);
          break;
        }
        state.compileResult = { ...result, mode, client: key };
        state.previewDraft = result.text || text;
        state.previewBaseline = state.previewDraft;
        state.previewVerified = state.previewDraft;
        state.previewEdited = true;
        state.previewDirty = false;
        state.previewEditMode = false;
        state.previewEditBaselineEdited = true;
        state.committedPreview = state.compileResult;
        sessionFeature.checkpoint();
        layoutFeature.render();
        previewFeature.updatePreview();
        sessionFeature.toast("配置修改已保存。");
        break;
      }
      case "preview-template":
        await previewFeature.generatePreview("template");
        break;
      case "preview-full":
        await previewFeature.generatePreview("full");
        break;
      case "preview-section":
        state.previewSection = state.page;
        state.sectionEditMode = false;
        {
          const result = await previewFeature.generateSectionPreview(
            state.previewSection,
          );
          if (result) {
            state.sectionBaseline = state.sectionDraft;
            previewViewsFeature.openSectionPreviewModal();
          }
        }
        break;
      case "refresh-section":
        {
          const result = await previewFeature.generateSectionPreview(
            state.previewSection,
          );
          if (result) {
            state.sectionBaseline = state.sectionDraft;
            previewViewsFeature.openSectionPreviewModal();
          }
        }
        sessionFeature.toast("已重新生成本部分配置。");
        break;
      case "reset-section":
        delete formsFeature.cfg().sectionOverrides?.[state.previewSection];
        sessionFeature.save();
        {
          const result = await previewFeature.generateSectionPreview(
            state.previewSection,
          );
          if (result) {
            state.sectionBaseline = state.sectionDraft;
            previewViewsFeature.openSectionPreviewModal();
          }
        }
        sessionFeature.toast("已恢复表单配置。");
        break;
      case "begin-section-edit":
        state.sectionBaseline = state.sectionDraft;
        state.sectionEditMode = true;
        previewViewsFeature.openSectionPreviewModal();
        $("#config-section-preview")?.focus({ preventScroll: true });
        break;
      case "cancel-section-edit":
        state.sectionDraft = state.sectionBaseline;
        state.sectionEditMode = false;
        previewViewsFeature.openSectionPreviewModal();
        sessionFeature.toast("已取消本次修改。");
        break;
      case "save-section-edit": {
        const editor = $("#config-section-preview");
        const nextText = editor?.value ?? state.sectionDraft;
        const result = await sessionFeature.api("/api/apply-section", {
          client: state.project.client,
          section: state.previewSection,
          text: nextText,
          config: clone(formsFeature.cfg()),
        });
        if (result.errors?.length) {
          editorFeature.focusEditorError(editor, result.errors);
          break;
        }
        state.sectionDraft = nextText;
        state.sectionBaseline = state.sectionDraft;
        const current = formsFeature.cfg();
        if (result.config && typeof result.config === "object") {
          Object.assign(current, result.config);
        }
        if (result.exactMatch) {
          if (current.sectionOverrides)
            delete current.sectionOverrides[state.previewSection];
        } else {
          (current.sectionOverrides ??= {})[state.previewSection] =
            state.sectionDraft;
        }
        sessionFeature.markConfigCustom?.();
        state.sectionEditMode = false;
        state.previewEdited = false;
        state.compileResult = null;
        sessionFeature.save();
        $("#modal").close();
        layoutFeature.render();
        sessionFeature.toast(
          result.exactMatch
            ? "本部分配置已同步到表单并保存。"
            : "本部分配置已同步保存（已保留额外自定义字段）。",
        );
        break;
      }
      case "copy-section":
        if (!state.sectionDraft) throw Error("本部分没有可复制的配置");
        await navigator.clipboard.writeText(state.sectionDraft);
        sessionFeature.toast("本部分配置已复制。");
        break;
      case "publish-config": {
        if (state.previewEditMode) throw Error("请先保存或取消预览编辑");
        if ($("#modal").open) $("#modal").close();
        const configText =
          state.page === "preview" &&
          state.previewDraft &&
          (state.previewVerified ||
            state.previewDraft !== state.compileResult?.text)
            ? state.previewDraft
            : undefined;
        const result =
          configText !== undefined
            ? await sessionFeature.api("/api/compile", {
                client: state.project.client,
                config: clone(formsFeature.cfg()),
                mode: "full",
                configText,
              })
            : await previewFeature.generatePreview("full", false);
        if (!result || result.errors.length)
          throw Error(result?.errors.join("；") || "完整配置生成失败");
        const base = (
            $("#public-base-url")?.value ||
            state.project.publicBaseUrl ||
            location.origin
          ).trim(),
          token = sessionFeature.currentPullToken(),
          published = await sessionFeature.api("/api/publish", {
            client: state.project.client,
            config: clone(formsFeature.cfg()),
            ...(configText !== undefined ? { configText } : {}),
            token,
            baseUrl: base,
          });
        state.project.publicBaseUrl = base;
        sessionStorage.setItem(
          "subscription-studio-link:" + state.project.client,
          published.url,
        );
        openExportModal();
        sessionFeature.toast(
          token ? "订阅链接已更新。" : "已发布客户端拉取链接。",
        );
        break;
      }
      case "revoke-pull-link": {
        const token = sessionFeature.currentPullToken();
        if (!token) throw Error("当前没有可撤销的链接");
        await sessionFeature.api("/api/publish/revoke", { token });
        sessionStorage.removeItem(
          "subscription-studio-link:" + state.project.client,
        );
        openExportModal();
        sessionFeature.toast("订阅链接已撤销。");
        break;
      }
      case "copy-subscription-url":
        if (!sessionFeature.currentPullUrl()) throw Error("请先发布订阅链接");
        await navigator.clipboard.writeText(sessionFeature.currentPullUrl());
        sessionFeature.toast("订阅链接已复制。");
        break;
      case "export-open":
        openExportModal();
        break;
      case "export-template":
      case "export-full": {
        if (state.previewEditMode) throw Error("请先保存或取消预览编辑");
        $("#modal").close();
        const edited =
          a === "export-full" &&
          state.page === "preview" &&
          state.previewDraft &&
          (state.previewVerified ||
            state.previewDraft !== state.compileResult?.text);
        if (edited) {
          const result = await sessionFeature.api("/api/compile", {
            client: state.project.client,
            config: clone(formsFeature.cfg()),
            mode: "full",
            configText: state.previewDraft,
          });
          state.compileResult = {
            ...result,
            mode: "full",
            client: state.project.client,
          };
          state.previewVerified = result.errors.length
            ? ""
            : state.previewDraft;
          if (!result.errors.length)
            state.compileResult.text = state.previewDraft;
          layoutFeature.render();
          previewFeature.updatePreview();
        } else
          await previewFeature.generatePreview(
            a === "export-full" ? "full" : "template",
          );
        if (state.compileResult?.text && !state.compileResult.errors.length)
          previewFeature.downloadConfig();
        break;
      }
      case "download-config":
        previewFeature.downloadConfig();
        break;
      case "copy-config":
        if (state.previewEditMode) throw Error("请先保存或取消预览编辑");
        if (
          !state.compileResult?.text ||
          state.compileResult.errors.length ||
          (state.previewDraft !== state.compileResult.text &&
            state.previewVerified !== state.previewDraft)
        )
          throw Error("请先生成有效配置");
        await navigator.clipboard.writeText(
          state.previewDraft || state.compileResult.text,
        );
        sessionFeature.toast("配置已复制。");
        break;
    }
  }
  return Object.fromEntries(
    [
      "begin-preview-edit",
      "cancel-preview-edit",
      "save-preview-edit",
      "preview-template",
      "preview-full",
      "preview-section",
      "refresh-section",
      "reset-section",
      "begin-section-edit",
      "cancel-section-edit",
      "save-section-edit",
      "copy-section",
      "publish-config",
      "revoke-pull-link",
      "copy-subscription-url",
      "export-open",
      "export-template",
      "export-full",
      "download-config",
      "copy-config",
    ].map((action) => [action, handleAction]),
  );
}
