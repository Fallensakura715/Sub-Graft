import { markRaw, toRaw } from "vue";
import { resolveLocale, tx } from "../../shared/i18n.js";
import {
  CLIENTS,
  SUBSCRIPTION_MANUAL_ID,
  SUBSCRIPTION_NAME_LIMIT,
  applyNodeOrder,
  excludesSubscriptionNodes,
  hasSensitiveText,
  isSingboxClient,
  nodeSubscriptionIds,
  uid,
  usesRemoteSubscriptions,
} from "../../shared/model.js";
import { clashNodeNameMode } from "../../shared/model/clash-node-names.js";
import { formatNodeFile, mergeNodes, parseNodes } from "../../shared/compiler.js";
import { manualNodeAdditions, singboxFileWriter } from "../../shared/compiler/nodes.js";
import { resolveApiBase } from "../../utils/api.js";
import { download } from "../../utils/backup.js";

export const MAX_IMPORTED_NODES = 4000;

export function checkManualLimit(count, tr) {
  if (count > MAX_IMPORTED_NODES) {
    throw Error(tr(
      `手动节点不能超过 ${MAX_IMPORTED_NODES} 个。`,
      `Manual nodes cannot exceed ${MAX_IMPORTED_NODES}.`,
    ));
  }
}

function stripNodeMeta(node) {
  const raw = toRaw(node);
  if (!raw || typeof raw !== "object") return raw;
  const { _subId, _subIds, ...rest } = raw;
  return rest;
}

function clonePlainValue(value) {
  const raw = toRaw(value);
  if (!raw || typeof raw !== "object") return raw;
  if (typeof raw.toJSON === "function") return clonePlainValue(raw.toJSON());
  if (Array.isArray(raw)) {
    const out = new Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      const item = raw[i];
      out[i] =
        item === undefined || typeof item === "function" || typeof item === "symbol"
          ? null
          : clonePlainValue(item);
    }
    return out;
  }
  const out = {};
  for (const k in raw) {
    if (!Object.hasOwn(raw, k)) continue;
    const val = raw[k];
    if (val === undefined || typeof val === "function" || typeof val === "symbol") continue;
    out[k] = clonePlainValue(val);
  }
  return out;
}

function stripAndCloneNode(raw) {
  if (!raw || typeof raw !== "object") return raw;
  if (typeof raw.toJSON === "function") return clonePlainValue(raw.toJSON());
  if (Array.isArray(raw)) return clonePlainValue(raw);
  const out = {};
  for (const k in raw) {
    if (!Object.hasOwn(raw, k) || k === "_subId" || k === "_subIds") continue;
    const val = raw[k];
    if (val === undefined || typeof val === "function" || typeof val === "symbol") continue;
    out[k] = clonePlainValue(val);
  }
  return out;
}

export function tagNodesWithSub(nodes, subId) {
  return markRaw(
    (toRaw(nodes) || []).map((n) => {
      const raw = toRaw(n);
      if (!raw || typeof raw !== "object") return raw;
      const existing = Array.isArray(raw._subIds)
        ? raw._subIds
        : raw._subId
          ? [raw._subId]
          : [];
      const ids = [...new Set([...existing, subId])];
      const { _subId, ...rest } = raw;
      return markRaw({ ...rest, _subIds: ids });
    }),
  );
}

// Keep provenance on the exact live array used by inlineNodeEntries. A different
// client's refresh can change shared source metadata without replacing this array.
// Only an explicit edit of these nodes may carry the same base revision forward;
// an unbound JSON copy or another client's metadata is never proof of freshness.
const provenance = Symbol("source snapshot");

export function snapshotNodes(nodes, id, meta) {
  const tagged = tagNodesWithSub(nodes, id);
  if (meta?.snapshotRevision) {
    const { snapshotRevision, updatedAt, info, updateInterval, edited } = meta;
    Object.defineProperty(tagged, provenance, { value: { snapshotRevision, updatedAt, info, updateInterval, edited } });
  }
  return tagged;
}

export function subscriptionSnapshot(source, client) {
  return toRaw(subscriptionNodes(source, client))?.[provenance];
}

export function setEditedSubscriptionNodes(source, client, nodes) {
  const base = subscriptionSnapshot(source, client);
  if (source.liveNodesByClient) {
    delete source.liveNodesByClient[client];
    if (!Object.keys(source.liveNodesByClient).length) delete source.liveNodesByClient;
  }
  (source.nodesByClient ??= {})[client] = snapshotNodes(nodes, source.id, { ...base, edited: true });
  (source.nodeCounts ??= {})[client] = nodes.length;
}

function sourceIds(node) {
  const raw = toRaw(node);
  return raw?._subIds?.length ? raw._subIds : raw?._subId ? [raw._subId] : [];
}

export function subscriptionNodes(source, client) {
  // Track map/slot replacement in Vue; only the potentially large array is raw.
  return toRaw(source?.liveNodesByClient?.[client] ?? source?.nodesByClient?.[client]);
}

export function inlineNodeEntries(subscriptions, client, existingNodes, manualLabel) {
  const manual = { id: SUBSCRIPTION_MANUAL_ID, name: manualLabel, nodes: [] };
  const sources = new Map();
  const uncached = new Map();
  for (const source of subscriptions || []) {
    const cached = subscriptionNodes(source, client);
    const entry = { id: source.id, name: source.name, nodes: cached ?? [] };
    sources.set(source.id, entry);
    if (cached == null) uncached.set(source.id, entry.nodes);
  }
  for (const node of toRaw(existingNodes) || []) {
    const ids = nodeSubscriptionIds(node);
    let known = false;
    for (const id of ids) {
      if (sources.has(id)) known = true;
      uncached.get(id)?.push(node);
    }
    if (!known || ids.includes(SUBSCRIPTION_MANUAL_ID)) manual.nodes.push(node);
  }
  return [manual, ...sources.values()];
}

export function filterManualNodes(nodes, subs = []) {
  const subIds = new Set((toRaw(subs) || []).map((s) => s.id));
  return (toRaw(nodes) || []).filter((node) => {
    const ids = sourceIds(node);
    return !ids.length || ids.includes(SUBSCRIPTION_MANUAL_ID) || ids.every((id) => !subIds.has(id));
  });
}

export function replaceManualNodes(subs, clientKey, currentNodes, nextManualNodes, nodeOrder) {
  const rawSubs = toRaw(subs) || [];
  const cachedIds = new Set(
    rawSubs
      .filter((sub) => Array.isArray(subscriptionNodes(sub, clientKey)))
      .map(({ id }) => id),
  );
  const validSubIds = new Set(rawSubs.map(({ id }) => id));
  const preservedUncached = [];
  for (const node of toRaw(currentNodes) || []) {
    const raw = toRaw(node);
    const remaining = sourceIds(raw).filter(
      (id) => id !== SUBSCRIPTION_MANUAL_ID && validSubIds.has(id) && !cachedIds.has(id),
    );
    if (remaining.length) {
      const { _subId, ...rest } = raw;
      preservedUncached.push(markRaw({ ...rest, _subIds: remaining }));
    }
  }
  return mergeSubscriptionNodes(
    rawSubs,
    clientKey,
    [...tagNodesWithSub(nextManualNodes.map(stripNodeMeta), SUBSCRIPTION_MANUAL_ID), ...preservedUncached],
    { keepUncached: true, nodeOrder },
  );
}

export function mergeSubscriptionNodes(
  subs,
  clientKey,
  existing = [],
  { keepUncached = false, invalidatedId, nodeOrder } = {},
) {
  const rawSubs = toRaw(subs) || [];
  const rawExisting = toRaw(existing) || [];
  const validSubIds = new Set(rawSubs.map(({ id }) => id));
  const cachedIds = keepUncached
    ? new Set(
        rawSubs
          .filter((sub) => Array.isArray(subscriptionNodes(sub, clientKey)))
          .map(({ id }) => id),
      )
    : null;
  const retained = [];
  for (const node of rawExisting) {
    const raw = toRaw(node);
    const ids = sourceIds(raw);
    if (!ids.length) {
      retained.push(raw);
      continue;
    }
    const keptIds = [];
    if (ids.includes(SUBSCRIPTION_MANUAL_ID)) {
      keptIds.push(SUBSCRIPTION_MANUAL_ID);
    }
    if (cachedIds) {
      for (const id of ids) {
        if (id !== SUBSCRIPTION_MANUAL_ID && id !== invalidatedId && validSubIds.has(id) && !cachedIds.has(id)) {
          keptIds.push(id);
        }
      }
    }
    if (keptIds.length) {
      const { _subId, ...rest } = raw;
      retained.push(
        raw && typeof raw === "object" && !Array.isArray(raw)
          ? markRaw({ ...rest, _subIds: keptIds })
          : raw,
      );
    }
  }
  const result = [];
  const buckets = new Map();
  const mergeSubIds = (target, ids) => {
    const prevIds = target._subIds;
    if (!prevIds || !prevIds.length) {
      target._subIds = [...new Set(ids)];
      return;
    }
    let changed = false;
    for (const id of ids) {
      if (!prevIds.includes(id)) {
        changed = true;
        break;
      }
    }
    if (changed) {
      target._subIds = [...new Set([...prevIds, ...ids])];
    }
  };
  for (const sub of [{ id: SUBSCRIPTION_MANUAL_ID, nodesByClient: { [clientKey]: retained } }, ...rawSubs]) {
    const list = toRaw(subscriptionNodes(sub, clientKey)) || [];
    for (const rawItem of list) {
      const raw = toRaw(rawItem);
      const isObj = Boolean(
        raw && typeof raw === "object" && !Array.isArray(raw) && typeof raw.toJSON !== "function",
      );
      const membership = sourceIds(raw);
      const ids = sub.id === SUBSCRIPTION_MANUAL_ID
        ? (membership.length ? membership : [SUBSCRIPTION_MANUAL_ID])
        : [sub.id];
      const primaryKey = isObj
        ? (typeof raw._native === "string"
            ? "N:" + raw._native
            : typeof raw.name === "string"
              ? "n:" + raw.name
              : typeof raw.tag === "string"
                ? "t:" + raw.tag
                : "")
        : "";
      const bucket = buckets.get(primaryKey);
      if (!bucket && primaryKey !== "") {
        const cloned = stripAndCloneNode(raw);
        cloned._subIds = [...new Set(ids)];
        const entry = markRaw(cloned);
        buckets.set(primaryKey, { node: entry, fp: null });
        result.push(entry);
        continue;
      }
      const clean = stripAndCloneNode(raw);
      const fp = JSON.stringify(clean);
      if (!bucket) {
        const entry = isObj ? markRaw({ ...clean, _subIds: [...new Set(ids)] }) : clean;
        buckets.set(primaryKey, new Map([[fp, entry]]));
        result.push(entry);
      } else if (bucket instanceof Map) {
        const prev = bucket.get(fp);
        if (prev) {
          if (isObj) mergeSubIds(prev, ids);
        } else {
          const entry = isObj ? markRaw({ ...clean, _subIds: [...new Set(ids)] }) : clean;
          bucket.set(fp, entry);
          result.push(entry);
        }
      } else {
        if (bucket.fp === null) {
          const { _subIds: _ignored, ...rest } = bucket.node;
          bucket.fp = JSON.stringify(rest);
        }
        if (bucket.fp === fp) {
          mergeSubIds(bucket.node, ids);
        } else {
          const map = new Map([[bucket.fp, bucket.node]]);
          const entry = isObj ? markRaw({ ...clean, _subIds: [...new Set(ids)] }) : clean;
          map.set(fp, entry);
          buckets.set(primaryKey, map);
          result.push(entry);
        }
      }
    }
  }
  return clientKey === "xray" && Array.isArray(nodeOrder) && nodeOrder.length
    ? applyNodeOrder(result, nodeOrder)
    : result;
}

export function hydratePublishedSources(sources, client) {
  return (toRaw(sources) || []).map(({ nodes, ...source }) => {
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
  locale,
  t,
  api,
  save,
  endEditGroup,
  rememberSubCache,
  toast,
  closeModal,
  backendApi,
  backendInfo,
  requiredSiteKey,
  getChallenge,
}) {
  const currentLocale = () => locale?.value ?? resolveLocale(state?.project?.preferences?.locale);
  const tr = (zh, en) => (t ? t(zh, en) : tx(zh, en, currentLocale()));
  // Per-subscription in-flight deduplication shared by ensureSubscriptionNodes and refreshSources
  const inFlightSources = new Map();
  // Remembers backends where 7-client allClients conversion hit Workers Free CPU limits (Error 1102)
  const singleClientBackends = new Set();
  // Remembers backends where multi-source batches hit Workers Free CPU limits (Error 1102)
  const singleSourceBackends = new Set();
  const FALLBACK_SOURCE_CONCURRENCY = 3;
  const requestApi = (path, data, base) =>
    backendApi
      ? backendApi(path, data, undefined, base)
      : api(path, data, { base, locale: currentLocale() });
  const sourceFlightKey = (base, id, url, force = false, scope = "*") =>
    JSON.stringify([base || "", id, url, Boolean(force), scope]);

  function hasUncachedSubscriptionSources(client = state.project.client) {
    return state.project.subscriptions.some(
      (source) => source.url && !Array.isArray(subscriptionNodes(source, client)),
    );
  }

  function hasEmbeddedSubscriptionNodes(client = state.project.client) {
    const config = state.project.clients[client];
    if (!config || usesRemoteSubscriptions(client, config) || excludesSubscriptionNodes(client, config)) {
      return false;
    }
    const subs = state.project.subscriptions || [];
    if (subs.some((sub) => Boolean(sub?.url) || (subscriptionNodes(sub, client)?.length || 0) > 0)) {
      return true;
    }
    const subIds = new Set(subs.map((sub) => sub.id));
    return (toRaw(config.nodes) || []).some((node) =>
      nodeSubscriptionIds(node).some((id) => subIds.has(id)),
    );
  }

  function applySourceEntries(project, key, list, response) {
    const notices = [];
    const touchedClients = new Set();
    const byId = new Map((response.entries || []).map((entry) => [entry.id, entry]));
    let updatedAny = false;
    for (const request of list) {
      const source = project.subscriptions.find(({ id, url }) => id === request.id && url === request.url);
      if (!source) continue;
      const result = byId.get(source.id);
      const hasConversions =
        result?.conversions &&
        typeof result.conversions === "object" &&
        Object.keys(result.conversions).length > 0;
      if (!result || (!hasConversions && result.error)) {
        notices.push(
          tr(
            `${source.name}：${result?.error || "请先填写订阅链接"}`,
            `${source.name}: ${result?.error || "Please enter a subscription URL first"}`,
          ),
        );
        continue;
      }
      const hasLiveCache = Array.isArray(subscriptionNodes(source, key)) && (source.info != null || !result.info);
      if (hasLiveCache && result.updatedAt && Date.parse(source.updatedAt) > Date.parse(result.updatedAt)) continue;
      const warnings = [];
      const clientMap = hasConversions ? result.conversions : { [key]: result };
      for (const [client, converted] of Object.entries(clientMap)) {
        if (!Object.hasOwn(CLIENTS, client)) continue;
        if (Array.isArray(converted?.nodes) && !converted.error) {
          (source.liveNodesByClient ??= {})[client] = snapshotNodes(converted.nodes, source.id, result);
          (source.nodeCounts ??= {})[client] = converted.nodes.length;
          touchedClients.add(client);
          for (const warning of converted.warnings || []) {
            if (client === key) warnings.push(warning);
          }
        } else if (client === key && converted?.error) {
          warnings.push(converted.error);
        }
      }
      source.updatedAt = result.updatedAt || new Date().toISOString();
      source.info = result.info;
      source.warnings = warnings;
      rememberSubCache?.(source);
      updatedAny = true;
      for (const warning of warnings) {
        notices.push(tr(`${source.name}：${warning}`, `${source.name}: ${warning}`));
      }
    }
    for (const client of touchedClients) {
      const config = project.clients[client];
      config.nodes = mergeSubscriptionNodes(project.subscriptions, client, config.nodes, {
        keepUncached: true,
        nodeOrder: config.nodeOrder,
      });
    }
    project.clients[key].nodeWarnings = notices;
    if (updatedAny || touchedClients.size) state.configRevision++;
    return { notices, touchedClients };
  }

  function hasActiveFlightForSourceId(sourceId) {
    for (const entry of inFlightSources.values()) {
      if (entry.sourceId === sourceId) return true;
    }
    return false;
  }

  async function fetchSourcesShared({
    project,
    key,
    base,
    list,
    force = false,
    silent = false,
    allClients = true,
  }) {
    const withUrl = list.filter((source) => Boolean(source?.url));
    if (!withUrl.length) return { fetched: 0, notices: [], skipped: false };

    const backendKey = resolveApiBase(base);
    const useAllClients = Boolean(allClients) && !singleClientBackends.has(backendKey);
    const splitSources = !useAllClients && singleSourceBackends.has(backendKey);
    const scope = useAllClients ? "*" : key;

    const reused = [];
    const toFetch = [];
    for (const source of withUrl) {
      const existingForce =
        inFlightSources.get(sourceFlightKey(base, source.id, source.url, true, "*")) ||
        (!useAllClients ? inFlightSources.get(sourceFlightKey(base, source.id, source.url, true, key)) : undefined);
      const existing =
        existingForce ||
        (!force
          ? inFlightSources.get(sourceFlightKey(base, source.id, source.url, false, "*")) ||
            (!useAllClients ? inFlightSources.get(sourceFlightKey(base, source.id, source.url, false, key)) : undefined)
          : undefined);
      if (existing && (!force || existing.force)) {
        reused.push({ source, entry: existing });
      } else {
        toFetch.push(source);
      }
    }

    let batchTask = null;
    if (toFetch.length) {
      const flightKeys = toFetch.map((source) => ({
        sourceId: source.id,
        fKey: sourceFlightKey(base, source.id, source.url, force, scope),
      }));
      batchTask = (async () => {
        try {
          let challenge;
          if (silent) {
            const info = backendInfo ? await backendInfo(base).catch(() => null) : null;
            if (requiredSiteKey && info && requiredSiteKey(info, base)) {
              return { fetched: 0, notices: [], skipped: true };
            }
          } else {
            challenge = await getChallenge(base);
          }
          const sources = toFetch.map(({ id, name, url }) => ({ id, name, url }));
          const corsOrCpuHint = () => Error(
            tr(
              "自定义后端请求被 CORS 拦截或中断：请检查后端环境变量 SUBGRAFT_ALLOWED_ORIGINS 是否包含当前站点域名（或 *）；若使用 Cloudflare Workers 免费版，大型订阅解析也可能触发 10ms CPU 限制。",
              "Custom backend request failed (CORS or aborted): verify SUBGRAFT_ALLOWED_ORIGINS includes this site origin (or *). On Cloudflare Workers Free plan, very large subscriptions can also hit the 10ms CPU limit.",
            ),
          );
          const fetchSingle = async (source, { withChallenge = false } = {}) => {
            try {
              const single = await requestApi(
                "/api/source",
                {
                  client: key,
                  sources: [source],
                  force: Boolean(force),
                  ...(withChallenge && challenge ? { challenge } : {}),
                },
                base,
              );
              return Array.isArray(single?.entries) ? single.entries : [];
            } catch (fallbackError) {
              if (fallbackError?.status) throw fallbackError;
              if (base && fallbackError instanceof TypeError) {
                throw corsOrCpuHint();
              }
              throw fallbackError;
            }
          };
          const fetchSourcesIndividually = async (items, { withChallenge = false } = {}) => {
            const firstEntries = await fetchSingle(items[0], { withChallenge });
            if (state.project !== project || project.backend !== base) {
              return null;
            }
            const rest = items.slice(1);
            if (!rest.length) {
              return { entries: firstEntries };
            }
            const restGroups = new Array(rest.length);
            let cursor = 0;
            const workerCount = Math.min(FALLBACK_SOURCE_CONCURRENCY, rest.length);
            await Promise.all(
              Array.from({ length: workerCount }, async () => {
                while (cursor < rest.length) {
                  const idx = cursor++;
                  const source = rest[idx];
                  try {
                    restGroups[idx] = await fetchSingle(source);
                  } catch (error) {
                    restGroups[idx] = [
                      {
                        id: source.id,
                        error: error?.message || tr("订阅获取失败", "Failed to fetch subscription"),
                      },
                    ];
                  }
                }
              }),
            );
            if (state.project !== project || project.backend !== base) {
              return null;
            }
            return { entries: [...firstEntries, ...restGroups.flat()] };
          };
          let response;
          if (splitSources && sources.length > 1) {
            response = await fetchSourcesIndividually(sources, { withChallenge: true });
            if (!response) {
              return { fetched: 0, notices: [], skipped: false };
            }
          } else {
            try {
              response = await requestApi(
                "/api/source",
                useAllClients
                  ? { client: key, allClients: true, compact: true, sources, force, challenge }
                  : { client: key, sources, force, challenge },
                base,
              );
            } catch (error) {
              const isTransportFailure = error instanceof TypeError && !error.status;
              if (
                !isTransportFailure ||
                challenge ||
                state.project !== project ||
                project.backend !== base
              ) {
                throw error;
              }
              if (!useAllClients && sources.length <= 1) {
                if (base) throw corsOrCpuHint();
                throw error;
              }
              // On cross-origin Cloudflare Workers Free plan, multi-client allClients conversion
              // (or multi-source batches) for large subscriptions can exceed the 10ms CPU limit
              // (Error 1102), causing Cloudflare to return 503 without CORS headers (surfaced as
              // a fetch TypeError). Probe the first source in active-client mode, then fetch
              // remaining sources with bounded concurrency while preserving the caller's `force`
              // flag so manual refreshes never silently hit the 24-hour snapshot cache.
              response = await fetchSourcesIndividually(sources);
              if (!response) {
                return { fetched: 0, notices: [], skipped: false };
              }
              if (useAllClients) {
                singleClientBackends.add(backendKey);
              } else if (sources.length > 1) {
                singleSourceBackends.add(backendKey);
              }
            }
          }
          if (state.project !== project || project.backend !== base) {
            return { fetched: 0, notices: [], skipped: false };
          }
          const { notices } = applySourceEntries(project, key, toFetch, response);
          return { fetched: toFetch.length, notices, skipped: false };
        } finally {
          for (const { sourceId, fKey } of flightKeys) {
            if (inFlightSources.get(fKey)?.promise === batchTask) {
              inFlightSources.delete(fKey);
            }
            if (!hasActiveFlightForSourceId(sourceId)) {
              state.refreshingSourceIds.delete(sourceId);
            }
          }
        }
      })();
      for (const { sourceId, fKey } of flightKeys) {
        inFlightSources.set(fKey, { promise: batchTask, silent, force: Boolean(force), sourceId });
        state.refreshingSourceIds.add(sourceId);
      }
    }

    const uniqueReused = [...new Set(reused.map(({ entry }) => entry.promise))];
    const tasks = [...uniqueReused, ...(batchTask ? [batchTask] : [])];
    const settled = await Promise.allSettled(tasks);

    let fetched = 0;
    let skipped = false;
    const notices = [];
    const skippedReusedSources = [];

    for (let i = 0; i < tasks.length; i++) {
      const outcome = settled[i];
      if (outcome.status === "rejected") {
        if (!silent) throw outcome.reason;
        notices.push(outcome.reason?.message || tr("订阅获取失败", "Failed to fetch subscription"));
        continue;
      }
      const value = outcome.value;
      if (!value) continue;
      if (value.skipped) {
        if (!silent && tasks[i] !== batchTask) {
          for (const { source, entry } of reused) {
            if (entry.promise === tasks[i]) skippedReusedSources.push(source);
          }
        } else {
          skipped = true;
        }
      } else {
        fetched += value.fetched || 0;
        if (value.notices?.length) notices.push(...value.notices);
      }
    }

    if (skippedReusedSources.length && state.project === project && project.backend === base) {
      const retried = await fetchSourcesShared({
        project,
        key,
        base,
        list: skippedReusedSources,
        force,
        silent: false,
      });
      fetched += retried.fetched;
      notices.push(...retried.notices);
    }

    return { fetched, notices, skipped };
  }

  function manualNodes(client = state.project.client) {
    return filterManualNodes(
      state.project.clients[client]?.nodes || [],
      state.project.subscriptions || [],
    );
  }

  function mergedInlineNodes(client = state.project.client) {
    const config = state.project.clients[client];
    if (!config) return [];
    const entries = inlineNodeEntries(state.project.subscriptions, client, config.nodes, tr("手工节点", "Manual Nodes"));
    const reserved = ["DIRECT", "REJECT", ...(config.groups || []).map(({ name }) => name)];
    const merged = mergeNodes(client, entries, reserved, config);
    return client === "xray" && Array.isArray(config.nodeOrder) && config.nodeOrder.length
      ? applyNodeOrder(merged, config.nodeOrder)
      : merged;
  }

  function nodeFileContent(client = state.project.client, { index, editing = false, manualOnly = false } = {}) {
    if (!Object.hasOwn(CLIENTS, client)) throw Error(tr("未知客户端", "Unknown client"));
    const config = state.project.clients[client];
    const subs = state.project.subscriptions || [];
    const hasIndex = index !== undefined && index !== null;
    if (manualOnly && !hasIndex) {
      const nodes = manualNodes(client);
      const inline = { ...config, inlineNodes: true, excludeSubscriptionNodes: false };
      const file = formatNodeFile(client, inline, [], { nodes });
      return { ...file, mode: "manual", text: nodes.length ? file.text : "" };
    }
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
    const subscription = hasIndex ? subs[index] : null;
    const subId = subscription?.id;
    const configured = client === "clash" && subId && config?.remoteProviders &&
      Object.hasOwn(config.remoteProviders, subId) ? config.remoteProviders[subId] : undefined;
    // Single-source edits are saved back as input, never as decorated output.
    // This also preserves literal names that happen to start with the prefix.
    const decorate = configured?.enabled !== false && clashNodeNameMode(configured) !== "off";
    let inlineList;
    if (hasIndex) {
      inlineList = decorate && !editing
        ? mergedInlineNodes(client).filter((node) => nodeSubscriptionIds(node).includes(subId))
        : subscriptionNodes(subscription, client) || [];
    } else {
      try {
        inlineList = mergedInlineNodes(client);
      } catch (error) {
        // Allow repairs in the editor only. Never export a partial combined file.
        if (!editing) throw error;
        const nodes = hasEmbeddedSubscriptionNodes(client) ? [] : manualNodes(client);
        const raw = formatNodeFile(client, config, subs, { nodes });
        return { ...raw, text: nodes.length ? raw.text : "", mergeError: error.message };
      }
    }
    const file = formatNodeFile(client, config, subs, { index, nodes: inlineList });
    if (editing && decorate) file.originalNames = true;
    return file;
  }

  async function ensureSubscriptionNodes({
    client,
    force = false,
    silent = false,
    allClients = true,
  } = {}) {
    const project = state.project;
    const key = client && Object.hasOwn(CLIENTS, client) ? client : project.client;
    const base = project.backend;
    const list = project.subscriptions.filter(
      (source) => source.url && (force || !Array.isArray(subscriptionNodes(source, key))),
    );
    if (!list.length) return { fetched: 0, errors: [] };
    try {
      const result = await fetchSourcesShared({
        project,
        key,
        base,
        list,
        force,
        silent,
        allClients,
      });
      if (state.project !== project || project.backend !== base) {
        return { fetched: 0, errors: [] };
      }
      if (result.skipped) {
        return { fetched: 0, errors: [], skipped: true };
      }
      if (result.fetched > 0) save({ prefsOnly: true, background: true });
      return { fetched: result.fetched, errors: result.notices };
    } catch (error) {
      if (silent) return { fetched: 0, errors: [error.message] };
      throw error;
    }
  }

  async function refreshSources(index) {
    const list = index === undefined ? [...state.project.subscriptions] : [state.project.subscriptions[index]].filter(Boolean);
    if (!list.length) throw Error(tr("请先添加订阅链接。", "Please add a subscription link first."));
    const key = state.project.client;
    const project = state.project;
    const base = project.backend;
    const withoutUrl = list.filter((source) => !source.url);
    const withUrl = list.filter((source) => Boolean(source.url));
    if (index === undefined) state.refreshingAll = true;
    else state.refreshingSourceIds.add(list[0].id);
    try {
      const notices = [];
      for (const source of withoutUrl) {
        notices.push(tr(`${source.name}：请先填写订阅链接`, `${source.name}: Please enter a subscription URL first`));
      }
      if (withUrl.length) {
        const result = await fetchSourcesShared({
          project,
          key,
          base,
          list: withUrl,
          force: true,
          silent: false,
        });
        notices.push(...result.notices);
      }
      if (state.project !== project || project.backend !== base) return;
      if (withoutUrl.length && !withUrl.length) {
        project.clients[key].nodeWarnings = notices;
      }
      save({ immediatePersist: true, background: true });
      toast(
        notices.join(tr("；", "; ")) ||
          tr(
            `已更新 ${list.length} 个订阅，共 ${project.clients[key].nodes.length} 个节点。`,
            `Updated ${list.length} subscription(s), ${project.clients[key].nodes.length} node(s) total.`,
          ),
      );
    } finally {
      if (index === undefined) state.refreshingAll = false;
      else if (!hasActiveFlightForSourceId(list[0].id)) state.refreshingSourceIds.delete(list[0].id);
    }
  }

  function saveSource(index, { name, url: rawUrl, insertAt }) {
    const trimmedUrl = String(rawUrl || "").trim();
    let parsed;
    try {
      parsed = new URL(trimmedUrl);
    } catch {
      throw Error(tr("请填写有效的订阅链接。", "Please enter a valid subscription URL."));
    }
    if (!["http:", "https:"].includes(parsed.protocol))
      throw Error(tr("订阅链接需要使用 HTTP 或 HTTPS。", "Subscription URL must use HTTP or HTTPS."));
    const used = new Set(state.project.subscriptions.filter((_, i) => i !== index).map((source) => String(source.name || "").normalize("NFC").toLowerCase()));
    let label = String(name || "").trim().normalize("NFC");
    if (!label) {
      let n = state.project.subscriptions.length + 1;
      do { label = tr("订阅 ", "Subscription ") + n++; } while (used.has(label.toLowerCase()));
    }
    if (label.length > SUBSCRIPTION_NAME_LIMIT) throw Error(tr("订阅名称最多 80 个字符", "Subscription name can be at most 80 characters"));
    if (used.has(label.toLowerCase())) throw Error(tr("订阅名称不能重复", "Subscription names must be unique"));
    const entry = { id: uid(), name: label, url: trimmedUrl };
    if (index >= 0) {
      const prev = state.project.subscriptions[index];
      state.project.subscriptions[index] = {
        ...prev,
        ...entry,
        id: prev.id,
        ...(prev.url === trimmedUrl
          ? {}
          : { nodesByClient: {}, liveNodesByClient: {}, nodeCounts: {}, info: null, warnings: [], updatedAt: null }),
      };
      if (prev.url !== trimmedUrl) rebuildClientNodes(prev.id);
    } else if (Number.isInteger(insertAt)) {
      const pos = Math.max(0, Math.min(insertAt, state.project.subscriptions.length));
      state.project.subscriptions.splice(pos, 0, entry);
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
    if (removed?.url) rememberSubCache?.(removed);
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

  function rebuildClientNodes(invalidatedId) {
    for (const [client, config] of Object.entries(state.project.clients)) {
      config.nodes = mergeSubscriptionNodes(state.project.subscriptions, client, config.nodes, {
        keepUncached: true,
        invalidatedId,
        nodeOrder: config.nodeOrder,
      });
    }
  }

  async function importManualNodes(text, inputFormat = "uri") {
    if (typeof text !== "string" || !text.trim()) {
      throw Error(tr("请粘贴节点内容。", "Paste node contents first."));
    }
    const project = state.project;
    const { client, backend, publicationScope } = project;
    const result = await requestApi(
      "/api/parse-nodes",
      { client, text, inputFormat, allClients: true, compact: true },
      backend,
    );
    if (state.project !== project || project.backend !== backend || project.publicationScope !== publicationScope) {
      return false;
    }

    // Stage all outputs before mutating the project. Neither a skipped client
    // nor a duplicate-only batch should dirty history or publication state.
    const conversions = result.conversions ?? { [client]: result };
    const updates = new Map();
    let importedCount = 0;
    let failure;
    const clients = Object.keys(CLIENTS).map((id) => {
      const config = project.clients[id];
      const converted = conversions[id];
      const warnings = Array.isArray(converted?.warnings)
        ? converted.warnings.filter((w) => typeof w === "string" && w.length <= 512 &&
          !w.includes("://") && !hasSensitiveText(w) && !w.includes(text.trim())).slice(0, 32)
        : [];
      const row = { id, added: 0, duplicates: 0, error: "", warnings };
      if (!config || converted?.error || !Array.isArray(converted?.nodes) || !converted.nodes.length) {
        row.error = converted?.error || tr("没有可转换的节点", "No compatible nodes");
        return row;
      }
      try {
        const manual = manualNodes(id);
        const additions = manualNodeAdditions(id, toRaw(config), manual, converted.nodes);
        if (additions.length) {
          checkManualLimit(manual.length + additions.length, tr);
          const nodes = replaceManualNodes(
            project.subscriptions, id, config.nodes, [...manual, ...additions], config.nodeOrder,
          );
          updates.set(id, { nodes, warnings });
        }
        importedCount = Math.max(importedCount, converted.nodes.length);
        row.added = additions.length;
        row.duplicates = converted.nodes.length - additions.length;
      } catch (error) {
        row.error = error.message;
        failure ??= error;
      }
      return row;
    });
    if (!importedCount) throw failure || Error(tr("没有解析到有效节点。", "No valid nodes were parsed."));
    if (updates.size) {
      endEditGroup?.();
      for (const [id, { nodes, warnings }] of updates) {
        const config = project.clients[id];
        config.nodes = nodes;
        if (warnings.length) config.nodeWarnings = [...new Set([...(config.nodeWarnings || []), ...warnings])];
        state.editedSources.add(id);
      }
      save({ immediatePersist: true });
    }
    const lineCount = inputFormat === "uri"
      ? text.split(/\r?\n/).filter((line) => !/^\s*(?:$|#|;|\/\/)/.test(line)).length
      : 0;
    const parsedCount = Math.max(result.importedCount || 0, ...Object.keys(CLIENTS)
      .map((id) => conversions[id]?.nodes?.length || 0));
    const unrecognizedLines = Math.max(0, lineCount - parsedCount);
    return { clients, importedCount, unrecognizedLines };
  }

  async function saveNodesFromEditor(
    text,
    index,
    { closeModal: shouldClose = true, manualOnly = false, inputFormat, client: targetClient } = {},
  ) {
    const project = state.project;
    const base = project.backend;
    const hasIndex = index !== undefined && index !== null;
    const resolvedClient = targetClient ?? project.client;
    if (!Object.hasOwn(CLIENTS, resolvedClient)) throw Error(tr("未知客户端", "Unknown client"));
    if (manualOnly && hasIndex) throw Error(tr("手动节点不能写入订阅。", "Manual nodes cannot be saved to a subscription."));
    const targetConfig = project.clients[resolvedClient];
    const editingManual = manualOnly && !hasIndex;
    if (!editingManual && usesRemoteSubscriptions(resolvedClient, targetConfig)) {
      throw Error(tr("当前客户端处于远程订阅模式，节点文件为只读预览。", "This client uses remote subscriptions; its node file is read-only."));
    }
    if (!manualOnly && !hasIndex && hasEmbeddedSubscriptionNodes(resolvedClient)) {
      throw Error(
        tr(
          "汇总节点文件包含订阅来源节点，为只读预览；请编辑单个订阅或切换到「手动节点」。",
          "The combined node file includes subscription nodes and is read-only. Edit an individual subscription or switch to Manual Nodes.",
        ),
      );
    }
    const targetSource = hasIndex ? state.project.subscriptions[index] : null;
    const sourceId = targetSource?.id;
    const sourceUrl = targetSource?.url;
    const originalNodes = subscriptionNodes(targetSource, resolvedClient);
    if (hasIndex && !sourceId) {
      throw Error(tr("订阅不存在", "Subscription not found"));
    }
    if (!String(text || "").trim()) {
      if (!hasIndex) {
        targetConfig.nodes = replaceManualNodes(
          state.project.subscriptions,
          resolvedClient,
          targetConfig.nodes,
          [],
          targetConfig.nodeOrder,
        );
        if (!targetConfig.nodes.length) delete targetConfig.nodeOrder;
        if (!editingManual) targetConfig.nodeWarnings = [];
      } else {
        const s = state.project.subscriptions.find((sub) => sub.id === sourceId);
        if (!s) return false;
        if (s.url) rememberSubCache?.(s);
        setEditedSubscriptionNodes(s, resolvedClient, []);
        s.warnings = [];
        targetConfig.nodes = mergeSubscriptionNodes(
          state.project.subscriptions,
          resolvedClient,
          targetConfig.nodes,
          { keepUncached: true, nodeOrder: targetConfig.nodeOrder },
        );
        if (!targetConfig.nodes.length) delete targetConfig.nodeOrder;
      }
      state.editedSources.add(resolvedClient);
      if (shouldClose) closeModal();
      save({ immediatePersist: true, editedClient: resolvedClient });
      toast(tr("已清空节点。", "Cleared nodes."));
      return;
    }

    // Prefer pure local native parsing for single-client view edits (0 network requests)
    let d = null;
    if (!inputFormat || editingManual) {
      try {
        const parsed = parseNodes(text, resolvedClient);
        if (Array.isArray(parsed) && parsed.length) {
          d = { nodes: parsed, warnings: [] };
        }
      } catch (error) {
        if (editingManual) throw error;
        // Fall back to backend /api/parse-nodes when input is URI list, Base64, or cross-format
      }
    }
    if (!d) {
      const before = targetConfig.nodes;
      d = await requestApi(
        "/api/parse-nodes",
        {
          client: resolvedClient,
          text,
          ...(inputFormat ? { inputFormat } : {}),
        },
        base,
      );
      if (state.project !== project || state.project.backend !== base) return false;
      if (!hasIndex && (project.clients[resolvedClient] !== targetConfig || targetConfig.nodes !== before ||
        usesRemoteSubscriptions(resolvedClient, targetConfig) || hasEmbeddedSubscriptionNodes(resolvedClient))) {
        throw Error(tr("节点已变化，请重新打开节点文件。", "Nodes changed. Reopen the node file."));
      }
    }

    const currentTarget = state.project.clients[resolvedClient];
    if (!hasIndex) {
      checkManualLimit(d.nodes.length, tr);
      // A converted Clash DIRECT is displayed as this preset's direct tag.
      // Keep the symbolic binding when an edit did not change that detour.
      if (isSingboxClient(resolvedClient)) {
        const previous = manualNodes(resolvedClient);
        const write = singboxFileWriter(currentTarget, previous);
        const automatic = new Map(previous.filter((n) => n._clashDirect)
          .map((n) => [n.tag, write(n).detour]));
        for (const node of d.nodes) {
          if (node.detour && node.detour === automatic.get(node.tag)) {
            node.detour = "DIRECT";
            node._clashDirect = true;
          }
        }
      }
      currentTarget.nodes = replaceManualNodes(
        state.project.subscriptions,
        resolvedClient,
        currentTarget.nodes,
        d.nodes,
        currentTarget.nodeOrder,
      );
      if (!editingManual) currentTarget.nodeWarnings = d.warnings || [];
    } else {
      const s = state.project.subscriptions.find((sub) => sub.id === sourceId);
      if (!s) return false;
      if (sourceUrl !== s.url || subscriptionNodes(s, resolvedClient) !== originalNodes) {
        throw Error(tr("订阅节点已变化，请重新打开节点文件。", "Subscription nodes changed. Reopen the node file."));
      }
      if (s.url) rememberSubCache?.(s);
      setEditedSubscriptionNodes(s, resolvedClient, d.nodes);
      s.warnings = d.warnings || [];
      currentTarget.nodes = mergeSubscriptionNodes(
        state.project.subscriptions,
        resolvedClient,
        currentTarget.nodes,
        { keepUncached: true, nodeOrder: currentTarget.nodeOrder },
      );
    }
    state.editedSources.add(resolvedClient);
    if (shouldClose) closeModal();
    save({ immediatePersist: true, editedClient: resolvedClient });
    const warningText = (d.warnings || []).join(" ");
    const warningSuffix = warningText ? (currentLocale() === "en" ? " " + warningText : warningText) : "";
    toast(tr(`已保存 ${d.nodes.length} 个节点。`, `Saved ${d.nodes.length} node(s).`) + warningSuffix);
  }

  async function exportNodes(index, targetClient = state.project.client, { manualOnly = false } = {}) {
    const client = Object.hasOwn(CLIENTS, targetClient) ? targetClient : state.project.client;
    const file = nodeFileContent(client, { index, manualOnly });
    if (!file.text.trim() || (file.mode === "inline" && !file.localCount)) {
      throw Error(tr("尚无节点或远程订阅，请先添加订阅或导入节点文件。", "No nodes or remote subscriptions yet. Add a subscription or import a node file first."));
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
          { keepUncached: true, nodeOrder: state.project.clients[clientKey].nodeOrder },
        );
      }
    }
    state.configRevision++;
  }

  return {
    hasUncachedSubscriptionSources,
    hasEmbeddedSubscriptionNodes,
    ensureSubscriptionNodes,
    manualNodes,
    importManualNodes,
    nodeFileContent,
    refreshSources,
    saveSource,
    deleteSource,
    saveNodesFromEditor,
    exportNodes,
    syncSubscriptionNodes,
  };
}
