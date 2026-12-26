import { validateIosSections } from "../compiler/validate-ios.js";
import { generalOwner, sharesGeneral } from "../compiler/ios-general.js";
import { clearSharedGeneral, saveSharedGeneral, saveSharedHost } from "./ios-general.js";
import YAML from "yaml";
import { getLocale, tx } from "../i18n.js";
import {
  excludesSubscriptionNodes, isEntryEnabled, isSingboxClient, isSingboxLx,
  stripNodeMeta, usesRemoteSubscriptions,
} from "../model.js";
import { isClashProxy } from "../compiler/node-links.js";
import { SINGBOX_REMOVED_OUTBOUND_TYPES, SINGBOX_SERVERLESS_OUTBOUND_TYPES } from "../compiler/shared.js";
import { isXrayNode } from "../xray.js";
import {
  configSectionHasKey,
  isObjectConfig,
  sharedSectionSubkeys,
} from "../section-meta.js";
import {
  compile,
  extractConfigSection,
  fullConfigSections,
  parseConfigSection,
  parseIni,
  sources,
} from "../compiler.js";
import { canonicalEqual, iniSectionLookup } from "./helpers.js";
import { prepareClashProviderSync, syncClash } from "./clash.js";
import { syncSingbox } from "./singbox.js";
import { syncXray } from "./xray.js";
import { normalizeQxRemoteFilter, syncIni } from "./ini.js";

const OBJECT_SECTIONS = ["general", "dns", "inbounds", "panel", "groups", "rules"];
const INI_SECTIONS = ["general", "dns", "groups", "rules", "mitm"];

function sliceParsedSection(client, parsed, sec) {
  if (isObjectConfig(client)) {
    const out = {};
    for (const [key, value] of Object.entries(parsed || {})) {
      if (!configSectionHasKey(client, sec, key)) continue;
      const subkeys = sharedSectionSubkeys[client]?.[key]?.[sec];
      if (subkeys && value && typeof value === "object" && !Array.isArray(value)) {
        const filtered = Object.fromEntries(
          Object.entries(value).filter(([sub]) => subkeys.includes(sub)),
        );
        if (Object.keys(filtered).length) out[key] = filtered;
      } else {
        out[key] = value;
      }
    }
    return out;
  }
  const out = {};
  for (const [name, values] of Object.entries(parsed || {})) {
    if (configSectionHasKey(client, sec, name)) out[name] = values;
  }
  return out;
}

function iniProxyLineName(client, line) {
  const s = String(line || "").trim();
  if (!s || /^[#;]/.test(s)) return "";
  if (client === "quantumultx") {
    const m = /(?:^|,)\s*tag\s*=\s*([^,]+)/i.exec(s);
    return m ? m[1].trim() : "";
  }
  const eq = s.indexOf("=");
  return eq > 0 ? s.slice(0, eq).trim() : "";
}

// A preview may contain rendered subscription nodes, Xray balancer aliases
// and protocol outbounds authored in the sing-box form. Only new, explicitly
// named proxies belong in the manual node file.
function fullConfigAdditions(client, parsed, baseline, config, locale) {
  const clash = client === "clash";
  const singbox = isSingboxClient(client);
  const key = clash ? "name" : "tag";
  const items = (doc) => {
    const list = (field) => Array.isArray(doc?.[field]) ? doc[field] : [];
    if (clash) return list("proxies");
    if (!singbox) return list("outbounds");
    return [...list("outbounds"), ...list("endpoints")];
  };
  const isProxy = (item) => {
    if (clash) return isClashProxy(item);
    if (!singbox) return isXrayNode(item);
    return item?.type && !["direct", "selector", "urltest", "chain"].includes(item.type) &&
      !SINGBOX_REMOVED_OUTBOUND_TYPES.has(item.type) && !SINGBOX_SERVERLESS_OUTBOUND_TYPES.has(item.type);
  };
  const previous = new Set(items(baseline).filter(isProxy).map((item) => item[key]));
  const existing = new Map((config.nodes || []).map((node) => [node[key], node]));
  const managed = new Set();
  if (singbox) {
    for (const g of config.groups || []) {
      if (["select", "url-test", "direct", "chain"].includes(g.type)) continue;
      managed.add(g.name);
      managed.add(g.nativeTag);
    }
    for (const item of items(config.nativeBase)) managed.add(item?.tag);
  }
  const endpoints = new Set(singbox && Array.isArray(parsed.endpoints) ? parsed.endpoints : []);
  const seen = new Set(clash && Array.isArray(parsed["proxy-groups"])
    ? parsed["proxy-groups"].map((group) => group?.name) : []);
  const additions = [];
  for (const item of items(parsed)) {
    const name = item?.[key];
    if (typeof name !== "string" || !name.trim()) continue;
    if (seen.has(name)) throw Error(tx("节点或出站名称重复：" + name, "Duplicate node or outbound name: " + name, locale));
    seen.add(name);
    if (!isProxy(item) || previous.has(name) || managed.has(name)) continue;
    if (["DIRECT", "REJECT"].includes(name) || (client === "xray" && name === "dns-out")) {
      throw Error(tx("节点使用了保留名称：" + name, "Reserved node name: " + name, locale));
    }

    const node = stripNodeMeta(item);
    if (existing.has(name)) {
      if (canonicalEqual(stripNodeMeta(existing.get(name)), node)) continue;
      // Renaming just the node would silently point selectors and routes at
      // the wrong connection.
      throw Error(tx("节点与已有节点同名，请先重命名：" + name, "Rename the conflicting node before importing: " + name, locale));
    }
    if (endpoints.has(item)) node._singboxEndpoint = true;
    additions.push(node);
  }
  return additions;
}

function extractExtraNodes(client, baselineParsed, currentConfig) {
  const extra = new Set();
  if (!baselineParsed || typeof baselineParsed !== "object") return extra;
  const localNodes = new Set((currentConfig.nodes || []).map((n) => n.tag || n.name).filter(Boolean));
  if (isSingboxClient(client)) {
    const knownGroups = new Set(
      (currentConfig.groups || []).flatMap((g) => [g.name, g.nativeTag].filter(Boolean)),
    );
    for (const o of [...(baselineParsed.outbounds || []), ...(baselineParsed.endpoints || [])]) {
      if (!o || typeof o !== "object" || !o.tag) continue;
      if (["selector", "urltest", "direct", "block", "dns", "chain"].includes(o.type)) continue;
      if (!knownGroups.has(o.tag) && !localNodes.has(o.tag)) extra.add(String(o.tag));
    }
    return extra;
  }
  if (client === "clash") {
    for (const p of baselineParsed.proxies || []) {
      if (p?.name && !localNodes.has(p.name)) extra.add(String(p.name));
    }
    return extra;
  }
  if (!isObjectConfig(client)) {
    const lines =
      client === "quantumultx"
        ? iniSectionLookup(baselineParsed, "server_local") || []
        : iniSectionLookup(baselineParsed, "Proxy") || [];
    for (const raw of lines) {
      const name = iniProxyLineName(client, raw);
      if (name && !localNodes.has(name)) extra.add(name);
    }
  }
  return extra;
}

function extractBaselineGroupNames(client, baselineParsed) {
  if (!baselineParsed || typeof baselineParsed !== "object") return null;
  if (client === "clash") {
    if (!Array.isArray(baselineParsed["proxy-groups"])) return null;
    return new Set(baselineParsed["proxy-groups"].map((g) => g?.name).filter(Boolean));
  }
  if (isSingboxClient(client)) {
    if (!Array.isArray(baselineParsed.outbounds)) return null;
    return new Set(baselineParsed.outbounds.map((o) => o?.tag).filter(Boolean));
  }
  if (!isObjectConfig(client)) {
    const lines =
      client === "quantumultx"
        ? iniSectionLookup(baselineParsed, "policy")
        : iniSectionLookup(baselineParsed, "Proxy Group");
    if (!lines) return null;
    const names = new Set();
    for (const raw of lines) {
      const s = String(raw || "").trim();
      if (!s || /^[#;]/.test(s)) continue;
      const eq = s.indexOf("=");
      if (eq < 0) continue;
      const name =
        client === "quantumultx"
          ? s.slice(eq + 1).split(",")[0]?.trim()
          : s.slice(0, eq).trim();
      if (name) names.add(name);
    }
    return names;
  }
  return null;
}

function normalizeGroupsForCompare(client, slice, extraNodeNames, omittedGroupNames) {
  if (!slice || typeof slice !== "object") return slice;
  const ignore = new Set([...(extraNodeNames || []), ...(omittedGroupNames || [])]);
  if (!ignore.size) return slice;
  if (isSingboxClient(client) && (Array.isArray(slice.outbounds) || Array.isArray(slice.endpoints))) {
    const placeholders = new Set(["PROXY"]);
    const nextSlice = { ...slice };
    if (Array.isArray(slice.outbounds)) {
      nextSlice.outbounds = slice.outbounds
        .filter((o) => o && !ignore.has(o.tag))
        .map((o) =>
          Array.isArray(o.outbounds)
            ? { ...o, outbounds: o.outbounds.filter((t) => !ignore.has(t) && !placeholders.has(t)) }
            : o,
        );
    }
    if (Array.isArray(slice.endpoints)) {
      const eps = slice.endpoints.filter((ep) => ep && !ignore.has(ep.tag));
      if (eps.length) nextSlice.endpoints = eps;
      else delete nextSlice.endpoints;
    }
    return nextSlice;
  }
  if (client === "clash") {
    return {
      ...slice,
      ...(Array.isArray(slice.proxies)
        ? { proxies: slice.proxies.filter((p) => p && !extraNodeNames.has(p.name)) }
        : {}),
      ...(Array.isArray(slice["proxy-groups"])
        ? {
            "proxy-groups": slice["proxy-groups"]
              .filter((g) => g && !omittedGroupNames.has(g.name))
              .map((g) =>
                Array.isArray(g.proxies)
                  ? { ...g, proxies: g.proxies.filter((p) => !ignore.has(p) && p !== "PROXY_NODE") }
                  : g,
              ),
          }
        : {}),
    };
  }
  if (!isObjectConfig(client)) {
    const out = {};
    for (const [k, v] of Object.entries(slice)) {
      const low = k.toLowerCase();
      if (low === "proxy" || low === "server_local") {
        out[k] = (v || []).filter((line) => !extraNodeNames.has(iniProxyLineName(client, line)));
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return slice;
}

function serializeSectionSlice(client, slice) {
  if (client === "clash") {
    return YAML.stringify(slice, { lineWidth: 0 }).trimEnd() + "\n";
  }
  if (isObjectConfig(client)) {
    return JSON.stringify(slice, null, 2) + "\n";
  }
  return (
    Object.entries(slice)
      .map(([k, v]) => (k ? "[" + k + "]\n" : "") + (v || []).join("\n"))
      .join("\n\n") + "\n"
  );
}

const SINGBOX_LIST_RULE_KEYS = new Set([
  "domain",
  "domain_suffix",
  "domain_keyword",
  "domain_regex",
  "ip_cidr",
  "rule_set",
  "protocol",
  "network",
  "process_name",
  "query_type",
  "port",
  "port_range",
  "sniffer",
  "answer",
]);

function normalizeSingboxRuleList(rules) {
  if (!Array.isArray(rules)) return rules;
  return rules.map((rule) => {
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) return rule;
    const out = { ...rule };
    for (const key of SINGBOX_LIST_RULE_KEYS) {
      if (out[key] !== undefined && !Array.isArray(out[key])) {
        out[key] = [out[key]];
      }
    }
    return out;
  });
}

function normalizeCommaSpacingLine(line) {
  if (typeof line !== "string" || line.includes("\"") || line.includes("'")) return line;
  return line.split(",").map((part) => part.trim()).join(",");
}

function normalizeSectionForCompare(client, sec, value) {
  if (!value || typeof value !== "object") return value;
  if (isSingboxClient(client)) {
    if (sec === "inbounds" && Array.isArray(value.inbounds)) {
      return {
        ...value,
        inbounds: value.inbounds.map((item) =>
          item?.type === "tun" && typeof item.route_exclude_address_set === "string"
            ? { ...item, route_exclude_address_set: [item.route_exclude_address_set] }
            : item,
        ),
      };
    }
    if (sec === "rules" && value.route && Array.isArray(value.route.rules)) {
      return {
        ...value,
        route: { ...value.route, rules: normalizeSingboxRuleList(value.route.rules) },
      };
    }
    if (sec === "dns" && value.dns && Array.isArray(value.dns.rules)) {
      return {
        ...value,
        dns: { ...value.dns, rules: normalizeSingboxRuleList(value.dns.rules) },
      };
    }
    return value;
  }
  if (client === "clash" && sec === "rules" && Array.isArray(value.rules)) {
    return {
      ...value,
      rules: value.rules.map(normalizeCommaSpacingLine),
    };
  }
  if (client === "clash" && sec === "dns") {
    const key = "proxy-server-nameserver-policy";
    const policies = value.dns?.[key];
    if (value.dns && Object.hasOwn(value.dns, key)) {
      // Mihomo evaluates these keys in YAML order. canonicalEqual sorts object keys.
      const normalized = Object.entries(policies ?? {}).map(([domain, servers]) =>
        [domain, typeof servers === "string" ? [servers] : servers],
      );
      return { ...value, dns: { ...value.dns, [key]: normalized.length ? normalized : undefined } };
    }
  }
  if (!isObjectConfig(client) && sec === "rules") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const low = k.toLowerCase();
      if ((low === "rule" || low === "filter_local") && Array.isArray(v)) {
        out[k] = v.map(normalizeCommaSpacingLine);
      } else if (client === "quantumultx" && low === "filter_remote" && Array.isArray(v)) {
        out[k] = v.map(normalizeQxRemoteFilter);
      } else {
        out[k] = v;
      }
    }
    return out;
  }
  return value;
}

function syncOneSection(client, sec, parsed, next, remoteSubscriptions, groupOptions, compiledBalancers) {
  if (client === "clash") syncClash(sec, parsed, next, remoteSubscriptions, groupOptions);
  else if (isSingboxClient(client))
    syncSingbox(sec, parsed, next, { ...(groupOptions || {}), isLx: isSingboxLx(client) });
  else if (client === "xray") syncXray(sec, parsed, next, compiledBalancers, groupOptions);
  else syncIni(client, sec, parsed, next, remoteSubscriptions, groupOptions);
}

function xrayBaselineBalancers(parsed, next) {
  const hasSourceBalancers = next.balancers?.some(
    (balancer) => balancer.includeSubscriptions?.length || balancer.includeNodes,
  );
  if (!parsed.routing?.balancers || !hasSourceBalancers) return undefined;
  return compile({ ...next, templateId: next.templateId || "custom" }, "xray", {
    mode: next.nodes?.length ? "full" : "template",
  }).config?.routing?.balancers;
}

/**
 * On failure no edits are applied; callers get the original config, never
 * a partially updated copy. A shared INI section may own several overrides.
 * @typedef {{ errors: [string], config: object, exactMatch: false } |
 *   { errors: [], config: object, exactMatch: boolean, overridesHandled?: boolean,
 *     changedSections?: string[], nodeAdditions?: object[], warnings?: string[] }} SectionSyncResult
 */
/** @returns {SectionSyncResult} */
export function syncSectionToConfig(
  client,
  section,
  text,
  currentConfig,
  remoteSubscriptions = [],
  options = {},
) {
  const locale = options.locale ?? getLocale();
  let parsed;
  const warnings = [];
  try {
    parsed = parseConfigSection(client, section, text, locale);
    if (!isObjectConfig(client)) {
      validateIosSections(client, parsed, (_, message) => warnings.push(message), locale);
    }
  } catch (error) {
    return { errors: [error.message], config: currentConfig, exactMatch: false };
  }

  const next = structuredClone(currentConfig);
  const effectiveRemote = usesRemoteSubscriptions(client, next) ? remoteSubscriptions : [];
  const explicitMode = options.mode === "template" || options.mode === "full" ? options.mode : undefined;
  const clashProviders = client === "clash" && effectiveRemote.length &&
    (section === "groups" || fullConfigSections.has(section))
    ? prepareClashProviderSync(next, effectiveRemote, options.baselineText, text)
    : undefined;

  const shared = sharesGeneral(client) && (section === "general" || section === "dns");
  let baselineParsed = null;
  if ((shared || fullConfigSections.has(section)) && typeof options.baselineText === "string" && options.baselineText.trim()) {
    try {
      baselineParsed = parseConfigSection(client, section, options.baselineText, locale);
    } catch {
      // An absent or invalid previous draft is not evidence of a deletion.
    }
  }

  if (fullConfigSections.has(section)) {
    const fullOverrideKeys = Object.keys(next.sectionOverrides || {}).filter((key) =>
      fullConfigSections.has(key),
    );
    const hasFullOverride = fullOverrideKeys.length > 0;

    const sections = isObjectConfig(client) ? OBJECT_SECTIONS : INI_SECTIONS;
    const comparableSlice = (doc, sec) => {
      const slice = sliceParsedSection(client, doc, sec);
      return client === "clash" && sec === "dns" ? normalizeSectionForCompare(client, sec, slice) : slice;
    };
    const changedSections =
      !hasFullOverride && baselineParsed
        ? sections.filter(
            (sec) =>
              (sec === "groups" && clashProviders?.prefixEdited) ||
              !canonicalEqual(comparableSlice(parsed, sec), comparableSlice(baselineParsed, sec)),
          )
        : [...sections];

    if (!changedSections.length) {
      return { errors: [], config: next, exactMatch: true, changedSections: [], ...(warnings.length && { warnings }) };
    }

    if (hasFullOverride && next.sectionOverrides) {
      for (const key of fullOverrideKeys) delete next.sectionOverrides[key];
    }

    let nodeAdditions = [];
    if (isObjectConfig(client) && changedSections.includes("groups") &&
        (explicitMode !== "template" || options.importNodes)) {
      try {
        nodeAdditions = fullConfigAdditions(client, parsed, baselineParsed, next, locale);
        if (nodeAdditions.length) next.nodes = [...(next.nodes || []), ...nodeAdditions];
      } catch (error) {
        return { errors: [error.message], config: currentConfig, exactMatch: false };
      }
    }

    const extraNodeNames = extractExtraNodes(client, baselineParsed, currentConfig);
    const baselineGroupNames = extractBaselineGroupNames(client, baselineParsed);
    const omittedGroupNames = new Set(
      baselineGroupNames
        ? (currentConfig.groups || [])
            .filter(
              (g, idx) =>
                isEntryEnabled(currentConfig, "groups", g, idx) &&
                g?.omitWhenEmpty &&
                g.name &&
                !baselineGroupNames.has(g.name),
            )
            .map((g) => g.name)
        : [],
    );
    const syncMode = nodeAdditions.length ? "full" : explicitMode;
    const groupOptions = {
      extraNodeNames, baselineGroupNames, mode: syncMode, clashProviders,
      skipSharedDns: changedSections.includes("dns"),
    };
    const compiledBalancers = client === "xray" ? xrayBaselineBalancers(parsed, next) : undefined;

    for (const sec of changedSections) {
      if (next.sectionOverrides) delete next.sectionOverrides[sec];
      syncOneSection(client, sec, parsed, next, effectiveRemote, groupOptions, compiledBalancers);
    }

    // A pasted profile may replace the preset's default group. Only
    // reconcile inherited references, never rewrite a supplied DNS route.
    if (nodeAdditions.length && isSingboxClient(client)) {
      const removed = new Set((currentConfig.groups || []).map((g) => g.name));
      for (const group of next.groups) removed.delete(group.name);
      for (const node of next.nodes) removed.delete(node.tag);
      if (removed.has(next.ruleDownload) && next.ruleDownload === currentConfig.ruleDownload && !sources(next).length) {
        next.ruleDownload = "";
      }
      if (options.importNodes && parsed.route?.final && !parsed.dns && !next.sectionOverrides?.dns) {
        for (const server of next.dns?.servers || []) {
          if (removed.has(server.detour)) server.detour = next.final;
        }
      }
    }

    let compiled = null;
    const probeMode =
      syncMode === "template"
        ? "template"
        : isSingboxClient(client) && !next.nodes?.length && extraNodeNames.size > 0
          ? "template"
          : syncMode || (next.nodes?.length || effectiveRemote.length || excludesSubscriptionNodes(client, next) ? "full" : "template");
    try {
      const probe = structuredClone(next);
      if (!probe.templateId) probe.templateId = "custom";
      compiled = compile(probe, client, { mode: probeMode, remoteSubscriptions: effectiveRemote, locale });
    } catch {
      compiled = null;
    }

    let allExact = true;
    const hasSharedIniGeneral = sharesGeneral(client);
    for (const sec of changedSections) {
      const parsedSlice = sliceParsedSection(client, parsed, sec);
      if (hasSharedIniGeneral && sec === "general") {
        if (!saveSharedGeneral(next, client, parsedSlice, compiled, baselineParsed, currentConfig.sectionOverrides)) allExact = false;
        continue;
      }
      let secExact = false;
      if (compiled && !compiled.errors.length) {
        const extracted = extractConfigSection(compiled, client, sec);
        const expected = isObjectConfig(client)
          ? extracted.config || {}
          : parseIni(extracted.text || "");
        if (sec === "groups" && (extraNodeNames.size || omittedGroupNames.size)) {
          secExact = canonicalEqual(
            normalizeGroupsForCompare(client, expected, extraNodeNames, omittedGroupNames),
            normalizeGroupsForCompare(client, parsedSlice, extraNodeNames, omittedGroupNames),
          );
        } else {
          secExact = canonicalEqual(
            normalizeSectionForCompare(client, sec, expected),
            normalizeSectionForCompare(client, sec, parsedSlice),
          );
        }
      }
      if (secExact) {
        if (next.sectionOverrides) delete next.sectionOverrides[sec];
        continue;
      }
      if (hasSharedIniGeneral && sec === "dns" && changedSections.includes("general")) {
        if (!saveSharedHost(next, parsedSlice, compiled)) allExact = false;
        continue;
      }
      allExact = false;
      const sliceForOverride =
        sec === "groups" && extraNodeNames.size
          ? normalizeGroupsForCompare(client, parsedSlice, extraNodeNames, new Set())
          : parsedSlice;
      if (Object.keys(sliceForOverride).length) {
        (next.sectionOverrides ??= {})[sec] = serializeSectionSlice(client, sliceForOverride);
      }
    }

    return {
      errors: [], config: next, exactMatch: allExact, changedSections, overridesHandled: true,
      ...(nodeAdditions.length && { nodeAdditions }), ...(warnings.length && { warnings }),
    };
  }

  if (next.sectionOverrides) delete next.sectionOverrides[section];

  // Older projects could store the whole shared section on the DNS page.
  // A [Host]-only paste must not drop that replacement when clearing DNS.
  const priorDnsGeneral = shared && section === "dns"
    ? iniSectionLookup(parseIni(currentConfig.sectionOverrides?.dns || ""), "General")
    : null;
  if (priorDnsGeneral && !iniSectionLookup(parsed, "General")) parsed.General = priorDnsGeneral;
  const general = shared ? iniSectionLookup(parsed, "General") : null;
  const syncGeneral = shared && (section === "general" || general !== null);
  if (syncGeneral) {
    clearSharedGeneral(next);
    if (section === "dns") {
      // A DNS-only paste must not reset the other page's unrelated fields.
      if (general.some((line) => generalOwner(client, line) === "general")) {
        syncIni(client, "general", parsed, next, [], { skipSharedDns: true });
      } else {
        baselineParsed = null;
        // A pasted subset of DNS keys should not discard custom General
        // directives saved on the other page.
        if (general.length && general.every((line) => generalOwner(client, line) === "dns")) {
          const previous = priorDnsGeneral ||
            iniSectionLookup(parseIni(currentConfig.sectionOverrides?.general || ""), "General") || [];
          for (const line of previous) {
            if (generalOwner(client, line) !== "dns") general.push(line);
          }
        }
      }
    }
  }
  const compiledBalancers = client === "xray" ? xrayBaselineBalancers(parsed, next) : undefined;
  syncOneSection(client, section, parsed, next, effectiveRemote, { mode: explicitMode, clashProviders }, compiledBalancers);

  let exactMatch = false;
  let compiled;
  try {
    const probe = structuredClone(next);
    if (!probe.templateId) probe.templateId = "custom";
    const mode =
      explicitMode || (probe.nodes?.length || effectiveRemote.length || excludesSubscriptionNodes(client, probe) ? "full" : "template");
    compiled = compile(probe, client, { mode, remoteSubscriptions: effectiveRemote, locale });
    if (client === "clash" && section === "dns") {
      // Only the complete configuration can resolve the policy's rule providers.
      const errors = compiled.errorDetails.filter((e) => e.section === "dns").map((e) => e.message);
      if (errors.length) return { errors, config: currentConfig, exactMatch: false };
    }
    if (!shared && !compiled.errors.length) {
      const extracted = extractConfigSection(compiled, client, section);
      if (isObjectConfig(client)) {
        exactMatch = canonicalEqual(
          normalizeSectionForCompare(client, section, extracted.config || {}),
          normalizeSectionForCompare(client, section, parsed),
        );
      } else {
        const expected = parseIni(extracted.text || "");
        exactMatch = canonicalEqual(
          normalizeSectionForCompare(client, section, expected),
          normalizeSectionForCompare(client, section, parsed),
        );
      }
    }
  } catch {
    exactMatch = false;
  }

  if (shared) {
    exactMatch = true;
    if (syncGeneral) {
      const generalSlice = section === "dns" ? parseIni(currentConfig.sectionOverrides?.general || "") : parsed;
      exactMatch = saveSharedGeneral(next, client, parsed, compiled, baselineParsed, currentConfig.sectionOverrides, generalSlice);
    }
    if (section === "dns" && !saveSharedHost(next, parsed, compiled)) exactMatch = false;
  }
  return {
    errors: [], config: next, exactMatch,
    ...(shared && { overridesHandled: true }),
    ...(warnings.length && { warnings }),
  };
}
