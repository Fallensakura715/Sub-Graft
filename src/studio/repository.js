import { REPOS, configuredRuleSources, compatible } from "../shared/model.js";
import { esc, $ } from "./helpers.js";

export function createRepository({
  state,
  forms: formsFeature,
  layout: layoutFeature,
  session: sessionFeature,
}) {
  function repositoryLink() {
    const repo = REPOS.find((r) => r.id === state.repoId),
      folder =
        state.repoFolder === "__root__"
          ? ""
          : state.repoFolder ||
            (["meta", "sing"].includes(state.repoId)
              ? "geo/geosite"
              : repo.prefix.replace(/\/$/, ""));
    return (
      '<a class="repo-original" href="https://github.com/' +
      repo.owner +
      "/" +
      repo.repo +
      "/tree/" +
      encodeURIComponent(repo.branch) +
      (folder
        ? "/" + folder.split("/").map(encodeURIComponent).join("/")
        : "") +
      '" target="_blank" rel="noopener noreferrer">在 GitHub 打开原目录 ↗</a>'
    );
  }

  function repoView() {
    return (
      (state.activeRuleId ? configuredSourcesView() : "") +
      '<section id="repository" class="compact-rulesets"><div class="panel-body"><div class="toolbar">' +
      formsFeature.selectWrap(
        '<select id="repo-select" aria-label="选择规则仓库">' +
          formsFeature.options(
            REPOS.map((r) => [r.id, r.label]),
            state.repoId,
          ) +
          "</select>",
      ) +
      formsFeature.button(
        state.repoBusy ? "读取中…" : "读取仓库",
        "load-repo",
        state.repoLoaded ? "" : "soft-primary",
        state.repoBusy ? "disabled" : "",
      ) +
      repositoryLink() +
      '</div><div class="toolbar"><input id="repo-search" placeholder="搜索文件名或目录…" value="' +
      esc(state.repoSearch) +
      '" aria-label="搜索规则集">' +
      formsFeature.selectWrap(
        '<select id="repo-ext" aria-label="文件类型">' +
          formsFeature.options(
            [
              ["compatible", "当前客户端兼容"],
              ["all", "全部格式"],
              ["mrs", ".mrs"],
              ["srs", ".srs"],
              ["list", ".list"],
              ["json", ".json"],
              ["yaml", ".yaml"],
            ],
            state.repoExt,
          ) +
          "</select>",
      ) +
      '</div><div class="hint">' +
      (state.activeRuleId
        ? "将选中的文件追加到「" +
          esc(
            formsFeature.ruleDisplayName(
              formsFeature
                .cfg()
                .rules.find((r) => r.id === state.activeRuleId) || {},
            ),
          ) +
          "」中使用。"
        : "选择多个文件后，创建一条包含多个规则集的规则。") +
      '</div></div><div id="repo-results">' +
      repoResults() +
      "</div>" +
      "</section>"
    );
  }

  const rulePickerIsOpen = () =>
    $("#modal").open && $("#modal").dataset.kind === "rule-picker";

  function renderRulePicker() {
    layoutFeature.modal(
      state.activeRuleId ? "选择规则集" : "在线规则仓库",
      repoView(),
      '<span id="selected-count">已选 ' +
        state.selectedFiles.size +
        " 个文件</span>" +
        formsFeature.button("取消", "close-modal") +
        formsFeature.button(state.activeRuleId ? "确认选择" : "添加到规则", state.activeRuleId ? "confirm-rule-sources" : "add-files", "primary"),
      "rule-picker",
    );
  }

  function openRulePicker(id) {
    const rule = formsFeature.cfg().rules.find((rule) => rule.id === id);
    if (id && !rule) return;
    state.activeRuleId = id || null;
    state.selectedFiles = new Set((rule?.sources || []).map((file) => file.url));
    state.selectionFiles = new Map(
      [
        ...configuredRuleSources(formsFeature.cfg()),
        ...state.repoFiles,
        ...(rule?.sources || []),
      ].map((file) => [file.url, file]),
    );
    if (!state.repoLoaded && !state.repoBusy) void loadRepo();
    else renderRulePicker();
  }

  function refreshRepositoryView() {
    if (rulePickerIsOpen()) renderRulePicker();
  }

  function clearRulePicker() {
    if ($("#modal").dataset.kind !== "rule-picker") return;
    state.activeRuleId = null;
    state.selectedFiles.clear();
    state.selectionFiles.clear();
  }

  function configuredSourcesView() {
    const files = configuredRuleSources(formsFeature.cfg());
    return (
      '<section class="panel configured-sources"><div class="panel-head"><h2>已添加的规则集</h2><span class="badge">' +
      files.length +
      ' 个</span></div><div class="file-list">' +
      files
        .map(
          (file) =>
            '<label class="file-row"><input type="checkbox" data-file="' +
            esc(file.url) +
            '" ' +
            (state.selectedFiles.has(file.url) ? "checked" : "") +
            "><span>" +
            esc(file.name) +
            "<small>" +
            esc(file.path) +
            '</small></span><a class="repo-original" href="' +
            esc(file.url) +
            '" target="_blank" rel="noopener noreferrer">原文件 ↗</a><span class="badge">已添加</span></label>',
        )
        .join("") +
      (files.length ? "" : '<div class="empty">尚未添加规则集。</div>') +
      "</div></section>"
    );
  }

  function filteredFiles() {
    return state.repoFiles.filter(
      (f) =>
        (state.repoExt === "all" || state.repoExt === "compatible"
          ? state.repoExt === "all" || compatible(f, state.project.client)
          : f.ext === state.repoExt) &&
        f.path.toLowerCase().includes(state.repoSearch.toLowerCase()),
    );
  }

  function repoResults() {
    if (state.repoBusy)
      return '<div class="empty">正在读取 GitHub 仓库文件树…</div>';
    if (state.repoError)
      return (
        '<div class="panel-body"><div class="hint error">' +
        esc(state.repoError) +
        "<br>" +
        repositoryLink() +
        "，也可在浏览器中查看和下载文件。</div></div>"
      );
    if (!state.repoLoaded)
      return '<div class="empty">点击“读取仓库”获取文件列表。不会自动下载全部规则文件。</div>';
    const all = filteredFiles();
    return (
      '<div class="repo-description">' +
      esc(REPOS.find((r) => r.id === state.repoLoaded)?.label) +
      " / " +
      esc(state.repoFolder) +
      " · " +
      all.length +
      " 个匹配文件" +
      (all.length > 250 ? " · 当前显示前 250 个，请搜索缩小范围" : "") +
      '</div><div class="folder-bar">' +
      repositoryFolders() +
      '</div><div class="file-list">' +
      all
        .slice(0, 250)
        .map((f) => {
          const ok = compatible(f, state.project.client);
          return (
            '<label class="file-row"><input type="checkbox" data-file="' +
            esc(f.url) +
            '" ' +
            (state.selectedFiles.has(f.url) ? "checked" : "") +
            " " +
            (!ok ? "disabled" : "") +
            "><span>" +
            esc(f.name) +
            "<small>" +
            esc(f.path) +
            '</small></span><a class="repo-original" href="' +
            esc(f.url) +
            '" target="_blank" rel="noopener noreferrer">原文件 ↗</a><span class="badge ' +
            (!ok ? "amber" : "") +
            '">' +
            f.ext +
            (!ok ? " · 不兼容" : "") +
            "</span></label>"
          );
        })
        .join("") +
      (all.length ? "" : '<div class="empty">没有符合筛选条件的文件。</div>') +
      "</div>"
    );
  }

  async function loadRepo() {
    state.repoBusy = true;
    state.repoError = "";
    if (!rulePickerIsOpen() && !$("#modal").open) renderRulePicker();
    else refreshRepositoryView();
    try {
      const id = state.repoId,
        data = await sessionFeature.api(
          "/api/rules?repo=" +
            encodeURIComponent(id) +
            (state.repoFolder
              ? "&folder=" +
                encodeURIComponent(
                  state.repoFolder === "__root__" ? "" : state.repoFolder,
                )
              : ""),
        );
      if (id !== state.repoId) return;
      state.repoFiles = data.files;
      state.repoFolders = data.folders || [];
      state.repoFolder = data.folder;
      state.repoLoaded = id;
      for (const file of state.repoFiles)
        state.selectionFiles.set(file.url, file);
      sessionFeature.toast("已读取 " + data.files.length + " 个仓库文件");
    } catch (e) {
      state.repoError = e.message;
    } finally {
      state.repoBusy = false;
      refreshRepositoryView();
    }
  }

  function repositoryFolders() {
    const repo = REPOS.find((r) => r.id === state.repoId),
      root = repo.prefix.replace(/\/$/, ""),
      parent = state.repoFolder.split("/").slice(0, -1).join("/");
    return (
      (state.repoFolder !== root
        ? formsFeature.button(
            "↑ 上级目录",
            "repo-folder",
            "small",
            'data-folder="' + esc(parent || "/") + '"',
          )
        : "") +
      (["meta", "sing"].includes(state.repoId)
        ? [
            "geo/geosite",
            "geo/geoip",
            "geo-lite/geosite",
            "geo-lite/geoip",
            "asn",
          ]
            .map((f) =>
              formsFeature.button(
                f,
                "repo-folder",
                "small",
                'data-folder="' + f + '"',
              ),
            )
            .join("")
        : "") +
      state.repoFolders
        .map((f) =>
          formsFeature.button(
            "▸ " + esc(f.name),
            "repo-folder",
            "small",
            'data-folder="' + esc(f.path) + '"',
          ),
        )
        .join("")
    );
  }

  return {
    repositoryLink,
    repoView,
    rulePickerIsOpen,
    renderRulePicker,
    openRulePicker,
    refreshRepositoryView,
    clearRulePicker,
    configuredSourcesView,
    filteredFiles,
    repoResults,
    loadRepo,
    repositoryFolders,
  };
}
