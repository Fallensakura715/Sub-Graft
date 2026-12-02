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

export function syncSectionToConfig(client, section, text, currentConfig, remoteSubscriptions = []) {
  let parsed;
  try {
    parsed = parseConfigSection(client, section, text);
  } catch (error) {
    return { errors: [error.message], config: currentConfig, exactMatch: false };
  }

  const next = structuredClone(currentConfig);
  if (next.sectionOverrides) delete next.sectionOverrides[section];

  if (client === "mihomo") syncMihomo(section, parsed, next, remoteSubscriptions);
  else if (client === "singbox") syncSingbox(section, parsed, next);
  else if (client === "xray") {
    const hasSourceBalancers = next.balancers?.some((balancer) => balancer.includeSubscriptions?.length || balancer.includeNodes);
    const baseline = parsed.routing?.balancers && hasSourceBalancers
      ? compile({ ...next, templateId: next.templateId || "custom" }, client, {
          mode: next.nodes?.length ? "full" : "template",
        }).config
      : undefined;
    syncXray(section, parsed, next, baseline?.routing?.balancers);
  }
  else syncIni(client, section, parsed, next, remoteSubscriptions);

  let exactMatch = false;
  try {
    const probe = structuredClone(next);
    if (!probe.templateId) probe.templateId = "custom";
    const mode = probe.nodes?.length || remoteSubscriptions.length ? "full" : "template";
    const compiled = compile(probe, client, { mode, remoteSubscriptions });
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
