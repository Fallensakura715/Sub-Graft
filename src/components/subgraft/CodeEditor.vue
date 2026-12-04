<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useId, watch } from "vue";
import { useSubGraft } from "@/stores";
import { useI18n } from "@/composables/use-i18n.js";
import { DEFAULT_EDITOR_THEME } from "@/shared/editor-themes.js";
import { validateEditor } from "@/shared/compiler.js";
import {
  EDITOR_PAIRS,
  editorDiagnostic,
  getLoadedCompletion,
  indentationEdit,
  lineStartAt,
  loadEditorCompletion,
  newlineEdit,
} from "@/utils/editor-helpers.js";
import { tokenizeCode } from "@/utils/editor-highlight.js";
import UiIcon from "@/components/ui/UiIcon.vue";
import UiScrollbar from "@/components/ui/UiScrollbar.vue";

const EDITOR_LINE_HEIGHT = 20; // Matches the fixed line height in editor-themes.css.
const SCROLL_OVERSCAN_LINES = 12;
const HIGHLIGHT_DEBOUNCE_LINES = 600;
const HIGHLIGHT_DEBOUNCE_MS = 80;
const COMPLETION_DEBOUNCE_MS = 120;

function countLines(text) {
  let lines = 1;
  let idx = -1;
  while ((idx = text.indexOf("\n", idx + 1)) !== -1) lines++;
  return lines;
}

const props = defineProps({
  modelValue: { type: String, default: "" },
  format: { type: String, default: "yaml" }, // yaml | json | conf | text
  scope: { type: String, default: "fragment" }, // preview | section-preview | rule | dns-rule | fragment | node-import
  section: { type: String, default: "" },
  readonly: { type: Boolean, default: false },
  rows: { type: Number, default: 8 },
  placeholder: { type: String, default: "" },
  tall: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "typing", "save"]);

const store = useSubGraft();
const { t, locale, isEn } = useI18n();
const editorId = useId();
const textareaRef = ref(null);
const completionListRef = ref(null);
const gutterInnerRef = ref(null);
const highlightRef = ref(null);

const diagnostics = ref([]);
const diagnosticIndex = ref(0);
const activeDiagnosticIndex = ref(0);
const statusState = ref("idle"); // idle | pending | valid | invalid
const validKind = ref("format"); // format | config

const completionOpen = ref(false);
const completionItems = ref([]);
const completionKinds = ref({});
const completionRange = ref(null);
const completionIndex = ref(0);
const completionPos = ref({ top: 0, left: 0 });

let validationTimer = null;
let validationSeq = 0;
let completionTimer = null;
let completionSeq = 0;
let highlightTimer = null;
let scrollRaf = 0;
let resizeObserver;

const activeTheme = computed(
  () => store.prefs.value.editorTheme || DEFAULT_EDITOR_THEME,
);

const normalizedText = computed(() =>
  String(props.modelValue ?? "").replace(/\r\n/g, "\n"),
);

const lineCount = computed(() => countLines(normalizedText.value));

const gutterWidth = computed(
  () => Math.min(6, Math.max(2, String(lineCount.value).length)) * 8 + 16,
);

const scrollTop = ref(0);
const viewportHeight = ref(props.rows * EDITOR_LINE_HEIGHT);
const firstRenderedLine = computed(() =>
  Math.min(
    lineCount.value - 1,
    Math.max(0, Math.floor(scrollTop.value / EDITOR_LINE_HEIGHT) - SCROLL_OVERSCAN_LINES),
  ),
);
const lastRenderedLine = computed(() =>
  Math.min(
    lineCount.value,
    Math.ceil((scrollTop.value + viewportHeight.value) / EDITOR_LINE_HEIGHT) + SCROLL_OVERSCAN_LINES,
  ),
);
const highlightedLines = shallowRef([]);
const renderedHighlights = computed(() =>
  highlightedLines.value.slice(firstRenderedLine.value, lastRenderedLine.value),
);

watch(
  [normalizedText, () => props.format],
  ([text, format], previous) => {
    clearTimeout(highlightTimer);
    highlightTimer = null;
    if (
      !previous?.[0] ||
      format !== previous[1] ||
      props.readonly ||
      lineCount.value <= HIGHLIGHT_DEBOUNCE_LINES
    ) {
      highlightedLines.value = tokenizeCode(text, format);
    } else {
      highlightTimer = setTimeout(() => {
        highlightTimer = null;
        highlightedLines.value = tokenizeCode(text, format);
      }, HIGHLIGHT_DEBOUNCE_MS);
    }
  },
  { immediate: true },
);

const errorLines = computed(
  () => new Set(diagnostics.value.filter((d) => d.line).map((d) => d.line)),
);

const hasJumpableDiagnostic = computed(() =>
  diagnostics.value.some((d) => d.line),
);

function formatDiagnosticStatus(idx = activeDiagnosticIndex.value) {
  const item = diagnostics.value[idx];
  if (!item) return "";
  const count = diagnostics.value.length;
  const pos = item.line
    ? isEn.value
      ? `Line ${item.line}${item.column ? `, Col ${item.column}` : ""}  `
      : `第 ${item.line} 行${item.column ? ` · 第 ${item.column} 列` : ""}  `
    : "";
  return `${count > 1 ? `${idx + 1}/${count}  ` : ""}${pos}${item.message}`;
}

const statusText = computed(() => {
  if (statusState.value === "pending") return t("检查中…", "Checking...");
  if (statusState.value === "valid") {
    return validKind.value === "config"
      ? t("配置有效", "Valid config")
      : t("格式有效", "Valid syntax");
  }
  if (statusState.value === "invalid") return formatDiagnosticStatus();
  return t("自动检查", "Auto-check");
});

function setDiagnostics(errors, kind = "format") {
  const list = (errors || []).map((msg) =>
    editorDiagnostic(msg, props.modelValue || ""),
  );
  diagnostics.value = list;
  diagnosticIndex.value = 0;
  activeDiagnosticIndex.value = 0;
  validKind.value = kind;
  statusState.value = list.length ? "invalid" : "valid";
}

function jumpToDiagnostic(advance = true) {
  const editor = textareaRef.value;
  if (!editor || !diagnostics.value.length) return;
  const diag = diagnostics.value[diagnosticIndex.value];
  activeDiagnosticIndex.value = diagnosticIndex.value;
  editor.focus({ preventScroll: true });
  if (diag?.offset !== undefined) {
    editor.setSelectionRange(diag.offset, diag.offset);
    editor.scrollTop = Math.max(0, (diag.line - 2) * EDITOR_LINE_HEIGHT);
    syncScroll();
  }
  if (advance) {
    diagnosticIndex.value = (diagnosticIndex.value + 1) % diagnostics.value.length;
  }
}

function focusErrors(errors) {
  clearTimeout(validationTimer);
  setDiagnostics(errors);
  jumpToDiagnostic(false);
}

function scheduleCheck(text) {
  if (props.readonly || props.scope === "node-import") {
    return;
  }
  clearTimeout(validationTimer);
  statusState.value = "pending";
  const seq = ++validationSeq;
  validationTimer = setTimeout(() => {
    if (seq !== validationSeq) return;
    try {
      const client = store.state.project.client;
      const result = validateEditor({
        client,
        scope: props.scope,
        text,
        section: props.scope === "section-preview"
          ? props.section || store.state.previewSection
          : "",
        locale: locale.value,
      });
      if (seq !== validationSeq) return;
      setDiagnostics(result.errors, props.scope === "preview" ? "config" : "format");
    } catch (error) {
      if (seq === validationSeq) setDiagnostics([error.message]);
    }
  }, 150);
}

function flushScroll() {
  scrollRaf = 0;
  const editor = textareaRef.value;
  if (!editor) return;
  const top = editor.scrollTop;
  const left = editor.scrollLeft;
  scrollTop.value = top;
  const offsetY = firstRenderedLine.value * EDITOR_LINE_HEIGHT - top;
  if (gutterInnerRef.value) {
    gutterInnerRef.value.style.transform = `translate3d(0, ${offsetY}px, 0)`;
  }
  if (highlightRef.value) {
    highlightRef.value.style.transform = `translate3d(${-left}px, ${offsetY}px, 0)`;
  }
}

function syncScroll() {
  if (scrollRaf) return;
  scrollRaf = requestAnimationFrame(flushScroll);
}

function cancelCompletions(close = true) {
  clearTimeout(completionTimer);
  completionTimer = null;
  completionSeq++;
  if (close) completionOpen.value = false;
}

function onFocus() {
  if (!props.readonly && props.format !== "text") {
    void loadEditorCompletion().catch(() => {});
  }
}

async function openCompletions(explicit = false, expectedSeq) {
  const editor = textareaRef.value;
  if (
    !editor ||
    props.readonly ||
    props.format === "text" ||
    editor.selectionStart !== editor.selectionEnd
  ) {
    cancelCompletions();
    return;
  }
  const seq = expectedSeq ?? ++completionSeq;
  let engine = getLoadedCompletion();
  if (!engine) {
    try {
      engine = await loadEditorCompletion();
    } catch {
      return;
    }
    if (
      seq !== completionSeq ||
      editor !== textareaRef.value ||
      props.readonly ||
      props.format === "text" ||
      editor.selectionStart !== editor.selectionEnd
    ) {
      return;
    }
  }
  const range = engine(editor.value, editor.selectionStart, {
    format: props.format,
    scope: props.scope,
    client: store.state.project.client,
    section:
      props.scope === "section-preview"
        ? props.section || store.state.previewSection
        : props.section,
  });
  if (!range?.fields?.length) {
    completionOpen.value = false;
    return;
  }
  const prefix = (range.prefix || "").toLowerCase();
  const filtered = range.fields
    .filter((f) => !prefix || f.toLowerCase().includes(prefix))
    .sort((a, b) => {
      const aStarts = a.toLowerCase().startsWith(prefix) ? 0 : 1;
      const bStarts = b.toLowerCase().startsWith(prefix) ? 0 : 1;
      return aStarts - bStarts || a.localeCompare(b);
    })
    .slice(0, 40);

  if (!filtered.length || (!explicit && !prefix && filtered.length > 24)) {
    completionOpen.value = false;
    return;
  }

  completionRange.value = range;
  completionItems.value = filtered;
  completionKinds.value = range.kinds || {};
  completionIndex.value = 0;

  // Approximate caret position relative to editor surface
  const before = editor.value.slice(0, editor.selectionStart);
  const lineIdx = countLines(before) - 1;
  const colIdx = before.length - before.lastIndexOf("\n") - 1;
  const charWidth = 7.8;
  const gw = gutterWidth.value;
  completionPos.value = {
    top: Math.max(24, (lineIdx + 1) * EDITOR_LINE_HEIGHT - editor.scrollTop + 8),
    left: Math.min(
      Math.max(gw + 8, gw + 12 + colIdx * charWidth - editor.scrollLeft),
      Math.max(gw + 8, gw + editor.clientWidth - 180),
    ),
  };
  completionOpen.value = true;
}

function applyEdit(edit) {
  const editor = textareaRef.value;
  if (!editor) return;
  const next =
    editor.value.slice(0, edit.start) + edit.text + editor.value.slice(edit.end);
  const cursor = edit.cursor ?? edit.start + edit.text.length;
  const selectionEnd = edit.selectionEnd ?? cursor;
  emit("update:modelValue", next);
  emit("typing", next);
  diagnostics.value = [];
  scheduleCheck(next);
  nextTick(() => {
    editor.setSelectionRange(cursor, selectionEnd);
    syncScroll();
  });
}

function insertCompletion(field) {
  const range = completionRange.value;
  if (!range) return;
  cancelCompletions();
  applyEdit({
    start: range.start,
    end: range.end,
    text: range.insert(field),
  });
}

function onInput(event) {
  const val = event.target.value;
  diagnostics.value = [];
  emit("update:modelValue", val);
  emit("typing", val);
  scheduleCheck(val);
  syncScroll();
  clearTimeout(completionTimer);
  completionTimer = null;
  if (
    props.format !== "text" &&
    !event.isComposing &&
    [
      "insertText",
      "insertCompositionText",
      "deleteContentBackward",
      "deleteContentForward",
    ].includes(event.inputType)
  ) {
    const seq = ++completionSeq;
    completionTimer = setTimeout(() => {
      completionTimer = null;
      if (seq !== completionSeq) return;
      void openCompletions(false, seq);
    }, COMPLETION_DEBOUNCE_MS);
  } else {
    cancelCompletions();
  }
}

function onKeydown(event) {
  const editor = textareaRef.value;
  if (!editor || event.isComposing || event.defaultPrevented) return;

  if (
    !props.readonly &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    event.key.toLowerCase() === "s"
  ) {
    event.preventDefault();
    cancelCompletions();
    emit("save");
    return;
  }

  if (props.readonly) return;

  if (event.ctrlKey && !event.altKey && event.code === "Space") {
    event.preventDefault();
    cancelCompletions(false);
    void openCompletions(true);
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (completionOpen.value && completionItems.value.length) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const len = completionItems.value.length;
      completionIndex.value =
        (completionIndex.value + (event.key === "ArrowDown" ? 1 : len - 1)) % len;
      return;
    }
    if (!event.shiftKey && ["Enter", "Tab"].includes(event.key)) {
      event.preventDefault();
      insertCompletion(completionItems.value[completionIndex.value]);
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      completionOpen.value = false;
      return;
    }
    if (
      ["ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"].includes(
        event.key,
      )
    ) {
      completionOpen.value = false;
    }
  }

  const { value, selectionStart: start, selectionEnd: end } = editor;
  const { key } = event;

  if (key === "Tab" || key === "Enter") {
    event.preventDefault();
    completionOpen.value = false;
    applyEdit(
      key === "Tab"
        ? indentationEdit(value, start, end, event.shiftKey)
        : newlineEdit(value, start, end, props.format),
    );
    return;
  }

  if (props.format === "text") return;

  const prev = value[start - 1];
  const next = value[start];
  if (key === "Backspace" && start === end && EDITOR_PAIRS[prev] === next) {
    event.preventDefault();
    completionOpen.value = false;
    applyEdit({ start: start - 1, end: start + 1, text: "" });
    return;
  }
  if (key === "Backspace" && start === end) {
    const indent = value.slice(lineStartAt(value, start), start);
    if (/^ +$/.test(indent)) {
      event.preventDefault();
      applyEdit({ start: start - (indent.length % 2 || 2), end, text: "" });
      return;
    }
  }

  const escapedQuote =
    key === '"' &&
    /(?<!\\)(?:\\\\)*\\$/.test(value.slice(lineStartAt(value, start), start));
  if (escapedQuote) return;

  if (["}", "]", ")", '"'].includes(key) && next === key && start === end) {
    event.preventDefault();
    completionOpen.value = false;
    editor.setSelectionRange(start + 1, start + 1);
    return;
  }

  const close = EDITOR_PAIRS[key];
  if (!close || (start === end && next && !/[\s}\])",:]/.test(next))) return;
  event.preventDefault();
  applyEdit({
    start,
    end,
    text: key + value.slice(start, end) + close,
    cursor: start + 1,
    selectionEnd: end + 1,
  });
  if (key === '"' || (key === "[" && props.format === "conf")) {
    cancelCompletions(false);
    nextTick(() => void openCompletions(true));
  }
}

watch(
  () => props.readonly,
  (isRo) => {
    if (!isRo) {
      scheduleCheck(props.modelValue || "");
    } else {
      cancelCompletions();
    }
  },
);

watch(() => props.modelValue, syncScroll, { flush: "post" });

watch(locale, () => {
  if (!props.readonly && props.scope !== "node-import" && diagnostics.value.length) {
    scheduleCheck(props.modelValue || "");
  }
});

function updateViewportHeight() {
  const editor = textareaRef.value;
  if (editor && editor.clientHeight) {
    viewportHeight.value = editor.clientHeight;
  }
}

onMounted(() => {
  resizeObserver = new ResizeObserver(() => {
    updateViewportHeight();
    syncScroll();
  });
  resizeObserver.observe(textareaRef.value);
  updateViewportHeight();
  syncScroll();
  if (!props.readonly && props.modelValue) {
    scheduleCheck(props.modelValue);
  }
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
  clearTimeout(validationTimer);
  cancelCompletions(false);
  clearTimeout(highlightTimer);
  if (scrollRaf) {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
  }
});

defineExpose({
  focus: () => textareaRef.value?.focus({ preventScroll: true }),
  focusErrors,
});
</script>

<template>
  <div
    :data-editor-theme="activeTheme"
    :class="[
      'subgraft-editor overflow-hidden rounded-lg border border-line',
      tall ? 'flex min-h-0 flex-1 flex-col' : '',
    ]"
  >
    <div
      :class="['subgraft-editor-surface relative flex min-w-0', tall ? 'min-h-0 flex-1' : '']"
      :style="{ paddingLeft: `${gutterWidth}px` }"
    >
      <div
        aria-hidden="true"
        class="subgraft-editor-gutter"
        :style="{ width: `${gutterWidth}px` }"
      >
        <div ref="gutterInnerRef" class="subgraft-editor-gutter-inner">
          <div
            v-for="n in lastRenderedLine - firstRenderedLine"
            :key="firstRenderedLine + n"
            :class="[
              'subgraft-editor-gutter-line',
              errorLines.has(firstRenderedLine + n) ? 'is-error-line' : '',
            ]"
          >
            {{ firstRenderedLine + n }}
          </div>
        </div>
      </div>

      <div :class="['subgraft-editor-body', tall ? 'flex min-h-0 flex-col' : '']">
        <div class="subgraft-editor-highlight-clip">
          <pre
            ref="highlightRef"
            aria-hidden="true"
            class="subgraft-editor-layer subgraft-editor-highlight"
          ><span
              v-for="(tokens, lineIdx) in renderedHighlights"
              :key="firstRenderedLine + lineIdx"
              :class="[
                'subgraft-editor-line',
                errorLines.has(firstRenderedLine + lineIdx + 1) ? 'is-error-line' : '',
              ]"
            ><span
                v-for="(tok, tokIdx) in tokens"
                :key="tokIdx"
                :class="`ed-tok-${tok.type}`"
              >{{ tok.text }}</span></span></pre>
        </div>

        <textarea
          :id="editorId"
          :name="editorId"
          ref="textareaRef"
          :value="modelValue"
          :readonly="readonly"
          :rows="rows"
          :placeholder="placeholder || undefined"
          :aria-label="format === 'text' ? t('纯文本节点编辑器', 'Plain text node editor') : isEn ? `${format.toUpperCase()} config editor` : `${format.toUpperCase()} 配置编辑器`"
          :aria-invalid="statusState === 'invalid'"
          wrap="off"
          spellcheck="false"
          :class="[
            'subgraft-editor-layer subgraft-editor-textarea is-highlighted',
            tall ? 'h-full min-h-0 flex-1 resize-none' : 'min-h-36 resize-y',
            readonly ? 'cursor-text' : '',
          ]"
          @focus="onFocus"
          @input="onInput"
          @keydown="onKeydown"
          @scroll.passive="syncScroll"
          @blur="cancelCompletions()"
          @pointerdown="cancelCompletions()"
        />
        <UiScrollbar :target="textareaRef" axis="both" :watch-key="modelValue.length" />
      </div>

      <div
        v-if="completionOpen && completionItems.length"
        :style="{ top: `${completionPos.top}px`, left: `${completionPos.left}px` }"
        class="animate-subgraft-completion absolute z-30 flex max-h-56 w-[min(280px,calc(100%-12px))] flex-col overflow-hidden rounded-xl border border-line bg-popover shadow-popover"
        @mousedown.prevent
      >
        <div
          ref="completionListRef"
          role="listbox"
          class="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain p-1"
        >
          <button
          v-for="(field, idx) in completionItems"
          :key="field"
          type="button"
          role="option"
          :aria-selected="idx === completionIndex"
          class="subgraft-menu-item font-mono text-xs"
          @click="insertCompletion(field)"
          @mouseenter="completionIndex = idx"
        >
          <span class="min-w-0 truncate">{{ field }}</span>
          <span
            v-if="completionKinds[field]"
            class="subgraft-badge font-sans font-medium"
          >
            {{ completionKinds[field] }}
          </span>
          </button>
        </div>
        <UiScrollbar :target="completionListRef" :inset="4" :watch-key="completionItems.length" />
      </div>
    </div>

    <div
      v-if="!readonly && scope !== 'node-import'"
      class="flex min-h-8 flex-none items-center justify-between gap-2 border-t border-line bg-surface px-3 py-1 text-xs"
    >
      <span
        role="status"
        :title="diagnostics.map((d) => d.message).join('\n') || undefined"
        :class="[
          'flex min-w-0 flex-1 items-center gap-1.5 truncate',
          statusState === 'invalid'
            ? 'text-danger'
            : statusState === 'valid'
              ? 'text-success'
              : 'text-muted',
        ]"
      >
        <span
          aria-hidden="true"
          :class="[
            'size-1.5 flex-none rounded-full',
            statusState === 'invalid'
              ? 'bg-danger'
              : statusState === 'valid'
                ? 'bg-success'
                : statusState === 'pending'
                  ? 'bg-accent'
                  : 'bg-muted',
          ]"
        />
        <span class="truncate">{{ statusText }}</span>
      </span>
      <button
        v-if="hasJumpableDiagnostic"
        type="button"
        class="inline-flex h-6 shrink-0 items-center gap-1 rounded-sm px-2 text-xs font-medium text-danger transition-colors duration-150 ease-subgraft hover:bg-danger-soft"
        @click="jumpToDiagnostic(true)"
      >
        <UiIcon name="arrow" :size="12" />
        <span>{{ t("定位", "Go to") }}</span>
      </button>
    </div>
  </div>
</template>
