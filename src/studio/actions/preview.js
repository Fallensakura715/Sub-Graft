import { $ } from "../helpers.js";
import { CLIENTS, clone } from "../../shared/model.js";
import { download } from "../backup.js";

export function createPreviewActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
  preview: previewFeature,
  editor: editorFeature,
  previewViews: previewViewsFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "begin-preview-edit":
        state.previewEditBaselineEdited = state.previewEdited;
        state.previewEditMode = true;
        layoutFeature.render();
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
          sessionFeature.toast("配置检查失败，请修正后再保存。");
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
        layoutFeature.render();
        previewFeature.updatePreview();
        sessionFeature.toast("配置修改已保存。");
        break;
      }
      case "preview-page":
      case "preview-template":
        state.previewKind = "full";
        await previewFeature.generatePreview("template");
        break;
      case "preview-full":
        state.previewKind = "full";
        await previewFeature.generatePreview("full");
        break;
      case "preview-section":
        state.sectionReturnPage = state.page;
        state.previewSection = state.page;
        state.previewKind = "section";
        state.sectionEditMode = false;
        {
          const result = await previewFeature.generateSectionPreview(
            state.previewSection,
          );
          if (result) {
            state.sectionEditMode =
              Boolean(state.sectionDraft) && !result.errors?.length;
            state.sectionBaseline = state.sectionDraft;
            previewViewsFeature.openSectionPreviewModal();
          }
        }
        break;
      case "back-section":
        if (state.sectionEditMode) throw Error("请先保存或取消分区配置编辑");
        state.page = state.sectionReturnPage;
        layoutFeature.render();
        break;
      case "refresh-section":
        {
          const result = await previewFeature.generateSectionPreview(
            state.previewSection,
          );
          if (result) {
            state.sectionEditMode =
              Boolean(state.sectionDraft) && !result.errors?.length;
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
            state.sectionEditMode =
              Boolean(state.sectionDraft) && !result.errors?.length;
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
        break;
      case "cancel-section-edit":
        state.sectionDraft = state.sectionBaseline;
        state.sectionEditMode = false;
        previewViewsFeature.openSectionPreviewModal();
        sessionFeature.toast("已取消本次修改。");
        break;
      case "save-section-edit": {
        const editor = $("#config-section-preview"),
          result = await sessionFeature.api("/api/validate-editor", {
            client: state.project.client,
            scope: "section-preview",
            section: state.previewSection,
            text: editor?.value ?? state.sectionDraft,
          });
        if (result.errors.length) {
          editorFeature.focusEditorError(editor, result.errors);
          sessionFeature.toast("配置检查失败，请修正后再保存。");
          break;
        }
        state.sectionDraft = editor?.value ?? state.sectionDraft;
        state.sectionBaseline = state.sectionDraft;
        (formsFeature.cfg().sectionOverrides ??= {})[state.previewSection] =
          state.sectionDraft;
        state.sectionEditMode = false;
        state.previewEdited = false;
        state.compileResult = null;
        sessionFeature.save();
        $("#modal").close();
        layoutFeature.render();
        sessionFeature.toast("本部分配置修改已保存。");
        break;
      }
      case "copy-section":
        if (!state.sectionDraft) throw Error("本部分没有可复制的配置");
        await navigator.clipboard.writeText(state.sectionDraft);
        sessionFeature.toast("本部分配置已复制。");
        break;
      case "download-section":
        if (!state.sectionDraft) throw Error("本部分没有可下载的配置");
        download(
          state.project.client +
            "-" +
            state.previewSection +
            "." +
            CLIENTS[state.project.client].ext,
          state.sectionDraft,
          CLIENTS[state.project.client].ext === "json"
            ? "application/json"
            : "text/plain",
        );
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
        layoutFeature.render();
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
        layoutFeature.render();
        sessionFeature.toast("订阅链接已撤销。");
        break;
      }
      case "copy-subscription-url":
        if (!sessionFeature.currentPullUrl()) throw Error("请先发布订阅链接");
        await navigator.clipboard.writeText(sessionFeature.currentPullUrl());
        sessionFeature.toast("订阅链接已复制。");
        break;
      case "export-open":
        layoutFeature.modal(
          "发布或导出配置",
          "<p>发布后客户端可通过固定链接拉取配置。更新时沿用同一链接，撤销后客户端无法继续读取。</p>",
          formsFeature.button("发布拉取链接", "publish-config", "primary") +
            formsFeature.button("生成基础模板", "export-template") +
            formsFeature.button("下载完整配置", "export-full") +
            formsFeature.button("加密备份项目", "export-encrypted"),
        );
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
      "preview-page",
      "preview-template",
      "preview-full",
      "preview-section",
      "back-section",
      "refresh-section",
      "reset-section",
      "begin-section-edit",
      "cancel-section-edit",
      "save-section-edit",
      "copy-section",
      "download-section",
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
