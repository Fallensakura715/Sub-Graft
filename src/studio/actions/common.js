import { $ } from "../helpers.js";
import { CLIENTS } from "../../shared/model.js";
import { readUpload } from "../backup.js";

export function createCommonActions({
  state,
  layout: layoutFeature,
  entries: entriesFeature,
  forms: formsFeature,
  session: sessionFeature,
  editor: editorFeature,
  repository: repositoryFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "import-extension": {
        const format = CLIENTS[state.project.client].ext;
        const text = await readUpload(
          format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt",
        );
        if (text === null) break;
        entriesFeature.addNativeExtension(el.dataset.key, text, "导入的配置");
        break;
      }
      case "add-extension": {
        entriesFeature.addNativeExtension(el.dataset.key);
        break;
      }
      case "delete-extension":
        c.nativeExtensionEntries[el.dataset.key] = c.nativeExtensionEntries[
          el.dataset.key
        ].filter((item) => item.id !== el.dataset.id);
        state.expandedEntries.delete(
          formsFeature.entryKey("extensions:" + el.dataset.key, el.dataset.id),
        );
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "mitm-tab":
        c.mitmTab = el.dataset.tab;
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "focus-editor-diagnostic": {
        const editor = el
            .closest(".code-editor-wrap")
            ?.querySelector("[data-code-editor]"),
          offset = Number(el.dataset.offset);
        if (editor) {
          editor.focus();
          editor.setSelectionRange(offset, offset);
          const line = editor.value.slice(0, offset).split(/\r?\n/).length;
          editor.scrollTop =
            (line - 1) *
            parseFloat(getComputedStyle(editor).lineHeight || "20");
        }
        break;
      }
      case "insert-field-completion": {
        const editor = el
          .closest(".code-editor-wrap")
          ?.querySelector("[data-code-editor]");
        if (editor)
          editorFeature.insertFieldCompletion(editor, el.dataset.field);
        break;
      }
      case "close-modal":
        if (
          $("#modal").dataset.kind === "section-preview" &&
          state.sectionEditMode
        ) {
          state.sectionDraft = state.sectionBaseline;
          state.sectionEditMode = false;
        }
        repositoryFeature.clearRulePicker();
        $("#modal").close();
        break;
    }
  }
  return Object.fromEntries(
    [
      "import-extension",
      "add-extension",
      "delete-extension",
      "mitm-tab",
      "focus-editor-diagnostic",
      "insert-field-completion",
      "close-modal",
    ].map((action) => [action, handleAction]),
  );
}
