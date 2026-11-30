import {
  CLIENTS,
  SUBSCRIPTION_MANUAL_ID,
  clone,
  uid,
} from "../../shared/model.js";
import { download } from "../../utils/backup.js";
import { buildImportUrl } from "../../utils/conversion.js";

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

function mergeSubscriptionNodes(subs, clientKey) {
  const byContent = new Map();
  for (const sub of subs || []) {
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
  conversionUrl,
  api,
  save,
  toast,
  closeModal,
  updateConversionLink,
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
    const backend = state.project.backend;
    const failureSlots = new Array(list.length).fill(null);
    if (index === undefined) state.refreshingAll = true;
    else state.refreshingSourceIds.add(list[0][0].id);
    try {
      const concurrency = Math.min(4, list.length);
      let cursor = 0;
      const worker = async () => {
        while (cursor < list.length) {
          const slot = cursor++;
          const [s] = list[slot];
          try {
            if (!s.url) throw Error("请先填写订阅链接");
            const d = await api("/api/convert", {
              client: key,
              backend,
              urls: [s.url],
            });
            s.nodesByClient ??= {};
            s.nodesByClient[key] = tagNodesWithSub(d.nodes, s.id);
            s.nodeCounts ??= {};
            s.nodeCounts[key] = d.nodes.length;
            s.updatedAt = new Date().toISOString();
            s.info = d.subscriptionInfo?.[0] || null;
            s.warnings = d.warnings;
          } catch (error) {
            failureSlots[slot] = s.name + "：" + error.message;
          }
        }
      };
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      const failures = failureSlots.filter(Boolean);
      const merged = mergeSubscriptionNodes(state.project.subscriptions, key);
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
    const entry = {
      id: uid(),
      name:
        String(name || "").trim() ||
        "订阅 " + (state.project.subscriptions.length + 1),
      url: trimmedUrl,
    };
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
      );
    } else {
      state.project.subscriptions.push(entry);
    }
    closeModal();
    save({ immediatePersist: true });
    updateConversionLink(true);
  }

  function deleteSource(index) {
    state.project.subscriptions.splice(index, 1);
    cfg.value.nodes = mergeSubscriptionNodes(
      state.project.subscriptions,
      state.project.client,
    );
    save({ immediatePersist: true });
  }

  async function saveNodesFromEditor(text, index, { closeModal: shouldClose = true } = {}) {
    const d = await api("/api/parse-nodes", {
      client: state.project.client,
      text,
    });
    if (index === undefined || index === null) {
      cfg.value.nodes = tagNodesWithSub(d.nodes, SUBSCRIPTION_MANUAL_ID);
      if (!state.project.subscriptions.some((s) => s.url)) {
        cfg.value.backendDefault = false;
        cfg.value.templateId ||= "custom";
        if (cfg.value.templateId === "custom")
          cfg.value.templateName = "自定义配置";
      }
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
      );
    }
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

  async function copyConversionLink() {
    const url = conversionUrl.value;
    if (!url || state.linkPending) throw Error("请先添加订阅，等待链接生成。");
    await navigator.clipboard.writeText(url);
    toast("订阅链接已复制。");
  }

  async function importConversionLink() {
    const url = conversionUrl.value;
    if (!url) throw Error("请先生成订阅链接。");
    if (state.project.client === "xray") {
      const validSources = state.project.subscriptions.filter((s) => s.url);
      const result = await api("/api/conversion-preview", {
        client: "xray",
        config: clone(cfg.value),
        backend: state.project.backend,
        urls: validSources.map((s) => s.url),
        sources: validSources.map((s) => ({ id: s.id, url: s.url })),
      });
      if (result.errors?.length) throw Error(result.errors.join("；"));
      download("xray.json", result.text, "application/json");
    } else {
      location.href = buildImportUrl(
        url,
        state.project.client,
        state.project.name,
      );
    }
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
    copyConversionLink,
    importConversionLink,
    syncSubscriptionNodes,
  };
}
