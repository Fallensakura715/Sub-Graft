import { $ } from "./helpers.js";

const completionFields = {
  root: [
    "log",
    "dns",
    "ntp",
    "certificate",
    "tls",
    "inbounds",
    "outbounds",
    "route",
    "experimental",
  ],
  "node-import": [
    "type",
    "tag",
    "name",
    "server",
    "server_port",
    "port",
    "method",
    "password",
    "uuid",
    "tls",
    "transport",
    "network",
    "alterId",
    "cipher",
  ],
  dns: [
    "servers",
    "rules",
    "final",
    "strategy",
    "independent_cache",
    "reverse_mapping",
    "disable_expire",
    "fakeip",
  ],
  route: [
    "rules",
    "rule_set",
    "final",
    "auto_detect_interface",
    "default_domain_resolver",
    "rule_set_download_detour",
  ],
  rules: [
    "domain",
    "domain_suffix",
    "domain_keyword",
    "ip_cidr",
    "port",
    "network",
    "protocol",
    "rule_set",
    "action",
    "outbound",
    "server",
    "invert",
  ],
  inbounds: [
    "type",
    "tag",
    "listen",
    "listen_port",
    "address",
    "auto_route",
    "strict_route",
    "stack",
    "mtu",
    "sniff",
    "sniff_override_destination",
    "tls",
  ],
  outbounds: [
    "type",
    "tag",
    "server",
    "server_port",
    "detour",
    "domain_resolver",
    "bind_interface",
    "bind_address",
    "tls",
    "interrupt_exist_connections",
  ],
};

function editorContext(text, position) {
  const stack = [];
  let pendingKey = null;
  for (let index = 0; index < position; index++) {
    const character = text[index];
    if (character === '"') {
      let end = index + 1;
      let escaped = false;
      for (; end < position; end++) {
        if (escaped) escaped = false;
        else if (text[end] === "\\") escaped = true;
        else if (text[end] === '"') break;
      }
      if (end < position) {
        let next = end + 1;
        while (/\s/.test(text[next] || "") && next < position) next++;
        pendingKey = text[next] === ":" ? text.slice(index + 1, end) : null;
        index = end;
        continue;
      }
    }
    if (character === "{" || character === "[") {
      stack.push(pendingKey);
      pendingKey = null;
    } else if (character === "}" || character === "]") {
      stack.pop();
      pendingKey = null;
    } else if (character === ",") pendingKey = null;
    else if (!/\s|:/.test(character)) pendingKey = null;
  }
  return stack.filter(Boolean).at(-1) || "root";
}

function editorCompletionRange(editor) {
  const text = editor.value;
  const position = editor.selectionStart;
  const before = text.slice(0, position);
  const boundary = Math.max(before.lastIndexOf("{"), before.lastIndexOf(","));
  const segment = before.slice(boundary + 1);
  const spaces = segment.match(/^\s*/)[0].length;
  const key = segment.slice(spaces);
  if (key.includes(":")) return null;
  if (key.startsWith('"'))
    return { start: boundary + 1 + spaces, end: position, quoted: true };
  if (/^[\w-]*$/.test(key))
    return { start: boundary + 1 + spaces, end: position, quoted: false };
  return null;
}

function editorDiagnostic(message, text) {
  const yaml = message.match(/line\s+(\d+),?\s+column\s+(\d+)/i);
  const json = message.match(
    /position\s+(\d+)(?:\s+\(line\s+(\d+)\s+column\s+(\d+)\))?/i,
  );
  const conf = message.match(/第\s*(\d+)\s*行/);
  let line = yaml
    ? Number(yaml[1])
    : json?.[2]
      ? Number(json[2])
      : conf
        ? Number(conf[1])
        : 0;
  let column = yaml ? Number(yaml[2]) : json?.[3] ? Number(json[3]) : 0;
  let rawOffset = json ? Number(json[1]) : null;
  if (json && !line) {
    const prefix = text.slice(0, rawOffset).split(/\r?\n/);
    line = prefix.length;
    column = prefix.at(-1).length + 1;
  }
  if (!line && /unexpected end of json|unterminated/i.test(message))
    rawOffset = text.length;
  if (!line && rawOffset === null) {
    const token = message.match(/unexpected token ['"](.+?)['"]/i)?.[1];
    if (token) rawOffset = text.indexOf(token);
  }
  if (!line && rawOffset === null) {
    const field = message.match(/此部分不包含配置字段：(.+)/)?.[1]?.trim();
    if (field)
      rawOffset =
        ['"' + field + '"', field + ":", "[" + field + "]"]
          .map((key) => text.indexOf(key))
          .find((position) => position >= 0) ?? null;
  }
  if (!line && rawOffset !== null && rawOffset >= 0) {
    const prefix = text.slice(0, rawOffset).split(/\r?\n/);
    line = prefix.length;
    column = prefix.at(-1).length + 1;
  }
  const parts = text.split(/\r?\n/);
  const offset = line
    ? parts.slice(0, line - 1).reduce((sum, part) => sum + part.length + 1, 0) +
      Math.max(0, column - 1)
    : 0;
  return { message, line, column, offset };
}

export function createEditorTools({
  getProject,
  getConfig,
  getCompileMode,
  getSection,
  api,
  clone,
  esc,
  setPreviewVerified,
}) {
  const validationTimers = new WeakMap();

  function updateEditorGutter(editor) {
    const gutter = editor
      .closest(".editor-surface")
      ?.querySelector("[data-editor-gutter]");
    if (!gutter) return;
    const count = editor.value.split(/\r?\n/).length;
    const errorLines = new Set(
      (editor.editorDiagnostics || [])
        .filter((item) => item.line)
        .map((item) => item.line),
    );
    gutter.innerHTML = Array.from(
      { length: count },
      (_, index) =>
        '<span class="' +
        (errorLines.has(index + 1) ? "error-line" : "") +
        '">' +
        (index + 1) +
        "</span>",
    ).join("");
    gutter.scrollTop = editor.scrollTop;
  }

  function setEditorDiagnostics(editor, errors, success = "格式有效") {
    const wrapper = editor.closest(".code-editor-wrap");
    const list = wrapper?.querySelector("[data-editor-diagnostics]");
    const status = wrapper?.querySelector("[data-editor-status]");
    editor.editorDiagnostics = errors.map((message) =>
      editorDiagnostic(message, editor.value),
    );
    editor.setAttribute("aria-invalid", String(errors.length > 0));
    if (status)
      status.textContent = errors.length
        ? editor.editorDiagnostics[0].message
        : success;
    if (list) {
      list.innerHTML = editor.editorDiagnostics
        .map(
          (item) =>
            '<button type="button" class="editor-diagnostic" data-action="focus-editor-diagnostic" data-offset="' +
            item.offset +
            '"><b>' +
            (item.line
              ? "第 " +
                item.line +
                " 行" +
                (item.column ? " · 第 " + item.column + " 列" : "")
              : "格式错误") +
            "</b><span>" +
            esc(item.message) +
            "</span></button>",
        )
        .join("");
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
      if (surface)
        surface.scrollTop = Math.max(0, (diagnostic.line - 2) * lineHeight);
    }
  }

  function openEditorCompletions(editor) {
    const menu = editor
      .closest(".code-editor-wrap")
      ?.querySelector("[data-editor-completions]");
    if (!menu || editor.readOnly || editor.dataset.format !== "json") return;
    const range = editorCompletionRange(editor);
    if (!range) {
      menu.hidden = true;
      return;
    }
    const scope = editor.dataset.editorScope;
    const context =
      scope === "node-import"
        ? "node-import"
        : scope === "dns-rule" || scope === "rule"
          ? "rules"
          : editorContext(editor.value, editor.selectionStart);
    const fields =
      completionFields[context] ||
      (context === "experimental"
        ? ["cache_file", "clash_api", "v2ray_api", "debug"]
        : completionFields.root);
    const partial = editor.value
      .slice(range.start + (range.quoted ? 1 : 0), range.end)
      .toLowerCase();
    const menuItems = fields.filter((name) =>
      name.toLowerCase().startsWith(partial),
    );
    menu.innerHTML = menuItems
      .map(
        (name, index) =>
          '<button type="button" class="completion-option" role="option" aria-selected="' +
          !index +
          '" data-action="insert-field-completion" data-field="' +
          esc(name) +
          '">' +
          name +
          "</button>",
      )
      .join("");
    menu.hidden = !menuItems.length;
    editor.dataset.completionIndex = "0";
  }

  function insertFieldCompletion(editor, name) {
    const range = editorCompletionRange(editor);
    if (!range) return;
    let end = range.end;
    if (range.quoted && editor.value[end] === '"') end++;
    const insertion =
      range.quoted || editor.dataset.format === "json"
        ? '"' + name + '": '
        : name + ": ";
    editor
      .closest(".code-editor-wrap")
      .querySelector("[data-editor-completions]").hidden = true;
    editor.focus();
    editor.setRangeText(insertion, range.start, end, "end");
    editor.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function checkEditor(editor, { compilePreview = false } = {}) {
    if (!editor) return;
    const { project } = getProject();
    const scope = editor.dataset.editorScope;
    const status = editor
      .closest(".code-editor-wrap")
      ?.querySelector("[data-editor-status]");
    const text = editor.value;
    clearTimeout(validationTimers.get(editor));
    if (status) status.textContent = "检查中…";
    const timer = setTimeout(async () => {
      if (!editor.isConnected || editor.value !== text) return;
      try {
        if (compilePreview && scope === "preview") {
          const result = await api("/api/compile", {
            client: project.client,
            config: clone(getConfig()),
            mode: getCompileMode() || "template",
            configText: text,
          });
          if (editor.value !== text || !editor.isConnected) return;
          setPreviewVerified(result.errors.length ? "" : text);
          setEditorDiagnostics(editor, result.errors, "配置有效");
        } else {
          const result = await api("/api/validate-editor", {
            client: project.client,
            scope,
            text,
            ...(scope === "section-preview" ? { section: getSection() } : {}),
          });
          if (editor.value !== text || !editor.isConnected) return;
          setEditorDiagnostics(editor, result.errors);
        }
      } catch (error) {
        if (editor.isConnected && editor.value === text)
          setEditorDiagnostics(editor, [error.message]);
      }
    }, 280);
    validationTimers.set(editor, timer);
  }

  function bindCodeEditors() {
    document.querySelectorAll("[data-code-editor]").forEach((editor) => {
      if (editor.dataset.editorBound) return;
      editor.dataset.editorBound = "true";
      editor.addEventListener("scroll", () => updateEditorGutter(editor));
      if (!editor.readOnly)
        checkEditor(editor, {
          compilePreview: editor.dataset.editorScope === "preview",
        });
    });
  }

  function handleEditorKeydown(event) {
    const editor = event.target;
    if (!editor.matches("[data-code-editor]")) return;
    const menu = editor
      .closest(".code-editor-wrap")
      ?.querySelector("[data-editor-completions]");
    if (event.ctrlKey && event.code === "Space") {
      event.preventDefault();
      openEditorCompletions(editor);
      return;
    }
    if (!menu?.hidden) {
      const items = [...menu.querySelectorAll("[data-field]")];
      let index = Number(editor.dataset.completionIndex || 0);
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        index =
          (index + (event.key === "ArrowDown" ? 1 : items.length - 1)) %
          items.length;
        editor.dataset.completionIndex = String(index);
        items.forEach((item, position) =>
          item.setAttribute("aria-selected", position === index),
        );
        return;
      }
      if (event.key === "Enter" && items.length) {
        event.preventDefault();
        insertFieldCompletion(editor, items[index].dataset.field);
        return;
      }
      if (event.key === "Escape") {
        menu.hidden = true;
        return;
      }
    }
    const pairs = { "{": "}", "[": "]", "(": ")", '"': '"' };
    const close = pairs[event.key];
    if (
      editor.readOnly ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      event.isComposing
    )
      return;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (
      event.key === "Backspace" &&
      start === end &&
      pairs[editor.value[start - 1]] &&
      pairs[editor.value[start - 1]] === editor.value[start]
    ) {
      event.preventDefault();
      editor.setRangeText("", start - 1, start + 1, "end");
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (event.key === "Tab") {
      event.preventDefault();
      editor.setRangeText("  ", start, end, "end");
      editor.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    if (
      ["}", "]", ")"].includes(event.key) &&
      editor.value[start] === event.key &&
      start === end
    ) {
      event.preventDefault();
      editor.setSelectionRange(start + 1, start + 1);
      return;
    }
    if (event.key === '"' && editor.value[start] === '"' && start === end) {
      event.preventDefault();
      editor.setSelectionRange(start + 1, start + 1);
      openEditorCompletions(editor);
      return;
    }
    if (!close) return;
    event.preventDefault();
    const selected = editor.value.slice(start, end);
    editor.setRangeText(event.key + selected + close, start, end, "end");
    if (start === end) editor.setSelectionRange(start + 1, start + 1);
    else editor.setSelectionRange(start + 1, end + 1);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    if (event.key === "{" || event.key === '"') openEditorCompletions(editor);
  }

  return {
    updateEditorGutter,
    setEditorDiagnostics,
    focusEditorError,
    openEditorCompletions,
    insertFieldCompletion,
    bindCodeEditors,
    checkEditor,
    handleEditorKeydown,
  };
}
