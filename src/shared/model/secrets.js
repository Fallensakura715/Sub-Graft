import { clone } from "./defaults.js";

const SENSITIVE_OUTBOUND_VALUES_RE =
  /(?:["']?(?:token|secret|password|passphrase|private[_-]?key|uuid|psk|users|auth|pre_shared_key|p12|ca-p12|ca-passphrase)["']?\s*[:=])/i;
const NON_SECRET_GROUP_TYPES = new Set([
  "select",
  "url-test",
  "fallback",
  "load-balance",
  "direct",
]);

function stripClientSecrets(rawClient) {
  if (!rawClient || typeof rawClient !== "object") return rawClient;
  const {
    nodes: _nodes,
    nodeWarnings: _nodeWarnings,
    advanced: _advanced,
    sectionOverrides: _sectionOverrides,
    nativeExtensions: rawNativeExt,
    ...rest
  } = rawClient;
  const c = clone(rest);
  c.nodes = [];
  c.nodeWarnings = [];
  c.advanced = "";
  c.sectionOverrides = {};
  if (rawNativeExt && typeof rawNativeExt === "object") {
    c.nativeExtensions = Object.fromEntries(
      Object.keys(rawNativeExt).map((key) => [key, ""]),
    );
  }
  for (const entries of Object.values(c.nativeExtensionEntries || {}))
    for (const entry of entries)
      if (
        /(?:["']?(?:token|secret|password|passphrase|p12|ca-p12|ca-passphrase)["']?\s*[:=])/i.test(
          entry.values,
        )
      )
        entry.values = "";
  if (Array.isArray(c.groups)) {
    for (const g of c.groups) {
      if (!g || typeof g !== "object") continue;
      if (NON_SECRET_GROUP_TYPES.has(g.type)) continue;
      if ("password" in g) g.password = "";
      if ("uuid" in g) g.uuid = "";
      if ("username" in g) g.username = "";
      if (g.nativeObject && typeof g.nativeObject === "object") {
        for (const key of [
          "password",
          "uuid",
          "username",
          "auth",
          "private_key",
          "pre_shared_key",
          "users",
          "token",
          "secret",
        ]) {
          if (key in g.nativeObject) delete g.nativeObject[key];
        }
      }
      if (
        typeof g.values === "string" &&
        SENSITIVE_OUTBOUND_VALUES_RE.test(g.values)
      ) {
        g.values = "";
      }
    }
  }
  if (c.panel) c.panel.secret = "";
  if (c.inbound) {
    if ("password" in c.inbound) c.inbound.password = "";
    if ("username" in c.inbound) c.inbound.username = "";
    if ("socksPassword" in c.inbound) c.inbound.socksPassword = "";
    if ("socksUsername" in c.inbound) c.inbound.socksUsername = "";
    if ("httpPassword" in c.inbound) c.inbound.httpPassword = "";
    if ("httpUsername" in c.inbound) c.inbound.httpUsername = "";
  }
  for (const listKey of ["inbounds", "listeners", "extraInbounds"]) {
    if (!Array.isArray(c[listKey])) continue;
    for (const item of c[listKey]) {
      if (!item || typeof item !== "object") continue;
      if ("password" in item) item.password = "";
      if ("username" in item) item.username = "";
      if (
        item.native &&
        typeof item.native === "object" &&
        "users" in item.native
      )
        delete item.native.users;
      if (
        typeof item.values === "string" &&
        /(?:["']?(?:token|secret|password|passphrase|private[_-]?key|uuid|psk|users)["']?\s*[:=])/i.test(
          item.values,
        )
      )
        item.values = "";
    }
  }
  if (c.mitm) {
    c.mitm.p12 = "";
    c.mitm.passphrase = "";
  }
  if (typeof c.nativeIni === "string")
    c.nativeIni = c.nativeIni
      .replace(/^\[server_local\][\s\S]*?(?=^\[|\s*$)/gim, "[server_local]\n")
      .replace(
        /^\[server_remote\][\s\S]*?(?=^\[|\s*$)/gim,
        "[server_remote]\n",
      )
      .replace(/^\s*(?:p12|passphrase|password|token)\s*=.*$/gim, "");
  return c;
}

export function stripSecrets(project) {
  if (!project || typeof project !== "object") return clone(project);
  const {
    subscriptions: rawSubscriptions,
    clients: rawClients,
    customTemplates: rawCustomTemplates,
    ...rest
  } = project;
  const p = clone(rest);
  p.subscriptions = (rawSubscriptions || []).map((s) => {
    if (!s || typeof s !== "object") return s;
    const { url: _url, nodes: _nodes, nodesByClient: _nodesByClient, liveNodesByClient: _liveNodes, ...subRest } = s;
    return {
      ...clone(subRest),
      url: "",
      nodesByClient: {},
    };
  });
  p.clients = Object.fromEntries(
    Object.entries(rawClients || {}).map(([id, client]) => [
      id,
      stripClientSecrets(client),
    ]),
  );
  if (Array.isArray(rawCustomTemplates)) {
    p.customTemplates = rawCustomTemplates.map((t) => {
      if (!t || typeof t !== "object") return t;
      const { config, ...tplRest } = t;
      return {
        ...clone(tplRest),
        config: publicTemplate(config),
      };
    });
  }
  return p;
}

export function publicTemplate(c) {
  return stripSecrets({ clients: { x: c }, subscriptions: [] }).clients.x;
}
