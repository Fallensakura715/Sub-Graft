import {
  ruleTypesFor,
  ruleTypeLabel,
  CLIENTS,
  fileTag,
  configuredRuleSources,
} from "../../shared/model.js";
import { icon, esc } from "../helpers.js";
import { isRemoteFragment } from "../remote.js";

export function createRuleViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function rulesView() {
    const c = formsFeature.cfg(),
      types = ruleTypesFor(state.project.client);
    const active = formsFeature.currentTab("rules", "arrange");
    const remote = item => isRemoteFragment(item, "rules");
    const header = layoutFeature.heading("规则编排") + formsFeature.tabs("rules", "规则配置", [
      ["arrange", "规则编排"], ["online", "在线规则集"],
    ], active, active === "online" ? formsFeature.button(icon("plus") + "添加", "browse-rules", "primary") : "");
    if (active === "online") {
      const sources = configuredRuleSources(c);
      const fragments = formsFeature.nativeExtensionPanel("rules", "远程规则", remote);
      return header + layoutFeature.withInspector((sources.length ? '<ul class="configured-rulesets remote-list">' + sources.map(file =>
        '<li data-motion-key="online:' + esc(file.url) + '"><strong title="' + esc(file.path || file.name) + '">' + esc(file.name || file.tag || file.path) + '</strong><span class="badge">' + esc(file.ext) + '</span>' +
        (/^https?:\/\//i.test(file.url)
          ? '<a class="ruleset-address" href="' + esc(file.url) + '" title="' + esc(file.url) + '" target="_blank" rel="noopener noreferrer">' + esc(file.url) + '</a>'
          : '<small class="ruleset-address" title="' + esc(file.url) + '">' + esc(file.url) + '</small>') + '</li>',
      ).join("") + '</ul>' : fragments ? '' : '<div class="empty">还没有在线规则集。点击右上角的「添加」，从仓库选择文件。</div>') + fragments);
    }
    const cards = c.rules.map((r, i) =>
      r.type === "custom"
        ? formsFeature.configFragmentCard(r, {
            cardClass: "rule-card",
            attrs: 'data-rule-id="' + r.id + '"',
            stateKey: formsFeature.entryKey("rules", r.id),
            nameAttrs: 'data-bind="rules.' + i + '.name"',
            editorAttrs: 'data-rule-index="' + i + '"',
            scope: "rule",
            summaryName: formsFeature.ruleDisplayName(r),
            barControl: formsFeature.ruleSwitchControl(
              "rules." + i + ".enabled",
              r.enabled,
            ),
            actionsWidth: 168,
            controls:
              formsFeature.button(
                "↑",
                "rule-up",
                "order-btn",
                'data-id="' +
                  r.id +
                  '" aria-label="上移规则" ' +
                  (i === 0 ? "disabled" : ""),
              ) +
              formsFeature.button(
                "↓",
                "rule-down",
                "order-btn",
                'data-id="' +
                  r.id +
                  '" aria-label="下移规则" ' +
                  (i === c.rules.length - 1 ? "disabled" : ""),
              ) +
              formsFeature.button(
                "删除",
                "delete-rule",
                "small ghost danger",
                'data-id="' + r.id + '" aria-label="删除规则"',
              ),
          })
        : '<article class="rule-card" data-rule-id="' +
          r.id +
          '"><div class="rule-top"><span class="rule-index">' +
          String(i + 1).padStart(2, "0") +
          '</span><h3 class="rule-title">' +
          esc(formsFeature.ruleDisplayName(r)) +
          '</h3><input type="checkbox" data-bind="rules.' +
          i +
          '.enabled" aria-label="启用规则" ' +
          (r.enabled ? "checked" : "") +
          ">" +
          formsFeature.button(
            "×",
            "delete-rule",
            "ghost small danger",
            'data-id="' + r.id + '" aria-label="删除规则"',
          ) +
          '</div><div class="rule-body"><div class="fields' +
          (r.type === "ruleset" ? " ruleset-fields" : "") +
          '">' +
          formsFeature.field("匹配类型", "rules." + i + ".type", r.type, {
            options: types.some(([type]) => type === r.type)
              ? types
              : [
                  [r.type, ruleTypeLabel(r.type, state.project.client)],
                  ...types,
                ],
            rerender: true,
          }) +
          formsFeature.field("目标策略", "rules." + i + ".policy", r.policy, {
            options: formsFeature.policies(),
          }) +
          (r.type === "ruleset"
            ? formsFeature.button(
                "选择规则集",
                "pick-rules",
                "rule-source-picker",
                'data-id="' + r.id + '"',
              )
            : "") +
          "</div>" +
          (r.type === "ruleset"
            ? (CLIENTS[state.project.client].ruleSetNames
                ? '<div class="fields ruleset-names">' +
                  r.sources
                    .map((file, j) =>
                      formsFeature.field(
                        r.sources.length > 1
                          ? "规则集名称 " + (j + 1)
                          : "规则集名称",
                        "rules." + i + ".sources." + j + ".tag",
                        file.tag || file.name || fileTag(file),
                      ),
                    )
                    .join("") +
                  "</div>"
                : "") +
              (r.sources.length ? '<div class="chips">' +
              r.sources
                .map(
                  (f, j) =>
                    '<span class="chip" data-motion-key="chip:' + esc(r.id + ':' + f.url) + '">' +
                    esc(f.name || f.path) +
                    formsFeature.button(
                      "×",
                      "remove-source",
                      "",
                      'data-rule="' +
                        r.id +
                        '" data-index="' +
                        j +
                        '" aria-label="移除规则集"',
                    ) +
                    "</span>",
                )
                .join("") +
              "</div>" : "")
            : '<div class="rule-values">' +
              formsFeature.field("匹配值", "rules." + i + ".values", r.values, {
                area: true,
                rows: 2,
              }) +
              "</div>") +
          "</div></article>",
    );
    const insertAt = formsFeature.addPosition("rules", cards.length, 0);
    const cardsWithInsert =
      cards.slice(0, insertAt).join("") +
      '<div class="insert-slot entry-add-control" data-rule-add-slot="' + insertAt + '"><button type="button" class="entry-add-row" data-insert-rule-button aria-label="在此添加规则">' +
      icon("plus") + '<span>在此添加</span></button></div>' +
      cards.slice(insertAt).join("");
    const ruleOptions =
      '<div class="rule-settings-row">' +
      formsFeature.field("未命中以上规则", "final", c.final, {
        options: formsFeature.policies(),
      }) +
      (state.project.client === "singbox"
        ? formsFeature.field(
            "规则集下载",
            "ruleDownload",
            c.ruleDownload || "PROXY",
            {
              options: formsFeature.policies().filter((x) => x !== "REJECT"),
            },
          )
        : "") +
      "</div>";
    return (
      header +
      layoutFeature.withInspector(
        ruleOptions +
          '<div id="rules-list">' +
          cardsWithInsert +
          formsFeature.nativeExtensionPanel("rules", "分流规则", item => !remote(item)) +
          "</div>" +
          (c.rules.length
            ? ""
            : '<div class="empty">没有分流规则。可通过“在此添加”创建规则，或从仓库选择规则集。</div>'),
      )
    );
  }

  return { rulesView };
}
