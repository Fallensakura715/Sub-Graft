import { getLocale, tx } from "../i18n.js";
import { parseIpv4, parseIpv6 } from "../ip-policy.js";
import { CLIENTS } from "../model.js";
import {
  canonicalChoice, isQxBuiltin, loonFields, LOON_TARGET, qxFields, QX_TARGET,
} from "../model/ios-fields.js";
import { compileNodeRegex, sectionError, validateConf, validateRuleSourceUrl } from "./shared.js";

export function validateIosProvider(client, opt, label, addError, locale) {
  if (client === "quantumultx" && opt.serverTagRegex) {
    try {
      compileNodeRegex(opt.serverTagRegex, locale);
    } catch (err) {
      addError("groups", tx(label + "：" + err.message, label + ": " + err.message, locale));
    }
  }
  if (opt.extraParams) {
    for (const raw of String(opt.extraParams).split(/\r?\n/)) {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (/^\[.*\]$/.test(trimmed) || !/^[^=,\r\n]+\s*=/.test(trimmed)) {
        addError(
          "groups",
          tx(
            label + " 额外参数格式须为 key=value：" + trimmed,
            label + " extra parameter must use key=value format: " + trimmed,
            locale,
          ),
        );
      }
    }
  }
}

export function validateShadowrocketFilter(g, addError, locale) {
  if (
    (String(g.filter || "").includes(",") ||
      String(g.excludeFilter || "").includes(",") ||
      (g.sourceMeta || []).some(
        (m) => /^policy-regex-filter\s*=/i.test(String(m || "")) && String(m).includes(","),
      ))
  ) {
    addError(
      "groups",
      tx(
        "策略组 " +
          g.name +
          "：Shadowrocket 的 policy-regex-filter 不能包含逗号（请改用 \\x2C 转义）",
        "Policy group \"" +
          g.name +
          "\": Shadowrocket policy-regex-filter cannot contain commas (escape with \\x2C instead)",
        locale,
      ),
    );
  }
}

function isGeneralResolver(line) {
  const match = /^(server|doh-server|doq-server)\s*=\s*(.+)$/i.exec(line);
  if (!match || match[2].startsWith("/")) return false;
  const type = match[1].toLowerCase();
  for (const raw of match[2].split(",")) {
    const endpoint = raw.trim();
    if (/^(?:[;#]|(?:in|ex)cluded_ssids\s*=)/i.test(endpoint)) break;
    if (type === "server") {
      const address = /^(\[[\da-f:.]+\]|[\d.]+)(?::(\d+))?$/i.exec(endpoint);
      if (!address) {
        if (/^[\da-f:.]+$/i.test(endpoint) && parseIpv6(endpoint)) return true;
        continue;
      }
      if (address[2] && !(+address[2] >= 1 && +address[2] <= 65535)) continue;
      if (parseIpv4(address[1]) || parseIpv6(address[1])) return true;
    } else {
      const scheme = type === "doh-server" ? "https://" : "quic://";
      if (!endpoint.toLowerCase().startsWith(scheme)) continue;
      try {
        const { hostname, port } = new URL(endpoint);
        if (hostname && port !== "0") return true;
      } catch {
        // Not an endpoint. A later entry on the same line may still be valid.
      }
    }
  }
  return false;
}

function validateGeneral(client, lines, warn, locale) {
  const loon = client === "loon";
  const fields = loon ? loonFields : qxFields;
  const target = loon ? LOON_TARGET : QX_TARGET;
  const kv = new Map();
  for (const line of lines) {
    const i = line.indexOf("=");
    if (i > 0) kv.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
  }
  for (const field of Object.values(fields)) {
    const key = [field.key, ...(field.aliases || [])].find((key) => kv.has(key));
    if (!key) continue;
    const value = kv.get(key);
    if (field.kind === "choice") {
      if (!canonicalChoice(field, value)) {
        warn("general", tx(
          `${target} 未列出 ${key}=${value}；已保留原值，请确认兼容性。可选：${field.values.join("、")}`,
          `${target} does not list ${key}=${value}. Value retained; check compatibility. Choices: ${field.values.join(", ")}`,
          locale,
        ));
      }
      continue;
    }
    if (field.requires && !/^true$/i.test(kv.get(field.requires) || "")) {
      warn("general", tx(`${key} 仅在 ${field.requires}=true 时生效。`, `${key} requires ${field.requires}=true.`, locale));
    }
    if (!/^\d+$/.test(value) || +value < field.min || +value > field.max) {
      const range = `${field.min}–${field.max}`;
      if (loon) {
        throw sectionError("general", tx(`${key} 端口必须是 ${range} 的整数`, `${key} must be an integer port in ${range}`, locale));
      }
      warn("general", tx(
        `${target} 建议 ${key} 为 ${range} 毫秒，超过 ${field.max} 毫秒将被忽略。`,
        `${target}: use ${range} ms for ${key}; values above ${field.max} ms are ignored.`,
        locale,
      ));
    }
  }
}

/** Check the effective text after all native entries and overrides, not just the form. */
export function validateIosSections(client, sections, warn = () => {}, locale = getLocale(), policy = {}) {
  const lines = (section) => Object.entries(sections)
    .filter(([name]) => name.toLowerCase() === section)
    .flatMap(([, rows]) => rows);
  if (client === "quantumultx") {
    for (const row of lines("filter_remote")) {
      const url = row.split(",", 1)[0].trim();
      if (isQxBuiltin(client, url)) continue;
      try {
        validateRuleSourceUrl(url, locale, policy);
      } catch (error) {
        throw sectionError("rules", error.message);
      }
    }
    const dns = lines("dns");
    if (dns.some((line) => /^no-system$/i.test(line))) {
      const resolvers = dns.filter(isGeneralResolver);
      if (!resolvers.length) {
        throw sectionError("dns", tx(
          "Quantumult X 启用 no-system 后，至少需要一个通用的 server、doh-server 或 doq-server。",
          "Quantumult X no-system requires a general server, doh-server or doq-server.",
          locale,
        ));
      }
      if (resolvers.every((line) => /,\s*(?:in|ex)cluded_ssids\s*=/i.test(line))) {
        warn("dns", tx(
          "Quantumult X 已启用 no-system，所有通用 DNS 都有 SSID 限制。请确认这些条件覆盖需要使用的网络。",
          "Quantumult X no-system is enabled and all general DNS resolvers have SSID conditions. Check that they cover the networks you use.",
          locale,
        ));
      }
    }
  }
  if (client === "loon" || client === "quantumultx") validateGeneral(client, lines("general"), warn, locale);
}

const PUBLISHED_INI_SECTIONS = {
  quantumultx: new Set([
    "general", "dns", "policy", "server_local", "server_remote",
    "filter_local", "filter_remote", "rewrite_local", "rewrite_remote", "http_backend", "mitm",
  ]),
  loon: new Set([
    "general", "proxy", "remote proxy", "remote filter", "proxy group",
    "rule", "remote rule", "host", "rewrite", "remote rewrite", "mitm", "script", "remote script", "plugin",
  ]),
  shadowrocket: new Set([
    "general", "proxy", "proxy group", "remote proxy", "rule", "remote rule",
    "host", "url rewrite", "mitm", "module", "script", "plugin",
  ]),
};

const URL_SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;

function extractIniRemoteProxyUrl(rawLine) {
  const trimmed = String(rawLine || "").trim();
  const eq = trimmed.indexOf("=");
  if (eq >= 0 && !URL_SCHEME_RE.test(trimmed)) {
    return trimmed.slice(eq + 1).split(",")[0]?.trim() || "";
  }
  return trimmed.split(",")[0]?.trim() || "";
}

function extractScriptPathUrl(rawLine) {
  const match = /(?:^|[\s,])script-path\s*=\s*(?:"([^"]+)"|([^,\s]+))/i.exec(String(rawLine || ""));
  return (match?.[1] || match?.[2] || "").trim();
}

export function validatePublishedIos(client, text, policy, locale, assertHttpUrl) {
  const remoteSubLabel = tx("远程订阅", "Remote subscription", locale);
  const remoteResLabel = tx("远程资源", "Remote resource", locale);
  const sections = validateConf(text, locale);
  validateIosSections(client, sections, undefined, locale, policy);
  const allowed = PUBLISHED_INI_SECTIONS[client];
  const entries = Object.entries(sections);
  if (!entries.some(([name]) => allowed.has(name.toLowerCase()))) {
    throw Error(
      tx(
        CLIENTS[client].name + " 配置缺少有效配置段",
        CLIENTS[client].name + " config is missing valid sections",
        locale,
      ),
    );
  }
  for (const [name, list] of entries) {
    const lower = name.toLowerCase();
    if (client === "loon" && lower === "remote rule") {
      for (const rawLine of list) {
        const url = rawLine.split(",")[0]?.trim();
        if (url) validateRuleSourceUrl(url, locale, policy);
      }
    } else if (client === "shadowrocket" && lower === "rule") {
      for (const rawLine of list) {
        const parts = rawLine.split(",");
        if (/^rule-set$/i.test(parts[0]?.trim() || "") && parts[1]?.trim()) {
          validateRuleSourceUrl(parts[1].trim(), locale, policy);
        }
      }
    } else if (client === "shadowrocket" && lower === "remote rule") {
      for (const rawLine of list) {
        const parts = rawLine.split(",");
        const url = /^rule-set$/i.test(parts[0]?.trim() || "")
          ? parts[1]?.trim()
          : parts[0]?.trim();
        if (url) validateRuleSourceUrl(url, locale, policy);
      }
    } else if (client === "quantumultx" && lower === "server_remote") {
      for (const rawLine of list) {
        const url = rawLine.split(",")[0]?.trim();
        if (url) assertHttpUrl(url, remoteSubLabel, policy, locale);
      }
    } else if (
      (client === "loon" || client === "shadowrocket") &&
      lower === "remote proxy"
    ) {
      for (const rawLine of list) {
        const url = extractIniRemoteProxyUrl(rawLine);
        if (url) assertHttpUrl(url, remoteSubLabel, policy, locale);
      }
    } else if (client === "shadowrocket" && lower === "general") {
      for (const rawLine of list) {
        const match = /^update-url\s*=\s*(.+)$/i.exec(rawLine.trim());
        const url = match?.[1]?.trim();
        if (url) {
          assertHttpUrl(url, remoteResLabel, policy, locale);
        }
      }
    } else if (
      client === "quantumultx" &&
      (lower === "rewrite_remote" || lower === "http_backend")
    ) {
      for (const rawLine of list) {
        const url = rawLine.split(",")[0]?.trim();
        if (url && URL_SCHEME_RE.test(url)) {
          assertHttpUrl(url, remoteResLabel, policy, locale);
        }
      }
    } else if (
      (client === "loon" && (lower === "script" || lower === "remote script")) ||
      (client === "shadowrocket" && lower === "script")
    ) {
      for (const rawLine of list) {
        const scriptPath = extractScriptPathUrl(rawLine);
        if (scriptPath && URL_SCHEME_RE.test(scriptPath)) {
          assertHttpUrl(scriptPath, remoteResLabel, policy, locale);
        }
        if (!scriptPath) {
          const directUrl = extractIniRemoteProxyUrl(rawLine);
          if (directUrl && URL_SCHEME_RE.test(directUrl)) {
            assertHttpUrl(directUrl, remoteResLabel, policy, locale);
          }
        }
      }
    } else if (
      (client === "loon" && (lower === "plugin" || lower === "remote rewrite")) ||
      (client === "shadowrocket" && (lower === "module" || lower === "plugin"))
    ) {
      for (const rawLine of list) {
        const url = extractIniRemoteProxyUrl(rawLine);
        if (url && URL_SCHEME_RE.test(url)) {
          assertHttpUrl(url, remoteResLabel, policy, locale);
        }
      }
    }
  }
}
