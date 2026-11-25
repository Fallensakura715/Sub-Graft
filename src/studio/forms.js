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

  function splitFieldLabel(text) {
    const str = String(text ?? "");
    const match = str.match(
      /^(.*?)\s*·\s*([A-Za-z\[(][A-Za-z0-9._\-\s&/()\[\]]*?)(（[^）]*）)?$/,
    );
    if (
      !match ||
      !match[1].trim() ||
      !/[A-Za-z]/.test(match[2]) ||
      (!/[一-鿿]/.test(match[1] + (match[3] || "")) && !/^[a-z\[]/.test(match[2]))
    )
      return null;
    return {
      main: match[1].trim(),
      key: match[2].trim(),
      tail: match[3] || "",
    };
  }

  function formatLabel(text) {
    const parts = splitFieldLabel(text);
    if (!parts) return esc(text);
    return (
      esc(parts.main + parts.tail) +
      ' <span class="label-key">' +
      esc(parts.key) +
      "</span>"
    );
  }

  function plainLabel(text) {
    const parts = splitFieldLabel(text);
    if (!parts) return String(text ?? "");
    return parts.main + parts.tail + " " + parts.key;
  }

  const entryKey = (kind, id) => state.project.client + ":" + kind + ":" + id;
  const currentTab = (group, fallback) =>
    state.workspaceTabs.get(entryKey("tabs", group)) ?? fallback;

  const tabs = (group, label, choices, active, actions = "") =>
    '<div class="workspace-tabs" data-view-key="' +
    esc(group + ":" + active) +
    '"><div class="tabs" data-tab-group="' +
    esc(state.project.client + ":" + group) +
    '" role="group" aria-label="' +
    esc(label) +
    '"><span class="tabs-indicator" aria-hidden="true"></span>' +
    choices
      .map(([id, title]) =>
        button(
          formatLabel(title),
          "workspace-tab",
          "tab" + (active === id ? " active" : ""),
          'data-key="tab:' +
            esc(group + ":" + id) +
            '" data-group="' +
            esc(group) +
            '" data-tab="' +
            esc(id) +
            '" aria-pressed="' +
            (active === id) +
            '"',
        ),
      )
      .join("") +
    "</div>" +
    (actions ? '<div class="workspace-tab-actions">' + actions + "</div>" : "") +
    "</div>";

  const button = (label, action, cls = "", attrs = "") => {
    const isDelete = /^(delete|remove)-/.test(action);
    return (
      '<button type="button" class="' +
      cls +
      (isDelete ? " row-delete danger" : "") +
      '" data-action="' +
      action +
      '" ' +
      attrs +
      (isDelete
        ? ' title="删除"' +
          (attrs.includes("aria-label=") ? "" : ' aria-label="删除条目"')
        : "") +
      ">" +
      (action === "remove-source"
        ? icon("close")
        : isDelete
          ? icon("trash")
          : label) +
      "</button>"
    );
  };

  const addChoices = {
    "add-dns-rule": ["DNS 规则", "dns"],
    "open-add-inbound": ["入站", "inbounds"],
    "open-add-listener": ["监听入站", "inbounds"],
    "open-add-xray-inbound": ["扩展入站", "inbounds"],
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
    const menuId = "add-options-" + encodeURIComponent(zone || action);
    return (
      '<div class="entry-add-control' +
      (choice ? " has-add-options" : "") +
      '"' +
      zoneAttrs +
      ">" +
      button(
        icon("plus") + "<span>在此添加</span>",
        action,
        "entry-add-row",
        attrs + indexAttr + (choice ? ' aria-label="在此添加' + choice[0] + '"' : ""),
      ) +
      (choice
        ? '<button type="button" class="entry-add-options dropdown-trigger" data-dropdown="' +
          menuId +
          '" aria-haspopup="menu" aria-expanded="false" aria-label="自定义或导入片段" title="自定义或导入片段">' +
          icon("code") +
          "<span>片段</span>" +
          icon("chevron") +
          '</button><div id="' +
          menuId +
          '" class="popover studio-dropdown" popover="auto" role="menu">' +
          [
            ["custom", "code", "自定义配置片段"],
            ["import", "upload", "从文件导入片段…"],
          ]
            .map(([type, glyph, label]) =>
              button(
                icon(glyph) + "<span>" + label + "</span>",
                action,
                "menu-option",
                'role="menuitem" data-entry-type="' +
                  type +
                  '" data-extension-key="' +
                  choice[1] +
                  '"' +
                  indexAttr,
              ),
            )
            .join("") +
          "</div>"
        : "") +
      "</div>"
    );
  };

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

  function entryCard({
    kind,
    id,
    name,
    nameBadge = "",
    preview = "",
    editor,
    controls = "",
    barControl = "",
    cardClass = "server-card",
    attrs = "",
    disabled = false,
    actionsWidth = 80,
  }) {
    const stateKey = entryKey(kind, id);
    return (
      '<article class="' +
      cardClass +
      " entry-card" +
      (disabled ? " entry-disabled" : "") +
      '" data-actions-width="' +
      actionsWidth +
      '" ' +
      attrs +
      '><details data-entry-key="' +
      esc(stateKey) +
      '"' +
      (state.expandedEntries.has(stateKey) ? " open" : "") +
      '><summary><span class="entry-chevron" aria-hidden="true">' +
      icon("arrow") +
      '</span><span class="entry-name">' +
      esc(name) +
      "</span>" +
      (nameBadge ? '<span class="entry-count-badge">' + esc(nameBadge) + "</span>" : "") +
      (preview ? '<span class="entry-preview">' + esc(preview) + "</span>" : "") +
      '</summary><div class="entry-editor">' +
      editor +
      '</div></details><div class="entry-controls">' +
      barControl +
      controls +
      "</div></article>"
    );
  }

  function dnsTextServerList(path, label, { hideLabel = false } = {}) {
    const kind = dnsTextServerKind(path);
    const items = dnsTextServerValues(path);
    const pendingIndex =
      state.pendingDnsServer?.client === state.project.client &&
      state.pendingDnsServer.path === path
        ? Math.max(0, Math.min(items.length, state.pendingDnsServer.index ?? items.length))
        : null;
    if (pendingIndex !== null) items.splice(pendingIndex, 0, "");
    const rawValues = dnsTextServerValues(path);
    const rows = items.map((value, index) => {
      const entryIndex = value ? rawValues.indexOf(value) : index;
      const enabled = value ? isEntryEnabled(cfg(), kind, value, entryIndex) : true;
      return entryCard({
        kind,
        id: value || index,
        name: value || "新 DNS 服务器",
        preview: value ? "" : "填写解析器地址",
        cardClass: "server-card dns-text-server",
        attrs:
          'data-motion-key="dns-text:' +
          esc(path + ":" + (value || "pending-" + index)) +
          '" data-sort-zone="' +
          esc(kind) +
          '" data-sort-index="' +
          index +
          '" data-entry-item="' +
          esc(value) +
          '"',
        disabled: !enabled,
        actionsWidth: value ? 80 : 44,
        barControl: value ? entrySwitchControl(kind, value, entryIndex) : "",
        controls: button(
          "删除",
          "delete-dns-text-server",
          "small ghost danger",
          'data-path="' + esc(path) + '" data-index="' + index + '"',
        ),
        editor:
          '<label class="field"><span>服务器地址</span><input data-dns-text-server-index="' +
          index +
          '" data-dns-path="' +
          esc(path) +
          '" value="' +
          esc(value) +
          '" placeholder="例如 https://1.1.1.1/dns-query"></label>',
      });
    });
    return (
      '<div class="field wide">' +
      (hideLabel ? "" : "<span>" + esc(label) + "</span>") +
      '<div class="dns-text-server-list" aria-label="' +
      esc(label) +
      '">' +
      rowsWithAddEntry(
        "add-dns-text-server",
        'data-path="' + esc(path) + '"',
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

  const selectWrap = (selectHtml) =>
    '<span class="select-wrap" data-key="select-wrap">' + selectHtml + "</span>";

  const choiceSlider = (
    path,
    value,
    choiceOptions,
    { rerender = false, label = "", compact = false, omitValue } = {},
  ) => {
    const effective = value === "" || value === undefined || value === null ? (omitValue ?? "") : value;
    const omitAttr = omitValue !== undefined ? ' data-omit-value="' + esc(omitValue) + '"' : "";
    return (
      '<div class="choice-group' +
      (compact ? " choice-compact" : "") +
      '" data-choice-key="' +
      esc(state.project.client + ":" + path) +
      '"' +
      (label ? ' role="radiogroup" aria-label="' + esc(plainLabel(label)) + '"' : "") +
      '><span class="choice-indicator" aria-hidden="true"></span>' +
      choiceOptions
        .map((item) => {
          const [option, text] = Array.isArray(item) ? item : [item, item];
          const checked = String(effective ?? "") === String(option);
          return (
            '<label class="choice-option"><input type="radio" name="' +
            esc(path) +
            '" data-bind="' +
            esc(path) +
            '" value="' +
            esc(option) +
            '"' +
            omitAttr +
            (checked ? " checked" : "") +
            (rerender ? " data-rerender" : "") +
            '><span class="choice-pill">' +
            formatLabel(text) +
            "</span></label>"
          );
        })
        .join("") +
      "</div>"
    );
  };

  const field = (label, path, value, extra = {}) => {
    const effective =
      extra.omitValue !== undefined && (value === "" || value === undefined || value === null)
        ? extra.omitValue
        : value;
    const omitAttr =
      extra.omitValue !== undefined ? ' data-omit-value="' + esc(extra.omitValue) + '"' : "";
    if (
      extra.options &&
      !extra.dropdown &&
      extra.options.length >= 2 &&
      extra.options.length <= 5
    ) {
      const labelId = "cf-" + path.replace(/[^a-zA-Z0-9_-]/g, "_");
      const isInline = Boolean(extra.inline);
      const isWide = extra.wide ?? isInline;
      return (
        '<div class="field choice-field' +
        (isInline ? " choice-inline" : "") +
        (isWide ? " wide" : "") +
        '" role="radiogroup" aria-labelledby="' +
        labelId +
        '"><span class="field-label" id="' +
        labelId +
        '">' +
        formatLabel(label) +
        (extra.default ? '<b class="value-default">预填</b>' : "") +
        "</span>" +
        choiceSlider(path, value, extra.options, {
          rerender: extra.rerender,
          omitValue: extra.omitValue,
        }) +
        (extra.help ? "<small>" + esc(extra.help) + "</small>" : "") +
        "</div>"
      );
    }
    return (
      '<label class="field ' +
      (extra.wide ? "wide" : "") +
      '"><span>' +
      formatLabel(label) +
      (extra.default ? '<b class="value-default">预填</b>' : "") +
      "</span>" +
      (extra.options
        ? selectWrap(
            '<select data-bind="' +
              path +
              '"' +
              omitAttr +
              " " +
              (extra.rerender ? "data-rerender" : "") +
              ">" +
              options(extra.options, effective) +
              "</select>",
          )
        : extra.area
          ? '<textarea data-bind="' +
            path +
            '" rows="' +
            (extra.rows || 3) +
            '" ' +
            (extra.sensitive ? "data-sensitive" : "") +
            (extra.placeholder
              ? ' placeholder="' + esc(extra.placeholder) + '"'
              : "") +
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
      "</label>"
    );
  };

  const disclosure = (key, title, body) => {
    const stateKey = entryKey("more", key);
    return (
      '<details class="more-options" data-disclosure-key="' +
      esc(stateKey) +
      '"' +
      (state.expandedEntries.has(stateKey) ? " open" : "") +
      '><summary><span>' +
      formatLabel(title) +
      '</span></summary><div class="more-options-body">' +
      body +
      "</div></details>"
    );
  };

  const panelSwitch = (label, path, value, { invert = false } = {}) =>
    '<label class="rule-switch" title="' +
    esc(plainLabel(label)) +
    '"><input type="checkbox" role="switch" data-bind="' +
    esc(path) +
    '" data-rerender' +
    (invert ? " data-invert" : "") +
    " " +
    ((invert ? !value : value) ? "checked" : "") +
    ' aria-label="' +
    esc(plainLabel(label)) +
    '"><span aria-hidden="true"></span></label>';

  const toggle = (label, path, value, help = "", { invert = false } = {}) =>
    '<div class="toggle-row"><div><h3>' +
    formatLabel(label) +
    "</h3>" +
    (help ? '<p class="section-note">' + esc(help) + "</p>" : "") +
    "</div>" +
    panelSwitch(label, path, value, { invert }) +
    "</div>";

  const panel = (title, body, action = "", { rawTitle = false } = {}) =>
    '<section class="panel"><div class="panel-head' +
    (body ? "" : " panel-head-only") +
    '"><h2>' +
    (rawTitle ? esc(title) : formatLabel(title)) +
    "</h2>" +
    action +
    "</div>" +
    (body ? '<div class="panel-body">' + body + "</div>" : "") +
    "</section>";

  const policies = () => {
    const c = cfg();
    if (state.project.client === "xray") {
      return [
        ...new Set([
          "PROXY",
          ...(c.balancers || []).map((b) => b.tag).filter(Boolean),
          ...(c.nodes || []).map((n) => n.tag).filter(Boolean),
          "DIRECT",
          "REJECT",
          ...(c.inbound?.dnsInbound ? ["dns-out"] : []),
        ]),
      ];
    }
    return [...c.groups.map((g) => g.name), "DIRECT", "REJECT"];
  };

  function codeEditor(text, format, scope, attrs = "", rows = 8) {
    if (format === "preview")
      format =
        CLIENTS[state.project.client].ext === "yaml"
          ? "yaml"
          : CLIENTS[state.project.client].ext;
    const previewLocked =
        (scope === "preview" && !state.previewEditMode) ||
        (scope === "section-preview" && !state.sectionEditMode) ||
        scope === "conversion-preview",
      previewScope = scope === "preview";
    const lineCount = String(text || "").split(/\r?\n/).length;
    const gutterDigits = Math.min(6, Math.max(2, String(lineCount).length));
    return (
      '<div class="code-editor-wrap"><div class="editor-surface"><div class="editor-gutter" data-editor-gutter data-digits="' +
      gutterDigits +
      '" aria-hidden="true">' +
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
        : '<div class="editor-actions"><span class="editor-status" data-editor-status data-state="idle" role="status">自动检查</span>' +
          button(
            icon("arrow") + "<span>定位</span>",
            "focus-editor-diagnostic",
            "ghost editor-jump",
            'hidden title="定位错误" aria-label="定位错误"',
          ) +
          "</div>") +
      "</div>"
    );
  }

  const newConfigFragment = (values = "", name = "") => ({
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
      return firstLine(item.values) || item.type || "DNS 规则";
    }
    if (item.type === "ruleset") {
      const source = item.sources?.[0];
      return source?.name || source?.tag || source?.path || source?.url || "规则集";
    }
    if (item.type === "custom") return firstLine(item.values) || "自定义配置";
    const native = item.nativeRule;
    return (
      firstLine(item.values) ||
      firstLine(
        native?.value ||
          native?.protocol ||
          native?.clash_mode ||
          native?.network ||
          native?.raw,
      ) ||
      (native?.ip_is_private
        ? "私有 IP"
        : item.type
          ? ruleTypeLabel(item.type, state.project.client)
          : "分流规则")
    );
  }

  const fragmentDisplayName = (item) =>
    String(item?.name ?? "").trim() ||
    firstLine(
      String(item?.values ?? "")
        .split(/\r?\n/)
        .filter((line) => !/^\s*(?:\[[^\]]+\]\s*$|[#;])/.test(line))
        .join("\n"),
    ) ||
    firstLine(item?.values) ||
    "自定义配置";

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
      actionsWidth = 80,
      summaryName = null,
      disabled = false,
    },
  ) {
    const format = CLIENTS[state.project.client].ext;
    const displayName = summaryName ?? fragmentDisplayName(item);
    return (
      '<article class="' +
      cardClass +
      " entry-card custom-entry-card" +
      (disabled ? " entry-disabled" : "") +
      '" data-actions-width="' +
      actionsWidth +
      '" ' +
      attrs +
      '><details class="custom-config" data-entry-key="' +
      esc(stateKey) +
      '" ' +
      (state.expandedEntries.has(stateKey) ? "open" : "") +
      '><summary><span class="entry-chevron" aria-hidden="true">' +
      icon("arrow") +
      '</span><span class="entry-name">' +
      esc(displayName) +
      '</span></summary><div class="entry-editor"><label class="field"><span>条目名称（选填）</span><input ' +
      nameAttrs +
      ' value="' +
      esc(item.name ?? "") +
      '"></label>' +
      extra +
      '<label class="field"><span>配置片段</span>' +
      codeEditor(item.values, format, scope, editorAttrs, 4) +
      '</label></div></details><div class="entry-controls">' +
      barControl +
      controls +
      "</div></article>"
    );
  }

  function nativeExtensionPanel(key, title, include = () => true) {
    const c = cfg(),
      items = c.nativeExtensionEntries?.[key] || [],
      cards = items
        .map((item, index) => {
          if (!include(item)) return "";
          const enabled = isEntryEnabled(c, "extensions:" + key, item, index);
          return configFragmentCard(item, {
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
            disabled: !enabled,
            controls: button(
              "删除",
              "delete-extension",
              "small ghost danger",
              'data-key="' + key + '" data-id="' + esc(item.id) + '"',
            ),
            barControl: entrySwitchControl("extensions:" + key, item, index),
          });
        })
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
    formatLabel,
    plainLabel,
    entryKey,
    currentTab,
    tabs,
    button,
    addChoices,
    addPositionKey,
    addPosition,
    requestedAddIndex,
    moveToInsertionIndex,
    rowsWithAddEntry,
    addEntryRow,
    dnsTextServerKind,
    dnsTextServerValues,
    setDnsTextServerValues,
    dnsTextServerList,
    entryCard,
    uiEntryOrder,
    options,
    selectWrap,
    choiceSlider,
    field,
    disclosure,
    panelSwitch,
    toggle,
    panel,
    policies,
    codeEditor,
    newConfigFragment,
    ruleSwitchControl,
    entrySwitchControl,
    firstLine,
    ruleDisplayName,
    fragmentDisplayName,
    configFragmentCard,
    nativeExtensionPanel,
  };
}
