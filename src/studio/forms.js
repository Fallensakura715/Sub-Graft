import { cfg as getConfig, esc, icon } from "./helpers.js";
import {
  CLIENTS,
  uid,
  entryStateKey,
  isEntryEnabled,
  ruleTypeLabel,
} from "../shared/model.js";

export function createForms({ state, session: sessionFeature }) {
  const cfg = () => getConfig(state.project);

  const entryKey = (kind, id) => state.project.client + ":" + kind + ":" + id;

  const button = (label, action, cls = "", attrs = "") =>
    /(?:-up|-down)$/.test(action)
      ? ""
      : '<button type="button" class="' +
        cls + (/^(delete|remove)-/.test(action) ? " row-delete danger" : "") +
        '" data-action="' +
        action +
        '" ' +
        attrs + (/^(delete|remove)-/.test(action)
          ? ' title="删除"' + (attrs.includes("aria-label=") ? "" : ' aria-label="删除条目"')
          : "") +
        ">" +
        (/^(delete|remove)-/.test(action) ? icon("trash") : label) +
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

  const addPositionKey = (zone) => state.project.client + ":" + zone;

  function addPosition(zone, count, fallback = count) {
    const stored = state.addRowPositions.get(addPositionKey(zone));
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
    return (
      '<div class="entry-add-control"' +
      zoneAttrs +
      ">" +
      button(
        icon("plus") + "<span>在此添加</span>",
        action,
        "entry-add-row",
        attrs + indexAttr,
      ) +
      (choice
        ? '<div class="entry-type-picker" role="group" aria-label="添加类型">' +
          [
            ["standard", choice[0]],
            ["custom", "自定义配置"],
            ["import", "导入片段"],
          ]
            .map(
              ([type, label]) =>
                '<button type="button" class="entry-type-option" data-entry-type="' +
                type +
                '" data-add-action="' +
                action +
                '" data-extension-key="' +
                choice[1] +
                '" aria-pressed="' +
                (type === "standard") +
                '">' +
                esc(label) +
                "</button>",
            )
            .join("") +
          "</div>"
        : "") +
      "</div>"
    );
  };

  const sortHandle = () => "";

  const dnsTextServerKind = (path) => "dns.textServers:" + path;

  function dnsTextServerValues(path) {
    const value = path.split(".").reduce((node, part) => node?.[part], cfg());
    return String(value || "")
      .split(/[\r\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function setDnsTextServerValues(path, values) {
    const separator = ["loon", "shadowrocket"].includes(state.project.client)
      ? ", "
      : "\n";
    sessionFeature.setPath(cfg(), path, values.filter(Boolean).join(separator));
  }

  function dnsTextServerList(path, label) {
    const kind = dnsTextServerKind(path);
    const items = dnsTextServerValues(path);
    if (
      state.pendingDnsServer?.client === state.project.client &&
      state.pendingDnsServer.path === path
    )
      items.splice(
        Math.max(
          0,
          Math.min(items.length, state.pendingDnsServer.index ?? items.length),
        ),
        0,
        "",
      );
    const rows = items.map(
      (value, index) =>
        '<div class="server-card dns-text-server" data-sort-zone="' +
        kind +
        '" data-sort-index="' +
        index +
        '" data-entry-item="' +
        esc(value) +
        '"><div class="row between server-title">' +
        sortHandle(kind, index, " DNS 服务器") +
        "<h3>" +
        esc(value || "新 DNS 服务器") +
        '</h3><div class="row">' +
        button(
          "↑",
          "dns-row-up",
          "order-btn",
          'data-kind="' +
            kind +
            '" data-index="' +
            index +
            '" aria-label="上移 DNS 服务器" ' +
            (index === 0 || !value ? "disabled" : ""),
        ) +
        button(
          "↓",
          "dns-row-down",
          "order-btn",
          'data-kind="' +
            kind +
            '" data-index="' +
            index +
            '" aria-label="下移 DNS 服务器" ' +
            (index === items.length - 1 || !value ? "disabled" : ""),
        ) +
        button(
          "删除",
          "delete-dns-text-server",
          "small ghost danger",
          'data-path="' + path + '" data-index="' + index + '"',
        ) +
        '</div></div><label class="field"><span>服务器地址</span><input data-dns-text-server-index="' +
        index +
        '" data-dns-path="' +
        path +
        '" value="' +
        esc(value) +
        '" placeholder="例如 https://1.1.1.1/dns-query"></label></div>',
    );
    return (
      '<div class="field wide"><span>' +
      esc(label) +
      '</span><div class="dns-text-server-list">' +
      rowsWithAddEntry(
        "add-dns-text-server",
        'data-path="' + path + '"',
        kind,
        rows,
        0,
      ) +
      "</div></div>"
    );
  }

  function uiEntryOrder(key) {
    return state.project.uiOrder[state.project.client][key];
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

  const policies = () => [
    ...cfg().groups.map((g) => g.name),
    "DIRECT",
    "REJECT",
  ];

  function codeEditor(text, format, scope, attrs = "", rows = 8) {
    if (format === "preview")
      format =
        CLIENTS[state.project.client].ext === "yaml"
          ? "yaml"
          : CLIENTS[state.project.client].ext;
    const previewLocked =
        (scope === "preview" && !state.previewEditMode) ||
        (scope === "section-preview" && !state.sectionEditMode),
      previewScope = scope === "preview";
    const lineCount = String(text || "").split(/\r?\n/).length;
    return (
      '<div class="code-editor-wrap"><div class="editor-surface"><div class="editor-gutter" data-editor-gutter aria-hidden="true">' +
      Array.from(
        { length: lineCount },
        (_, index) => "<span>" + (index + 1) + "</span>",
      ).join("") +
      '</div><textarea class="code-editor' +
      (previewScope ? " preview-editor" : "") +
      '" data-code-editor data-format="' +
      format +
      '" data-editor-scope="' +
      scope +
      '" aria-label="' +
      format.toUpperCase() +
      ' 配置编辑器" rows="' +
      rows +
      '" wrap="off" spellcheck="false" ' +
      (previewLocked ? "readonly " : "") +
      attrs +
      ">" +
      esc(text) +
      "</textarea>" +
      (previewLocked
        ? ""
        : '<div class="editor-completions" data-editor-completions role="listbox" hidden></div>') +
      "</div>" +
      (previewLocked
        ? ""
        : '<div class="editor-actions"><span class="editor-status" data-editor-status>自动检查</span></div><div class="editor-diagnostics" data-editor-diagnostics hidden></div>') +
      "</div>"
    );
  }

  const newConfigFragment = (values = "", name = "自定义配置") => ({
    id: uid(),
    name,
    values,
  });

  const ruleSwitchControl = (path, value) =>
    '<label class="rule-switch" title="启用规则"><input type="checkbox" role="switch" data-bind="' +
    path +
    '" aria-label="启用规则" ' +
    (value ? "checked" : "") +
    '><span aria-hidden="true"></span></label>';

  const entrySwitchControl = (kind, item, index) =>
    '<label class="rule-switch" title="启用条目"><input type="checkbox" role="switch" data-entry-enable="' +
    esc(entryStateKey(kind, item, index)) +
    '" aria-label="启用条目" ' +
    (isEntryEnabled(cfg(), kind, item, index) ? "checked" : "") +
    '><span aria-hidden="true"></span></label>';

  function firstLine(value) {
    return (
      String(value ?? "")
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) || ""
    );
  }

  function ruleDisplayName(item, kind = "rules") {
    const name = String(item.name ?? "").trim();
    if (name) return name;
    if (kind === "dns.policies")
      return firstLine(item.domains) || firstLine(item.servers) || "未指定域名";
    if (kind === "dns.rules") {
      if (item.type === "custom")
        return firstLine(item.values) || "自定义 DNS 规则";
      return item.type || firstLine(item.values) || "DNS 规则";
    }
    if (item.type === "ruleset") {
      const source = item.sources?.find((file) => file.name || file.path);
      return source?.name || source?.path || "规则集";
    }
    if (item.type === "custom") return firstLine(item.values) || "自定义配置";
    return item.type
      ? ruleTypeLabel(item.type, state.project.client)
      : firstLine(item.values) || "分流规则";
  }

  function configFragmentCard(
    item,
    {
      cardClass = "server-card",
      attrs,
      stateKey,
      nameAttrs,
      editorAttrs,
      scope = "fragment",
      controls,
      extra = "",
      barControl = "",
      actionsWidth = 64,
      summaryName = null,
    },
  ) {
    const format =
      state.project.client === "mihomo"
        ? "yaml"
        : state.project.client === "singbox"
          ? "json"
          : "conf";
    const displayName =
      summaryName ??
      (String(item.name ?? "").trim() ||
        firstLine(item.values) ||
        "自定义配置");
    return (
      '<article class="' +
      cardClass +
      ' entry-card custom-entry-card" data-actions-width="' +
      actionsWidth +
      '" ' +
      attrs +
      '><details class="custom-config" data-entry-key="' +
      stateKey +
      '" ' +
      (state.expandedEntries.has(stateKey) ? "open" : "") +
      '><summary><span class="entry-name">' +
      esc(displayName) +
      '</span></summary><div class="entry-editor"><label class="field"><span>条目名称</span><input ' +
      nameAttrs +
      ' value="' +
      esc(item.name ?? "") +
      '"></label>' +
      extra +
      '<label class="field"><span>配置片段</span>' +
      codeEditor(item.values, format, scope, editorAttrs, 6) +
      '</label></div></details><div class="entry-controls">' +
      barControl +
      controls +
      "</div></article>"
    );
  }

  function nativeExtensionPanel(key, title) {
    const c = cfg(),
      items = c.nativeExtensionEntries?.[key] || [],
      cards = items
        .map((item, index) =>
          configFragmentCard(item, {
            attrs:
              'data-sort-zone="extensions:' +
              key +
              '" data-sort-index="' +
              index +
              '" data-item-id="' +
              esc(item.id) +
              '"',
            stateKey: entryKey("extensions:" + key, item.id),
            nameAttrs:
              'data-extension-name data-extension-key="' +
              key +
              '" data-extension-id="' +
              esc(item.id) +
              '"',
            editorAttrs:
              'data-extension-key="' +
              key +
              '" data-extension-id="' +
              esc(item.id) +
              '"',
            controls: button(
              "删除",
              "delete-extension",
              "small ghost danger",
              'data-key="' + key + '" data-id="' + esc(item.id) + '"',
            ),
            barControl: entrySwitchControl("extensions:" + key, item, index),
          }),
        )
        .join("");
    return cards
      ? '<div class="inline-custom-entries" data-sort-zone-list="extensions:' +
          key +
          '" aria-label="' +
          esc(title) +
          ' 自定义配置">' +
          cards +
          "</div>"
      : "";
  }

  return {
    cfg,
    entryKey,
    button,
    addChoices,
    addPositionKey,
    addPosition,
    requestedAddIndex,
    moveToInsertionIndex,
    rowsWithAddEntry,
    addEntryRow,
    sortHandle,
    dnsTextServerKind,
    dnsTextServerValues,
    setDnsTextServerValues,
    dnsTextServerList,
    uiEntryOrder,
    options,
    field,
    toggle,
    panel,
    policies,
    codeEditor,
    newConfigFragment,
    ruleSwitchControl,
    entrySwitchControl,
    firstLine,
    ruleDisplayName,
    configFragmentCard,
    nativeExtensionPanel,
  };
}
