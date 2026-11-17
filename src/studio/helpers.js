import { CLIENTS } from "../shared/model.js";

export const $ = (selector) => document.querySelector(selector);
export const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character],
  );

export const icons = {
  route: "M4 6h10a4 4 0 0 1 0 8H8m0 0 3-3m-3 3 3 3M4 6l3-3M4 6l3 3",
  network:
    "M12 3v6M4 17v-4h16v4M12 13v4M2 17h4v4H2zM10 17h4v4h-4zM18 17h4v4h-4zM9 3h6v6H9z",
  globe:
    "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18",
  shield: "M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6zM8 12l3 3 5-6",
  file: "M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6",
  layers: "M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5",
  link: "M9 15l6-6M8 17l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0M16 7l1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0",
  list: "M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1",
  code: "m8 6-6 6 6 6m8-12 6 6-6 6m-3-14-2 16",
  settings: "M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8M3 6h18M3 18h18",
  panel: "M3 4h18v15H3zM3 9h18M8 9v10",
  plus: "M12 5v14M5 12h14",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5",
  check: "m5 12 4 4L19 6",
  grip: "M8 5h0M16 5h0M8 12h0M16 12h0M8 19h0M16 19h0",
  arrow: "m9 5 7 7-7 7",
  search: "M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0",
};

export const icon = (name) =>
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="' +
  (icons[name] || icons.file) +
  '"/></svg>';

export const navItems = [
  ["templates", "link", "订阅与配置"],
  ["groups", "network", "策略组"],
  ["rules", "list", "规则编排"],
  ["dns", "globe", "DNS"],
  ["inbounds", "route", "TUN / 入站"],
  ["panel", "panel", "面板与 API"],
  ["mitm", "shield", "MITM 与重写"],
  ["preview", "code", "配置预览"],
  ["settings", "settings", "项目设置"],
];

export const cfg = (project) => project.clients[project.client];

export function availableNavItems(project) {
  return navItems.filter(
    ([id]) =>
      !(
        ["inbounds", "panel"].includes(id) &&
        !["mihomo", "singbox"].includes(project.client)
      ) && !(id === "mitm" && !CLIENTS[project.client].mitm),
  );
}
