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

    const wasVisible = details.open;
    const liveRect = wasVisible ? body.getBoundingClientRect() : null;
    const liveCs = wasVisible ? getComputedStyle(body) : null;
    const fromState = wasVisible
      ? {
          height: `${liveRect.height}px`,
          paddingTop: liveCs.paddingTop,
          paddingBottom: liveCs.paddingBottom,
          borderTopWidth: liveCs.borderTopWidth,
          opacity: Number(liveCs.opacity) || 1,
          overflow: "hidden",
        }
      : {
          height: "0px",
          paddingTop: "0px",
          paddingBottom: "0px",
          borderTopWidth: "0px",
          opacity: 0,
          overflow: "hidden",
        };

    motion?.cancel();
    details.classList.toggle(collapsingClass, !expanded);
    body.inert = !expanded;

    const finish = () => {
      motion = null;
      details.open = expanded;
      details.classList.remove(collapsingClass);
      if (details.isConnected) onSettled?.(expanded);
    };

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

    if (reducedMotion()) {
      finish();
      return;
    }

    let toState;
    if (expanded) {
      const targetCs = getComputedStyle(body);
      const targetH = body.getBoundingClientRect().height;
      if (Math.abs(targetH - parseFloat(fromState.height)) < 1) {
        finish();
        return;
      }
      toState = {
        height: `${targetH}px`,
        paddingTop: targetCs.paddingTop,
        paddingBottom: targetCs.paddingBottom,
        borderTopWidth: targetCs.borderTopWidth,
        opacity: 1,
        overflow: "hidden",
      };
    } else {
      if (parseFloat(fromState.height) < 1) {
        finish();
        return;
      }
      toState = {
        height: "0px",
        paddingTop: "0px",
        paddingBottom: "0px",
        borderTopWidth: "0px",
        opacity: 0,
        overflow: "hidden",
      };
    }

    motion = body.animate([fromState, toState], {
      duration: 210,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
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
  const rootClip = root.getBoundingClientRect();
  for (const element of root.querySelectorAll(selector)) {
    const key = element.dataset.motionKey || element.firstElementChild?.dataset.entryKey;
    if (!key) continue;
    const rect = element.getBoundingClientRect();
    if (!rect.height || !rect.width || rect.bottom <= rootClip.top || rect.top >= rootClip.bottom)
      continue;
    const list = element.closest(".source-list");
    const listClip = list?.getBoundingClientRect();
    if (listClip && (rect.bottom <= listClip.top || rect.top >= listClip.bottom)) continue;
    let occurrence = 0;
    while (rows.has(key + "/" + occurrence)) occurrence++;
    rows.set(key + "/" + occurrence, {
      element,
      rect,
      clip: listClip || rootClip,
    });
  }
  return rows;
}

function cloneWithLiveValues(element) {
  const ghost = element.cloneNode(true);
  const srcInputs = element.querySelectorAll("input, textarea, select");
  const dstInputs = ghost.querySelectorAll("input, textarea, select");
  srcInputs.forEach((src, idx) => {
    const dst = dstInputs[idx];
    if (!dst) return;
    if (src instanceof HTMLInputElement && (src.type === "checkbox" || src.type === "radio")) {
      dst.checked = src.checked;
    } else if ("value" in dst) {
      dst.value = src.value;
    }
  });
  ghost.querySelectorAll("[id], [popover]").forEach((node) => {
    node.removeAttribute("id");
    if (node.hasAttribute("popover")) node.remove();
  });
  ghost.removeAttribute("id");
  ghost.removeAttribute("data-motion-key");
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  return ghost;
}

export function captureEntryMotion(root) {
  if (!root || reducedMotion()) return null;
  const appView = root.closest(".desktop-stage")?.dataset.view || "";
  return {
    route: root.dataset.route,
    appView,
    key: viewKey(root),
    rows: visibleRows(root),
  };
}

export function playEntryMotion(root, previous) {
  if (!root || !previous || reducedMotion()) return;
  const nextAppView = root.closest(".desktop-stage")?.dataset.view || "";
  if (previous.appView !== nextAppView && nextAppView === "config") {
    const sidebar = root.closest(".config-shell")?.querySelector(":scope > .sidebar");
    if (sidebar) {
      const mobile = matchMedia("(max-width: 760px)").matches;
      sidebar.animate(
        [
          {
            opacity: 0,
            transform: mobile ? "translate3d(0, 14px, 0)" : "translate3d(-16px, 0, 0)",
          },
          { opacity: 1, transform: "translate3d(0, 0, 0)" },
        ],
        { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
    }
  }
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
  const timing = { duration: 220, easing: "cubic-bezier(.22,1,.36,1)" };
  for (const [, { element }] of added)
    element.animate(
      [
        { opacity: 0, transform: "translate3d(0, -6px, 0)" },
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
      ],
      timing,
    );
  for (const [key, { element, rect }] of rows) {
    const old = previous.rows.get(key)?.rect;
    if (old && Math.abs(old.top - rect.top) > 1)
      element.animate(
        [
          { transform: `translate3d(0, ${(old.top - rect.top).toFixed(2)}px, 0)` },
          { transform: "translate3d(0, 0, 0)" },
        ],
        timing,
      );
  }
  for (const [, { element, rect, clip }] of removed) {
    const layer = document.createElement("div");
    layer.className = "entry-leave-layer";
    Object.assign(layer.style, {
      top: `${clip.top}px`,
      left: `${clip.left}px`,
      width: `${clip.width}px`,
      height: `${clip.height}px`,
    });
    const ghost = cloneWithLiveValues(element);
    ghost.classList.add("entry-leaving");
    Object.assign(ghost.style, {
      top: `${rect.top - clip.top}px`,
      left: `${rect.left - clip.left}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    layer.append(ghost);
    document.body.append(layer);
    const isExpanded = rect.height > 72;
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
            transform: "translate3d(0, -4px, 0) scale(0.988)",
          },
        ]
      : [
          { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
          { opacity: 0, transform: "translate3d(0, -6px, 0) scale(0.97)" },
        ];
    const animation = ghost.animate(keyframes, timing);
    animation.finished.then(
      () => layer.remove(),
      () => layer.remove(),
    );
  }
}
