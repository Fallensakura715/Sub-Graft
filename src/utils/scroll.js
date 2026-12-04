export function prefersReducedMotion() {
  return (
    typeof matchMedia === "function" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function revealExpanded(element) {
  if (!element) return;
  let scroller = element.parentElement;
  while (scroller) {
    if (
      ["auto", "scroll"].includes(getComputedStyle(scroller).overflowY) &&
      scroller.scrollHeight > scroller.clientHeight + 2
    ) {
      break;
    }
    scroller = scroller.parentElement;
  }
  if (!scroller) return;
  const bounds = scroller.getBoundingClientRect();
  const rect = element.getBoundingClientRect();
  const padding = 18;
  const top = Math.min(
    rect.bottom - bounds.bottom + padding,
    rect.top - bounds.top - padding,
  );
  if (top <= 2) return;
  scroller.scrollBy({
    top,
    behavior: prefersReducedMotion() ? "auto" : "smooth",
  });
}
