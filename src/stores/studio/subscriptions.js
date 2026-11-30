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

function tagNodesWithSub(nodes, subId) {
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

function mergeSubscriptionNodes(subs, clientKey, existing = []) {
  const byContent = new Map();
  const manual = existing.filter((node) => !node._subId && !node._subIds?.length || node._subIds?.includes(SUBSCRIPTION_MANUAL_ID));
  for (const sub of [{ id: SUBSCRIPTION_MANUAL_ID, nodesByClient: { [clientKey]: manual } }, ...subs]) {
    const list = sub.nodesByClient?.[clientKey] || [];
    for (const raw of list) {
      const clean = stripNodeMeta(raw);
      const fp = JSON.stringify(clean);
      const ids =
        Array.isArray(raw?._subIds) && raw._subIds.length
          ? raw._subIds
          : sub.id
            ? [sub.id]
            : [SUBSCRIPTION_MANUAL_ID];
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

export function createSubscriptionController({
  state,
  cfg,
  api,
  save,
  toast,
  closeModal,
  backendApi,
  getChallenge,
}) {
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

  async function refreshSources(index) {
    const list =
      index === undefined
        ? state.project.subscriptions.map((s, i) => [s, i])
        : [[state.project.subscriptions[index], index]];
    if (!list.length) throw Error("请先添加订阅链接。");
    const key = state.project.client;
    const failureSlots = new Array(list.length).fill(null);
    if (index === undefined) state.refreshingAll = true;
    else state.refreshingSourceIds.add(list[0][0].id);
    try {
      const sources = list.map(([{ id, name, url, remote }]) => ({ id, name, url, remote })).filter((source) => source.url);
      const challenge = sources.length ? await getChallenge() : undefined;
      const response = sources.length ? await backendApi("/api/source", { client: key, sources, challenge }) : { entries: [] };
      for (const [[source], slot] of list.map((entry, i) => [entry, i])) {
        const result = response.entries.find(({ id }) => id === source.id);
        if (!source.url || !result || result.error) {
          failureSlots[slot] = source.name + "：" + (result?.error || "请先填写订阅链接");
          continue;
        }
        source.nodesByClient ??= {};
        source.nodesByClient[key] = tagNodesWithSub(result.nodes, source.id);
        source.nodeCounts ??= {};
        source.nodeCounts[key] = result.nodes.length || undefined;
        source.updatedAt = new Date().toISOString();
        source.info = result.info;
        source.warnings = result.warnings;
      }
      const failures = failureSlots.filter(Boolean);
      const merged = mergeSubscriptionNodes(state.project.subscriptions, key, state.project.clients[key].nodes);
      state.project.clients[key].nodes = merged;
      state.project.clients[key].nodeWarnings = failures;
      save({ immediatePersist: true });
      toast(
        failures.length
          ? failures.join("；")
          : `已更新 ${list.length} 个订阅，共 ${merged.length} 个节点。`,
      );
    } finally {
      if (index === undefined) state.refreshingAll = false;
      else state.refreshingSourceIds.delete(list[0][0].id);
    }
  }

  function saveSource(index, { name, url: rawUrl, remote }) {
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
    const entry = { id: uid(), name: label, url: trimmedUrl, remote: Boolean(remote) };
    if (index >= 0) {
      const prev = state.project.subscriptions[index];
      state.project.subscriptions[index] = {
        ...prev,
        ...entry,
        id: prev.id,
        ...(prev.url === trimmedUrl
          ? {}
          : { nodesByClient: {}, nodeCounts: {}, info: null, updatedAt: null }),
      };
      cfg.value.nodes = mergeSubscriptionNodes(
        state.project.subscriptions,
        state.project.client,
        cfg.value.nodes,
      );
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
    cfg.value.nodes = mergeSubscriptionNodes(
      state.project.subscriptions,
      state.project.client,
      cfg.value.nodes,
    );
    save({ immediatePersist: true });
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
      (s.nodesByClient ??= {})[state.project.client] = tagNodesWithSub(
        d.nodes,
        s.id,
      );
      (s.nodeCounts ??= {})[state.project.client] = d.nodes.length;
      cfg.value.nodes = mergeSubscriptionNodes(
        state.project.subscriptions,
        state.project.client,
        cfg.value.nodes,
      );
    }
    state.editedSources.add(state.project.client);
    if (shouldClose) closeModal();
    save({ immediatePersist: true });
    toast(`已保存 ${d.nodes.length} 个节点。`);
  }

  async function exportNodes(index) {
    const nodes =
      index === undefined || index === null
        ? cfg.value.nodes
        : state.project.subscriptions[index]?.nodesByClient?.[
            state.project.client
          ] || [];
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
          (sub) => sub.nodesByClient?.[clientKey]?.length,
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
    nodesText,
    refreshSources,
    saveSource,
    deleteSource,
    saveNodesFromEditor,
    exportNodes,
    syncSubscriptionNodes,
  };
}
