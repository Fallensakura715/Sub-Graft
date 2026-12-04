import { CLIENTS } from "../shared/model.js";
import { isObjectConfig } from "../shared/section-meta.js";

const navItems = [
  ["general", "settings", "常规设置"],
  ["inbounds", "route", "入站"],
  ["groups", "network", "策略组"],
  ["rules", "listFilter", "规则编排"],
  ["dns", "globe", "DNS"],
  ["panel", "panelTop", "面板与 API"],
  ["mitm", "shield", "MITM 与重写"],
  ["preview", "fileCode", "完整配置"],
];

export function availableNavItems(project) {
  const client = project.client;
  return navItems
    .filter(
      ([id]) =>
        !(["inbounds", "panel"].includes(id) && !isObjectConfig(client)) &&
        !(id === "mitm" && !CLIENTS[client].mitm),
    )
    .map((item) =>
      client === "xray" && item[0] === "groups"
        ? ["groups", "network", "代理出站"]
        : item,
    );
}

export function sectionName(section, client = "clash") {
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
