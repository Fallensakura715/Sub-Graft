import YAML from "yaml";
import { getLocale, tx } from "../i18n.js";
import { FORBIDDEN_KEYS } from "../model.js";
import {
  configSectionHasKey,
  isObjectConfig,
  sharedSectionSubkeys,
} from "../section-meta.js";
import { parseIniWithComments, validateConf } from "./ini.js";
import { dialerOf } from "./node-links.js";
import { parseJsonc, stringifyJsonWithComments } from "./jsonc.js";
import { cacheConflict, missingOutboundField, singboxVersion } from "../model/singbox-capabilities.js";
import { commentOutLines, stringifyYamlWithComments } from "./comments.js";

export const fullConfigSections = new Set(["subscriptions", "settings", "preview"]);

export function sectionError(section, message) {
  const err = new Error(message);
  err.section = section;
  return err;
}

function assertSafeKeys(value, locale = getLocale()) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) assertSafeKeys(item, locale);
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    if (FORBIDDEN_KEYS.has(k))
      throw Error(tx("原生扩展包含无效字段", "Native extension contains an invalid field", locale));
    assertSafeKeys(v, locale);
  }
}

export function deepMerge(a, b, locale = getLocale()) {
  if (!b || typeof b !== "object" || Array.isArray(b)) {
    assertSafeKeys(b, locale);
    return b;
  }
  const out =
    a && typeof a === "object" && !Array.isArray(a) ? { ...a } : {};
  for (const [k, v] of Object.entries(b)) {
    if (FORBIDDEN_KEYS.has(k))
      throw Error(tx("原生扩展包含无效字段", "Native extension contains an invalid field", locale));
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const baseVal = out[k];
      out[k] = deepMerge(
        baseVal && typeof baseVal === "object" && !Array.isArray(baseVal)
          ? baseVal
          : {},
        v,
        locale,
      );
    } else {
      assertSafeKeys(v, locale);
      out[k] = v;
    }
  }
  return out;
}

export function assertClashProxyDns(config, locale, full = true) {
  const resolvers = config.dns?.["proxy-server-nameserver"];
  if (Array.isArray(resolvers)) {
    const invalid = resolvers.findIndex((s) => typeof s !== "string" || !s.trim());
    if (invalid !== -1) throw sectionError("dns", tx(
      "节点解析器（proxy-server-nameserver）第 " + (invalid + 1) + " 项必须是非空地址。",
      "Entry " + (invalid + 1) + " of proxy-server-nameserver must be a non-empty address.", locale,
    ));
  }
  const policies = config.dns?.["proxy-server-nameserver-policy"];
  if (policies == null) return;
  if (typeof policies !== "object" || Array.isArray(policies)) {
    throw sectionError("dns", tx(
      "proxy-server-nameserver-policy 需使用域名到 DNS 服务器的映射。",
      "proxy-server-nameserver-policy must map domains to DNS servers.", locale,
    ));
  }
  if (Object.keys(policies).length && (!Array.isArray(resolvers) || !resolvers.length)) {
    throw sectionError("dns", tx(
      "使用节点解析策略时，请至少启用一个节点解析器（proxy-server-nameserver）。",
      "Proxy DNS policies require at least one enabled proxy-server-nameserver.", locale,
    ));
  }
  for (const [domain, value] of Object.entries(policies)) {
    const servers = Array.isArray(value) ? value : [value];
    if (!domain.trim() || !servers.length || servers.some((s) => typeof s !== "string" || !s.trim())) {
      throw sectionError("dns", tx(
        "请为每条节点解析策略填写域名匹配和 DNS 服务器。",
        "Enter a domain match and a DNS server for each proxy DNS policy.", locale,
      ));
    }
    if (full && /^rule-set:/i.test(domain)) {
      for (const tag of domain.slice(9).split(",")) {
        if (!Object.hasOwn(config["rule-providers"] || {}, tag)) {
          throw sectionError("dns", tx(
            "节点解析策略缺少对应的规则集：" + tag, "Missing rule provider for proxy DNS policy: " + tag, locale,
          ));
        }
        if (config["rule-providers"][tag]?.behavior === "ipcidr") {
          throw sectionError("dns", tx(
            "节点解析策略不能使用 ipcidr 规则集「" + tag + "」，请改用 domain 或 classical。",
            "Proxy DNS policies cannot use ipcidr rule provider " + tag + ". Use domain or classical.", locale,
          ));
        }
      }
    }
  }
}

export function assertSingboxCapabilities(config, locale = getLocale()) {
  const conflict = cacheConflict(config.dns);
  if (conflict) throw sectionError("dns", tx(
    "sing-box " + singboxVersion + " DNS 乐观缓存 optimistic 不能与 " + conflict + " 同时启用",
    "sing-box " + singboxVersion + " DNS optimistic conflicts with " + conflict, locale,
  ));
  for (const out of Array.isArray(config.outbounds) ? config.outbounds : []) {
    const field = missingOutboundField(out);
    if (field) {
      const requirement = field === "tls.enabled" ? "tls.enabled: true" : field;
      throw sectionError("groups", tx(
        "出站 " + (out.tag || out.type) + "（" + out.type + "）需要 " + requirement,
        "Outbound " + (out.tag || out.type) + " (" + out.type + ") requires " + requirement, locale,
      ));
    }
  }
}

export function assertDialerTargets(client, config, locale = getLocale()) {
  const list = (key) => Array.isArray(config[key]) ? config[key] : [];
  const clash = client === "clash";
  const items = clash ? list("proxies")
    : client === "xray" ? list("outbounds")
    : [...list("outbounds"), ...list("endpoints")];
  const targets = new Set();
  const duplicates = new Set();
  const edges = new Map();
  for (const node of items) {
    const name = clash ? node?.name : node?.tag;
    if (targets.has(name)) duplicates.add(name);
    targets.add(name);
    const ref = dialerOf(client, node);
    if (ref) edges.set(name, ref);
  }
  if (!edges.size) return;
  if (clash) {
    for (const name of ["DIRECT", "REJECT", "REJECT-DROP", "PASS", "PASS-RULE", "COMPATIBLE", "GLOBAL"]) targets.add(name);
    for (const group of list("proxy-groups")) targets.add(group?.name);
  }
  const key = clash ? "dialer-proxy" : client === "xray" ? "dialerProxy" : "detour";
  for (const [name, ref] of edges) {
    const repeated = duplicates.has(name) ? name : ref;
    if (duplicates.has(repeated)) throw sectionError("groups", tx(
      key + " 存在同名拨号节点：" + repeated,
      key + " has an ambiguous dialer node: " + repeated, locale,
    ));
    if (!targets.has(ref)) throw sectionError("groups", tx(
      key + " 引用了不存在的拨号目标：" + ref,
      key + " references a missing dialer: " + ref, locale,
    ));
  }
  // Overrides and edited previews can introduce cycles after mergeNodes.
  // Remove completed paths so long or overlapping chains are linear.
  for (const start of edges.keys()) {
    const path = new Set();
    for (let name = start; edges.has(name); name = edges.get(name)) {
      if (path.has(name)) throw sectionError("groups", tx(
        key + " 拨号引用存在循环：" + name,
        key + " has a circular dialer reference: " + name, locale,
      ));
      path.add(name);
    }
    for (const name of path) edges.delete(name);
  }
}

function parseCheckedConfig(client, text, locale, full) {
  if (!isObjectConfig(client)) return validateConf(text, locale);
  const parsed = client === "clash" ? YAML.parse(text) : parseJsonc(text, locale);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw Error(tx("完整配置的顶层必须是对象", "Top-level config must be an object", locale));
  if (client === "clash") assertClashProxyDns(parsed, locale, full);
  if (client === "singbox") assertSingboxCapabilities(parsed, locale);
  if (full) assertDialerTargets(client, parsed, locale);
  return parsed;
}

export function validateConfigText(client, text, locale = getLocale(), section = "preview") {
  try {
    parseCheckedConfig(client, text, locale, fullConfigSections.has(section));
    return { errors: [] };
  } catch (error) {
    return { errors: [error.message] };
  }
}

export function parseConfigSection(client, section, text, locale = getLocale()) {
  let parsed;
  try {
    parsed = parseCheckedConfig(client, text, locale, fullConfigSections.has(section));
  } catch (error) {
    throw sectionError(section, error.message);
  }
  if (!fullConfigSections.has(section)) {
    for (const key of Object.keys(parsed)) {
      if (!configSectionHasKey(client, section, key))
        throw sectionError(
          section,
          tx(
            "此部分不包含配置字段：" + key,
            "This section does not contain config field: " + key,
            locale,
          ),
        );
      const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
      if (
        subkeys &&
        parsed[key] &&
        typeof parsed[key] === "object" &&
        !Array.isArray(parsed[key])
      ) {
        for (const sub of Object.keys(parsed[key]))
          if (!subkeys.includes(sub))
            throw sectionError(
              section,
              tx(
                "此部分不包含配置字段：" + key + "." + sub,
                "This section does not contain config field: " + key + "." + sub,
                locale,
              ),
            );
      }
    }
  }
  return isObjectConfig(client) ? deepMerge({}, parsed, locale) : parsed;
}

export function validateConfigSection(client, section, text, locale = getLocale()) {
  try {
    parseConfigSection(client, section, text, locale);
    return { errors: [] };
  } catch (error) {
    return { errors: [error.message] };
  }
}

function filterSectionWarnings(result, section) {
  if (!Array.isArray(result.warningDetails)) {
    return { warnings: [], warningDetails: [] };
  }
  const warningDetails = result.warningDetails.filter(
    (item) => item?.section === section,
  );
  return {
    warnings: warningDetails.map((item) => item.message),
    warningDetails,
  };
}

export function extractConfigSection(result, client, section, locale = getLocale()) {
  if (fullConfigSections.has(section)) return result;
  const scopedWarnings = filterSectionWarnings(result, section);
  if (result.errors?.length) return { ...result, ...scopedWarnings };
  const comments = result._disabledComments;
  if (result.config) {
    const config = {};
    for (const [key, value] of Object.entries(result.config)) {
      if (!configSectionHasKey(client, section, key)) continue;
      const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
      if (
        subkeys &&
        value &&
        typeof value === "object" &&
        !Array.isArray(value)
      ) {
        const filtered = Object.fromEntries(
          Object.entries(value).filter(([sub]) => subkeys.includes(sub)),
        );
        if (Object.keys(filtered).length) config[key] = filtered;
      } else {
        config[key] = value;
      }
    }
    if (!Object.keys(config).length) {
      const extBlocks = comments?.extensions?.get(section) || [];
      if (!extBlocks.length)
        return { ...result, ...scopedWarnings, config, text: "" };
      const prefix = client === "clash" ? "# " : "// ";
      const text =
        extBlocks.map((b) => commentOutLines(b, prefix)).join("\n") + "\n";
      return { ...result, ...scopedWarnings, config, text };
    }
    const text =
      client === "clash"
        ? stringifyYamlWithComments(config, comments, {
            client,
            sectionFilter: section,
          })
        : stringifyJsonWithComments(config, comments, {
            client,
            sectionFilter: section,
          });
    return { ...result, ...scopedWarnings, config, text };
  }
  const sections = parseIniWithComments(result.text, locale);
  const text = Object.entries(sections)
    .filter(([name]) => configSectionHasKey(client, section, name))
    .map(
      ([name, values]) => (name ? "[" + name + "]\n" : "") + values.join("\n"),
    )
    .join("\n\n");
  return { ...result, ...scopedWarnings, text: text ? text + "\n" : "" };
}
