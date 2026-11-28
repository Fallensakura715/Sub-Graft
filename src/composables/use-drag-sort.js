import { nextTick, onBeforeUnmount, onMounted } from "vue";

const SMOOTH_EASE = "cubic-bezier(0.2, 0.9, 0.2, 1)";
const SIBLING_TRANSITION = `transform 200ms ${SMOOTH_EASE}`;

const prefersReducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Shared flag so <UiEntryList> skips TransitionGroup FLIP moves while
 * drag-and-drop commits a reorder (siblings have already glided into place).
 */
export const dragSortState = {
  isCommitting: false,
};

function createFloatingCopy(card, rect) {
  const clone = card.cloneNode(true);
  const srcFields = card.querySelectorAll("input, textarea, select");
  const dstFields = clone.querySelectorAll("input, textarea, select");
  srcFields.forEach((src, idx) => {
    const dst = dstFields[idx];
    if (!dst) return;
    if (
      src instanceof HTMLInputElement &&
      (src.type === "checkbox" || src.type === "radio")
    ) {
      dst.checked = src.checked;
    } else if ("value" in dst) {
      dst.value = src.value;
    }
  });
  clone.querySelectorAll("[id], [popover]").forEach((node) => {
    node.removeAttribute("id");
    if (node.hasAttribute("popover")) node.remove();
  });
  clone.removeAttribute("id");
  clone.removeAttribute("data-sort-zone");
  clone.removeAttribute("data-sort-index");
  clone.removeAttribute("data-sort-add");
  clone.removeAttribute("data-drag-grid");
  clone.removeAttribute("data-drag-single");
  clone.setAttribute("aria-hidden", "true");
  clone.inert = true;
  Object.assign(clone.style, {
    position: "fixed",
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
    margin: "0",
    zIndex: "9999",
    pointerEvents: "none",
    boxSizing: "border-box",
    transition: "none",
    transform: "translate3d(0, 0, 0)",
  });
  clone.classList.add("is-dragging-floating");
  document.body.appendChild(clone);
  return clone;
}

/**
 * Viewport-free pointer drag-and-drop reordering for Vue lists, grids, and tag lists
 * marked with `[data-sort-zone][data-sort-index]`.
 *
 * - Lifts a fixed floating copy onto document.body so cards are never clipped by
 *   scroll containers, panels, or the app window frame.
 * - Tracks the pointer 1:1 with zero damping or rubber-band clamping.
 * - Glides siblings purely with CSS transforms during drag (zero Vue DOM fighting),
 *   commits synchronously on drop, and settles smoothly into the resting slot.
 */
export function useDragSort(onCommit) {
  let drag = null;
  let settling = null;
  let dragEndedAt = 0;

  function zonePeers(zone) {
    return [
      ...document.querySelectorAll(
        `[data-sort-zone="${CSS.escape(zone)}"][data-sort-index]`,
      ),
    ];
  }

  function canStartDrag(event, card) {
    const target = event.target;
    if (!(target instanceof Element)) return false;

    if (
      target.closest(
        'input, textarea, select, a, [role="switch"], [data-no-drag], [popover]',
      )
    ) {
      return false;
    }

    const handle = card.querySelector("[data-drag-handle]");
    if (handle) {
      if (!handle.contains(target)) return false;
      if (
        event.pointerType === "touch" &&
        !target.closest("[data-touch-drag-handle]")
      ) {
        return false;
      }
      const closestBtn = target.closest("button");
      if (closestBtn && closestBtn !== handle) return false;
      return true;
    }

    if (target.closest("button, label")) return false;
    return true;
  }

  function clearPeerStyles(peers) {
    for (const peer of peers) {
      peer.style.transform = "";
      peer.style.transition = "";
      peer.classList.remove("is-drag-source");
    }
  }

  function listRestingTop(activeDrag, pos) {
    const { slots, fromPos, gap } = activeDrag;
    let top = slots[0].top;
    let idx = 0;
    for (let slot = 0; slot < pos; slot++) {
      if (idx === fromPos) idx++;
      top += slots[idx].height + gap;
      idx++;
    }
    return top;
  }

  function applySiblingTransforms(activeDrag) {
    const { peers, slots, fromPos, targetPos, isGrid, gap } = activeDrag;
    const transition = prefersReducedMotion() ? "none" : SIBLING_TRANSITION;
    const dragStride = slots[fromPos].height + gap;

    for (let i = 0; i < peers.length; i++) {
      if (i === fromPos) continue;
      const peer = peers[i];
      let tx = 0;
      let ty = 0;

      if (isGrid) {
        let newSlot = i;
        if (targetPos > fromPos && i > fromPos && i <= targetPos) {
          newSlot = i - 1;
        } else if (targetPos < fromPos && i >= targetPos && i < fromPos) {
          newSlot = i + 1;
        }
        tx = slots[newSlot].left - slots[i].left;
        ty = slots[newSlot].top - slots[i].top;
      } else {
        if (targetPos > fromPos && i > fromPos && i <= targetPos) {
          ty = -dragStride;
        } else if (targetPos < fromPos && i >= targetPos && i < fromPos) {
          ty = dragStride;
        }
      }

      peer.style.transition = transition;
      peer.style.transform =
        tx || ty ? `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)` : "";
    }
  }

  function evaluateListTarget(activeDrag, desiredTop) {
    const { slots, fromPos, gap } = activeDrag;
    const count = slots.length;
    let pos = activeDrag.targetPos;

    const siblingAt = (visualIdx) => {
      if (visualIdx < pos) {
        return visualIdx < fromPos ? slots[visualIdx] : slots[visualIdx + 1];
      }
      return visualIdx <= fromPos ? slots[visualIdx - 1] : slots[visualIdx];
    };

    let guard = 0;
    while (guard++ < count) {
      const restTop = listRestingTop(activeDrag, pos);
      if (pos > 0) {
        const prevSlot = siblingAt(pos - 1);
        const stride = prevSlot.height + gap;
        if (desiredTop < restTop - stride * 0.5) {
          pos--;
          continue;
        }
      }
      if (pos < count - 1) {
        const nextSlot = siblingAt(pos + 1);
        const stride = nextSlot.height + gap;
        if (desiredTop > restTop + stride * 0.5) {
          pos++;
          continue;
        }
      }
      break;
    }

    if (pos !== activeDrag.targetPos) {
      activeDrag.targetPos = pos;
      applySiblingTransforms(activeDrag);
    }
  }

  function evaluateGridTarget(activeDrag, pointerContentX, pointerContentY) {
    const { slots } = activeDrag;
    let nextPos = -1;

    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      if (
        pointerContentX >= s.left &&
        pointerContentX <= s.right &&
        pointerContentY >= s.top &&
        pointerContentY <= s.bottom
      ) {
        nextPos = i;
        break;
      }
    }

    if (nextPos < 0) {
      let bestDist = Infinity;
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const cx = (s.left + s.right) / 2;
        const cy = (s.top + s.bottom) / 2;
        const dist = Math.hypot(pointerContentX - cx, pointerContentY - cy);
        if (dist < bestDist) {
          bestDist = dist;
          nextPos = i;
        }
      }
    }

    if (nextPos >= 0 && nextPos !== activeDrag.targetPos) {
      activeDrag.targetPos = nextPos;
      applySiblingTransforms(activeDrag);
    }
  }

  function updateDrag(activeDrag) {
    if (!activeDrag?.active || !activeDrag.floatingEl?.isConnected) return;

    const dx = activeDrag.lastX - activeDrag.originX;
    const dy = activeDrag.lastY - activeDrag.originY;

    // 1:1 direct cursor following — zero damping, zero clamping
    activeDrag.currentDx = dx;
    activeDrag.currentDy = dy;
    activeDrag.floatingEl.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0)`;

    const scrollTop = activeDrag.scrollEl
      ? activeDrag.scrollEl.scrollTop
      : window.scrollY;
    const scrollLeft = activeDrag.scrollEl
      ? activeDrag.scrollEl.scrollLeft
      : window.scrollX;

    const scrollDeltaY = scrollTop - activeDrag.startScrollTop;
    const scrollDeltaX = scrollLeft - activeDrag.startScrollLeft;

    if (activeDrag.isGrid) {
      const pointerContentX = dx + activeDrag.pointerStartContentX + scrollDeltaX;
      const pointerContentY = dy + activeDrag.pointerStartContentY + scrollDeltaY;
      evaluateGridTarget(activeDrag, pointerContentX, pointerContentY);
    } else {
      const startSlot = activeDrag.slots[activeDrag.fromPos];
      const desiredTop = startSlot.top + dy + scrollDeltaY;
      evaluateListTarget(activeDrag, desiredTop);
    }
  }

  function tick() {
    if (!drag?.active) return;
    const scrollArea = drag.scrollEl;
    const edge = 56;
    let speed = 0;

    if (scrollArea) {
      const bounds = scrollArea.getBoundingClientRect();
      const distBottom = bounds.bottom - drag.lastY;
      const distTop = drag.lastY - bounds.top;
      if (distBottom < edge && scrollArea.scrollTop + scrollArea.clientHeight < scrollArea.scrollHeight) {
        const ratio = Math.min(1, Math.max(0, 1 - Math.max(0, distBottom) / edge));
        speed = Math.pow(ratio, 1.4) * 14;
      } else if (distTop < edge && scrollArea.scrollTop > 0) {
        const ratio = Math.min(1, Math.max(0, 1 - Math.max(0, distTop) / edge));
        speed = -Math.pow(ratio, 1.4) * 14;
      }
      if (speed) {
        scrollArea.scrollBy(0, speed);
        updateDrag(drag);
      }
    }

    drag.rafId = requestAnimationFrame(tick);
  }

  function activateDrag(activeDrag, event) {
    const peers = zonePeers(activeDrag.zone);
    const fromPos = peers.indexOf(activeDrag.card);
    const minPeers = activeDrag.allowSingle ? 1 : 2;
    if (peers.length < minPeers || fromPos < 0) {
      drag = null;
      return false;
    }

    const scrollEl = activeDrag.card.closest("[data-drag-scroll], #main-content");
    const startScrollTop = scrollEl ? scrollEl.scrollTop : window.scrollY;
    const startScrollLeft = scrollEl ? scrollEl.scrollLeft : window.scrollX;

    const slots = peers.map((peer) => {
      const r = peer.getBoundingClientRect();
      return {
        left: r.left + startScrollLeft,
        top: r.top + startScrollTop,
        right: r.right + startScrollLeft,
        bottom: r.bottom + startScrollTop,
        width: r.width,
        height: r.height,
        sortIndex: Number(peer.dataset.sortIndex),
      };
    });

    let gap = 8;
    if (slots.length >= 2 && !activeDrag.isGrid) {
      const measuredGap = slots[1].top - slots[0].bottom;
      if (Number.isFinite(measuredGap) && measuredGap >= 0 && measuredGap < 48) {
        gap = measuredGap;
      }
    }

    const startRect = activeDrag.card.getBoundingClientRect();
    const floatingEl = createFloatingCopy(activeDrag.card, startRect);

    activeDrag.active = true;
    activeDrag.peers = peers;
    activeDrag.slots = slots;
    activeDrag.fromPos = fromPos;
    activeDrag.targetPos = fromPos;
    activeDrag.gap = gap;
    activeDrag.scrollEl = scrollEl;
    activeDrag.startScrollTop = startScrollTop;
    activeDrag.startScrollLeft = startScrollLeft;
    activeDrag.startRect = startRect;
    activeDrag.floatingEl = floatingEl;
    activeDrag.pointerStartContentX = activeDrag.originX + startScrollLeft;
    activeDrag.pointerStartContentY = activeDrag.originY + startScrollTop;

    document.body.classList.add("is-drag-grabbing");
    activeDrag.card.classList.add("is-drag-source");

    const captureHost = document.getElementById("app") || document.body;
    activeDrag.captureHost = captureHost;
    try {
      captureHost.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic events without active browser pointer capture
    }

    activeDrag.rafId = requestAnimationFrame(tick);
    return true;
  }

  function handleDragStart(event) {
    if (
      event.target instanceof Element &&
      event.target.closest("[data-sort-zone]")
    ) {
      event.preventDefault();
    }
  }

  function handleClickCapture(event) {
    if (Date.now() - dragEndedAt < 320) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function handlePointerDown(event) {
    if (event.button !== 0) return;
    if (settling) settling.flush();

    const card =
      event.target instanceof Element
        ? event.target.closest("[data-sort-zone][data-sort-index]")
        : null;
    if (!card || !canStartDrag(event, card)) return;

    const zone = card.dataset.sortZone;
    const fromIndex = Number(card.dataset.sortIndex);
    const allowSingle = card.dataset.dragSingle === "true";
    if (!zone || !Number.isInteger(fromIndex)) return;
    if (zonePeers(zone).length < (allowSingle ? 1 : 2)) return;

    drag = {
      zone,
      card,
      isGrid: card.dataset.dragGrid === "true",
      allowSingle,
      pointerId: event.pointerId,
      originX: event.clientX,
      originY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      active: false,
      peers: [],
      slots: [],
      fromPos: -1,
      targetPos: -1,
      gap: 8,
      scrollEl: null,
      startScrollTop: 0,
      startScrollLeft: 0,
      startRect: null,
      floatingEl: null,
      pointerStartContentX: 0,
      pointerStartContentY: 0,
      currentDx: 0,
      currentDy: 0,
      captureHost: null,
      rafId: 0,
    };
  }

  function handlePointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.originX;
    const dy = event.clientY - drag.originY;

    if (!drag.active) {
      if (Math.hypot(dx, dy) < 4) return;
      if (!activateDrag(drag, event)) return;
    }

    event.preventDefault();
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    updateDrag(drag);
  }

  function finishDrag(cancelled = false, immediate = false) {
    if (!drag) return;
    const activeDrag = drag;
    drag = null;

    if (!activeDrag.active) return;
    activeDrag.active = false;
    cancelAnimationFrame(activeDrag.rafId);
    document.body.classList.remove("is-drag-grabbing");
    dragEndedAt = Date.now();

    if (activeDrag.captureHost?.hasPointerCapture?.(activeDrag.pointerId)) {
      try {
        activeDrag.captureHost.releasePointerCapture(activeDrag.pointerId);
      } catch {
        // Ignore
      }
    }

    const fromSlot = activeDrag.slots[activeDrag.fromPos];
    const targetSlot = activeDrag.slots[activeDrag.targetPos];
    const isAddRow = activeDrag.card.dataset.sortAdd === "true";
    const addPeerIdx = activeDrag.peers.findIndex(
      (el) => el.dataset.sortAdd === "true",
    );
    const hasAddRow = addPeerIdx >= 0;

    let changed = false;
    let commitFrom = fromSlot?.sortIndex;
    let commitTo = targetSlot?.sortIndex;
    let commitMeta = undefined;

    if (!cancelled && activeDrag.fromPos !== activeDrag.targetPos) {
      if (isAddRow) {
        changed = true;
        commitFrom = activeDrag.fromPos;
        commitTo = activeDrag.targetPos;
        commitMeta = { type: "add-row" };
      } else if (hasAddRow) {
        const nextPeers = [...activeDrag.peers];
        const [moved] = nextPeers.splice(activeDrag.fromPos, 1);
        nextPeers.splice(activeDrag.targetPos, 0, moved);
        const nextAddPos = nextPeers.findIndex(
          (el) => el.dataset.sortAdd === "true",
        );
        const nextItemIndex = nextPeers
          .slice(0, activeDrag.targetPos)
          .filter((el) => el.dataset.sortAdd !== "true").length;
        commitFrom = fromSlot.sortIndex;
        commitTo = nextItemIndex;
        commitMeta = {
          type: "item",
          ...(nextAddPos !== addPeerIdx ? { nextAddPos } : {}),
        };
        changed = commitFrom !== commitTo || nextAddPos !== addPeerIdx;
      } else if (
        Number.isInteger(fromSlot?.sortIndex) &&
        Number.isInteger(targetSlot?.sortIndex)
      ) {
        changed = true;
      }
    }

    const card = activeDrag.card;
    const floatingEl = activeDrag.floatingEl;
    const startRect = activeDrag.startRect;
    const dropDx = activeDrag.currentDx;
    const dropDy = activeDrag.currentDy;

    // Clear sibling transforms first; keep source hidden briefly if we animate settle
    const shouldAnimate =
      !immediate &&
      !prefersReducedMotion() &&
      Boolean(floatingEl?.isConnected) &&
      Boolean(card?.isConnected);

    for (const peer of activeDrag.peers) {
      peer.style.transform = "";
      peer.style.transition = "";
      if (!shouldAnimate || peer !== card) {
        peer.classList.remove("is-drag-source");
      }
    }

    if (changed && onCommit) {
      dragSortState.isCommitting = true;
      document.body.classList.add("is-drag-committing");
      onCommit(activeDrag.zone, commitFrom, commitTo, commitMeta);
    }

    const releaseCommitFlag = () => {
      dragSortState.isCommitting = false;
      document.body.classList.remove("is-drag-committing");
    };

    if (!shouldAnimate) {
      floatingEl?.remove();
      card?.classList.remove("is-drag-source");
      if (changed) void nextTick(releaseCommitFlag);
      return;
    }

    // Settle the floating copy cleanly onto the resting slot without container clipping
    void nextTick(() => {
      if (changed) requestAnimationFrame(releaseCommitFlag);

      if (!card.isConnected || !floatingEl.isConnected) {
        floatingEl?.remove();
        card?.classList.remove("is-drag-source");
        return;
      }

      const toRect = card.getBoundingClientRect();
      const targetDx = toRect.left - startRect.left;
      const targetDy = toRect.top - startRect.top;

      if (
        Math.abs(dropDx - targetDx) < 0.5 &&
        Math.abs(dropDy - targetDy) < 0.5
      ) {
        floatingEl.remove();
        card.classList.remove("is-drag-source");
        return;
      }

      const fromShadow = getComputedStyle(floatingEl).boxShadow;
      const anim = floatingEl.animate(
        [
          {
            transform: `translate3d(${dropDx.toFixed(2)}px, ${dropDy.toFixed(2)}px, 0)`,
            boxShadow: fromShadow,
          },
          {
            transform: `translate3d(${targetDx.toFixed(2)}px, ${targetDy.toFixed(2)}px, 0)`,
            boxShadow: "0 0 0 transparent",
          },
        ],
        { duration: 160, easing: SMOOTH_EASE },
      );

      let finalized = false;
      const done = () => {
        if (finalized) return;
        finalized = true;
        floatingEl.remove();
        card.classList.remove("is-drag-source");
        if (settling?.anim === anim) settling = null;
      };

      settling = {
        anim,
        flush: () => {
          anim.cancel();
          done();
        },
      };
      anim.finished.then(done, done);
    });
  }

  function handlePointerUp(event) {
    if (drag && event.pointerId === drag.pointerId) finishDrag(false);
  }

  function handlePointerCancel(event) {
    if (
      drag &&
      (event.pointerId === undefined || event.pointerId === drag.pointerId)
    ) {
      finishDrag(true);
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Escape" && drag?.active) finishDrag(true);
  }

  function handleBlur() {
    if (drag?.active) finishDrag(true);
  }

  onMounted(() => {
    window.addEventListener("dragstart", handleDragStart);
    window.addEventListener("click", handleClickCapture, true);
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("pointermove", handlePointerMove, {
      passive: false,
    });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("blur", handleBlur);
  });

  onBeforeUnmount(() => {
    settling?.flush();
    finishDrag(true, true);
    window.removeEventListener("dragstart", handleDragStart);
    window.removeEventListener("click", handleClickCapture, true);
    window.removeEventListener("pointerdown", handlePointerDown);
    window.removeEventListener("pointermove", handlePointerMove);
    window.removeEventListener("pointerup", handlePointerUp);
    window.removeEventListener("pointercancel", handlePointerCancel);
    window.removeEventListener("keydown", handleKeyDown);
    window.removeEventListener("blur", handleBlur);
  });
}
