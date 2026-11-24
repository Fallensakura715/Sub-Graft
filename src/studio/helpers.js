import { CLIENTS } from "../shared/model.js";
import { glyphs } from "./lucide.js";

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

export const icon = (name) =>
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' +
  (glyphs[name] || glyphs.file) +
  '</svg>';

export const navItems = [
  ["templates", "link", "订阅与配置"],
  ["groups", "network", "策略组"],
  ["rules", "listFilter", "规则编排"],
  ["dns", "globe", "DNS"],
  ["inbounds", "route", "TUN / 入站"],
  ["panel", "panelTop", "面板与 API"],
  ["mitm", "shield", "MITM 与重写"],
  ["general", "settings", "常规设置"],
  ["preview", "fileCode", "配置预览"],
  ["settings", "settings", "项目设置"],
];

export const cfg = (project) => project.clients[project.client];

export function availableNavItems(project) {
  const client = project.client;
  return navItems.filter(
    ([id]) =>
      !(
        ["inbounds", "panel"].includes(id) &&
        !["mihomo", "singbox", "xray"].includes(client)
      ) && !(id === "mitm" && !CLIENTS[client].mitm),
  ).map(item => client === "xray" && item[0] === "groups" ? ["groups", "network", "代理出站"] : item);
}
