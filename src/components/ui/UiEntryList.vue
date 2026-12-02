<script setup>
import { nextTick } from "vue";
import { dragSortState } from "@/composables/use-drag-sort.js";

defineProps({
  tag: { type: String, default: "div" },
});

const entering = new WeakMap();
let leavePositions;

const prefersReducedMotion = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

function onBeforeLeave(el) {
  el.inert = true;
  el.dataset.listLeaving = "";
  if (prefersReducedMotion()) return;

  // Capture the whole list before the first departing row leaves the layout.
  if (!leavePositions) {
    leavePositions = new Map([...el.parentElement.children].map((child) => [
      child,
      {
        top: `${child.offsetTop}px`,
        left: `${child.offsetLeft}px`,
        width: `${child.offsetWidth}px`,
        height: `${child.offsetHeight}px`,
      },
    ]));
    void nextTick(() => { leavePositions = undefined; });
  }
  Object.assign(el.style, leavePositions.get(el), {
    position: "absolute",
    boxSizing: "border-box",
    margin: "0",
    pointerEvents: "none",
  });
}

function onEnter(el, done) {
  if (prefersReducedMotion() || dragSortState.isCommitting) {
    done();
    return;
  }
  const animation = el.animate({ opacity: [0, 1] }, {
    duration: 180,
    easing: "ease-out",
  });
  entering.set(el, animation);
  animation.onfinish = () => {
    entering.delete(el);
    done();
  };
}

function onLeave(el, done) {
  const opacity = getComputedStyle(el).opacity;
  entering.get(el)?.cancel();
  entering.delete(el);
  if (prefersReducedMotion()) {
    done();
    return;
  }
  const animation = el.animate({ opacity: [opacity, 0] }, {
    duration: 140,
    easing: "ease-out",
  });
  animation.onfinish = done;
  animation.oncancel = done;
}
</script>

<template>
  <TransitionGroup
    :tag="tag"
    :css="false"
    move-class="subgraft-list-move"
    class="relative"
    @before-leave="onBeforeLeave"
    @enter="onEnter"
    @leave="onLeave"
  >
    <slot />
  </TransitionGroup>
</template>
