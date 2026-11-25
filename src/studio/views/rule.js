import {
  ruleTypesFor,
  ruleTypeLabel,
  CLIENTS,
  fileTag,
  configuredRuleSources,
  isEntryEnabled,
} from "../../shared/model.js";
import { icon, esc } from "../helpers.js";
import { isRemoteFragment } from "../remote.js";

export function createRuleViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function rulesView() {
    const client = state.project.client,
      c = formsFeature.cfg(),
      types = ruleTypesFor(client);
    const hasOnline = client !== "xray";
    const active = hasOnline ? formsFeature.currentTab("rules", "arrange") : "arrange";
    const remote = (item) => isRemoteFragment(item, "rules");
    const header =
      layoutFeature.heading("规则编排") +
      (hasOnline
        ? formsFeature.tabs(
            "rules",
            "规则配置",
            [
              ["arrange", "规则编排"],
              ["online", "在线规则集"],
            ],
            active,
            active === "online"
              ? formsFeature.button(
                  icon("plus") + "添加",
                  "browse-rules",
                  "soft-primary",
                )
              : "",
          )
        : "");
    if (active === "online") {
      const sources = configuredRuleSources(c);
      const fragments = formsFeature.nativeExtensionPanel("rules", "远程规则", remote);
      return (
        header +
        layoutFeature.withInspector(
          (sources.length
            ? '<ul class="configured-rulesets remote-list">' +
              sources
                .map(
                  (file) =>
                    '<li data-motion-key="online:' +
                    esc(file.url) +
                    '"><span class="badge ruleset-ext">' +
                    esc(file.ext) +
                    '</span><strong class="ruleset-name" title="' +
                    esc(file.path || file.name) +
                    '">' +
                    esc(file.name || file.tag || file.path) +
                    "</strong>" +
                    (/^https?:\/\//i.test(file.url)
                      ? '<a class="ruleset-address" href="' +
                        esc(file.url) +
                        '" title="' +
                        esc(file.url) +
                        '" target="_blank" rel="noopener noreferrer">' +
                        esc(file.url) +
                        "</a>"
                      : '<small class="ruleset-address" title="' +
                        esc(file.url) +
                        '">' +
                        esc(file.url) +
                        "</small>") +
                    "</li>",
                )
                .join("") +
              "</ul>"
            : fragments
              ? ""
              : '<div class="empty">还没有在线规则集。点击右上角的「添加」，从仓库选择文件。</div>') +
            fragments,
        )
      );
    }
    const cards = c.rules.map((r, i) => {
      const enabled = isEntryEnabled(c, "rules", r, i);
      if (r.type === "custom") {
        return formsFeature.configFragmentCard(r, {
          cardClass: "rule-card",
          attrs: 'data-rule-id="' + esc(r.id) + '"',
          stateKey: formsFeature.entryKey("rules", r.id),
          nameAttrs: 'data-bind="rules.' + i + '.name"',
          editorAttrs: 'data-rule-index="' + i + '"',
          scope: "rule",
          summaryName: formsFeature.ruleDisplayName(r),
          disabled: !enabled,
          barControl: formsFeature.ruleSwitchControl("rules." + i + ".enabled", r.enabled),
          actionsWidth: 80,
          controls: formsFeature.button(
            "删除",
            "delete-rule",
            "small ghost danger",
            'data-id="' + esc(r.id) + '" aria-label="删除规则"',
          ),
        });
      }
      const value =
        r.type === "ruleset"
          ? r.sources.map((f) => f.tag || f.name || f.path).join(", ")
          : r.values || JSON.stringify(r.nativeRule || {});
      const rulesetCount = r.type === "ruleset" ? r.sources.length : 0;
      const preview =
        ruleTypeLabel(r.type, client) +
        " · " +
        (rulesetCount > 1 ? rulesetCount + " 个规则集 · " : "") +
        value.replace(/\s+/g, " ") +
        " → " +
        r.policy +
        (enabled ? "" : " · 已停用");
      const canRenameTags = Boolean(CLIENTS[client].ruleSetNames);
      const isRenaming = canRenameTags && state.renamingRuleIds.has(r.id);
      return formsFeature.entryCard({
        kind: "rules",
        id: r.id,
        name: formsFeature.ruleDisplayName(r),
        nameBadge: rulesetCount > 1 ? "+" + (rulesetCount - 1) : "",
        preview,
        cardClass: "rule-card",
        attrs: 'data-rule-id="' + esc(r.id) + '"',
        disabled: !enabled,
        barControl: formsFeature.ruleSwitchControl("rules." + i + ".enabled", r.enabled),
        controls: formsFeature.button(
          "×",
          "delete-rule",
          "ghost small danger",
          'data-id="' + esc(r.id) + '" aria-label="删除规则"',
        ),
        editor:
          '<div class="fields' +
          (r.type === "ruleset" ? " ruleset-fields" : "") +
          '">' +
          formsFeature.field("匹配类型", "rules." + i + ".type", r.type, {
            options: types.some(([type]) => type === r.type)
              ? types
              : [[r.type, ruleTypeLabel(r.type, client)], ...types],
            rerender: true,
            dropdown: true,
          }) +
          formsFeature.field("目标策略", "rules." + i + ".policy", r.policy, {
            options: formsFeature.policies(),
            dropdown: true,
          }) +
          (r.type === "ruleset"
            ? formsFeature.button(
                "选择规则集",
                "pick-rules",
                "rule-source-picker soft-primary",
                'data-id="' + esc(r.id) + '"',
              )
            : "") +
          "</div>" +
          (r.type === "ruleset"
            ? r.sources.length
              ? '<div class="rule-sources-box"><div class="rule-sources-head"><span>已选规则集 <b class="sources-count">' +
                r.sources.length +
                "</b></span>" +
                (canRenameTags
                  ? formsFeature.button(
                      isRenaming ? "完成重命名" : "重命名标签",
                      "toggle-ruleset-rename",
                      "text-button ruleset-rename-toggle",
                      'data-id="' + esc(r.id) + '"',
                    )
                  : "") +
                "</div>" +
                (isRenaming
                  ? '<div class="ruleset-rename-list">' +
                    r.sources
                      .map((f, j) => {
                        const tagValue = f.tag || f.name || fileTag(f);
                        const hint = f.path || f.name || f.url;
                        return (
                          '<div class="ruleset-rename-row" data-motion-key="rename:' +
                          esc(r.id + ":" + f.url) +
                          '"><input class="ruleset-tag-input" data-bind="rules.' +
                          i +
                          ".sources." +
                          j +
                          '.tag" value="' +
                          esc(tagValue) +
                          '" aria-label="规则集名称 ' +
                          (j + 1) +
                          '" placeholder="规则集标签"><small class="ruleset-file-hint" title="' +
                          esc(hint) +
                          '">' +
                          esc(f.name || f.path) +
                          "</small>" +
                          formsFeature.button(
                            "×",
                            "remove-source",
                            "",
                            'data-rule="' +
                              esc(r.id) +
                              '" data-index="' +
                              j +
                              '" aria-label="移除规则集"',
                          ) +
                          "</div>"
                        );
                      })
                      .join("") +
                    "</div>"
                  : '<div class="chips">' +
                    r.sources
                      .map((f, j) => {
                        const label = canRenameTags
                          ? f.tag || f.name || fileTag(f)
                          : f.name || f.path;
                        const titleText =
                          (f.path || f.url || label) +
                          (canRenameTags ? "（点击可重命名标签）" : "");
                        return (
                          '<span class="chip" data-motion-key="chip:' +
                          esc(r.id + ":" + f.url) +
                          '">' +
                          (canRenameTags
                            ? '<button type="button" class="chip-label" data-action="toggle-ruleset-rename" data-id="' +
                              esc(r.id) +
                              '" title="' +
                              esc(titleText) +
                              '">' +
                              esc(label) +
                              "</button>"
                            : '<span class="chip-text" title="' +
                              esc(titleText) +
                              '">' +
                              esc(label) +
                              "</span>") +
                          formsFeature.button(
                            "×",
                            "remove-source",
                            "",
                            'data-rule="' +
                              esc(r.id) +
                              '" data-index="' +
                              j +
                              '" aria-label="移除规则集"',
                          ) +
                          "</span>"
                        );
                      })
                      .join("") +
                    "</div>") +
                "</div>"
              : '<div class="rule-sources-empty">尚未选择规则集，点击右上角「选择规则集」添加。</div>'
            : '<div class="rule-values">' +
              formsFeature.field("匹配值", "rules." + i + ".values", r.values, {
                area: true,
                rows: 2,
              }) +
              "</div>"),
      });
    });
    const insertAt = formsFeature.addPosition("rules", cards.length, 0);
    const ruleMenuId = "add-options-rules";
    const cardsWithInsert =
      cards.slice(0, insertAt).join("") +
      '<div class="insert-slot entry-add-control has-add-options" data-rule-add-slot="' +
      insertAt +
      '"><button type="button" class="entry-add-row" data-insert-rule-button aria-label="在此添加规则">' +
      icon("plus") +
      "<span>在此添加</span></button>" +
      '<button type="button" class="entry-add-options dropdown-trigger" data-dropdown="' +
      ruleMenuId +
      '" aria-haspopup="menu" aria-expanded="false" aria-label="自定义或导入规则片段" title="自定义或导入规则片段">' +
      icon("code") +
      "<span>片段</span>" +
      icon("chevron") +
      '</button><div id="' +
      ruleMenuId +
      '" class="popover studio-dropdown" popover="auto" role="menu">' +
      formsFeature.button(
        icon("code") + "<span>自定义规则片段</span>",
        "add-rule",
        "menu-option",
        'role="menuitem" data-entry-type="custom" data-extension-key="rules" data-insert-index="' +
          insertAt +
          '"',
      ) +
      formsFeature.button(
        icon("upload") + "<span>从文件导入片段…</span>",
        "add-rule",
        "menu-option",
        'role="menuitem" data-entry-type="import" data-extension-key="rules" data-insert-index="' +
          insertAt +
          '"',
      ) +
      "</div></div>" +
      cards.slice(insertAt).join("");
    const ruleOptions =
      '<div class="rule-settings-row">' +
      formsFeature.field(
        client === "xray" ? "默认出站 · final" : "未命中以上规则",
        "final",
        c.final,
        {
          options: formsFeature.policies(),
          dropdown: true,
        },
      ) +
      (client === "singbox"
        ? formsFeature.field(
            "规则集下载",
            "ruleDownload",
            c.ruleDownload || "PROXY",
            {
              options: formsFeature.policies().filter((x) => x !== "REJECT"),
              dropdown: true,
            },
          )
        : "") +
      (client === "xray"
        ? formsFeature.field(
            "域名策略 · domainStrategy",
            "routing.domainStrategy",
            c.routing?.domainStrategy || "AsIs",
            {
              options: [
                ["AsIs", "AsIs"],
                ["IPIfNonMatch", "IPIfNonMatch"],
                ["IPOnDemand", "IPOnDemand"],
              ],
            },
          )
        : "") +
      "</div>";
    const rt = c.route || {};
    const singboxRouteOptions =
      client === "singbox"
        ? formsFeature.disclosure(
            "singbox-route-options",
            "路由全局选项 · route",
            '<div class="fields">' +
              formsFeature.field(
                "默认域名解析器 · default_domain_resolver",
                "route.defaultDomainResolver",
                rt.defaultDomainResolver || "",
                {
                  options: [
                    ["", "自动选择首个非 FakeIP 服务器"],
                    ...(c.dns?.servers || [])
                      .filter((s) => s.type !== "fakeip")
                      .map((s) => s.tag),
                  ],
                  dropdown: true,
                },
              ) +
              formsFeature.field(
                "默认出站网卡 · default_interface",
                "route.defaultInterface",
                rt.defaultInterface,
                { placeholder: "留空自动检测" },
              ) +
              formsFeature.field(
                "默认网络策略 · default_network_strategy",
                "route.defaultNetworkStrategy",
                rt.defaultNetworkStrategy || "",
                {
                  options: [
                    ["default", "default"],
                    ["fallback", "fallback"],
                    ["hybrid", "hybrid"],
                  ],
                  inline: true,
                  omitValue: "default",
                },
              ) +
              "</div>" +
              formsFeature.toggle(
                "自动检测网卡 · auto_detect_interface",
                "route.autoDetectInterface",
                rt.autoDetectInterface !== false,
              ) +
              formsFeature.toggle(
                "匹配进程 · find_process",
                "route.findProcess",
                rt.findProcess,
              ) +
              formsFeature.toggle(
                "覆盖 Android VPN · override_android_vpn",
                "route.overrideAndroidVpn",
                rt.overrideAndroidVpn,
              ),
          )
        : "";
    return (
      header +
      layoutFeature.withInspector(
        ruleOptions +
          singboxRouteOptions +
          '<div id="rules-list">' +
          cardsWithInsert +
          formsFeature.nativeExtensionPanel(
            "rules",
            "分流规则",
            (item) => !remote(item),
          ) +
          "</div>" +
          (c.rules.length
            ? ""
            : '<div class="empty">没有分流规则。可通过“在此添加”创建规则' +
              (hasOnline ? "，或从仓库选择规则集" : "") +
              "。</div>"),
      )
    );
  }

  return { rulesView };
}
