// Target snapshots, not claims about the minimum version accepting a setting.
// https://nsloon.app/docs/General/ and https://nsloon.app/docs/Loon/config-example/
// https://github.com/crossutility/Quantumult-X/blob/master/sample.conf
/**
 * @typedef {{key:string, aliases?:string[]} & (
 *   {kind:"choice", values:string[], defaultValue?:string} |
 *   {kind:"integer", min:number, max:number, requires?:string, defaultValue?:number}
 * )} IniField
 */
export const LOON_TARGET = "Loon (Build 1007+)";
export const QX_TARGET = "Quantumult X (sample.conf 2026-12)";

/** @satisfies {Record<string, IniField>} */
export const loonFields = {
  interfaceMode: { key: "interface-mode", kind: "choice", values: ["auto", "cellular", "performance", "balance"] },
  domainRejectMode: { key: "domain-reject-mode", kind: "choice", values: ["DNS", "Request"] },
  dnsRejectMode: { key: "dns-reject-mode", kind: "choice", values: ["LoopbackIP", "NoAnswer", "NXDomain"] },
  wifiHttpPort: {
    key: "wifi-access-http-port", kind: "integer", min: 1, max: 65535,
    requires: "allow-wifi-access", defaultValue: 7222,
  },
  wifiSocksPort: {
    key: "wifi-access-socks5-port", aliases: ["wifi-access-socket5-port"],
    kind: "integer", min: 1, max: 65535, requires: "allow-wifi-access", defaultValue: 7221,
  },
};

/** @satisfies {Record<string, IniField>} */
export const qxFields = {
  serverCheckTimeout: { key: "server_check_timeout", kind: "integer", min: 1, max: 5000 },
  dnsRejectDomainBehavior: {
    key: "dns_reject_domain_behavior", kind: "choice", defaultValue: "loopback",
    values: ["loopback", "no-error-no-answer", "nxdomain", "none"],
  },
};

export function canonicalChoice(field, value) {
  return field.values.find((option) => option.toLowerCase() === String(value).toLowerCase());
}

export function isQxBuiltin(client, value) {
  return client === "quantumultx" && (value === "FILTER_LAN" || value === "FILTER_REGION");
}

export function inheritsQxPolicy(client, rule) {
  return client === "quantumultx" && rule.type === "ruleset" && (rule.policy == null || rule.policy === "");
}
