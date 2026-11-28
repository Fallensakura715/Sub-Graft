import { CLIENTS } from "../shared/model.js";

export const converterTargets = {
  mihomo: "clash",
  singbox: "singbox",
  loon: "loon",
  quantumultx: "quanx",
  shadowrocket: "surge",
};

export function buildBackendLink(project) {
  if (project.client === "xray") return "";
  const sources = project.subscriptions
    .map((source) => source.url?.trim())
    .filter(Boolean);
  if (!sources.length) return "";
  const url = new URL(project.backend);
  url.pathname = url.pathname.replace(/\/$/, "") + "/sub";
  url.search = "";
  url.hash = "";
  url.searchParams.set("target", converterTargets[project.client]);
  url.searchParams.set("url", sources.join("|"));
  url.searchParams.set("emoji", "true");
  if (project.client === "shadowrocket") url.searchParams.set("ver", "4");
  return url.toString();
}

export function buildImportUrl(url, client, name = "订阅工坊") {
  if (!url || !CLIENTS[client] || client === "xray") return "";
  const encoded = encodeURIComponent(url),
    title = encodeURIComponent(name);
  return {
    mihomo: `clash://install-config?url=${encoded}&name=${title}`,
    singbox: `sing-box://import-remote-profile?url=${encoded}#${title}`,
    loon: `loon://import?sub=${encoded}`,
    quantumultx: `quantumult-x:///update-configuration?remote-resource=${encoded}`,
    shadowrocket: `sub://${btoa(unescape(encodeURIComponent(url)))}`,
  }[client];
}

export function sourceStats(source, now = Date.now()) {
  const info = source.info || {};
  const bytes = (value) =>
    value >= 1024 ** 3
      ? (value / 1024 ** 3).toFixed(1) + " GB"
      : (value / 1024 ** 2).toFixed(0) + " MB";
  const remaining = Number.isFinite(info.total)
    ? Math.max(0, info.total - (info.upload || 0) - (info.download || 0))
    : null;
  const expiry = info.expire
    ? Math.ceil((info.expire * 1000 - now) / 86400000)
    : null;
  return {
    traffic:
      remaining === null
        ? "未提供流量信息"
        : `${bytes(remaining)} / ${bytes(info.total)}`,
    expiry:
      expiry === null
        ? "未提供到期时间"
        : expiry <= 0
          ? "已到期"
          : `${expiry} 天后到期`,
    percent:
      remaining === null || !info.total
        ? null
        : Math.min(100, (remaining / info.total) * 100),
  };
}

const ZH_DATE_FORMATTER = new Intl.DateTimeFormat("zh-CN", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function sourceDates(source) {
  const format = (value, fallback) => {
    if (!value) return fallback;
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? fallback
      : ZH_DATE_FORMATTER.format(date);
  };
  return {
    updated: format(source.updatedAt, "尚未更新"),
    expires: format(Number(source.info?.expire) * 1000, "未提供"),
  };
}
