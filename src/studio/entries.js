import { newRule, ruleTypesFor } from "../shared/model.js";
import { bindEntryDisclosure, bindSecondaryDisclosure } from "./entryMotion.js";

export function createEntries({
  forms: formsFeature,
  state,
  layout: layoutFeature,
  session: sessionFeature,
  repository: repositoryFeature,
}) {
  function bindDisclosures() {
    document.querySelectorAll("details[data-entry-key]").forEach((details) => {
      if (details.dataset.disclosureBound) return;
      details.dataset.disclosureBound = "true";
      let edited = false;
      details.addEventListener("input", () => {
        edited = true;
      });
      details.addEventListener("change", () => {
        edited = true;
      });
      bindEntryDisclosure(
        details,
        (expanded) => {
          if (expanded) state.expandedEntries.add(details.dataset.entryKey);
          else state.expandedEntries.delete(details.dataset.entryKey);
        },
        (expanded) => {
          if (!expanded && edited) {
            edited = false;
            layoutFeature.render();
          }
        },
      );
    });
    document.querySelectorAll("details[data-disclosure-key]").forEach((details) => {
      if (details.dataset.disclosureBound) return;
      details.dataset.disclosureBound = "true";
      bindSecondaryDisclosure(details, (expanded) => {
        if (expanded) state.expandedEntries.add(details.dataset.disclosureKey);
        else state.expandedEntries.delete(details.dataset.disclosureKey);
      });
    });
  }

  function refreshRuleLabel(element) {
    const inboundMatch = element.dataset.bind?.match(
      /^(inbounds|listeners|extraInbounds)\.(\d+)\.(tag|name|values)$/,
    );
    if (inboundMatch) {
      const [, listKey, rawIndex] = inboundMatch;
      const item = formsFeature.cfg()[listKey]?.[Number(rawIndex)];
      const title = element.closest(".entry-card")?.querySelector(".entry-name");
      if (item && title) {
        title.textContent =
          item.type === "custom"
            ? formsFeature.fragmentDisplayName(item)
            : String(item.tag || item.name || "").trim() || item.type;
      }
      return;
    }
    const match = element.dataset.bind?.match(
      /^(rules|dns\.rules|dns\.policies)\.(\d+)\.(name|values|type|domains|servers)$/,
    );
    if (!match) return;
    const [, kind, rawIndex] = match;
    const item =
      kind === "rules"
        ? formsFeature.cfg().rules[Number(rawIndex)]
        : kind === "dns.rules"
          ? formsFeature.cfg().dns.rules[Number(rawIndex)]
          : formsFeature.cfg().dns.policies[Number(rawIndex)];
    const title = element
      .closest(".entry-card")
      ?.querySelector(".entry-name, h3");
    if (item && title)
      title.textContent = formsFeature.ruleDisplayName(item, kind);
  }

  function addNativeExtension(
    key,
    values = "",
    name = "",
    index = formsFeature.cfg().nativeExtensionEntries[key].length,
    remote = false,
  ) {
    const entry = formsFeature.newConfigFragment(values, name);
    if (remote) entry.remote = true;
    formsFeature
      .cfg()
      .nativeExtensionEntries[key].splice(
        Math.max(
          0,
          Math.min(formsFeature.cfg().nativeExtensionEntries[key].length, index),
        ),
        0,
        entry,
      );
    state.expandedEntries.add(
      formsFeature.entryKey("extensions:" + key, entry.id),
    );
    sessionFeature.markConfigCustom?.();
    sessionFeature.save();
    layoutFeature.render();
    requestAnimationFrame(() =>
      document
        .querySelector(
          'textarea[data-extension-key="' +
            key +
            '"][data-extension-id="' +
            entry.id +
            '"]',
        )
        ?.focus(),
    );
  }

  function addRuleAt(index, type = "domain_suffix", values = "", name = "") {
    const rule = {
      ...newRule(),
      ...formsFeature.newConfigFragment(values, name),
      type,
    };
    formsFeature
      .cfg()
      .rules.splice(
        Math.max(0, Math.min(index, formsFeature.cfg().rules.length)),
        0,
        rule,
      );
    state.expandedEntries.add(formsFeature.entryKey("rules", rule.id));
    state.activeRuleId = type === "ruleset" ? rule.id : null;
    sessionFeature.markConfigCustom?.();
    sessionFeature.save();
    layoutFeature.render();
    if (type === "ruleset") {
      repositoryFeature.openRulePicker(rule.id);
    }
  }

  function chooseRuleTypeAt(index) {
    const types = [
      ...ruleTypesFor(state.project.client),
      ["custom", "自定义配置片段"],
      ["import", "导入片段…"],
    ];
    layoutFeature.modal(
      "添加分流规则",
      '<label class="field"><span>规则类型</span>' +
        formsFeature.selectWrap(
          '<select id="new-rule-type">' +
            formsFeature.options(types, "domain_suffix") +
            "</select>",
        ) +
        "</label>",
      formsFeature.button("取消", "close-modal") +
        formsFeature.button(
          "添加规则",
          "confirm-add-rule",
          "primary",
          'data-index="' + index + '"',
        ),
    );
  }

  return {
    bindDisclosures,
    refreshRuleLabel,
    addNativeExtension,
    addRuleAt,
    chooseRuleTypeAt,
  };
}
