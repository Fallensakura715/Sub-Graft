import { $ } from "../helpers.js";

export function createCommonActions({
  state,
  layout: layoutFeature,
  entries: entriesFeature,
  forms: formsFeature,
  session: sessionFeature,
  editor: editorFeature,
  repository: repositoryFeature,
}) {
  async function handleAction(a, el, c) {
    switch (a) {
      case "add-extension":
        entriesFeature.addNativeExtension(
          el.dataset.key,
          "",
          "",
          undefined,
          el.hasAttribute("data-remote"),
        );
        break;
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
      case "workspace-tab":
        state.workspaceTabs.set(
          formsFeature.entryKey("tabs", el.dataset.group),
          el.dataset.tab,
        );
        layoutFeature.render();
        break;
      case "focus-editor-diagnostic": {
        const editor = el
          .closest(".code-editor-wrap")
          ?.querySelector("[data-code-editor]");
        editorFeature.jumpToEditorDiagnostic(editor);
        break;
      }
      case "insert-field-completion": {
        const editor = el
          .closest(".code-editor-wrap")
          ?.querySelector("[data-code-editor]");
        if (editor) editorFeature.insertFieldCompletion(editor, el.dataset.field);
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
      "add-extension",
      "delete-extension",
      "workspace-tab",
      "focus-editor-diagnostic",
      "insert-field-completion",
      "close-modal",
    ].map((action) => [action, handleAction]),
  );
}
