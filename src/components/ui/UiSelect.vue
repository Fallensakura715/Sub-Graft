<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from "vue";
import { CLIENTS } from "@/shared/model.js";
import UiIcon from "./UiIcon.vue";

const props = defineProps({
  modelValue: { type: [String, Number], default: "" },
  options: { type: Array, required: true }, // Array<string | [value, label]>
  omitValue: { type: String, default: undefined },
  ariaLabel: { type: String, default: "" },
  clientPicker: { type: Boolean, default: false },
  bare: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  clearable: { type: Boolean, default: false },
  placeholder: { type: String, default: "请选择" },
  size: { type: String, default: "md" }, // sm | md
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
let repositionFrameId = 0;
let listenersBound = false;

const normalized = computed(() =>
  props.options.map((item) =>
    Array.isArray(item)
      ? [String(item[0]), String(item[1])]
      : [String(item), String(item)],
  ),
);

const effective = computed(() => {
  const v = props.modelValue;
  if (
    !props.clearable &&
    props.omitValue !== undefined &&
    (v === "" || v === undefined || v === null)
  ) {
    return props.omitValue;
  }
  return String(v ?? "");
});

const hasValue = computed(() =>
  props.clearable ? String(props.modelValue ?? "") !== "" : effective.value !== "",
);

const showClear = computed(
  () => props.clearable && !props.disabled && hasValue.value,
);

const isPlaceholder = computed(() => props.clearable && !hasValue.value);

const currentLabel = computed(() => {
  if (props.clearable && !hasValue.value) {
    const emptyOpt = normalized.value.find(([v]) => v === "");
    return emptyOpt ? emptyOpt[1] : props.placeholder || "请选择";
  }
  const found = normalized.value.find(([v]) => v === effective.value);
  return found ? found[1] : effective.value || props.placeholder || "请选择";
});

function bindWindowListeners() {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener("pointerdown", onOutside, true);
  window.addEventListener("keydown", onWindowKeydown, true);
  window.addEventListener("resize", onViewportChange);
  window.addEventListener("scroll", onViewportChange, {
    capture: true,
    passive: true,
  });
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
    Math.max(rect.width, 190),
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
  cancelAnimationFrame(repositionFrameId);
  repositionFrameId = 0;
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
  activeIndex.value = Math.max(
    0,
    normalized.value.findIndex(([v]) => v === effective.value),
  );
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

function selectValue(val) {
  closeMenu();
  const stored =
    !props.clearable && props.omitValue !== undefined && val === props.omitValue
      ? ""
      : val;
  emit("update:modelValue", stored);
  emit("change", stored);
  triggerRef.value?.focus({ preventScroll: true });
}

function clearValue() {
  if (props.disabled) return;
  if (open.value) closeMenu();
  emit("update:modelValue", "");
  emit("change", "");
  triggerRef.value?.focus({ preventScroll: true });
}

function handleKeydown(event) {
  if (!open.value || !visible.value) {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      void toggleMenu();
    }
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    closeMenu();
    triggerRef.value?.focus({ preventScroll: true });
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
    if (opt) selectValue(opt[0]);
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
    !open.value ||
    (event?.target instanceof Node && menuRef.value?.contains(event.target))
  ) {
    return;
  }
  if (repositionFrameId) return;
  repositionFrameId = requestAnimationFrame(() => {
    repositionFrameId = 0;
    if (open.value) positionMenu();
  });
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
      :aria-label="ariaLabel ? `${ariaLabel}：${currentLabel}` : undefined"
      :disabled="disabled"
      :class="[
        'flex w-full min-w-0 items-center justify-between gap-2 text-left whitespace-nowrap transition-colors duration-150 ease-studio disabled:opacity-45',
        bare
          ? [
              'rounded-lg border border-transparent bg-transparent font-bold tracking-tight text-black hover:bg-hover dark:text-white',
              showClear ? 'pr-8 pl-2.5' : 'px-2.5',
              size === 'sm' ? 'min-h-8 py-1.5 text-base' : 'studio-desktop-control text-lg',
              open && visible ? 'bg-hover' : '',
            ]
          : [
              'rounded-md border border-line-control/75 bg-input leading-snug text-ink-strong hover:border-line-control hover:bg-hover/35',
              size === 'sm'
                ? ['min-h-8 py-1 text-sm', showClear ? 'pr-8 pl-2.5' : 'px-2.5']
                : ['min-h-9 py-1.5 text-sm', showClear ? 'pr-8 pl-3' : 'px-3'],
              open && visible ? 'border-accent bg-input' : '',
            ],
      ]"
      @click="toggleMenu"
      @keydown="handleKeydown"
    >
      <span
        :class="[
          'min-w-0 flex-1 truncate',
          isPlaceholder ? 'font-normal text-muted' : '',
        ]"
      >
        {{ currentLabel }}
      </span>
      <UiIcon
        v-if="!showClear"
        :name="bare ? 'chevronsUpDown' : 'chevron'"
        :size="bare ? 15 : 14"
        :class="[
          'flex-none transition-transform duration-200 ease-studio',
          bare
            ? open && visible
              ? 'text-ink-strong'
              : 'text-muted'
            : ['text-muted', open && visible ? 'rotate-180' : ''],
        ]"
      />
    </button>

    <button
      v-if="showClear"
      ref="clearBtnRef"
      type="button"
      aria-label="清除选择"
      title="清除（不填写）"
      class="absolute top-1/2 right-1.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-sm text-muted transition-colors duration-150 ease-studio hover:bg-hover hover:text-ink-strong"
      @click.stop="clearValue"
    >
      <UiIcon name="close" :size="13" />
    </button>

    <div
      v-if="open"
      ref="menuRef"
      popover="manual"
      role="listbox"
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
        :aria-selected="effective === val"
        :class="[
          'studio-menu-item',
          clientPicker ? 'min-h-9 text-sm' : '',
          idx === activeIndex ? 'bg-hover text-ink-strong' : '',
        ]"
        @click="selectValue(val)"
        @mouseenter="activeIndex = idx"
      >
        <span class="flex min-w-0 flex-1 items-center gap-2">
          <span class="min-w-0 truncate leading-5">{{ label }}</span>
          <span
            v-if="clientPicker && CLIENTS[val]?.ext"
            class="studio-ext-tag normal-case"
          >
            .{{ CLIENTS[val].ext }}
          </span>
        </span>
        <UiIcon
          v-if="effective === val"
          name="check"
          :size="14"
          class="shrink-0 text-accent"
        />
      </button>
    </div>
  </div>
</template>
