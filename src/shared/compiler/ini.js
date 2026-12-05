import { getLocale, tx } from "../i18n.js";
import { FORBIDDEN_KEYS } from "../model.js";

const QX_REPEATABLE_DNS_KEYS = new Set(["server", "doh-server", "doq-server", "address"]);

function parseIniSectionName(rawName, locale = getLocale()) {
  const name = rawName.trim();
  if (!name || FORBIDDEN_KEYS.has(name)) {
    throw Error(
      tx(
        "CONF 包含无效的配置段名称：" + rawName,
        "CONF contains an invalid section name: " + rawName,
        locale,
      ),
    );
  }
  return name;
}

export function parseIni(text, locale = getLocale()) {
  const result = Object.create(null);
  let key = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    if (!s || /^[#;]/.test(s)) continue;
    const m = s.match(/^\[([^\]]+)\]$/);
    if (m) {
      key = parseIniSectionName(m[1], locale);
      result[key] ??= [];
    } else (result[key] ??= []).push(s);
  }
  return result;
}

export function parseIniWithComments(text, locale = getLocale()) {
  const result = Object.create(null);
  let key = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    if (!s) continue;
    const m = !/^[#;]/.test(s) && s.match(/^\[([^\]]+)\]$/);
    if (m) {
      key = parseIniSectionName(m[1], locale);
      result[key] ??= [];
    } else (result[key] ??= []).push(s);
  }
  return result;
}

export function validateConf(text, locale = getLocale()) {
  for (const [index, raw] of String(text).split(/\r?\n/).entries()) {
    const lineStr = raw.trim();
    if (lineStr.startsWith("[") && !/^\[[^\[\]]+\]$/.test(lineStr))
      throw Error(
        tx(
          "CONF 第 " + (index + 1) + " 行的配置段标题无效",
          "Invalid CONF section header on line " + (index + 1),
          locale,
        ),
      );
  }
  const sections = parseIni(text, locale),
    names = Object.keys(sections);
  if (!String(text).trim() || !names.some(Boolean) || names.includes(""))
    throw Error(
      tx(
        "CONF 配置需使用 [section] 标题和对应的配置内容",
        "CONF config must use [section] headers with configuration entries",
        locale,
      ),
    );
  return sections;
}

const iniKeyOf = (lineStr) =>
  lineStr.match(/^([\w.-]+)\s*=/)?.[1]?.trim().toLowerCase() || "";

function mergeIniSectionLines(existingLines, incomingLines, sectionName) {
  const secKey = String(sectionName || "").toLowerCase();
  const merged = [...existingLines];
  const keyIndex = new Map();
  const existingKeyCounts = new Map();
  const exactSet = new Set();

  for (let idx = 0; idx < merged.length; idx++) {
    const s = merged[idx].trim();
    if (!s || /^[#;]/.test(s)) continue;
    exactSet.add(s);
    const k = iniKeyOf(s);
    if (k) {
      if (!keyIndex.has(k)) keyIndex.set(k, idx);
      existingKeyCounts.set(k, (existingKeyCounts.get(k) || 0) + 1);
    }
  }

  const incomingKeyCounts = new Map();
  for (const raw of incomingLines) {
    const s = raw.trim();
    if (!s || /^[#;]/.test(s)) continue;
    const k = iniKeyOf(s);
    if (k) incomingKeyCounts.set(k, (incomingKeyCounts.get(k) || 0) + 1);
  }

  const isRepeatable = (k) =>
    secKey === "policy" ||
    secKey === "server_local" ||
    (secKey === "dns" && QX_REPEATABLE_DNS_KEYS.has(k)) ||
    (incomingKeyCounts.get(k) || 0) > 1 ||
    (existingKeyCounts.get(k) || 0) > 1;

  for (const raw of incomingLines) {
    const s = raw.trim();
    if (!s) continue;
    if (/^[#;]/.test(s)) {
      merged.push(s);
      continue;
    }
    const k = iniKeyOf(s);
    if (!k || isRepeatable(k)) {
      if (!exactSet.has(s)) {
        exactSet.add(s);
        merged.push(s);
      }
      continue;
    }
    const idx = keyIndex.get(k);
    if (idx !== undefined) {
      exactSet.delete(merged[idx].trim());
      merged[idx] = s;
      exactSet.add(s);
    } else {
      keyIndex.set(k, merged.length);
      exactSet.add(s);
      merged.push(s);
    }
  }

  return merged;
}

export function mergeIni(base, extra, locale = getLocale()) {
  const sections = parseIniWithComments(base, locale);
  const keyMap = new Map(
    Object.keys(sections).map((name) => [name.toLowerCase(), name]),
  );
  for (const [k, values] of Object.entries(validateConf(extra, locale))) {
    const lower = k.toLowerCase();
    const targetKey = keyMap.get(lower) ?? k;
    if (!keyMap.has(lower)) {
      keyMap.set(lower, targetKey);
      sections[targetKey] = [];
    }
    sections[targetKey] = mergeIniSectionLines(
      sections[targetKey],
      values,
      targetKey,
    );
  }
  return (
    Object.entries(sections)
      .map(([k, v]) => (k ? "[" + k + "]\n" : "") + v.join("\n"))
      .join("\n\n") + "\n"
  );
}
