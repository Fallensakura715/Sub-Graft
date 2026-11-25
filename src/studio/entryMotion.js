const selector = '[data-motion-key], .entry-card:has(> details[data-entry-key])';
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const viewKey = (root) =>
  [
    root.dataset.route,
    ...Array.from(root.querySelectorAll("[data-view-key]"), (element) => element.dataset.viewKey),
  ].join("/");

function bindAnimatedDetails(details, bodySelector, collapsingClass, onToggle, onSettled) {
  const summary = details.querySelector(":scope > summary");
  const body = details.querySelector(bodySelector);
  if (!summary || !body) return;
  let motion;

  summary.addEventListener("click", (event) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    const currentlyExpanded = details.open && !details.classList.contains(collapsingClass);
    const expanded = !currentlyExpanded;
    onToggle?.(expanded);

    const from = details.getBoundingClientRect().height;
    motion?.cancel();
    details.classList.toggle(collapsingClass, !expanded);
    body.inert = !expanded;
    if (expanded) {
      details.open = true;
      for (const group of details.querySelectorAll(".choice-group[data-choice-key]")) {
        const indicator = group.querySelector(":scope > .choice-indicator");
        const active = group.querySelector('input[type="radio"]:checked')?.closest(".choice-option");
        if (indicator && active && active.offsetWidth > 0) {
          positionIndicator(indicator, measureBox(active), null);
        }
      }
    }
    const to = expanded
      ? details.getBoundingClientRect().height
      : summary.getBoundingClientRect().height;
    const finish = () => {
      details.open = expanded;
      details.classList.remove(collapsingClass);
      if (details.isConnected) onSettled?.(expanded);
    };
    if (reducedMotion() || Math.abs(to - from) < 1) {
      finish();
      return;
    }
    if (expanded) {
      body.animate(
        [
          { opacity: 0, transform: "translateY(-4px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 190, easing: "cubic-bezier(.22,1,.36,1)" },
      );
    }
    motion = details.animate(
      [
        { height: `${from}px`, overflow: "hidden" },
        { height: `${to}px`, overflow: "hidden" },
      ],
      { duration: 200, easing: "cubic-bezier(.22,1,.36,1)" },
    );
    motion.onfinish = finish;
  });
}

export function bindEntryDisclosure(details, onToggle, onSettled) {
  bindAnimatedDetails(details, ":scope > .entry-editor", "entry-collapsing", onToggle, onSettled);
}

export function bindSecondaryDisclosure(details, onToggle) {
  bindAnimatedDetails(details, ":scope > .more-options-body", "disclosure-collapsing", onToggle);
}

function positionIndicator(indicator, rect, animateFrom) {
  const apply = (r) => {
    indicator.style.width = `${r.width}px`;
    if (r.height !== undefined) indicator.style.height = `${r.height}px`;
    indicator.style.transform = `translate3d(${r.x}px, ${r.y}px, 0)`;
  };
  if (
    animateFrom &&
    !reducedMotion() &&
    (Math.abs(animateFrom.x - rect.x) > 0.5 ||
      Math.abs(animateFrom.y - rect.y) > 0.5 ||
      Math.abs(animateFrom.width - rect.width) > 0.5 ||
      Math.abs((animateFrom.height ?? 0) - (rect.height ?? 0)) > 0.5)
  ) {
    indicator.style.transition = "none";
    apply(animateFrom);
    indicator.style.opacity = "1";
    void indicator.offsetWidth;
    indicator.style.transition = "";
    apply(rect);
  } else {
    indicator.style.transition = "none";
    apply(rect);
    indicator.style.opacity = "1";
    void indicator.offsetWidth;
    indicator.style.transition = "";
  }
}

function measureBox(item) {
  return {
    x: item.offsetLeft,
    y: item.offsetTop,
    width: item.offsetWidth,
    height: item.offsetHeight,
  };
}

export function syncSlidingIndicators(root, indicatorRects, { animate = true } = {}) {
  if (!root || !indicatorRects) return;

  // 1. Segmented choice controls (sliding pill)
  for (const group of root.querySelectorAll(".choice-group[data-choice-key]")) {
    const indicator = group.querySelector(":scope > .choice-indicator");
    const key = "choice:" + group.dataset.choiceKey;
    const update = (allowPrev) => {
      const active = group.querySelector('input[type="radio"]:checked')?.closest(".choice-option");
      if (!indicator || !active || !active.offsetWidth) {
        if (indicator) indicator.style.opacity = "0";
        return;
      }
      const next = measureBox(active);
      const prev = allowPrev ? indicatorRects.get(key) : null;
      positionIndicator(indicator, next, prev);
      indicatorRects.set(key, next);
    };
    update(animate);
    if (!group.dataset.indicatorBound) {
      group.dataset.indicatorBound = "true";
      group.addEventListener("change", () => {
        const active = group.querySelector('input[type="radio"]:checked')?.closest(".choice-option");
        if (!indicator || !active) return;
        const next = measureBox(active);
        indicator.style.width = `${next.width}px`;
        indicator.style.height = `${next.height}px`;
        indicator.style.transform = `translate3d(${next.x}px, ${next.y}px, 0)`;
        indicator.style.opacity = "1";
        indicatorRects.set(key, next);
      });
    }
  }

  // 2. Workspace sub-tabs (unified pill slider matching Mihomo DNS)
  for (const bar of root.querySelectorAll(".workspace-tabs > .tabs[data-tab-group]")) {
    const indicator = bar.querySelector(":scope > .tabs-indicator");
    const active = bar.querySelector(":scope > .tab.active");
    if (!indicator || !active) continue;
    const key = "tabs:" + bar.dataset.tabGroup;
    const next = measureBox(active);
    const prev = animate ? indicatorRects.get(key) : null;
    positionIndicator(indicator, next, prev);
    indicatorRects.set(key, next);
  }

  // 3. Sidebar config navigation
  const nav = root.querySelector(".config-nav");
  if (nav) {
    const indicator = nav.querySelector(":scope > .nav-indicator");
    const active = nav.querySelector(":scope > .nav.active");
    if (indicator && active) {
      const key = "sidebar:config-nav";
      const next = measureBox(active);
      const prev = animate ? indicatorRects.get(key) : null;
      positionIndicator(indicator, next, prev);
      indicatorRects.set(key, next);
    }
  }
}

function visibleRows(root) {
  const rows = new Map();
  const clip = root.getBoundingClientRect();
  for (const element of root.querySelectorAll(selector)) {
    const key = element.dataset.motionKey || element.firstElementChild?.dataset.entryKey;
    if (!key) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.height || !rect.width || rect.bottom <= clip.top || rect.top >= clip.bottom) continue;
    const list = element.closest(".source-list");
    if (
      list &&
      (rect.bottom <= list.getBoundingClientRect().top ||
        rect.top >= list.getBoundingClientRect().bottom)
    )
      continue;
    let occurrence = 0;
    while (rows.has(key + "/" + occurrence)) occurrence++;
    rows.set(key + "/" + occurrence, { element, rect });
  }
  return rows;
}

export function captureEntryMotion(root) {
  if (!root || reducedMotion()) return null;
  return { route: root.dataset.route, key: viewKey(root), rows: visibleRows(root) };
}

export function playEntryMotion(root, previous) {
  if (!root || !previous || reducedMotion()) return;
  if (previous.route !== root.dataset.route) {
    root.animate(
      [
        { opacity: 0, transform: "translateY(6px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" },
    );
    return;
  }
  if (previous.key !== viewKey(root)) {
    const targets = root.querySelectorAll(".workspace > .content > :not(.workspace-tabs)");
    for (const el of targets) {
      el.animate(
        [
          { opacity: 0, transform: "translateY(5px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 200, easing: "cubic-bezier(.22,1,.36,1)" },
      );
    }
    return;
  }
  const rows = visibleRows(root);
  const removed = [...previous.rows].filter(([key]) => !rows.has(key));
  const added = [...rows].filter(([key]) => !previous.rows.has(key));
  if (!removed.length && !added.length) return;
  const timing = { duration: 180, easing: "cubic-bezier(.22,1,.36,1)" };
  for (const [, { element }] of added)
    element.animate([{ opacity: 0, translate: "0 -6px" }, { opacity: 1, translate: "0 0" }], timing);
  for (const [key, { element, rect }] of rows) {
    const old = previous.rows.get(key)?.rect;
    if (old && Math.abs(old.top - rect.top) > 1)
      element.animate([{ translate: `0 ${old.top - rect.top}px` }, { translate: "0 0" }], timing);
  }
  for (const [, { element, rect }] of removed) {
    const ghost = element.cloneNode(true);
    ghost.querySelectorAll("[id], [popover]").forEach((node) => {
      node.removeAttribute("id");
      if (node.hasAttribute("popover")) node.remove();
    });
    ghost.removeAttribute("id");
    ghost.removeAttribute("data-motion-key");
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    ghost.classList.add("entry-leaving");
    Object.assign(ghost.style, {
      top: `${rect.top}px`,
      left: `${rect.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    document.body.append(ghost);
    const animation = ghost.animate(
      [{ opacity: 0.75 }, { opacity: 0, translate: "0 -6px" }],
      timing,
    );
    animation.finished.then(
      () => ghost.remove(),
      () => ghost.remove(),
    );
  }
}
