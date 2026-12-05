import { nextTick, onBeforeUnmount, ref } from "vue";

export function usePopover({
  anchorRef,
  ignoreRefs = [],
  minWidth = 190,
  widthKey = "width",
  align = "left",
  direction = "auto",
  flipThreshold = 200,
  minHeight = 120,
  maxHeight = 360,
  restoreFocusOnEscape = false,
  disabled = () => false,
  onBeforeOpen = null,
} = {}) {
  const open = ref(false);
  const visible = ref(false);
  const placement = ref("bottom");
  const menuRef = ref(null);
  const menuStyle = ref({});

  let closeTimer = null;
  let frameId = 0;
  let repositionFrameId = 0;
  let listenersBound = false;
  let toggleSeq = 0;
  let disposed = false;

  const resolve = (v) => (typeof v === "function" ? v() : v);

  function position() {
    const anchor = anchorRef.value;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const pad = 8;
    const gap = 5;
    const dir = resolve(direction);
    const al = resolve(align);
    const minW = resolve(minWidth);
    const maxViewportWidth = Math.max(0, window.innerWidth - pad * 2);
    const spaceBelow = window.innerHeight - rect.bottom - gap - pad;
    const spaceAbove = rect.top - gap - pad;
    const openAbove =
      dir === "up" ||
      (dir === "auto" && spaceBelow < flipThreshold && spaceAbove > spaceBelow);
    const width = Math.min(
      maxViewportWidth,
      Math.max(rect.width, minW),
    );
    const actualWidth =
      widthKey === "minWidth" && menuRef.value
        ? Math.min(maxViewportWidth, Math.max(width, menuRef.value.offsetWidth || 0))
        : width;
    const rawLeft = al === "right" ? rect.right - actualWidth : rect.left;
    const left = Math.max(
      pad,
      Math.min(rawLeft, window.innerWidth - actualWidth - pad),
    );
    placement.value = openAbove ? "top" : "bottom";
    menuStyle.value = {
      left: `${left}px`,
      [widthKey]: `${width}px`,
      maxHeight: `${Math.min(maxHeight, Math.max(minHeight, openAbove ? spaceAbove : spaceBelow))}px`,
      transformOrigin: `${openAbove ? "bottom" : "top"} ${al === "right" ? "right" : "left"}`,
      ...(openAbove
        ? { bottom: `${window.innerHeight - rect.top + gap}px` }
        : { top: `${rect.bottom + gap}px` }),
    };
  }

  function onOutside(event) {
    if (!open.value) return;
    if (
      anchorRef.value?.contains(event.target) ||
      menuRef.value?.contains(event.target) ||
      ignoreRefs.some((r) => r.value?.contains(event.target))
    ) {
      return;
    }
    close();
  }

  function focusAnchorTrigger() {
    const target = anchorRef.value;
    if (!target) return;
    const focusable = target.matches?.(
      "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])",
    )
      ? target
      : target.querySelector?.(
          "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex=\"-1\"])",
        );
    (focusable || target).focus?.({ preventScroll: true });
  }

  function onWindowKeydown(event) {
    if (!open.value || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close();
    if (restoreFocusOnEscape) {
      focusAnchorTrigger();
    }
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
      if (open.value) position();
    });
  }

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

  function close(immediate = false) {
    toggleSeq++;
    if (!open.value) return;
    cancelAnimationFrame(frameId);
    frameId = 0;
    cancelAnimationFrame(repositionFrameId);
    repositionFrameId = 0;
    clearTimeout(closeTimer);
    closeTimer = null;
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
    if (immediate) finalize();
    else closeTimer = setTimeout(finalize, 170);
  }

  async function toggle() {
    if (disposed || resolve(disabled)) return;
    if (open.value && visible.value) {
      close();
      return;
    }
    const seq = ++toggleSeq;
    clearTimeout(closeTimer);
    closeTimer = null;
    cancelAnimationFrame(frameId);
    frameId = 0;
    onBeforeOpen?.();
    open.value = true;
    bindWindowListeners();
    await nextTick();
    if (disposed || seq !== toggleSeq || !open.value) return;
    position();
    await nextTick();
    if (disposed || seq !== toggleSeq || !open.value) return;
    try {
      if (!menuRef.value?.matches?.(":popover-open")) {
        menuRef.value?.showPopover?.();
      }
    } catch {
      // Fallback to fixed positioning
    }
    if (widthKey === "minWidth") position();
    frameId = requestAnimationFrame(() => {
      frameId = 0;
      if (disposed || seq !== toggleSeq || !open.value) return;
      visible.value = true;
    });
  }

  onBeforeUnmount(() => {
    disposed = true;
    close(true);
  });

  return {
    open,
    visible,
    placement,
    menuRef,
    menuStyle,
    position,
    toggle,
    close,
  };
}
