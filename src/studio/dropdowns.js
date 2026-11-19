import { icon } from "./helpers.js";

const reposition = new WeakMap();
let menuSequence = 0;

export function bindDropdowns(root) {
  if (!root || !HTMLElement.prototype.showPopover) return;
  for (const select of root.querySelectorAll("select:not([multiple]):not([data-enhanced])")) {
    const proxy = document.createElement("button"), menu = document.createElement("div");
    const label = select.getAttribute("aria-label") || [...select.labels].map(el => el.querySelector("span")?.textContent || el.textContent).join(" ").trim();
    const value = document.createElement("span");
    proxy.type = "button";
    proxy.className = "select-trigger dropdown-trigger";
    proxy.disabled = select.disabled;
    proxy.setAttribute("aria-haspopup", "listbox");
    if (label) proxy.setAttribute("aria-label", `${label}：${select.selectedOptions[0]?.label || ""}`);
    value.textContent = select.selectedOptions[0]?.label || "";
    proxy.append(value);
    proxy.insertAdjacentHTML("beforeend", icon("chevron"));
    menu.className = "popover studio-dropdown";
    menu.setAttribute("popover", "manual");
    menu.setAttribute("role", "listbox");
    if (label) menu.setAttribute("aria-label", label);
    for (const [index, option] of [...select.options].entries()) {
      const item = document.createElement("button"), text = document.createElement("span");
      item.type = "button";
      item.className = "menu-option";
      item.disabled = option.disabled || (option.parentElement.tagName === "OPTGROUP" && option.parentElement.disabled);
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(option.selected));
      text.textContent = option.label;
      item.append(text);
      if (option.selected) item.insertAdjacentHTML("beforeend", icon("check"));
      item.addEventListener("click", () => {
        if (select.selectedIndex === index) return;
        select.selectedIndex = index;
        value.textContent = option.label;
        if (label) proxy.setAttribute("aria-label", `${label}：${option.label}`);
        for (const row of menu.querySelectorAll("[role=option]")) {
          row.setAttribute("aria-selected", String(row === item));
          row.querySelector("svg")?.remove();
        }
        item.insertAdjacentHTML("beforeend", icon("check"));
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      menu.append(item);
    }
    select.dataset.enhanced = "";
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
    const rect = trigger.getBoundingClientRect(), viewport = window.visualViewport;
    const leftEdge = viewport?.offsetLeft ?? 0, topEdge = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? innerWidth, height = viewport?.height ?? innerHeight;
    const pad = 8, gap = 5;
    const below = topEdge + height - rect.bottom - gap - pad, above = rect.top - topEdge - gap - pad;
    const preferAbove = below < Math.min(menu.scrollHeight + 2, 320) && above > below;
    const menuWidth = Math.min(width - pad * 2, Math.max(rect.width, trigger.classList.contains("select-trigger") ? 190 : 205));
    menu.style.width = `${menuWidth}px`;
    menu.style.maxHeight = `${Math.max(36, Math.min(360, preferAbove ? above : below))}px`;
    const x = trigger.classList.contains("select-trigger") ? rect.left : rect.right - menuWidth;
    const y = preferAbove ? rect.top - gap - menu.offsetHeight : rect.bottom + gap;
    menu.style.left = `${Math.max(leftEdge + pad, Math.min(x, leftEdge + width - menuWidth - pad))}px`;
    menu.style.top = `${Math.max(topEdge + pad, Math.min(y, topEdge + height - menu.offsetHeight - pad))}px`;
  }
  function open(focus = true) {
    for (const other of document.querySelectorAll(".studio-dropdown:popover-open")) {
      if (other !== menu) other.hidePopover();
    }
    menu.showPopover({ source: trigger });
    position();
    if (!menu.matches(":popover-open")) return;
    trigger.setAttribute("aria-expanded", "true");
    if (focus) (menu.querySelector('[aria-selected="true"], [aria-checked="true"]') || options()[0])?.focus({ preventScroll: true });
  }
  reposition.set(menu, position);
  trigger.addEventListener("click", () => menu.matches(":popover-open") ? menu.hidePopover() : open());
  trigger.addEventListener("keydown", event => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    open(event.key === "ArrowDown");
    if (event.key === "ArrowUp") options().at(-1)?.focus({ preventScroll: true });
  });
  menu.addEventListener("toggle", () => trigger.setAttribute("aria-expanded", String(menu.matches(":popover-open"))));
  menu.addEventListener("click", event => {
    if (!event.target.closest("button:not(:disabled)")) return;
    menu.hidePopover();
    trigger.focus({ preventScroll: true });
  });
  menu.addEventListener("keydown", event => {
    const items = options(), index = items.indexOf(document.activeElement);
    if (!items.length) return;
    const next = { ArrowDown: (index + 1) % items.length, ArrowUp: (index - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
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
    const trigger = document.querySelector(`[aria-controls="${CSS.escape(menu.id)}"]`);
    if (!escape && (menu.contains(event.target) || trigger?.contains(event.target))) continue;
    menu.hidePopover();
    if (escape) {
      event.preventDefault();
      event.stopPropagation();
      trigger?.focus({ preventScroll: true });
    }
  }
}

export function repositionDropdowns(event) {
  for (const menu of document.querySelectorAll(".studio-dropdown:popover-open")) {
    if (!(event.target instanceof Node && menu.contains(event.target))) reposition.get(menu)?.();
  }
}
