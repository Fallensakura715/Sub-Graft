import {
  CLIENTS,
  SUBSCRIPTION_MANUAL_ID,
  clone,
  excludesSubscriptionNodes,
  nodeSubscriptionIds,
  uid,
  usesRemoteSubscriptions,
} from "../../shared/model.js";
import { formatNodeFile, mergeNodes } from "../../shared/compiler.js";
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

export function filterManualNodes(nodes, subs = []) {
  const subIds = new Set((subs || []).map((s) => s.id));
  return (nodes || []).filter((node) => {
    const ids = sourceIds(node);
    return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.every((id) => !subIds.has(id));
  });
}

function replaceManualNodes(subs, clientKey, currentNodes, nextManualNodes) {
  const cachedIds = new Set(
    (subs || [])
      .filter((sub) => Array.isArray(subscriptionNodes(sub, clientKey)))
      .map(({ id }) => id),
  );
  const validSubIds = new Set((subs || []).map(({ id }) => id));
  const preservedUncached = [];
  for (const node of currentNodes || []) {
    const remaining = sourceIds(node).filter(
      (id) => id !== SUBSCRIPTION_MANUAL_ID && validSubIds.has(id) && !cachedIds.has(id),
    );
    if (remaining.length) {
      const { _subId, ...rest } = node;
      preservedUncached.push({ ...rest, _subIds: remaining });
    }
  }
  return mergeSubscriptionNodes(
    subs,
    clientKey,
    [...tagNodesWithSub(nextManualNodes, SUBSCRIPTION_MANUAL_ID), ...preservedUncached],
    { keepUncached: true },
  );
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

  function manualNodes(client = state.project.client) {
    return filterManualNodes(
      state.project.clients[client]?.nodes || [],
      state.project.subscriptions || [],
    );
  }

  function clearClientManualText(client = state.project.client) {
    delete state.manualNodesTextByClient[client];
    delete state.manualNodesErrorsByClient[client];
    delete state.manualNodesWarningsByClient[client];
    if (Object.keys(CLIENTS).every((id) => !manualNodes(id).length)) {
      state.manualNodesText = "";
      state.manualNodesErrorsByClient = {};
      state.manualNodesWarningsByClient = {};
    }
  }

  async function getManualImportDraft(client = state.project.client) {
    const ownNodes = manualNodes(client);
    const ownSavedText = state.manualNodesTextByClient?.[client] || "";
    const ownError = state.manualNodesErrorsByClient?.[client] || "";
    const ownWarnings = state.manualNodesWarningsByClient?.[client] || [];

    if (ownSavedText && ownNodes.length) {
      return {
        text: ownSavedText,
        error: "",
        warnings: ownWarnings,
        sourceClient: "",
        canSync: false,
      };
    }
    if (ownNodes.length) {
      return {
        text: await nodesText(ownNodes, client),
        error: "",
        warnings: ownWarnings,
        sourceClient: "",
        canSync: false,
      };
    }
    if (state.manualNodesText) {
      return {
        text: state.manualNodesText,
        error: ownError,
        warnings: [],
        sourceClient: "",
        canSync: !ownError,
      };
    }
    for (const other of Object.keys(CLIENTS)) {
      if (other === client) continue;
      const otherNodes = manualNodes(other);
      if (otherNodes.length) {
        return {
          text: await nodesText(otherNodes, other),
          error: "",
          warnings: [],
          sourceClient: other,
          canSync: true,
        };
      }
    }
    return {
      text: "",
      error: "",
      warnings: [],
      sourceClient: "",
      canSync: false,
    };
  }

  async function nodesText(nodes, client = state.project.client) {
    const cleanNodes = (nodes || []).map(stripNodeMeta);
    if (client === "mihomo") {
      const { default: YAML } = await import("yaml");
      return YAML.stringify({ proxies: cleanNodes });
    }
    if (["singbox", "xray"].includes(client)) {
      return JSON.stringify({ outbounds: cleanNodes }, null, 2);
    }
    return cleanNodes
      .map((n) => (typeof n === "string" ? n : n._native || n.raw || n.line || ""))
      .join("\n");
  }

  function mergedInlineNodes(client = state.project.client) {
    const config = state.project.clients[client];
    if (!config) return [];
    const subs = state.project.subscriptions || [];
    const subIds = new Set(subs.map((sub) => sub.id));
    const manual = (config.nodes || []).filter((node) => {
      const ids = nodeSubscriptionIds(node);
      return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.every((id) => !subIds.has(id));
    });
    const entries = [
      { id: SUBSCRIPTION_MANUAL_ID, name: "手工节点", nodes: manual },
      ...subs.map((sub) => ({
        id: sub.id,
        name: sub.name,
        nodes:
          subscriptionNodes(sub, client) ??
          (config.nodes || []).filter((node) => nodeSubscriptionIds(node).includes(sub.id)),
      })),
    ];
    const reserved = ["DIRECT", "REJECT", ...(config.groups || []).map(({ name }) => name)];
    return mergeNodes(client, entries, reserved);
  }

  function nodeFileContent(client = state.project.client, { index } = {}) {
    if (!Object.hasOwn(CLIENTS, client)) throw Error("未知客户端");
    const config = state.project.clients[client];
    const subs = state.project.subscriptions || [];
    const hasIndex = index !== undefined && index !== null;
    if (usesRemoteSubscriptions(client, config)) {
      return formatNodeFile(client, config, subs, {
        index,
        manualNodes: hasIndex ? [] : manualNodes(client),
      });
    }
    if (!hasIndex && excludesSubscriptionNodes(client, config)) {
      return formatNodeFile(client, config, subs, {
        manualNodes: manualNodes(client),
      });
    }
    const inlineList = hasIndex
      ? subscriptionNodes(subs[index], client) || []
      : mergedInlineNodes(client);
    return formatNodeFile(client, config, subs, {
      index,
      nodes: inlineList,
    });
  }

  async function ensureSubscriptionNodes({ client, force = false, silent = false } = {}) {
    const project = state.project;
    const key = client && Object.hasOwn(CLIENTS, client) ? client : project.client;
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
    const [removed] = state.project.subscriptions.splice(index, 1);
    if (removed?.id) {
      for (const config of Object.values(state.project.clients)) {
        if (config?.remoteProviders && Object.hasOwn(config.remoteProviders, removed.id)) {
          delete config.remoteProviders[removed.id];
          if (!Object.keys(config.remoteProviders).length) delete config.remoteProviders;
        }
      }
    }
    rebuildClientNodes();
    save({ immediatePersist: true });
  }

  function rebuildClientNodes() {
    for (const [client, config] of Object.entries(state.project.clients)) {
      config.nodes = mergeSubscriptionNodes(state.project.subscriptions, client, config.nodes);
    }
  }

  async function saveNodesFromEditor(
    text,
    index,
    { closeModal: shouldClose = true, mode, inputFormat, client: targetClient } = {},
  ) {
    const activeClient = state.project.client;
    const effectiveMode = mode || (index === undefined || index === null ? "import" : "view");
    if ((index === undefined || index === null) && effectiveMode === "import") {
      if (inputFormat) state.manualNodesInputFormat = inputFormat;
      if (!String(text || "").trim()) {
        state.manualNodesText = "";
        state.manualNodesTextByClient = {};
        state.manualNodesErrorsByClient = {};
        state.manualNodesWarningsByClient = {};
        for (const client of Object.keys(CLIENTS)) {
          const config = state.project.clients[client];
          if (!config) continue;
          config.nodes = replaceManualNodes(state.project.subscriptions, client, config.nodes, []);
          config.nodeWarnings = [];
          state.editedSources.add(client);
        }
        if (shouldClose) closeModal();
        save({ immediatePersist: true });
        toast("已清空手动导入节点。");
        return;
      }
      const d = await api("/api/parse-nodes", {
        client: activeClient,
        text,
        allClients: true,
        ...(inputFormat ? { inputFormat } : {}),
      });
      const conversions =
        d.conversions && typeof d.conversions === "object"
          ? d.conversions
          : { [activeClient]: d };
      const convertible =
        d.convertible ??
        Object.entries(conversions).some(
          ([client, res]) => client !== activeClient && Array.isArray(res?.nodes) && !res?.error,
        );
      state.manualNodesText = text;
      const syncedClients = [];
      const unsupportedClients = [];
      for (const client of Object.keys(CLIENTS)) {
        const config = state.project.clients[client];
        if (!config) continue;
        const converted = conversions[client];
        if (Array.isArray(converted?.nodes) && !converted.error) {
          config.nodes = replaceManualNodes(
            state.project.subscriptions,
            client,
            config.nodes,
            converted.nodes,
          );
          config.nodeWarnings = converted.warnings || [];
          state.manualNodesTextByClient[client] = text;
          delete state.manualNodesErrorsByClient[client];
          if (converted.warnings?.length) {
            state.manualNodesWarningsByClient[client] = [...converted.warnings];
          } else {
            delete state.manualNodesWarningsByClient[client];
          }
          state.editedSources.add(client);
          syncedClients.push(client);
        } else {
          if (convertible) {
            config.nodes = replaceManualNodes(
              state.project.subscriptions,
              client,
              config.nodes,
              [],
            );
            delete state.manualNodesTextByClient[client];
            delete state.manualNodesWarningsByClient[client];
            state.manualNodesErrorsByClient[client] =
              converted?.error || "当前客户端暂不支持该节点协议";
            state.editedSources.add(client);
            unsupportedClients.push(CLIENTS[client].name);
          } else if (
            converted?.error &&
            !filterManualNodes(config.nodes, state.project.subscriptions).length
          ) {
            delete state.manualNodesTextByClient[client];
            delete state.manualNodesWarningsByClient[client];
            state.manualNodesErrorsByClient[client] = converted.error;
            unsupportedClients.push(CLIENTS[client].name);
          }
        }
      }
      if (shouldClose) closeModal();
      save({ immediatePersist: true });
      const importedCount =
        d.importedCount ??
        d.nodes?.length ??
        (syncedClients.length ? conversions[syncedClients[0]]?.nodes?.length || 0 : 0);
      const warningText = (d.warnings || []).join(" ");
      if (syncedClients.length > 1) {
        const suffix = unsupportedClients.length
          ? `（${unsupportedClients.join("、")} 暂不支持）`
          : "";
        toast(`已导入 ${importedCount} 个节点并同步到多端${suffix}。` + warningText);
      } else if (syncedClients.length === 1) {
        const onlyName = CLIENTS[syncedClients[0]].name;
        const suffix = unsupportedClients.length ? `（仅 ${onlyName} 支持）` : "";
        toast(`已保存 ${importedCount} 个节点${suffix}。` + warningText);
      } else {
        toast(`已保存 ${importedCount} 个节点。` + warningText);
      }
      return;
    }

    const resolvedClient =
      targetClient && Object.hasOwn(CLIENTS, targetClient) ? targetClient : activeClient;
    const targetConfig = state.project.clients[resolvedClient];
    if (usesRemoteSubscriptions(resolvedClient, targetConfig)) {
      throw Error("当前客户端处于远程订阅模式，节点文件为只读预览。");
    }
    if (!String(text || "").trim()) {
      if (index === undefined || index === null) {
        targetConfig.nodes = replaceManualNodes(
          state.project.subscriptions,
          resolvedClient,
          targetConfig.nodes,
          [],
        );
        targetConfig.nodeWarnings = [];
        clearClientManualText(resolvedClient);
      } else {
        const s = state.project.subscriptions[index];
        if (s.liveNodesByClient) delete s.liveNodesByClient[resolvedClient];
        (s.nodesByClient ??= {})[resolvedClient] = [];
        (s.nodeCounts ??= {})[resolvedClient] = 0;
        s.warnings = [];
        targetConfig.nodes = mergeSubscriptionNodes(
          state.project.subscriptions,
          resolvedClient,
          targetConfig.nodes,
        );
      }
      state.editedSources.add(resolvedClient);
      if (shouldClose) closeModal();
      save({ immediatePersist: true });
      toast("已清空节点。");
      return;
    }
    const d = await api("/api/parse-nodes", {
      client: resolvedClient,
      text,
    });
    if (index === undefined || index === null) {
      targetConfig.nodes = mergeSubscriptionNodes(
        state.project.subscriptions,
        resolvedClient,
        tagNodesWithSub(d.nodes, SUBSCRIPTION_MANUAL_ID),
      );
      targetConfig.nodeWarnings = d.warnings;
      clearClientManualText(resolvedClient);
    } else {
      const s = state.project.subscriptions[index];
      if (s.liveNodesByClient) delete s.liveNodesByClient[resolvedClient];
      (s.nodesByClient ??= {})[resolvedClient] = tagNodesWithSub(
        d.nodes,
        s.id,
      );
      (s.nodeCounts ??= {})[resolvedClient] = d.nodes.length;
      s.warnings = d.warnings;
      targetConfig.nodes = mergeSubscriptionNodes(
        state.project.subscriptions,
        resolvedClient,
        targetConfig.nodes,
      );
    }
    state.editedSources.add(resolvedClient);
    if (shouldClose) closeModal();
    save({ immediatePersist: true });
    toast(`已保存 ${d.nodes.length} 个节点。` + (d.warnings || []).join(" "));
  }

  async function exportNodes(index, targetClient = state.project.client) {
    const client = Object.hasOwn(CLIENTS, targetClient) ? targetClient : state.project.client;
    const file = nodeFileContent(client, { index });
    if (!file.text.trim() || (file.mode === "inline" && !file.localCount)) {
      throw Error("尚无节点或远程订阅，请先添加订阅或导入节点文件。");
    }
    download(
      "nodes-" + client + "." + CLIENTS[client].ext,
      file.text,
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
    manualNodes,
    getManualImportDraft,
    clearClientManualText,
    nodesText,
    nodeFileContent,
    refreshSources,
    saveSource,
    deleteSource,
    saveNodesFromEditor,
    exportNodes,
    syncSubscriptionNodes,
  };
}
