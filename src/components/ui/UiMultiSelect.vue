<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from "vue";
import UiIcon from "./UiIcon.vue";

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  options: { type: Array, required: true }, // Array<string | [value, label]>
  placeholder: { type: String, default: "留空使用默认" },
  ariaLabel: { type: String, default: "" },
  clearable: { type: Boolean, default: true },
  disabled: { type: Boolean, default: false },
});

const emit = defineEmits(["update:modelValue", "change"]);

const open = ref(false);
const visible = ref(false);
const placement = ref("bottom");
const activeIndex = ref(0);
const triggerRef = ref(null);
const clearBtnRef = ref(null);
const menuRef = ref(null);
const menuStyle = ref({});
let closeTimer = null;
let frameId = 0;
let listenersBound = false;

const normalized = computed(() =>
  props.options.map((item) =>
    Array.isArray(item)
      ? [String(item[0]), String(item[1])]
      : [String(item), String(item)],
  ),
);

const labelMap = computed(() => new Map(normalized.value));

const selectedValues = computed(() =>
  Array.isArray(props.modelValue)
    ? props.modelValue.map((v) => String(v)).filter((v) => v !== "")
    : [],
);

const selectedSet = computed(() => new Set(selectedValues.value));

const selectedItems = computed(() =>
  selectedValues.value.map((val) => ({
    val,
    label: labelMap.value.get(val) ?? val,
  })),
);

const visibleBadges = computed(() => selectedItems.value.slice(0, 4));
const overflowCount = computed(() => Math.max(0, selectedItems.value.length - 4));

const summaryLabel = computed(() =>
  selectedItems.value.length
    ? selectedItems.value.map((item) => item.label).join("、")
    : props.placeholder,
);

const showClear = computed(
  () => props.clearable && !props.disabled && selectedValues.value.length > 0,
);

function bindWindowListeners() {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener("pointerdown", onOutside, true);
  window.addEventListener("keydown", onWindowKeydown, true);
  window.addEventListener("resize", onViewportChange);
  window.addEventListener("scroll", onViewportChange, true);
}

function unbindWindowListeners() {
  if (!listenersBound) return;
  listenersBound = false;
  window.removeEventListener("pointerdown", onOutside, true);
  window.removeEventListener("keydown", onWindowKeydown, true);
  window.removeEventListener("resize", onViewportChange);
  window.removeEventListener("scroll", onViewportChange, true);
}

function positionMenu() {
  const trigger = triggerRef.value;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const pad = 8;
  const gap = 5;
  const maxMenuHeight = 360;
  const spaceBelow = window.innerHeight - rect.bottom - gap - pad;
  const spaceAbove = rect.top - gap - pad;
  const openAbove = spaceBelow < 200 && spaceAbove > spaceBelow;
  const width = Math.min(
    window.innerWidth - pad * 2,
    Math.max(rect.width, 200),
  );
  const left = Math.max(
    pad,
    Math.min(rect.left, window.innerWidth - width - pad),
  );
  placement.value = openAbove ? "top" : "bottom";
  menuStyle.value = {
    position: "fixed",
    inset: "auto",
    margin: "0",
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${Math.min(maxMenuHeight, Math.max(120, openAbove ? spaceAbove : spaceBelow))}px`,
    transformOrigin: `${openAbove ? "bottom" : "top"} left`,
    ...(openAbove
      ? { bottom: `${window.innerHeight - rect.top + gap}px` }
      : { top: `${rect.bottom + gap}px` }),
    zIndex: 90,
  };
}

function closeMenu(immediate = false) {
  if (!open.value) return;
  cancelAnimationFrame(frameId);
  clearTimeout(closeTimer);
  unbindWindowListeners();
  visible.value = false;
  const finalize = () => {
    try {
      if (menuRef.value?.matches?.(":popover-open")) {
        menuRef.value.hidePopover();
      }
    } catch {
      // Ignore environments without Popover API
    }
    open.value = false;
  };
  if (immediate) {
    finalize();
  } else {
    closeTimer = setTimeout(finalize, 170);
  }
}

async function toggleMenu() {
  if (props.disabled) return;
  if (open.value && visible.value) {
    closeMenu();
    return;
  }
  clearTimeout(closeTimer);
  cancelAnimationFrame(frameId);
  const firstSelected = normalized.value.findIndex(([v]) =>
    selectedSet.value.has(v),
  );
  activeIndex.value = firstSelected >= 0 ? firstSelected : 0;
  open.value = true;
  bindWindowListeners();
  await nextTick();
  positionMenu();
  try {
    if (!menuRef.value?.matches?.(":popover-open")) {
      menuRef.value?.showPopover?.();
    }
  } catch {
    // Fallback to fixed positioning
  }
  frameId = requestAnimationFrame(() => {
    visible.value = true;
  });
}

function toggleOption(val) {
  if (props.disabled) return;
  const nextSet = new Set(selectedValues.value);
  if (nextSet.has(val)) {
    nextSet.delete(val);
  } else {
    nextSet.add(val);
  }
  const orderedKnown = normalized.value
    .map(([v]) => v)
    .filter((v) => nextSet.has(v));
  const extras = selectedValues.value.filter(
    (v) => nextSet.has(v) && !orderedKnown.includes(v),
  );
  const next = [...orderedKnown, ...extras];
  emit("update:modelValue", next);
  emit("change", next);
  void nextTick(positionMenu);
}

function clearAll() {
  if (props.disabled) return;
  if (open.value) closeMenu();
  emit("update:modelValue", []);
  emit("change", []);
  triggerRef.value?.focus({ preventScroll: true });
}

function handleTriggerKeydown(event) {
  if (!open.value || !visible.value) {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      void toggleMenu();
    }
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const len = normalized.value.length;
    if (!len) return;
    activeIndex.value =
      (activeIndex.value + (event.key === "ArrowDown" ? 1 : len - 1)) % len;
    return;
  }
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    const opt = normalized.value[activeIndex.value];
    if (opt) toggleOption(opt[0]);
  }
}

function onWindowKeydown(event) {
  if (open.value && event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closeMenu();
    triggerRef.value?.focus({ preventScroll: true });
  }
}

function onOutside(event) {
  if (!open.value) return;
  if (
    triggerRef.value?.contains(event.target) ||
    clearBtnRef.value?.contains(event.target) ||
    menuRef.value?.contains(event.target)
  )
    return;
  closeMenu();
}

function onViewportChange(event) {
  if (
    open.value &&
    !(event?.target instanceof Node && menuRef.value?.contains(event.target))
  ) {
    positionMenu();
  }
}

onBeforeUnmount(() => {
  closeMenu(true);
});
</script>

<template>
  <div class="relative w-full min-w-0">
    <button
      ref="triggerRef"
      type="button"
      role="combobox"
      :aria-expanded="open && visible"
      :aria-label="ariaLabel ? `${ariaLabel}：${summaryLabel}` : undefined"
      :title="selectedItems.length ? summaryLabel : undefined"
      :disabled="disabled"
      :class="[
        'flex min-h-9 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-line-control/75 bg-input py-1.5 text-left text-sm leading-snug text-ink-strong transition-colors duration-150 ease-studio hover:border-line-control hover:bg-hover/35 disabled:opacity-45',
        showClear ? 'pr-8 pl-2.5' : 'px-3',
        open && visible ? 'border-accent bg-input' : '',
      ]"
      @click="toggleMenu"
      @keydown="handleTriggerKeydown"
    >
      <span
        v-if="selectedItems.length"
        class="flex min-w-0 flex-1 flex-wrap items-center gap-1"
      >
        <span
          v-for="item in visibleBadges"
          :key="item.val"
          class="inline-flex max-w-full items-center truncate rounded-sm bg-badge-bg px-1.5 py-0.5 text-xs leading-tight font-medium text-badge-ink"
        >
          {{ item.label }}
        </span>
        <span
          v-if="overflowCount > 0"
          class="inline-flex items-center rounded-sm bg-hover px-1.5 py-0.5 text-xs leading-tight font-medium text-muted"
        >
          +{{ overflowCount }}
        </span>
      </span>
      <span v-else class="min-w-0 flex-1 truncate text-muted">
        {{ placeholder }}
      </span>

      <UiIcon
        v-if="!showClear"
        name="chevron"
        :size="14"
        :class="[
          'flex-none text-muted transition-transform duration-200 ease-studio',
          open && visible ? 'rotate-180' : '',
        ]"
      />
    </button>

    <button
      v-if="showClear"
      ref="clearBtnRef"
      type="button"
      aria-label="清除全部选择"
      title="清除（不填写）"
      class="absolute top-1/2 right-1.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-studio hover:bg-hover hover:text-ink-strong"
      @click.stop="clearAll"
    >
      <UiIcon name="close" :size="13" />
    </button>

    <div
      v-if="open"
      ref="menuRef"
      popover="manual"
      role="listbox"
      aria-multiselectable="true"
      :data-open="visible ? 'true' : 'false'"
      :data-placement="placement"
      :style="menuStyle"
      class="studio-popover overflow-y-auto overscroll-contain rounded-xl border border-line bg-popover p-1.5 text-ink shadow-popover"
    >
      <button
        v-for="([val, label], idx) in normalized"
        :key="val"
        type="button"
        role="option"
        :aria-selected="selectedSet.has(val)"
        :class="[
          'studio-menu-item',
          selectedSet.has(val)
            ? 'bg-hover/65 font-medium text-ink-strong'
            : idx === activeIndex
              ? 'bg-hover text-ink-strong'
              : '',
        ]"
        @click="toggleOption(val)"
        @mouseenter="activeIndex = idx"
      >
        <span class="flex min-w-0 flex-1 items-center gap-2">
          <span
            aria-hidden="true"
            :class="[
              'flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors duration-150 ease-studio',
              selectedSet.has(val)
                ? 'border-accent bg-accent-solid text-white'
                : 'border-line-control bg-input text-transparent',
            ]"
          >
            <UiIcon name="check" :size="11" />
          </span>
          <span class="min-w-0 truncate">{{ label }}</span>
        </span>
      </button>
    </div>
  </div>
</template>
