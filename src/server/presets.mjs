import { BUILTIN_TEMPLATE_NAMES, CLIENTS, builtinClientConfig, defaultClient, newRule } from "../shared/model.js";

function routingDefaults(client) {
  const config = defaultClient(client);
  const policy = client === "xray" ? "PROXY" : config.groups[0].name;
  config.rules = [
    { ...newRule(), name: "本地网络直连", type: "ip_cidr", values: "10.0.0.0/8\n172.16.0.0/12\n192.168.0.0/16", policy: "DIRECT" },
    { ...newRule(), name: "国内域名直连", type: "domain_suffix", values: "cn", policy: "DIRECT" },
    { ...newRule(), name: "中国 IP 直连", type: "geoip", values: "CN", policy: "DIRECT" },
  ];
  if (client === "xray") {
    config.dns.fakeDnsEnabled = true;
    config.inbound.sniffDestOverride = "fakedns+others";
    config.inbound.sniffRouteOnly = false;
    config.inbound.dnsInbound = true;
    config.rules.unshift({ ...newRule(), name: "DNS 入站转发", type: "inbound_tag", values: "dns-in", policy: "dns-out" });
  }
  config.final = policy;
  return config;
}

export function createPreset(client, mode) {
  if (!Object.hasOwn(CLIENTS, client)) throw Error("不支持的客户端");
  if (!Object.hasOwn(BUILTIN_TEMPLATE_NAMES, mode)) throw Error("模板类型无效");
  const config = mode === "routing" && client !== "mihomo" && client !== "singbox"
    ? routingDefaults(client)
    : builtinClientConfig(client, mode);
  config.templateId = mode;
  config.templateName = BUILTIN_TEMPLATE_NAMES[mode];
  return config;
}
