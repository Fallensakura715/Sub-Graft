import { nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";

const prefersReducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Tracks the active item inside a container and produces reactive inline styles
 * for a smooth sliding pill indicator. Snaps on first visible measurement so
 * the indicator never animates in from (0, 0), and re-measures via ResizeObserver
 * whenever layout, fonts, or dependencies change.
 */
export function useSlidingIndicator(containerRef, getActiveEl, deps = () => []) {
  const visible = ref(false);
  const animate = ref(false);
  const style = ref({});

  let hasMeasured = false;
  let ro = null;
  let frameId = 0;

  function applyRect(allowAnimate) {
    const container = containerRef.value;
    const active = getActiveEl?.();
    if (!container || !active || !active.offsetWidth || !active.offsetHeight) {
      visible.value = false;
      hasMeasured = false;
      return;
    }

    const nextStyle = {
      width: `${active.offsetWidth}px`,
      height: `${active.offsetHeight}px`,
      transform: `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`,
    };

    const shouldAnimate = allowAnimate && hasMeasured && !prefersReducedMotion();
    animate.value = shouldAnimate;
    style.value = nextStyle;
    visible.value = true;
    hasMeasured = true;
    if (!shouldAnimate) {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(() => {
        if (hasMeasured && !prefersReducedMotion()) animate.value = true;
      });
    }
  }

  async function sync(allowAnimate = true) {
    await nextTick();
    applyRect(allowAnimate);
  }

  onMounted(() => {
    void sync(false);
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(() => {
        // Snap on container resize or reveal-from-hidden (0 -> >0)
        applyRect(false);
      });
      if (containerRef.value) ro.observe(containerRef.value);
    }
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(() => applyRect(false));
    }
  });

  watch(
    containerRef,
    (el, prev) => {
      if (ro) {
        if (prev) ro.unobserve(prev);
        if (el) ro.observe(el);
      }
      if (el) void sync(false);
    },
  );

  watch(deps, () => void sync(true), { deep: true });

  onBeforeUnmount(() => {
    cancelAnimationFrame(frameId);
    ro?.disconnect();
    ro = null;
  });

  return { style, visible, animate, sync };
}
