import { $ } from "../helpers.js";
import {
  CLIENTS,
  clone,
  fileTag,
  configuredRuleSources,
  compatible,
  newRule,
} from "../../shared/model.js";
import { readUpload } from "../backup.js";

export function createRulesActions({
  state,
  layout: layoutFeature,
  entries: entriesFeature,
  session: sessionFeature,
  repository: repositoryFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "confirm-add-rule": {
        const type = $("#new-rule-type")?.value || "domain_suffix";
        if (type === "import") {
          const format = CLIENTS[state.project.client].ext;
          const text = await readUpload(
            format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt",
          );
          if (text === null) break;
          $("#modal").close();
          entriesFeature.addRuleAt(i, "custom", text);
          break;
        }
        $("#modal").close();
        entriesFeature.addRuleAt(i, type);
        break;
      }
      case "delete-rule":
        state.renamingRuleIds.delete(el.dataset.id);
        state.expandedEntries.delete(state.project.client + ":rules:" + el.dataset.id);
        c.rules = c.rules.filter((r) => r.id !== el.dataset.id);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "toggle-ruleset-rename": {
        const id = el.dataset.id;
        if (state.renamingRuleIds.has(id)) state.renamingRuleIds.delete(id);
        else state.renamingRuleIds.add(id);
        layoutFeature.render();
        if (state.renamingRuleIds.has(id)) {
          requestAnimationFrame(() =>
            document
              .querySelector(
                '.rule-card[data-rule-id="' +
                  CSS.escape(id) +
                  '"] .ruleset-tag-input',
              )
              ?.focus(),
          );
        }
        break;
      }
      case "pick-rules":
        repositoryFeature.openRulePicker(el.dataset.id);
        break;
      case "confirm-rule-sources": {
        const rule = c.rules.find((rule) => rule.id === state.activeRuleId);
        if (!rule) throw Error("规则已被删除");
        rule.sources = [...state.selectedFiles]
          .map((url) => state.selectionFiles.get(url))
          .filter(Boolean)
          .map((file) => ({
            ...clone(file),
            ...(CLIENTS[state.project.client].ruleSetNames
              ? { tag: file.tag || file.name || fileTag(file) }
              : {}),
          }));
        repositoryFeature.clearRulePicker();
        $("#modal").close();
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("规则集已更新。");
        break;
      }
      case "browse-rules":
        repositoryFeature.openRulePicker();
        break;
      case "load-repo":
        await repositoryFeature.loadRepo();
        break;
      case "repo-folder":
        state.repoFolder =
          el.dataset.folder === "/" ? "__root__" : el.dataset.folder;
        await repositoryFeature.loadRepo();
        break;
      case "add-files": {
        const files = [
          ...new Map(
            [
              ...state.selectionFiles.values(),
              ...configuredRuleSources(c),
              ...state.repoFiles,
            ].map((file) => [file.url, file]),
          ).values(),
        ].filter(
          (f) =>
            state.selectedFiles.has(f.url) &&
            compatible(f, state.project.client),
        );
        if (!files.length) throw Error("请先选择兼容的规则文件");
        let r = c.rules.find((r) => r.id === state.activeRuleId);
        if (!r) {
          r = {
            ...newRule(),
            type: "ruleset",
          };
          c.rules.push(r);
        }
        r.type = "ruleset";
        r.sources = [
          ...new Map([...r.sources, ...files].map((f) => [f.url, f])).values(),
        ];
        repositoryFeature.clearRulePicker();
        $("#modal").close();
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("已添加 " + files.length + " 个规则集。");
        break;
      }
      case "remove-source": {
        const rule = c.rules.find((r) => r.id === el.dataset.rule);
        rule?.sources.splice(i, 1);
        if (rule && !rule.sources.length) state.renamingRuleIds.delete(rule.id);
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
    }
  }
  return Object.fromEntries(
    [
      "confirm-add-rule",
      "delete-rule",
      "toggle-ruleset-rename",
      "pick-rules",
      "confirm-rule-sources",
      "browse-rules",
      "load-repo",
      "repo-folder",
      "add-files",
      "remove-source",
    ].map((action) => [action, handleAction]),
  );
}
