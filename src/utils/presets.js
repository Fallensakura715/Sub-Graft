import { BUILTIN_TEMPLATE_NAMES, CLIENTS, hydratePresetConfig } from "../shared/model.js";

export function presetUrl(client, mode = "simple") {
  if (!Object.hasOwn(CLIENTS, client)) throw Error("不支持的客户端");
  if (!Object.hasOwn(BUILTIN_TEMPLATE_NAMES, mode)) throw Error("模板类型无效");
  const rawBase = import.meta.env?.BASE_URL || "/";
  const base = rawBase.endsWith("/") ? rawBase : rawBase + "/";
  return base + "presets/" + encodeURIComponent(client) + "-" + encodeURIComponent(mode) + ".json";
}

export async function fetchBuiltinPreset(
  client,
  mode = "simple",
  { fetchImpl = globalThis.fetch, cache } = {},
) {
  const url = presetUrl(client, mode);
  const cacheKey = client + ":" + mode;
  let raw = cache?.get(cacheKey);
  if (!raw) {
    const response = await fetchImpl(url);
    if (!response.ok) throw Error("内置预设加载失败（HTTP " + response.status + "）");
    raw = await response.json();
    cache?.set(cacheKey, raw);
  }
  return hydratePresetConfig(raw, mode);
}
