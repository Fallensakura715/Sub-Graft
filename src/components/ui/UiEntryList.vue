<script setup>
import { dragSortState } from "@/composables/use-drag-sort.js";

defineProps({
  tag: { type: String, default: "div" },
});

const prefersReducedMotion = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;

function onBeforeLeave(el) {
  if (prefersReducedMotion()) return;
  const top = el.offsetTop;
  const left = el.offsetLeft;
  const width = el.offsetWidth;
  const height = el.offsetHeight;
  el.style.position = "absolute";
  el.style.top = `${top}px`;
  el.style.left = `${left}px`;
  el.style.width = `${width}px`;
  el.style.height = `${height}px`;
  el.style.margin = "0";
  el.style.pointerEvents = "none";
  el.style.zIndex = "1";
}

function onEnter(el, done) {
  if (prefersReducedMotion() || dragSortState.isCommitting) {
    done();
    return;
  }
  const anim = el.animate(
    [
      { opacity: 0, transform: "translate3d(0, -6px, 0) scale(0.985)" },
      { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
    ],
    { duration: 220, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
  anim.onfinish = done;
  anim.oncancel = done;
}

function onLeave(el, done) {
  if (prefersReducedMotion()) {
    done();
    return;
  }
  const isExpanded = el.getBoundingClientRect().height > 72;
  const keyframes = isExpanded
    ? [
        {
          opacity: 1,
          clipPath: "inset(0 0 0% 0 round 8px)",
          transform: "translate3d(0, 0, 0) scale(1)",
        },
        {
          opacity: 0,
          clipPath: "inset(0 0 100% 0 round 8px)",
          transform: "translate3d(0, -4px, 0) scale(0.985)",
        },
      ]
    : [
        { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
        { opacity: 0, transform: "translate3d(0, -6px, 0) scale(0.97)" },
      ];
  const anim = el.animate(keyframes, {
    duration: 200,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
  anim.onfinish = done;
  anim.oncancel = done;
}
</script>

<template>
  <TransitionGroup
    :tag="tag"
    move-class="studio-list-move"
    class="relative"
    @before-leave="onBeforeLeave"
    @enter="onEnter"
    @leave="onLeave"
  >
    <slot />
  </TransitionGroup>
</template>
