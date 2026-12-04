import { readFileSync } from "node:fs";
import { BUILTIN_TEMPLATE_NAMES, CLIENTS, hydratePresetConfig } from "../shared/model.js";

const presetsDir = new URL("../../public/presets/", import.meta.url);

export function createPreset(client, mode) {
  if (!Object.hasOwn(CLIENTS, client)) throw Error("不支持的客户端");
  if (!Object.hasOwn(BUILTIN_TEMPLATE_NAMES, mode)) throw Error("模板类型无效");
  const raw = JSON.parse(readFileSync(new URL(client + "-" + mode + ".json", presetsDir), "utf8"));
  return hydratePresetConfig(raw, mode);
}
