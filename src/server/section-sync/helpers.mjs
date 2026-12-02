import { SUBSCRIPTION_ALL_ID } from "../../shared/model.js";
import { groupIncludedSubscriptions, matchGroupNodes } from "../compiler/shared.mjs";

export const listStr = (v, sep = "\n") =>
  Array.isArray(v) ? v.map((x) => String(x)).join(sep) : v == null ? "" : String(v);

export function syncGroupMembers(names, existing, config, nodeNames, placeholder) {
  const existingSubs = groupIncludedSubscriptions(existing);
  if (existing?.filter || existing?.excludeFilter) {
    let automatic = new Set();
    try {
      automatic = new Set(matchGroupNodes(existing, config.nodes));
    } catch {
      // An invalid draft filter has no generated members to recover.
    }
    const explicit = new Set(existing.members || []);
    return {
      includeSubscriptions: existingSubs,
      members: names.filter((name) =>
        name !== placeholder && (explicit.has(name) || !automatic.has(name)),
      ),
    };
  }
  const includesNodes = names.includes(placeholder) || names.some((name) => nodeNames.has(name));
  let includeSubscriptions = existingSubs;
  if (includesNodes && !existingSubs.length) includeSubscriptions = [SUBSCRIPTION_ALL_ID];
  if (!includesNodes && names.length) includeSubscriptions = [];
  return {
    includeSubscriptions,
    members: names.filter((name) => name !== placeholder && !nodeNames.has(name)),
  };
}

export const csvStr = (v) =>
  Array.isArray(v) ? v.map((x) => String(x)).join(", ") : v == null ? "" : String(v);

export const hostsStr = (obj) => {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "";
  return Object.entries(obj)
    .map(([k, v]) => `${k} = ${Array.isArray(v) ? v.join(", ") : v}`)
    .join("\n");
};

export const boolVal = (v, fallback = false) => {
  if (typeof v === "boolean") return v;
  if (typeof v === "string") {
    const lower = v.trim().toLowerCase();
    if (lower === "true" || lower === "1") return true;
    if (lower === "false" || lower === "0") return false;
  }
  return fallback;
};

export const intVal = (v, fallback = "") => {
  if (v === "" || v === null || v === undefined) return fallback;
  const n = Number(String(v).replace(/s$/i, ""));
  return Number.isFinite(n) && Number.isInteger(n) ? n : fallback;
};

export function iniKV(linesArr = []) {
  const map = new Map();
  for (const raw of linesArr) {
    const line = String(raw || "").trim();
    if (!line || /^[#;]/.test(line)) continue;
    const eq = line.indexOf("=");
    if (eq < 0) {
      map.set(line.toLowerCase(), true);
      continue;
    }
    const key = line.slice(0, eq).trim().toLowerCase();
    const val = line.slice(eq + 1).trim();
    map.set(key, val);
  }
  return map;
}

export function iniSectionLookup(parsed, ...names) {
  for (const [k, v] of Object.entries(parsed || {})) {
    if (names.some((n) => n.toLowerCase() === k.toLowerCase())) return v;
  }
  return null;
}

export function canonicalEqual(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, i) => canonicalEqual(item, b[i]));
  }
  const ka = Object.keys(a).filter((k) => a[k] !== undefined).sort();
  const kb = Object.keys(b).filter((k) => b[k] !== undefined).sort();
  if (ka.length !== kb.length) return false;
  return ka.every((k, i) => k === kb[i] && canonicalEqual(a[k], b[k]));
}
