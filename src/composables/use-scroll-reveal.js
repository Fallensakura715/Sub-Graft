import { onBeforeUnmount, onMounted } from "vue";

/**
 * Briefly reveal the scrollbar thumb only on opted-in `.subgraft-code-scroll` containers
 * while they are actively scrolling.
 */
export function useScrollReveal(hideDelayMs = 800) {
  const timers = new Map();

  function handleAnyScroll(event) {
    const target = event.target;
    if (!(target instanceof Element) || !target.matches(".subgraft-code-scroll")) {
      return;
    }
    if (target.dataset.scrolling !== "true") {
      target.dataset.scrolling = "true";
    }
    const prev = timers.get(target);
    if (prev) clearTimeout(prev);
    timers.set(
      target,
      setTimeout(() => {
        delete target.dataset.scrolling;
        timers.delete(target);
      }, hideDelayMs),
    );
  }

  onMounted(() => {
    window.addEventListener("scroll", handleAnyScroll, {
      capture: true,
      passive: true,
    });
  });

  onBeforeUnmount(() => {
    window.removeEventListener("scroll", handleAnyScroll, true);
    for (const [el, id] of timers) {
      clearTimeout(id);
      delete el.dataset.scrolling;
    }
    timers.clear();
  });
}
