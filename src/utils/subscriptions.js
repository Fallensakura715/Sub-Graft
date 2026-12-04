import { getLocale, isEnglish, tx } from "../shared/i18n.js";
import { CLIENTS } from "../shared/model.js";

function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(String(text));
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function buildImportUrl(url, client, name = "SubGraft") {
  if (!url || !Object.hasOwn(CLIENTS, client) || client === "xray") return "";
  const encoded = encodeURIComponent(url),
    title = encodeURIComponent(name);
  return {
    clash: `clash://install-config?url=${encoded}&name=${title}`,
    singbox: `sing-box://import-remote-profile?url=${encoded}#${title}`,
    loon: `loon://import?sub=${encoded}`,
    quantumultx: `quantumult-x:///update-configuration?remote-resource=${encoded}`,
    shadowrocket: `sub://${utf8ToBase64(url)}`,
  }[client];
}

export function sourceStats(source, now = Date.now(), locale = getLocale()) {
  const info = source.info || {};
  const bytes = (value) => {
    if (value >= 1024 ** 5) return (value / 1024 ** 5).toFixed(1) + " PB";
    if (value >= 1024 ** 4) return (value / 1024 ** 4).toFixed(1) + " TB";
    if (value >= 1024 ** 3) return (value / 1024 ** 3).toFixed(1) + " GB";
    if (value >= 1024 ** 2) return (value / 1024 ** 2).toFixed(1) + " MB";
    if (value >= 1024) return (value / 1024).toFixed(1) + " KB";
    return value + " B";
  };
  const quotaBytes = (value) => value >= 1024 ** 3 || value < 1024 ** 2
    ? bytes(value)
    : (value / 1024 ** 2).toFixed(0) + " MB";
  const remaining = Number.isFinite(info.total)
    ? Math.max(0, info.total - (info.upload || 0) - (info.download || 0))
    : null;
  const rawExpire = Number(info.expire);
  const expireMs = Number.isFinite(rawExpire) && rawExpire > 0
    ? (rawExpire >= 1e12 ? rawExpire : rawExpire * 1000)
    : 0;
  const expiry = expireMs
    ? Math.ceil((expireMs - now) / 86400000)
    : null;
  const en = isEnglish(locale);
  return {
    traffic:
      remaining === null
        ? "—"
        : `${quotaBytes(remaining)} / ${quotaBytes(info.total)}`,
    upload: Number.isFinite(info.upload) ? bytes(info.upload) : null,
    download: Number.isFinite(info.download) ? bytes(info.download) : null,
    expiry:
      expiry === null
        ? "—"
        : expiry <= 0
          ? tx("已到期", "Expired", locale)
          : en
            ? expiry === 1
              ? "Expires in 1 day"
              : `Expires in ${expiry} days`
            : `${expiry} 天后到期`,
    expired: expiry !== null && expiry <= 0,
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

const EN_DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function sourceDates(source, locale = getLocale()) {
  const formatter = isEnglish(locale) ? EN_DATE_FORMATTER : ZH_DATE_FORMATTER;
  const format = (value, fallback) => {
    if (!value) return fallback;
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? fallback
      : formatter.format(date);
  };
  const rawExpire = Number(source.info?.expire);
  const expireMs = Number.isFinite(rawExpire) && rawExpire > 0
    ? (rawExpire >= 1e12 ? rawExpire : rawExpire * 1000)
    : 0;
  return {
    updated: format(source.updatedAt, tx("尚未更新", "Not updated", locale)),
    expires: format(expireMs, tx("未提供", "Not provided", locale)),
  };
}
