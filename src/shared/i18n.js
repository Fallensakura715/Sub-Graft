export const DEFAULT_LOCALE = "zh-CN";
export const SUPPORTED_LOCALES = Object.freeze(["zh-CN", "en"]);
export const LOCALE_STORAGE_KEY = "subgraft-locale";

export function normalizeLocale(value, { strict = false } = {}) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return strict ? "" : DEFAULT_LOCALE;
  if (raw === "en" || raw.startsWith("en-") || raw.startsWith("en_")) return "en";
  if (raw === "zh" || raw.startsWith("zh-") || raw.startsWith("zh_")) return "zh-CN";
  return strict ? "" : DEFAULT_LOCALE;
}

export function parseAcceptLanguage(header) {
  if (!header || typeof header !== "string") return DEFAULT_LOCALE;
  let bestLocale = DEFAULT_LOCALE;
  let bestQ = -1;
  for (const part of header.split(",")) {
    const [rawTag, ...params] = part.trim().split(";");
    const normalized = normalizeLocale(rawTag, { strict: true });
    if (!normalized) continue;
    const qParam = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
    const q = qParam ? Number(qParam.slice(2)) : 1;
    if (!Number.isFinite(q) || q <= 0) continue;
    if (q > bestQ) {
      bestQ = q;
      bestLocale = normalized;
    }
  }
  return bestLocale;
}

export function detectBrowserLocale() {
  const nav = globalThis.navigator;
  if (!nav) return DEFAULT_LOCALE;
  const list = Array.isArray(nav.languages) && nav.languages.length
    ? nav.languages
    : nav.language
      ? [nav.language]
      : [];
  if (!list.length) return DEFAULT_LOCALE;
  let hasNonEmpty = false;
  for (const entry of list) {
    const raw = String(entry || "").trim().toLowerCase();
    if (!raw) continue;
    hasNonEmpty = true;
    const normalized = normalizeLocale(raw, { strict: true });
    if (normalized) return normalized;
  }
  return hasNonEmpty ? "en" : DEFAULT_LOCALE;
}

export function loadSavedLocale() {
  try {
    if (typeof localStorage === "undefined") return "";
    return normalizeLocale(localStorage.getItem(LOCALE_STORAGE_KEY), { strict: true });
  } catch {
    return "";
  }
}

export function saveSavedLocale(locale) {
  try {
    if (typeof localStorage === "undefined") return;
    const normalized = normalizeLocale(locale, { strict: true });
    if (normalized) localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function resolveLocale(preferred) {
  const explicit = normalizeLocale(preferred, { strict: true });
  if (explicit) return explicit;
  const saved = loadSavedLocale();
  if (saved) return saved;
  return detectBrowserLocale();
}

let activeLocale = DEFAULT_LOCALE;
const listeners = new Set();

export function getLocale() {
  return activeLocale;
}

export function setLocale(locale) {
  const normalized = normalizeLocale(locale);
  if (activeLocale !== normalized) {
    activeLocale = normalized;
    for (const listener of listeners) {
      try {
        listener(activeLocale);
      } catch {}
    }
  }
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = activeLocale;
  }
  return activeLocale;
}

export function subscribeLocale(listener) {
  if (typeof listener !== "function") return () => {};
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isEnglish(locale = getLocale()) {
  return normalizeLocale(locale) === "en";
}

export function tx(zh, en, locale = getLocale()) {
  return isEnglish(locale) ? en : zh;
}
