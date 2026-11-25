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

const CLIENT_ICON_EXT = { mihomo: "png", singbox: "svg" };

export const clientIcon = (id) =>
  id === "xray"
    ? `<span class="client-logo xray" data-key="client-logo" aria-hidden="true"><svg viewBox="0 0 1000 1000" fill="currentColor" stroke="none"><polygon points="530,530 900,530 650,650 530,1000"/><polygon points="470,530 470,900 350,650 0,530"/><polygon points="530,470 530,100 650,350 1000,470"/><polygon points="470,470 100,470 350,350 470,0"/></svg></span>`
    : `<span class="client-logo ${id}" data-key="client-logo"><img alt="" width="32" height="32" src="${import.meta.env?.BASE_URL || "/"}client-icons/${id}.${CLIENT_ICON_EXT[id] || "jpg"}"></span>`;

export const icon = (name) =>
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' +
  (glyphs[name] || glyphs.file) +
  "</svg>";

export const navItems = [
  ["general", "settings", "常规设置"],
  ["groups", "network", "策略组"],
  ["rules", "listFilter", "规则编排"],
  ["dns", "globe", "DNS"],
  ["inbounds", "route", "TUN / 入站"],
  ["panel", "panelTop", "面板与 API"],
  ["mitm", "shield", "MITM 与重写"],
  ["preview", "fileCode", "完整配置"],
];

export const cfg = (project) => project.clients[project.client];

export function availableNavItems(project) {
  const client = project.client;
  return navItems
    .filter(
      ([id]) =>
        !(
          ["inbounds", "panel"].includes(id) &&
          !["mihomo", "singbox", "xray"].includes(client)
        ) && !(id === "mitm" && !CLIENTS[client].mitm),
    )
    .map((item) =>
      client === "xray" && item[0] === "groups"
        ? ["groups", "network", "代理出站"]
        : item,
    );
}
