<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue";

const props = defineProps({
  target: { type: Object, default: null },
  axis: { type: String, default: "y" }, // y | x | both
  inset: { type: Number, default: 2 },
  minThumbSize: { type: Number, default: 28 },
  hideDelay: { type: Number, default: 850 },
  watchKey: { type: [String, Number, Boolean], default: undefined },
});

const showY = ref(false);
const showX = ref(false);
const thumbH = ref(0);
const thumbW = ref(0);
const offsetY = ref(0);
const offsetX = ref(0);
const trackLenY = ref(0);
const trackLenX = ref(0);

const scrolling = ref(false);
const nearEdgeY = ref(false);
const nearEdgeX = ref(false);
const hoveringThumb = ref("");
const draggingAxis = ref("");

let hideTimer = null;
let rafId = 0;
let resizeObserver = null;
let mutationObserver = null;
let currentEl = null;
let observedChildren = new Set();
let dragState = null;

const wantsY = computed(() => props.axis === "y" || props.axis === "both");
const wantsX = computed(() => props.axis === "x" || props.axis === "both");

const visibleY = computed(
  () =>
    showY.value &&
    (scrolling.value ||
      nearEdgeY.value ||
      hoveringThumb.value === "y" ||
      draggingAxis.value === "y"),
);

const visibleX = computed(
  () =>
    showX.value &&
    (scrolling.value ||
      nearEdgeX.value ||
      hoveringThumb.value === "x" ||
      draggingAxis.value === "x"),
);

const trackStyleY = computed(() => ({
  top: `${props.inset}px`,
  bottom: `${props.inset + (showX.value ? 8 : 0)}px`,
}));

const trackStyleX = computed(() => ({
  left: `${props.inset}px`,
  right: `${props.inset + (showY.value ? 8 : 0)}px`,
}));

const thumbStyleY = computed(() => ({
  height: `${thumbH.value}px`,
  transform: `translate3d(0, ${offsetY.value}px, 0)`,
}));

const thumbStyleX = computed(() => ({
  width: `${thumbW.value}px`,
  transform: `translate3d(${offsetX.value}px, 0, 0)`,
}));

function resolveElement(raw) {
  if (!raw) return null;
  if (typeof Element !== "undefined" && raw instanceof Element) return raw;
  if (raw.$el && typeof Element !== "undefined" && raw.$el instanceof Element) {
    return raw.$el;
  }
  return null;
}

function measure() {
  rafId = 0;
  const el = currentEl;
  if (!el) {
    showY.value = false;
    showX.value = false;
    return;
  }
  const ch = el.clientHeight;
  const sh = el.scrollHeight;
  const cw = el.clientWidth;
  const sw = el.scrollWidth;

  const hasY = wantsY.value && ch > 0 && sh - ch > 1;
  const hasX = wantsX.value && cw > 0 && sw - cw > 1;
  showY.value = hasY;
  showX.value = hasX;

  const corner = hasX && hasY ? 8 : 0;
  if (hasY) {
    const track = Math.max(0, ch - props.inset * 2 - corner);
    trackLenY.value = track;
    const size = Math.min(
      track,
      Math.max(props.minThumbSize, Math.round((ch / sh) * track)),
    );
    thumbH.value = size;
    const maxScroll = Math.max(1, sh - ch);
    const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
    offsetY.value = ratio * Math.max(0, track - size);
  } else {
    thumbH.value = 0;
    offsetY.value = 0;
    trackLenY.value = 0;
  }

  if (hasX) {
    const track = Math.max(0, cw - props.inset * 2 - corner);
    trackLenX.value = track;
    const size = Math.min(
      track,
      Math.max(props.minThumbSize, Math.round((cw / sw) * track)),
    );
    thumbW.value = size;
    const maxScroll = Math.max(1, sw - cw);
    const ratio = Math.min(1, Math.max(0, el.scrollLeft / maxScroll));
    offsetX.value = ratio * Math.max(0, track - size);
  } else {
    thumbW.value = 0;
    offsetX.value = 0;
    trackLenX.value = 0;
  }
}

function scheduleMeasure() {
  if (rafId || !currentEl) return;
  rafId = requestAnimationFrame(measure);
}

function revealFromScroll() {
  scrolling.value = true;
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    scrolling.value = false;
    hideTimer = null;
  }, props.hideDelay);
}

function onScroll() {
  scheduleMeasure();
  if (showY.value || showX.value) {
    revealFromScroll();
  }
}

function onPointerMoveContainer(event) {
  const el = currentEl;
  if (!el || event.pointerType === "touch") return;
  if (!showY.value && !showX.value) {
    nearEdgeY.value = false;
    nearEdgeX.value = false;
    return;
  }
  const rect = el.getBoundingClientRect();
  nearEdgeY.value = showY.value && rect.right - event.clientX <= 20;
  nearEdgeX.value = showX.value && rect.bottom - event.clientY <= 20;
}

function onThumbLeave(axisName) {
  if (hoveringThumb.value === axisName) hoveringThumb.value = "";
}

function onPointerLeaveContainer() {
  nearEdgeY.value = false;
  nearEdgeX.value = false;
}

function onThumbPointerDown(axisName, event) {
  if (event.button !== 0 || !currentEl) return;
  const isY = axisName === "y";
  const trackLen = isY ? trackLenY.value : trackLenX.value;
  const thumbLen = isY ? thumbH.value : thumbW.value;
  const maxTravel = trackLen - thumbLen;
  const maxScroll = isY
    ? currentEl.scrollHeight - currentEl.clientHeight
    : currentEl.scrollWidth - currentEl.clientWidth;
  if (maxTravel <= 0 || maxScroll <= 0) return;

  event.preventDefault();
  event.stopPropagation();
  draggingAxis.value = axisName;
  clearTimeout(hideTimer);
  dragState = {
    axisName,
    pointerId: event.pointerId,
    captureEl: event.currentTarget,
    startClient: isY ? event.clientY : event.clientX,
    startScroll: isY ? currentEl.scrollTop : currentEl.scrollLeft,
    maxTravel,
    maxScroll,
  };
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
  } catch {
    // Ignore pointer capture failures in synthetic test environments
  }
}

function onThumbPointerMove(event) {
  if (!dragState || !currentEl || event.pointerId !== dragState.pointerId) return;
  const isY = dragState.axisName === "y";
  const delta = (isY ? event.clientY : event.clientX) - dragState.startClient;
  const nextScroll = Math.min(
    dragState.maxScroll,
    Math.max(0, dragState.startScroll + (delta / dragState.maxTravel) * dragState.maxScroll),
  );
  if (isY) currentEl.scrollTop = nextScroll;
  else currentEl.scrollLeft = nextScroll;
  measure();
}

function stopDrag(event, { reveal = true } = {}) {
  if (!dragState) return;
  if (event && event.pointerId !== undefined && event.pointerId !== dragState.pointerId) {
    return;
  }
  try {
    dragState.captureEl?.releasePointerCapture?.(dragState.pointerId);
  } catch {
    // Ignore release errors
  }
  dragState = null;
  draggingAxis.value = "";
  if (reveal) revealFromScroll();
}

function syncObservedChildren() {
  if (!resizeObserver || !currentEl || currentEl.tagName === "TEXTAREA") return;
  const nextChildren = new Set(currentEl.children);
  for (const child of observedChildren) {
    if (!nextChildren.has(child)) {
      resizeObserver.unobserve(child);
    }
  }
  for (const child of nextChildren) {
    if (!observedChildren.has(child)) {
      resizeObserver.observe(child);
    }
  }
  observedChildren = nextChildren;
}

function detach() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  stopDrag(undefined, { reveal: false });
  clearTimeout(hideTimer);
  hideTimer = null;
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  if (mutationObserver) {
    mutationObserver.disconnect();
    mutationObserver = null;
  }
  observedChildren.clear();
  if (currentEl) {
    currentEl.removeEventListener("scroll", onScroll);
    currentEl.removeEventListener("input", scheduleMeasure);
    currentEl.removeEventListener("pointermove", onPointerMoveContainer);
    currentEl.removeEventListener("pointerleave", onPointerLeaveContainer);
    currentEl = null;
  }
  showY.value = false;
  showX.value = false;
  scrolling.value = false;
  nearEdgeY.value = false;
  nearEdgeX.value = false;
  hoveringThumb.value = "";
}

function attach(el) {
  detach();
  if (!el) return;
  currentEl = el;
  el.addEventListener("scroll", onScroll, { passive: true });
  el.addEventListener("pointermove", onPointerMoveContainer, { passive: true });
  el.addEventListener("pointerleave", onPointerLeaveContainer, { passive: true });
  if (el.tagName === "TEXTAREA") {
    el.addEventListener("input", scheduleMeasure, { passive: true });
  }
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(scheduleMeasure);
    resizeObserver.observe(el);
    syncObservedChildren();
  }
  if (typeof MutationObserver !== "undefined" && el.tagName !== "TEXTAREA") {
    mutationObserver = new MutationObserver(() => {
      syncObservedChildren();
      scheduleMeasure();
    });
    mutationObserver.observe(el, { childList: true });
  }
  measure();
  void nextTick(scheduleMeasure);
}

watch(
  () => resolveElement(props.target),
  (el) => attach(el),
  { immediate: true, flush: "post" },
);

watch(
  () => [props.axis, props.inset, props.minThumbSize, props.watchKey],
  () => scheduleMeasure(),
  { flush: "post" },
);

onBeforeUnmount(detach);

defineExpose({ update: measure });
</script>

<template>
  <div
    v-if="showY"
    aria-hidden="true"
    class="subgraft-scrollbar-track subgraft-scrollbar-track-y"
    :data-visible="visibleY ? 'true' : 'false'"
    :style="trackStyleY"
  >
    <div
      class="subgraft-scrollbar-thumb subgraft-scrollbar-thumb-y"
      :data-dragging="draggingAxis === 'y' ? 'true' : undefined"
      :style="thumbStyleY"
      @mouseenter="hoveringThumb = 'y'"
      @mouseleave="onThumbLeave('y')"
      @pointerdown="onThumbPointerDown('y', $event)"
      @pointermove="onThumbPointerMove"
      @pointerup="stopDrag"
      @pointercancel="stopDrag"
    />
  </div>

  <div
    v-if="showX"
    aria-hidden="true"
    class="subgraft-scrollbar-track subgraft-scrollbar-track-x"
    :data-visible="visibleX ? 'true' : 'false'"
    :style="trackStyleX"
  >
    <div
      class="subgraft-scrollbar-thumb subgraft-scrollbar-thumb-x"
      :data-dragging="draggingAxis === 'x' ? 'true' : undefined"
      :style="thumbStyleX"
      @mouseenter="hoveringThumb = 'x'"
      @mouseleave="onThumbLeave('x')"
      @pointerdown="onThumbPointerDown('x', $event)"
      @pointermove="onThumbPointerMove"
      @pointerup="stopDrag"
      @pointercancel="stopDrag"
    />
  </div>
</template>
