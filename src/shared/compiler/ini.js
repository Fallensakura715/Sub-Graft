const FORBIDDEN_INI_SECTIONS = new Set(["__proto__", "prototype", "constructor"]);

function parseIniSectionName(rawName) {
  const name = rawName.trim();
  if (!name || FORBIDDEN_INI_SECTIONS.has(name)) {
    throw Error("CONF 包含无效的配置段名称：" + rawName);
  }
  return name;
}

export function parseIni(text) {
  const result = Object.create(null);
  let key = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    if (!s || /^[#;]/.test(s)) continue;
    const m = s.match(/^\[([^\]]+)\]$/);
    if (m) {
      key = parseIniSectionName(m[1]);
      result[key] ??= [];
    } else (result[key] ??= []).push(s);
  }
  return result;
}

export function parseIniWithComments(text) {
  const result = Object.create(null);
  let key = "";
  for (const raw of String(text).split(/\r?\n/)) {
    const s = raw.trim();
    if (!s) continue;
    const m = !/^[#;]/.test(s) && s.match(/^\[([^\]]+)\]$/);
    if (m) {
      key = parseIniSectionName(m[1]);
      result[key] ??= [];
    } else (result[key] ??= []).push(s);
  }
  return result;
}

export function validateConf(text) {
  for (const [index, raw] of String(text).split(/\r?\n/).entries()) {
    const lineStr = raw.trim();
    if (lineStr.startsWith("[") && !/^\[[^\[\]]+\]$/.test(lineStr))
      throw Error("CONF 第 " + (index + 1) + " 行的配置段标题无效");
  }
  const sections = parseIni(text),
    names = Object.keys(sections);
  if (!String(text).trim() || !names.some(Boolean) || names.includes(""))
    throw Error("CONF 配置需使用 [section] 标题和对应的配置内容");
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
    (secKey === "dns" && k === "server") ||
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

export function mergeIni(base, extra) {
  const sections = parseIniWithComments(base);
  const keyMap = new Map(
    Object.keys(sections).map((name) => [name.toLowerCase(), name]),
  );
  for (const [k, values] of Object.entries(validateConf(extra))) {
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
