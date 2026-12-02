import { readFileSync, writeFileSync } from "node:fs";
import YAML from "yaml";
import { SUBSCRIPTION_ALL_ID, defaultClient, newRule } from "../shared/model.js";
import {
  SINGBOX_ROUTE_RULE_MATCH_KEYS,
  classifySingboxRuleType,
  tagAlias,
} from "../server/compiler/shared.mjs";
import { syncMihomo } from "../server/section-sync/mihomo.mjs";
import { syncSingbox } from "../server/section-sync/singbox.mjs";

const sections = ["general", "dns", "inbounds", "panel", "groups", "rules"];
const defaultsDir = new URL("../../public/defaults/", import.meta.url);
const target = new URL("../shared/model/builtin-presets.json", import.meta.url);
const read = (file) => readFileSync(new URL(file, defaultsDir), "utf8");
const sourceFile = (tag, url, fields = {}) => {
  const path = new URL(url).pathname.slice(1);
  return { tag, name: tag, path, ext: path.split(".").at(-1), url, ...fields };
};

function mihomoPreset(native) {
  const config = defaultClient("mihomo");
  for (const section of sections) syncMihomo(section, native, config);
  for (const group of config.groups) {
    const raw = native["proxy-groups"].find((g) => g.name === group.name);
    if (raw["include-all"]) {
      group.includeSubscriptions = [SUBSCRIPTION_ALL_ID];
      if (group.filter && !group.members.length) group.omitWhenEmpty = true;
    }
  }

  const providers = new Map(
    Object.entries(native["rule-providers"]).map(([tag, raw]) => [
      tag, sourceFile(tag, raw.url, { behavior: raw.behavior, proxy: raw.proxy, interval: raw.interval }),
    ]),
  );
  config.rules = native.rules.filter((line) => !line.startsWith("MATCH,")).map((line) => {
    const source = /^RULE-SET,([^,]+),([^,]+)(,no-resolve)?$/.exec(line);
    if (!source) return { ...newRule(), type: "custom", name: line.split(",")[0], values: line };
    const [, tag, policy, noResolve] = source;
    if (!providers.has(tag)) throw Error("缺少 Mihomo 规则集：" + tag);
    return {
      ...newRule(), type: "ruleset", name: tag, policy,
      sources: [providers.get(tag)], ...(noResolve ? { noResolve: true } : {}),
    };
  });
  const dnsKeys = [...native.dns["fake-ip-filter"], ...Object.keys(native.dns["nameserver-policy"])];
  config.nativeBase = {
    ruleProviders: [...providers.values()].filter((source) => dnsKeys.includes("rule-set:" + source.tag)),
  };
  return config;
}

function singboxPreset(native, mihomoGroups) {
  const config = defaultClient("singbox");
  for (const section of sections) syncSingbox(section, native, config);
  config.ruleDownload = native.http_clients.find((c) => c.tag === native.route.default_http_client).detour;
  for (const group of config.groups) {
    if (!["select", "url-test"].includes(group.type) || group.members.length) continue;
    group.includeSubscriptions = [SUBSCRIPTION_ALL_ID];
    group.filter = mihomoGroups.find((g) => g.name === group.name)?.filter || "";
    if (group.filter) group.omitWhenEmpty = true;
    else group.requireMembers = true;
  }
  config.nativeBase = {
    http_clients: native.http_clients,
    route: { rule_set: native.route.rule_set, default_http_client: native.route.default_http_client },
  };
  const sources = new Map(native.route.rule_set.map((s) => [s.tag, sourceFile(s.tag, s.url)]));
  config.nativeRouteAnchors = [];
  for (const rule of native.route.rules) {
    if (!rule.outbound && (rule.action !== "reject" || rule.type === "logical")) {
      config.nativeRouteAnchors.push({ after: config.rules.length, rule });
      continue;
    }

    const type = classifySingboxRuleType(rule, SINGBOX_ROUTE_RULE_MATCH_KEYS, {
      allowRuleSetClashMode: true,
      fallback: "native",
    });
    const tags = [rule.rule_set].flat().filter(Boolean);
    const ruleSources = tags.map((tag) => {
      if (!sources.has(tag)) throw Error("缺少 sing-box 规则集：" + tag);
      return sources.get(tag);
    });
    config.rules.push({
      ...newRule(),
      name: tags.join(" / ") || [rule[type]].flat().filter(Boolean).join(" / ") || rule.action,
      type: ruleSources.length ? "ruleset" : type,
      values: type === "native" ? "" : [rule[type]].flat().filter(Boolean).join("\n"),
      sources: ruleSources,
      action: rule.action || "",
      policy: rule.action === "reject" ? "REJECT" : tagAlias(rule.outbound),
      nativeRule: rule,
      ...(rule.method ? { rejectMethod: rule.method } : {}),
    });
  }
  return config;
}

const presets = {};
for (const [mode, suffix] of [["simple", ""], ["routing", "-filter"]]) {
  const mihomo = mihomoPreset(YAML.parse(read("mihomo" + suffix + ".yaml")));
  const singbox = singboxPreset(JSON.parse(read("singbox" + suffix + ".json")), mihomo.groups);
  presets[mode] = { mihomo, singbox };
}
const result = JSON.stringify(presets, (key, value) => key === "id" ? undefined : value, 2) + "\n";
if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== result) throw Error("内置模板已过期，请运行 pnpm presets");
} else {
  writeFileSync(target, result);
}
