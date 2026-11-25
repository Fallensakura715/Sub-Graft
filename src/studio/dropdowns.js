import { icon, clientIcon } from "./helpers.js";

const reposition = new WeakMap();
const closeTimers = new WeakMap();
const openFrames = new WeakMap();
const selectRefs = new WeakMap();
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let menuSequence = 0;

function syncExpanded(menu, expanded) {
  if (!menu.id) return;
  const trigger = document.querySelector(`[aria-controls="${CSS.escape(menu.id)}"]`);
  trigger?.setAttribute("aria-expanded", String(expanded));
}

export function closeDropdown(menu, { immediate = false } = {}) {
  if (!menu) return;
  cancelAnimationFrame(openFrames.get(menu));
  openFrames.delete(menu);
  clearTimeout(closeTimers.get(menu));
  closeTimers.delete(menu);
  delete menu.dataset.open;
  delete menu.dataset.opening;
  syncExpanded(menu, false);
  if (!menu.matches(":popover-open")) return;
  if (immediate || reducedMotion() || !menu.isConnected) {
    try { menu.hidePopover(); } catch {}
    return;
  }
  const timer = setTimeout(() => {
    closeTimers.delete(menu);
    if (!menu.dataset.open && !menu.dataset.opening && menu.isConnected && menu.matches(":popover-open")) {
      try { menu.hidePopover(); } catch {}
    }
  }, 165);
  closeTimers.set(menu, timer);
}

function selectFingerprint(select) {
  return (
    String(select.disabled) +
    "|" +
    select.selectedIndex +
    "|" +
    [...select.options]
      .map((o) => `${o.value}\0${o.label}\0${o.disabled}\0${o.selected}`)
      .join("\n")
  );
}

function populateSelectMenu(select, proxy, menu, valueSpan, label, logoWrap = null) {
  proxy.disabled = select.disabled;
  const selectedOpt = select.selectedOptions[0];
  const selectedLabel = selectedOpt?.label || "";
  valueSpan.textContent = selectedLabel;
  if (logoWrap && selectedOpt) logoWrap.innerHTML = clientIcon(selectedOpt.value);
  if (label) proxy.setAttribute("aria-label", `${label}：${selectedLabel}`);
  menu.replaceChildren();
  for (const [index, option] of [...select.options].entries()) {
    const item = document.createElement("button");
    const text = document.createElement("span");
    item.type = "button";
    item.className = "menu-option";
    item.disabled =
      option.disabled ||
      (option.parentElement.tagName === "OPTGROUP" && option.parentElement.disabled);
    item.setAttribute("role", "option");
    item.setAttribute("aria-selected", String(option.selected));
    if (logoWrap) item.insertAdjacentHTML("beforeend", clientIcon(option.value));
    text.textContent = option.label;
    item.append(text);
    if (option.selected) item.insertAdjacentHTML("beforeend", icon("check"));
    item.addEventListener("click", () => {
      if (select.selectedIndex === index) return;
      select.selectedIndex = index;
      valueSpan.textContent = option.label;
      if (logoWrap) logoWrap.innerHTML = clientIcon(option.value);
      if (label) proxy.setAttribute("aria-label", `${label}：${option.label}`);
      for (const row of menu.querySelectorAll("[role=option]")) {
        row.setAttribute("aria-selected", String(row === item));
        row.querySelector(":scope > svg.icon")?.remove();
      }
      item.insertAdjacentHTML("beforeend", icon("check"));
      select.dataset.enhanced = selectFingerprint(select);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    menu.append(item);
  }
}

export function bindDropdowns(root) {
  if (!root || !HTMLElement.prototype.showPopover) return;
  for (const select of root.querySelectorAll("select:not([multiple])")) {
    const fp = selectFingerprint(select);
    const existing = selectRefs.get(select);
    if (existing && existing.proxy.isConnected && existing.menu.isConnected) {
      if (select.dataset.enhanced !== fp) {
        populateSelectMenu(
          select,
          existing.proxy,
          existing.menu,
          existing.value,
          existing.label,
          existing.logoWrap,
        );
        select.dataset.enhanced = fp;
      }
      continue;
    }
    const proxy = document.createElement("button");
    const menu = document.createElement("div");
    const isClientPicker = select.hasAttribute("data-client-picker");
    const label =
      select.getAttribute("aria-label") ||
      [...select.labels]
        .map((el) => el.querySelector("span")?.textContent || el.textContent)
        .join(" ")
        .trim();
    const logoWrap = isClientPicker ? document.createElement("span") : null;
    if (logoWrap) {
      logoWrap.className = "client-trigger-logo";
      logoWrap.setAttribute("aria-hidden", "true");
    }
    const value = document.createElement("span");
    proxy.type = "button";
    proxy.className =
      "select-trigger dropdown-trigger" + (isClientPicker ? " client-select-trigger" : "");
    proxy.setAttribute("aria-haspopup", "listbox");
    if (logoWrap) proxy.append(logoWrap);
    proxy.append(value);
    proxy.insertAdjacentHTML("beforeend", icon("chevron"));
    menu.className = "popover studio-dropdown" + (isClientPicker ? " client-select-menu" : "");
    menu.setAttribute("popover", "manual");
    menu.setAttribute("role", "listbox");
    if (label) menu.setAttribute("aria-label", label);
    populateSelectMenu(select, proxy, menu, value, label, logoWrap);
    select.dataset.enhanced = fp;
    selectRefs.set(select, { proxy, menu, value, label, logoWrap });
    if (select.parentElement?.classList.contains("select-wrap")) {
      select.parentElement
        .querySelectorAll(":scope > .select-trigger, :scope > .studio-dropdown")
        .forEach((orphan) => orphan.remove());
    }
    select.after(proxy, menu);
    bind(proxy, menu);
  }
  for (const trigger of root.querySelectorAll("[data-dropdown]:not([data-dropdown-bound])")) {
    const menu = document.getElementById(trigger.dataset.dropdown);
    if (menu) bind(trigger, menu);
  }
}

function bind(trigger, menu) {
  if (!menu.id) menu.id = `studio-options-${++menuSequence}`;
  menu.popover = "manual";
  trigger.dataset.dropdownBound = "";
  trigger.setAttribute("aria-controls", menu.id);
  trigger.setAttribute("aria-expanded", "false");
  const options = () => [...menu.querySelectorAll("button:not(:disabled)")];
  function position() {
    const rect = trigger.getBoundingClientRect();
    const viewport = window.visualViewport;
    const leftEdge = viewport?.offsetLeft ?? 0;
    const topEdge = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? innerWidth;
    const height = viewport?.height ?? innerHeight;
    const pad = 8;
    const gap = 5;
    const below = topEdge + height - rect.bottom - gap - pad;
    const above = rect.top - topEdge - gap - pad;
    const preferAbove = below < Math.min(menu.scrollHeight + 2, 320) && above > below;
    const menuWidth = Math.min(
      width - pad * 2,
      Math.max(rect.width, trigger.classList.contains("select-trigger") ? 190 : 205),
    );
    menu.style.width = `${menuWidth}px`;
    menu.style.maxHeight = `${Math.max(36, Math.min(360, preferAbove ? above : below))}px`;
    const alignLeft = trigger.classList.contains("select-trigger");
    const x = alignLeft ? rect.left : rect.right - menuWidth;
    const y = preferAbove ? rect.top - gap - menu.offsetHeight : rect.bottom + gap;
    menu.style.left = `${Math.max(leftEdge + pad, Math.min(x, leftEdge + width - menuWidth - pad))}px`;
    menu.style.top = `${Math.max(topEdge + pad, Math.min(y, topEdge + height - menu.offsetHeight - pad))}px`;
    menu.dataset.placement = preferAbove ? "top" : "bottom";
    menu.style.transformOrigin = `${preferAbove ? "bottom" : "top"} ${alignLeft ? "left" : "right"}`;
  }
  function open(focus = true) {
    for (const other of document.querySelectorAll(".studio-dropdown:popover-open")) {
      if (other !== menu) closeDropdown(other, { immediate: true });
    }
    cancelAnimationFrame(openFrames.get(menu));
    openFrames.delete(menu);
    clearTimeout(closeTimers.get(menu));
    closeTimers.delete(menu);
    const alreadyOpen = menu.matches(":popover-open");
    if (!alreadyOpen) {
      delete menu.dataset.open;
      menu.showPopover({ source: trigger });
    }
    position();
    if (!menu.matches(":popover-open")) return;
    trigger.setAttribute("aria-expanded", "true");
    if (reducedMotion()) {
      menu.dataset.open = "true";
    } else {
      menu.dataset.opening = "true";
      void menu.offsetHeight;
      const frame = requestAnimationFrame(() => {
        openFrames.delete(menu);
        if (menu.dataset.opening === "true" && menu.isConnected && menu.matches(":popover-open")) {
          delete menu.dataset.opening;
          menu.dataset.open = "true";
        }
      });
      openFrames.set(menu, frame);
    }
    if (focus) {
      (menu.querySelector('[aria-selected="true"], [aria-checked="true"]') || options()[0])?.focus({
        preventScroll: true,
      });
    }
  }
  reposition.set(menu, position);
  trigger.addEventListener("click", (event) =>
    menu.matches(":popover-open") && (menu.dataset.open === "true" || menu.dataset.opening === "true")
      ? closeDropdown(menu)
      : open(event.detail === 0),
  );
  trigger.addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    event.preventDefault();
    open(event.key === "ArrowDown");
    if (event.key === "ArrowUp") options().at(-1)?.focus({ preventScroll: true });
  });
  menu.addEventListener("toggle", () => {
    if (!menu.matches(":popover-open")) {
      cancelAnimationFrame(openFrames.get(menu));
      openFrames.delete(menu);
      clearTimeout(closeTimers.get(menu));
      closeTimers.delete(menu);
      delete menu.dataset.open;
      delete menu.dataset.opening;
      trigger.setAttribute("aria-expanded", "false");
    }
  });
  menu.addEventListener("click", (event) => {
    if (!event.target.closest("button:not(:disabled)")) return;
    closeDropdown(menu);
    if (event.detail === 0) trigger.focus({ preventScroll: true });
  });
  menu.addEventListener("keydown", (event) => {
    const items = options();
    const index = items.indexOf(document.activeElement);
    if (!items.length) return;
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next].focus({ preventScroll: true });
    items[next].scrollIntoView({ block: "nearest" });
  });
}

export function dismissDropdowns(event) {
  const escape = event.type === "keydown" && event.key === "Escape";
  if (!escape && event.type !== "pointerdown") return;
  for (const menu of document.querySelectorAll(".studio-dropdown:popover-open")) {
    if (menu.dataset.open !== "true" && menu.dataset.opening !== "true") continue;
    const trigger = document.querySelector(`[aria-controls="${CSS.escape(menu.id)}"]`);
    if (!escape && (menu.contains(event.target) || trigger?.contains(event.target))) continue;
    closeDropdown(menu);
    if (escape) {
      event.preventDefault();
      event.stopPropagation();
      trigger?.focus({ preventScroll: true });
    }
  }
}

export function repositionDropdowns(event) {
  for (const menu of document.querySelectorAll(".studio-dropdown:popover-open")) {
    if (
      (menu.dataset.open === "true" || menu.dataset.opening === "true") &&
      !(event.target instanceof Node && menu.contains(event.target))
    ) {
      reposition.get(menu)?.();
    }
  }
}
