import YAML from "yaml";
import {
  CLIENTS,
  activeClientConfig,
  isEntryEnabled,
} from "../../shared/model.js";
import {
  configSectionHasKey,
  sharedSectionSubkeys,
} from "../../shared/config-schema.js";
import { isXrayNode, xrayConfig } from "../xray.mjs";
import {
  addExtensionComment,
  compileNodeRegex,
  createDisabledComments,
  customRules,
  deepMerge,
  extractConfigSection,
  formatDuration,
  fullConfigSections,
  groupIncludedSubscriptions,
  mergeIni,
  overlayIni,
  parseConfigSection,
  parseDurationSeconds,
  parseIni,
  parseIniWithComments,
  parseJsonc,
  sectionError,
  sources,
  stringifyJsonWithComments,
  stringifyYamlWithComments,
  stripJsonComments,
  validateConf,
  validateConfigSection,
  validateConfigText,
} from "./shared.mjs";
import { validate } from "./validate.mjs";
import { mihomoConfig } from "./mihomo.mjs";
import { singboxConfig } from "./singbox.mjs";
import { convertListToQX, iniConfig } from "./ios.mjs";
import { clashToSingbox, parseNodes } from "./nodes.mjs";

export {
  validateConfigText,
  parseConfigSection,
  validateConfigSection,
  extractConfigSection,
  deepMerge,
  customRules,
  validateConf,
  validate,
  sources,
  parseIni,
  mergeIni,
  overlayIni,
  convertListToQX,
  parseNodes,
  clashToSingbox,
  stripJsonComments,
  parseJsonc,
  compileNodeRegex,
  formatDuration,
  parseDurationSeconds,
  groupIncludedSubscriptions,
};

function mergeFragments(config, c, client) {
  const sections = [
    ...Object.entries(c.nativeExtensions || {}).map(([section, text]) => [
      section,
      text,
    ]),
    ...Object.entries(c.nativeExtensionEntries || {}).flatMap(
      ([section, entries]) =>
        (entries || []).map((entry) => [section, entry.values]),
    ),
  ].filter(([, v]) => String(v || "").trim());

  let next = config;
  for (const [section, fragment] of sections) {
    let extra;
    try {
      extra =
        client === "mihomo" ? YAML.parse(fragment) : parseJsonc(fragment);
    } catch (err) {
      throw sectionError(section, err.message);
    }
    if (!extra || typeof extra !== "object" || Array.isArray(extra))
      throw sectionError(section, "各配置页的原生扩展必须是对象片段");
    try {
      next = deepMerge(next, extra);
    } catch (err) {
      throw sectionError(section, err.message);
    }
  }
  return next;
}

const mitmSectionNames = (text) =>
  [...String(text || "").matchAll(/^\s*\[([^\]]+)\]\s*$/gm)].map((match) =>
    match[1].trim().toLowerCase().replace(/\s+/g, " "),
  );

function isMitmEntryHiddenByCategory(rawConfig, entry) {
  const sections = mitmSectionNames(entry?.values);
  if (
    !isEntryEnabled(rawConfig, "mitm.entries", "rewrite") &&
    sections.some((sec) =>
      ["rewrite", "url rewrite", "rewrite_local", "rewrite_remote"].includes(
        sec,
      ),
    )
  ) {
    return true;
  }
  if (
    !isEntryEnabled(rawConfig, "mitm.entries", "script") &&
    sections.includes("script")
  ) {
    return true;
  }
  return false;
}

function appendDisabledIniExtensions(text, rawConfig, client) {
  const disabledEntries = [];
  for (const [sec, entries] of Object.entries(
    rawConfig?.nativeExtensionEntries || {},
  )) {
    for (const [idx, entry] of (entries || []).entries()) {
      if (isEntryEnabled(rawConfig, "extensions:" + sec, entry, idx)) continue;
      if (!String(entry?.values || "").trim()) continue;
      if (sec === "mitm" && isMitmEntryHiddenByCategory(rawConfig, entry))
        continue;
      disabledEntries.push([sec, String(entry.values).trim()]);
    }
  }
  if (!disabledEntries.length) return text;
  const sections = parseIniWithComments(text);
  const existingKeyFor = (name) =>
    Object.keys(sections).find((k) => k.toLowerCase() === name.toLowerCase()) ||
    name;
  const fallbackSectionFor = (sec) => {
    const q = client === "quantumultx";
    if (sec === "dns") return q ? "dns" : "General";
    if (sec === "rules") return q ? "filter_local" : "Rule";
    if (sec === "groups") return q ? "policy" : "Proxy Group";
    if (sec === "mitm")
      return q ? "rewrite_local" : client === "loon" ? "Rewrite" : "URL Rewrite";
    return q ? "general" : "General";
  };
  for (const [sec, values] of disabledEntries) {
    const parsed = parseIni(values);
    const names = Object.keys(parsed).filter(Boolean);
    if (names.length) {
      for (const name of names) {
        const key = existingKeyFor(name);
        sections[key] ??= [];
        for (const item of parsed[name]) {
          sections[key].push("# " + item);
        }
      }
    } else {
      const key = existingKeyFor(fallbackSectionFor(sec));
      sections[key] ??= [];
      for (const rawLine of values.split(/\r?\n/)) {
        if (rawLine.trim()) sections[key].push("# " + rawLine.trim());
      }
    }
  }
  return (
    Object.entries(sections)
      .map(([k, v]) => (k ? "[" + k + "]\n" : "") + v.join("\n"))
      .join("\n\n") + "\n"
  );
}

function clearOverriddenComments(comments, client, section) {
  if (!comments) return;
  if (fullConfigSections.has(section)) {
    comments.arrays.clear();
    comments.maps.clear();
    comments.extensions.clear();
    return;
  }
  comments.extensions.delete(section);
  for (const pathKey of [...comments.arrays.keys()]) {
    const rootKey = pathKey.split(".")[0];
    if (configSectionHasKey(client, section, rootKey)) {
      comments.arrays.delete(pathKey);
    }
  }
  for (const pathKey of [...comments.maps.keys()]) {
    const rootKey = pathKey.split(".")[0];
    if (configSectionHasKey(client, section, rootKey)) {
      comments.maps.delete(pathKey);
    }
  }
}

export function compile(
  rawInput,
  client,
  { mode = "template", resolvedRules = {}, remoteSubscriptions = [] } = {},
) {
  if (!CLIENTS[client]) throw Error("未知客户端");
  const rawConfig = rawInput;
  const c = activeClientConfig(rawConfig);
  if (mode === "template") {
    c.nodes = [];
    c.nodeWarnings = [];
  }
  const report = validate(c, client, mode, {
    hasRemoteSubscriptions: remoteSubscriptions.length > 0,
  });
  if (report.errors.length)
    return { ...report, text: "", extension: CLIENTS[client].ext };
  try {
    const comments = createDisabledComments();
    let config, text;
    if (client === "mihomo") config = mihomoConfig(c, rawConfig, comments);
    else if (client === "singbox") config = singboxConfig(c, rawConfig, comments);
    else if (client === "xray")
      config = xrayConfig(c, { customRules, rawConfig, comments });
    else text = iniConfig(c, client, resolvedRules, rawConfig, remoteSubscriptions);

    if (config) {
      config = mergeFragments(config, c, client);
      for (const [sec, entries] of Object.entries(
        rawConfig?.nativeExtensionEntries || {},
      )) {
        for (const [idx, entry] of (entries || []).entries()) {
          if (isEntryEnabled(rawConfig, "extensions:" + sec, entry, idx))
            continue;
          if (!String(entry?.values || "").trim()) continue;
          addExtensionComment(comments, sec, entry.values);
        }
      }
      if (c.advanced.trim()) {
        const extra =
          client === "mihomo"
            ? YAML.parse(c.advanced)
            : parseJsonc(c.advanced);
        if (!extra || typeof extra !== "object" || Array.isArray(extra))
          throw sectionError("general", "高级配置必须是对象");
        config = deepMerge(config, extra);
      }
      for (const [section, value] of Object.entries(c.sectionOverrides || {})) {
        const extra = parseConfigSection(client, section, value);
        clearOverriddenComments(comments, client, section);
        if (fullConfigSections.has(section)) config = extra;
        else {
          for (const key of Object.keys(config)) {
            if (!configSectionHasKey(client, section, key)) continue;
            const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
            if (
              subkeys &&
              config[key] &&
              typeof config[key] === "object" &&
              !Array.isArray(config[key])
            ) {
              for (const sub of subkeys) delete config[key][sub];
              if (!Object.keys(config[key]).length) delete config[key];
            } else {
              delete config[key];
            }
          }
          for (const [key, val] of Object.entries(extra)) {
            const subkeys = sharedSectionSubkeys[client]?.[key]?.[section];
            if (
              subkeys &&
              val &&
              typeof val === "object" &&
              !Array.isArray(val)
            ) {
              config[key] = { ...(config[key] || {}), ...val };
            } else {
              config[key] = val;
            }
          }
        }
      }
      if (client === "xray") {
        const tags = (config.outbounds || [])
          .map((node) => node?.tag)
          .filter(Boolean);
        if (new Set(tags).size !== tags.length)
          throw sectionError("groups", "Xray 出站标签重复");
        if (mode === "full" && !(config.outbounds || []).some(isXrayNode)) {
          const msg = "当前尚未导入 Xray 节点，已生成不含代理节点的完整配置。";
          if (!report.warnings.includes(msg)) {
            report.warnings.push(msg);
            (report.warningDetails ??= []).push({
              message: msg,
              section: "preview",
            });
          }
        }
      }
      if (client === "singbox") {
        if (config.inbounds?.some((i) => i.type === "tun" && "stack" in i))
          throw sectionError(
            "inbounds",
            "请删除高级配置中的 TUN stack，1.15 模板不输出该字段",
          );
        const removedOutbound = config.outbounds?.find((o) =>
          ["block", "dns"].includes(o?.type),
        );
        if (removedOutbound)
          throw sectionError(
            "groups",
            `sing-box 1.13+ 已移除 ${removedOutbound.type} 出站类型，请改用路由规则 action（如 action: "reject"）`,
          );
      }
      text =
        client === "mihomo"
          ? stringifyYamlWithComments(config, comments, { client })
          : stringifyJsonWithComments(config, comments, { client }) + "\n";
    } else {
      if (client === "quantumultx" && c.nativeIni)
        text = overlayIni(c.nativeIni, text);
      for (const [section, fragment] of [
        ...Object.entries(c.nativeExtensions || {}),
        ...Object.entries(c.nativeExtensionEntries || {}).flatMap(
          ([sec, entries]) => (entries || []).map((entry) => [sec, entry.values]),
        ),
      ].filter(([, v]) => String(v || "").trim())) {
        try {
          text = mergeIni(text, fragment);
        } catch (err) {
          throw sectionError(section, err.message);
        }
      }
      text = appendDisabledIniExtensions(text, rawConfig, client);
      if (c.advanced.trim()) text = mergeIni(text, c.advanced);
      for (const [section, value] of Object.entries(c.sectionOverrides || {})) {
        const extra = parseConfigSection(client, section, value);
        const sections = fullConfigSections.has(section)
          ? {}
          : Object.fromEntries(
              Object.entries(parseIniWithComments(text)).filter(
                ([name]) => !configSectionHasKey(client, section, name),
              ),
            );
        Object.assign(sections, extra);
        text =
          Object.entries(sections)
            .map(
              ([name, values]) =>
                (name ? "[" + name + "]\n" : "") + values.join("\n"),
            )
            .join("\n\n") + "\n";
      }
    }
    if (mode === "template" && client === "mihomo")
      text = "# 无订阅节点的基础模板\n" + text;
    const output = { ...report, text, extension: CLIENTS[client].ext, config };
    if (config) {
      Object.defineProperty(output, "_disabledComments", {
        value: comments,
        enumerable: false,
      });
    }
    return output;
  } catch (e) {
    const detail = { message: e.message, section: e.section || "" };
    return {
      ...report,
      errors: [e.message],
      errorDetails: [detail],
      text: "",
      extension: CLIENTS[client].ext,
    };
  }
}
