import { onBeforeUnmount, onMounted } from "vue";

/**
 * Default-hidden scrollbars: briefly reveal the thumb only on elements actively scrolling.
 */
export function useScrollReveal(hideDelayMs = 800) {
  const timers = new WeakMap();

  function handleAnyScroll(event) {
    const target = event.target;
    if (!(target instanceof Element)) return;
    target.dataset.scrolling = "true";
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
  });
}
