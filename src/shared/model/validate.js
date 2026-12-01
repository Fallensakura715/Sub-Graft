import { BUILTIN_TEMPLATE_NAMES, CLIENTS } from "./clients.js";
import {
  defaultClient,
  migrateLegacySingboxInbounds,
  newBuiltinBackend,
  newMihomoListener,
  newProject,
  newSingboxInbound,
  newXrayExtraInbound,
  uid,
} from "./defaults.js";
import { prepareMitmEntries } from "./entries.js";
import { DEFAULT_EDITOR_THEME, EDITOR_THEMES } from "../editor-themes.js";

export function validateProject(p) {
  if (!p || p.schemaVersion !== 1 || !CLIENTS[p.client] || !p.clients)
    throw Error("不是有效的 SubGraft 项目");
  const clean = newProject();
  clean.name = String(p.name || clean.name).slice(0, 120);
  clean.client = p.client;
  for (const id of Object.keys(CLIENTS)) {
    for (const [key, defaults] of Object.entries(clean.uiOrder[id])) {
      const saved = p.uiOrder?.[id]?.[key];
      clean.uiOrder[id][key] = Array.isArray(saved)
        ? [
            ...new Set(saved.filter((item) => defaults.includes(item))),
            ...defaults.filter((item) => !saved.includes(item)),
          ]
        : [...defaults];
    }
  }
  if (typeof p.publicationScope === "string" && /^[\w-]{1,100}$/.test(p.publicationScope)) clean.publicationScope = p.publicationScope;
  if (p.preferences) {
    const builtin = newBuiltinBackend();
    const savedBackends = Array.isArray(p.preferences.backends) ? p.preferences.backends : [];
    const builtinStorage = savedBackends.find((b) => b?.id === builtin.id && b.url === builtin.url)?.storage;
    if (["s3", "postgres"].includes(builtinStorage)) builtin.storage = builtinStorage;
    const customBackends = savedBackends
      .filter(
        (b) =>
          b &&
          typeof b.name === "string" &&
          typeof b.url === "string" &&
          b.storage && /^https?:\/\//.test(b.url),
      )
      .map((b) => ({
        id: b.id && b.id !== builtin.id ? String(b.id) : uid(),
        name: b.name.slice(0, 80),
        url: b.url,
        storage: ["s3", "postgres"].includes(b.storage) ? b.storage : b.storage === "user" ? "s3" : "default",
      }));
    const backends = [builtin, ...customBackends];
    const editorTheme = p.preferences.editorTheme === "github-light"
      ? DEFAULT_EDITOR_THEME
      : p.preferences.editorTheme;
    clean.preferences = {
      defaultClient: CLIENTS[p.preferences.defaultClient]
        ? p.preferences.defaultClient
        : "mihomo",
      defaultBackend: backends.some(
        (b) => b.url === p.preferences.defaultBackend,
      )
        ? p.preferences.defaultBackend
        : backends[0].url,
      theme: ["system", "light", "dark"].includes(p.preferences.theme)
        ? p.preferences.theme
        : "system",
      ...(EDITOR_THEMES.some(([id]) => id === editorTheme)
        ? { editorTheme }
        : {}),
      backends,
    };
  }
  if (clean.preferences) {
    clean.backend = clean.preferences.backends.some((backend) => backend.url === p.backend)
      ? p.backend
      : clean.preferences.defaultBackend;
  }
  const ensureIds = (list) =>
    Array.isArray(list)
      ? list.map((item) =>
          item && typeof item === "object"
            ? { ...item, id: String(item.id || uid()) }
            : item,
        )
      : [];
  const usedSubscriptions = new Set();
  clean.subscriptions = ensureIds(p.subscriptions)
    .filter((source) => source && typeof source === "object")
    .map((source, index) => {
      const base = String(source.name || "").trim().normalize("NFC").slice(0, 74) || "订阅 " + (index + 1);
      let name = base;
      for (let suffix = 2; usedSubscriptions.has(name.toLowerCase()); suffix++) name = base + " " + suffix;
      usedSubscriptions.add(name.toLowerCase());
      const { remote, ...fields } = source;
      return { ...fields, name };
    });
  clean.customTemplates = ensureIds(p.customTemplates);
  for (const id of Object.keys(CLIENTS)) {
    const saved = p.clients[id] && { ...p.clients[id] };
    if (saved) delete saved["backend" + "Default"];
    if (saved && ["fakeip", "realip"].includes(saved.templateId)) {
      saved.templateId = "custom";
      saved.templateName ||= "旧版配置";
    }
    if (id === "xray" && saved === undefined) continue;
    if (!saved || !Array.isArray(saved.rules) || !Array.isArray(saved.groups))
      throw Error("缺少客户端配置：" + id);
    if (Object.hasOwn(BUILTIN_TEMPLATE_NAMES, saved.templateId)) {
      saved.templateName = BUILTIN_TEMPLATE_NAMES[saved.templateId];
    }
    const defaults = defaultClient(id);
    const mergedDns = defaults.dns
      ? { ...defaults.dns, ...(saved.dns || {}) }
      : undefined;
    if (mergedDns) {
      for (const dnsListKey of ["servers", "rules", "policies"]) {
        if (Array.isArray(mergedDns[dnsListKey])) {
          mergedDns[dnsListKey] = ensureIds(mergedDns[dnsListKey]);
        }
      }
    }
    clean.clients[id] = {
      ...defaults,
      ...saved,
      rules: ensureIds(saved.rules),
      groups: ensureIds(saved.groups),
      ...(defaults.general
        ? { general: { ...defaults.general, ...(saved.general || {}) } }
        : {}),
      ...(mergedDns ? { dns: mergedDns } : {}),
      ...(defaults.inbound
        ? { inbound: { ...defaults.inbound, ...(saved.inbound || {}) } }
        : {}),
      ...(defaults.panel
        ? { panel: { ...defaults.panel, ...(saved.panel || {}) } }
        : {}),
      ...(defaults.mitm
        ? { mitm: { ...defaults.mitm, ...(saved.mitm || {}) } }
        : {}),
      ...(defaults.route
        ? { route: { ...defaults.route, ...(saved.route || {}) } }
        : {}),
      ...(defaults.routing
        ? { routing: { ...defaults.routing, ...(saved.routing || {}) } }
        : {}),
      ...(defaults.outbound
        ? { outbound: { ...defaults.outbound, ...(saved.outbound || {}) } }
        : {}),
      ...(defaults.balancers
        ? { balancers: ensureIds(saved.balancers) }
        : {}),
      ...(id === "singbox"
        ? {
            inbounds: Array.isArray(saved.inbounds)
              ? saved.inbounds
                  .filter((item) => item && typeof item === "object")
                  .map((item, idx) => ({
                    ...newSingboxInbound(item.type || "mixed", idx + 1),
                    ...item,
                    id: String(item.id || uid()),
                  }))
              : migrateLegacySingboxInbounds(saved.inbound || defaults.inbound),
          }
        : {}),
      ...(id === "mihomo"
        ? {
            listeners: Array.isArray(saved.listeners)
              ? saved.listeners
                  .filter((item) => item && typeof item === "object")
                  .map((item, idx) => ({
                    ...newMihomoListener(item.type || "mixed", idx + 1),
                    ...item,
                    id: String(item.id || uid()),
                  }))
              : [],
          }
        : {}),
      ...(id === "xray"
        ? {
            extraInbounds: Array.isArray(saved.extraInbounds)
              ? saved.extraInbounds
                  .filter((item) => item && typeof item === "object")
                  .map((item, idx) => ({
                    ...newXrayExtraInbound(item.type || "socks", idx + 1),
                    ...item,
                    id: String(item.id || uid()),
                  }))
              : [],
          }
        : {}),
      nativeExtensions: {
        ...defaults.nativeExtensions,
        ...saved.nativeExtensions,
      },
      nativeExtensionEntries: Object.fromEntries(
        Object.keys(defaults.nativeExtensionEntries).map((key) => [
          key,
          Array.isArray(saved.nativeExtensionEntries?.[key])
            ? saved.nativeExtensionEntries[key].map((item) => ({
                id: String(item.id || uid()),
                name: String(item.name ?? ""),
                values: String(item.values || ""),
                ...(item.remote === true ? { remote: true } : {}),
              }))
            : [],
        ]),
      ),
      mitmTab: ["rewrite", "hostnames", "certificate"].includes(saved.mitmTab)
        ? saved.mitmTab
        : "rewrite",
      nodes: [],
    };
    for (const [key, values] of Object.entries(
      clean.clients[id].nativeExtensions,
    )) {
      if (!String(values || "").trim()) continue;
      (clean.clients[id].nativeExtensionEntries[key] ??= []).unshift({
        id: uid(),
        name: "",
        values: String(values),
      });
      clean.clients[id].nativeExtensions[key] = "";
    }
    prepareMitmEntries(clean.clients[id], id);
  }
  return clean;
}
