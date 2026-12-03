import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import YAML from "yaml";
import {
  BUILTIN_TEMPLATE_NAMES,
  SUBSCRIPTION_ALL_ID,
  defaultClient,
  defaultRoutingPreset,
  newRule,
} from "../shared/model.js";
import {
  SINGBOX_ROUTE_RULE_MATCH_KEYS,
  classifySingboxRuleType,
  parseIni,
  tagAlias,
} from "../shared/compiler/shared.js";
import { syncMihomo } from "../shared/section-sync/mihomo.js";
import { syncSingbox } from "../shared/section-sync/singbox.js";
import { syncIni } from "../shared/section-sync/ini.js";

const sections = ["general", "dns", "inbounds", "panel", "groups", "rules"];
const iniSections = ["general", "dns", "groups", "rules", "mitm"];
const defaultsDir = new URL("../../public/defaults/", import.meta.url);
const presetsDir = new URL("../../public/presets/", import.meta.url);
const read = (file) => readFileSync(new URL(file, defaultsDir), "utf8");
const sourceFile = (tag, url, fields = {}) => {
  const path = new URL(url).pathname.slice(1);
  return { tag, name: tag, path, ext: path.split(".").at(-1), url, ...fields };
};

function mihomoPreset(native, mode) {
  const config = defaultClient("mihomo");
  for (const section of sections) syncMihomo(section, native, config);
  for (const group of config.groups) {
    const raw = native["proxy-groups"].find((g) => g.name === group.name);
    if (raw["include-all"]) {
      group.includeSubscriptions = [SUBSCRIPTION_ALL_ID];
      if ((group.filter || group.excludeFilter) && !group.members.length) group.omitWhenEmpty = true;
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
  config.templateId = mode;
  config.templateName = BUILTIN_TEMPLATE_NAMES[mode];
  return config;
}

function singboxPreset(native, mihomoGroups, mode) {
  const config = defaultClient("singbox");
  for (const section of sections) syncSingbox(section, native, config);
  config.ruleDownload = native.http_clients.find((c) => c.tag === native.route.default_http_client).detour;
  for (const group of config.groups) {
    if (!["select", "url-test"].includes(group.type) || group.members.length) continue;
    const mihomoGroup = mihomoGroups.find((g) => g.name === group.name);
    group.includeSubscriptions = [SUBSCRIPTION_ALL_ID];
    group.filter = mihomoGroup?.filter || "";
    group.excludeFilter = mihomoGroup?.excludeFilter || "";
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
  config.templateId = mode;
  config.templateName = BUILTIN_TEMPLATE_NAMES[mode];
  return config;
}

function iniPreset(client, text, mode) {
  const config = defaultClient(client);
  const parsed = parseIni(text);
  for (const section of iniSections) syncIni(client, section, parsed, config);
  for (const [idx, group] of config.groups.entries()) {
    if (idx === 0 && !group.includeSubscriptions?.length && group.members?.includes("PROXY")) {
      group.includeSubscriptions = [SUBSCRIPTION_ALL_ID];
    }
    if (group.filter && !group.members.length) group.omitWhenEmpty = true;
  }
  config.templateId = mode;
  config.templateName = BUILTIN_TEMPLATE_NAMES[mode];
  return config;
}

function xrayPreset(mode) {
  const config = mode === "routing" ? defaultRoutingPreset("xray") : defaultClient("xray");
  config.templateId = mode;
  config.templateName = BUILTIN_TEMPLATE_NAMES[mode];
  return config;
}

export function buildAllPresets() {
  const outputs = new Map();
  for (const [mode, suffix] of [["simple", ""], ["routing", "-filter"]]) {
    const mihomo = mihomoPreset(YAML.parse(read("mihomo" + suffix + ".yaml")), mode);
    const singbox = singboxPreset(JSON.parse(read("singbox" + suffix + ".json")), mihomo.groups, mode);
    outputs.set(`mihomo-${mode}.json`, mihomo);
    outputs.set(`singbox-${mode}.json`, singbox);
    for (const client of ["loon", "quantumultx", "shadowrocket"]) {
      outputs.set(`${client}-${mode}.json`, iniPreset(client, read(client + suffix + ".conf"), mode));
    }
    outputs.set(`xray-${mode}.json`, xrayPreset(mode));
  }
  return outputs;
}

const serialize = (value) =>
  JSON.stringify(value, (key, item) => (key === "id" ? undefined : item), 2) + "\n";

const isCli = process.argv[1] && new URL(import.meta.url).pathname.endsWith(process.argv[1].replaceAll("\\", "/").slice(-20));
if (isCli || process.argv[1]?.endsWith("generate-presets.mjs")) {
  const outputs = buildAllPresets();
  const check = process.argv.includes("--check");
  if (!check) mkdirSync(presetsDir, { recursive: true });
  for (const [file, config] of outputs) {
    const target = new URL(file, presetsDir);
    const result = serialize(config);
    if (check) {
      let existing = "";
      try {
        existing = readFileSync(target, "utf8");
      } catch {
        throw Error("缺少内置预设文件：" + file + "，请运行 pnpm presets");
      }
      if (existing !== result) throw Error("内置预设已过期：" + file + "，请运行 pnpm presets");
    } else {
      writeFileSync(target, result, "utf8");
    }
  }
}
