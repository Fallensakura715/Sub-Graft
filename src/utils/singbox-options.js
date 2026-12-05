import { isEntryEnabled } from "../shared/model.js";

/**
 * Returns deduplicated, non-empty tags of active sing-box DNS servers.
 * Pass `{ excludeFakeip: true }` for domain_resolver / route resolve dropdowns
 * and `{ excludeId }` to omit self-reference inside a DNS server editor.
 */
export function activeDnsServerTags(
  configOrStore,
  { excludeFakeip = false, excludeId = null } = {},
) {
  const config = configOrStore?.cfg?.value ?? configOrStore;
  const servers = config?.dns?.servers || [];
  const seen = new Set();
  const out = [];
  for (let i = 0; i < servers.length; i++) {
    const server = servers[i];
    if (!server || !isEntryEnabled(config, "dns.servers", server, i)) continue;
    if (excludeFakeip && server.type === "fakeip") continue;
    if (excludeId !== null && excludeId !== undefined && server.id === excludeId) {
      continue;
    }
    const tag = String(server.tag || "").trim();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
  }
  return out;
}

export function resolverOptions(configOrStore, { excludeId = null } = {}) {
  return activeDnsServerTags(configOrStore, { excludeFakeip: true, excludeId });
}

export function detourOptions(store) {
  return store.policies({ excludeReject: true }).filter((x) => x !== "DIRECT");
}

export function networkStrategyOptions(t) {
  return [
    ["default", t("default", "Default")],
    ["fallback", t("fallback", "Fallback")],
    ["hybrid", t("hybrid", "Hybrid")],
  ];
}

export function rejectMethodOptions(t) {
  return [
    ["default", t("default", "Default")],
    ["drop", t("drop", "Drop")],
    ["reply", t("reply", "Reply")],
  ];
}
