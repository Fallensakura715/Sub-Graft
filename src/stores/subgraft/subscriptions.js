import {
  CLIENTS,
  SUBSCRIPTION_MANUAL_ID,
  clone,
  uid,
} from "../../shared/model.js";
import { download } from "../../utils/backup.js";

function stripNodeMeta(node) {
  if (!node || typeof node !== "object") return node;
  const { _subId, _subIds, ...rest } = node;
  return rest;
}

export function tagNodesWithSub(nodes, subId) {
  return (nodes || []).map((n) => {
    if (!n || typeof n !== "object") return n;
    const existing = Array.isArray(n._subIds)
      ? n._subIds
      : n._subId
        ? [n._subId]
        : [];
    const ids = [...new Set([...existing, subId])];
    const { _subId, ...rest } = n;
    return { ...rest, _subIds: ids };
  });
}

function sourceIds(node) {
  return node?._subIds?.length ? node._subIds : node?._subId ? [node._subId] : [];
}

export function subscriptionNodes(source, client) {
  return source?.liveNodesByClient?.[client] ?? source?.nodesByClient?.[client];
}

export function mergeSubscriptionNodes(subs, clientKey, existing = [], { keepUncached = false } = {}) {
  const byContent = new Map();
  const cachedIds = keepUncached && new Set(subs
    .filter((sub) => Array.isArray(subscriptionNodes(sub, clientKey)))
    .map(({ id }) => id));
  const manual = existing.filter((node) => {
    const ids = sourceIds(node);
    return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || (cachedIds && ids.every((id) => !cachedIds.has(id)));
  });
  for (const sub of [{ id: SUBSCRIPTION_MANUAL_ID, nodesByClient: { [clientKey]: manual } }, ...subs]) {
    const list = subscriptionNodes(sub, clientKey) || [];
    for (const raw of list) {
      const clean = stripNodeMeta(raw);
      const fp = JSON.stringify(clean);
      const membership = sourceIds(raw);
      const ids = membership.length ? membership : [sub.id];
      const prev = byContent.get(fp);
      if (prev) {
        prev._subIds = [...new Set([...(prev._subIds || []), ...ids])];
      } else {
        byContent.set(fp, { ...clone(clean), _subIds: [...new Set(ids)] });
      }
    }
  }
  return [...byContent.values()];
}

export function hydratePublishedSources(sources, client) {
  return sources.map(({ nodes, ...source }) => {
    if (!Array.isArray(nodes)) return source;
    return {
      ...source,
      nodesByClient: { [client]: tagNodesWithSub(nodes.map(stripNodeMeta), source.id) },
      nodeCounts: { [client]: nodes.length },
    };
  });
}

export function createSubscriptionController({
  state,
  cfg,
  api,
  save,
  toast,
  closeModal,
  backendApi,
  backendInfo,
  requiredSiteKey,
  getChallenge,
}) {
  const pendingHydrations = new Map();

  function hasUncachedSubscriptionSources(client = state.project.client) {
    return state.project.subscriptions.some(
      (source) => source.url && !Array.isArray(subscriptionNodes(source, client)),
    );
  }

  function applySourceEntries(project, key, list, response) {
    const notices = [];
    const touchedClients = new Set();
    const byId = new Map((response.entries || []).map((entry) => [entry.id, entry]));
    for (const request of list) {
      const source = project.subscriptions.find(({ id, url }) => id === request.id && url === request.url);
      if (!source) continue;
      const result = byId.get(source.id);
      if (!result || (!result.conversions && result.error)) {
        notices.push(source.name + "：" + (result?.error || "请先填写订阅链接"));
        continue;
      }
      if (result.updatedAt && Date.parse(source.updatedAt) > Date.parse(result.updatedAt)) continue;
      const warnings = [];
      for (const [client, converted] of Object.entries(result.conversions ?? { [key]: result })) {
        if (!Object.hasOwn(CLIENTS, client)) continue;
        if (Array.isArray(converted.nodes) && !converted.error) {
          (source.liveNodesByClient ??= {})[client] = tagNodesWithSub(converted.nodes, source.id);
          (source.nodeCounts ??= {})[client] = converted.nodes.length;
          touchedClients.add(client);
          for (const warning of converted.warnings || []) {
            if (client === key) warnings.push(warning);
          }
        } else if (client === key && converted.error) {
          warnings.push(converted.error);
        }
      }
      source.updatedAt = result.updatedAt || new Date().toISOString();
      source.info = result.info;
      source.warnings = warnings;
      for (const warning of warnings) notices.push(source.name + "：" + warning);
    }
    for (const client of touchedClients) {
      const config = project.clients[client];
      config.nodes = mergeSubscriptionNodes(project.subscriptions, client, config.nodes, { keepUncached: true });
    }
    project.clients[key].nodeWarnings = notices;
    return { notices, touchedClients };
  }

  async function nodesText(nodes) {
    const cleanNodes = (nodes || []).map(stripNodeMeta);
    if (state.project.client === "mihomo") {
      const { default: YAML } = await import("yaml");
      return YAML.stringify({ proxies: cleanNodes });
    }
    if (["singbox", "xray"].includes(state.project.client)) {
      return JSON.stringify({ outbounds: cleanNodes }, null, 2);
    }
    return cleanNodes
      .map((n) => (typeof n === "string" ? n : n._native || n.raw || n.line || ""))
      .join("\n");
  }

  async function ensureSubscriptionNodes({ force = false, silent = false } = {}) {
    const project = state.project;
    const key = project.client;
    const base = project.backend;
    const list = project.subscriptions.filter(
      (source) => source.url && (force || !Array.isArray(subscriptionNodes(source, key))),
    );
    if (!list.length) return { fetched: 0, errors: [] };
    const sources = list.map(({ id, name, url }) => ({ id, name, url }));
    const dedupeKey = JSON.stringify([base, force, sources.map(({ id, url }) => [id, url])]);
    if (pendingHydrations.has(dedupeKey)) {
      return pendingHydrations.get(dedupeKey);
    }
    const task = (async () => {
      for (const s of list) state.refreshingSourceIds.add(s.id);
      try {
        let challenge;
        if (silent) {
          const info = backendInfo ? await backendInfo(base).catch(() => null) : null;
          if (requiredSiteKey && info && requiredSiteKey(info, base)) {
            return { fetched: 0, errors: [], skipped: true };
          }
        } else {
          challenge = await getChallenge(base);
        }
        const response = await backendApi(
          "/api/source",
          { client: key, allClients: true, sources, force, challenge },
          undefined,
          base,
        );
        if (state.project !== project || project.backend !== base) {
          return { fetched: 0, errors: [] };
        }
        const { notices } = applySourceEntries(project, key, list, response);
        save({ prefsOnly: true });
        return { fetched: list.length, errors: notices };
      } catch (error) {
        if (silent) return { fetched: 0, errors: [error.message] };
        throw error;
      } finally {
        for (const s of list) state.refreshingSourceIds.delete(s.id);
        pendingHydrations.delete(dedupeKey);
      }
    })();
    pendingHydrations.set(dedupeKey, task);
    return task;
  }

  async function refreshSources(index) {
    const list = index === undefined ? [...state.project.subscriptions] : [state.project.subscriptions[index]].filter(Boolean);
    if (!list.length) throw Error("请先添加订阅链接。");
    const key = state.project.client;
    const project = state.project;
    const base = project.backend;
    if (index === undefined) state.refreshingAll = true;
    else state.refreshingSourceIds.add(list[0].id);
    try {
      const sources = list.map(({ id, name, url }) => ({ id, name, url })).filter((source) => source.url);
      const challenge = sources.length ? await getChallenge(base) : undefined;
      const response = sources.length
        ? await backendApi("/api/source", { client: key, allClients: true, sources, force: true, challenge }, undefined, base)
        : { entries: [] };
      if (state.project !== project || project.backend !== base) return;
      const { notices } = applySourceEntries(project, key, list, response);
      save({ immediatePersist: true });
      toast(notices.join("；") || `已更新 ${list.length} 个订阅，共 ${project.clients[key].nodes.length} 个节点。`);
    } finally {
      if (index === undefined) state.refreshingAll = false;
      else state.refreshingSourceIds.delete(list[0].id);
    }
  }

  function saveSource(index, { name, url: rawUrl }) {
    const trimmedUrl = String(rawUrl || "").trim();
    let parsed;
    try {
      parsed = new URL(trimmedUrl);
    } catch {
      throw Error("请填写有效的订阅链接。");
    }
    if (!["http:", "https:"].includes(parsed.protocol))
      throw Error("订阅链接需要使用 HTTP 或 HTTPS。");
    const used = new Set(state.project.subscriptions.filter((_, i) => i !== index).map((source) => String(source.name || "").normalize("NFC").toLowerCase()));
    let label = String(name || "").trim().normalize("NFC");
    if (!label) {
      let n = state.project.subscriptions.length + 1;
      do { label = "订阅 " + n++; } while (used.has(label.toLowerCase()));
    }
    if (label.length > 80) throw Error("订阅名称最多 80 个字符");
    if (used.has(label.toLowerCase())) throw Error("订阅名称不能重复");
    const entry = { id: uid(), name: label, url: trimmedUrl };
    if (index >= 0) {
      const prev = state.project.subscriptions[index];
      state.project.subscriptions[index] = {
        ...prev,
        ...entry,
        id: prev.id,
        ...(prev.url === trimmedUrl
          ? {}
          : { nodesByClient: {}, liveNodesByClient: {}, nodeCounts: {}, info: null, updatedAt: null }),
      };
      rebuildClientNodes();
    } else {
      state.project.subscriptions.push(entry);
    }
    state.editedSources.add(state.project.client);
    closeModal();
    save({ immediatePersist: true });
  }

  function deleteSource(index) {
    state.editedSources.add(state.project.client);
    state.project.subscriptions.splice(index, 1);
    rebuildClientNodes();
    save({ immediatePersist: true });
  }

  function rebuildClientNodes() {
    for (const [client, config] of Object.entries(state.project.clients)) {
      config.nodes = mergeSubscriptionNodes(state.project.subscriptions, client, config.nodes);
    }
  }

  async function saveNodesFromEditor(text, index, { closeModal: shouldClose = true } = {}) {
    const d = await api("/api/parse-nodes", {
      client: state.project.client,
      text,
    });
    if (index === undefined || index === null) {
      cfg.value.nodes = mergeSubscriptionNodes(state.project.subscriptions, state.project.client, tagNodesWithSub(d.nodes, SUBSCRIPTION_MANUAL_ID));
      cfg.value.nodeWarnings = d.warnings;
    } else {
      const s = state.project.subscriptions[index];
      if (s.liveNodesByClient) delete s.liveNodesByClient[state.project.client];
      (s.nodesByClient ??= {})[state.project.client] = tagNodesWithSub(
        d.nodes,
        s.id,
      );
      (s.nodeCounts ??= {})[state.project.client] = d.nodes.length;
      s.warnings = d.warnings;
      cfg.value.nodes = mergeSubscriptionNodes(
        state.project.subscriptions,
        state.project.client,
        cfg.value.nodes,
      );
    }
    state.editedSources.add(state.project.client);
    if (shouldClose) closeModal();
    save({ immediatePersist: true });
    toast(`已保存 ${d.nodes.length} 个节点。` + (d.warnings || []).join(" "));
  }

  async function exportNodes(index) {
    const nodes =
      index === undefined || index === null
        ? cfg.value.nodes
        : subscriptionNodes(state.project.subscriptions[index], state.project.client) || [];
    if (!nodes.length) throw Error("尚无节点，请先更新订阅或导入节点文件。");
    download(
      "nodes-" + state.project.client + "." + CLIENTS[state.project.client].ext,
      await nodesText(nodes),
    );
  }

  function syncSubscriptionNodes() {
    for (const clientKey of Object.keys(state.project.clients)) {
      if (
        state.project.subscriptions.some(
          (sub) => subscriptionNodes(sub, clientKey)?.length,
        )
      ) {
        state.project.clients[clientKey].nodes = mergeSubscriptionNodes(
          state.project.subscriptions,
          clientKey,
          state.project.clients[clientKey].nodes,
        );
      }
    }
  }

  return {
    hasUncachedSubscriptionSources,
    ensureSubscriptionNodes,
    nodesText,
    refreshSources,
    saveSource,
    deleteSource,
    saveNodesFromEditor,
    exportNodes,
    syncSubscriptionNodes,
  };
}
