import YAML from "yaml";
import { $, esc, icon, icons, availableNavItems } from "./helpers.js";
import { CLIENTS, templatesFor, applyTemplate, configuredRuleSources, clone, uid } from "../shared/model.js";
import { download } from "./backup.js";
import { buildBackendLink, buildImportUrl, sourceStats } from "./conversion.js";

Object.assign(icons, {
  github: "M9 19c-4 1-4-2-6-2m12 5v-4c0-1-.2-2-1-2 3-.4 6-1.5 6-6a5 5 0 0 0-1.3-3.5A4.5 4.5 0 0 0 18.6 3S17.4 2.6 15 4a13 13 0 0 0-6 0C6.6 2.6 5.4 3 5.4 3a4.5 4.5 0 0 0 .1 3.5A5 5 0 0 0 4 10c0 4.5 3 5.6 6 6-.7.5-1 1.2-1 2v4",
  external: "M7 17 17 7M7 7h10v10", refresh: "M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2", qr: "M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM19 15h2v6h-6v-2",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  edit: "m16 3 5 5-12 12-6 1 1-6zM14 5l5 5", more: "M5 12h.01M12 12h.01M19 12h.01", chevron: "m6 9 6 6 6-6",
  server: "M4 3h16v7H4zM4 14h16v7H4zM7 6h.01M7 17h.01M11 6h6M11 17h6", clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  moon: "M20 15a9 9 0 0 1-11-11 9 9 0 1 0 11 11", ban: "M5 5l14 14M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
});
const clientPaths = {
  mihomo: "M4 9 5 3l5 4h4l5-4 1 6v8l-8 4-8-4zM7 12h2M15 12h2M10 16h4",
  singbox: "M4 6h16v13H4zM8 6V3h8v3M8 11h8M8 15h5",
  loon: "M5 17 16 3l3 5-9 13zM12 9l5 4M4 21l4-1",
  quantumultx: "M18 17a8 8 0 1 1 1-3M12 12l8 8M11 4v4",
  shadowrocket: "M9 15 6 12c2-6 7-8 14-8 0 7-2 12-8 14l-3-3M7 14l-3 2-1 5 5-1 2-3M14 9h.01",
};
export const clientIcon = id => `<span class="client-logo ${id}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${clientPaths[id]}"/></svg></span>`;
const LOCAL_BACKEND = "http://127.0.0.1:25500";
const field = (label, id, value, attrs = "") => `<label class="field"><span>${label}</span><input id="${id}" value="${esc(value)}" ${attrs}></label>`;

export function createApp({ state, forms, layout, session, repository, actions, fields }) {
  const button = forms.button;
  state.project.preferences ??= { defaultClient: "mihomo", defaultBackend: LOCAL_BACKEND, theme: "system", backends: [{ id: "local", name: "本地 SubConverter", url: LOCAL_BACKEND }] };
  const prefs = () => state.project.preferences ??= { defaultClient: "mihomo", defaultBackend: LOCAL_BACKEND, theme: "system", backends: [{ id: "local", name: "本地 SubConverter", url: LOCAL_BACKEND }] };
  const linkTokens = new Map();
  let lastRoute = "", lastAppView = "convert", generatedUrl = "", linkTimer, linkSequence = 0, linkPending = false, linkError = "", linkFingerprint = "";
  const backendDefault = () => forms.cfg().backendDefault ?? !forms.cfg().templateId;
  const urlValue = () => { try { return backendDefault() ? buildBackendLink(state.project) : generatedUrl; } catch { return ""; } };
  const close = () => $("#modal").close();
  const footer = (label, action, attrs = "") => button("取消", "close-modal") + button(label, action, "primary", attrs);
  const clientOptions = selected => forms.options(Object.entries(CLIENTS).map(([id, c]) => [id, c.name]), selected);
  const sourceUrl = s => { try { return new URL(s.url).hostname; } catch { return "尚未填写链接"; } };
  function shell(configContent) {
    applyTheme();
    const c = forms.cfg(), view = state.appView;
    const navigation = availableNavItems(state.project).filter(([id]) => !["templates", "settings", "preview"].includes(id));
    const route = view + (view === "config" ? state.page : "");
    const animate = lastRoute !== route; lastRoute = route;
    const previousAppView = lastAppView;
    lastAppView = view;
    const sidebar = view === "config" ? `<aside class="sidebar"><div class="project"><label for="client-select">当前客户端</label><select id="client-select">${clientOptions(state.project.client)}</select><span title="${esc(c.templateName)}">${esc(c.templateId ? c.templateName : "尚未选择模板")}</span></div><div class="nav-label">配置工作区</div>${navigation.map(([id, ico, label]) => `<button class="nav ${state.page === id ? "active" : ""}" data-page="${id}" ${state.page === id ? 'aria-current="page"' : ""}>${icon(ico)}${label}${id === "rules" ? `<span class="nav-count">${c.rules.length}</span>` : ""}</button>`).join("")}<button class="nav ${state.page === "rulesets" ? "active" : ""}" data-page="rulesets">${icon("file")}规则集</button><button class="nav ${state.page === "catalog" ? "active" : ""}" data-page="catalog">${icon("globe")}在线规则仓库</button><button class="nav ${state.page === "preview" ? "active" : ""}" data-page="preview">${icon("code")}完整配置预览</button><div class="side-bottom"><span><i class="status-dot"></i> 配置自动保存在本机</span>${button(icon("plus") + "保存为模板", "save-template", "ghost small", c.templateId ? "" : "disabled")}</div></aside>` : "";
    const tabs = [["convert", "link", "订阅转换"], ["config", "layers", "配置页面"], ["settings", "settings", "设置"]];
    return `<div class="desktop-stage"><header class="app-topbar"><a class="brand" href="#" data-action="go-convert"><span class="brand-mark">${icon("route")}</span><span>订阅工坊<small>Subscription Studio</small></span></a><nav class="glass-tabs" data-active="${view}" data-from="${previousAppView}" aria-label="主导航"><span class="tab-indicator" aria-hidden="true"></span>${tabs.map(([id, ico, name]) => `<button class="app-tab ${view === id ? "active" : ""}" data-app-view="${id}" aria-pressed="${view === id}">${icon(ico)}<span>${name}</span></button>`).join("")}</nav><a class="github-pill" href="https://github.com/" target="_blank" rel="noopener noreferrer" title="项目地址待设置">${icon("github")}<span>GitHub</span>${icon("external")}</a></header><div class="app-frame ${view === "convert" ? "conversion-frame" : ""}"><div class="window-bar"><span class="window-dots"><i></i><i></i><i></i></span><span>${view === "convert" ? "订阅转换" : view === "settings" ? "偏好设置" : "配置工作区"}</span><span class="local-status"><i class="status-dot"></i>本地自动保存</span></div><div class="shell ${view === "config" ? "config-shell" : "single-shell"}">${sidebar}<main class="main ${view === "convert" ? "convert-main" : "scroll-main"} ${animate ? "route-enter" : ""}" id="main-content">${view === "convert" ? convertView() : view === "settings" ? settingsView() : configContent()}</main></div></div><footer class="app-caption"><span>让订阅与配置，各就其位。</span><span>由 SubConverter 驱动</span></footer></div>`;
  }
  function templateMenu(mode = "select") {
    const c = forms.cfg(), custom = state.project.customTemplates.filter(t => t.client === state.project.client);
    const option = (id, name, mine) => button(`<span class="template-glyph">${mine ? "◆" : "○"}</span><span>${esc(name)}</span>${!backendDefault() && c.templateId === id ? icon("check") : ""}`, mode === "select" ? "choose-template" : "create-from-template", "menu-option", `data-id="${esc(id)}" role="menuitem"`);
    return `${mode === "select" ? button(icon("ban") + "<span>后端默认（不指定模板）</span>" + (backendDefault() ? icon("check") : ""), "backend-default", "menu-option", 'role="menuitem"') + '<hr>' : ""}<div class="menu-label">我的模板</div>${custom.map(t => option(t.id, t.name, true)).join("") || '<p class="menu-empty">还没有个人模板</p>'}<div class="menu-label">内置 / 远程模板</div>${templatesFor(state.project.client).map(t => option(t.id, t.name + (t.id === "fakeip" ? "（推荐）" : ""), false)).join("")}${mode === "select" ? `<hr>${button(icon("plus") + "新建空白模板", "new-blank-template", "menu-option", 'role="menuitem"')}${button(icon("layers") + "基于模板新建", "new-from-template", "menu-option", 'role="menuitem"')}${button("管理模板" + icon("external"), "manage-templates", "menu-option", 'role="menuitem"')}` : ""}`;
  }
  function sourceRow(s, i) {
    const stats = sourceStats(s), count = s.nodeCounts?.[state.project.client];
    const updated = s.updatedAt ? new Date(s.updatedAt).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "尚未更新";
    return `<article class="source-row"><span class="source-symbol">${icon("link")}</span><div class="source-name"><strong>${esc(s.name)}</strong><small>${esc(sourceUrl(s))}</small><small class="source-inline-updated">更新于 ${updated}</small></div><div class="source-traffic"><span>${esc(stats.traffic)}</span><progress class="traffic-track" value="${stats.percent ?? 0}" max="100" aria-label="剩余流量比例"></progress></div><div class="source-meta"><span>${count === undefined ? "节点数待更新" : count + " 个节点"}</span><small>${stats.expiry}</small></div><div class="source-updated"><span>${icon("clock")}${updated}</span><small>上次更新时间</small></div><div class="source-actions">${button(icon("edit"), "source-edit", "icon-button", `data-index="${i}" title="编辑订阅链接" aria-label="编辑 ${esc(s.name)}"`)}${button(icon("refresh"), "source-refresh", "icon-button", `data-index="${i}" title="更新订阅" aria-label="更新 ${esc(s.name)}"`)}<details class="more-menu"><summary aria-label="更多订阅操作" title="更多操作">${icon("more")}</summary><div class="popover source-popover">${button(icon("code") + "查看 / 编辑节点文件", "source-nodes", "menu-option", `data-index="${i}"`)}${button(icon("download") + "导出节点", "source-export", "menu-option", `data-index="${i}"`)}${button("删除订阅", "source-delete", "menu-option danger", `data-index="${i}"`)}</div></details></div></article>`;
  }
  function convertView() {
    const c = forms.cfg(), url = urlValue(), sources = state.project.subscriptions;
    const backends = [...prefs().backends];
    if (!backends.some(b => b.url === state.project.backend)) backends.push({ url: state.project.backend, name: "当前后端" });
    return `<div class="convert-heading"><div><h1>订阅转换</h1><p>连接你的订阅，生成适合客户端的配置。</p></div><span class="subtle-label">${icon("shield")}本地编辑，随改随存</span></div><section class="source-section"><div class="section-heading"><h2>订阅源 <span class="count-pill">${sources.length}</span></h2><div class="row">${button(icon("refresh") + "全部更新", "source-refresh-all", "ghost small", sources.length ? "" : "disabled")}${button(icon("plus") + "添加订阅", "source-add", "small")}</div></div><div class="source-list">${sources.map(sourceRow).join("") || `<div class="source-empty"><span class="empty-link">${icon("link")}</span><div><strong>从你的第一个订阅开始</strong><p>添加订阅链接，或导入已有的节点文件。</p></div>${button(icon("plus") + "添加订阅", "source-add", "primary small")}</div>`}</div><div class="source-bottom"><span>${c.nodes.length ? `${c.nodes.length} 个可用节点` : "支持多个订阅合并转换"}</span>${button(icon("code") + "节点文件", "all-nodes", "text-button")}${button("导入节点", "import-nodes", "text-button")}</div></section><section class="client-section"><div class="section-heading"><h2>目标客户端</h2><span class="section-note">每个客户端保留独立配置</span></div><div class="client-choices" role="group" aria-label="目标客户端">${Object.entries(CLIENTS).map(([id, client]) => `<button class="client-choice ${state.project.client === id ? "selected" : ""}" data-action="switch-client" data-client="${id}" aria-pressed="${state.project.client === id}">${clientIcon(id)}<span>${client.name}</span><i class="client-check">${state.project.client === id ? icon("check") : ""}</i></button>`).join("")}</div></section><section class="conversion-options"><div class="option-block"><div class="option-label">${icon("server")}<label for="conversion-backend">转换后端</label>${button("自定义", "backend-modal", "text-button")}</div><select id="conversion-backend">${forms.options(backends.map(b => [b.url, b.name + " · " + b.url]), state.project.backend)}</select></div><div class="option-block"><div class="option-label">${icon("layers")}<span>配置模板</span>${button("编辑配置", "edit-config", "text-button")}</div><details class="template-dropdown"><summary><span>${icon(backendDefault() ? "ban" : "file")}${esc(backendDefault() ? "后端默认（不指定模板）" : c.templateName)}</span>${icon("chevron")}</summary><div class="popover template-popover" role="menu">${templateMenu()}</div></details></div></section><div class="manage-row"><span><i class="status-dot"></i><span id="conversion-status">${esc(linkError || (linkPending ? "正在更新链接…" : "参数变化后，链接实时更新"))}</span></span><div>${button("管理后端", "manage-backends", "text-button")}${button("管理模板", "manage-templates", "text-button")}</div></div><section class="generated-section"><div class="generated-heading"><h2>${icon("link")}生成的订阅链接</h2><span class="live-badge"><i></i>实时生成</span></div><div class="generated-controls"><input id="generated-link" type="text" readonly aria-label="生成的订阅链接" value="${esc(url)}" placeholder="${linkPending ? "正在生成链接…" : "添加订阅后，链接会显示在这里"}"><div class="link-actions">${button(icon("copy") + "复制", "link-copy", "primary", url && !linkPending ? "" : "disabled")}${button(icon("qr"), "link-qr", "icon-button", `title="二维码" aria-label="显示订阅二维码" ${url && !linkPending ? "" : "disabled"}`)}${button(icon("eye") + "预览", "link-preview", "", sources.some(s => s.url) || c.nodes.length ? "" : "disabled")}<div class="import-control">${button(icon("external") + "导入到", "link-import", "ghost", url && !linkPending ? "" : "disabled")}<select id="import-client" aria-label="导入客户端"><option value="">客户端</option>${clientOptions(state.linkClient || "")}</select></div></div></div><div class="generated-foot"><span>${CLIENTS[state.project.client].ext.toUpperCase()} 配置${backendDefault() ? " · 使用后端默认模板" : " · 包含当前配置修改"}</span><span>导入客户端可单独选择</span></div></section>`;
  }
  function settingsView() {
    const p = prefs();
    return `<div class="settings-heading"><h1>偏好设置</h1><p>让下一次转换，从熟悉的配置开始。</p></div><div class="settings-stack"><section class="settings-card"><div class="settings-card-head">${icon("settings")}<h2>默认选项</h2></div><div class="fields"><label class="field"><span>默认客户端</span><select data-preference="defaultClient">${clientOptions(p.defaultClient)}</select></label><label class="field"><span>默认后端</span><select data-preference="defaultBackend">${forms.options(p.backends.map(b => [b.url, b.name]), p.defaultBackend)}</select></label></div><p class="section-note">下次打开时使用默认选项；当前客户端可在工作区切换。</p></section><section class="settings-card" id="backend-settings"><div class="settings-card-head">${icon("server")}<h2>转换后端</h2><span class="spacer"></span>${button(icon("plus") + "添加后端", "backend-modal", "small")}</div><div class="backend-list">${p.backends.map((b, i) => `<div class="backend-row"><span class="backend-dot">${icon("server")}</span><div><strong>${esc(b.name)}</strong><small>${esc(b.url)}</small></div>${b.url === p.defaultBackend ? '<span class="badge green">默认</span>' : ""}${button("测速", "backend-test", "small ghost", `data-index="${i}"`)}${button(icon("edit"), "backend-modal", "icon-button", `data-index="${i}" aria-label="编辑后端"`)}${button("删除", "backend-delete", "small ghost danger", `data-index="${i}" ${p.backends.length === 1 ? "disabled" : ""}`)}</div>`).join("")}</div></section><section class="settings-card"><div class="settings-card-head">${icon("moon")}<h2>外观主题</h2></div><div class="theme-choices" role="group" aria-label="主题">${[["light", "浅色"], ["dark", "深色"], ["system", "跟随系统"]].map(([id, name]) => button(`<span class="theme-preview ${id}"><i></i><i></i></span>${name}${p.theme === id ? icon("check") : ""}`, "set-theme", "theme-choice " + (p.theme === id ? "selected" : ""), `data-theme="${id}" aria-pressed="${p.theme === id}"`)).join("")}</div></section><section class="settings-card"><div class="settings-card-head">${icon("shield")}<h2>数据备份</h2></div><div class="row">${button(icon("download") + "普通备份", "export-project")}${button("加密备份", "export-encrypted")}${button("导入备份", "import-project")}</div><p class="section-note">普通备份排除订阅和节点凭据。加密备份保留完整数据，使用密码在本机加密。</p></section><section class="settings-card" id="template-settings"><div class="settings-card-head">${icon("layers")}<h2>配置列表</h2><span class="spacer"></span>${button(icon("plus") + "新建空白模板", "new-blank-template", "small")}</div><label class="field"><span>当前项目名称</span><input data-project-bind="name" value="${esc(state.project.name)}"></label><div class="config-list">${Object.entries(CLIENTS).map(([id, client]) => `<div class="config-list-row">${clientIcon(id)}<div><strong>${client.name}</strong><small>${esc(state.project.clients[id].templateId ? state.project.clients[id].templateName : "尚未创建配置")}</small></div>${button("编辑", "open-client-config", "small ghost", `data-client="${id}"`)}</div>`).join("")}</div><h3 class="settings-subtitle">我的模板</h3>${state.project.customTemplates.map(t => `<div class="saved-template-row"><span>${icon("file")}${esc(t.name)}<small>${CLIENTS[t.client]?.name || t.client}</small></span>${button("使用", "use-saved-template", "small", `data-id="${esc(t.id)}" data-client="${t.client}"`)}${button("删除", "delete-saved-template", "small ghost danger", `data-id="${esc(t.id)}"`)}</div>`).join("") || '<p class="section-note">还没有个人模板。在配置页面编辑后，可以保存为模板。</p>'}</section><section class="settings-card"><div class="settings-card-head">${icon("code")}<h2>当前客户端编译选项</h2></div>${forms.field("日志级别", "logLevel", forms.cfg().logLevel, { options: ["debug", "info", "warn", "error"] })}${["mihomo", "shadowrocket"].includes(state.project.client) ? forms.toggle("IPv6", "ipv6", forms.cfg().ipv6) : ""}</section></div>`;
  }
  function ruleSetsView() {
    const sources = configuredRuleSources(forms.cfg());
    return `<div class="config-page-heading"><div><h1>规则集</h1><p>当前配置中使用的远程规则文件。</p></div><button data-page="catalog">${icon("globe")}在线规则仓库</button></div>${sources.length ? forms.panel("已引用的规则集 · " + sources.length, sources.map(s => `<div class="ruleset-list-row">${icon("file")}<div><strong>${esc(s.name || s.tag)}</strong><small>${esc(s.url)}</small></div><span class="badge">${esc(s.ext)}</span><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">原始文件</a></div>`).join("")) : '<div class="configuration-empty">' + icon("file") + '<h2>还没有引用规则集</h2><p>在规则编排中选择规则集，或到在线规则仓库浏览。</p><button data-page="rules">打开规则编排</button></div>'}`;
  }
  function applyTheme() {
    const mode = prefs().theme;
    document.documentElement.dataset.theme = mode === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : mode;
    document.documentElement.style.colorScheme = document.documentElement.dataset.theme;
  }
  function switchClient(id) {
    const select = document.createElement("select"); select.id = "client-select";
    select.innerHTML = clientOptions(id); select.value = id;
    fields.handleChange({ target: select });
    updateLink();
  }
  function navigate(view, page) {
    if (state.sectionEditMode) throw Error("请先保存或取消分区配置编辑。");
    state.appView = view;
    if (page) state.page = page;
    if (view === "config" && ["templates", "settings", "subscriptions"].includes(state.page)) state.page = "rules";
    if (view === "config" && !forms.cfg().templateId) {
      forms.cfg().templateId = "custom";
      forms.cfg().templateName = "自定义配置";
      forms.cfg().backendDefault = false;
      session.save();
    }
    layout.render();
  }
  function sourceModal(index = -1) {
    const s = state.project.subscriptions[index];
    layout.modal(s ? "编辑订阅链接" : "添加订阅", field("订阅名称", "source-name", s?.name || "", 'placeholder="例如：我的日常订阅" maxlength="80"') + field("订阅链接", "source-url", s?.url || "", 'type="url" placeholder="https://example.com/subscribe?token=…" autocomplete="off"') + '<p class="section-note">订阅链接仅保留在当前会话中；普通备份不会包含链接。</p>', footer(s ? "保存修改" : "添加订阅", "source-save", `data-index="${index}"`), "source");
    requestAnimationFrame(() => $("#source-name")?.focus());
  }
  async function refreshSources(index, el) {
    const list = index === undefined ? state.project.subscriptions.map((s, i) => [s, i]) : [[state.project.subscriptions[index], index]];
    if (!list.length) throw Error("请先添加订阅链接。");
    const key = state.project.client; const failures = [];
    el.disabled = true; el.classList.add("is-loading");
    try {
      for (const [s] of list) {
        try {
          if (!s.url) throw Error("请先填写订阅链接");
          const d = await session.api("/api/convert", { client: key, backend: state.project.backend, urls: [s.url] });
          s.nodesByClient ??= {}; s.nodesByClient[key] = d.nodes;
          s.nodeCounts ??= {}; s.nodeCounts[key] = d.nodes.length;
          s.updatedAt = new Date().toISOString();
          s.info = d.subscriptionInfo?.[0] || null;
          s.warnings = d.warnings;
        } catch (error) { failures.push(s.name + "：" + error.message); }
      }
      const collected = state.project.subscriptions.flatMap(s => s.nodesByClient?.[key] || []);
      const unique = new Map(collected.map(n => [JSON.stringify(n), n]));
      state.project.clients[key].nodes = [...unique.values()];
      state.project.clients[key].nodeWarnings = failures;
      session.save(); layout.render();
      session.toast(failures.length ? failures.join("；") : `已更新 ${list.length} 个订阅，共 ${unique.size} 个节点。`);
    } finally { el.disabled = false; el.classList.remove("is-loading"); }
  }
  function nodesText(nodes) {
    return state.project.client === "mihomo" ? YAML.stringify({ proxies: nodes }) : state.project.client === "singbox" ? JSON.stringify({ outbounds: nodes }, null, 2) : nodes.map(n => typeof n === "string" ? n : n._native || n.raw || n.line || "").join("\n");
  }
  function openNodes(index) {
    const nodes = index === undefined ? forms.cfg().nodes : state.project.subscriptions[index].nodesByClient?.[state.project.client] || [];
    layout.modal((index === undefined ? "全部" : esc(state.project.subscriptions[index].name)) + " · 节点文件", forms.codeEditor(nodesText(nodes), CLIENTS[state.project.client].ext, "node-import", 'id="source-node-editor"', 16), button("关闭", "close-modal") + button("导出节点", "source-export", "", index === undefined ? "" : `data-index="${index}"`) + button("保存节点文件", "source-nodes-save", "primary", index === undefined ? "" : `data-index="${index}"`), "nodes");
  }
  function refreshLinkDom() {
    const url = urlValue(), input = $("#generated-link");
    if (input) { input.value = url; input.placeholder = linkError || (linkPending ? "正在生成链接…" : "添加订阅后，链接会显示在这里"); }
    for (const action of ["link-copy", "link-qr", "link-import"]) document.querySelectorAll(`[data-action="${action}"]`).forEach(el => el.disabled = !url || linkPending);
    const status = $("#conversion-status"); if (status) status.textContent = linkError || (linkPending ? "正在更新链接…" : "参数变化后，链接实时更新");
  }
  function updateLink() {
    clearTimeout(linkTimer); linkError = "";
    if (backendDefault()) { linkSequence++; generatedUrl = ""; linkPending = false; linkFingerprint = ""; refreshLinkDom(); return; }
    const payload = { token: linkTokens.get(state.project.client), client: state.project.client, backend: state.project.backend, urls: state.project.subscriptions.map(s => s.url).filter(Boolean), config: clone(forms.cfg()), baseUrl: state.project.publicBaseUrl };
    const fingerprint = JSON.stringify({ ...payload, token: undefined });
    if (fingerprint === linkFingerprint && generatedUrl) { refreshLinkDom(); return; }
    const seq = ++linkSequence; generatedUrl = "";
    if (!payload.urls.length && !payload.config.nodes.length) { linkPending = false; refreshLinkDom(); return; }
    linkPending = true; refreshLinkDom();
    linkTimer = setTimeout(async () => {
      try {
        const d = await session.api("/api/conversion-link", payload);
        linkTokens.set(payload.client, d.token);
        if (seq !== linkSequence) return;
        generatedUrl = d.url; linkFingerprint = fingerprint;
      } catch (error) { if (seq === linkSequence) linkError = error.message; }
      finally { if (seq === linkSequence) { linkPending = false; refreshLinkDom(); } }
    }, 250);
  }
  async function copyLink() {
    const url = urlValue(); if (!url || linkPending) throw Error("请先添加订阅，等待链接生成。");
    await navigator.clipboard.writeText(url); session.toast("订阅链接已复制。");
  }
  async function click(event) {
    for (const menu of document.querySelectorAll(".more-menu[open], .template-dropdown[open]")) if (!menu.contains(event.target)) menu.open = false;
    const summary = event.target.closest(".more-menu>summary");
    if (summary) requestAnimationFrame(() => {
      const popover = summary.nextElementSibling, rect = summary.getBoundingClientRect();
      popover.style.top = Math.max(12, Math.min(rect.bottom + 5, innerHeight - popover.offsetHeight - 12)) + "px";
      popover.style.left = Math.max(12, Math.min(rect.right - popover.offsetWidth, innerWidth - popover.offsetWidth - 12)) + "px";
      popover.style.right = "auto";
    });
    const tab = event.target.closest("[data-app-view]");
    if (tab) { navigate(tab.dataset.appView); return true; }
    const el = event.target.closest("[data-action]"); if (!el || el.disabled) return false;
    const action = el.dataset.action, index = el.dataset.index === undefined ? undefined : Number(el.dataset.index), c = forms.cfg();
    switch (action) {
      case "go-convert": event.preventDefault(); navigate("convert"); break;
      case "switch-client": switchClient(el.dataset.client); break;
      case "source-add": sourceModal(); break;
      case "source-edit": sourceModal(index); break;
      case "source-save": {
        const name = $("#source-name").value.trim(), value = $("#source-url").value.trim();
        let url; try { url = new URL(value); } catch { throw Error("请填写有效的订阅链接。"); }
        if (!["http:", "https:"].includes(url.protocol)) throw Error("订阅链接需要使用 HTTP 或 HTTPS。");
        const s = { id: uid(), name: name || "订阅 " + (state.project.subscriptions.length + 1), url: value };
        if (index >= 0) {
          const previous = state.project.subscriptions[index];
          state.project.subscriptions[index] = { ...previous, ...s, ...(previous.url === value ? {} : { nodesByClient: {}, nodeCounts: {}, info: null, updatedAt: null }) };
          c.nodes = state.project.subscriptions.flatMap(source => source.nodesByClient?.[state.project.client] || []);
        } else state.project.subscriptions.push(s);
        close(); session.save(); layout.render(); updateLink(); break;
      }
      case "source-delete": state.project.subscriptions.splice(index, 1); c.nodes = state.project.subscriptions.flatMap(s => s.nodesByClient?.[state.project.client] || []); session.save(); layout.render(); break;
      case "source-refresh": await refreshSources(index, el); break;
      case "source-refresh-all": await refreshSources(undefined, el); break;
      case "source-nodes": openNodes(index); break;
      case "all-nodes": openNodes(); break;
      case "source-export": {
        const nodes = index === undefined ? c.nodes : state.project.subscriptions[index].nodesByClient?.[state.project.client] || [];
        if (!nodes.length) throw Error("尚无节点，请先更新订阅或导入节点文件。");
        download("nodes-" + state.project.client + "." + CLIENTS[state.project.client].ext, nodesText(nodes)); break;
      }
      case "source-nodes-save": {
        const d = await session.api("/api/parse-nodes", { client: state.project.client, text: $("#source-node-editor").value });
        if (index === undefined) { c.nodes = d.nodes; if (!state.project.subscriptions.some(s => s.url)) { c.backendDefault = false; c.templateId ||= "custom"; c.templateName = c.templateId === "custom" ? "自定义配置" : c.templateName; } }
        else { const s = state.project.subscriptions[index]; (s.nodesByClient ??= {})[state.project.client] = d.nodes; (s.nodeCounts ??= {})[state.project.client] = d.nodes.length; c.nodes = state.project.subscriptions.flatMap(s => s.nodesByClient?.[state.project.client] || []); }
        close(); session.save(); layout.render(); session.toast("节点文件已保存。"); break;
      }
      case "backend-modal": {
        const b = index === undefined ? null : prefs().backends[index];
        layout.modal(b ? "编辑后端" : "添加自定义后端", field("名称", "custom-backend-name", b?.name || "", 'placeholder="例如：我的后端"') + field("后端地址", "custom-backend-url", b?.url || "", 'type="url" placeholder="https://sub.example.com"') + `<div class="backend-test-row">${button(icon("refresh") + "测试连接", "backend-test")}<span id="custom-backend-status" role="status"></span></div>`, footer("保存并使用", "backend-save", index === undefined ? "" : `data-index="${index}"`), "backend"); break;
      }
      case "backend-test": {
        const address = index === undefined ? $("#custom-backend-url").value.trim() : prefs().backends[index].url;
        const status = $("#custom-backend-status"); const started = performance.now(); el.disabled = true;
        try { const d = await session.api("/api/backend-check", { backend: address }); const message = `${Math.round(performance.now() - started)} ms · ${d.version}`; if (status) status.textContent = message; else session.toast(message); } finally { el.disabled = false; } break;
      }
      case "backend-save": {
        const name = $("#custom-backend-name").value.trim(), value = $("#custom-backend-url").value.trim();
        let url; try { url = new URL(value); } catch { throw Error("请填写有效的后端地址。"); }
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw Error("后端地址必须为 HTTP(S)。");
        const backend = { id: uid(), name: name || url.hostname, url: url.toString().replace(/\/$/, "") };
        if (index === undefined) { if (prefs().backends.some(b => b.url === backend.url)) throw Error("此后端已存在。"); prefs().backends.push(backend); }
        else { if (prefs().defaultBackend === prefs().backends[index].url) prefs().defaultBackend = backend.url; prefs().backends[index] = backend; }
        state.project.backend = backend.url; close(); session.save(); layout.render(); break;
      }
      case "backend-delete": {
        const [removed] = prefs().backends.splice(index, 1); if (prefs().defaultBackend === removed.url) prefs().defaultBackend = prefs().backends[0].url; if (state.project.backend === removed.url) state.project.backend = prefs().defaultBackend; session.save(); layout.render(); break;
      }
      case "manage-backends": navigate("settings"); requestAnimationFrame(() => $("#backend-settings")?.scrollIntoView({ behavior: "smooth", block: "start" })); break;
      case "manage-templates": navigate("settings"); requestAnimationFrame(() => $("#template-settings")?.scrollIntoView({ behavior: "smooth", block: "start" })); break;
      case "edit-config": navigate("config", "rules"); break;
      case "backend-default": c.backendDefault = true; session.save(); layout.render(); break;
      case "choose-template": {
        const key = state.project.client;
        el.disabled = true;
        try { await session.installTemplate(el.dataset.id); state.project.clients[key].backendDefault = false; session.save(); layout.render(); }
        finally { el.disabled = false; }
        break;
      }
      case "new-blank-template": applyTemplate(state.project, "custom"); forms.cfg().backendDefault = false; session.save(); navigate("config", "rules"); break;
      case "new-from-template":
        if (!backendDefault() && c.templateId) { c.templateName = c.templateName + " · 副本"; c.templateId = "custom"; session.save(); navigate("config", "rules"); }
        else layout.modal("选择一个模板作为起点", `<div class="template-picker-list">${templateMenu("create")}</div>`, button("取消", "close-modal"), "template-picker");
        break;
      case "create-from-template": await session.installTemplate(el.dataset.id); forms.cfg().backendDefault = false; forms.cfg().templateName += " · 副本"; forms.cfg().templateId = "custom"; close(); session.save(); navigate("config", "rules"); break;
      case "open-client-config": switchClient(el.dataset.client); navigate("config", "rules"); break;
      case "use-saved-template": switchClient(el.dataset.client); await session.installTemplate(el.dataset.id); forms.cfg().backendDefault = false; session.save(); navigate("convert"); break;
      case "delete-saved-template": state.project.customTemplates = state.project.customTemplates.filter(t => t.id !== el.dataset.id); session.save(); layout.render(); break;
      case "set-theme": prefs().theme = el.dataset.theme; applyTheme(); session.save(); layout.render(); break;
      case "link-copy": await copyLink(); break;
      case "link-import": { const url = urlValue(); if (!url) throw Error("请先生成订阅链接。"); location.href = buildImportUrl(url, state.linkClient || state.project.client, state.project.name); break; }
      case "link-qr": {
        const url = urlValue(); if (!url) throw Error("请先生成订阅链接。");
        const { default: qrcode } = await import("qrcode-generator"); const qr = qrcode(0, "M");
        try { qr.addData(url); qr.make(); } catch { throw Error("链接太长，无法生成二维码，请复制链接。"); }
        layout.modal("订阅二维码", `<div class="qr-preview">${qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}<p>使用客户端扫描，导入当前订阅。</p></div>`, button("关闭", "close-modal") + button("复制链接", "link-copy", "primary"), "qr"); break;
      }
      case "link-preview": {
        el.disabled = true;
        try {
          const d = await session.api("/api/conversion-preview", { client: state.project.client, backend: state.project.backend, urls: state.project.subscriptions.map(s => s.url).filter(Boolean), config: clone(c), backendDefault: backendDefault() });
          if (d.errors?.length) throw Error(d.errors.join("；"));
          layout.modal(CLIENTS[state.project.client].name + " · 配置预览", forms.codeEditor(d.text, CLIENTS[state.project.client].ext, "conversion-preview", 'id="conversion-preview" readonly', 18), button("关闭", "close-modal") + button("复制链接", "link-copy", "primary", urlValue() ? "" : "disabled"), "conversion-preview");
        } finally { el.disabled = false; } break;
      }
      default: return false;
    }
    return true;
  }
  function input(event) { return false; }
  function change(event) {
    const el = event.target;
    if (el.id === "conversion-backend") { state.project.backend = el.value; session.save(); return true; }
    if (el.id === "import-client") { state.linkClient = el.value; return true; }
    if (el.dataset.preference) { prefs()[el.dataset.preference] = el.value; session.save(); return true; }
    return false;
  }
  return { shell, convertView, settingsView, ruleSetsView, click, input, change, applyTheme, updateLink, dispose: () => { clearTimeout(linkTimer); linkSequence++; } };
}
