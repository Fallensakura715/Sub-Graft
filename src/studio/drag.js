import { $ } from "./helpers.js";
import { reorder } from "../shared/model.js";

const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const SMOOTH_EASE = "cubic-bezier(0.2, 0.9, 0.2, 1)";

const softClamp = (val, freeRange, damp = 0.24, hardMax = 110) => {
  const abs = Math.abs(val);
  if (abs <= freeRange) return val;
  return Math.sign(val) * Math.min(hardMax, freeRange + (abs - freeRange) * damp);
};

export function createDrag({
  forms: formsFeature,
  mitmViews: mitmViewsFeature,
  state,
  layout: layoutFeature,
  session: sessionFeature,
}) {
  function sortableItems(kind) {
    if (kind === "groups") return formsFeature.cfg().groups;
    if (kind === "balancers") return formsFeature.cfg().balancers;
    if (kind === "inbounds") return formsFeature.cfg().inbounds;
    if (kind === "listeners") return formsFeature.cfg().listeners;
    if (kind === "extraInbounds") return formsFeature.cfg().extraInbounds;
    if (kind === "inbound.entries")
      return formsFeature.uiEntryOrder("inboundEntries");
    if (kind === "mitm.entries")
      return formsFeature.uiEntryOrder("mitmEntries");
    if (kind.startsWith("extensions:"))
      return formsFeature.cfg().nativeExtensionEntries[
        kind.slice("extensions:".length)
      ];
    if (kind === "mitm.hostnames") {
      const hosts = mitmViewsFeature.mitmHostValues();
      if (state.pendingMitmHost)
        hosts.splice(
          Math.max(
            0,
            Math.min(hosts.length, state.pendingMitmHostIndex ?? hosts.length),
          ),
          0,
          "",
        );
      return hosts;
    }
    if (kind.startsWith("dns.textServers:")) {
      const path = kind.slice("dns.textServers:".length);
      const values = formsFeature.dnsTextServerValues(path);
      if (
        state.pendingDnsServer?.client === state.project.client &&
        state.pendingDnsServer.path === path
      )
        values.splice(
          Math.max(
            0,
            Math.min(
              values.length,
              state.pendingDnsServer.index ?? values.length,
            ),
          ),
          0,
          "",
        );
      return values;
    }
    if (kind.startsWith("dns.")) return formsFeature.cfg().dns[kind.slice(4)];
    return null;
  }

  function bindDrag() {
    const root = $("#app");
    if (!root) return () => {};
    const selector = ".rule-card[data-rule-id], [data-sort-zone]";
    let active = null;
    const siblingAnims = new WeakMap();

    const kindOf = (card) => card.dataset.sortZone || "rules";
    const peers = (card) =>
      [...card.parentElement.children].filter(
        (item) => item.matches(selector) && kindOf(item) === kindOf(card),
      );

    const canSwapWith = (drag, target) => {
      if (!target || target === drag.card) return false;
      if (!target.matches(selector + ", [data-rule-add-slot], [data-add-row-zone]"))
        return false;
      if (
        drag.kind === "rule-add" &&
        !target.matches(".rule-card[data-rule-id], [data-rule-add-slot]")
      )
        return false;
      const targetKind =
        target.dataset.sortZone || target.dataset.addRowZone || "rules";
      if (drag.kind.startsWith("add:") && targetKind !== drag.kind.slice(4))
        return false;
      if (
        !drag.kind.startsWith("add:") &&
        drag.kind !== "rule-add" &&
        targetKind !== drag.kind &&
        !(drag.kind === "rules" && target.hasAttribute("data-rule-add-slot"))
      )
        return false;
      return true;
    };

    const swapInto = (drag, reference) => {
      const parent = drag.parent;
      const siblings = [...parent.children].filter((node) => node !== drag.card);
      const beforeTops = new Map(
        siblings.map((node) => [node, node.getBoundingClientRect().top]),
      );
      parent.insertBefore(drag.card, reference);
      if (reducedMotion()) return;
      for (const node of siblings) {
        siblingAnims.get(node)?.cancel();
        siblingAnims.delete(node);
        const afterTop = node.getBoundingClientRect().top;
        const delta = beforeTops.get(node) - afterTop;
        if (Math.abs(delta) < 0.5) continue;
        const anim = node.animate(
          [
            { transform: `translate3d(0, ${delta.toFixed(2)}px, 0)` },
            { transform: "translate3d(0, 0, 0)" },
          ],
          { duration: 240, easing: SMOOTH_EASE },
        );
        siblingAnims.set(node, anim);
        const clear = () => {
          if (siblingAnims.get(node) === anim) siblingAnims.delete(node);
        };
        anim.finished.then(clear, clear);
      }
    };

    const updateDrag = (drag, now) => {
      if (!drag?.started || !drag.card.isConnected) return;
      const scrollTop = drag.scrollEl ? drag.scrollEl.scrollTop : window.scrollY;
      const contentDeltaY =
        drag.lastY - drag.originY + (scrollTop - drag.startScrollTop);
      const rawTop = drag.startOffsetTop + contentDeltaY;
      const cardHeight = drag.cardHeight;

      const eligible = [...drag.parent.children].filter(
        (el) => el === drag.card || canSwapWith(drag, el),
      );
      const first = eligible[0];
      const last = eligible.at(-1);
      let desiredTop = rawTop;
      if (first && last) {
        const minTop = first.offsetTop;
        const maxTop = last.offsetTop + last.offsetHeight - cardHeight;
        if (desiredTop < minTop)
          desiredTop = minTop - (minTop - desiredTop) * 0.25;
        else if (desiredTop > maxTop)
          desiredTop = maxTop + (desiredTop - maxTop) * 0.25;
      }
      const desiredBottom = desiredTop + cardHeight;

      let guard = 0;
      while (guard++ < 32) {
        const prev = drag.card.previousElementSibling;
        if (
          canSwapWith(drag, prev) &&
          desiredTop < drag.card.offsetTop &&
          desiredTop < prev.offsetTop + prev.offsetHeight * 0.46
        ) {
          swapInto(drag, prev);
          continue;
        }
        const next = drag.card.nextElementSibling;
        if (
          canSwapWith(drag, next) &&
          desiredTop > drag.card.offsetTop &&
          desiredBottom > next.offsetTop + next.offsetHeight * 0.54
        ) {
          swapInto(drag, next.nextElementSibling);
          continue;
        }
        break;
      }

      const offsetX = softClamp(drag.lastX - drag.originX, 56, 0.22, 110);
      const offsetY = desiredTop - drag.card.offsetTop;
      const liftT = reducedMotion()
        ? 1
        : Math.min(1, (now - drag.startedAt) / 140);
      const easedLift = 1 - Math.pow(1 - liftT, 3);
      const scale = reducedMotion() ? 1 : 1 + 0.015 * easedLift;
      drag.currentOffsetX = offsetX;
      drag.currentOffsetY = offsetY;
      drag.currentScale = scale;
      drag.card.style.transform = `translate3d(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    };

    const tick = (now) => {
      if (!active?.started) return;
      const scrollArea = active.scrollEl;
      const edge = 64;
      let speed = 0;
      if (scrollArea) {
        const bounds = scrollArea.getBoundingClientRect();
        const distBottom = bounds.bottom - active.lastY;
        const distTop = active.lastY - bounds.top;
        if (distBottom < edge) {
          const ratio = Math.min(1, Math.max(0, 1 - distBottom / edge));
          speed = Math.pow(ratio, 1.5) * 14;
        } else if (distTop < edge) {
          const ratio = Math.min(1, Math.max(0, 1 - distTop / edge));
          speed = -Math.pow(ratio, 1.5) * 14;
        }
        if (speed) scrollArea.scrollBy(0, speed);
      } else {
        const distBottom = innerHeight - active.lastY;
        const distTop = active.lastY;
        if (distBottom < edge) {
          const ratio = Math.min(1, Math.max(0, 1 - distBottom / edge));
          speed = Math.pow(ratio, 1.5) * 14;
        } else if (distTop < edge) {
          const ratio = Math.min(1, Math.max(0, 1 - distTop / edge));
          speed = -Math.pow(ratio, 1.5) * 14;
        }
        if (speed) window.scrollBy(0, speed);
      }
      updateDrag(active, now);
      active.rafId = requestAnimationFrame(tick);
    };

    const onDragStart = (event) => event.preventDefault();

    const onPointerDown = (event) => {
      if (
        event.button !== 0 ||
        event.target.closest(
          "input, textarea, select, .entry-controls, .entry-editor, .entry-add-options",
        )
      )
        return;
      const ruleAdd = event.target.closest("[data-insert-rule-button]");
      const genericAdd = event.target.closest(
        ".entry-add-control > .entry-add-row[data-insert-index]",
      );
      const add = ruleAdd || genericAdd;
      const card = ruleAdd
        ? ruleAdd.closest("[data-rule-add-slot]")
        : genericAdd
          ? genericAdd.closest("[data-add-row-zone]")
          : event.target.closest(selector);
      const header = add || card?.querySelector(":scope > details > summary");
      if (
        !header?.contains(event.target) ||
        (event.pointerType === "touch" &&
          !event.target.closest(add ? ".entry-add-row > .icon" : ".entry-chevron"))
      )
        return;
      const kind = ruleAdd
        ? "rule-add"
        : genericAdd
          ? "add:" + card.dataset.addRowZone
          : kindOf(card);
      active = {
        card,
        kind,
        from: ruleAdd
          ? Number(card.dataset.ruleAddSlot)
          : genericAdd
            ? Number(genericAdd.dataset.insertIndex)
            : kind === "rules"
              ? formsFeature
                  .cfg()
                  .rules.findIndex((rule) => rule.id === card.dataset.ruleId)
              : Number(card.dataset.sortIndex),
        startX: event.clientX,
        startY: event.clientY,
        originX: event.clientX,
        originY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        pointer: event.pointerId,
        started: false,
        startedAt: 0,
        currentOffsetX: 0,
        currentOffsetY: 0,
        currentScale: 1,
        rafId: 0,
        originalNextSibling: null,
      };
    };

    const onPointerMove = (event) => {
      if (!active || event.pointerId !== active.pointer) return;
      if (
        !active.started &&
        Math.hypot(event.clientX - active.startX, event.clientY - active.startY) < 4
      )
        return;
      event.preventDefault();
      if (!active.started) {
        active.started = true;
        active.startedAt = performance.now();
        active.originX = event.clientX;
        active.originY = event.clientY;
        active.parent = active.card.parentElement;
        active.originalNextSibling = active.card.nextElementSibling;
        active.scrollEl = active.card.closest(".scroll-main");
        active.startScrollTop = active.scrollEl
          ? active.scrollEl.scrollTop
          : window.scrollY;
        active.scrollEl?.classList.add("is-drag-active");
        active.parent.classList.add("is-drag-sorting");
        active.startOffsetTop = active.card.offsetTop;
        active.cardHeight = active.card.offsetHeight;
        active.card.classList.add("is-dragging");
        try {
          root.setPointerCapture(event.pointerId);
        } catch {}
        active.rafId = requestAnimationFrame(tick);
      }
      active.lastX = event.clientX;
      active.lastY = event.clientY;
      updateDrag(active, performance.now());
    };

    const finish = (cancelled) => {
      if (!active) return;
      const drag = active;
      active = null;
      if (!drag.started) return;
      cancelAnimationFrame(drag.rafId);
      if (root.hasPointerCapture(drag.pointer)) {
        try {
          root.releasePointerCapture(drag.pointer);
        } catch {}
      }
      if (!drag.card.isConnected) {
        drag.parent?.classList.remove("is-drag-sorting");
        drag.scrollEl?.classList.remove("is-drag-active");
        return;
      }

      const suppressDragClick = (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        root.removeEventListener("click", suppressDragClick, true);
      };
      root.addEventListener("click", suppressDragClick, true);
      setTimeout(
        () => root.removeEventListener("click", suppressDragClick, true),
        0,
      );

      const cleanup = () => {
        drag.card.classList.remove("is-dragging");
        drag.card.style.transform = "";
        drag.parent?.classList.remove("is-drag-sorting");
        drag.scrollEl?.classList.remove("is-drag-active");
      };

      if (cancelled) {
        if (drag.parent && drag.card.parentElement === drag.parent) {
          const ref =
            drag.originalNextSibling && drag.originalNextSibling.parentElement === drag.parent
              ? drag.originalNextSibling
              : null;
          swapInto(drag, ref);
        }
        cleanup();
        layoutFeature.render();
        return;
      }

      const children = [...drag.card.parentElement.children];
      const preceding = children.slice(0, children.indexOf(drag.card));
      const to =
        drag.kind === "rule-add"
          ? preceding.filter((item) => item.matches(".rule-card[data-rule-id]"))
              .length
          : drag.kind.startsWith("add:")
            ? preceding.filter(
                (item) =>
                  item.matches(selector) && kindOf(item) === drag.kind.slice(4),
              ).length
            : peers(drag.card).indexOf(drag.card);

      if (drag.kind === "rule-add" || drag.kind.startsWith("add:")) {
        state.addRowPositions.set(
          formsFeature.addPositionKey(
            drag.kind === "rule-add" ? "rules" : drag.kind.slice(4),
          ),
          to,
        );
      } else {
        const items =
          drag.kind === "rules"
            ? formsFeature.cfg().rules
            : sortableItems(drag.kind);
        if (items) {
          let changed = drag.from !== to;
          if (drag.kind.startsWith("extensions:")) {
            const visible = peers(drag.card).map((card) =>
              Number(card.dataset.sortIndex),
            );
            const sorted = [...visible].sort((a, b) => a - b);
            changed = visible.some((index, i) => index !== sorted[i]);
            if (changed) {
              const ordered = visible.map((index) => items[index]);
              sorted.forEach((index, i) => {
                items[index] = ordered[i];
              });
            }
          } else if (changed) reorder(items, drag.from, to);
          if (changed) {
            if (drag.kind === "mitm.hostnames") {
              state.pendingMitmHost = items.includes("");
              state.pendingMitmHostIndex = state.pendingMitmHost
                ? items.indexOf("")
                : null;
              formsFeature.cfg().mitm.hostname = items.filter(Boolean).join("\n");
            } else if (drag.kind.startsWith("dns.textServers:")) {
              const path = drag.kind.slice("dns.textServers:".length);
              state.pendingDnsServer = items.includes("")
                ? { client: state.project.client, path, index: items.indexOf("") }
                : null;
              formsFeature.setDnsTextServerValues(path, items);
            }
            sessionFeature.markConfigCustom?.();
            sessionFeature.save();
          }
        }
      }

      const startX = drag.currentOffsetX || 0;
      const startY = drag.currentOffsetY || 0;
      const startScale = drag.currentScale || 1.015;
      if (
        reducedMotion() ||
        (Math.abs(startX) < 0.5 && Math.abs(startY) < 0.5 && Math.abs(startScale - 1) < 0.002)
      ) {
        cleanup();
        layoutFeature.render();
        return;
      }
      const versionAtDrop = state.viewVersion.value;
      const fromShadow = getComputedStyle(drag.card).boxShadow;
      drag.card.style.transform = "";
      const settle = drag.card.animate(
        [
          {
            transform: `translate3d(${startX.toFixed(2)}px, ${startY.toFixed(2)}px, 0) scale(${startScale.toFixed(4)})`,
            boxShadow: fromShadow,
          },
          {
            transform: "translate3d(0, 0, 0) scale(1)",
            boxShadow: "0 0 0 transparent",
          },
        ],
        { duration: 220, easing: SMOOTH_EASE },
      );
      const done = () => {
        cleanup();
        if (state.viewVersion.value === versionAtDrop) layoutFeature.render();
      };
      settle.finished.then(done, done);
    };

    const onPointerUp = (event) => {
      if (event.pointerId === active?.pointer) finish(false);
    };
    const onPointerCancel = () => finish(true);
    const onKeyDown = (event) => {
      if (event.key === "Escape" && active?.started) finish(true);
    };

    root.addEventListener("dragstart", onDragStart);
    root.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("pointermove", onPointerMove);
    root.addEventListener("pointerup", onPointerUp);
    root.addEventListener("pointercancel", onPointerCancel);
    root.addEventListener("lostpointercapture", onPointerCancel);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      finish(true);
      root.removeEventListener("dragstart", onDragStart);
      root.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerup", onPointerUp);
      root.removeEventListener("pointercancel", onPointerCancel);
      root.removeEventListener("lostpointercapture", onPointerCancel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }

  return { sortableItems, bindDrag };
}
