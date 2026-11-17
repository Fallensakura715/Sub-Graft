import { $ } from "../helpers.js";
import {
  CLIENTS,
  clone,
  reorder,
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
      case "add-rule":
        entriesFeature.addRuleAt(c.rules.length);
        break;
      case "insert-rule":
        entriesFeature.chooseRuleTypeAt(i);
        break;
      case "confirm-add-rule": {
        const type = $("#new-rule-type")?.value || "domain_suffix";
        if (type === "import") {
          const format = CLIENTS[state.project.client].ext;
          const text = await readUpload(
            format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt",
          );
          if (text === null) break;
          $("#modal").close();
          entriesFeature.addRuleAt(i, "custom", text, "导入的配置");
          break;
        }
        $("#modal").close();
        entriesFeature.addRuleAt(i, type);
        break;
      }
      case "delete-rule":
        c.rules = c.rules.filter((r) => r.id !== el.dataset.id);
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "rule-up":
      case "rule-down": {
        const from = c.rules.findIndex((r) => r.id === el.dataset.id);
        reorder(c.rules, from, from + (a === "rule-up" ? -1 : 1));
        sessionFeature.save();
        layoutFeature.render();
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
        state.page = "rules";
        state.rulesTab = "repository";
        layoutFeature.render();
        break;
      case "rules-tab":
        state.rulesTab = el.dataset.tab;
        layoutFeature.render();
        if (state.rulesTab === "rules")
          $("#rules-list")?.scrollIntoView({ block: "start" });
        break;
      case "scroll-rules":
        $("#rules-list")?.scrollIntoView({ block: "start" });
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
            name: files.length === 1 ? files[0].name : "规则集组合",
          };
          c.rules.push(r);
        }
        r.type = "ruleset";
        r.sources = [
          ...new Map([...r.sources, ...files].map((f) => [f.url, f])).values(),
        ];
        state.selectedFiles.clear();
        state.activeRuleId = null;
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("已添加 " + files.length + " 个规则集。");
        break;
      }
      case "remove-source":
        c.rules.find((r) => r.id === el.dataset.rule)?.sources.splice(i, 1);
        sessionFeature.save();
        layoutFeature.render();
        break;
    }
  }
  return Object.fromEntries(
    [
      "add-rule",
      "insert-rule",
      "confirm-add-rule",
      "delete-rule",
      "rule-up",
      "rule-down",
      "pick-rules",
      "confirm-rule-sources",
      "browse-rules",
      "rules-tab",
      "scroll-rules",
      "load-repo",
      "repo-folder",
      "add-files",
      "remove-source",
    ].map((action) => [action, handleAction]),
  );
}
