import { $ } from "./helpers.js";
import { CLIENTS } from "../shared/model.js";
import { readUpload } from "./backup.js";

export function createClicks({
  state,
  layout: layoutFeature,
  entries: entriesFeature,
  forms: formsFeature,
  session: sessionFeature,
  preview: previewFeature,
  actions,
  app,
}) {
  async function handleClick(event) {
    try { if (await app.click(event)) return; } catch (error) { sessionFeature.toast(error.message); return; }
    const validationJump = event.target.closest("[data-validation-section]");
    if (validationJump) {
      state.appView = "config";
      state.page = validationJump.dataset.validationSection;
      layoutFeature.render();
      requestAnimationFrame(() =>
        $("#validation-errors")?.scrollIntoView({
          block: "start",
          behavior: "smooth",
        }),
      );
      return;
    }
    const typeChoice = event.target.closest(
      "[data-entry-type][data-add-action]",
    );
    if (typeChoice) {
      typeChoice
        .closest(".entry-type-picker")
        ?.querySelectorAll("[data-entry-type]")
        .forEach((option) =>
          option.setAttribute("aria-pressed", String(option === typeChoice)),
        );
      return;
    }
    const insert = event.target.closest("[data-insert-rule-button]");
    if (insert) {
      entriesFeature.chooseRuleTypeAt(
        formsFeature.requestedAddIndex(
          insert,
          formsFeature.cfg().rules.length,
          Number(insert.closest("[data-rule-add-slot]").dataset.ruleAddSlot),
        ),
      );
      return;
    }
    const nav = event.target.closest("[data-page]");
    if (nav) {
      if (state.sectionEditMode) {
        sessionFeature.toast("请先保存或取消分区配置编辑。");
        return;
      }
      state.appView = "config";
      state.page = nav.dataset.page;
      if (state.page === "preview") state.previewKind = "full";
      layoutFeature.render();
      if (state.page === "preview") {
        if (state.previewEdited) previewFeature.updatePreview();
        else previewFeature.generatePreview();
      }
      return;
    }
    const el = event.target.closest("[data-action]");
    if (!el || el.disabled) return;
    const a = el.dataset.action,
      c = formsFeature.cfg(),
      i = Number(el.dataset.index);
    try {
      const entryType = el
        .closest(".entry-add-control")
        ?.querySelector('[data-entry-type][aria-pressed="true"]');
      if (
        entryType &&
        ["custom", "import"].includes(entryType.dataset.entryType)
      ) {
        const imported = entryType.dataset.entryType === "import";
        const format = CLIENTS[state.project.client].ext;
        const text = imported
          ? await readUpload(
              format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt",
            )
          : "";
        if (text === null) return;
        const name = imported ? "导入的配置" : "自定义配置";
        if (a === "add-dns-rule") {
          const rule = {
            ...formsFeature.newConfigFragment(text, name),
            type: "custom",
            action: "route",
            server: c.dns.final,
          };
          c.dns.rules.splice(
            formsFeature.requestedAddIndex(el, c.dns.rules.length, 0),
            0,
            rule,
          );
          state.expandedEntries.add(
            formsFeature.entryKey("dns.rules", rule.id),
          );
          sessionFeature.save();
          layoutFeature.render();
        } else {
          const entries =
            c.nativeExtensionEntries[entryType.dataset.extensionKey] || [];
          entriesFeature.addNativeExtension(
            entryType.dataset.extensionKey,
            text,
            name,
            formsFeature.requestedAddIndex(el, entries.length, 0),
          );
        }
        return;
      }
      const handler = actions[a];
      if (handler) await handler(a, el, c, i);
    } catch (e) {
      sessionFeature.toast(e.message);
    }
  }

  return { handleClick };
}
