import { loonFields, qxFields } from "../model/ios-fields.js";
import { array, boolean, choice, either, fields, integer, list, object, string } from "./types.js";

const generalFields = (entries) => Object.fromEntries(Object.values(entries).map((field) => [
  field.key,
  field.kind === "choice"
    ? choice(...field.values)
    : { ...integer, minimum: field.min, maximum: field.max },
]));

const endpoints = list;
const repeat = { ...list, ini: "repeat" };
const flag = { ...boolean, ini: "flag" };
const rows = { ...list, ini: "rows" };
const section = properties => ({ ...object(properties), ini: "directives" });
const hosts = { ...object(), additionalProperties: string, ini: "directives" };
const rawSections = names => Object.fromEntries(names.map(name => [name, rows]));

export const iniRuleTypes = {
  quantumultx: "host host-suffix host-keyword host-wildcard ip-cidr ip6-cidr geoip dest-port user-agent ip-asn final",
  loon: "DOMAIN DOMAIN-SUFFIX DOMAIN-KEYWORD DOMAIN-WILDCARD IP-CIDR IP-CIDR6 GEOIP IP-ASN DST-PORT SRC-PORT SRC-IP USER-AGENT URL-REGEX PROTOCOL AND OR NOT FINAL",
  shadowrocket: "DOMAIN DOMAIN-SUFFIX DOMAIN-KEYWORD DOMAIN-WILDCARD IP-CIDR IP-CIDR6 GEOIP IP-ASN DST-PORT SRC-PORT SRC-IP USER-AGENT URL-REGEX RULE-SET AND OR NOT FINAL",
};
const groupTypes = "select url-test fallback load-balance relay ssid";
const policyTypes = "static available round-robin dest-hash url-latency-benchmark ssid";
const nodeTypes = "shadowsocks vmess vless trojan http socks5 hysteria2 tuic anytls";
const loonRemote = fields(
  ["tag policy force-policy img-url", string],
  ["enabled udp fast-open vmess-aead block-quic parser-enabled", boolean],
  ["update-interval", integer],
);
const qxRemote = fields(
  ["tag force-policy via-interface resource-tag-regex server-tag-regex img-url", string],
  ["enabled opt-parser insert inserted-resource udp-relay fast-open", boolean],
  ["update-interval", integer],
);
const srRemote = fields(
  ["tag policy img-url", string],
  ["enabled", boolean],
  ["update-interval", integer],
);
const loonFilterOptions = fields(["FilterKey", string]);
const lineOptions = {
  remote: { ...loonRemote, ...qxRemote },
  loonRemote,
  qxRemote,
  srRemote,
  node: fields(["username password method obfs obfs-host obfs-uri sni servername tag server_check_url ws-path ws-headers", string],
    ["udp-relay fast-open tls tls-verification tfo udp", boolean]),
  group: fields(["url policy-regex-filter icon img-url resource-tag-regex server-tag-regex", string],
    ["interval tolerance timeout check-interval alive-checking select", integer], ["hidden", boolean]),
};
lineOptions.qxGroup = { ...lineOptions.group, "alive-checking": boolean };
lineOptions.qxNode = {
  ...lineOptions.node,
  "tls-verification": { ...either(boolean, { ...string, format: "hostname" }), examples: ["true", "false", "example.com"] },
};
const settings = kind => ({ ...object(lineOptions[kind]), additionalProperties: string });
const record = (style, properties, required) => ({
  ...array(either({ ...object(properties), required }, string)), ini: "rows", rowStyle: style,
});
const ruleRows = client => record("rule", { type: choice(...iniRuleTypes[client].split(" ")), value: string, policy: string, flags: list }, ["type", "value", "policy"]);
const groupRows = (quantumultx = false, options = settings("group")) => record(quantumultx ? "policy" : "group", {
  name: string, type: choice(...(quantumultx ? policyTypes : groupTypes).split(" ")), members: list, options,
}, ["name", "type"]);
const proxyRows = (quantumultx = false) => record(quantumultx ? "server" : "proxy", {
  ...(quantumultx ? {} : { name: string }),
  type: quantumultx ? choice(...nodeTypes.split(" ")) : string,
  address: string, ...(quantumultx ? {} : { port: integer }), arguments: list, options: settings(quantumultx ? "qxNode" : "node"),
}, quantumultx ? ["type", "address"] : ["name", "type", "address", "port"]);
const resourceRows = (optionsKind = "remote") => record("resource", { url: string, arguments: list, options: settings(optionsKind) }, ["url"]);
const loonFilterRows = record("filter", {
  name: string,
  type: choice("NameRegex", "NameKeyword", "NodeType"),
  arguments: list,
  options: { ...object(loonFilterOptions), additionalProperties: string },
}, ["name", "type"]);

// Loon's example.conf and docs, Quantumult X's sample.conf, and public
// Shadowrocket profiles. The latter do not have an official machine schema.
export const iniSchemas = {
  loon: object({
    General: section({
      ...fields(["skip-proxy bypass-tun dns-server doh-server doq-server real-ip hijack-dns", endpoints],
        ["allow-udp-proxy allow-wifi-access disable-stun enable-dns-hijack sni-sniffing disconnect-on-policy-change", boolean],
        ["test-timeout", integer],
        ["proxy-test-url internet-test-url resource-parser ssid-trigger geoip-url ipasn-url", string]),
      "ip-mode": choice("v4-only", "dual", "prefer-v4", "prefer-v6", "v6-only"),
      ...generalFields(loonFields),
      "udp-fallback-mode": choice("REJECT", "DIRECT"),
      "ipv6-vif": choice("off", "auto", "always"),
    }),
    Host: hosts,
    Proxy: proxyRows(), "Proxy Group": groupRows(), Rule: ruleRows("loon"),
    ...rawSections(["Rewrite", "Script"]),
    "Remote Filter": loonFilterRows,
    ...Object.fromEntries(["Remote Proxy", "Remote Rule", "Remote Rewrite", "Remote Script", "Plugin"].map(key => [key, resourceRows("loonRemote")])),
    MitM: section(fields(["hostname", endpoints], ["enable skip-server-cert-verify h2", boolean], ["ca-p12 ca-passphrase", string])),
  }),
  quantumultx: object({
    general: section({
      ...fields(["profile_img_url resource_parser_url network_check_url server_check_url server_check_user_agent doh_user_agent geo_location_checker running_mode_trigger", string],
        ["icmp_auto_reply", boolean],
        ["dns_exclusion_list ssid_suspended_list enhanced_compatibility_ssid_list udp_whitelist udp_drop_list excluded_routes", endpoints]),
      fallback_udp_policy: string,
      udp_policy_not_supported_behavior: choice("DIRECT", "REJECT"),
      ...generalFields(qxFields),
    }),
    dns: section(fields(["server doh-server doq-server address", repeat], ["no-system no-ipv6 prefer-doh3", flag],
      ["circumvent-ipv4-answer circumvent-ipv6-answer", endpoints])),
    policy: groupRows(true, settings("qxGroup")), server_local: proxyRows(true), filter_local: ruleRows("quantumultx"),
    server_remote: resourceRows("qxRemote"), filter_remote: resourceRows("qxRemote"), rewrite_remote: resourceRows("qxRemote"),
    ...rawSections(["rewrite_local", "task_local", "http_backend"]),
    mitm: section(fields(["hostname", endpoints], ["passphrase p12", string], ["skip_validating_cert", boolean])),
  }),
  shadowrocket: object({
    General: section({
      ...fields(
        ["ipv6 prefer-ipv6 bypass-system dns-fallback-system dns-direct-system dns-direct-fallback-proxy auto-update icmp-auto-reply always-reject-url-rewrite use-local-host-item-for-proxy", boolean],
        ["skip-proxy bypass-tun tun-excluded-routes tun-included-routes dns-server fallback-dns-server dns-hijack always-real-ip hijack-dns", endpoints],
        ["proxy-test-url internet-test-url update-url replica local-ipv4 local-ipv6", string],
        ["test-timeout resource-timeout", integer],
      ),
      "private-ip-answer": either(boolean, endpoints),
      "block-quic": choice("all", "on", "off"),
      "udp-policy-not-supported-behaviour": choice("REJECT", "DIRECT"),
    }),
    Host: hosts,
    Proxy: proxyRows(),
    "Proxy Group": groupRows(false, { ...settings("group"), properties: { ...lineOptions.group, use: boolean } }),
    Rule: ruleRows("shadowrocket"),
    ...rawSections(["Script", "URL Rewrite", "Header Rewrite", "Body Rewrite"]),
    "Remote Rule": resourceRows("srRemote"), "Remote Proxy": resourceRows("srRemote"), Plugin: resourceRows("srRemote"),
    MITM: section(fields(["hostname", endpoints], ["enable skip-server-cert-verify h2", boolean], ["ca-p12 ca-passphrase", string])),
  }),
};

export const iniLineKeywords = {
  quantumultx: {
    policy: policyTypes,
    server_local: nodeTypes,
    filter_local: iniRuleTypes.quantumultx,
  },
  loon: { Rule: iniRuleTypes.loon },
  shadowrocket: { Rule: iniRuleTypes.shadowrocket },
};
export const iniOptions = { remote: lineOptions.remote, node: lineOptions.node, group: lineOptions.group, groupTypes };

export function iniSectionName(client, name) {
  return Object.keys(iniSchemas[client].properties).find(key => key.toLowerCase() === name.toLowerCase()) || name;
}
