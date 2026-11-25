import {
  CLIENTS,
  newSingboxInbound,
  newMihomoListener,
  newXrayExtraInbound,
} from "../shared/model.js";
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
    try {
      if (await app.click(event)) return;
    } catch (error) {
      sessionFeature.toast(error.message);
      return;
    }
    const validationJump = event.target.closest("[data-validation-section]");
    if (validationJump) {
      if (state.sectionEditMode) {
        sessionFeature.toast("请先保存或取消分区配置编辑。");
        return;
      }
      if (state.previewEditMode) {
        sessionFeature.toast("请先保存或取消完整配置编辑。");
        return;
      }
      layoutFeature.jumpToValidationSection(validationJump.dataset.validationSection);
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
      if (state.previewEditMode) {
        sessionFeature.toast("请先保存或取消完整配置编辑。");
        return;
      }
      state.appView = "config";
      state.page = nav.dataset.page;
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
      const { entryType, extensionKey } = el.dataset;
      if (entryType === "custom" || entryType === "import") {
        const imported = entryType === "import";
        const format = CLIENTS[state.project.client].ext;
        const text = imported
          ? await readUpload(
              format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt",
            )
          : "";
        if (text === null) return;
        const name = "";
        sessionFeature.markConfigCustom?.();
        if (a === "add-rule") {
          const index = formsFeature.requestedAddIndex(el, c.rules.length, 0);
          entriesFeature.addRuleAt(index, "custom", text, name);
        } else if (a === "add-dns-rule") {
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
        } else if (a === "open-add-inbound") {
          c.inbounds ??= [];
          const index = formsFeature.requestedAddIndex(el, c.inbounds.length, c.inbounds.length);
          const item = { ...newSingboxInbound("custom", c.inbounds.length + 1), values: text };
          c.inbounds.splice(index, 0, item);
          state.expandedEntries.add(formsFeature.entryKey("inbounds", item.id));
          sessionFeature.save();
          layoutFeature.render();
        } else if (a === "open-add-listener") {
          c.listeners ??= [];
          const index = formsFeature.requestedAddIndex(el, c.listeners.length, c.listeners.length);
          const item = { ...newMihomoListener("custom", c.listeners.length + 1), values: text };
          c.listeners.splice(index, 0, item);
          state.expandedEntries.add(formsFeature.entryKey("listeners", item.id));
          sessionFeature.save();
          layoutFeature.render();
        } else if (a === "open-add-xray-inbound") {
          c.extraInbounds ??= [];
          const index = formsFeature.requestedAddIndex(el, c.extraInbounds.length, c.extraInbounds.length);
          const item = { ...newXrayExtraInbound("custom", c.extraInbounds.length + 1), values: text };
          c.extraInbounds.splice(index, 0, item);
          state.expandedEntries.add(formsFeature.entryKey("extraInbounds", item.id));
          sessionFeature.save();
          layoutFeature.render();
        } else {
          const entries = c.nativeExtensionEntries[extensionKey] || [];
          entriesFeature.addNativeExtension(
            extensionKey,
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
