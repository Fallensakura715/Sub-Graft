const indentUnit = "  ";
const brackets = { "{": "}", "[": "]", "(": ")" };
const pairs = { ...brackets, '"': '"' };
const lineStartAt = (text, position) =>
  position ? text.lastIndexOf("\n", position - 1) + 1 : 0;

let completionModulePromise;
let completionFn = null;

function loadEditorCompletion() {
  if (completionFn) return Promise.resolve(completionFn);
  completionModulePromise ??= import("./editor-completion.js").then((mod) => {
    completionFn = mod.editorCompletion;
    return completionFn;
  });
  return completionModulePromise;
}

function newlineEdit(text, start, end, format) {
  const lineStart = lineStartAt(text, start);
  const before = text.slice(lineStart, start);
  const after = /^[ \t]*([}\])])/.exec(text.slice(end));
  const indent = /^[ \t]*/.exec(before)[0];
  const content = before.slice(indent.length);
  const yamlList = format === "yaml" && /^-[ \t]+/.exec(content);
  if (yamlList && content.trim() === "-") {
    const previousIndent = indent.replace(/(?: {1,2}|\t)$/, "");
    return { start: lineStart, end, text: previousIndent };
  }
  const significant = (
    format === "yaml" ? content.replace(/[ \t]+#.*$/, "") : content
  ).trimEnd();
  const close = format !== "conf" && brackets[significant.at(-1)];
  const yamlBlock =
    format === "yaml" && /^[^#]*:(?:[ \t]+[|>][+-]?)?$/.test(significant);
  let nextIndent = indent;
  if (close || yamlBlock || (yamlList && /^-\s+[\w-]+:/.test(content)))
    nextIndent += indentUnit;
  if (yamlList && yamlBlock) nextIndent += " ".repeat(yamlList[0].length);
  if (yamlList && nextIndent === indent) nextIndent += "- ";
  const newline = "\n" + nextIndent;
  return close && after?.[1] === close
    ? {
        start,
        end: end + after[0].length - 1,
        text: newline + "\n" + indent,
        cursor: start + newline.length,
      }
    : { start, end, text: newline };
}

function indentationEdit(text, start, end, outdent) {
  const first = lineStartAt(text, start);
  if (start === end && !outdent) {
    const column = text.slice(first, start).replace(/\t/g, indentUnit).length;
    return {
      start,
      end,
      text: " ".repeat(indentUnit.length - (column % indentUnit.length)),
    };
  }
  const last = lineStartAt(text, end > start ? end - 1 : end);
  const lineEnd = text.indexOf("\n", last);
  const blockEnd = lineEnd < 0 ? text.length : lineEnd;
  const lines = text.slice(first, blockEnd).split("\n");
  const changes = lines.map((line) =>
    outdent ? -(/^(?: {1,2}|\t)/.exec(line)?.[0].length || 0) : indentUnit.length,
  );
  const updated = lines.map((line, i) =>
    outdent ? line.slice(-changes[i]) : indentUnit + line,
  );
  const cursor = Math.max(first, start + changes[0]);
  const selectionEnd =
    end === start
      ? cursor
      : Math.max(
          cursor,
          end + changes.reduce((sum, change) => sum + change, 0),
        );
  return {
    start: first,
    end: blockEnd,
    text: updated.join("\n"),
    cursor,
    selectionEnd,
  };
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
    ? parts
        .slice(0, line - 1)
        .reduce((sum, part) => sum + part.length + 1, 0) +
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
  const editingCommand = new WeakSet();
  const completionCanvas = document.createElement("canvas").getContext("2d");

  function updateEditorGutter(editor) {
    const gutter = editor
      .closest(".editor-surface")
      ?.querySelector("[data-editor-gutter]");
    if (!gutter) return;
    const count = editor.value.split(/\r?\n/).length;
    gutter.dataset.digits = String(Math.min(6, Math.max(2, String(count).length)));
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
    const status = wrapper?.querySelector("[data-editor-status]");
    const jump = wrapper?.querySelector('[data-action="focus-editor-diagnostic"]');
    const invalid = errors.length > 0;
    editor.editorDiagnostics = errors.map((message) =>
      editorDiagnostic(message, editor.value),
    );
    editor.setAttribute("aria-invalid", String(invalid));
    editor.editorDiagnosticIndex = 0;
    if (status) {
      status.dataset.state = invalid ? "invalid" : "valid";
      status.textContent = diagnosticStatus(editor) || success;
      status.title = errors.join("\n");
    }
    if (jump) {
      jump.hidden = !editor.editorDiagnostics.some((item) => item.line);
      jump.title = errors.length > 1 ? "定位下一处错误" : "定位错误";
    }
    updateEditorGutter(editor);
  }

  function diagnosticStatus(editor) {
    const item = editor.editorDiagnostics?.[editor.editorDiagnosticIndex];
    if (!item) return "";
    const count = editor.editorDiagnostics.length;
    const position = item.line
      ? "第 " +
        item.line +
        " 行" +
        (item.column ? " · 第 " + item.column + " 列" : "") +
        "  "
      : "";
    return (
      (count > 1 ? editor.editorDiagnosticIndex + 1 + "/" + count + "  " : "") +
      position +
      item.message
    );
  }

  function jumpToEditorDiagnostic(editor, next = true) {
    if (!editor?.editorDiagnostics?.length) return;
    const diagnostic = editor.editorDiagnostics[editor.editorDiagnosticIndex];
    const status = editor
      .closest(".code-editor-wrap")
      ?.querySelector("[data-editor-status]");
    if (status) status.textContent = diagnosticStatus(editor);
    editor.closest(".code-editor-wrap")?.scrollIntoView({ block: "start" });
    editor.focus({ preventScroll: true });
    if (diagnostic?.offset !== undefined) {
      editor.setSelectionRange(diagnostic.offset, diagnostic.offset);
      const lineHeight = parseFloat(getComputedStyle(editor).lineHeight) || 22;
      editor.scrollTop = Math.max(0, (diagnostic.line - 2) * lineHeight);
      const surface = editor.closest(".editor-surface");
      if (surface && getComputedStyle(surface).overflowY === "auto")
        surface.scrollTop = Math.max(0, (diagnostic.line - 2) * lineHeight);
    }
    if (next)
      editor.editorDiagnosticIndex =
        (editor.editorDiagnosticIndex + 1) % editor.editorDiagnostics.length;
  }

  function focusEditorError(editor, errors) {
    if (!editor) return;
    clearTimeout(validationTimers.get(editor));
    validationTimers.delete(editor);
    setEditorDiagnostics(editor, errors);
    jumpToEditorDiagnostic(editor, false);
  }

  const completionMenu = (editor) =>
    editor.closest(".editor-surface")?.querySelector("[data-editor-completions]");

  function completionCandidates(editor, engine = completionFn) {
    if (!engine || editor.readOnly || editor.selectionStart !== editor.selectionEnd)
      return {};
    const range = engine(editor.value, editor.selectionStart, {
      format: editor.dataset.format,
      scope: editor.dataset.editorScope,
      client: getProject().project.client,
      section:
        editor.dataset.editorScope === "section-preview"
          ? getSection()
          : editor.dataset.extensionKey,
    });
    const prefix = range?.prefix.toLowerCase();
    const fields =
      typeof range?.fields === "string" ? range.fields.split(" ") : range?.fields;
    return {
      range,
      items: fields?.filter((name) => name.toLowerCase().startsWith(prefix)) || [],
    };
  }

  function positionCompletions(editor, menu) {
    const surface = menu.parentElement;
    const surfaceRect = surface.getBoundingClientRect();
    const editorRect = editor.getBoundingClientRect();
    const style = getComputedStyle(editor);
    const start = lineStartAt(editor.value, editor.selectionStart);
    const line = editor.value.slice(0, start).split("\n").length - 1;
    const lineHeight = parseFloat(style.lineHeight) || 20;
    completionCanvas.font = style.fontSize + " " + style.fontFamily;
    const column = editor.value
      .slice(start, editor.selectionStart)
      .replace(/\t/g, indentUnit);
    const x = editorRect.left - surfaceRect.left + surface.scrollLeft;
    const y = editorRect.top - surfaceRect.top + surface.scrollTop;
    const left =
      x +
      parseFloat(style.paddingLeft) +
      completionCanvas.measureText(column).width -
      editor.scrollLeft;
    const top =
      y + parseFloat(style.paddingTop) + line * lineHeight - editor.scrollTop;
    const bottom = Math.min(
      surface.clientHeight + surface.scrollTop,
      y + editor.clientHeight,
    );
    menu.style.maxHeight = "";
    const spaceBelow = bottom - top - lineHeight;
    const spaceAbove = top - surface.scrollTop;
    const above = menu.offsetHeight > spaceBelow && spaceAbove > spaceBelow;
    menu.style.maxHeight =
      Math.max(0, Math.min(220, above ? spaceAbove : spaceBelow)) + "px";
    menu.style.left =
      Math.max(
        surface.scrollLeft,
        Math.min(left, surface.scrollLeft + surface.clientWidth - menu.offsetWidth),
      ) + "px";
    menu.style.top = (above ? top - menu.offsetHeight : top + lineHeight) + "px";
    menu.dataset.placement = above ? "top" : "bottom";
  }

  function renderEditorCompletions(editor, manual, engine) {
    const menu = completionMenu(editor);
    if (!menu || !editor.isConnected) return;
    const { range, items } = completionCandidates(editor, engine);
    if (!items?.length || (!manual && !range.prefix && menu.hidden)) {
      menu.hidden = true;
      return;
    }
    menu.innerHTML = items
      .map(
        (name, index) =>
          '<button type="button" tabindex="-1" class="completion-option" role="option" aria-selected="' +
          !index +
          '" data-action="insert-field-completion" data-field="' +
          esc(name) +
          '"><span class="completion-name">' +
          esc(name) +
          "</span>" +
          (range.kinds?.[name]
            ? '<span class="completion-kind">' + esc(range.kinds[name]) + "</span>"
            : "") +
          "</button>",
      )
      .join("");
    menu.hidden = false;
    editor.dataset.completionIndex = "0";
    positionCompletions(editor, menu);
  }

  function openEditorCompletions(editor, manual = false) {
    if (completionFn) {
      renderEditorCompletions(editor, manual, completionFn);
      return;
    }
    const snapshotPos = editor.selectionStart;
    const snapshotValue = editor.value;
    void loadEditorCompletion().then((engine) => {
      if (
        editor.isConnected &&
        editor === document.activeElement &&
        editor.value === snapshotValue &&
        editor.selectionStart === snapshotPos
      ) {
        renderEditorCompletions(editor, manual, engine);
      }
    });
  }

  function insertFieldCompletion(editor, name) {
    const { range, items } = completionCandidates(editor);
    if (!items?.includes(name)) return;
    const menu = completionMenu(editor);
    if (menu) menu.hidden = true;
    replaceEditorText(editor, { ...range, text: range.insert(name) });
  }

  function replaceEditorText(
    editor,
    { start, end, text, cursor, selectionEnd = cursor },
  ) {
    if (editor.value.slice(start, end) === text) return;
    editor.focus({ preventScroll: true });
    editor.setSelectionRange(start, end);
    editingCommand.add(editor);
    try {
      if (!document.execCommand(text ? "insertText" : "delete", false, text)) {
        editor.setRangeText(text, start, end, "end");
        editor.dispatchEvent(new Event("input", { bubbles: true }));
      }
      if (cursor !== undefined) editor.setSelectionRange(cursor, selectionEnd);
    } finally {
      editingCommand.delete(editor);
    }
  }

  function handleEditorInput(editor, event) {
    editor.editorDiagnostics = [];
    updateEditorGutter(editor);
    if (editingCommand.has(editor) || event.isComposing) return;
    if (
      [
        "insertText",
        "insertCompositionText",
        "deleteContentBackward",
        "deleteContentForward",
      ].includes(event.inputType)
    ) {
      openEditorCompletions(editor);
    } else {
      const menu = completionMenu(editor);
      if (menu) menu.hidden = true;
    }
  }

  function checkEditor(editor, { compilePreview = false } = {}) {
    if (!editor || editor.readOnly) return;
    const { project } = getProject();
    const scope = editor.dataset.editorScope;
    const status = editor
      .closest(".code-editor-wrap")
      ?.querySelector("[data-editor-status]");
    const text = editor.value;
    clearTimeout(validationTimers.get(editor));
    const jump = editor
      .closest(".code-editor-wrap")
      ?.querySelector('[data-action="focus-editor-diagnostic"]');
    editor.removeAttribute("aria-invalid");
    if (jump) jump.hidden = true;
    if (status) {
      status.dataset.state = "pending";
      status.textContent = "检查中…";
      status.removeAttribute("title");
    }
    const timer = setTimeout(async () => {
      const current = () =>
        editor.isConnected &&
        editor.value === text &&
        validationTimers.get(editor) === timer;
      if (!current()) return;
      try {
        if (compilePreview && scope === "preview") {
          const result = await api("/api/compile", {
            client: project.client,
            config: clone(getConfig()),
            mode: getCompileMode() || "template",
            configText: text,
          });
          if (!current()) return;
          setPreviewVerified(result.errors.length ? "" : text);
          setEditorDiagnostics(editor, result.errors, "配置有效");
        } else {
          const result = await api("/api/validate-editor", {
            client: project.client,
            scope,
            text,
            ...(scope === "section-preview" ? { section: getSection() } : {}),
          });
          if (!current()) return;
          setEditorDiagnostics(editor, result.errors);
        }
      } catch (error) {
        if (current()) setEditorDiagnostics(editor, [error.message]);
      }
    }, 280);
    validationTimers.set(editor, timer);
  }

  function bindCodeEditors() {
    document.querySelectorAll("[data-code-editor]").forEach((editor) => {
      if (!editor.readOnly) void loadEditorCompletion();
      const menu = completionMenu(editor);
      if (menu && !menu.dataset.menuBound) {
        menu.dataset.menuBound = "true";
        menu.addEventListener("mousedown", (event) => event.preventDefault());
      }
      if (editor.dataset.editorBound) {
        updateEditorGutter(editor);
        if (!editor.readOnly && editor.dataset.wasReadOnly === "true") {
          editor.dataset.wasReadOnly = "false";
          checkEditor(editor, {
            compilePreview: editor.dataset.editorScope === "preview",
          });
        } else if (editor.readOnly) {
          editor.dataset.wasReadOnly = "true";
        }
        return;
      }
      editor.dataset.editorBound = "true";
      editor.dataset.wasReadOnly = String(editor.readOnly);
      const gutter = editor
        .closest(".editor-surface")
        ?.querySelector("[data-editor-gutter]");
      if (gutter)
        editor.addEventListener("scroll", () => {
          gutter.scrollTop = editor.scrollTop;
        });
      editor.addEventListener("blur", () => {
        const m = completionMenu(editor);
        if (m) m.hidden = true;
      });
      editor.addEventListener("pointerdown", () => {
        const m = completionMenu(editor);
        if (m) m.hidden = true;
      });
      editor.addEventListener("scroll", () => {
        const m = completionMenu(editor);
        if (m && !m.hidden) positionCompletions(editor, m);
      });
      if (!editor.readOnly)
        checkEditor(editor, {
          compilePreview: editor.dataset.editorScope === "preview",
        });
    });
  }

  function handleEditorKeydown(event) {
    const editor = event.target;
    if (
      !editor.matches("[data-code-editor]") ||
      editor.readOnly ||
      event.isComposing ||
      event.defaultPrevented
    )
      return;
    const menu = completionMenu(editor);
    if (event.ctrlKey && !event.altKey && event.code === "Space") {
      event.preventDefault();
      openEditorCompletions(editor, true);
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (menu && !menu.hidden) {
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
        const selected = items[index];
        if (selected.offsetTop < menu.scrollTop)
          menu.scrollTop = selected.offsetTop;
        else if (
          selected.offsetTop + selected.offsetHeight >
          menu.scrollTop + menu.clientHeight
        )
          menu.scrollTop =
            selected.offsetTop + selected.offsetHeight - menu.clientHeight;
        return;
      }
      if (
        !event.shiftKey &&
        ["Enter", "Tab"].includes(event.key) &&
        items[index]
      ) {
        event.preventDefault();
        insertFieldCompletion(editor, items[index].dataset.field);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        menu.hidden = true;
        return;
      }
      if (
        [
          "ArrowLeft",
          "ArrowRight",
          "Home",
          "End",
          "PageUp",
          "PageDown",
        ].includes(event.key)
      )
        menu.hidden = true;
    }
    const { value, selectionStart: start, selectionEnd: end } = editor;
    const { key } = event;
    if (key === "Tab" || key === "Enter") {
      event.preventDefault();
      if (menu) menu.hidden = true;
      replaceEditorText(
        editor,
        key === "Tab"
          ? indentationEdit(value, start, end, event.shiftKey)
          : newlineEdit(value, start, end, editor.dataset.format),
      );
      return;
    }
    const previous = value[start - 1];
    const next = value[start];
    if (
      key === "Backspace" &&
      start === end &&
      pairs[previous] &&
      pairs[previous] === next
    ) {
      event.preventDefault();
      if (menu) menu.hidden = true;
      replaceEditorText(editor, { start: start - 1, end: start + 1, text: "" });
      return;
    }
    if (key === "Backspace" && start === end) {
      const indent = value.slice(lineStartAt(value, start), start);
      if (/^ +$/.test(indent)) {
        event.preventDefault();
        replaceEditorText(editor, {
          start: start - (indent.length % indentUnit.length || indentUnit.length),
          end,
          text: "",
        });
        return;
      }
    }
    const escapedQuote =
      key === '"' &&
      /(?<!\\)(?:\\\\)*\\$/.test(value.slice(lineStartAt(value, start), start));
    if (escapedQuote) return;
    if (["}", "]", ")", '"'].includes(key) && next === key && start === end) {
      event.preventDefault();
      if (menu) menu.hidden = true;
      editor.setSelectionRange(start + 1, start + 1);
      return;
    }
    const close = pairs[key];
    if (!close || (start === end && next && !/[\s}\])",:]/.test(next))) return;
    event.preventDefault();
    replaceEditorText(editor, {
      start,
      end,
      text: key + value.slice(start, end) + close,
      cursor: start + 1,
      selectionEnd: end + 1,
    });
    if (key === '"' || (key === "[" && editor.dataset.format === "conf"))
      openEditorCompletions(editor, true);
  }

  return {
    focusEditorError,
    jumpToEditorDiagnostic,
    handleEditorInput,
    insertFieldCompletion,
    bindCodeEditors,
    checkEditor,
    handleEditorKeydown,
  };
}
