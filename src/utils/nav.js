import { getLocale, isEnglish } from "../shared/i18n.js";
import { CLIENTS } from "../shared/model.js";
import { isObjectConfig } from "../shared/section-meta.js";

const navItemsZh = [
  ["general", "settings", "常规设置"],
  ["inbounds", "route", "入站"],
  ["groups", "network", "策略组"],
  ["rules", "listFilter", "规则编排"],
  ["dns", "globe", "DNS"],
  ["panel", "panelTop", "面板与 API"],
  ["mitm", "shield", "MITM 与重写"],
  ["preview", "fileCode", "完整配置"],
];

const navItemsEn = [
  ["general", "settings", "General"],
  ["inbounds", "route", "Inbounds"],
  ["groups", "network", "Groups"],
  ["rules", "listFilter", "Rules"],
  ["dns", "globe", "DNS"],
  ["panel", "panelTop", "Panel & API"],
  ["mitm", "shield", "MITM & Rewrite"],
  ["preview", "fileCode", "Full Config"],
];

export function availableNavItems(project, locale = getLocale()) {
  const client = project.client;
  const en = isEnglish(locale);
  const items = en ? navItemsEn : navItemsZh;
  return items
    .filter(
      ([id]) =>
        !(["inbounds", "panel"].includes(id) && !isObjectConfig(client)) &&
        !(id === "mitm" && !CLIENTS[client].mitm),
    )
    .map((item) =>
      client === "xray" && item[0] === "groups"
        ? ["groups", "network", en ? "Outbounds" : "代理出站"]
        : item,
    );
}

export function sectionName(section, client = "clash", locale = getLocale()) {
  if (isEnglish(locale)) {
    return (
      {
        rules: "Routing Rules",
        dns: "DNS",
        groups: client === "xray" ? "Outbounds" : "Policy Groups",
        inbounds: "Inbounds",
        panel: "Panel & API",
        mitm: "MITM & Rewrite",
        general: "General",
        preview: "Full Config",
      }[section] || "Current Section"
    );
  }
  return (
    {
      rules: "分流规则",
      dns: "DNS",
      groups: client === "xray" ? "代理出站" : "策略组",
      inbounds: "入站",
      panel: "面板与 API",
      mitm: "MITM 与重写",
      general: "常规设置",
      preview: "完整配置",
    }[section] || "当前部分"
  );
}
