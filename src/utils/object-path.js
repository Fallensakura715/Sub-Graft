const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function setPath(obj, path, value) {
  const keys = String(path).split(".");
  if (keys.some((key) => FORBIDDEN_KEYS.has(key))) return;
  let current = obj;
  for (const key of keys.slice(0, -1)) {
    if (current[key] == null) current[key] = {};
    current = current[key];
  }
  current[keys.at(-1)] = value;
}

export function uniqueLabel(existing, base) {
  const taken = new Set(
    existing.map((item) => String(item || "").trim()).filter(Boolean),
  );
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base}-${index}`)) index++;
  return `${base}-${index}`;
}
