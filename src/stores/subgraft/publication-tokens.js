import { computed, ref } from "vue";
import { CLIENTS } from "../../shared/model.js";
import { resolveApiBase } from "../../utils/api.js";

const registryKey = "subgraft-publications-v2";

const browserKey = "subgraft-browser-v2";
const pendingTokensKey = "subgraft-pending-tokens-v1";
export const validToken = (value) => typeof value === "string" && /^[A-Za-z0-9_-]{32}$/.test(value);

function load(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function persist(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function createToken() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_");
}

/**
 * @typedef {{saved:true} | {saved:false, reason:"storage"}} RegistryWrite
 * @typedef {"revoke"|"rotate"|"rotate-management"} TokenAction
 */

// Registry entries are replaced, never mutated in place. Keep unsaved changes
// in memory across storage events and merge unrelated writes from other tabs.
export function createTokenRegistry({ state, tr, toast }) {
  let pendingTokens = load(pendingTokensKey, {});
  const confirmed = new Map();
  let cachedBrowserToken = "";
  let cachedBrowserStorage = null;

  function headers(management) {
    let storage = null;
    try { storage = globalThis.localStorage ?? null; } catch {}
    if (storage !== cachedBrowserStorage || !validToken(cachedBrowserToken)) {
      cachedBrowserStorage = storage;
      const saved = load(browserKey, "");
      if (validToken(saved)) {
        cachedBrowserToken = saved;
      } else {
        cachedBrowserToken = createToken();
        persist(browserKey, cachedBrowserToken);
      }
    }
    return { "X-SubGraft-Browser": cachedBrowserToken, ...(management && { "X-SubGraft-Management": management }) };
  }

  // A lost response may require reusing the proposed token. Retire it only
  // after the acknowledged publication is durable, including on local retry.
  function prepareToken(key) {
    pendingTokens = { ...load(pendingTokensKey, pendingTokens) };
    if (!validToken(pendingTokens[key])) {
      pendingTokens[key] = createToken();
      persist(pendingTokensKey, pendingTokens);
    }
    return pendingTokens[key];
  }

  function retireTokens() {
    if (!confirmed.size) return;
    pendingTokens = { ...load(pendingTokensKey, pendingTokens) };
    for (const [key, token] of confirmed) {
      if (pendingTokens[key] === token) delete pendingTokens[key];
    }
    if (persist(pendingTokensKey, pendingTokens)) confirmed.clear();
  }

  function readRegistry() {
    try {
      // A non-browser store may run entirely in memory. A browser that
      // denies storage access must not look like an empty registry.
      if (typeof window === "undefined" && !("localStorage" in globalThis)) {
        return { memoryOnly: true };
      }
      const raw = localStorage.getItem(registryKey);
      const entries = raw === null ? {} : JSON.parse(raw);
      if (entries && typeof entries === "object" && !Array.isArray(entries)) {
        return { raw, entries };
      }
    } catch {
      // A failed read must not turn into a blind overwrite.
    }
    return {};
  }

  const initial = readRegistry();
  let lastRegistryRaw = initial.raw;
  const registry = ref(initial.entries || {});

  const dirtyKeys = ref(new Set());
  const pendingRegistry = computed(() => {
    const tokens = new Map();
    for (const key of dirtyKeys.value) {
      const managementToken = registry.value[key]?.managementToken;
      if (managementToken) tokens.set(managementToken, {
        managementToken, backend: JSON.parse(key).at(-1),
      });
    }
    return [...tokens.values()];
  });

  function warnRegistry() {
    toast(tr("服务器操作已完成，本机保存失败。请复制令牌并重试本机保存。",
      "Server operation complete. Local save failed. Copy the token and retry saving locally."));
  }

  function requireSavedRegistry() {
    if (state.registryDirty) {
      throw Error(tr("请先保存本机管理令牌。", "Save the management token locally first."));
    }
  }

  /** @returns {RegistryWrite} */
  function updateRegistry(mutate) {
    const { entries, raw, memoryOnly } = readRegistry();
    const next = entries ?? { ...registry.value };
    for (const key of dirtyKeys.value) {
      if (Object.hasOwn(registry.value, key)) next[key] = registry.value[key];
      else delete next[key];
    }
    const before = { ...next };
    mutate(next);
    for (const key of new Set([...Object.keys(before), ...Object.keys(next)])) {
      if (next[key] !== before[key]) dirtyKeys.value.add(key);
    }
    registry.value = next;
    try {
      const serialized = JSON.stringify(next);
      if (!memoryOnly) {
        if (!entries) throw Error("Registry read failed");
        if (raw !== serialized) localStorage.setItem(registryKey, serialized);
        lastRegistryRaw = serialized;
      }
      retireTokens();
      dirtyKeys.value.clear();
      state.registryDirty = false;
      return { saved: true };
    } catch {
      state.registryDirty = true;
      return { saved: false, reason: "storage" };
    }
  }

  /** Only retry the local commit. Never repeat a server mutation here.
   * @returns {RegistryWrite}
   */
  function retryRegistrySave() {
    if (!state.registryDirty) return { saved: true };
    const outcome = updateRegistry(() => {});
    if (!outcome.saved) warnRegistry();
    return outcome;
  }

  function reloadPublicationRecords() {
    if (state.registryDirty) return;
    const { raw, entries } = readRegistry();
    if (!entries || raw === lastRegistryRaw) return;
    lastRegistryRaw = raw;
    if (JSON.stringify(entries) !== JSON.stringify(registry.value)) registry.value = entries;
  }

  function backendPublicationKeys(records, base) {
    const origin = resolveApiBase(base);
    return Object.keys(records).filter((entry) => {
      try {
        const parts = JSON.parse(entry);
        return Array.isArray(parts) && parts.at(-1) === origin && Object.hasOwn(CLIENTS, parts.at(-2));
      } catch {
        return false;
      }
    });
  }

  const workspaceKey = (base = state.project.backend) => JSON.stringify(["workspace", resolveApiBase(base)]);
  function rememberWorkspace(managementToken, base, importedTokens = []) {
    updateRegistry((next) => {
      next[workspaceKey(base)] = { managementToken };
      for (const entry of backendPublicationKeys(next, base)) {
        if (importedTokens.includes(next[entry]?.managementToken)) next[entry] = { ...next[entry], managementToken };
      }
    });
  }

  function saveRecord(currentKey, value, { preferForSync = false } = {}) {
    return updateRegistry((next) => {
      // Keep the most recently created or claimed publication last for settings.
      if (preferForSync || !value) delete next[currentKey];
      if (value) next[currentKey] = value;
    });
  }

  return {
    registry, pendingRegistry, updateRegistry, retryRegistrySave, reloadPublicationRecords,
    warnRegistry, backendPublicationKeys, rememberWorkspace, saveRecord, workspaceKey,
    headers, prepareToken, requireSavedRegistry,
    confirmToken: (key, token) => confirmed.set(key, token),
    dispose() {
      cachedBrowserToken = "";
      cachedBrowserStorage = null;
      confirmed.clear();
    },
  };
}

export function createTokenManager({
  state, tr, toast, tokens, recordKey, publicationFor, workspaceToken, openWorkspace,
  backendApi, headers, invalidateInFlightSync, onRevoke,
}) {
  const {
    registry, updateRegistry, warnRegistry, backendPublicationKeys,
    rememberWorkspace, saveRecord, workspaceKey,
  } = tokens;

  /** @param {TokenAction} action
   * @returns {Promise<string>} Current link after server success; check registryDirty for local commit.
   */
  async function manage(action, { client: targetClient = state.project.client, silent = false } = {}) {
    if (action === "rotate-management") tokens.requireSavedRegistry();
    const base = state.project.backend;
    const currentKey = recordKey(targetClient, base);
    const client = targetClient;
    const old = publicationFor(client);
    const management = workspaceToken.value || old?.managementToken;
    if (!management) throw Error(tr("本浏览器没有该发布的管理凭据", "This browser has no management credentials for this publication"));
    if (action === "rotate-management" && !workspaceToken.value) {
      const workspace = await openWorkspace(management, base, true);
      if (workspace) rememberWorkspace(management, base, workspace.importedTokens);
    }
    const workspace = workspaceKey(base);
    const rotatingWorkspace = registry.value[workspace]?.managementToken === management;
    const refreshLink = action === "rotate-management" && old && !old.stale;
    const result = await backendApi("/api/publish/" + action, {
      ...(action !== "rotate-management" || refreshLink ? { client } : {}),
    }, headers(management), base);
    invalidateInFlightSync();
    if (result.revoked) {
      saveRecord(currentKey, undefined);
      onRevoke(client, base);
    } else if (result.managementToken) {
      updateRegistry((next) => {
        // Storage may have been cleared while the request was in flight.
        // Rebuild the affected record from the request, not only the reread.
        if (old) next[currentKey] ??= old;
        for (const entry of backendPublicationKeys(next, base)) {
          if (next[entry]?.managementToken === management) {
            next[entry] = {
              ...next[entry],
              managementToken: result.managementToken,
              ...(entry === currentKey && result.url && { url: result.url }),
            };
          }
        }
        if (rotatingWorkspace || next[workspace]?.managementToken === management) {
          next[workspace] = { managementToken: result.managementToken };
        }
      });
      // Older backends rotate only the management token in this endpoint.
      if (refreshLink && !result.url) {
        const rotated = await backendApi("/api/publish/rotate", { client }, headers(result.managementToken), base);
        invalidateInFlightSync();
        const current = registry.value[currentKey];
        if (current?.managementToken === result.managementToken) {
          saveRecord(currentKey, { ...current, url: rotated.url });
        }
        result.url = rotated.url;
      }
    } else {
      saveRecord(currentKey, { ...old, url: result.url });
    }
    if (state.registryDirty) warnRegistry();
    else if (!silent) {
      if (result.revoked) toast(tr("已撤销链接", "Link revoked"));
      else if (!result.managementToken) toast(tr("已刷新订阅链接", "Subscription link rotated"));
      else toast(result.url ? tr("已刷新管理令牌和订阅链接", "Management token and subscription link rotated") : tr("已刷新管理令牌", "Management token rotated"));
    }
    return result.url || "";
  }

  return manage;
}
