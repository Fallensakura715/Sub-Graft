import { isObjectConfig } from "../../shared/section-meta.js";
import {
  compile,
  extractConfigSection,
  parseConfigSection,
  parseIni,
} from "../compiler.mjs";
import { canonicalEqual } from "./helpers.mjs";
import { syncMihomo } from "./mihomo.mjs";
import { syncSingbox } from "./singbox.mjs";
import { syncXray } from "./xray.mjs";
import { syncIni } from "./ini.mjs";

export function syncSectionToConfig(client, section, text, currentConfig) {
  let parsed;
  try {
    parsed = parseConfigSection(client, section, text);
  } catch (error) {
    return { errors: [error.message], config: currentConfig, exactMatch: false };
  }

  const next = structuredClone(currentConfig);
  if (next.sectionOverrides) delete next.sectionOverrides[section];

  if (client === "mihomo") syncMihomo(section, parsed, next);
  else if (client === "singbox") syncSingbox(section, parsed, next);
  else if (client === "xray") syncXray(section, parsed, next);
  else syncIni(client, section, parsed, next);

  let exactMatch = false;
  try {
    const probe = structuredClone(next);
    if (!probe.templateId) probe.templateId = "custom";
    const mode = probe.nodes?.length ? "full" : "template";
    const compiled = compile(probe, client, { mode });
    if (!compiled.errors.length) {
      const extracted = extractConfigSection(compiled, client, section);
      if (isObjectConfig(client)) {
        exactMatch = canonicalEqual(extracted.config || {}, parsed);
      } else {
        const expected = parseIni(extracted.text || "");
        exactMatch = canonicalEqual(expected, parsed);
      }
    }
  } catch {
    exactMatch = false;
  }

  return { errors: [], config: next, exactMatch };
}
