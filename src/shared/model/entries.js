import { CLIENTS, fileTag } from "./clients.js";
import { clone, lines, uid } from "./defaults.js";

export const entryStateKey = (kind, item, index = 0) =>
  kind +
  ":" +
  (typeof item === "object" ? item.id ?? item.tag ?? index : item || index);

export const isEntryEnabled = (config, kind, item, index = 0) =>
  item?.enabled !== false &&
  config.entryEnabled?.[entryStateKey(kind, item, index)] !== false;

const mitmEntrySections = (item) =>
  [...String(item.values || "").matchAll(/^\s*\[([^\]]+)\]\s*$/gm)].map(
    (match) => match[1].trim().toLowerCase().replace(/\s+/g, " "),
  );

export function activeClientConfig(config) {
  const c = clone(config),
    active = (kind) => (item, index) => isEntryEnabled(c, kind, item, index);
  const disabledRuleSources = c.rules
    .filter((item, index) => !active("rules")(item, index))
    .flatMap((rule) => rule.sources || [])
    .map(fileTag);
  c.rules = c.rules.filter(active("rules"));
  c.groups = c.groups.filter(active("groups"));
  if (Array.isArray(c.balancers))
    c.balancers = c.balancers.filter(active("balancers"));
  if (Array.isArray(c.inbounds))
    c.inbounds = c.inbounds.filter(active("inbounds"));
  if (Array.isArray(c.listeners))
    c.listeners = c.listeners.filter(active("listeners"));
  if (Array.isArray(c.extraInbounds))
    c.extraInbounds = c.extraInbounds.filter(active("extraInbounds"));
  for (const kind of ["servers", "rules", "policies"])
    if (Array.isArray(c.dns?.[kind]))
      c.dns[kind] = c.dns[kind].filter(active("dns." + kind));
  for (const key of Object.keys(c.nativeExtensionEntries || {}))
    c.nativeExtensionEntries[key] = c.nativeExtensionEntries[key].filter(
      active("extensions:" + key),
    );
  for (const path of [
    "dns.servers",
    "dns.nameservers",
    "dns.defaultNameservers",
    "dns.proxyNameservers",
    "dns.directNameservers",
    "dns.fallback",
  ]) {
    const key = path.slice(4);
    if (typeof c.dns?.[key] === "string") {
      const value = c.dns[key],
        separator = /,\s/.test(value) ? ", " : "\n";
      c.dns[key] = lines(value)
        .filter(active("dns.textServers:" + path))
        .join(separator);
    }
  }
  for (const path of ["https", "rewrite", "script"])
    if (!isEntryEnabled(c, "mitm.entries", path)) {
      if (path === "https") {
        if (c.mitm) {
          c.mitm.enabled = false;
          c.mitm.hostname = "";
          c.mitm.p12 = "";
          c.mitm.passphrase = "";
        }
      } else if (c.mitm) {
        c.mitm[path] = "";
        if (path === "rewrite") c.mitm.rewriteLocal = "";
      }
      if (c.nativeExtensionEntries?.mitm)
        c.nativeExtensionEntries.mitm = c.nativeExtensionEntries.mitm.filter(
          (item) => {
            const sections = mitmEntrySections(item);
            return !(
              path === "rewrite"
                ? sections.some((section) =>
                    [
                      "rewrite",
                      "url rewrite",
                      "rewrite_local",
                      "rewrite_remote",
                    ].includes(section),
                  )
                : sections.includes("script")
            );
          },
        );
    }
  if (c.mitm)
    c.mitm.hostname = lines(c.mitm.hostname)
      .filter((item, index) => isEntryEnabled(c, "mitm.hostnames", item, index))
      .join("\n");
  for (const [entry, key] of [
    ["tun", "tun"],
    ["mixed", "mixed"],
    ["socks", "socks"],
    ["http", "http"],
    ["dns", "dnsInbound"],
  ])
    if (
      c.inbound &&
      key in c.inbound &&
      !isEntryEnabled(c, "inbound.entries", entry)
    )
      c.inbound[key] = false;
  if (c.nativeBase?.route?.rule_set) {
    const retainedSources = new Set(
      c.rules.flatMap((rule) => (rule.sources || []).map(fileTag)),
    );
    const retainedDnsTags = new Set(
      (c.dns.rules || []).flatMap((rule) =>
        rule.type === "rule_set"
          ? lines(rule.values)
          : rule.nativeRule?.rule_set || [],
      ),
    );
    c.nativeBase.route.rule_set = c.nativeBase.route.rule_set.filter(
      (source) =>
        !disabledRuleSources.includes(source.tag) ||
        retainedSources.has(source.tag) ||
        retainedDnsTags.has(source.tag),
    );
  }
  return c;
}

export function prepareMitmEntries(config, client) {
  if (!CLIENTS[client]?.mitm) return config;
  config.mitm = { ...config.mitm };
  const entries = [];
  if (client === "quantumultx" && config.nativeIni) {
    let section = "";
    config.nativeIni = config.nativeIni
      .split(/\r?\n/)
      .filter((raw) => {
        const title = raw.trim().match(/^\[([^\]]+)\]$/);
        if (title) section = title[1].toLowerCase();
        if (section !== "rewrite_remote") return true;
        if (!title && raw.trim() && !/^\s*[#;]/.test(raw)) {
          const name =
            raw.match(/(?:^|,)\s*tag\s*=\s*([^,]+)/i)?.[1]?.trim() || "";
          entries.push({ id: uid(), name, values: "[rewrite_remote]\n" + raw });
        }
        return false;
      })
      .join("\n");
  }
  for (const [key, section] of [
    [
      "rewrite",
      client === "quantumultx"
        ? "rewrite_local"
        : client === "loon"
          ? "Rewrite"
          : "URL Rewrite",
    ],
    ["script", "Script"],
  ]) {
    const text = String(config.mitm?.[key] || "");
    for (const raw of text
      .split(/\r?\n/)
      .filter((line) => line.trim() && !/^\s*[#;]/.test(line)))
      entries.push({ id: uid(), name: "", values: "[" + section + "]\n" + raw });
    if (config.mitm) config.mitm[key] = "";
  }
  config.nativeExtensionEntries ??= {};
  config.nativeExtensionEntries.mitm = [
    ...entries,
    ...(config.nativeExtensionEntries.mitm || []),
  ];
  return config;
}
