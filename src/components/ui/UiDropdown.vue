<script setup>
import { nextTick, onBeforeUnmount, ref } from "vue";

const props = defineProps({
  align: { type: String, default: "left" }, // left | right
  minWidth: { type: Number, default: 180 },
  direction: { type: String, default: "auto" }, // auto | up | down
});

const open = ref(false);
const visible = ref(false);
const placement = ref("bottom");
const wrapRef = ref(null);
const menuRef = ref(null);
const menuStyle = ref({});
let closeTimer = null;
let frameId = 0;
let repositionFrameId = 0;
let listenersBound = false;

function bindWindowListeners() {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener("pointerdown", onOutside, true);
  window.addEventListener("keydown", onKeydown, true);
  window.addEventListener("resize", onViewport);
  window.addEventListener("scroll", onViewport, { capture: true, passive: true });
}

function unbindWindowListeners() {
  if (!listenersBound) return;
  listenersBound = false;
  window.removeEventListener("pointerdown", onOutside, true);
  window.removeEventListener("keydown", onKeydown, true);
  window.removeEventListener("resize", onViewport);
  window.removeEventListener("scroll", onViewport, true);
}

function position() {
  const wrap = wrapRef.value;
  if (!wrap) return;
  const rect = wrap.getBoundingClientRect();
  const pad = 8;
  const gap = 5;
  const width = Math.min(
    window.innerWidth - pad * 2,
    Math.max(rect.width, props.minWidth),
  );
  const spaceBelow = window.innerHeight - rect.bottom - gap - pad;
  const spaceAbove = rect.top - gap - pad;
  const openAbove =
    props.direction === "up" ||
    (props.direction === "auto" && spaceBelow < 220 && spaceAbove > spaceBelow);
  const rawLeft = props.align === "right" ? rect.right - width : rect.left;
  const left = Math.max(
    pad,
    Math.min(rawLeft, window.innerWidth - width - pad),
  );
  placement.value = openAbove ? "top" : "bottom";
  menuStyle.value = {
    position: "fixed",
    inset: "auto",
    margin: "0",
    left: `${left}px`,
    minWidth: `${width}px`,
    maxWidth: "min(320px, calc(100vw - 16px))",
    maxHeight: `${Math.min(360, Math.max(140, openAbove ? spaceAbove : spaceBelow))}px`,
    transformOrigin: `${openAbove ? "bottom" : "top"} ${props.align === "right" ? "right" : "left"}`,
    ...(openAbove
      ? { bottom: `${window.innerHeight - rect.top + gap}px` }
      : { top: `${rect.bottom + gap}px` }),
    zIndex: 90,
  };
}

function close(immediate = false) {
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
      // Ignore
    }
    open.value = false;
  };
  if (immediate) {
    finalize();
  } else {
    closeTimer = setTimeout(finalize, 170);
  }
}

async function toggle() {
  if (open.value && visible.value) {
    close();
    return;
  }
  clearTimeout(closeTimer);
  cancelAnimationFrame(frameId);
  open.value = true;
  bindWindowListeners();
  await nextTick();
  position();
  try {
    if (!menuRef.value?.matches?.(":popover-open")) {
      menuRef.value?.showPopover?.();
    }
  } catch {
    // Fallback
  }
  frameId = requestAnimationFrame(() => {
    visible.value = true;
  });
}

function onOutside(event) {
  if (!open.value) return;
  if (
    wrapRef.value?.contains(event.target) ||
    menuRef.value?.contains(event.target)
  )
    return;
  close();
}

function onKeydown(event) {
  if (open.value && event.key === "Escape") {
    close();
  }
}

function onViewport(event) {
  if (
    !open.value ||
    (event?.target instanceof Node && menuRef.value?.contains(event.target))
  ) {
    return;
  }
  if (repositionFrameId) return;
  repositionFrameId = requestAnimationFrame(() => {
    repositionFrameId = 0;
    if (open.value) position();
  });
}

onBeforeUnmount(() => {
  close(true);
});

defineExpose({ open: visible, toggle, close });
</script>

<template>
  <div ref="wrapRef" class="inline-flex">
    <slot name="trigger" :open="open && visible" :toggle="toggle" :close="close" />
    <div
      v-if="open"
      ref="menuRef"
      popover="manual"
      role="menu"
      :data-open="visible ? 'true' : 'false'"
      :data-placement="placement"
      :style="menuStyle"
      class="studio-popover overflow-y-auto overscroll-contain rounded-xl border border-line bg-popover p-1.5 text-ink shadow-popover"
    >
      <slot name="menu" :close="close" />
    </div>
  </div>
</template>
