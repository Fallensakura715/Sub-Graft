const selector = '[data-motion-key], .entry-card:has(> details[data-entry-key])';
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const viewKey = root => [root.dataset.route, ...Array.from(root.querySelectorAll("[data-view-key]"), element => element.dataset.viewKey)].join("/");

export function bindEntryDisclosure(details, onToggle, onSettled) {
  const summary = details.querySelector(":scope > summary");
  const editor = details.querySelector(":scope > .entry-editor");
  let expanded = details.open;
  let motion;

  summary.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    expanded = !expanded;
    onToggle(expanded);

    const from = details.getBoundingClientRect().height;
    motion?.cancel();
    details.classList.toggle("entry-collapsing", !expanded);
    editor.inert = !expanded;
    if (expanded) details.open = true;
    const to = expanded ? details.getBoundingClientRect().height : summary.getBoundingClientRect().height;
    const finish = () => {
      details.open = expanded;
      details.classList.remove("entry-collapsing");
      if (details.isConnected) onSettled(expanded);
    };
    if (reducedMotion() || Math.abs(to - from) < 1) {
      finish();
      return;
    }
    motion = details.animate(
      [{ height: `${from}px`, overflow: "hidden" }, { height: `${to}px`, overflow: "hidden" }],
      { duration: 180, easing: "cubic-bezier(.2,.75,.25,1)" },
    );
    motion.onfinish = finish;
  });
}

function visibleRows(root) {
  const rows = new Map();
  const clip = root.getBoundingClientRect();
  for (const element of root.querySelectorAll(selector)) {
    const key = element.dataset.motionKey || element.firstElementChild.dataset.entryKey;
    const rect = element.getBoundingClientRect();
    if (!rect.height || !rect.width || rect.bottom <= clip.top || rect.top >= clip.bottom) continue;
    const list = element.closest(".source-list");
    if (list && (rect.bottom <= list.getBoundingClientRect().top || rect.top >= list.getBoundingClientRect().bottom)) continue;
    // A list can contain duplicate string values, e.g. duplicate resolver URLs.
    let occurrence = 0;
    while (rows.has(key + "/" + occurrence)) occurrence++;
    rows.set(key + "/" + occurrence, { element, rect });
  }
  return rows;
}

export function captureEntryMotion(root) {
  if (!root || reducedMotion()) return null;
  return { key: viewKey(root), rows: visibleRows(root) };
}

export function playEntryMotion(root, previous) {
  if (!root || !previous || reducedMotion() || previous.key !== viewKey(root)) return;
  const rows = visibleRows(root);
  const removed = [...previous.rows].filter(([key]) => !rows.has(key));
  const added = [...rows].filter(([key]) => !previous.rows.has(key));
  if (!removed.length && !added.length) return;
  const timing = { duration: 160, easing: "ease-out" };
  for (const [, { element }] of added)
    element.animate([{ opacity: 0, translate: "0 -5px" }, { opacity: 1, translate: "0 0" }], timing);
  for (const [key, { element, rect }] of rows) {
    const old = previous.rows.get(key)?.rect;
    if (old && Math.abs(old.top - rect.top) > 1)
      element.animate([{ translate: `0 ${old.top - rect.top}px` }, { translate: "0 0" }], timing);
  }
  // Draw the outgoing row above the new layout; the data change itself is immediate.
  for (const [, { element, rect }] of removed) {
    const ghost = element.cloneNode(true);
    ghost.querySelectorAll("[id], [popover]").forEach(node => {
      node.removeAttribute("id");
      if (node.hasAttribute("popover")) node.remove();
    });
    ghost.removeAttribute("id");
    ghost.removeAttribute("data-motion-key");
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.classList.add("entry-leaving");
    Object.assign(ghost.style, { top: `${rect.top}px`, left: `${rect.left}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    document.body.append(ghost);
    const animation = ghost.animate([{ opacity: 0.75 }, { opacity: 0, translate: "0 -6px" }], timing);
    animation.finished.then(() => ghost.remove(), () => ghost.remove());
  }
}
