import { createApp, h, onUpdated, ref } from "/vendor/vue.js";
import {
  CLIENTS,
  REPOS,
  uid,
  clone,
  lines,
  newRule,
  newProject,
  defaultClient,
  templatesFor,
  applyTemplate,
  stripSecrets,
  publicTemplate,
  compatible,
  reorder,
  RULE_TYPES,
  ruleTypeLabel,
  ruleTypesFor,
  prepareMitmEntries,
  validateProject,
  fileTag,
  configuredRuleSources,
  entryStateKey,
  isEntryEnabled,
} from "./model.js";
const $ = (s) => document.querySelector(s),
  esc = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const icons = {
  route: "M4 6h10a4 4 0 0 1 0 8H8m0 0 3-3m-3 3 3 3M4 6l3-3M4 6l3 3",
  network:
    "M12 3v6M4 17v-4h16v4M12 13v4M2 17h4v4H2zM10 17h4v4h-4zM18 17h4v4h-4zM9 3h6v6H9z",
  globe:
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18",
  shield: "M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6",
  file: "M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6",
  layers: "M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5",
  link: "M9 15l6-6M8 17l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 7l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0",
  list: "M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1",
  code: "m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16",
  settings: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M3 6h18M3 18h18",
  panel: "M3 4h18v15H3zM3 9h18M8 9v10",
  plus: "M12 5v14M5 12h14",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  check: "m5 12 4 4L19 6",
  grip: "M8 5h0M16 5h0M8 12h0M16 12h0M8 19h0M16 19h0",
  arrow: "m9 5 7 7-7 7",
  search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
};
const viewMarkup = ref("");
const viewVersion = ref(0);
function vnodeFromNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const props = {};
  for (const attr of node.attributes) {
    props[attr.name] = attr.value;
  }
  const children = [...node.childNodes].map(vnodeFromNode).filter((n) => n !== null);
  return h(node.localName, props, children.length ? children : undefined);
}
function markupNodes(markup) {
  const template = document.createElement("template");
  template.innerHTML = markup;
  return [...template.content.childNodes]
    .map(vnodeFromNode)
    .filter((node) => node !== null);
}
const icon = (name) =>
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  (icons[name] || icons.file) +
  '"/></svg>';
const navItems = [
  ["templates", "link", "订阅与配置"],
  ["groups", "network", "策略组"],
  ["rules", "list", "分流规则"],
  ["dns", "globe", "DNS"],
  ["inbounds", "route", "TUN / 入站"],
  ["panel", "panel", "面板与 API"],
  ["mitm", "shield", "MITM 与重写"],
  ["preview", "code", "配置预览"],
  ["settings", "settings", "项目设置"],
];
function availableNavItems() {
  return navItems.filter(([id]) =>
    !(["inbounds", "panel"].includes(id) && !["mihomo", "singbox"].includes(project.client)) &&
    !(id === "mitm" && !CLIENTS[project.client].mitm));
}
const expandedEntries = new Set();
const editorValidationTimers = new WeakMap();
const addRowPositions = new Map();
const entryKey = (kind, id) => project.client + ":" + kind + ":" + id;
let pendingMitmHost = false;
let pendingMitmHostIndex = null;
let project;
try {
  project = validateProject(
    JSON.parse(localStorage.getItem("subscription-studio-v1")),
  );
} catch {
  project = newProject();
}
let pendingImport = null;
let pendingDnsServer = null;
let page = "templates",
  rulesTab = "rules",
  templateTab = "builtin",
  repoId = project.client === "singbox" ? "sing" : "meta",
  repoFiles = [],
  repoFolders = [],
  repoFolder = "",
  repoLoaded = "",
  repoSearch = "",
  repoExt = "compatible",
  repoBusy = false,
  repoError = "",
  selectedFiles = new Set(),
  selectionFiles = new Map(),
  activeRuleId = null,
  compileResult = null,
  compileBusy = false,
  compileSeq = 0,
  compileTimer,
  toastTimer,
  previewDraft = "",
  previewEdited = false,
  previewDirty = false,
  previewEditMode = false,
  previewBaseline = "",
  previewEditBaselineEdited = false,
  previewVerified = "",
  previewKind = "full",
  previewSection = "",
  sectionReturnPage = "templates",
  sectionPreviewResult = null,
  sectionDraft = "",
  sectionBaseline = "",
  sectionEditMode = false;
const cfg = () => project.clients[project.client];
const button = (label, action, cls = "", attrs = "") =>
  /(?:-up|-down)$/.test(action) ? "" :
  '<button type="button" class="' +
  cls +
  '" data-action="' +
  action +
  '" ' +
  attrs +
  ">" +
  (/^(delete|remove)-/.test(action) ? "删除" : label) +
  "</button>";
const addChoices = {
  "add-group": ["策略组", "groups"],
  "add-dns-server": ["DNS 服务器", "dns"],
  "add-dns-rule": ["DNS 规则", "dns"],
  "add-dns-policy": ["DNS 策略", "dns"],
  "add-dns-text-server": ["DNS 服务器", "dns"],
  "add-tun": ["入站", "inbounds"],
  "add-mitm-host": ["主机名", "mitm"],
};
const addPositionKey = (zone) => project.client + ":" + zone;
function addPosition(zone, count, fallback = count) {
  const stored = addRowPositions.get(addPositionKey(zone));
  return Math.max(0, Math.min(count, stored ?? fallback));
}
function requestedAddIndex(element, count, fallback = count) {
  const raw = Number(element?.dataset.insertIndex);
  return Math.max(0, Math.min(count, Number.isInteger(raw) ? raw : fallback));
}
function moveToInsertionIndex(items, from, index) {
  if (from < 0 || from >= items.length) return;
  const [item] = items.splice(from, 1);
  items.splice(Math.max(0, Math.min(items.length, index)), 0, item);
}
function rowsWithAddEntry(action, attrs, zone, rows, fallback = rows.length) {
  const index = addPosition(zone, rows.length, fallback);
  const before = rows.slice(0, index).join("");
  const after = rows.slice(index).join("");
  return before + addEntryRow(action, attrs, zone, index) + after;
}
const addEntryRow = (action, attrs = "", zone = "", index = 0) => {
  const choice = addChoices[action];
  const zoneAttrs = zone ? ' data-add-row-zone="' + esc(zone) + '"' : "";
  const indexAttr = zone ? ' data-insert-index="' + index + '"' : "";
  return '<div class="entry-add-control"' + zoneAttrs + '>' +
    button(icon("plus") + "<span>在此添加</span>", action, "entry-add-row", attrs + indexAttr) +
    (choice ? '<div class="entry-type-picker" role="group" aria-label="添加类型">' +
      [["standard", choice[0]], ["custom", "自定义配置"], ["import", "导入片段"]].map(([type, label]) =>
        '<button type="button" class="entry-type-option" data-entry-type="' + type + '" data-add-action="' + action + '" data-extension-key="' + choice[1] + '" aria-pressed="' + (type === "standard") + '">' + esc(label) + '</button>',
      ).join("") +
      '</div>' : "") +
    "</div>";
};
const sortHandle = () => "";
const dnsTextServerKind = (path) => "dns.textServers:" + path;
function dnsTextServerValues(path) {
  const value = path.split(".").reduce((node, part) => node?.[part], cfg());
  return String(value || "").split(/[\r\n,]+/).map((item) => item.trim()).filter(Boolean);
}
function setDnsTextServerValues(path, values) {
  const separator = ["loon", "shadowrocket"].includes(project.client) ? ", " : "\n";
  setPath(cfg(), path, values.filter(Boolean).join(separator));
}
function dnsTextServerList(path, label) {
  const kind = dnsTextServerKind(path);
  const items = dnsTextServerValues(path);
  if (pendingDnsServer?.client === project.client && pendingDnsServer.path === path)
    items.splice(Math.max(0, Math.min(items.length, pendingDnsServer.index ?? items.length)), 0, "");
  const rows = items.map((value, index) =>
    '<div class="server-card dns-text-server" data-sort-zone="' + kind + '" data-sort-index="' + index + '" data-entry-item="' + esc(value) +
    '"><div class="row between server-title">' + sortHandle(kind, index, " DNS 服务器") +
    '<h3>' + esc(value || "新 DNS 服务器") + '</h3><div class="row">' +
    button("↑", "dns-row-up", "order-btn", 'data-kind="' + kind + '" data-index="' + index + '" aria-label="上移 DNS 服务器" ' + (index === 0 || !value ? "disabled" : "")) +
    button("↓", "dns-row-down", "order-btn", 'data-kind="' + kind + '" data-index="' + index + '" aria-label="下移 DNS 服务器" ' + (index === items.length - 1 || !value ? "disabled" : "")) +
    button("删除", "delete-dns-text-server", "small ghost danger", 'data-path="' + path + '" data-index="' + index + '"') +
    '</div></div><label class="field"><span>服务器地址</span><input data-dns-text-server-index="' + index +
    '" data-dns-path="' + path + '" value="' + esc(value) + '" placeholder="例如 https://1.1.1.1/dns-query"></label></div>',
  );
  return '<div class="field wide"><span>' + esc(label) + '</span><div class="dns-text-server-list">' +
    rowsWithAddEntry("add-dns-text-server", 'data-path="' + path + '"', kind, rows, 0) +
    "</div></div>";
}
function uiEntryOrder(key) {
  return project.uiOrder[project.client][key];
}
const options = (items, current) =>
  items
    .map((item) => {
      const [v, l] = Array.isArray(item) ? item : [item, item];
      return (
        '<option value="' +
        esc(v) +
        '" ' +
        (String(current) === String(v) ? "selected" : "") +
        ">" +
        esc(l) +
        "</option>"
      );
    })
    .join("");
const field = (label, path, value, extra = {}) =>
  '<label class="field ' +
  (extra.wide ? "wide" : "") +
  '"><span>' +
  esc(label) +
  (extra.default ? '<b class="value-default">预填</b>' : "") +
  "</span>" +
  (extra.options
    ? '<select data-bind="' +
      path +
      '" ' +
      (extra.rerender ? "data-rerender" : "") +
      ">" +
      options(extra.options, value) +
      "</select>"
    : extra.area
      ? '<textarea data-bind="' +
        path +
        '" rows="' +
        (extra.rows || 3) +
        '" ' +
        (extra.sensitive ? "data-sensitive" : "") +
        ">" +
        esc(value) +
        "</textarea>"
      : '<input data-bind="' +
        path +
        '" type="' +
        (extra.type || "text") +
        '" value="' +
        esc(value) +
        '" ' +
        (extra.type === "number" ? 'step="1"' : "") +
        " " +
        (extra.sensitive ? 'autocomplete="off" data-sensitive' : "") +
        " " +
        (extra.placeholder
          ? 'placeholder="' + esc(extra.placeholder) + '"'
          : "") +
        ">") +
  (extra.help ? "<small>" + esc(extra.help) + "</small>" : "") +
  "</label>";
const toggle = (label, path, value, help = "") =>
  '<div class="toggle-row"><div><h3>' +
  esc(label) +
  "</h3>" +
  (help ? '<p class="section-note">' + esc(help) + "</p>" : "") +
  '</div><label class="toggle rule-switch"><input type="checkbox" role="switch" data-bind="' +
  path +
  '" data-rerender ' +
  (value ? "checked" : "") +
  ' aria-label="' +
  esc(label) +
  '"><span aria-hidden="true"></span></label></div>';
const panel = (title, body, action = "") =>
  '<section class="panel"><div class="panel-head"><h2>' +
  title +
  "</h2>" +
  action +
  '</div><div class="panel-body">' +
  body +
  "</div></section>";
const policies = () => [...cfg().groups.map((g) => g.name), "DIRECT", "REJECT"];
function toast(s) {
  $("#toast").textContent = s;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 4000);
}
function save() {
  project.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(
      "subscription-studio-v1",
      JSON.stringify(stripSecrets(project)),
    );
  } catch {
    toast("浏览器存储不可用，请导出项目文件。");
  }
  scheduleCompile();
}
function setPath(obj, path, value) {
  const keys = path.split(".");
  let p = obj;
  for (const key of keys.slice(0, -1)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) return;
    p = p[key];
    if (p == null) return;
  }
  p[keys.at(-1)] = value;
}
async function api(path, data) {
  const res = await fetch(
    path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
  );
  const json = await res.json();
  if (!res.ok || json.error) throw Error(json.error || "请求失败");
  return json;
}
function currentPullUrl() {
  try {
    return (
      sessionStorage.getItem("subscription-studio-link:" + project.client) || ""
    );
  } catch {
    return "";
  }
}
function currentPullToken() {
  const match = currentPullUrl().match(/\/s\/([A-Za-z0-9_-]{32})$/);
  return match?.[1] || "";
}
async function installTemplate(id) {
  const custom = project.customTemplates.some(
    (t) => t.id === id && t.client === project.client,
  );
  if (custom) {
    applyTemplate(project, id);
    return;
  }
  const previous = cfg(),
    result = await api(
      "/api/default-template?client=" +
        encodeURIComponent(project.client) +
        "&mode=" +
        encodeURIComponent(id),
    );
  result.config.nodes = previous.nodes;
  result.config.nodeWarnings = previous.nodeWarnings;
  project.clients[project.client] = result.config;
}
function codeEditor(text, format, scope, attrs = "", rows = 8) {
  if (format === "preview") format = CLIENTS[project.client].ext === "yaml" ? "yaml" : CLIENTS[project.client].ext;
  const previewLocked = (scope === "preview" && !previewEditMode) || (scope === "section-preview" && !sectionEditMode),
    previewScope = scope === "preview";
  const lineCount = String(text || "").split(/\r?\n/).length;
  return '<div class="code-editor-wrap"><div class="editor-surface"><div class="editor-gutter" data-editor-gutter aria-hidden="true">' +
    Array.from({ length: lineCount }, (_, index) => '<span>' + (index + 1) + '</span>').join("") +
    '</div><textarea class="code-editor' + (previewScope ? " preview-editor" : "") + '" data-code-editor data-format="' + format + '" data-editor-scope="' + scope + '" aria-label="' + format.toUpperCase() + ' 配置编辑器" rows="' + rows + '" wrap="off" spellcheck="false" ' + (previewLocked ? "readonly " : "") + attrs + '>' + esc(text) + '</textarea>' +
    (previewLocked ? "" : '<div class="editor-completions" data-editor-completions role="listbox" hidden></div>') +
    '</div>' + (previewLocked ? "" : '<div class="editor-actions"><span class="editor-status" data-editor-status>自动检查</span></div><div class="editor-diagnostics" data-editor-diagnostics hidden></div>') + '</div>';
}
const newConfigFragment = (values = "", name = "自定义配置") => ({ id: uid(), name, values });
const ruleSwitchControl = (path, value) =>
  '<label class="rule-switch" title="启用规则"><input type="checkbox" role="switch" data-bind="' + path +
  '" aria-label="启用规则" ' + (value ? "checked" : "") + '><span aria-hidden="true"></span></label>';
const entrySwitchControl = (kind, item, index) =>
  '<label class="rule-switch" title="启用条目"><input type="checkbox" role="switch" data-entry-enable="' +
  esc(entryStateKey(kind, item, index)) + '" aria-label="启用条目" ' +
  (isEntryEnabled(cfg(), kind, item, index) ? "checked" : "") + '><span aria-hidden="true"></span></label>';
function firstLine(value) {
  return String(value ?? "").split(/\r?\n/).map((line) => line.trim()).find(Boolean) || "";
}
function ruleDisplayName(item, kind = "rules") {
  const name = String(item.name ?? "").trim();
  if (name) return name;
  if (kind === "dns.policies") return firstLine(item.domains) || firstLine(item.servers) || "未指定域名";
  if (kind === "dns.rules") {
    if (item.type === "custom") return firstLine(item.values) || "自定义 DNS 规则";
    return item.type || firstLine(item.values) || "DNS 规则";
  }
  if (item.type === "ruleset") {
    const source = item.sources?.find((file) => file.name || file.path);
    return source?.name || source?.path || "规则集";
  }
  if (item.type === "custom") return firstLine(item.values) || "自定义配置";
  return item.type ? ruleTypeLabel(item.type, project.client) : firstLine(item.values) || "分流规则";
}
function refreshRuleLabel(element) {
  const match = element.dataset.bind?.match(/^(rules|dns\.rules|dns\.policies)\.(\d+)\.(name|values|type|domains|servers)$/);
  if (!match) return;
  const [, kind, rawIndex] = match;
  const item = kind === "rules"
    ? cfg().rules[Number(rawIndex)]
    : kind === "dns.rules"
      ? cfg().dns.rules[Number(rawIndex)]
      : cfg().dns.policies[Number(rawIndex)];
  const title = element.closest(".entry-card")?.querySelector(".entry-name, h3");
  if (item && title) title.textContent = ruleDisplayName(item, kind);
}
function configFragmentCard(item, { cardClass = "server-card", attrs, stateKey, nameAttrs, editorAttrs, scope = "fragment", controls, extra = "", barControl = "", actionsWidth = 64, summaryName = null }) {
  const format = project.client === "mihomo" ? "yaml" : project.client === "singbox" ? "json" : "conf";
  const displayName = summaryName ?? (String(item.name ?? "").trim() || firstLine(item.values) || "自定义配置");
  return '<article class="' + cardClass + ' entry-card custom-entry-card" style="--entry-actions:' + actionsWidth + 'px" ' + attrs + '><details class="custom-config" data-entry-key="' + stateKey + '" ' + (expandedEntries.has(stateKey) ? "open" : "") + '><summary><span class="entry-name">' + esc(displayName) + '</span></summary><div class="entry-editor"><label class="field"><span>条目名称</span><input ' + nameAttrs + ' value="' + esc(item.name ?? "") + '"></label>' + extra + '<label class="field"><span>配置片段</span>' + codeEditor(item.values, format, scope, editorAttrs, 6) + '</label></div></details><div class="entry-controls">' + barControl + controls + '</div></article>';
}
function nativeExtensionPanel(key, title) {
  const c = cfg(),
    items = c.nativeExtensionEntries?.[key] || [],
    cards = items.map((item, index) => configFragmentCard(item, {
      attrs: 'data-sort-zone="extensions:' + key + '" data-sort-index="' + index + '" data-item-id="' + esc(item.id) + '"',
      stateKey: entryKey("extensions:" + key, item.id),
      nameAttrs: 'data-extension-name data-extension-key="' + key + '" data-extension-id="' + esc(item.id) + '"',
      editorAttrs: 'data-extension-key="' + key + '" data-extension-id="' + esc(item.id) + '"',
      controls: button("删除", "delete-extension", "small ghost danger", 'data-key="' + key + '" data-id="' + esc(item.id) + '"'),
      barControl: entrySwitchControl("extensions:" + key, item, index),
    })).join("");
  return cards ? '<div class="inline-custom-entries" data-sort-zone-list="extensions:' + key + '" aria-label="' + esc(title) + ' 自定义配置">' + cards + '</div>' : "";
}
function addNativeExtension(key, values = "", name = "自定义配置", index = cfg().nativeExtensionEntries[key].length) {
  const entry = newConfigFragment(values, name);
  cfg().nativeExtensionEntries[key].splice(Math.max(0, Math.min(cfg().nativeExtensionEntries[key].length, index)), 0, entry);
  expandedEntries.add(entryKey("extensions:" + key, entry.id));
  save();
  render();
  document.querySelector('textarea[data-extension-key="' + key + '"][data-extension-id="' + entry.id + '"]')?.focus();
}
function scheduleCompile() {
  clearTimeout(compileTimer);
  compileResult = null;
  compileSeq++;
  if (page === "preview" && previewKind === "full" && !previewEdited)
    compileTimer = setTimeout(() => generatePreview("template", false), 600);
  else renderInspector();
}
function render() {
  const c = cfg();
  const navigation = availableNavItems();
  if (!navigation.some(([id]) => id === page)) page = "templates";
  const markup =
    '<div class="app-frame"><header class="header"><div class="brand"><span class="brand-mark">' +
    icon("route") +
    '</span>订阅工坊</div><div class="breadcrumb">' +
    esc(project.name) +
    " / " +
    navigation.find((n) => n[0] === page)[2] +
    '</div><div class="spacer"></div><span class="saved"><i class="status-dot"></i> 本地自动保存</span><a class="repository-placeholder" href="https://github.com/" target="_blank" rel="noopener noreferrer">https://github.com/</a>' +
    '</header><div class="shell"><aside class="sidebar"><div class="project"><strong>' +
    esc(project.name) +
    "</strong><span>" +
    esc(c.templateName) +
    '</span></div>' +
    navigation
      .map(
        ([id, ico, label]) =>
          '<button class="nav ' +
          (id === page ? "active" : "") +
          '" data-page="' +
          id +
          '">' +
          icon(ico) +
          label +
          (id === "rules"
            ? '<span class="nav-count">' + c.rules.length + "</span>"
            : "") +
          "</button>",
      )
      .join("") +
    '<div class="side-bottom">SubConverter 驱动<br>配置在本地编辑，按客户端编译。</div></aside><main class="main">' +
    validationBanner() +
    pageContent() +
    "</main></div></div>";
  viewMarkup.value = markup;
  viewVersion.value++;
}
function validationSection(message) {
  const error = String(message);
  if (/dns|解析器|解析策略|FakeIP|nameserver/i.test(error)) return "dns";
  if (/策略组|成员不存在|循环引用/.test(error)) return "groups";
  if (/入站|TUN|Mixed|监听地址/.test(error)) return "inbounds";
  if (/面板|API/.test(error)) return "panel";
  if (/MITM|证书|主机名|重写/.test(error)) return "mitm";
  if (/规则|兜底|下载策略|MRS|SRS|端口规则|匹配值/.test(error)) return "rules";
  if (/节点|订阅|模板/.test(error)) return "templates";
  return "";
}
function validationBanner() {
  if (page === "preview" || compileResult?.client !== project.client || !compileResult?.errors?.length) return "";
  return '<div id="validation-errors" class="hint error validation-errors" role="alert"><strong>配置检查未通过</strong><ul>' +
    compileResult.errors.map((message) => {
      const section = validationSection(message);
      return '<li>' + (section
        ? '<button type="button" class="validation-jump" data-validation-section="' + section + '">' + esc(message) + '</button>'
        : esc(message)) + '</li>';
    }).join("") +
    '</ul></div>';
}
function showValidationTarget(errors) {
  const target = errors.map(validationSection).find(Boolean);
  if (!target) return;
  page = target;
  render();
  requestAnimationFrame(() => $("#validation-errors")?.scrollIntoView({ block: "start", behavior: "smooth" }));
}
function heading(title, description, actions = "") {
  return '<h1 class="visually-hidden">' + title + '</h1>' +
    (actions ? '<div class="page-head"><div class="row">' + actions + '</div></div>' : "");
}
function collapseEntryEditors() {
  document.querySelectorAll('.rule-card, [data-sort-zone]').forEach(card => {
    const kind = card.dataset.sortZone || "rules";
    const index = kind === "rules" ? cfg().rules.findIndex(r => r.id === card.dataset.ruleId) : Number(card.dataset.sortIndex);
    const item = kind === "rules" ? cfg().rules[index] : sortableItems(kind)?.[index];
    if (!item) return;
    const header = card.querySelector('.rule-top, .server-title, .panel-head');
    if (!header) return;
    const itemId = typeof item === "string" ? item || index : item.id ?? index;
    const stateKey = entryKey(kind, itemId), details = document.createElement("details");
    details.dataset.entryKey = stateKey;
    details.open = expandedEntries.has(stateKey);
    let name, preview;
    if (kind === "rules") {
      name = ruleDisplayName(item);
      const value = item.type === "ruleset" ? item.sources.map(f => f.name || f.path).join(", ") : item.values || JSON.stringify(item.nativeRule || {});
      preview = ruleTypeLabel(item.type, project.client) + " · " + value.replace(/\s+/g, " ") +
        (item.type === "custom" ? "" : " → " + item.policy) + (isEntryEnabled(cfg(), kind, item, index) ? "" : " · 已停用");
    } else if (kind === "groups") {
      name = String(item.name || "").trim() || item.type;
      preview = item.type + " · " + (item.includeNodes ? "全部订阅节点 + " : "") + item.members.join(", ");
    } else if (kind === "dns.servers") {
      name = String(item.tag || "").trim() || item.type || item.server;
      preview = item.type + " · " + (item.server || item.inet4 || "系统解析") + (item.detour ? " → " + item.detour : "");
    } else if (kind === "dns.rules") {
      name = ruleDisplayName(item, kind);
      preview = item.type + " · " + item.values + (item.type === "custom" ? "" : " → " + (item.action === "reject" ? "reject" : item.server));
    } else if (kind === "inbound.entries") {
      name = item === "tun" ? "TUN 虚拟网卡" : "Mixed 入站";
      preview = item === "tun"
        ? (cfg().inbound.tun ? "已启用" : "未启用") + " · " + cfg().inbound.device
        : (cfg().inbound.mixed ? "已启用" : "未启用") + " · " + cfg().inbound.listen + ":" + cfg().inbound.port;
    } else if (kind === "mitm.entries") {
      name = { https: "HTTPS 解密", rewrite: "URL 重写", script: "脚本" }[item] || item;
      preview = item === "https"
        ? (cfg().mitm.enabled ? "已启用" : "未启用") + " · " + cfg().mitm.hostname
        : item === "rewrite" ? cfg().mitm.rewrite : cfg().mitm.script;
    } else if (kind === "mitm.hostnames") {
      name = item || "新主机名";
      preview = item ? "MITM 主机名" : "填写要匹配的域名";
    } else if (kind.startsWith("dns.textServers:")) {
      name = item || "新 DNS 服务器";
      preview = item ? "DNS 服务器地址" : "填写解析器地址";
    } else {
      name = ruleDisplayName(item, kind);
      preview = item.domains + " → " + item.servers;
    }
    details.innerHTML = '<summary><span class="entry-name">' + esc(name) + '</span><span class="entry-preview">' + esc(preview) + '</span></summary>';
    const editor = document.createElement("div");
    editor.className = "entry-editor";
    const titleInput = header.querySelector('input.rule-title');
    if (titleInput) {
      const label = document.createElement("label");
      label.className = "field";
      label.innerHTML = '<span>规则名称</span>';
      titleInput.className = "";
      label.append(titleInput);
      editor.append(label);
    }
    const controls = document.createElement("div");
    controls.className = "entry-controls";
    const enabled = header.querySelector('input[type="checkbox"][data-bind$=".enabled"]');
    if (enabled) {
      const label = document.createElement("label");
      label.className = "rule-switch";
      label.title = "启用规则";
      enabled.setAttribute("role", "switch");
      label.append(enabled, Object.assign(document.createElement("span"), { ariaHidden: "true" }));
      controls.append(label);
    }
    card.querySelectorAll('[data-action$="-up"], [data-action$="-down"]').forEach(button => button.remove());
    header.querySelectorAll('button').forEach(button => controls.append(button));
    card.querySelectorAll('[data-action^="delete-"]').forEach(button => controls.append(button));
    if (kind.startsWith("dns.textServers:")) {
      const value = card.dataset.entryItem || "";
      const entryIndex = sortableItems(kind)?.indexOf(value) ?? index;
      if (value && !controls.querySelector('[role="switch"]'))
        controls.insertAdjacentHTML("afterbegin", entrySwitchControl(kind, value, entryIndex));
    } else if (item && !controls.querySelector('[role="switch"]'))
      controls.insertAdjacentHTML("afterbegin", entrySwitchControl(kind, item, index));
    if (["groups", "inbound.entries", "mitm.entries"].includes(kind)) editor.append(...card.querySelector('.panel-body').childNodes);
    else if (kind === "rules") editor.append(...card.querySelector('.rule-body').childNodes);
    else {
      header.remove();
      editor.append(...card.childNodes);
    }
    details.append(editor);
    card.replaceChildren(details, controls);
    card.classList.add("entry-card");
    card.style.setProperty("--entry-actions", (controls.childElementCount * 36 + 8) + "px");
  });
  document.querySelectorAll(".toggle-row input[role=switch]").forEach(input => {
    if (!["dns.enabled", "inbound.mixed", "inbound.tun", "panel.enabled", "mitm.enabled"].includes(input.dataset.bind)) return;
    const row = input.closest(".toggle-row");
    const card = input.closest(".entry-card");
    const controls = card?.querySelector(":scope > .entry-controls") || input.closest(".panel")?.querySelector(":scope > .panel-head");
    if (!controls) return;
    const label = input.closest(".rule-switch");
    label.title = input.getAttribute("aria-label");
    controls.append(label);
    const help = row.querySelector(".section-note");
    if (help) row.replaceWith(help);
    else row.remove();
    if (card) card.style.setProperty("--entry-actions", (controls.childElementCount * 36 + 8) + "px");
  });
  document.querySelectorAll('.entry-card').forEach(card => {
    const control = card.querySelector(':scope > .entry-controls input[role="switch"]');
    card.classList.toggle("entry-disabled", control?.checked === false || card.querySelector('[data-bind$=".enabled"]')?.checked === false);
  });
  document.querySelectorAll('details[data-entry-key]').forEach(details => {
    details.addEventListener("toggle", () => {
      if (!details.isConnected) return;
      if (details.open) expandedEntries.add(details.dataset.entryKey);
      else {
        expandedEntries.delete(details.dataset.entryKey);
        render();
      }
    });
  });
}
function withInspector(content) {
  return (
    '<div class="workspace"><aside class="inspector" id="inspector"></aside><div class="content">' +
    content +
    "</div></div>"
  );
}
function currentSectionSummary() {
  const c = cfg(), show = (values) => values.filter(Boolean).join(" · ") || "暂无配置";
  switch (page) {
    case "templates":
      return ["订阅与配置", show([c.templateName, project.subscriptions.length + " 个订阅", c.nodes.length + " 个节点"])];
    case "rules":
      if (rulesTab === "repository")
        return ["在线仓库", show([repoLoaded ? repoFiles.length + " 个文件" : "尚未读取", "已选 " + selectedFiles.size + " 个"])];
      return ["分流规则", show([c.rules.filter((rule) => rule.enabled).length + " 条启用", ...c.rules.slice(0, 3).map((rule) => ruleDisplayName(rule)), "兜底 " + c.final])];
    case "groups":
      return ["策略组", show(c.groups.map((group) => group.name + " · " + group.type))];
    case "dns": {
      const dns = c.dns;
      const current = project.client === "singbox"
        ? c.dnsTab === "rules"
          ? dns.rules.map((rule) => rule.type + " · " + rule.values)
          : dns.servers.map((server) => server.tag + " · " + server.type)
        : [dns.enabled === undefined ? "" : dns.enabled ? "已启用" : "未启用", dns.mode || dns.ipMode, ...dnsTextServerValues("dns.servers").slice(0, 3), ...(dns.nameservers ? lines(dns.nameservers).slice(0, 3) : [])];
      return ["DNS", show(current)];
    }
    case "inbounds":
      return ["TUN / 入站", show(["Mixed " + (c.inbound.mixed ? "已启用" : "未启用") + " · " + c.inbound.listen + ":" + c.inbound.port, "TUN " + (c.inbound.tun ? "已启用" : "未启用") + " · " + c.inbound.device])];
    case "panel":
      return ["面板与 API", show([c.panel.enabled ? "已启用" : "未启用", c.panel.listen, c.panel.ui])];
    case "mitm":
      if (c.mitmTab === "hostnames") return ["MITM 主机名", show(mitmHostValues())];
      if (c.mitmTab === "certificate") return ["CA 配置", c.mitm.enabled ? "HTTPS 解密已启用" : "HTTPS 解密未启用"];
      return ["重写与本地配置", show(["远程重写 " + (c.nativeExtensionEntries.mitm?.length || 0) + " 段", c.mitm.rewrite, c.mitm.script])];
    case "preview":
      return previewKind === "section"
        ? [sectionName(previewSection), cfg().sectionOverrides?.[previewSection] !== undefined ? "已应用编辑配置" : sectionPreviewResult?.errors?.[0] || "已包含当前模板配置"]
        : ["配置预览", compileResult ? compileResult.errors?.[0] || (previewDirty ? "有未保存编辑" : compileResult.mode === "full" ? "完整配置已生成" : "模板预览已生成") : "尚未生成配置"];
    case "settings":
      return ["项目设置", show([project.name, project.backend])];
    default:
      return ["当前部分", c.templateName];
  }
}
function sectionName(section) {
  return ({ templates: "订阅与配置", subscriptions: "订阅与配置", rules: "分流规则", dns: "DNS", groups: "策略组", inbounds: "TUN / 入站", panel: "面板与 API", mitm: "MITM 与重写", settings: "项目设置" })[section] || "当前部分";
}
function renderInspector() {
  const el = $("#inspector");
  if (!el) return;
  const c = cfg(),
    rules = c.rules.filter((r) => r.enabled);
  el.innerHTML =
    '<div class="inspector-head">' +
    icon("file") +
    '配置概览</div><div class="inspector-body"><div><div class="meta-row"><span>当前模板</span><span>' +
    esc(c.templateName) +
    '</span></div><div class="meta-row"><span>分流规则</span><span>' +
    rules.length +
    ' 条</span></div><div class="meta-row"><span>策略组 / 节点</span><span>' +
    c.groups.length +
    " / " +
    c.nodes.length +
    '</span></div><div class="meta-row"><span>MITM</span><span>' +
    (CLIENTS[project.client].mitm
      ? c.mitm.enabled
        ? "已启用"
        : "未启用"
      : "无此原生模块") +
    '</span></div></div><pre class="mini-code">' +
    esc(
      project.client === "singbox"
        ? '{\n  "dns": {\n    "servers": [' +
            c.dns.servers.length +
            ' 个服务器],\n    "rules": [' +
            c.dns.rules.length +
            ' 条规则]\n  },\n  "route": { "final": "' +
            c.final +
            '" }\n}'
        : "模板：" +
            c.templateName +
            "\n\n规则按从上到下匹配。\n同一行中的多个值：任一命中。\n兜底策略：" +
            c.final,
    ) +
    '</pre><div class="inspector-actions"><label class="client-picker overview-client-picker"><span>目标客户端</span><select id="client-select">' +
    options(
      Object.entries(CLIENTS).map(([id, client]) => [id, client.name]),
      project.client,
    ) +
    '</select></label>' +
    button(page === "preview" && previewKind === "section" ? "返回本部分" : page === "preview" ? "重新生成完整配置" : "查看配置", page === "preview" && previewKind === "section" ? "back-section" : page === "preview" ? "preview-page" : "preview-section", "full") +
    button(icon("download") + "导出配置", "export-open", "primary") +
    '<p class="sensitive">Token、证书和节点凭据仅保留在当前页面内存中。含凭据的高级配置也不自动保存。</p></div></div>';
}
function pageContent() {
  if (
    !cfg().templateId &&
    !["templates", "settings", "subscriptions"].includes(page)
  )
    return (
      heading("先选一个起点", "使用现成模板，然后按需要调整。") +
      templatesView()
    );
  switch (page) {
    case "templates":
      return (
        heading(
          "订阅与配置",
          "先添加订阅，再选择或自定义当前客户端的配置。",
          button("导入项目", "import-project"),
        ) + withInspector('<div class="setup-layout"><div class="setup-subscriptions">' + subscriptionsView(true) +
          '</div><div class="setup-configuration"><section id="configuration"><div class="section-heading"><h2>配置模板</h2><p class="section-note">选择起点后，可继续编辑各项配置。</p></div>' +
          templatesView(true) + '</section></div></div>')
      );
    case "rules":
      return rulesView();
    case "dns":
      return dnsView();
    case "inbounds":
      return inboundView();
    case "panel":
      return panelView();
    case "mitm":
      return mitmView();
    case "groups":
      return groupsView();
    case "subscriptions":
      return subscriptionsView();
    case "preview":
      return previewView();
    case "settings":
      return withInspector(settingsView());
  }
}
function templatesView(embedded = false) {
  const c = cfg(),
    list =
      templateTab === "builtin"
        ? templatesFor(project.client)
        : project.customTemplates.filter((t) => t.client === project.client);
  return (embedded ? (content) => content : withInspector)(
    '<div class="tabs">' +
      button(
        "现成模板",
        "template-tab",
        "tab " + (templateTab === "builtin" ? "active" : ""),
        'data-tab="builtin"',
      ) +
      button(
        "我的模板",
        "template-tab",
        "tab " + (templateTab === "custom" ? "active" : ""),
        'data-tab="custom"',
      ) +
      '</div><div class="client-note">' +
      CLIENTS[project.client].name +
      (project.client === "singbox" ? " 1.15 · 不生成 TUN stack" : "") +
      ' 专用模板 · 切换客户端不会覆盖其他客户端的编辑内容</div><div class="template-grid">' +
      list
        .map(
          (t) =>
            '<article class="template-card ' +
            (c.templateId === t.id ? "selected" : "") +
            '"><div class="template-top"><span class="template-icon">' +
            icon(t.icon || "file") +
            "</span>" +
            (c.templateId === t.id
              ? '<span class="badge green">正在使用</span>'
              : '<span class="badge">' +
                (templateTab === "builtin" ? "内置" : "个人模板") +
                "</span>") +
            "</div><h2>" +
            esc(t.name) +
            "</h2><p>" +
            esc(t.description || "由当前客户端配置保存的个人模板。") +
            '</p><div class="template-tags">' +
            (t.tags || ["可编辑", "不含节点凭据"])
              .map((s) => "<span>" + esc(s) + "</span>")
              .join("") +
            "</div>" +
            button(
              c.templateId === t.id ? "继续编辑" : "使用此模板",
              c.templateId === t.id ? "rules-page" : "use-template",
              c.templateId === t.id ? "primary" : "",
              'data-id="' + t.id + '"',
            ) +
            "</article>",
        )
        .join("") +
      "</div>" +
      (list.length
        ? ""
        : '<div class="empty">还没有个人模板。先选择现成模板，编辑后即可保存。</div>') +
      (templateTab === "builtin"
        ? panel(
            "从空白配置开始",
            '<p class="section-note">分别编辑当前客户端的 DNS、分流、策略组、入站与原生扩展。</p>' +
              button("自定义配置", "use-custom-template", "secondary"),
          )
        : "") +
      panel(
        "把这份配置变成自己的模板",
        '<div class="row between"><p class="muted">保留 DNS、规则和策略组，自动排除节点、Token 与证书。</p>' +
          button(
            icon("plus") + "保存为自定义模板",
            "save-template",
            "",
            c.templateId ? "" : "disabled",
          ) +
          "</div>",
      ) +
      '<p class="footer-note">FakeIP 与 RealIP 模板分别采用当前客户端支持的 DNS 行为。</p>',
  );
}
function rulesView() {
  const c = cfg(),
    types = ruleTypesFor(project.client);
  const tabs =
    '<div class="tabs">' +
    button("规则编排", "rules-tab", "tab " + (rulesTab === "rules" ? "active" : ""), 'data-tab="rules"') +
    button("在线仓库", "rules-tab", "tab " + (rulesTab === "repository" ? "active" : ""), 'data-tab="repository"') +
    "</div>";
  if (rulesTab === "repository")
    return heading("分流规则", "按客户端筛选规则集，并添加至指定分流规则。") + withInspector(tabs + repoView());
  const slot = (index) =>
    '<div class="insert-slot" data-rule-add-slot="' +
    index +
    '"><button type="button" class="entry-add-row" data-insert-rule-button aria-label="' + (index === cfg().rules.length ? "在末尾" : "在第 " + (index + 1) + " 条前") + '添加规则">' +
    icon("plus") +
    "<span>在此添加</span></button></div>";
  const cards = c.rules
    .map(
      (r, i) =>
        r.type === "custom" ? configFragmentCard(r, {
          cardClass: "rule-card",
          attrs: 'data-rule-id="' + r.id + '"',
          stateKey: entryKey("rules", r.id),
          nameAttrs: 'data-bind="rules.' + i + '.name"',
          editorAttrs: 'data-rule-index="' + i + '"',
          scope: "rule",
          summaryName: ruleDisplayName(r),
          barControl: ruleSwitchControl("rules." + i + ".enabled", r.enabled),
          actionsWidth: 168,
          controls: button("↑", "rule-up", "order-btn", 'data-id="' + r.id + '" aria-label="上移规则" ' + (i === 0 ? "disabled" : "")) +
            button("↓", "rule-down", "order-btn", 'data-id="' + r.id + '" aria-label="下移规则" ' + (i === c.rules.length - 1 ? "disabled" : "")) +
            button("删除", "delete-rule", "small ghost danger", 'data-id="' + r.id + '" aria-label="删除规则"'),
        }) : '<article class="rule-card" data-rule-id="' +
        r.id +
        '"><div class="rule-top"><span class="rule-index">' +
        String(i + 1).padStart(2, "0") +
        '</span><h3 class="rule-title">' + esc(ruleDisplayName(r)) +
        '</h3><input type="checkbox" data-bind="rules.' +
        i +
        '.enabled" aria-label="启用规则" ' +
        (r.enabled ? "checked" : "") +
        ">" +
        button(
          "×",
          "delete-rule",
          "ghost small danger",
          'data-id="' + r.id + '" aria-label="删除规则"',
        ) +
        '</div><div class="rule-body"><div class="fields' + (r.type === "ruleset" ? " ruleset-fields" : "") + '">' +
        field("匹配类型", "rules." + i + ".type", r.type, {
              options: types.some(([type]) => type === r.type) ? types : [[r.type, ruleTypeLabel(r.type, project.client)], ...types],
              rerender: true,
            }) +
        field("目标策略", "rules." + i + ".policy", r.policy, {
          options: policies(),
        }) +
        (r.type === "ruleset"
          ? button("选择规则集", "pick-rules", "rule-source-picker", 'data-id="' + r.id + '"')
          : "") +
        "</div>" +
        (r.type === "ruleset"
          ? (CLIENTS[project.client].ruleSetNames
              ? '<div class="fields ruleset-names">' + r.sources.map((file, j) =>
                  field(r.sources.length > 1 ? "规则集名称 " + (j + 1) : "规则集名称", "rules." + i + ".sources." + j + ".tag", file.tag || file.name || fileTag(file)),
                ).join("") + '</div>'
              : "") + '<div class="chips">' +
            r.sources
              .map(
                (f, j) =>
                  '<span class="chip">' +
                  esc(f.name || f.path) +
                  button(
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
            "</div>"
          : '<div class="rule-values">' + field("匹配值", "rules." + i + ".values", r.values, { area: true, rows: 2 }) +
            "</div>") +
        "</div></article>",
    );
  const insertAt = addPosition("rules", cards.length, 0);
  const cardsWithInsert = cards.slice(0, insertAt).join("") + slot(insertAt) + cards.slice(insertAt).join("");
  const ruleOptions =
    '<div class="rule-settings-row">' +
    field("未命中以上规则", "final", c.final, { options: policies() }) +
    (project.client === "singbox"
      ? field("规则集下载", "ruleDownload", c.ruleDownload || "PROXY", {
          options: policies().filter((x) => x !== "REJECT"),
        })
      : "") +
    "</div>";
  return (
    heading(
      "挑选规则，安排去向。",
      "从上到下匹配规则；每条规则可包含多个匹配值或规则集。",
    ) +
    withInspector(
      tabs +
        ruleOptions +
        '<div id="rules-list">' +
        cardsWithInsert +
        nativeExtensionPanel("rules", "分流规则") +
        "</div>" +
        (c.rules.length
          ? ""
          : '<div class="empty">没有分流规则。可通过“在此添加”创建规则，或从仓库选择规则集。</div>')
    )
  );
}
function repositoryLink() {
  const repo = REPOS.find(r => r.id === repoId), folder = repoFolder === "__root__" ? "" :
    repoFolder || (["meta", "sing"].includes(repoId) ? "geo/geosite" : repo.prefix.replace(/\/$/, ""));
  return '<a class="repo-original" href="https://github.com/' + repo.owner + '/' + repo.repo + '/tree/' +
    encodeURIComponent(repo.branch) + (folder ? '/' + folder.split('/').map(encodeURIComponent).join('/') : '') +
    '" target="_blank" rel="noopener noreferrer">在 GitHub 打开原目录 ↗</a>';
}
function repoView(picking = false) {
  return (
    configuredSourcesView() +
    '<section class="panel" id="repository"><div class="panel-head"><h2>在线规则仓库</h2><span class="badge">真实仓库文件</span></div><div class="panel-body"><div class="toolbar"><select id="repo-select" aria-label="选择规则仓库">' +
    options(
      REPOS.map((r) => [r.id, r.label]),
      repoId,
    ) +
    "</select>" +
    button(
      repoBusy ? "读取中…" : "读取仓库",
      "load-repo",
      "",
      repoBusy ? "disabled" : "",
    ) +
    repositoryLink() +
    '</div><div class="toolbar"><input id="repo-search" placeholder="搜索文件名或目录…" value="' +
    esc(repoSearch) +
    '" aria-label="搜索规则集"><select id="repo-ext" aria-label="文件类型">' +
    options(
      [
        ["compatible", "当前客户端兼容"],
        ["all", "全部格式"],
        ["mrs", ".mrs"],
        ["srs", ".srs"],
        ["list", ".list"],
        ["json", ".json"],
        ["yaml", ".yaml"],
      ],
      repoExt,
    ) +
    '</select></div><div class="hint">' +
    (activeRuleId
      ? "将选中的文件追加到「" +
        esc(
          ruleDisplayName(cfg().rules.find((r) => r.id === activeRuleId) || {}),
        ) +
        "」。"
      : "选择多个文件后，创建一条包含多个规则集的规则。") +
    '</div></div><div id="repo-results">' +
    repoResults() +
    '</div>' + (picking ? "" : '<div class="rule-summary"><span id="selected-count">已选 ' +
    selectedFiles.size + " 个文件</span>" + button("添加选中规则集", "add-files", "primary") + "</div>") + '</section>'
  );
}
const rulePickerIsOpen = () => $("#modal").open && $("#modal").dataset.kind === "rule-picker";
function renderRulePicker() {
  modal("选择规则集", repoView(true), '<span id="selected-count">已选 ' + selectedFiles.size + ' 个文件</span>' +
    button("取消", "close-modal") + button("确认选择", "confirm-rule-sources", "primary"), "rule-picker");
}
function openRulePicker(id) {
  const rule = cfg().rules.find(rule => rule.id === id);
  if (!rule) return;
  activeRuleId = id;
  selectedFiles = new Set(rule.sources.map(file => file.url));
  selectionFiles = new Map([...configuredRuleSources(cfg()), ...repoFiles, ...rule.sources].map(file => [file.url, file]));
  renderRulePicker();
}
function refreshRepositoryView() {
  if (rulePickerIsOpen()) renderRulePicker();
  else render();
}
function clearRulePicker() {
  if ($("#modal").dataset.kind !== "rule-picker") return;
  activeRuleId = null;
  selectedFiles.clear();
  selectionFiles.clear();
}
function configuredSourcesView() {
  const files = configuredRuleSources(cfg());
  return '<section class="panel configured-sources"><div class="panel-head"><h2>已添加的规则集</h2><span class="badge">' +
    files.length + ' 个</span></div><div class="file-list">' +
    files.map((file) => '<label class="file-row"><input type="checkbox" data-file="' + esc(file.url) + '" ' +
      (selectedFiles.has(file.url) ? "checked" : "") + '><span>' + esc(file.name) + '<small>' + esc(file.path) +
      '</small></span><a class="repo-original" href="' + esc(file.url) +
      '" target="_blank" rel="noopener noreferrer">原文件 ↗</a><span class="badge">已添加</span></label>').join("") +
    (files.length ? "" : '<div class="empty">尚未添加规则集。</div>') + '</div></section>';
}
function filteredFiles() {
  return repoFiles.filter(
    (f) =>
      (repoExt === "all" || repoExt === "compatible"
        ? repoExt === "all" || compatible(f, project.client)
        : f.ext === repoExt) &&
      f.path.toLowerCase().includes(repoSearch.toLowerCase()),
  );
}
function repoResults() {
  if (repoBusy) return '<div class="empty">正在读取 GitHub 仓库文件树…</div>';
  if (repoError)
    return (
      '<div class="panel-body"><div class="hint error">' +
      esc(repoError) +
      "<br>" + repositoryLink() + "，也可在浏览器中查看和下载文件。</div></div>"
    );
  if (!repoLoaded)
    return '<div class="empty">点击“读取仓库”获取文件列表。不会自动下载全部规则文件。</div>';
  const all = filteredFiles();
  return (
    '<div class="repo-description">' +
    esc(REPOS.find((r) => r.id === repoLoaded)?.label) +
    " / " +
    esc(repoFolder) +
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
        const ok = compatible(f, project.client);
        return (
          '<label class="file-row"><input type="checkbox" data-file="' +
          esc(f.url) +
          '" ' +
          (selectedFiles.has(f.url) ? "checked" : "") +
          " " +
          (!ok ? "disabled" : "") +
          "><span>" +
          esc(f.name) +
          "<small>" +
          esc(f.path) +
          '</small></span><a class="repo-original" href="' + esc(f.url) +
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
function dnsView() {
  const c = cfg(),
    d = c.dns;
  let content;
  if (project.client === "singbox") {
    content =
      '<div class="tabs">' +
      button(
        "DNS 服务器",
        "dns-tab",
        "tab " + (c.dnsTab === "servers" ? "active" : ""),
        'data-tab="servers"',
      ) +
      button(
        "DNS 规则",
        "dns-tab",
        "tab " + (c.dnsTab === "rules" ? "active" : ""),
        'data-tab="rules"',
      ) +
      "</div>" +
      (c.dnsTab === "servers" ? singServers() : singDNSRules());
  } else if (project.client === "mihomo") {
    content =
      panel(
        "Mihomo DNS",
        toggle("启用 DNS", "dns.enabled", d.enabled) +
          '<div class="fields">' +
          field("监听地址", "dns.listen", d.listen, { default: true }) +
          field("解析模式", "dns.mode", d.mode, {
            options: [
              ["redir-host", "真实 IP · redir-host"],
              ["fake-ip", "FakeIP"],
            ],
            rerender: true,
          }) +
          dnsTextServerList("dns.nameservers", "上游解析器 · nameserver") +
          dnsTextServerList(
            "dns.defaultNameservers",
            "引导解析器 · default-nameserver",
          ) +
          dnsTextServerList(
            "dns.proxyNameservers",
            "代理节点域名解析",
          ) +
          dnsTextServerList(
            "dns.fallback",
            "Fallback",
          ) +
          "</div>" +
          toggle("DNS 遵循路由规则", "dns.respectRules", d.respectRules),
      ) +
      (d.mode === "fake-ip"
        ? panel(
            "FakeIP 地址与过滤",
            '<div class="fields">' +
              field("IPv4 地址段", "dns.fakeip", d.fakeip, { default: true }) +
              field("IPv6 地址段（可选）", "dns.fakeip6", d.fakeip6) +
              field("FakeIP 过滤列表", "dns.fakeFilter", d.fakeFilter, {
                area: true,
                wide: true,
              }) +
              "</div>",
          )
        : "") +
      panel(
        "按域名指定解析器",
        rowsWithAddEntry("add-dns-policy", "", "dns.policies", d.policies.map((r, i) =>
          '<div class="server-card" data-sort-zone="dns.policies" data-sort-index="' + i +
          '"><div class="row between server-title"><h3>' +
          esc(ruleDisplayName(r, "dns.policies")) +
          '</h3><div class="row">' +
          button("↑", "dns-row-up", "order-btn", 'data-kind="dns.policies" data-index="' + i + '" aria-label="上移 DNS 策略"') +
          button("↓", "dns-row-down", "order-btn", 'data-kind="dns.policies" data-index="' + i + '" aria-label="下移 DNS 策略"') +
          '</div></div><div class="fields">' +
          field("域名匹配 · 每行一个", "dns.policies." + i + ".domains", r.domains, { area: true }) +
          field("DNS 服务器 · 每行一个", "dns.policies." + i + ".servers", r.servers, { area: true }) +
          "</div>" +
          button("删除", "delete-dns-policy", "small ghost danger", 'data-index="' + i + '"') +
          "</div>"
        ), 0),
      );
  } else if (project.client === "loon") {
    content = panel(
      "Loon DNS",
      '<div class="fields">' +
        field("IP 模式 · ip-mode", "dns.ipMode", d.ipMode || "v4-only", {
          options: ["v4-only", "dual", "prefer-v4", "prefer-v6", "v6-only"],
          wide: true,
        }) +
        dnsTextServerList("dns.servers", "dns-server") +
        field("doh-server", "dns.doh", d.doh, { wide: true }) +
        field("doq-server", "dns.doq", d.doq, { wide: true }) +
        field("[Host] 域名映射", "dns.hosts", d.hosts, {
          area: true,
          wide: true,
        }) +
        "</div>",
    );
  } else if (project.client === "quantumultx") {
    content = panel(
      "Quantumult X · [dns]",
      '<div class="fields">' +
        dnsTextServerList("dns.servers", "server · 每行一个") +
        field("doh-server", "dns.doh", d.doh, { wide: true }) +
        field("原生 DNS 规则", "dns.policies", d.policies, {
          area: true,
          wide: true,
          help: "例如 server = 223.5.5.5/*.example.cn",
        }) +
        "</div>" +
        toggle("忽略系统 DNS", "dns.noSystem", d.noSystem) +
        toggle("不解析 IPv6", "dns.noIpv6", d.noIpv6),
    );
  } else {
    content = panel(
      "Shadowrocket DNS",
      '<div class="fields">' +
        dnsTextServerList("dns.servers", "dns-server") +
        field("fallback-dns-server", "dns.fallback", d.fallback, {
          wide: true,
        }) +
        field("[Host] 域名映射", "dns.hosts", d.hosts, {
          area: true,
          wide: true,
        }) +
        "</div>",
    );
  }
  return (
    heading(
      "DNS，各用各的语法。",
      CLIENTS[project.client].name +
        " 的设置独立保存，不会套用其他客户端字段。",
    ) + withInspector(content + nativeExtensionPanel("dns", "DNS"))
  );
}
function singServers() {
  const d = cfg().dns;
  return (
    panel(
      "DNS 服务器",
      rowsWithAddEntry("add-dns-server", "", "dns.servers", d.servers
        .map((s, i) => {
          const p = "dns.servers." + i + ".";
          return (
            '<div class="server-card" data-sort-zone="dns.servers" data-sort-index="' +
            i +
            '"><div class="row between server-title"><h3>' +
            esc(String(s.tag || "").trim() || s.type || s.server) +
            '</h3><div class="row">' +
            button("↑", "dns-row-up", "order-btn", 'data-kind="dns.servers" data-index="' + i + '" aria-label="上移 DNS 服务器"') +
            button("↓", "dns-row-down", "order-btn", 'data-kind="dns.servers" data-index="' + i + '" aria-label="下移 DNS 服务器"') +
            button(
              "删除",
              "delete-dns-server",
              "small ghost danger",
              'data-index="' + i + '"',
            ) +
            '</div></div><div class="fields">' +
            field("标签 · tag", p + "tag", s.tag) +
            field("服务器类型", p + "type", s.type, {
              options: [
                ["udp", "UDP"],
                ["tcp", "TCP"],
                ["https", "DoH · HTTPS"],
                ["tls", "DoT · TLS"],
                ["quic", "DoQ · QUIC"],
                ["h3", "DoH3"],
                ["local", "系统解析"],
                ["fakeip", "FakeIP"],
              ],
              rerender: true,
            }) +
            (s.type === "fakeip"
              ? field("IPv4 地址段", p + "inet4", s.inet4, { default: true }) +
                field("IPv6 地址段", p + "inet6", s.inet6, { default: true })
              : s.type === "local"
                ? ""
                : field("服务器地址 · IP 或域名", p + "server", s.server) +
                  field("端口", p + "port", s.port, { type: "number" }) +
                  (["https", "h3"].includes(s.type)
                    ? field("请求路径", p + "path", s.path, { default: true })
                    : "") +
                  field("出站 · detour", p + "detour", s.detour, {
                    options: [
                      ["", "默认"],
                      ...policies().filter((x) => x !== "REJECT"),
                    ],
                  }) +
                  field("域名解析器", p + "resolver", s.resolver, {
                    options: [
                      ["", "使用路由默认值"],
                      ...d.servers
                        .filter((x) => x.id !== s.id && x.type !== "fakeip")
                        .map((x) => x.tag),
                    ],
                  })) +
            "</div></div>"
          );
        })
        , 0),
    ) +
    panel(
      "默认解析设置",
      '<div class="fields">' +
        field("默认服务器 · final", "dns.final", d.final, {
          options: d.servers.map((s) => s.tag),
        }) +
        field("解析策略 · strategy", "dns.strategy", d.strategy, {
          options: ["prefer_ipv4", "prefer_ipv6", "ipv4_only", "ipv6_only"],
        }) +
        "</div>" +
        toggle("DNS 缓存", "dns.cache", d.cache) +
        toggle("反向映射", "dns.reverse", d.reverse),
    )
  );
}
function singDNSRules() {
  const d = cfg().dns;
  return (
    '<div class="dns-rule-list">' +
      rowsWithAddEntry("add-dns-rule", "", "dns.rules", d.rules
        .map(
          (r, i) =>
            r.type === "custom" ? configFragmentCard(r, {
              attrs: 'data-dns-rule-id="' + r.id + '" data-sort-zone="dns.rules" data-sort-index="' + i + '"',
              stateKey: entryKey("dns.rules", r.id),
              nameAttrs: 'data-bind="dns.rules.' + i + '.name"',
              editorAttrs: 'data-bind="dns.rules.' + i + '.values"',
              scope: "dns-rule",
              summaryName: ruleDisplayName(r, "dns.rules"),
              actionsWidth: 136,
              controls: button("↑", "dns-up", "order-btn", 'data-index="' + i + '" aria-label="上移 DNS 规则" ' + (i === 0 ? "disabled" : "")) +
                button("↓", "dns-down", "order-btn", 'data-index="' + i + '" aria-label="下移 DNS 规则" ' + (i === d.rules.length - 1 ? "disabled" : "")) +
                button("删除", "delete-dns-rule", "small ghost danger", 'data-index="' + i + '"'),
            }) : '<div class="server-card" data-dns-rule-id="' +
            r.id +
            '" data-sort-zone="dns.rules" data-sort-index="' +
            i +
            '"><div class="row between server-title"><h3>' +
            esc(ruleDisplayName(r, "dns.rules")) +
            '</h3><div class="row">' +
            button(
              "↑",
              "dns-up",
              "small",
              'data-index="' + i + '" aria-label="上移 DNS 规则"',
            ) +
            button(
              "↓",
              "dns-down",
              "small",
              'data-index="' + i + '" aria-label="下移 DNS 规则"',
            ) +
            button(
              "删除",
              "delete-dns-rule",
              "small ghost danger",
              'data-index="' + i + '"',
            ) +
            '</div></div><div class="fields">' +
            field("匹配字段", "dns.rules." + i + ".type", r.type, {
              rerender: true,
              options: [
                ["domain_suffix", "domain_suffix（域名后缀）"],
                ["domain", "domain（完整域名）"],
                ["domain_keyword", "domain_keyword（域名关键词）"],
                ["query_type", "query_type（查询类型 A / AAAA）"],
                ["rule_set", "rule_set（规则集标签）"],
                ["clash_mode", "clash_mode（客户端模式）"],
                ["network", "network（网络类型）"],
                ["protocol", "protocol（协议）"],
                ...(r.type === "native" ? [["native", "native（客户端原生规则）"]] : []),
              ],
            }) +
            field("动作", "dns.rules." + i + ".action", r.action, {
              options: [
                ["route", "指定 DNS 服务器"],
                ["reject", "拒绝"],
              ],
              rerender: true,
            }) +
            field("匹配内容 · 每行一个", "dns.rules." + i + ".values", r.values, { area: true }) +
            (r.action === "route"
              ? field(
                  "目标 DNS 服务器",
                  "dns.rules." + i + ".server",
                  r.server,
                  { options: d.servers.map((s) => s.tag) },
                )
              : "") +
            "</div></div>",
        )
        , 0) +
    "</div>" +
    '<div class="hint">DNS 规则与流量分流分别管理。规则集 tag 可以在生成配置的 rule_set 中查看。</div>'
  );
}
function inboundView() {
  const c = cfg(),
    i = c.inbound,
    sg = project.client === "singbox";
  let content;
  if (["mihomo", "singbox"].includes(project.client)) {
    const inboundPanel = (entry, index) => entry === "mixed"
      ? panel(
        "Mixed 入站",
        toggle(
          "启用 Mixed",
          "inbound.mixed",
          i.mixed,
          "HTTP 与 SOCKS 共用一个监听端口。",
        ) +
          (i.mixed
            ? '<div class="fields">' +
              field("监听地址", "inbound.listen", i.listen, { default: true }) +
              field("端口", "inbound.port", i.port, {
                type: "number",
                default: true,
              }) +
              field("认证用户名（可选）", "inbound.username", i.username, {
                sensitive: true,
              }) +
              field("认证密码", "inbound.password", i.password, {
                type: "password",
                sensitive: true,
              }) +
              "</div>"
            : "") +
          (!sg ? toggle("允许局域网连接", "inbound.allowLan", i.allowLan) : ""),
        sortHandle("inbound.entries", index, " Mixed 入站"),
      )
      : panel(
        "TUN 虚拟网卡",
        toggle(
          "启用 TUN",
          "inbound.tun",
          i.tun,
          "运行客户端时需要相应的系统网络权限。",
        ) +
          (i.tun
            ? '<div class="fields">' +
              field("设备名称（留空自动选择）", "inbound.device", i.device) +
              field("MTU", "inbound.mtu", i.mtu, {
                type: "number",
                default: true,
              }) +
              (sg
                ? field("网卡地址 · 每行一个", "inbound.address", i.address, {
                    area: true,
                    default: true,
                  }) +
                  field("DNS 模式", "inbound.dnsMode", i.dnsMode, {
                    options: ["hijack", "native", "disabled"],
                  })
                : field("协议栈 · stack", "inbound.stack", i.stack, {
                    options: ["mixed", "system", "gvisor"],
                  })) +
              "</div>" +
              toggle("自动路由", "inbound.autoRoute", i.autoRoute) +
              toggle("严格路由", "inbound.strictRoute", i.strictRoute)
            : "") +
          (sg
            ? '<div class="hint">sing-box 1.15 不使用 TUN stack 字段；网卡地址通过 address 配置。</div>'
            : ""),
        sortHandle("inbound.entries", index, " TUN"),
      );
    const inboundEntries = uiEntryOrder("inboundEntries");
    content = '<div id="inbound-list">' +
      rowsWithAddEntry("add-tun", "", "inbound.entries", inboundEntries.map((entry, index) =>
        '<div class="sortable-card" data-sort-zone="inbound.entries" data-sort-index="' + index + '">' +
        inboundPanel(entry, index) +
        "</div>",
      ), inboundEntries.length) + nativeExtensionPanel("inbounds", "入站") + "</div>";
  } else
    content = panel(
      CLIENTS[project.client].name + " 网络接管",
      '<div class="hint">此客户端由应用管理系统 VPN 与本地代理监听。本编辑器不会向它写入 tun 或 mixed-in 对象。</div>',
    );
  return (
    heading(
      "入站与网络接管。",
      CLIENTS[project.client].name + " 独立配置；预填值均可修改。",
    ) + withInspector(content)
  );
}
function panelView() {
  const c = cfg(),
    p = c.panel,
    sg = project.client === "singbox";
  let content;
  if (["mihomo", "singbox"].includes(project.client)) {
    content = panel(
      sg ? "Clash API 兼容面板" : "外部控制器与面板",
      toggle("启用面板 API", "panel.enabled", p.enabled) +
        (p.enabled
          ? '<div class="fields">' +
            field("监听地址", "panel.listen", p.listen, { default: true }) +
            '<div class="field"><span>访问 Token / secret</span><div class="inline-input"><input type="password" data-bind="panel.secret" value="' +
            esc(p.secret) +
            '" autocomplete="off" aria-label="面板 Token">' +
            button("生成", "generate-token") +
            "</div><small>不会写入浏览器持久存储；完整配置会包含。</small></div>" +
            field("面板目录 · external-ui", "panel.ui", p.ui, {
              default: true,
            }) +
            field("面板下载地址（可选）", "panel.url", p.url, {
              help: "填写你信任的面板压缩包地址。",
            }) +
            "</div>"
          : ""),
    );
  } else
    content = panel(
      "客户端内置面板",
      '<div class="hint">' +
        CLIENTS[project.client].name +
        " 不使用 Clash external-controller / secret。本版本不为它生成面板 API 字段。</div>",
    );
  return (
    heading(
      "面板与访问控制。",
      "面板地址、Token 和客户端对应的 API 字段分别管理。",
    ) + withInspector(content + nativeExtensionPanel("panel", "面板"))
  );
}
function mitmHostValues() {
  return String(cfg().mitm.hostname || "")
    .split(/[\r\n,]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}
function mitmView() {
  const c = prepareMitmEntries(cfg(), project.client),
    m = c.mitm;
  let content;
  if (!CLIENTS[project.client].mitm)
    content = panel(
      "当前客户端没有原生 MITM 模块",
      '<p class="muted">MITM 与 HTTPS 解密只会输出到支持该配置语法的客户端。</p>',
    );
  else {
    const currentTab = ["rewrite", "hostnames", "certificate"].includes(c.mitmTab) ? c.mitmTab : "rewrite";
    const tabs = '<div class="tabs mitm-tabs">' + [["rewrite", "重写与本地配置"], ["hostnames", "Hostnames"], ["certificate", "CA 配置"]].map(([id, label]) => '<button type="button" class="tab ' + (currentTab === id ? "active" : "") + '" data-action="mitm-tab" data-tab="' + id + '">' + label + '</button>').join("") + '</div>';
    const hosts = mitmHostValues();
    if (pendingMitmHost) hosts.splice(Math.max(0, Math.min(hosts.length, pendingMitmHostIndex ?? hosts.length)), 0, "");
    const hostRows = hosts.map((hostname, index) =>
      '<div class="server-card mitm-host-card" data-sort-zone="mitm.hostnames" data-sort-index="' + index +
      '"><div class="row between server-title">' + sortHandle("mitm.hostnames", index, " MITM 主机名") +
      '<h3>' + esc(hostname || "新主机名") + '</h3><div class="row">' +
      button("↑", "mitm-host-up", "order-btn", 'data-index="' + index + '" aria-label="上移主机名" ' + (index === 0 || !hostname ? "disabled" : "")) +
      button("↓", "mitm-host-down", "order-btn", 'data-index="' + index + '" aria-label="下移主机名" ' + (index === hosts.length - 1 || !hostname ? "disabled" : "")) +
      button("删除", "delete-mitm-host", "small ghost danger", 'data-index="' + index + '"') +
      '</div></div><label class="field"><span>主机名</span><input data-mitm-host-index="' + index +
      '" value="' + esc(hostname) + '" placeholder="例如 *.example.com"></label></div>',
    );
    const certificatePanel = () => panel(
          "HTTPS 解密",
          toggle("启用 MITM", "mitm.enabled", m.enabled, "只匹配上方主机名单。") +
            field("PKCS#12 / p12 · Base64（可选）", "mitm.p12", m.p12, { area: true, sensitive: true }) +
            field("证书密码", "mitm.passphrase", m.passphrase, { type: "password", sensitive: true }) +
            '<p class="sensitive">证书私钥不会写入本地自动保存。发布完整配置时会包含当前填入的证书。</p>',
        );
    content = tabs + '<div id="mitm-list">' + (currentTab === "hostnames" ? '<div id="mitm-hosts">' + rowsWithAddEntry("add-mitm-host", "", "mitm.hostnames", hostRows, 0) + '</div>' : "") +
      (currentTab === "rewrite" ? nativeExtensionPanel("mitm", "重写源与本地配置") : "") +
      (currentTab === "certificate" ? '<div id="mitm-panels">' + certificatePanel() + '</div>' : "") + '</div>';
  }
  return (
    heading(
      "MITM 与重写。",
      CLIENTS[project.client].name + " 的专用配置，不跨客户端复用语法。",
    ) + withInspector(content)
  );
}
function groupsView() {
  const c = cfg(),
    cards = c.groups.map(
      (g, i) =>
        '<div class="sortable-card" data-sort-zone="groups" data-sort-index="' +
        i +
        '">' +
        panel(
          esc(g.name),
          '<div class="fields">' +
            field("策略组名称", "groups." + i + ".name", g.name) +
            field("组类型", "groups." + i + ".type", g.type, {
              options: [
                ["select", "手动选择"],
                ["url-test", "自动测速"],
                ...(project.client !== "singbox"
                  ? [["fallback", "故障转移"]]
                  : []),
              ],
              rerender: true,
            }) +
            "</div>" +
            toggle(
              "包含当前订阅全部节点",
              "groups." + i + ".includeNodes",
              g.includeNodes,
            ) +
            field(
              "额外成员 · 每行一个",
              "groups." + i + ".members",
              g.members.join("\n"),
              { area: true, help: "填写 DIRECT 或其他策略组名称。" },
            ) +
            (g.type !== "select"
              ? '<div class="fields">' +
                field("测速 URL", "groups." + i + ".url", g.url) +
                field(
                  "测速间隔（秒）",
                  "groups." + i + ".interval",
                  g.interval,
                  { type: "number" },
                ) +
                "</div>"
              : ""),
          '<div class="row">' +
            button(
              "↑",
              "group-up",
              "small ghost",
              'data-index="' + i + '" aria-label="上移策略组"',
            ) +
            button(
              "↓",
              "group-down",
              "small ghost",
              'data-index="' + i + '" aria-label="下移策略组"',
            ) +
            button(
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
    heading(
      "让节点有条理。",
      "策略组顺序会传入输出配置，拖动或用上下按钮调整。",
    ) + withInspector(
      '<div id="groups-list">' + rowsWithAddEntry("add-group", "", "groups", cards, 0) + nativeExtensionPanel("groups", "策略组与出站") + "</div>",
    )
  );
}
function subscriptionsView(embedded = false) {
  const c = cfg();
  return (
    (embedded ? '<div class="section-heading"><h2>订阅与节点</h2>' + button("粘贴 / 导入节点", "import-nodes", "small") + '</div>' : heading(
      "接上你的订阅。",
      "后端解析节点，工作台负责配置编排。",
      button("粘贴 / 导入节点", "import-nodes"),
    )) +
    (embedded ? (content) => content : withInspector)(
      panel(
        "SubConverter 后端",
        '<div class="field"><span>服务地址</span><input id="backend-url" data-project-bind="backend" value="' +
          esc(project.backend) +
          '"><small>默认连接本机 25500 端口，可填写自己的后端。</small></div><div class="row">' +
          button("检测连接", "check-backend") +
          '<span class="muted" id="backend-status"></span></div>',
      ) +
        panel(
          "订阅源",
          project.subscriptions
            .map(
              (s, i) =>
                '<div class="subscription-row"><span class="subscription-index">订阅 ' +
                (i + 1) +
                '</span>' +
                field("名称", "@subscriptions." + i + ".name", s.name) +
                field("订阅 URL", "@subscriptions." + i + ".url", s.url, {
                  type: "password",
                  sensitive: true,
                }) +
                button(
                  "删除",
                  "delete-subscription",
                  "small ghost danger",
                  'data-index="' + i + '"',
                ) + "</div>",
            )
            .join("") +
            button("+ 添加订阅源", "add-subscription", "add-dashed") +
            '<p class="sensitive">订阅链接仅在当前页面会话中保存。</p>',
          button(
            "获取 " + CLIENTS[project.client].name + " 节点",
            "fetch-nodes",
            "primary",
          ),
        ) +
        panel(
          "当前客户端节点 · " + c.nodes.length,
          c.nodes.length
            ? '<div class="file-list">' +
                c.nodes
                  .map(
                    (n) =>
                      '<div class="file-row">' +
                      icon("network") +
                      "<span>" +
                      esc(n.name || n.tag) +
                      "<small>" +
                      esc(n.type || "原生节点") +
                      "</small></span></div>",
                  )
                  .join("") +
                "</div>"
            : '<div class="empty">还没有节点。可以获取订阅，或粘贴客户端原生节点配置。</div>',
        ) +
        (c.nodeWarnings.length
          ? '<div class="hint warn">' +
            c.nodeWarnings.map(esc).join("<br>") +
            "</div>"
          : ""),
    )
  );
}
function previewView() {
  if (previewKind === "section") return sectionPreviewView();
  const c = cfg(),
    pull = currentPullUrl(),
    base = project.publicBaseUrl || location.origin,
    editingActions = previewEditMode
      ? button("取消", "cancel-preview-edit", "small") + button("保存", "save-preview-edit", "small primary")
      : button("编辑", "begin-preview-edit", "small", compileResult?.text && !compileResult.errors.length ? "" : "disabled");
  return (
    heading(
      "检查，再导出。",
      "编译后的配置可下载，也可发布为客户端自动拉取的链接。",
      button("生成模板预览", "preview-template", "", previewEditMode ? "disabled" : "") +
        button("生成完整配置", "preview-full", "primary", previewEditMode ? "disabled" : ""),
    ) +
    withInspector(
      '<section class="panel"><div class="panel-head"><h2>' +
        CLIENTS[project.client].name +
        " · " +
        CLIENTS[project.client].ext +
        '</h2><div class="row">' +
        editingActions +
        button("复制", "copy-config", "small", previewEditMode ? "disabled" : "") +
        button(icon("download") + "下载", "download-config", "small", previewEditMode ? "disabled" : "") +
        '</div></div><div id="compile-messages"></div>' +
        codeEditor(previewDraft, "preview", "preview", 'id="config-preview" placeholder="点击“生成模板预览”或“生成完整配置”。"', 24) + "</section>" +
        panel(
          "客户端拉取链接",
          '<label class="field"><span>公开站点根地址</span><input id="public-base-url" data-project-bind="publicBaseUrl" value="' +
            esc(base) +
            '" placeholder="https://config.example.com"><small>部署在本机以外时，填客户端能访问的 HTTPS 地址。</small></label><div class="inline-input"><input id="subscription-url" readonly value="' +
            esc(pull) +
            '" placeholder="发布后生成客户端订阅地址" aria-label="客户端拉取链接">' +
            button(
              "复制链接",
              "copy-subscription-url",
              "small",
              pull ? "" : "disabled",
            ) +
            '</div><div class="row">' +
            button(
              pull ? "更新链接" : "发布拉取链接",
              "publish-config",
              "primary",
            ) +
            (pull ? button("撤销", "revoke-pull-link", "small danger") : "") +
            '</div><p class="sensitive">链接包含访问令牌；配置保存在服务端，可用同一链接更新或撤销。</p>',
        ) +
        panel(
          "高级配置 · 当前客户端专用",
          '<p class="section-note">' +
            (["mihomo", "singbox"].includes(project.client)
              ? "填写 " +
                (project.client === "mihomo" ? "YAML" : "JSON") +
                " 对象，递归合并；数组整体替换。含节点或凭据的高级配置仅在本次会话保留。"
              : "填写原生 INI 配置段，相同键会覆盖，规则行追加。") +
            '</p>' + codeEditor(c.advanced, project.client === "mihomo" ? "yaml" : project.client === "singbox" ? "json" : "conf", "fragment", 'data-bind="advanced"', 10),
        ),
    )
  );
}
function sectionPreviewView() {
  const format = CLIENTS[project.client].ext,
    overridden = cfg().sectionOverrides?.[previewSection] !== undefined,
    editingActions = sectionEditMode
      ? button("取消", "cancel-section-edit", "small") + button("保存", "save-section-edit", "small primary")
      : button("编辑", "begin-section-edit", "small", sectionPreviewResult?.errors?.length || !sectionDraft ? "disabled" : "") +
        button("复制", "copy-section", "small", sectionDraft ? "" : "disabled") +
        button(icon("download") + "下载", "download-section", "small", sectionDraft ? "" : "disabled");
  return heading(
    "本部分生成配置",
    sectionName(previewSection) + " · 已包含当前模板配置",
    (overridden ? button("恢复表单配置", "reset-section", "", sectionEditMode ? "disabled" : "") : "") + button("重新生成", "refresh-section", "", sectionEditMode ? "disabled" : ""),
  ) + withInspector(
    '<section class="panel"><div class="panel-head"><h2>' + CLIENTS[project.client].name + " · " + esc(sectionName(previewSection)) +
    '</h2><div class="row">' + editingActions + '</div></div>' +
    (sectionPreviewResult?.errors?.length ? '<div class="panel-body">' + sectionPreviewResult.errors.map(message => '<div class="hint error">' + esc(message) + '</div>').join("") + '</div>' : "") +
    (sectionPreviewResult?.warnings?.length ? '<div class="panel-body">' + sectionPreviewResult.warnings.map(message => '<div class="hint warn">' + esc(message) + '</div>').join("") + '</div>' : "") +
    '<div class="panel-body section-code-body">' + (sectionDraft ? "" : '<div class="empty">当前客户端没有此部分的原生配置。</div>') +
    codeEditor(sectionDraft, format, "section-preview", 'id="config-section-preview" placeholder="本部分暂无生成配置。"', 20) +
    (sectionEditMode || overridden ? '<p class="section-note">保存后应用到本次会话的生成配置。可用“恢复表单配置”取消本部分的直接编辑。</p>' : "") +
    '</div></section>',
  );
}
function openSectionPreviewModal() {
  const format = CLIENTS[project.client].ext,
    overridden = cfg().sectionOverrides?.[previewSection] !== undefined,
    errors = sectionPreviewResult?.errors || [],
    warnings = sectionPreviewResult?.warnings || [],
    actions = sectionEditMode
      ? button("取消", "cancel-section-edit") + button("保存", "save-section-edit", "primary")
      : button("编辑", "begin-section-edit", "primary", sectionDraft && !errors.length ? "" : "disabled") +
        button("复制", "copy-section", "small", sectionDraft ? "" : "disabled") +
        button(icon("download") + "下载", "download-section", "small", sectionDraft ? "" : "disabled"),
    body = errors.map((message) => '<div class="hint error">' + esc(message) + "</div>").join("") +
      warnings.map((message) => '<div class="hint warn">' + esc(message) + "</div>").join("") +
      (sectionDraft ? "" : '<div class="empty">当前客户端没有此部分的原生配置。</div>') +
      codeEditor(sectionDraft, format, "section-preview", 'id="config-section-preview" placeholder="本部分暂无生成配置。"', 20) +
      (sectionEditMode || overridden ? '<p class="section-note">保存后应用到本次会话的生成配置。可用“恢复表单配置”取消本部分的直接编辑。</p>' : ""),
    footer = sectionEditMode
      ? actions
      : (overridden ? button("恢复表单配置", "reset-section") : "") +
        button("重新生成", "refresh-section") +
        button("关闭", "close-modal") +
        actions;
  modal(CLIENTS[project.client].name + " · " + sectionName(previewSection), body, footer, "section-preview");
}
function settingsView() {
  return (
    heading("项目设置。", "配置项目包含每个客户端的独立设置。") +
    panel(
      "项目名称",
      '<label class="field"><span>名称</span><input data-project-bind="name" value="' +
        esc(project.name) +
        '"></label>',
    ) +
    panel(
      "备份与恢复",
      '<div class="row">' +
        button("普通备份", "export-project", "primary") +
        button("加密备份", "export-encrypted") +
        button("导入备份", "import-project") +
        '</div><p class="section-note">普通备份自动排除订阅 URL、节点、Token 和证书，不需要密码。加密备份保留完整项目，使用 AES-256-GCM 本地加密；密码不会上传。</p>',
    ) +
    panel(
      "编译选项",
      '<div class="fields">' +
        field("日志级别", "logLevel", cfg().logLevel, {
          options: ["debug", "info", "warn", "error"],
        }) +
        "</div>" +
        (["mihomo", "shadowrocket"].includes(project.client)
          ? toggle("IPv6", "ipv6", cfg().ipv6)
          : ""),
    )
  );
}
function modal(title, body, footer, kind = "") {
  const el = $("#modal");
  el.classList.toggle("wide-modal", ["section-preview", "rule-picker"].includes(kind));
  el.dataset.kind = kind;
  el.innerHTML =
    '<div class="panel-head"><h2>' +
    title +
    "</h2>" +
    button("×", "close-modal", "ghost", 'aria-label="关闭"') +
    '</div><div class="modal-body">' +
    body +
    '</div><div class="modal-foot">' +
    footer +
    "</div>";
  if (!el.open) el.showModal();
  el.onkeydown = handleEditorKeydown;
  el.oncancel = () => {
    clearRulePicker();
    if (el.dataset.kind === "section-preview" && sectionEditMode) {
      sectionDraft = sectionBaseline;
      sectionEditMode = false;
    }
  };
  bindCodeEditors();
}
function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(
    new Blob([text], { type: type + ";charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function readUpload(accept) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () =>
      resolve(input.files?.[0] ? await input.files[0].text() : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
async function encryptedBackup(passphrase) {
  if (passphrase.length < 12) throw Error("加密密码至少 12 个字符。");
  const enc = new TextEncoder(),
    salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12)),
    material = await crypto.subtle.importKey(
      "raw",
      enc.encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"],
    ),
    key = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt"],
    );
  const plain = enc.encode(JSON.stringify(project));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plain,
  );
  return JSON.stringify(
    {
      format: "subscription-studio-encrypted",
      version: 1,
      kdf: "PBKDF2-SHA-256",
      iterations: 250000,
      cipher: "AES-256-GCM",
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext)),
    },
    null,
    2,
  );
}
function toBase64(data) {
  let s = "";
  for (const b of data) s += String.fromCharCode(b);
  return btoa(s);
}
function fromBase64(s) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
async function decryptBackup(data, passphrase) {
  if (
    data.version !== 1 ||
    data.kdf !== "PBKDF2-SHA-256" ||
    data.iterations !== 250000 ||
    data.cipher !== "AES-256-GCM"
  )
    throw Error("不支持此加密备份版本。");
  const enc = new TextEncoder(),
    material = await crypto.subtle.importKey(
      "raw",
      enc.encode(passphrase),
      "PBKDF2",
      false,
      ["deriveKey"],
    ),
    key = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: fromBase64(data.salt),
        iterations: data.iterations,
        hash: "SHA-256",
      },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"],
    );
  try {
    return JSON.parse(
      new TextDecoder().decode(
        await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: fromBase64(data.iv) },
          key,
          fromBase64(data.ciphertext),
        ),
      ),
    );
  } catch {
    throw Error("解密失败，请检查密码或备份文件。");
  }
}
async function generatePreview(mode = "template", notify = true) {
  const key = project.client,
    seq = ++compileSeq;
  compileBusy = true;
  if (page !== "preview") {
    page = "preview";
    render();
  }
  const out = $("#config-preview");
  if (out)
    out.value =
      "正在生成 " + (mode === "full" ? "完整配置" : "模板") + "…";
  try {
    const result = await api("/api/compile", {
      client: key,
      config: clone(project.clients[key]),
      mode,
    });
    if (seq !== compileSeq || key !== project.client) return null;
    compileResult = { ...result, mode, client: key };
    previewDraft = result.text || "";
    previewEdited = false;
    previewDirty = false;
    previewEditMode = false;
    previewBaseline = previewDraft;
    previewEditBaselineEdited = false;
    previewVerified = "";
    render();
    updatePreview();
    if (result.errors.length) showValidationTarget(result.errors);
    if (notify)
      toast(result.errors.length ? "请先修正配置问题。" : "配置已生成。");
    return result;
  } catch (e) {
    if (seq !== compileSeq) return null;
    compileResult = {
      errors: [e.message],
      warnings: [],
      text: "",
      mode,
      client: key,
    };
    previewDraft = "";
    previewEdited = false;
    previewDirty = false;
    previewEditMode = false;
    previewBaseline = "";
    previewEditBaselineEdited = false;
    previewVerified = "";
    render();
    updatePreview();
    return compileResult;
  } finally {
    compileBusy = false;
  }
}
async function generateSectionPreview(section) {
  const client = project.client,
    seq = ++compileSeq;
  sectionEditMode = false;
  sectionPreviewResult = { errors: [], warnings: [], text: "" };
  sectionDraft = "";
  render();
  try {
    const result = await api("/api/compile-section", { client, config: clone(cfg()), section });
    if (seq !== compileSeq || client !== project.client || previewSection !== section) return null;
    sectionPreviewResult = result;
    sectionDraft = result.text ?? "";
    sectionBaseline = sectionDraft;
    render();
    return result;
  } catch (error) {
    if (seq !== compileSeq) return null;
    sectionPreviewResult = { errors: [error.message], warnings: [], text: "" };
    sectionDraft = "";
    render();
    return sectionPreviewResult;
  }
}
function updatePreview() {
  const el = $("#config-preview"),
    msg = $("#compile-messages");
  if (el) el.value = previewDraft || "";
  if (el && previewVerified && previewVerified === previewDraft)
    el.closest(".code-editor-wrap").querySelector("[data-editor-status]")?.replaceChildren("配置有效");
  if (msg)
    msg.innerHTML = [
      ...(compileResult?.errors || []).map(
        (s) => '<div class="hint error">' + esc(s) + "</div>",
      ),
      ...(compileResult?.warnings || []).map(
        (s) => '<div class="hint warn">' + esc(s) + "</div>",
      ),
    ].join("");
}
const completionFields = {
  root: ["log", "dns", "ntp", "certificate", "tls", "inbounds", "outbounds", "route", "experimental"],
  "node-import": ["type", "tag", "name", "server", "server_port", "port", "method", "password", "uuid", "tls", "transport", "network", "alterId", "cipher"],
  dns: ["servers", "rules", "final", "strategy", "independent_cache", "reverse_mapping", "disable_expire", "fakeip"],
  route: ["rules", "rule_set", "final", "auto_detect_interface", "default_domain_resolver", "rule_set_download_detour"],
  rules: ["domain", "domain_suffix", "domain_keyword", "ip_cidr", "port", "network", "protocol", "rule_set", "action", "outbound", "server", "invert"],
  inbounds: ["type", "tag", "listen", "listen_port", "address", "auto_route", "strict_route", "stack", "mtu", "sniff", "sniff_override_destination", "tls"],
  outbounds: ["type", "tag", "server", "server_port", "detour", "domain_resolver", "bind_interface", "bind_address", "tls", "interrupt_exist_connections"],
};
function editorContext(text, position) {
  const stack = [];
  let pendingKey = null;
  for (let i = 0; i < position; i++) {
    const ch = text[i];
    if (ch === '"') {
      let end = i + 1, escaped = false;
      for (; end < position; end++) {
        if (escaped) escaped = false;
        else if (text[end] === "\\") escaped = true;
        else if (text[end] === '"') break;
      }
      if (end < position) {
        let next = end + 1;
        while (/\s/.test(text[next] || "") && next < position) next++;
        pendingKey = text[next] === ":" ? text.slice(i + 1, end) : null;
        i = end;
        continue;
      }
    }
    if (ch === "{" || ch === "[") { stack.push(pendingKey); pendingKey = null; }
    else if (ch === "}" || ch === "]") { stack.pop(); pendingKey = null; }
    else if (ch === ",") pendingKey = null;
    else if (!/\s|:/.test(ch)) pendingKey = null;
  }
  return stack.filter(Boolean).at(-1) || "root";
}
function editorCompletionRange(editor) {
  const text = editor.value, position = editor.selectionStart;
  const before = text.slice(0, position), boundary = Math.max(before.lastIndexOf("{"), before.lastIndexOf(","));
  const segment = before.slice(boundary + 1), spaces = segment.match(/^\s*/)[0].length, key = segment.slice(spaces);
  if (key.includes(":")) return null;
  if (key.startsWith('"')) return { start: boundary + 1 + spaces, end: position, quoted: true };
  if (/^[\w-]*$/.test(key)) return { start: boundary + 1 + spaces, end: position, quoted: false };
  return null;
}
function openEditorCompletions(editor) {
  const menu = editor.closest(".code-editor-wrap")?.querySelector("[data-editor-completions]");
  if (!menu || editor.readOnly || editor.dataset.format !== "json") return;
  const range = editorCompletionRange(editor);
  if (!range) { menu.hidden = true; return; }
  const scope = editor.dataset.editorScope;
  const context = scope === "node-import" ? "node-import" : scope === "dns-rule" || scope === "rule" ? "rules" : editorContext(editor.value, editor.selectionStart);
  const fields = completionFields[context] || (context === "experimental" ? ["cache_file", "clash_api", "v2ray_api", "debug"] : completionFields.root);
  const partial = editor.value.slice(range.start + (range.quoted ? 1 : 0), range.end).toLowerCase();
  const menuItems = fields.filter(name => name.toLowerCase().startsWith(partial));
  menu.innerHTML = menuItems.map((name, index) => '<button type="button" class="completion-option" role="option" aria-selected="' + (!index) + '" data-action="insert-field-completion" data-field="' + esc(name) + '">' + esc(name) + '</button>').join("");
  menu.hidden = !menuItems.length;
  editor.dataset.completionIndex = "0";
}
function insertFieldCompletion(editor, name) {
  const range = editorCompletionRange(editor);
  if (!range) return;
  let end = range.end;
  if (range.quoted && editor.value[end] === '"') end++;
  const insertion = range.quoted || editor.dataset.format === "json" ? '"' + name + '": ' : name + ": ";
  editor.closest(".code-editor-wrap").querySelector("[data-editor-completions]").hidden = true;
  editor.focus();
  editor.setRangeText(insertion, range.start, end, "end");
  editor.dispatchEvent(new Event("input", { bubbles: true }));
}
function editorDiagnostic(message, text) {
  const yaml = message.match(/line\s+(\d+),?\s+column\s+(\d+)/i);
  const json = message.match(/position\s+(\d+)(?:\s+\(line\s+(\d+)\s+column\s+(\d+)\))?/i);
  const conf = message.match(/第\s*(\d+)\s*行/);
  let line = yaml ? Number(yaml[1]) : json?.[2] ? Number(json[2]) : conf ? Number(conf[1]) : 0;
  let column = yaml ? Number(yaml[2]) : json?.[3] ? Number(json[3]) : 0;
  let rawOffset = json ? Number(json[1]) : null;
  if (json && !line) {
    const prefix = text.slice(0, rawOffset).split(/\r?\n/);
    line = prefix.length;
    column = prefix.at(-1).length + 1;
  }
  if (!line && /unexpected end of json|unterminated/i.test(message)) rawOffset = text.length;
  if (!line && rawOffset === null) {
    const token = message.match(/unexpected token ['"](.+?)['"]/i)?.[1];
    if (token) rawOffset = text.indexOf(token);
  }
  if (!line && rawOffset === null) {
    const field = message.match(/此部分不包含配置字段：(.+)/)?.[1]?.trim();
    if (field) rawOffset = ['"' + field + '"', field + ":", "[" + field + "]"]
      .map((key) => text.indexOf(key)).find((position) => position >= 0) ?? null;
  }
  if (!line && rawOffset !== null && rawOffset >= 0) {
    const prefix = text.slice(0, rawOffset).split(/\r?\n/);
    line = prefix.length;
    column = prefix.at(-1).length + 1;
  }
  const parts = text.split(/\r?\n/);
  const offset = line ? parts.slice(0, line - 1).reduce((sum, part) => sum + part.length + 1, 0) + Math.max(0, column - 1) : 0;
  return { message, line, column, offset };
}
function updateEditorGutter(editor) {
  const gutter = editor.closest(".editor-surface")?.querySelector("[data-editor-gutter]");
  if (!gutter) return;
  const count = editor.value.split(/\r?\n/).length;
  const errorLines = new Set((editor.editorDiagnostics || []).filter(item => item.line).map(item => item.line));
  gutter.innerHTML = Array.from({ length: count }, (_, index) => '<span class="' + (errorLines.has(index + 1) ? "error-line" : "") + '">' + (index + 1) + "</span>").join("");
  gutter.scrollTop = editor.scrollTop;
}
function setEditorDiagnostics(editor, errors, success = "格式有效") {
  const wrapper = editor.closest(".code-editor-wrap"), list = wrapper?.querySelector("[data-editor-diagnostics]"), status = wrapper?.querySelector("[data-editor-status]");
  editor.editorDiagnostics = errors.map(message => editorDiagnostic(message, editor.value));
  editor.setAttribute("aria-invalid", String(errors.length > 0));
  if (status) status.textContent = errors.length ? editor.editorDiagnostics[0].message : success;
  if (list) {
    list.innerHTML = editor.editorDiagnostics.map(item => '<button type="button" class="editor-diagnostic" data-action="focus-editor-diagnostic" data-offset="' + item.offset + '"><b>' + (item.line ? "第 " + item.line + " 行" + (item.column ? " · 第 " + item.column + " 列" : "") : "格式错误") + '</b><span>' + esc(item.message) + '</span></button>').join("");
    list.hidden = errors.length === 0;
  }
  updateEditorGutter(editor);
}
function focusEditorError(editor, errors) {
  if (!editor) return;
  setEditorDiagnostics(editor, errors);
  const diagnostic = editor.editorDiagnostics[0];
  editor.closest(".code-editor-wrap")?.scrollIntoView({ block: "start" });
  editor.focus({ preventScroll: true });
  if (diagnostic?.offset !== undefined) {
    editor.setSelectionRange(diagnostic.offset, diagnostic.offset);
    const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 22;
    editor.scrollTop = Math.max(0, (diagnostic.line - 2) * lineHeight);
    const surface = editor.closest(".editor-surface");
    if (surface) surface.scrollTop = Math.max(0, (diagnostic.line - 2) * lineHeight);
  }
}
function bindCodeEditors() {
  document.querySelectorAll("[data-code-editor]").forEach(editor => {
    if (editor.dataset.editorBound) return;
    editor.dataset.editorBound = "true";
    editor.addEventListener("scroll", () => updateEditorGutter(editor));
    if (!editor.readOnly) checkEditor(editor, { compilePreview: editor.dataset.editorScope === "preview" });
  });
}
function checkEditor(editor, { compilePreview = false } = {}) {
  if (!editor) return;
  const scope = editor.dataset.editorScope,
    status = editor.closest(".code-editor-wrap")?.querySelector("[data-editor-status]"),
    text = editor.value,
    previous = editorValidationTimers.get(editor);
  clearTimeout(previous);
  if (status) status.textContent = "检查中…";
  const timer = setTimeout(async () => {
    if (!editor.isConnected || editor.value !== text) return;
    try {
      if (compilePreview && scope === "preview") {
        const result = await api("/api/compile", { client: project.client, config: clone(cfg()), mode: compileResult?.mode || "template", configText: text });
        if (editor.value !== text || !editor.isConnected) return;
        previewVerified = result.errors.length ? "" : text;
        setEditorDiagnostics(editor, result.errors, "配置有效");
      } else {
        const result = await api("/api/validate-editor", { client: project.client, scope, text, ...(scope === "section-preview" ? { section: previewSection } : {}) });
        if (editor.value !== text || !editor.isConnected) return;
        setEditorDiagnostics(editor, result.errors);
      }
    } catch (error) {
      if (editor.isConnected && editor.value === text) setEditorDiagnostics(editor, [error.message]);
    }
  }, 280);
  editorValidationTimers.set(editor, timer);
}
function handleEditorKeydown(event) {
  const editor = event.target;
  if (!editor.matches("[data-code-editor]")) return;
  const menu = editor.closest(".code-editor-wrap")?.querySelector("[data-editor-completions]");
  if (event.ctrlKey && event.code === "Space") { event.preventDefault(); openEditorCompletions(editor); return; }
  if (!menu?.hidden) {
    const items = [...menu.querySelectorAll("[data-field]")];
    let index = Number(editor.dataset.completionIndex || 0);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      index = (index + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
      editor.dataset.completionIndex = String(index);
      items.forEach((item, position) => item.setAttribute("aria-selected", position === index));
      return;
    }
    if (event.key === "Enter" && items.length) { event.preventDefault(); insertFieldCompletion(editor, items[index].dataset.field); return; }
    if (event.key === "Escape") { menu.hidden = true; return; }
  }
  const pairs = { "{": "}", "[": "]", "(": ")", '"': '"' };
  const close = pairs[event.key];
  if (editor.readOnly || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
  const start = editor.selectionStart, end = editor.selectionEnd;
  if (event.key === "Backspace" && start === end && pairs[editor.value[start - 1]] && pairs[editor.value[start - 1]] === editor.value[start]) {
    event.preventDefault(); editor.setRangeText("", start - 1, start + 1, "end"); editor.dispatchEvent(new Event("input", { bubbles: true })); return;
  }
  if (event.key === "Tab") { event.preventDefault(); editor.setRangeText("  ", start, end, "end"); editor.dispatchEvent(new Event("input", { bubbles: true })); return; }
  if (["}", "]", ")"].includes(event.key) && editor.value[start] === event.key && start === end) { event.preventDefault(); editor.setSelectionRange(start + 1, start + 1); return; }
  if (event.key === '"' && editor.value[start] === '"' && start === end) { event.preventDefault(); editor.setSelectionRange(start + 1, start + 1); openEditorCompletions(editor); return; }
  if (!close) return;
  event.preventDefault();
  const selected = editor.value.slice(start, end);
  editor.setRangeText(event.key + selected + close, start, end, "end");
  if (start === end) editor.setSelectionRange(start + 1, start + 1);
  else editor.setSelectionRange(start + 1, end + 1);
  editor.dispatchEvent(new Event("input", { bubbles: true }));
  if (event.key === "{" || event.key === '"') openEditorCompletions(editor);
}
async function loadRepo() {
  repoBusy = true;
  repoError = "";
  refreshRepositoryView();
  try {
    const id = repoId,
      data = await api(
        "/api/rules?repo=" +
          encodeURIComponent(id) +
          (repoFolder
            ? "&folder=" +
              encodeURIComponent(repoFolder === "__root__" ? "" : repoFolder)
            : ""),
      );
    if (id !== repoId) return;
    repoFiles = data.files;
    repoFolders = data.folders || [];
    repoFolder = data.folder;
    repoLoaded = id;
    for (const file of repoFiles) selectionFiles.set(file.url, file);
    toast("已读取 " + data.files.length + " 个仓库文件");
  } catch (e) {
    repoError = e.message;
  } finally {
    repoBusy = false;
    refreshRepositoryView();
    if (!rulePickerIsOpen()) $("#repository")?.scrollIntoView({ block: "start" });
  }
}
function addRuleAt(
  index,
  type = "domain_suffix",
  values = "",
  name = type === "custom" ? "自定义配置" : type === "ruleset" ? "新规则集" : "新" + (RULE_TYPES[type] || "规则"),
) {
  const rule = {
    ...newRule(),
    ...newConfigFragment(values, name),
    type,
  };
  cfg().rules.splice(Math.max(0, Math.min(index, cfg().rules.length)), 0, rule);
  expandedEntries.add(entryKey("rules", rule.id));
  activeRuleId = type === "ruleset" ? rule.id : null;
  save();
  render();
  if (type === "ruleset") {
    openRulePicker(rule.id);
  }
}
function chooseRuleTypeAt(index) {
  const types = [
    ...ruleTypesFor(project.client),
    ["custom", "自定义配置片段"],
    ["import", "导入片段…"],
  ];
  modal(
    "添加分流规则",
    '<label class="field"><span>规则类型</span><select id="new-rule-type">' +
      options(types, "domain_suffix") +
      "</select></label>",
    button("取消", "close-modal") +
      button("添加规则", "confirm-add-rule", "primary", 'data-index="' + index + '"'),
  );
}
function sortableItems(kind) {
  if (kind === "groups") return cfg().groups;
  if (kind === "inbound.entries") return uiEntryOrder("inboundEntries");
  if (kind === "mitm.entries") return uiEntryOrder("mitmEntries");
  if (kind.startsWith("extensions:")) return cfg().nativeExtensionEntries[kind.slice("extensions:".length)];
  if (kind === "mitm.hostnames") {
    const hosts = mitmHostValues();
    if (pendingMitmHost) hosts.splice(Math.max(0, Math.min(hosts.length, pendingMitmHostIndex ?? hosts.length)), 0, "");
    return hosts;
  }
  if (kind.startsWith("dns.textServers:")) {
    const path = kind.slice("dns.textServers:".length);
    const values = dnsTextServerValues(path);
    if (pendingDnsServer?.client === project.client && pendingDnsServer.path === path)
      values.splice(Math.max(0, Math.min(values.length, pendingDnsServer.index ?? values.length)), 0, "");
    return values;
  }
  if (kind.startsWith("dns.")) return cfg().dns[kind.slice(4)];
  return null;
}
function bindDrag() {
  const root = $("#app"), selector = ".rule-card[data-rule-id], [data-sort-zone]";
  let active = null;
  const kindOf = card => card.dataset.sortZone || "rules";
  const peers = card => [...card.parentElement.children].filter(item => item.matches(selector) && kindOf(item) === kindOf(card));
  root.querySelectorAll("[draggable]").forEach(element => element.draggable = false);
  root.ondragstart = event => event.preventDefault();
  root.onpointerdown = event => {
    if (event.button !== 0 || event.target.closest("input, textarea, select, .entry-controls, .entry-editor, .custom-config .panel-body")) return;
    const ruleAdd = event.target.closest("[data-insert-rule-button]");
    const genericAdd = event.target.closest(".entry-add-control > .entry-add-row[data-insert-index]");
    const add = ruleAdd || genericAdd;
    const card = ruleAdd ? ruleAdd.closest("[data-rule-add-slot]") : genericAdd ? genericAdd.closest("[data-add-row-zone]") : event.target.closest(selector);
    if (!card || (!add && !event.target.closest("summary, .server-title, .panel-head"))) return;
    const kind = ruleAdd ? "rule-add" : genericAdd ? "add:" + card.dataset.addRowZone : kindOf(card);
    active = {card, kind, from: ruleAdd ? Number(card.dataset.ruleAddSlot) : genericAdd ? Number(genericAdd.dataset.insertIndex) : kind === "rules" ? cfg().rules.findIndex(rule => rule.id === card.dataset.ruleId) : Number(card.dataset.sortIndex), x:event.clientX, y:event.clientY, pointer:event.pointerId, started:false};
  };
  root.onpointermove = event => {
    if (!active || event.pointerId !== active.pointer) return;
    if (!active.started && Math.hypot(event.clientX-active.x,event.clientY-active.y)<5) return;
    event.preventDefault();
    if (!active.started) {
      active.started = true;
      const source = active.kind === "rule-add" || active.kind.startsWith("add:") ? active.card.querySelector(".entry-add-row, [data-insert-rule-button]") : active.card;
      const rect = source.getBoundingClientRect();
      active.ghost = source.cloneNode(true);
      active.ghost.classList.add("drag-ghost");
      active.ghost.style.cssText = "width:"+rect.width+"px;height:"+rect.height+"px;left:"+rect.left+"px;top:"+rect.top+"px";
      document.body.append(active.ghost);
      active.card.classList.add("dragging");
      root.setPointerCapture(event.pointerId);
    }
    active.ghost.style.transform = "translate("+(event.clientX-active.x)+"px,"+(event.clientY-active.y)+"px)";
    const hit = document.elementFromPoint(event.clientX,event.clientY);
    const target = hit?.closest(selector + ", [data-rule-add-slot], [data-add-row-zone]");
    const parent = active.card.parentElement;
    if (!target || target === active.card || target.parentElement !== parent) return;
    if (active.kind === "rule-add" && !target.matches(".rule-card[data-rule-id], [data-rule-add-slot]")) return;
    const targetKind = target.dataset.sortZone || target.dataset.addRowZone || "rules";
    if (active.kind.startsWith("add:") && targetKind !== active.kind.slice(4)) return;
    if (!active.kind.startsWith("add:") && active.kind !== "rule-add" && targetKind !== active.kind && !(active.kind === "rules" && target.hasAttribute("data-rule-add-slot"))) return;
    const cards = [...parent.children], positions = new Map(cards.map(card => [card,card.getBoundingClientRect().top]));
    const rect = target.getBoundingClientRect(), before = event.clientY < rect.top+rect.height/2;
    const reference = before ? target : target.nextElementSibling;
    if (reference === active.card || active.card.nextElementSibling === reference) return;
    parent.insertBefore(active.card,reference);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) for (const card of cards) {
      if (card === active.card) continue;
      const delta = positions.get(card)-card.getBoundingClientRect().top;
      if (delta) card.animate([{transform:"translateY("+delta+"px)"},{transform:"translateY(0)"}],{duration:170,easing:"ease-out"});
    }
    if (event.clientY > innerHeight-60) window.scrollBy(0,15);
    else if (event.clientY < 80) window.scrollBy(0,-15);
  };
  const finish = cancelled => {
    if (!active) return;
    const drag = active;
    active = null;
    if (!drag.started) return;
    const preceding = [...drag.card.parentElement.children].slice(0,[...drag.card.parentElement.children].indexOf(drag.card));
    const to = drag.kind === "rule-add"
      ? preceding.filter(item=>item.matches(".rule-card[data-rule-id]")).length
      : drag.kind.startsWith("add:")
        ? preceding.filter(item=>item.matches(selector) && kindOf(item) === drag.kind.slice(4)).length
        : peers(drag.card).indexOf(drag.card);
    drag.ghost.remove();
    drag.card.classList.remove("dragging");
    if (root.hasPointerCapture(drag.pointer)) root.releasePointerCapture(drag.pointer);
    const suppressDragClick = event => {
      event.preventDefault();
      event.stopImmediatePropagation();
      root.removeEventListener("click", suppressDragClick, true);
    };
    root.addEventListener("click", suppressDragClick, true);
    setTimeout(() => root.removeEventListener("click", suppressDragClick, true), 0);
    if (cancelled) { render(); return; }
    if (drag.kind === "rule-add" || drag.kind.startsWith("add:")) {
      addRowPositions.set(addPositionKey(drag.kind === "rule-add" ? "rules" : drag.kind.slice(4)), to);
      render();
      return;
    }
    const items = drag.kind === "rules" ? cfg().rules : sortableItems(drag.kind);
    if (items) {
      reorder(items,drag.from,to);
      if (drag.kind === "mitm.hostnames") {
        pendingMitmHost = items.includes("");
        pendingMitmHostIndex = pendingMitmHost ? items.indexOf("") : null;
        cfg().mitm.hostname = items.filter(Boolean).join("\n");
      } else if (drag.kind.startsWith("dns.textServers:")) {
        const path = drag.kind.slice("dns.textServers:".length);
        pendingDnsServer = items.includes("") ? {client:project.client,path,index:items.indexOf("")} : null;
        setDnsTextServerValues(path,items);
      }
      save();
    }
    render();
  };
  root.onpointerup = ()=>finish(false);
  root.onpointercancel = ()=>finish(true);
  root.onlostpointercapture = ()=>finish(true);
  root.onkeydown = event=>{if(event.key==="Escape")finish(true);};
}
function handleInput(event) {
  const el = event.target;
  if (el.matches("[data-code-editor]")) {
    updateEditorGutter(el);
    const completionMenu = el.closest(".code-editor-wrap")?.querySelector("[data-editor-completions]");
    if (completionMenu && !completionMenu.hidden) openEditorCompletions(el);
    if (el.dataset.editorScope === "preview") {
      previewDraft = el.value;
      previewEdited = true;
      previewDirty = true;
      previewVerified = "";
      compileSeq++;
      clearTimeout(compileTimer);
    } else if (el.dataset.editorScope === "section-preview") {
      sectionDraft = el.value;
    } else if (el.dataset.extensionKey) {
      const entry = cfg().nativeExtensionEntries[el.dataset.extensionKey]?.find(item => item.id === el.dataset.extensionId);
      if (entry) entry.values = el.value;
      save();
    } else if (el.dataset.editorScope === "rule") {
      const index = Number(el.dataset.ruleIndex);
      if (cfg().rules[index]) {
        cfg().rules[index].values = el.value;
        el.closest(".entry-card")?.querySelector(".entry-name")?.replaceChildren(ruleDisplayName(cfg().rules[index]));
      }
      save();
    } else if (el.dataset.bind) {
      bindValue(el);
      refreshRuleLabel(el);
      save();
    }
    checkEditor(el, { compilePreview: el.dataset.editorScope === "preview" });
    return;
  }
  if (el.hasAttribute("data-extension-name")) {
    const entry = cfg().nativeExtensionEntries[el.dataset.extensionKey]?.find(item => item.id === el.dataset.extensionId);
    if (entry) entry.name = el.value;
    const summary = el.closest("details")?.querySelector(".entry-name");
    if (summary) summary.textContent = el.value.trim() || firstLine(entry?.values) || "自定义配置";
    save();
    return;
  }
  if (el.hasAttribute("data-dns-text-server-index")) {
    const index = Number(el.dataset.dnsTextServerIndex);
    const value = el.value.trim();
    const row = el.closest(".dns-text-server");
    const name = row?.querySelector(".entry-name, h3");
    if (name) name.textContent = value || "新 DNS 服务器";
    row?.querySelector('[data-action="dns-row-up"]')?.toggleAttribute("disabled", index === 0 || !value);
    row?.querySelector('[data-action="dns-row-down"]')?.toggleAttribute("disabled", index === row.parentElement.querySelectorAll(".dns-text-server").length - 1 || !value);
    return;
  }
  if (el.hasAttribute("data-mitm-host-index")) {
    const index = Number(el.dataset.mitmHostIndex);
    const value = el.value.trim();
    const row = el.closest(".mitm-host-card");
    const name = row?.querySelector(".entry-name, h3");
    if (name) name.textContent = value || "新主机名";
    row?.querySelector('[data-action="mitm-host-up"]')?.toggleAttribute("disabled", index === 0 || !value);
    row?.querySelector('[data-action="mitm-host-down"]')?.toggleAttribute("disabled", index === row.parentElement.querySelectorAll(".mitm-host-card").length - 1 || !value);
    return;
  }
  if (el.id === "repo-search") {
    repoSearch = el.value;
    $("#repo-results").innerHTML = repoResults();
    return;
  }
  if (
    el.dataset.bind &&
    !["checkbox"].includes(el.type) &&
    el.tagName !== "SELECT"
  ) {
    bindValue(el);
    refreshRuleLabel(el);
    save();
  }
  if (el.dataset.projectBind) {
    setPath(project, el.dataset.projectBind, el.value);
    save();
  }
}
function bindValue(el) {
  let value =
    el.type === "checkbox"
      ? el.checked
      : el.type === "number"
        ? Number(el.value)
        : el.value;
  let p = el.dataset.bind;
  const target = p.startsWith("@") ? project : cfg();
  if (p.startsWith("@")) p = p.slice(1);
  if (/^groups\.\d+\.members$/.test(p)) value = lines(value);
  setPath(target, p, value);
}
function handleChange(event) {
  const el = event.target;
  if (el.hasAttribute("data-entry-enable")) {
    (cfg().entryEnabled ??= {})[el.dataset.entryEnable] = el.checked;
    el.closest(".entry-card")?.classList.toggle("entry-disabled", !el.checked);
    save();
    return;
  }
  if (el.hasAttribute("data-dns-text-server-index")) {
    const path = el.dataset.dnsPath;
    const values = dnsTextServerValues(path);
    const displayIndex = Number(el.dataset.dnsTextServerIndex);
    const pendingIndex = pendingDnsServer?.client === project.client && pendingDnsServer.path === path ? pendingDnsServer.index : null;
    const isPending = pendingIndex === displayIndex;
    const index = displayIndex - (pendingIndex !== null && displayIndex > pendingIndex ? 1 : 0);
    const value = el.value.trim();
    if (value) {
      if (isPending) values.splice(index, 0, value);
      else if (index === values.length) values.push(value);
      else if (index < values.length) values[index] = value;
      else return;
      pendingDnsServer = null;
      setDnsTextServerValues(path, values);
      if (isPending) {
        expandedEntries.delete(entryKey(dnsTextServerKind(path), displayIndex));
        expandedEntries.add(entryKey(dnsTextServerKind(path), value));
      }
      save();
    } else if (!isPending && index < values.length) {
      el.value = values[index];
      el.closest(".entry-card")?.querySelector(".entry-name")?.replaceChildren(values[index]);
    }
    return;
  }
  if (el.hasAttribute("data-mitm-host-index")) {
    const hosts = mitmHostValues();
    const displayIndex = Number(el.dataset.mitmHostIndex);
    const pendingIndex = pendingMitmHost ? pendingMitmHostIndex : null;
    const isPending = pendingIndex === displayIndex;
    const index = displayIndex - (pendingIndex !== null && displayIndex > pendingIndex ? 1 : 0);
    const value = el.value.trim();
    if (value) {
      if (isPending) hosts.splice(index, 0, value);
      else if (index === hosts.length) hosts.push(value);
      else if (index < hosts.length) hosts[index] = value;
      else return;
      pendingMitmHost = false;
      pendingMitmHostIndex = null;
      cfg().mitm.hostname = hosts.join("\n");
      if (isPending) {
        expandedEntries.delete(entryKey("mitm.hostnames", displayIndex));
        expandedEntries.add(entryKey("mitm.hostnames", value));
      }
      save();
    } else if (!isPending && index < hosts.length) {
      el.value = hosts[index];
      el.closest(".entry-card")?.querySelector(".entry-name")?.replaceChildren(hosts[index]);
    }
    return;
  }
  if (el.id === "client-select") {
    project.client = el.value;
    previewKind = "full";
    sectionEditMode = false;
    page = cfg().templateId && availableNavItems().some(([id]) => id === page) ? page : "templates";
    repoError = "";
    compileResult = null;
    previewDraft = "";
    previewEdited = false;
    previewDirty = false;
    previewEditMode = false;
    previewBaseline = "";
    previewEditBaselineEdited = false;
    previewVerified = "";
    compileSeq++;
    clearTimeout(compileTimer);
    repoId = project.client === "singbox" ? "sing" : "meta";
    repoFiles = [];
    repoFolders = [];
    repoFolder = "";
    repoLoaded = "";
    selectedFiles.clear();
    activeRuleId = null;
    save();
    render();
    return;
  }
  if (el.dataset.bind) {
    bindValue(el);
    if (el.getAttribute("role") === "switch")
      el.closest(".entry-card")?.classList.toggle("entry-disabled", !el.checked);
    save();
    if (el.hasAttribute("data-rerender")) {
      if (el.getAttribute("role") === "switch") setTimeout(render, 200);
      else render();
    }
    return;
  }
  if (el.id === "repo-select") {
    repoId = el.value;
    repoFiles = [];
    repoFolders = [];
    repoFolder = "";
    repoLoaded = "";
    if (!rulePickerIsOpen()) selectedFiles.clear();
    repoError = "";
    refreshRepositoryView();
    return;
  }
  if (el.id === "repo-ext") {
    repoExt = el.value;
    $("#repo-results").innerHTML = repoResults();
    return;
  }
  if (el.dataset.file) {
    el.checked
      ? selectedFiles.add(el.dataset.file)
      : selectedFiles.delete(el.dataset.file);
    document.querySelectorAll("input[data-file]").forEach(input => { input.checked = selectedFiles.has(input.dataset.file); });
    $("#selected-count").textContent = "已选 " + selectedFiles.size + " 个文件";
  }
}
async function handleClick(event) {
  const validationJump = event.target.closest("[data-validation-section]");
  if (validationJump) {
    page = validationJump.dataset.validationSection;
    render();
    requestAnimationFrame(() => $("#validation-errors")?.scrollIntoView({ block: "start", behavior: "smooth" }));
    return;
  }
  const typeChoice = event.target.closest("[data-entry-type][data-add-action]");
  if (typeChoice) {
    typeChoice.closest(".entry-type-picker")?.querySelectorAll("[data-entry-type]").forEach((option) =>
      option.setAttribute("aria-pressed", String(option === typeChoice)),
    );
    return;
  }
  const insert = event.target.closest("[data-insert-rule-button]");
  if (insert) {
    chooseRuleTypeAt(requestedAddIndex(insert, cfg().rules.length, Number(insert.closest("[data-rule-add-slot]").dataset.ruleAddSlot)));
    return;
  }
  const nav = event.target.closest("[data-page]");
  if (nav) {
    if (sectionEditMode) { toast("请先保存或取消分区配置编辑。"); return; }
    page = nav.dataset.page;
    if (page === "preview") previewKind = "full";
    render();
    if (page === "preview") {
      if (previewEdited) updatePreview();
      else generatePreview();
    }
    return;
  }
  const el = event.target.closest("[data-action]");
  if (!el || el.disabled) return;
  const a = el.dataset.action,
    c = cfg(),
    i = Number(el.dataset.index);
  try {
    const entryType = el.closest(".entry-add-control")?.querySelector('[data-entry-type][aria-pressed="true"]');
    if (entryType && ["custom", "import"].includes(entryType.dataset.entryType)) {
      const imported = entryType.dataset.entryType === "import";
      const format = CLIENTS[project.client].ext;
      const text = imported ? await readUpload(format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt") : "";
      if (text === null) return;
      const name = imported ? "导入的配置" : "自定义配置";
      if (a === "add-dns-rule") {
        const rule = { ...newConfigFragment(text, name), type: "custom", action: "route", server: c.dns.final };
        c.dns.rules.splice(requestedAddIndex(el, c.dns.rules.length, 0), 0, rule);
        expandedEntries.add(entryKey("dns.rules", rule.id));
        save();
        render();
      } else {
        const entries = c.nativeExtensionEntries[entryType.dataset.extensionKey] || [];
        addNativeExtension(entryType.dataset.extensionKey, text, name, requestedAddIndex(el, entries.length, 0));
      }
      return;
    }
    switch (a) {
      case "import-extension": {
        const format = CLIENTS[project.client].ext;
        const text = await readUpload(format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt");
        if (text === null) break;
        addNativeExtension(el.dataset.key, text, "导入的配置");
        break;
      }
      case "add-extension": {
        addNativeExtension(el.dataset.key);
        break;
      }
      case "delete-extension":
        c.nativeExtensionEntries[el.dataset.key] = c.nativeExtensionEntries[el.dataset.key].filter(item => item.id !== el.dataset.id);
        expandedEntries.delete(entryKey("extensions:" + el.dataset.key, el.dataset.id));
        save(); render();
        break;
      case "mitm-tab":
        c.mitmTab = el.dataset.tab; save(); render();
        break;
      case "focus-editor-diagnostic": {
        const editor = el.closest(".code-editor-wrap")?.querySelector("[data-code-editor]"),
          offset = Number(el.dataset.offset);
        if (editor) {
          editor.focus();
          editor.setSelectionRange(offset, offset);
          const line = editor.value.slice(0, offset).split(/\r?\n/).length;
          editor.scrollTop = (line - 1) * parseFloat(getComputedStyle(editor).lineHeight || "20");
        }
        break;
      }
      case "insert-field-completion": {
        const editor = el.closest(".code-editor-wrap")?.querySelector("[data-code-editor]");
        if (editor) insertFieldCompletion(editor, el.dataset.field);
        break;
      }
      case "begin-preview-edit":
        previewEditBaselineEdited = previewEdited;
        previewEditMode = true;
        render();
        break;
      case "cancel-preview-edit":
        previewDraft = previewBaseline;
        previewEdited = previewEditBaselineEdited;
        previewDirty = false;
        previewVerified = previewDraft === compileResult?.text ? previewDraft : "";
        previewEditMode = false;
        render();
        updatePreview();
        toast("已取消本次修改。");
        break;
      case "save-preview-edit": {
        if (!compileResult?.text) throw Error("请先生成配置预览");
        const key = project.client, mode = compileResult.mode || "template", text = $("#config-preview").value;
        const result = await api("/api/compile", { client: key, config: clone(cfg()), mode, configText: text });
        if (key !== project.client) break;
        if (result.errors.length) {
          previewVerified = "";
          focusEditorError($("#config-preview"), result.errors);
          toast("配置检查失败，请修正后再保存。");
          break;
        }
        compileResult = { ...result, mode, client: key };
        previewDraft = result.text || text;
        previewBaseline = previewDraft;
        previewVerified = previewDraft;
        previewEdited = true;
        previewDirty = false;
        previewEditMode = false;
        previewEditBaselineEdited = true;
        render();
        updatePreview();
        toast("配置修改已保存。");
        break;
      }
      case "close-modal":
        if ($("#modal").dataset.kind === "section-preview" && sectionEditMode) {
          sectionDraft = sectionBaseline;
          sectionEditMode = false;
        }
        clearRulePicker();
        $("#modal").close();
        break;
      case "template-tab":
        templateTab = el.dataset.tab;
        render();
        break;
      case "use-template":
        if (c.templateId) {
          modal(
            "替换当前客户端模板",
            "<p>会替换 " +
              CLIENTS[project.client].name +
              " 的 DNS、规则与策略组。其他客户端配置不受影响。</p>",
            button("取消", "close-modal") +
              button(
                "使用此模板",
                "confirm-template",
                "primary",
                'data-id="' + el.dataset.id + '"',
              ),
          );
        } else {
          await installTemplate(el.dataset.id);
          page = "rules";
          save();
          render();
        }
        break;
      case "confirm-template":
        await installTemplate(el.dataset.id);
        $("#modal").close();
        page = "rules";
        save();
        render();
        break;
      case "use-custom-template":
        applyTemplate(project, "custom");
        page = "rules";
        save();
        render();
        break;
      case "rules-page":
        page = "rules";
        render();
        break;
      case "save-template":
        modal(
          "保存为自定义模板",
          '<label class="field"><span>模板名称</span><input id="template-name" value="' +
            esc(
              c.templateName === "尚未选择模板"
                ? "我的模板"
                : c.templateName + " · 自定义",
            ) +
            '"></label><p class="section-note">只保存 ' +
            CLIENTS[project.client].name +
            " 的配置，排除敏感字段。</p>",
          button("取消", "close-modal") +
            button("保存模板", "save-template-confirm", "primary"),
        );
        break;
      case "save-template-confirm": {
        const name = $("#template-name").value.trim();
        if (!name) throw Error("请填写模板名称");
        project.customTemplates.push({
          id: uid(),
          client: project.client,
          name,
          config: publicTemplate(c),
        });
        $("#modal").close();
        templateTab = "custom";
        page = "templates";
        save();
        render();
        toast("自定义模板已保存。");
        break;
      }
      case "add-rule":
        addRuleAt(c.rules.length);
        break;
      case "insert-rule":
        chooseRuleTypeAt(i);
        break;
      case "confirm-add-rule": {
        const type = $("#new-rule-type")?.value || "domain_suffix";
        if (type === "import") {
          const format = CLIENTS[project.client].ext;
          const text = await readUpload(format === "yaml" ? ".yaml,.yml,.txt" : "." + format + ",.txt");
          if (text === null) break;
          $("#modal").close();
          addRuleAt(i, "custom", text, "导入的配置");
          break;
        }
        $("#modal").close();
        addRuleAt(i, type);
        break;
      }
      case "delete-rule":
        c.rules = c.rules.filter((r) => r.id !== el.dataset.id);
        save();
        render();
        break;
      case "rule-up":
      case "rule-down": {
        const from = c.rules.findIndex((r) => r.id === el.dataset.id);
        reorder(c.rules, from, from + (a === "rule-up" ? -1 : 1));
        save();
        render();
        break;
      }
      case "pick-rules":
        openRulePicker(el.dataset.id);
        break;
      case "confirm-rule-sources": {
        const rule = c.rules.find(rule => rule.id === activeRuleId);
        if (!rule) throw Error("规则已被删除");
        rule.sources = [...selectedFiles].map(url => selectionFiles.get(url)).filter(Boolean).map(file => ({
          ...clone(file),
          ...(CLIENTS[project.client].ruleSetNames ? { tag: file.tag || file.name || fileTag(file) } : {}),
        }));
        clearRulePicker();
        $("#modal").close();
        save();
        render();
        toast("规则集已更新。");
        break;
      }
      case "browse-rules":
        page = "rules";
        rulesTab = "repository";
        render();
        break;
      case "rules-tab":
        rulesTab = el.dataset.tab;
        render();
        if (rulesTab === "rules") $("#rules-list")?.scrollIntoView({ block: "start" });
        break;
      case "scroll-rules":
        $("#rules-list")?.scrollIntoView({ block: "start" });
        break;
      case "load-repo":
        await loadRepo();
        break;
      case "repo-folder":
        repoFolder = el.dataset.folder === "/" ? "__root__" : el.dataset.folder;
        await loadRepo();
        break;
      case "add-files": {
        const files = [...new Map([...selectionFiles.values(), ...configuredRuleSources(c), ...repoFiles].map((file) => [file.url, file])).values()].filter(
          (f) => selectedFiles.has(f.url) && compatible(f, project.client),
        );
        if (!files.length) throw Error("请先选择兼容的规则文件");
        let r = c.rules.find((r) => r.id === activeRuleId);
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
        selectedFiles.clear();
        activeRuleId = null;
        save();
        render();
        toast("已添加 " + files.length + " 个规则集。");
        break;
      }
      case "remove-source":
        c.rules.find((r) => r.id === el.dataset.rule)?.sources.splice(i, 1);
        save();
        render();
        break;
      case "dns-tab":
        c.dnsTab = el.dataset.tab;
        render();
        break;
      case "add-dns-server":
        const dnsServerIndex = requestedAddIndex(el, c.dns.servers.length, 0);
        const dnsServer = {
          ...clone(defaultClient("singbox").dns.servers[0]),
          id: uid(),
          tag: "dns-" + (c.dns.servers.length + 1),
        };
        c.dns.servers.splice(dnsServerIndex, 0, dnsServer);
        expandedEntries.add(entryKey("dns.servers", dnsServer.id));
        save();
        render();
        break;
      case "delete-dns-server":
        c.dns.servers.splice(i, 1);
        save();
        render();
        break;
      case "add-dns-text-server": {
        const path = el.dataset.path;
        const index = requestedAddIndex(el, dnsTextServerValues(path).length, 0);
        pendingDnsServer = { client: project.client, path, index };
        expandedEntries.add(entryKey(dnsTextServerKind(path), index));
        render();
        break;
      }
      case "delete-dns-text-server": {
        const path = el.dataset.path;
        const values = dnsTextServerValues(path);
        const pendingIndex = pendingDnsServer?.client === project.client && pendingDnsServer.path === path ? pendingDnsServer.index : null;
        if (pendingIndex === i) {
          pendingDnsServer = null;
        } else values.splice(i - (pendingIndex !== null && i > pendingIndex ? 1 : 0), 1);
        setDnsTextServerValues(path, values);
        save();
        render();
        break;
      }
      case "add-tun": {
        const entries = uiEntryOrder("inboundEntries"), tunIndex = entries.indexOf("tun");
        moveToInsertionIndex(entries, tunIndex, requestedAddIndex(el, entries.length, 0));
        c.inbound.tun = true;
        expandedEntries.add(entryKey("inbound.entries", "tun"));
        save();
        render();
        break;
      }
      case "add-mitm-host":
        pendingMitmHost = true;
        pendingMitmHostIndex = requestedAddIndex(el, sortableItems("mitm.hostnames").length, 0);
        expandedEntries.add(entryKey("mitm.hostnames", pendingMitmHostIndex));
        render();
        break;
      case "delete-mitm-host": {
        const hosts = mitmHostValues();
        if (pendingMitmHost && i === pendingMitmHostIndex) {
          pendingMitmHost = false;
          pendingMitmHostIndex = null;
        } else {
          hosts.splice(i - (pendingMitmHost && i > pendingMitmHostIndex ? 1 : 0), 1);
          if (pendingMitmHost && i < pendingMitmHostIndex) pendingMitmHostIndex--;
        }
        c.mitm.hostname = hosts.join("\n");
        save();
        render();
        break;
      }
      case "mitm-host-up":
      case "mitm-host-down": {
        const hosts = sortableItems("mitm.hostnames");
        reorder(hosts, i, i + (a === "mitm-host-up" ? -1 : 1));
        pendingMitmHost = hosts.includes("");
        pendingMitmHostIndex = pendingMitmHost ? hosts.indexOf("") : null;
        c.mitm.hostname = hosts.filter(Boolean).join("\n");
        save();
        render();
        break;
      }
      case "add-dns-rule": {
        const index = requestedAddIndex(el, c.dns.rules.length, 0);
        const rule = {
          id: uid(),
          type: "domain_suffix",
          values: "",
          action: "route",
          server: c.dns.final,
        };
        c.dns.rules.splice(index, 0, rule);
        expandedEntries.add(entryKey("dns.rules", rule.id));
        save();
        render();
        break;
      }
      case "delete-dns-rule":
        c.dns.rules.splice(i, 1);
        save();
        render();
        break;
      case "dns-up":
      case "dns-down":
        reorder(c.dns.rules, i, i + (a === "dns-up" ? -1 : 1));
        save();
        render();
        break;
      case "dns-row-up":
      case "dns-row-down": {
        const kind = el.dataset.kind,
          items = sortableItems(kind);
        if (kind.startsWith("dns.textServers:")) {
          const path = kind.slice("dns.textServers:".length);
          reorder(items, i, i + (a === "dns-row-up" ? -1 : 1));
          pendingDnsServer = items.includes("") ? {client:project.client,path,index:items.indexOf("")} : null;
          setDnsTextServerValues(path, items);
        } else if (items) reorder(items, i, i + (a === "dns-row-up" ? -1 : 1));
        save();
        render();
        break;
      }
      case "add-dns-policy":
        const policy = { id: uid(), domains: "", servers: "223.5.5.5" };
        c.dns.policies.splice(requestedAddIndex(el, c.dns.policies.length, 0), 0, policy);
        expandedEntries.add(entryKey("dns.policies", policy.id));
        save();
        render();
        break;
      case "delete-dns-policy":
        c.dns.policies.splice(i, 1);
        save();
        render();
        break;
      case "generate-token":
        c.panel.secret = Array.from(
          crypto.getRandomValues(new Uint8Array(24)),
          (x) => x.toString(16).padStart(2, "0"),
        ).join("");
        save();
        render();
        toast("已生成随机 Token，仅保留在当前会话。");
        break;
      case "add-group":
        const groupIndex = requestedAddIndex(el, c.groups.length, 0);
        const group = {
          ...clone(defaultClient(project.client).groups[0]),
          id: uid(),
          name: "策略组 " + (c.groups.length + 1),
        };
        c.groups.splice(groupIndex, 0, group);
        expandedEntries.add(entryKey("groups", group.id));
        save();
        render();
        break;
      case "group-up":
      case "group-down":
        reorder(c.groups, i, i + (a === "group-up" ? -1 : 1));
        save();
        render();
        break;
      case "delete-group":
        c.groups.splice(i, 1);
        save();
        render();
        break;
      case "add-subscription":
        project.subscriptions.push({
          id: uid(),
          name: "订阅 " + (project.subscriptions.length + 1),
          url: "",
        });
        save();
        render();
        break;
      case "delete-subscription":
        project.subscriptions.splice(i, 1);
        save();
        render();
        break;
      case "check-backend": {
        el.disabled = true;
        $("#backend-status").textContent = "连接中…";
        try {
          const d = await api("/api/backend-check", {
            backend: project.backend,
          });
          $("#backend-status").textContent = d.version || "已连接";
        } catch (e) {
          $("#backend-status").textContent = e.message;
        } finally {
          el.disabled = false;
        }
        break;
      }
      case "fetch-nodes": {
        el.disabled = true;
        el.textContent = "正在获取…";
        const key = project.client;
        try {
          const d = await api("/api/convert", {
            client: key,
            backend: project.backend,
            urls: project.subscriptions.map((s) => s.url).filter(Boolean),
          });
          project.clients[key].nodes = d.nodes;
          project.clients[key].nodeWarnings = d.warnings;
          save();
          render();
          toast("已获取 " + d.nodes.length + " 个节点。");
        } finally {
          el.disabled = false;
          el.textContent = "获取节点";
        }
        break;
      }
      case "import-nodes":
        {
        const format = project.client === "mihomo" ? "yaml" : project.client === "singbox" ? "json" : "conf";
        modal(
          "导入 " + CLIENTS[project.client].name + " 节点",
          codeEditor("", format, "node-import", 'id="node-source" placeholder="粘贴当前客户端原生配置或节点列表"', 14) + '<div class="row">' +
            button("选择文件", "node-file") +
            "</div>",
          button("取消", "close-modal") +
            button("解析并导入", "parse-nodes", "primary"),
        );
        }
        break;
      case "node-file": {
        const text = await readUpload(".yaml,.yml,.json,.conf,.txt");
        if (text !== null) {
          $("#node-source").value = text;
          $("#node-source").dispatchEvent(new Event("input", { bubbles: true }));
        }
        break;
      }
      case "parse-nodes": {
        const d = await api("/api/parse-nodes", {
          client: project.client,
          text: $("#node-source").value,
        });
        c.nodes = d.nodes;
        c.nodeWarnings = d.warnings;
        $("#modal").close();
        save();
        render();
        toast("导入 " + d.nodes.length + " 个节点。");
        break;
      }
      case "preview-page":
      case "preview-template":
        previewKind = "full";
        await generatePreview("template");
        break;
      case "preview-full":
        previewKind = "full";
        await generatePreview("full");
        break;
      case "preview-section":
        sectionReturnPage = page;
        previewSection = page;
        previewKind = "section";
        sectionEditMode = false;
        {
          const result = await generateSectionPreview(previewSection);
          if (result) {
            sectionEditMode = Boolean(sectionDraft) && !result.errors?.length;
            sectionBaseline = sectionDraft;
            openSectionPreviewModal();
          }
        }
        break;
      case "back-section":
        if (sectionEditMode) throw Error("请先保存或取消分区配置编辑");
        page = sectionReturnPage;
        render();
        break;
      case "refresh-section":
        {
          const result = await generateSectionPreview(previewSection);
          if (result) {
            sectionEditMode = Boolean(sectionDraft) && !result.errors?.length;
            sectionBaseline = sectionDraft;
            openSectionPreviewModal();
          }
        }
        toast("已重新生成本部分配置。");
        break;
      case "reset-section":
        delete cfg().sectionOverrides?.[previewSection];
        save();
        {
          const result = await generateSectionPreview(previewSection);
          if (result) {
            sectionEditMode = Boolean(sectionDraft) && !result.errors?.length;
            sectionBaseline = sectionDraft;
            openSectionPreviewModal();
          }
        }
        toast("已恢复表单配置。");
        break;
      case "begin-section-edit":
        sectionBaseline = sectionDraft;
        sectionEditMode = true;
        openSectionPreviewModal();
        break;
      case "cancel-section-edit":
        sectionDraft = sectionBaseline;
        sectionEditMode = false;
        openSectionPreviewModal();
        toast("已取消本次修改。");
        break;
      case "save-section-edit": {
        const editor = $("#config-section-preview"),
          result = await api("/api/validate-editor", { client: project.client, scope: "section-preview", section: previewSection, text: editor?.value ?? sectionDraft });
        if (result.errors.length) {
          focusEditorError(editor, result.errors);
          toast("配置检查失败，请修正后再保存。");
          break;
        }
        sectionDraft = editor?.value ?? sectionDraft;
        sectionBaseline = sectionDraft;
        (cfg().sectionOverrides ??= {})[previewSection] = sectionDraft;
        sectionEditMode = false;
        previewEdited = false;
        compileResult = null;
        save();
        $("#modal").close();
        render();
        toast("本部分配置修改已保存。");
        break;
      }
      case "copy-section":
        if (!sectionDraft) throw Error("本部分没有可复制的配置");
        await navigator.clipboard.writeText(sectionDraft);
        toast("本部分配置已复制。");
        break;
      case "download-section":
        if (!sectionDraft) throw Error("本部分没有可下载的配置");
        download(project.client + "-" + previewSection + "." + CLIENTS[project.client].ext, sectionDraft, CLIENTS[project.client].ext === "json" ? "application/json" : "text/plain");
        break;
      case "publish-config": {
        if (previewEditMode) throw Error("请先保存或取消预览编辑");
        if ($("#modal").open) $("#modal").close();
        const configText = page === "preview" && previewDraft && (previewVerified || previewDraft !== compileResult?.text)
          ? previewDraft
          : undefined;
        const result = configText !== undefined
          ? await api("/api/compile", { client: project.client, config: clone(cfg()), mode: "full", configText })
          : await generatePreview("full", false);
        if (!result || result.errors.length)
          throw Error(result?.errors.join("；") || "完整配置生成失败");
        const base = (
            $("#public-base-url")?.value ||
            project.publicBaseUrl ||
            location.origin
          ).trim(),
          token = currentPullToken(),
          published = await api("/api/publish", {
            client: project.client,
            config: clone(cfg()),
            ...(configText !== undefined ? { configText } : {}),
            token,
            baseUrl: base,
          });
        project.publicBaseUrl = base;
        sessionStorage.setItem(
          "subscription-studio-link:" + project.client,
          published.url,
        );
        render();
        toast(token ? "订阅链接已更新。" : "已发布客户端拉取链接。");
        break;
      }
      case "revoke-pull-link": {
        const token = currentPullToken();
        if (!token) throw Error("当前没有可撤销的链接");
        await api("/api/publish/revoke", { token });
        sessionStorage.removeItem("subscription-studio-link:" + project.client);
        render();
        toast("订阅链接已撤销。");
        break;
      }
      case "copy-subscription-url":
        if (!currentPullUrl()) throw Error("请先发布订阅链接");
        await navigator.clipboard.writeText(currentPullUrl());
        toast("订阅链接已复制。");
        break;
      case "export-open":
        modal(
          "发布或导出配置",
          "<p>发布后客户端可通过固定链接拉取配置。更新时沿用同一链接，撤销后客户端无法继续读取。</p>",
          button("发布拉取链接", "publish-config", "primary") +
            button("生成基础模板", "export-template") +
            button("下载完整配置", "export-full") +
            button("加密备份项目", "export-encrypted"),
        );
        break;
      case "export-template":
      case "export-full": {
        if (previewEditMode) throw Error("请先保存或取消预览编辑");
        $("#modal").close();
        const edited = a === "export-full" && page === "preview" && previewDraft && (previewVerified || previewDraft !== compileResult?.text);
        if (edited) {
          const result = await api("/api/compile", { client: project.client, config: clone(cfg()), mode: "full", configText: previewDraft });
          compileResult = { ...result, mode: "full", client: project.client };
          previewVerified = result.errors.length ? "" : previewDraft;
          if (!result.errors.length) compileResult.text = previewDraft;
          updatePreview();
        } else await generatePreview(a === "export-full" ? "full" : "template");
        if (compileResult?.text && !compileResult.errors.length)
          downloadConfig();
        break;
      }
      case "download-config":
        downloadConfig();
        break;
      case "copy-config":
        if (previewEditMode) throw Error("请先保存或取消预览编辑");
        if (!compileResult?.text || compileResult.errors.length || (previewDraft !== compileResult.text && previewVerified !== previewDraft))
          throw Error("请先生成有效配置");
        await navigator.clipboard.writeText(previewDraft || compileResult.text);
        toast("配置已复制。");
        break;
      case "export-project":
        download(
          "subscription-studio-project.json",
          JSON.stringify(stripSecrets(project), null, 2),
          "application/json",
        );
        toast("普通项目备份已导出，敏感信息已排除。");
        break;
      case "export-encrypted":
        modal(
          "加密导出工作台",
          '<label class="field"><span>备份密码</span><input id="backup-pass" type="password" autocomplete="new-password" placeholder="至少 12 个字符"></label><label class="field"><span>再次输入密码</span><input id="backup-confirm" type="password" autocomplete="new-password"></label><p class="sensitive">浏览器使用 PBKDF2 和 AES-256-GCM 加密，密码不会上传；忘记密码后无法恢复。</p>',
          button("取消", "close-modal") +
            button("加密并下载", "confirm-encrypted-export", "primary"),
        );
        break;
      case "confirm-encrypted-export": {
        const password = $("#backup-pass").value;
        if (password !== $("#backup-confirm").value)
          throw Error("两次输入的密码不一致。");
        const encrypted = await encryptedBackup(password);
        $("#modal").close();
        download(
          "subscription-studio-encrypted.json",
          encrypted,
          "application/json",
        );
        toast("加密备份已生成。");
        break;
      }
      case "import-project": {
        const raw = await readUpload(".json");
        if (raw === null) break;
        const imported = JSON.parse(raw);
        if (imported.format === "subscription-studio-encrypted") {
          pendingImport = imported;
          modal(
            "解密项目备份",
            '<label class="field"><span>备份密码</span><input id="restore-pass" type="password" autocomplete="current-password"></label>',
            button("取消", "cancel-encrypted-import") +
              button("解密并导入", "confirm-encrypted-import", "primary"),
          );
          break;
        }
        project = validateProject(imported);
        page = "templates";
        compileResult = null;
        save();
        render();
        toast("普通备份已导入。订阅和客户端凭据仍需重新填入。");
        break;
      }
      case "cancel-encrypted-import":
        pendingImport = null;
        $("#modal").close();
        break;
      case "confirm-encrypted-import": {
        const data = await decryptBackup(
          pendingImport,
          $("#restore-pass").value,
        );
        project = validateProject(data);
        pendingImport = null;
        $("#modal").close();
        page = "templates";
        compileResult = null;
        save();
        render();
        toast("加密备份已解密并导入。");
        break;
      }
    }
  } catch (e) {
    toast(e.message);
  }
}
function downloadConfig() {
  if (previewEditMode) throw Error("请先保存或取消预览编辑");
  if (!compileResult?.text || compileResult.errors.length || (previewDraft !== compileResult.text && previewVerified !== previewDraft))
    throw Error("请先生成有效配置");
  download(
    project.client + "-" + compileResult.mode + "." + compileResult.extension,
    previewDraft || compileResult.text,
    compileResult.extension === "json" ? "application/json" : "text/plain",
  );
}
const studioApp = createApp({
  setup() {
    onUpdated(() => {
      collapseEntryEditors();
      bindCodeEditors();
      bindDrag();
      renderInspector();
    });
    return () => h(
      "div",
      {
        key: viewVersion.value,
        onClick: handleClick,
        onInput: handleInput,
        onChange: handleChange,
        onKeydown: handleEditorKeydown,
      },
      markupNodes(viewMarkup.value),
    );
  },
});
studioApp.mount("#app");
for (const eventName of ["click", "input", "change"]) {
  $("#modal").addEventListener(eventName, {
    click: handleClick,
    input: handleInput,
    change: handleChange,
  }[eventName]);
}
render();
function repositoryFolders() {
  const repo = REPOS.find((r) => r.id === repoId),
    root = repo.prefix.replace(/\/$/, ""),
    parent = repoFolder.split("/").slice(0, -1).join("/");
  return (
    (repoFolder !== root
      ? button(
          "↑ 上级目录",
          "repo-folder",
          "small",
          'data-folder="' + esc(parent || "/") + '"',
        )
      : "") +
    (["meta", "sing"].includes(repoId)
      ? [
          "geo/geosite",
          "geo/geoip",
          "geo-lite/geosite",
          "geo-lite/geoip",
          "asn",
        ]
          .map((f) =>
            button(f, "repo-folder", "small", 'data-folder="' + f + '"'),
          )
          .join("")
      : "") +
    repoFolders
      .map((f) =>
        button(
          "▸ " + esc(f.name),
          "repo-folder",
          "small",
          'data-folder="' + esc(f.path) + '"',
        ),
      )
      .join("")
  );
}
