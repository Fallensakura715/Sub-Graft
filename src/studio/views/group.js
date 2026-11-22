import { esc, icon } from "../helpers.js";
import { isRemoteFragment } from "../remote.js";

export function createGroupViews({
  forms: formsFeature,
  state,
  layout: layoutFeature,
}) {
  function groupsView() {
    const active = formsFeature.currentTab("groups", "local");
    const remote = item => isRemoteFragment(item, "groups");
    const heading = layoutFeature.heading("策略组") + formsFeature.tabs("groups", "策略组配置", [
      ["local", "策略组"], ["remote", "远程代理"],
    ], active, active === "remote" ? formsFeature.button(icon("plus") + "添加", "add-extension", "primary", 'data-key="groups" data-remote="true"') : "");
    if (active === "remote") return heading + layoutFeature.withInspector(
      formsFeature.nativeExtensionPanel("groups", "远程代理", remote) || '<div class="empty">没有远程代理配置。点击右上角的「添加」录入原生配置片段。</div>',
    );
    const c = formsFeature.cfg(),
      cards = c.groups.map(
        (g, i) =>
          '<div class="sortable-card" data-sort-zone="groups" data-sort-index="' +
          i +
          '">' +
          formsFeature.panel(
            esc(g.name),
            '<div class="fields">' +
              formsFeature.field(
                "策略组名称",
                "groups." + i + ".name",
                g.name,
              ) +
              formsFeature.field("组类型", "groups." + i + ".type", g.type, {
                options: [
                  ["select", "手动选择"],
                  ["url-test", "自动测速"],
                  ...(state.project.client !== "singbox"
                    ? [["fallback", "故障转移"]]
                    : []),
                ],
                rerender: true,
              }) +
              "</div>" +
              formsFeature.toggle(
                "包含当前订阅全部节点",
                "groups." + i + ".includeNodes",
                g.includeNodes,
              ) +
              formsFeature.field(
                "额外成员 · 每行一个",
                "groups." + i + ".members",
                g.members.join("\n"),
                { area: true, help: "填写 DIRECT 或其他策略组名称。" },
              ) +
              (g.type !== "select"
                ? '<div class="fields">' +
                  formsFeature.field(
                    "测速 URL",
                    "groups." + i + ".url",
                    g.url,
                  ) +
                  formsFeature.field(
                    "测速间隔（秒）",
                    "groups." + i + ".interval",
                    g.interval,
                    { type: "number" },
                  ) +
                  "</div>"
                : ""),
            '<div class="row">' +
              formsFeature.button(
                "↑",
                "group-up",
                "small ghost",
                'data-index="' + i + '" aria-label="上移策略组"',
              ) +
              formsFeature.button(
                "↓",
                "group-down",
                "small ghost",
                'data-index="' + i + '" aria-label="下移策略组"',
              ) +
              formsFeature.button(
                "删除",
                "delete-group",
                "small ghost danger",
                'data-index="' + i + '"',
              ) +
              "</div>",
          ) +
          "</div>",
      );
    return (
      heading +
      layoutFeature.withInspector(
        '<div id="groups-list">' +
          formsFeature.rowsWithAddEntry("add-group", "", "groups", cards, 0) +
          formsFeature.nativeExtensionPanel("groups", "策略组与出站", item => !remote(item)) +
          "</div>",
      )
    );
  }

  return { groupsView };
}
