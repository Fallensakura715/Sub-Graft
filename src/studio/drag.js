import { $ } from "./helpers.js";
import { reorder } from "../shared/model.js";

export function createDrag({
  forms: formsFeature,
  mitmViews: mitmViewsFeature,
  state,
  layout: layoutFeature,
  session: sessionFeature,
}) {
  function sortableItems(kind) {
    if (kind === "groups") return formsFeature.cfg().groups;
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
    const root = $("#app"),
      selector = ".rule-card[data-rule-id], [data-sort-zone]";
    let active = null;
    const kindOf = (card) => card.dataset.sortZone || "rules";
    const peers = (card) =>
      [...card.parentElement.children].filter(
        (item) => item.matches(selector) && kindOf(item) === kindOf(card),
      );
    root
      .querySelectorAll("[draggable]")
      .forEach((element) => (element.draggable = false));
    root.ondragstart = (event) => event.preventDefault();
    root.onpointerdown = (event) => {
      if (
        event.button !== 0 ||
        event.target.closest(
          "input, textarea, select, .entry-controls, .entry-editor, .custom-config .panel-body",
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
      if (
        !card ||
        (!add && !event.target.closest("summary, .server-title, .panel-head"))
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
        x: event.clientX,
        y: event.clientY,
        pointer: event.pointerId,
        started: false,
      };
    };
    root.onpointermove = (event) => {
      if (!active || event.pointerId !== active.pointer) return;
      if (
        !active.started &&
        Math.hypot(event.clientX - active.x, event.clientY - active.y) < 5
      )
        return;
      event.preventDefault();
      if (!active.started) {
        active.started = true;
        const source =
          active.kind === "rule-add" || active.kind.startsWith("add:")
            ? active.card.querySelector(
                ".entry-add-row, [data-insert-rule-button]",
              )
            : active.card;
        const rect = source.getBoundingClientRect();
        active.ghost = source.cloneNode(true);
        active.ghost.classList.add("drag-ghost");
        active.ghost.style.cssText =
          "width:" +
          rect.width +
          "px;height:" +
          rect.height +
          "px;left:" +
          rect.left +
          "px;top:" +
          rect.top +
          "px";
        document.body.append(active.ghost);
        active.card.classList.add("dragging");
        root.setPointerCapture(event.pointerId);
      }
      active.ghost.style.transform =
        "translate(" +
        (event.clientX - active.x) +
        "px," +
        (event.clientY - active.y) +
        "px)";
      const hit = document.elementFromPoint(event.clientX, event.clientY);
      const target = hit?.closest(
        selector + ", [data-rule-add-slot], [data-add-row-zone]",
      );
      const parent = active.card.parentElement;
      if (!target || target === active.card || target.parentElement !== parent)
        return;
      if (
        active.kind === "rule-add" &&
        !target.matches(".rule-card[data-rule-id], [data-rule-add-slot]")
      )
        return;
      const targetKind =
        target.dataset.sortZone || target.dataset.addRowZone || "rules";
      if (active.kind.startsWith("add:") && targetKind !== active.kind.slice(4))
        return;
      if (
        !active.kind.startsWith("add:") &&
        active.kind !== "rule-add" &&
        targetKind !== active.kind &&
        !(active.kind === "rules" && target.hasAttribute("data-rule-add-slot"))
      )
        return;
      const cards = [...parent.children],
        positions = new Map(
          cards.map((card) => [card, card.getBoundingClientRect().top]),
        );
      const rect = target.getBoundingClientRect(),
        before = event.clientY < rect.top + rect.height / 2;
      const reference = before ? target : target.nextElementSibling;
      if (
        reference === active.card ||
        active.card.nextElementSibling === reference
      )
        return;
      parent.insertBefore(active.card, reference);
      if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
        for (const card of cards) {
          if (card === active.card) continue;
          const delta = positions.get(card) - card.getBoundingClientRect().top;
          if (delta)
            card.animate(
              [
                { transform: "translateY(" + delta + "px)" },
                { transform: "translateY(0)" },
              ],
              { duration: 170, easing: "ease-out" },
            );
        }
      const scrollArea = active.card.closest(".scroll-main");
      const bounds = scrollArea?.getBoundingClientRect();
      if (bounds && event.clientY > bounds.bottom - 55) scrollArea.scrollBy(0, 15);
      else if (bounds && event.clientY < bounds.top + 55) scrollArea.scrollBy(0, -15);
      else if (!scrollArea && event.clientY > innerHeight - 60) window.scrollBy(0, 15);
      else if (!scrollArea && event.clientY < 80) window.scrollBy(0, -15);
    };
    const finish = (cancelled) => {
      if (!active) return;
      const drag = active;
      active = null;
      if (!drag.started) return;
      const preceding = [...drag.card.parentElement.children].slice(
        0,
        [...drag.card.parentElement.children].indexOf(drag.card),
      );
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
      drag.ghost.remove();
      drag.card.classList.remove("dragging");
      if (root.hasPointerCapture(drag.pointer))
        root.releasePointerCapture(drag.pointer);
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
      if (cancelled) {
        layoutFeature.render();
        return;
      }
      if (drag.kind === "rule-add" || drag.kind.startsWith("add:")) {
        state.addRowPositions.set(
          formsFeature.addPositionKey(
            drag.kind === "rule-add" ? "rules" : drag.kind.slice(4),
          ),
          to,
        );
        layoutFeature.render();
        return;
      }
      const items =
        drag.kind === "rules"
          ? formsFeature.cfg().rules
          : sortableItems(drag.kind);
      if (items) {
        reorder(items, drag.from, to);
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
        sessionFeature.save();
      }
      layoutFeature.render();
    };
    root.onpointerup = () => finish(false);
    root.onpointercancel = () => finish(true);
    root.onlostpointercapture = () => finish(true);
    root.onkeydown = (event) => {
      if (event.key === "Escape") finish(true);
    };
  }

  return { sortableItems, bindDrag };
}
