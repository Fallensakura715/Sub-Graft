import { getLocale, tx } from "../shared/i18n.js";

export const turnstileEnabled = typeof __SUBGRAFT_TURNSTILE__ !== "undefined" && __SUBGRAFT_TURNSTILE__;
export const turnstileUnavailable = "此后端要求人机验证，但当前页面未包含 Turnstile。请选择其他后端。";
export const turnstileUnavailableText = (locale = getLocale()) =>
  tx(
    turnstileUnavailable,
    "This backend requires a Turnstile challenge, which is not enabled on this page. Please choose another backend.",
    locale,
  );

export function parseBackendAddress(value, locale = getLocale()) {
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw Error(tx("请填写有效的后端地址。", "Please enter a valid backend URL.", locale));
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw Error(tx("后端地址必须为 HTTP(S)。", "Backend URL must use HTTP(S).", locale));
  }
  if (url.href !== url.origin + "/")
    throw Error(tx("请填写不含路径的后端站点地址", "Please enter the backend origin URL without a path.", locale));
  return url;
}

export function parseBackendQueryParam(search = globalThis.location?.search || "") {
  if (!search || typeof search !== "string") return "";
  try {
    const raw = new URLSearchParams(search).get("backend");
    if (!raw || !raw.trim()) return "";
    return parseBackendAddress(raw).origin;
  } catch {
    return "";
  }
}

function configuredApiOrigin() {
  const value = import.meta.env?.VITE_SUBGRAFT_BACKEND_URL?.trim();
  if (!value) return "";
  try {
    return parseBackendAddress(value).origin;
  } catch {}
  return "";
}

const defaultApiOrigin = configuredApiOrigin();
const currentOrigin = globalThis.location?.origin || "";
export const frontendOnlyMode =
  import.meta.env?.VITE_SUBGRAFT_FRONTEND_ONLY === "1" && !defaultApiOrigin;
export const hasBuiltinBackend = !frontendOnlyMode;
export const builtinBackendAddress = defaultApiOrigin || (hasBuiltinBackend ? currentOrigin : "");

export function hasActiveBackend(base = "") {
  return Boolean(String(base || "").trim() || hasBuiltinBackend);
}

export function resolveApiBase(base = "") {
  const origin = base || defaultApiOrigin;
  return origin === currentOrigin && !base ? "" : origin;
}

export async function apiRequest(path, data, { base = "", headers = {}, locale = getLocale() } = {}) {
  if (!hasActiveBackend(base)) {
    throw Error(tx("尚未配置发布后端，请先添加自定义后端地址", "No publishing backend configured. Please add a custom backend URL first.", locale));
  }
  const mergedHeaders = {
    "Accept-Language": locale,
    ...headers,
  };
  const res = await fetch(
    resolveApiBase(base) + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", ...mergedHeaders },
          body: JSON.stringify(data),
        }
      : { headers: mergedHeaders },
  );
  const raw = await res.text();
  let json;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    if (!res.ok) {
      throw Error(tx(`服务请求失败（HTTP ${res.status}）`, `Request failed (HTTP ${res.status})`, locale));
    }
    throw Error(tx("服务返回了无法解析的响应内容", "Server returned an unreadable response", locale));
  }
  if (!res.ok || json.error)
    throw Object.assign(
      Error(json.error || tx(`请求失败（HTTP ${res.status}）`, `Request failed (HTTP ${res.status})`, locale)),
      { status: res.status, code: json.code },
    );
  return json;
}
