const jsonFields = {
  root: "log dns ntp certificate tls inbounds outbounds route experimental",
  dns: "servers rules final strategy independent_cache reverse_mapping disable_expire fakeip",
  route: "rules rule_set final auto_detect_interface default_domain_resolver rule_set_download_detour",
  rules: "domain domain_suffix domain_keyword ip_cidr port network protocol rule_set action outbound server invert",
  inbounds: "type tag listen listen_port address auto_route strict_route stack mtu sniff sniff_override_destination tls",
  outbounds: "type tag server server_port detour domain_resolver bind_interface bind_address tls interrupt_exist_connections",
  servers: "type tag server server_port detour domain_resolver",
  experimental: "cache_file clash_api v2ray_api debug",
  rule_set: "type tag format path url download_detour update_interval",
  "node-import": "type tag name server server_port port method password uuid tls transport network alterId cipher",
};

const yamlFields = {
  root: "mixed-port port socks-port redir-port tproxy-port allow-lan bind-address authentication mode log-level ipv6 dns tun proxies proxy-groups rule-providers rules external-controller secret external-ui external-ui-url",
  dns: "enable listen ipv6 enhanced-mode fake-ip-range fake-ip-filter default-nameserver nameserver fallback fallback-filter nameserver-policy proxy-server-nameserver",
  tun: "enable stack device auto-route auto-detect-interface dns-hijack strict-route mtu",
  "proxy-groups": "name type proxies use url interval tolerance filter",
  proxies: "name type server port cipher password uuid udp tls network servername",
};

const rootsBySection = {
  json: { dns: "dns", rules: "route", groups: "outbounds", inbounds: "inbounds", panel: "experimental" },
  yaml: {
    dns: "dns",
    rules: "rule-providers rules",
    groups: "proxies proxy-groups",
    inbounds: "mixed-port port socks-port redir-port tproxy-port allow-lan bind-address authentication tun listeners",
    panel: "external-controller secret external-ui external-ui-url",
  },
};
const confSections = {
  quantumultx: ["general", "dns", "policy", "server_local", "server_remote", "filter_local", "filter_remote", "rewrite_local", "rewrite_remote", "mitm"],
  loon: ["General", "Proxy", "Proxy Group", "Rule", "Remote Rule", "Host", "Rewrite", "Script", "MitM"],
  shadowrocket: ["General", "Proxy", "Proxy Group", "Rule", "Host", "URL Rewrite", "Script", "MITM"],
};
const ruleTypes = "DOMAIN DOMAIN-SUFFIX DOMAIN-KEYWORD IP-CIDR IP-CIDR6 GEOIP DST-PORT PROCESS-NAME NETWORK PROTOCOL RULE-SET MATCH";
const quantumultRuleTypes = "host host-suffix host-keyword ip-cidr ip6-cidr geoip dest-port user-agent final";

function jsonContext(before) {
  const stack = [];
  let previous = "",
    key = "";
  // Scan incomplete JSON so an unfinished value cannot be mistaken for a key.
  for (const [token] of before.matchAll(/"(?:[^"\\]|\\.)*(?:"|$)|[{}\[\]:,]|[^\s{}\[\]:,"]+/g)) {
    if (token === "{" || token === "[") {
      stack.push({ token, key: previous === ":" ? key : "" });
    } else if (token === "}" || token === "]") {
      stack.pop();
    } else if (token.startsWith('"') && (previous === "{" || previous === ",")) {
      key = token.slice(1, -1);
    }
    previous = token;
  }
  if (stack.at(-1)?.token !== "{" || !["{", ","].includes(previous)) return null;
  return stack.findLast(entry => entry.key)?.key || "root";
}

function jsonCompletion(text, position, scope, section) {
  const partial = /"?[\w-]*$/.exec(text.slice(0, position))[0];
  const start = position - partial.length;
  const context = jsonContext(text.slice(0, start));
  if (!context) return null;
  let fields = jsonFields[context];
  if (scope === "rule" || scope === "dns-rule") fields = jsonFields.rules;
  else if (scope === "node-import" && (context === "root" || context === "outbounds")) fields = jsonFields["node-import"];
  else if (context === "root") fields = rootsBySection.json[section] || fields;
  const tail = /^[\w-]*"?[ \t]*(:[ \t]*)?/.exec(text.slice(position));
  return {
    start,
    end: position + tail[0].length,
    prefix: partial.replace(/^"/, ""),
    fields,
    insert: name => '"' + name + '": ',
  };
}

function yamlContext(text, lineStart, indent) {
  for (let end = lineStart - 1; end >= 0;) {
    const start = end ? text.lastIndexOf("\n", end - 1) + 1 : 0;
    const line = text.slice(start, end);
    const entry = /^([ \t]*(?:-[ \t]+)?)([\w-]+)[ \t]*:/.exec(line);
    if (entry && entry[1].length < indent) return entry[2];
    if (start === 0) break;
    end = start - 1;
  }
  return "root";
}

function yamlCompletion(text, position, scope, section, lineStart, before) {
  const match = /^([ \t]*(?:-[ \t]+)?)([\w-]*)$/.exec(before);
  if (!match) return null;
  const [, indent, prefix] = match;
  const context = yamlContext(text, lineStart, indent.length);
  const isRule = scope === "rule" || context === "rules";
  let fields = isRule ? ruleTypes : yamlFields[context];
  if (scope === "node-import" && indent.length) fields = yamlFields.proxies;
  else if (!isRule && context === "root") fields = rootsBySection.yaml[section] || fields;
  const tail = (isRule ? /^[\w-]*,[ \t]*/ : /^[\w-]*[ \t]*(?::[ \t]*)?/).exec(text.slice(position))
    || /^[\w-]*/.exec(text.slice(position));
  return {
    start: position - prefix.length,
    end: position + tail[0].length,
    prefix,
    fields,
    insert: name => name + (isRule ? "," : ": "),
  };
}

function confCompletion(text, position, client, scope, lineStart, before) {
  const heading = /^[ \t]*\[([\w -]*)$/.exec(before);
  if (heading) {
    return {
      start: position - heading[1].length,
      end: position + /^[\w -]*\]?/.exec(text.slice(position))[0].length,
      prefix: heading[1],
      fields: confSections[client],
      insert: name => name + "]",
    };
  }
  const prefix = /^[ \t]*([\w-]*)$/.exec(before)?.[1];
  if (prefix === undefined) return null;
  const section = [...text.slice(0, lineStart).matchAll(/^\s*\[([^\]\r\n]+)\]\s*$/gm)].at(-1)?.[1].toLowerCase();
  const isRule = scope === "rule" || section === "rule" || section === "filter_local";
  const fields = isRule
    ? (client === "quantumultx" ? quantumultRuleTypes : ruleTypes)
    : {
        general: client === "quantumultx" ? "server_check_url" : "dns-server fallback-dns-server doh-server doq-server ip-mode ipv6",
        dns: "server doh-server no-system no-ipv6",
        mitm: client === "quantumultx" ? "hostname passphrase p12" : "hostname ca-passphrase ca-p12 enable",
      }[section];
  const tail = /^[\w-]*[ \t]*(?:[=,][ \t]*)?/.exec(text.slice(position))[0];
  return {
    start: position - prefix.length,
    end: position + tail.length,
    prefix,
    fields,
    insert: name => name + (isRule ? "," : ["no-system", "no-ipv6"].includes(name) ? "" : " = "),
  };
}

export function editorCompletion(text, position, { format, scope, client, section }) {
  if (format === "json") return jsonCompletion(text, position, scope, section);
  const lineStart = position ? text.lastIndexOf("\n", position - 1) + 1 : 0;
  const before = text.slice(lineStart, position);
  if (format === "yaml") return yamlCompletion(text, position, scope, section, lineStart, before);
  if (format === "conf") return confCompletion(text, position, client, scope, lineStart, before);
  return null;
}
