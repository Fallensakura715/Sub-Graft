import { $, esc, icon, availableNavItems } from "./helpers.js";
import { CLIENTS, templatesFor, applyTemplate, clone, uid } from "../shared/model.js";
import { download } from "./backup.js";
import { buildBackendLink, buildImportUrl, sourceStats, sourceDates } from "./conversion.js";

const CLIENT_ICON_EXT = { mihomo: "png", singbox: "svg" };
const REPO_URL = String(import.meta.env?.VITE_REPO_URL || "").trim();
export const clientIcon = (id) =>
  id === "xray"
    ? `<span class="client-logo xray" data-key="client-logo" aria-hidden="true"><svg viewBox="0 0 1000 1000" fill="currentColor" stroke="none"><polygon points="530,530 900,530 650,650 530,1000"/><polygon points="470,530 470,900 350,650 0,530"/><polygon points="530,470 530,100 650,350 1000,470"/><polygon points="470,470 100,470 350,350 470,0"/></svg></span>`
    : `<span class="client-logo ${id}" data-key="client-logo"><img alt="" width="32" height="32" src="${import.meta.env?.BASE_URL || "/"}client-icons/${id}.${CLIENT_ICON_EXT[id] || "jpg"}"></span>`;
const LOCAL_BACKEND = "http://127.0.0.1:25500";
const field = (label, id, value, attrs = "") =>
  `<label class="field"><span>${label}</span><input id="${id}" value="${esc(value)}" ${attrs}></label>`;

export function createApp({ state, forms, layout, session, fields }) {
  const button = forms.button;
  const prefs = () =>
    (state.project.preferences ??= {
      defaultClient: "mihomo",
      defaultBackend: LOCAL_BACKEND,
      theme: "system",
      backends: [{ id: "local", name: "本地 SubConverter", url: LOCAL_BACKEND }],
    });
  prefs();
  const linkTokens = new Map();
  let generatedUrl = "",
    linkTimer,
    linkSequence = 0,
    linkPending = false,
    linkError = "",
    linkFingerprint = "";

  const backendDefault = () =>
    state.project.client !== "xray" && (forms.cfg().backendDefault ?? !forms.cfg().templateId);
  const hasNodes = (c = forms.cfg()) =>
    Boolean(
      c.nodes.length ||
        (state.project.client === "xray" &&
          (c.sectionOverrides?.groups ||
            c.nativeExtensionEntries?.groups?.some((e) => e.values.trim()))),
    );
  const urlValue = () => {
    try {
      return backendDefault() ? buildBackendLink(state.project) : generatedUrl;
    } catch {
      return "";
    }
  };
  const linkPlaceholder = () => {
    if (linkError) return linkError;
    return state.project.subscriptions.some((s) => s.url) || hasNodes()
      ? ""
      : "添加订阅后，链接会显示在这里";
  };
  const close = () => $("#modal").close();
  const footer = (label, action, attrs = "") =>
    button("取消", "close-modal") + button(label, action, "primary", attrs);
  const clientOptions = (selected) =>
    forms.options(
      Object.entries(CLIENTS).map(([id, c]) => [id, c.name]),
      selected,
    );
  const clientPicker = (mobile = false) =>
    `<div class="project ${mobile ? "mobile-client" : "desktop-client"} ${state.appView === "config" ? "config-client" : ""}">${state.appView === "config" ? "" : clientIcon(state.project.client)}${forms.selectWrap(`<select id="${mobile ? "mobile-client-select" : "client-select"}" data-client-picker aria-label="切换客户端">${clientOptions(state.project.client)}</select>`)}</div>`;

  function shell(configContent) {
    applyTheme();
    const c = forms.cfg(),
      view = state.appView;
    const navigation = availableNavItems(state.project);
    const route = view + (view === "config" ? ":" + state.page + ":" + state.project.client : "");
    const groupCount =
      state.project.client === "xray"
        ? (c.nodes?.length || 0)
        : c.groups.length;
    const navCount = (id) =>
      id === "rules"
        ? `<span class="nav-count">${c.rules.length}</span>`
        : id === "groups"
          ? `<span class="nav-count">${groupCount}</span>`
          : "";
    const sidebar =
      view === "config"
        ? `<aside class="sidebar">${clientPicker()}<nav class="config-nav" aria-label="配置栏目"><span class="nav-indicator" aria-hidden="true"></span>${navigation
            .map(
              ([id, ico, label]) =>
                `<button class="nav ${state.page === id ? "active" : ""}" data-page="${id}" ${state.page === id ? 'aria-current="page"' : ""}>${icon(ico)}<span>${label}</span>${navCount(id)}</button>`,
            )
            .join("")}</nav></aside>`
        : "";
    const tabs = [
      ["convert", "link", "订阅转换"],
      ["config", "layers", "配置页面"],
      ["settings", "settings", "设置"],
    ];
    const githubLink = REPO_URL
      ? `<a class="github-pill" href="${esc(REPO_URL)}" target="_blank" rel="noopener noreferrer" title="GitHub" aria-label="GitHub">${icon("github")}</a>`
      : "";
    return `<div class="desktop-stage" data-view="${view}"><header class="app-topbar"><a class="brand" href="#" data-action="go-convert"><span class="brand-mark">${icon("route")}</span><span>订阅工坊<small>Subscription Studio</small></span></a>${clientPicker(true)}<div class="app-navigation"><nav class="glass-tabs" data-active="${view}" aria-label="主导航"><span class="tab-indicator" aria-hidden="true"></span>${tabs.map(([id, ico, name]) => `<button class="app-tab ${view === id ? "active" : ""}" data-app-view="${id}" aria-pressed="${view === id}">${icon(ico)}<span>${name}</span></button>`).join("")}</nav>${githubLink}</div></header><div class="app-frame ${view === "convert" ? "conversion-frame" : ""}"><div class="shell ${view === "config" ? "config-shell" : "single-shell"}">${sidebar}<main class="main ${view === "convert" ? "convert-main" : "scroll-main"}" data-route="${route}" id="main-content">${view === "convert" ? convertView() : view === "settings" ? settingsView() : configContent()}</main></div></div></div>`;
  }

  function templateMenu(mode = "select") {
    const c = forms.cfg(),
      custom = state.project.customTemplates.filter((t) => t.client === state.project.client);
    const option = (id, name) => {
      const selected = mode === "select" && !backendDefault() && c.templateId === id;
      return button(
        `<span>${esc(name)}</span>${selected ? icon("check") : ""}`,
        mode === "select" ? "choose-template" : "create-from-template",
        "menu-option",
        `data-id="${esc(id)}"${mode === "select" ? ` role="menuitemradio" aria-checked="${selected}"` : ""}`,
      );
    };
    const defaultOption =
      mode === "select" && state.project.client !== "xray"
        ? button(
            "<span>后端默认</span>" + (backendDefault() ? icon("check") : ""),
            "backend-default",
            "menu-option",
            `role="menuitemradio" aria-checked="${backendDefault()}"`,
          ) + "<hr>"
        : "";
    return `${defaultOption}<div class="menu-label">内置模板</div>${templatesFor(state.project.client).map((t) => option(t.id, t.name)).join("")}${custom.length ? `<div class="menu-label">我的模板</div>${custom.map((t) => option(t.id, t.name)).join("")}` : ""}${mode === "select" ? `<hr>${button("新建空白模板", "new-blank-template", "menu-option", 'role="menuitem"')}${button("基于模板新建", "new-from-template", "menu-option", 'role="menuitem"')}` : ""}`;
  }

  function sourceCard(s, i) {
    const stats = sourceStats(s),
      count = s.nodeCounts?.[state.project.client];
    const { updated, expires } = sourceDates(s);
    const percent = stats.percent === null ? null : Math.floor(stats.percent);
    return `<article class="source-card" data-motion-key="source:${esc(s.id)}">
      <div class="source-card-head">
        <h3 title="${esc(s.name)}">${esc(s.name)}</h3>
        <div class="source-actions">
          ${button(icon("edit"), "source-edit", "icon-button", `data-index="${i}" title="编辑订阅链接" aria-label="编辑 ${esc(s.name)}"`)}
          ${button(icon("refresh"), "source-refresh", "icon-button", `data-index="${i}" title="更新订阅" aria-label="更新 ${esc(s.name)}"`)}
          <button class="icon-button dropdown-trigger" data-dropdown="source-menu-${i}" aria-haspopup="menu" aria-expanded="false" aria-label="更多订阅操作" title="更多操作">${icon("more")}</button>
          <div id="source-menu-${i}" popover="auto" class="popover studio-dropdown" role="menu">
            ${button("查看 / 编辑节点文件", "source-nodes", "menu-option", `data-index="${i}" role="menuitem"`)}
            ${button("导出节点", "source-export", "menu-option", `data-index="${i}" role="menuitem"`)}
            ${button(icon("trash") + "删除订阅", "source-delete", "menu-option danger", `data-index="${i}" role="menuitem"`)}
          </div>
        </div>
      </div>
      <div class="source-traffic">
        <svg class="traffic-ring" viewBox="0 0 44 44" role="img" aria-label="${percent === null ? "未知剩余流量" : `剩余流量 ${percent}%`}">
          <circle cx="22" cy="22" r="18"/>
          ${percent === null ? "" : `<circle class="traffic-value" cx="22" cy="22" r="18" pathLength="100" stroke-dasharray="${percent} 100" transform="rotate(-90 22 22)"/>`}
          <text x="22" y="22" dy=".35em" text-anchor="middle" aria-hidden="true">${percent === null ? "–" : percent + "%"}</text>
        </svg>
        <div><strong>${esc(stats.traffic)}</strong><small>${count === undefined ? "节点数待更新" : count + " 个节点"}</small></div>
      </div>
      <div class="source-dates"><small>更新 ${esc(updated)}</small><small class="${stats.expiry === "已到期" ? "danger" : ""}">到期 ${esc(expires)}</small></div>
    </article>`;
  }

  function convertView() {
    const c = forms.cfg(),
      url = urlValue(),
      sources = state.project.subscriptions;
    const backends = [...prefs().backends];
    if (!backends.some((b) => b.url === state.project.backend))
      backends.push({ url: state.project.backend, name: "当前后端" });
    const client = state.project.client,
      disabled = url && !linkPending ? "" : "disabled";
    const backendName = backends.find((b) => b.url === state.project.backend)?.name || "转换后端";
    const templateName = backendDefault() ? "后端默认" : c.templateName;
    const selector = (id, glyph, label, value) =>
      `<button type="button" ${id === "template" ? 'id="template-trigger"' : ""} class="conversion-tool conversion-selector dropdown-trigger" data-dropdown="${id}-options" aria-label="${label}：${esc(value)}" aria-haspopup="menu" aria-expanded="false">${icon(glyph)}<span class="conversion-selection"><span class="conversion-selection-label">${label}</span><strong title="${esc(value)}">${esc(value)}</strong></span>${icon("chevron")}</button>`;
    const backendMenu = backends
      .map((b) =>
        button(
          `<span>${esc(b.name)}</span>${b.url === state.project.backend ? icon("check") : ""}`,
          "choose-backend",
          "menu-option",
          `data-url="${esc(b.url)}" role="menuitemradio" aria-checked="${b.url === state.project.backend}"`,
        ),
      )
      .join("");
    return `<h1 class="visually-hidden">订阅转换</h1>
      <section class="source-section" aria-labelledby="source-heading">
        <div class="section-heading"><h2 id="source-heading">订阅源 <span class="count-pill">${sources.length}</span></h2>
          ${sources.length ? `<div class="row">${button(icon("refresh") + "全部更新", "source-refresh-all", "ghost small")}${button(icon("plus") + "添加订阅", "source-add", "small soft-primary")}</div>` : ""}
        </div>
        <div class="source-list ${sources.length ? "source-grid" : "source-empty-well"}">
          ${sources.length ? sources.map(sourceCard).join("") : `<div class="source-empty-content"><p>添加订阅链接，自动获取节点与流量信息</p>${button(icon("plus") + "添加订阅", "source-add", "primary empty-source-action")}</div>`}
        </div>
        <div class="source-bottom"><span>${c.nodes.length} 个可用节点</span>${button(icon("code") + "节点文件", "all-nodes", "text-button")}${button("导入节点", "import-nodes", "text-button")}</div>
      </section>
      <div class="conversion-dock">
        <section class="client-section"><div class="section-heading"><h2>目标客户端</h2></div><div class="client-choices" role="group" aria-label="目标客户端">${Object.entries(CLIENTS).map(([id, option]) => `<button class="client-choice ${client === id ? "selected" : ""}" data-action="switch-client" data-client="${id}" aria-pressed="${client === id}">${clientIcon(id)}<span>${option.name}</span></button>`).join("")}</div></section>
        <section class="conversion-toolbar" aria-label="转换选项">
          <div class="conversion-tools">
            ${selector("backend", "server", "转换后端", backendName)}
            <div id="backend-options" popover="auto" class="popover studio-dropdown" role="menu"><div class="menu-label">转换后端</div>${backendMenu}<hr>${button("自定义转换后端", "backend-modal", "menu-option", 'role="menuitem"')}${button("管理后端", "manage-backends", "menu-option", 'role="menuitem"')}</div>
            ${selector("template", "layers", "配置模板", templateName)}
            <div id="template-options" popover="auto" class="popover studio-dropdown" role="menu">${templateMenu()}<hr>${button("管理模板", "manage-templates", "menu-option", 'role="menuitem"')}</div>
            ${button(icon("edit") + "<span>编辑配置</span>", "edit-config", "conversion-tool")}
          </div>
        </section>
        <section class="generated-section"><div class="generated-heading"><h2>${icon("link")}生成的订阅链接</h2></div><div class="generated-controls"><input id="generated-link" type="text" readonly aria-label="生成的订阅链接" value="${esc(url)}" placeholder="${esc(linkPlaceholder())}" title="${esc(linkError)}" aria-invalid="${Boolean(linkError)}"><div class="link-actions">${button(icon("copy") + "复制", "link-copy", "", disabled)}${button(icon("qr"), "link-qr", "icon-button", `title="二维码" aria-label="显示订阅二维码" ${disabled}`)}${button(icon("eye"), "link-preview", "icon-button", `title="预览配置" aria-label="预览配置" ${sources.some((s) => s.url) || hasNodes(c) ? "" : "disabled"}`)}${button(client === "xray" ? icon("download") + "下载 Xray 配置" : `导入 ${CLIENTS[client].name}${icon("external")}`, "link-import", "primary import-button", disabled)}</div></div></section>
      </div>`;
  }

  function settingsView() {
    const p = prefs();
    return `<div class="settings-stack"><section class="settings-card"><div class="settings-card-head">${icon("settings")}<h2>默认选项</h2></div><div class="fields"><label class="field"><span>默认客户端</span>${forms.selectWrap(`<select data-preference="defaultClient">${clientOptions(p.defaultClient)}</select>`)}</label><label class="field"><span>默认后端</span>${forms.selectWrap(`<select data-preference="defaultBackend">${forms.options(p.backends.map((b) => [b.url, b.name]), p.defaultBackend)}</select>`)}</label></div><p class="section-note">下次打开时使用默认选项；当前客户端可在工作区切换。</p></section><section class="settings-card" id="backend-settings"><div class="settings-card-head">${icon("server")}<h2>转换后端</h2><span class="spacer"></span>${button(icon("plus") + "添加后端", "backend-modal", "small soft-primary")}</div><div class="backend-list">${p.backends.map((b, i) => `<div class="backend-row" data-motion-key="backend:${esc(b.id)}"><span class="backend-dot">${icon("server")}</span><div><strong>${esc(b.name)}</strong><small>${esc(b.url)}</small></div>${b.url === p.defaultBackend ? '<span class="badge green">默认</span>' : ""}${button("测速", "backend-test", "small ghost", `data-index="${i}"`)}${button(icon("edit"), "backend-modal", "ghost icon-button", `data-index="${i}" aria-label="编辑后端"`)}${button("删除", "backend-delete", "small ghost danger", `data-index="${i}" ${p.backends.length === 1 ? "disabled" : ""}`)}</div>`).join("")}</div></section><section class="settings-card"><div class="settings-card-head">${icon("moon")}<h2>外观主题</h2></div><div class="theme-choices" role="group" aria-label="主题">${[["light", "浅色"], ["dark", "深色"], ["system", "跟随系统"]].map(([id, name]) => button(`<span class="theme-preview ${id}"><i></i><i></i></span>${name}${p.theme === id ? icon("check") : ""}`, "set-theme", "theme-choice " + (p.theme === id ? "selected" : ""), `data-theme="${id}" aria-pressed="${p.theme === id}"`)).join("")}</div></section><section class="settings-card"><div class="settings-card-head">${icon("shield")}<h2>数据备份</h2></div><div class="row">${button(icon("download") + "普通备份", "export-project")}${button(icon("shield") + "加密备份", "export-encrypted")}${button("导入备份", "import-project")}</div><p class="section-note">普通备份排除订阅和节点凭据。加密备份保留完整数据，使用密码在本机加密。</p></section><section class="settings-card" id="template-settings"><div class="settings-card-head">${icon("layers")}<h2>配置列表</h2><span class="spacer"></span>${button(icon("plus") + "新建空白模板", "new-blank-template", "small soft-primary")}</div><label class="field"><span>当前项目名称</span><input data-project-bind="name" value="${esc(state.project.name)}"></label><div class="config-list">${Object.entries(CLIENTS).map(([id, client]) => `<div class="config-list-row">${clientIcon(id)}<div><strong>${client.name}</strong><small>${esc(state.project.clients[id].templateId ? state.project.clients[id].templateName : "尚未创建配置")}</small></div>${button("编辑", "open-client-config", "small ghost", `data-client="${id}"`)}</div>`).join("")}</div><h3 class="settings-subtitle">我的模板</h3>${state.project.customTemplates.map((t) => `<div class="saved-template-row" data-motion-key="template:${esc(t.id)}"><span>${icon("file")}${esc(t.name)}<small>${CLIENTS[t.client]?.name || t.client}</small></span>${button("使用", "use-saved-template", "small soft-primary", `data-id="${esc(t.id)}" data-client="${t.client}"`)}${button("删除", "delete-saved-template", "small ghost danger", `data-id="${esc(t.id)}"`)}</div>`).join("") || '<p class="section-note">还没有个人模板。在配置页面编辑后，可以保存为模板。</p>'}</section></div>`;
  }

  function applyTheme() {
    const mode = prefs().theme;
    document.documentElement.dataset.theme =
      mode === "system"
        ? matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light"
        : mode;
    document.documentElement.style.colorScheme = document.documentElement.dataset.theme;
  }

  function switchClient(id) {
    const select = document.createElement("select");
    select.id = "client-select";
    select.innerHTML = clientOptions(id);
    select.value = id;
    fields.handleChange({ target: select });
    updateLink();
  }

  function navigate(view, page) {
    if (state.sectionEditMode) throw Error("请先保存或取消分区配置编辑。");
    state.appView = view;
    if (page) state.page = page;
    if (
      view === "config" &&
      !availableNavItems(state.project).some(([id]) => id === state.page)
    ) {
      state.page = "general";
    }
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
    layout.modal(
      s ? "编辑订阅链接" : "添加订阅",
      field(
        "订阅名称",
        "source-name",
        s?.name || "",
        'placeholder="例如：我的日常订阅" maxlength="80"',
      ) +
        field(
          "订阅链接",
          "source-url",
          s?.url || "",
          'type="url" placeholder="https://example.com/subscribe?token=…" autocomplete="off"',
        ) +
        '<p class="section-note">订阅链接仅保留在当前会话中；普通备份不会包含链接。</p>',
      footer(s ? "保存修改" : "添加订阅", "source-save", `data-index="${index}"`),
      "source",
    );
    requestAnimationFrame(() => $("#source-name")?.focus());
  }

  async function refreshSources(index, el) {
    const list =
      index === undefined
        ? state.project.subscriptions.map((s, i) => [s, i])
        : [[state.project.subscriptions[index], index]];
    if (!list.length) throw Error("请先添加订阅链接。");
    const key = state.project.client;
    const failures = [];
    el.disabled = true;
    el.classList.add("is-loading");
    try {
      for (const [s] of list) {
        try {
          if (!s.url) throw Error("请先填写订阅链接");
          const d = await session.api("/api/convert", {
            client: key,
            backend: state.project.backend,
            urls: [s.url],
          });
          s.nodesByClient ??= {};
          s.nodesByClient[key] = d.nodes;
          s.nodeCounts ??= {};
          s.nodeCounts[key] = d.nodes.length;
          s.updatedAt = new Date().toISOString();
          s.info = d.subscriptionInfo?.[0] || null;
          s.warnings = d.warnings;
        } catch (error) {
          failures.push(s.name + "：" + error.message);
        }
      }
      const collected = state.project.subscriptions.flatMap(
        (s) => s.nodesByClient?.[key] || [],
      );
      const unique = new Map(collected.map((n) => [JSON.stringify(n), n]));
      state.project.clients[key].nodes = [...unique.values()];
      state.project.clients[key].nodeWarnings = failures;
      session.save();
      layout.render();
      session.toast(
        failures.length
          ? failures.join("；")
          : `已更新 ${list.length} 个订阅，共 ${unique.size} 个节点。`,
      );
    } finally {
      el.disabled = false;
      el.classList.remove("is-loading");
    }
  }

  async function nodesText(nodes) {
    if (state.project.client === "mihomo") {
      const { default: YAML } = await import("yaml");
      return YAML.stringify({ proxies: nodes });
    }
    if (["singbox", "xray"].includes(state.project.client)) {
      return JSON.stringify({ outbounds: nodes }, null, 2);
    }
    return nodes
      .map((n) => (typeof n === "string" ? n : n._native || n.raw || n.line || ""))
      .join("\n");
  }

  async function openNodes(index) {
    const nodes =
      index === undefined
        ? forms.cfg().nodes
        : state.project.subscriptions[index].nodesByClient?.[state.project.client] || [];
    const text = await nodesText(nodes);
    layout.modal(
      (index === undefined ? "全部" : esc(state.project.subscriptions[index].name)) +
        " · 节点文件",
      forms.codeEditor(
        text,
        CLIENTS[state.project.client].ext,
        "node-import",
        'id="source-node-editor"',
        16,
      ),
      button("关闭", "close-modal") +
        button(
          "导出节点",
          "source-export",
          "",
          index === undefined ? "" : `data-index="${index}"`,
        ) +
        button(
          "保存节点文件",
          "source-nodes-save",
          "primary",
          index === undefined ? "" : `data-index="${index}"`,
        ),
      "nodes",
    );
  }

  function refreshLinkDom() {
    const url = urlValue(),
      input = $("#generated-link");
    if (input) {
      input.value = url;
      input.placeholder = linkPlaceholder();
      input.title = linkError;
      input.setAttribute("aria-invalid", String(Boolean(linkError)));
    }
    for (const action of ["link-copy", "link-qr", "link-import"])
      document
        .querySelectorAll(`[data-action="${action}"]`)
        .forEach((el) => (el.disabled = !url || linkPending));
  }

  function updateLink() {
    clearTimeout(linkTimer);
    linkError = "";
    if (backendDefault()) {
      linkSequence++;
      generatedUrl = "";
      linkPending = false;
      linkFingerprint = "";
      refreshLinkDom();
      return;
    }
    const payload = {
      token: linkTokens.get(state.project.client),
      client: state.project.client,
      backend: state.project.backend,
      urls: state.project.subscriptions.map((s) => s.url).filter(Boolean),
      config: clone(forms.cfg()),
      baseUrl: state.project.publicBaseUrl,
    };
    const fingerprint = JSON.stringify({ ...payload, token: undefined });
    if (fingerprint === linkFingerprint && generatedUrl) {
      refreshLinkDom();
      return;
    }
    const seq = ++linkSequence;
    generatedUrl = "";
    if (!payload.urls.length && !hasNodes(payload.config)) {
      linkPending = false;
      refreshLinkDom();
      return;
    }
    linkPending = true;
    refreshLinkDom();
    linkTimer = setTimeout(async () => {
      try {
        const d = await session.api("/api/conversion-link", payload);
        linkTokens.set(payload.client, d.token);
        if (seq !== linkSequence) return;
        generatedUrl = d.url;
        linkFingerprint = fingerprint;
      } catch (error) {
        if (seq === linkSequence) linkError = error.message;
      } finally {
        if (seq === linkSequence) {
          linkPending = false;
          refreshLinkDom();
        }
      }
    }, 250);
  }

  async function copyLink() {
    const url = urlValue();
    if (!url || linkPending) throw Error("请先添加订阅，等待链接生成。");
    await navigator.clipboard.writeText(url);
    session.toast("订阅链接已复制。");
  }

  async function click(event) {
    const tab = event.target.closest("[data-app-view]");
    if (tab) {
      navigate(tab.dataset.appView);
      return true;
    }
    const el = event.target.closest("[data-action]");
    if (!el || el.disabled) return false;
    const action = el.dataset.action,
      index = el.dataset.index === undefined ? undefined : Number(el.dataset.index),
      c = forms.cfg();
    switch (action) {
      case "go-convert":
        event.preventDefault();
        navigate("convert");
        break;
      case "switch-client":
        switchClient(el.dataset.client);
        break;
      case "source-add":
        sourceModal();
        break;
      case "source-edit":
        sourceModal(index);
        break;
      case "source-save": {
        const name = $("#source-name").value.trim(),
          value = $("#source-url").value.trim();
        let url;
        try {
          url = new URL(value);
        } catch {
          throw Error("请填写有效的订阅链接。");
        }
        if (!["http:", "https:"].includes(url.protocol))
          throw Error("订阅链接需要使用 HTTP 或 HTTPS。");
        const s = {
          id: uid(),
          name: name || "订阅 " + (state.project.subscriptions.length + 1),
          url: value,
        };
        if (index >= 0) {
          const previous = state.project.subscriptions[index];
          state.project.subscriptions[index] = {
            ...previous,
            ...s,
            id: previous.id,
            ...(previous.url === value
              ? {}
              : { nodesByClient: {}, nodeCounts: {}, info: null, updatedAt: null }),
          };
          c.nodes = state.project.subscriptions.flatMap(
            (source) => source.nodesByClient?.[state.project.client] || [],
          );
        } else state.project.subscriptions.push(s);
        close();
        session.save();
        layout.render();
        updateLink();
        break;
      }
      case "source-delete":
        state.project.subscriptions.splice(index, 1);
        c.nodes = state.project.subscriptions.flatMap(
          (s) => s.nodesByClient?.[state.project.client] || [],
        );
        session.save();
        layout.render();
        break;
      case "source-refresh":
        await refreshSources(index, el);
        break;
      case "source-refresh-all":
        await refreshSources(undefined, el);
        break;
      case "source-nodes":
        await openNodes(index);
        break;
      case "all-nodes":
        await openNodes();
        break;
      case "source-export": {
        const nodes =
          index === undefined
            ? c.nodes
            : state.project.subscriptions[index].nodesByClient?.[state.project.client] || [];
        if (!nodes.length) throw Error("尚无节点，请先更新订阅或导入节点文件。");
        download(
          "nodes-" + state.project.client + "." + CLIENTS[state.project.client].ext,
          await nodesText(nodes),
        );
        break;
      }
      case "source-nodes-save": {
        const d = await session.api("/api/parse-nodes", {
          client: state.project.client,
          text: $("#source-node-editor").value,
        });
        if (index === undefined) {
          c.nodes = d.nodes;
          if (!state.project.subscriptions.some((s) => s.url)) {
            c.backendDefault = false;
            c.templateId ||= "custom";
            c.templateName = c.templateId === "custom" ? "自定义配置" : c.templateName;
          }
        } else {
          const s = state.project.subscriptions[index];
          (s.nodesByClient ??= {})[state.project.client] = d.nodes;
          (s.nodeCounts ??= {})[state.project.client] = d.nodes.length;
          c.nodes = state.project.subscriptions.flatMap(
            (s) => s.nodesByClient?.[state.project.client] || [],
          );
        }
        close();
        session.save();
        layout.render();
        session.toast("节点文件已保存。");
        break;
      }
      case "backend-modal": {
        const b = index === undefined ? null : prefs().backends[index];
        layout.modal(
          b ? "编辑后端" : "添加自定义后端",
          field("名称", "custom-backend-name", b?.name || "", 'placeholder="例如：我的后端"') +
            field(
              "后端地址",
              "custom-backend-url",
              b?.url || "",
              'type="url" placeholder="https://sub.example.com"',
            ) +
            `<div class="backend-test-row">${button(icon("refresh") + "测试连接", "backend-test")}<span id="custom-backend-status" role="status"></span></div>`,
          footer("保存并使用", "backend-save", index === undefined ? "" : `data-index="${index}"`),
          "backend",
        );
        break;
      }
      case "backend-test": {
        const address =
          index === undefined
            ? $("#custom-backend-url").value.trim()
            : prefs().backends[index].url;
        const status = $("#custom-backend-status");
        const started = performance.now();
        el.disabled = true;
        try {
          const d = await session.api("/api/backend-check", { backend: address });
          const message = `${Math.round(performance.now() - started)} ms · ${d.version}`;
          if (status) status.textContent = message;
          else session.toast(message);
        } finally {
          el.disabled = false;
        }
        break;
      }
      case "backend-save": {
        const name = $("#custom-backend-name").value.trim(),
          value = $("#custom-backend-url").value.trim();
        let url;
        try {
          url = new URL(value);
        } catch {
          throw Error("请填写有效的后端地址。");
        }
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
          throw Error("后端地址必须为 HTTP(S)。");
        const backend = {
          id: uid(),
          name: name || url.hostname,
          url: url.toString().replace(/\/$/, ""),
        };
        if (index === undefined) {
          if (prefs().backends.some((b) => b.url === backend.url))
            throw Error("此后端已存在。");
          prefs().backends.push(backend);
        } else {
          if (prefs().defaultBackend === prefs().backends[index].url)
            prefs().defaultBackend = backend.url;
          prefs().backends[index] = backend;
        }
        state.project.backend = backend.url;
        close();
        session.save();
        layout.render();
        break;
      }
      case "backend-delete": {
        const [removed] = prefs().backends.splice(index, 1);
        if (prefs().defaultBackend === removed.url)
          prefs().defaultBackend = prefs().backends[0].url;
        if (state.project.backend === removed.url)
          state.project.backend = prefs().defaultBackend;
        session.save();
        layout.render();
        break;
      }
      case "manage-backends":
        navigate("settings");
        requestAnimationFrame(() =>
          $("#backend-settings")?.scrollIntoView({ behavior: "smooth", block: "start" }),
        );
        break;
      case "manage-templates":
        navigate("settings");
        requestAnimationFrame(() =>
          $("#template-settings")?.scrollIntoView({ behavior: "smooth", block: "start" }),
        );
        break;
      case "choose-backend":
        state.project.backend = el.dataset.url;
        session.save();
        layout.render();
        break;
      case "edit-config":
        navigate("config", "general");
        break;
      case "backend-default":
        c.backendDefault = true;
        session.save();
        layout.render();
        break;
      case "choose-template": {
        const key = state.project.client;
        el.disabled = true;
        try {
          await session.installTemplate(el.dataset.id);
          state.project.clients[key].backendDefault = false;
          session.save();
          layout.render();
        } finally {
          el.disabled = false;
        }
        break;
      }
      case "new-blank-template":
        applyTemplate(state.project, "custom");
        forms.cfg().backendDefault = false;
        session.save();
        navigate("config", "general");
        break;
      case "new-from-template":
        if (!backendDefault() && c.templateId) {
          c.templateName = c.templateName + " · 副本";
          c.templateId = "custom";
          session.save();
          navigate("config", "general");
        } else
          layout.modal(
            "选择一个模板作为起点",
            `<div class="template-picker-list">${templateMenu("create")}</div>`,
            button("取消", "close-modal"),
            "template-picker",
          );
        break;
      case "create-from-template":
        await session.installTemplate(el.dataset.id);
        forms.cfg().backendDefault = false;
        forms.cfg().templateName += " · 副本";
        forms.cfg().templateId = "custom";
        close();
        session.save();
        navigate("config", "general");
        break;
      case "open-client-config":
        switchClient(el.dataset.client);
        navigate("config", "general");
        break;
      case "use-saved-template":
        switchClient(el.dataset.client);
        await session.installTemplate(el.dataset.id);
        forms.cfg().backendDefault = false;
        session.save();
        navigate("convert");
        break;
      case "delete-saved-template":
        state.project.customTemplates = state.project.customTemplates.filter(
          (t) => t.id !== el.dataset.id,
        );
        session.save();
        layout.render();
        break;
      case "set-theme":
        prefs().theme = el.dataset.theme;
        applyTheme();
        session.save();
        layout.render();
        break;
      case "link-copy":
        await copyLink();
        break;
      case "link-import": {
        const url = urlValue();
        if (!url) throw Error("请先生成订阅链接。");
        if (state.project.client === "xray") {
          const result = await session.api("/api/conversion-preview", {
            client: "xray",
            config: clone(c),
            backend: state.project.backend,
            urls: state.project.subscriptions.map((source) => source.url).filter(Boolean),
          });
          if (result.errors.length) throw Error(result.errors.join("；"));
          download("xray.json", result.text, "application/json");
        } else location.href = buildImportUrl(url, state.project.client, state.project.name);
        break;
      }
      case "link-qr": {
        const url = urlValue();
        if (!url) throw Error("请先生成订阅链接。");
        const { default: qrcode } = await import("qrcode-generator");
        const qr = qrcode(0, "M");
        try {
          qr.addData(url);
          qr.make();
        } catch {
          throw Error("链接太长，无法生成二维码，请复制链接。");
        }
        layout.modal(
          "订阅二维码",
          `<div class="qr-preview">${qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })}<p>使用客户端扫描，导入当前订阅。</p></div>`,
          button("关闭", "close-modal") + button("复制链接", "link-copy", "primary"),
          "qr",
        );
        break;
      }
      case "link-preview": {
        el.disabled = true;
        try {
          const d = await session.api("/api/conversion-preview", {
            client: state.project.client,
            backend: state.project.backend,
            urls: state.project.subscriptions.map((s) => s.url).filter(Boolean),
            config: clone(c),
            backendDefault: backendDefault(),
          });
          if (d.errors?.length) throw Error(d.errors.join("；"));
          layout.modal(
            CLIENTS[state.project.client].name + " · 配置预览",
            forms.codeEditor(
              d.text,
              CLIENTS[state.project.client].ext,
              "conversion-preview",
              'id="conversion-preview"',
              18,
            ),
            button("关闭", "close-modal") +
              button("复制链接", "link-copy", "primary", urlValue() ? "" : "disabled"),
            "conversion-preview",
          );
        } finally {
          el.disabled = false;
        }
        break;
      }
      default:
        return false;
    }
    return true;
  }

  function change(event) {
    const el = event.target;
    if (el.dataset.preference) {
      prefs()[el.dataset.preference] = el.value;
      session.save();
      return true;
    }
    return false;
  }

  return {
    shell,
    convertView,
    settingsView,
    click,
    change,
    applyTheme,
    updateLink,
    dispose: () => {
      clearTimeout(linkTimer);
      linkSequence++;
    },
  };
}
