import { markRaw } from "vue";
import {
  CLIENTS,
  clone,
  compatible,
  configuredRuleSources,
  fileTag,
  newRule,
} from "../../shared/model.js";

const REPO_CACHE_TTL_MS = 5 * 60 * 1000;

export function createRepositoryController({
  state,
  cfg,
  api,
  backendApi,
  save,
  toast,
  openModal,
  closeModal,
}) {
  let repoSeq = 0;
  const repoCache = new Map();
  const repoInFlight = new Map();

  function clearRulePicker() {
    state.activeRuleId = null;
    state.selectedFiles.clear();
    state.selectionFiles.clear();
  }

  function applyRepoData(id, data, { notify = true } = {}) {
    state.repoFiles = markRaw(Array.isArray(data.files) ? data.files : []);
    state.repoFolders = markRaw(Array.isArray(data.folders) ? data.folders : []);
    state.repoFolder = data.folder;
    state.repoLoaded = id;
    state.repoError = "";
    if (state.modal.kind === "rule-picker" && !state.activeRuleId) {
      for (const file of state.repoFiles) state.selectionFiles.set(file.url, file);
    }
    if (notify) toast("已读取 " + state.repoFiles.length + " 个仓库文件");
  }

  async function loadRepo({ force = false } = {}) {
    const seq = ++repoSeq;
    const id = state.repoId;
    const folder = state.repoFolder;
    const base = state.project.backend;
    const normalizedFolder = folder === "__root__" ? "" : folder;
    const cacheKey = JSON.stringify([base || "", id, normalizedFolder]);
    const cached = !force ? repoCache.get(cacheKey) : undefined;
    if (cached && Date.now() < cached.expiresAt) {
      state.repoBusy = false;
      applyRepoData(id, cached.data, { notify: false });
      return;
    }

    state.repoBusy = true;
    state.repoError = "";
    try {
      let pending = !force ? repoInFlight.get(cacheKey) : undefined;
      if (!pending) {
        const url =
          "/api/rules?repo=" +
          encodeURIComponent(id) +
          (folder
            ? "&folder=" + encodeURIComponent(normalizedFolder)
            : "");
        const request = backendApi
          ? backendApi(url, undefined, undefined, base)
          : api(url, undefined, { base });
        pending = request
          .then((data) => {
            const entry = { data, expiresAt: Date.now() + REPO_CACHE_TTL_MS };
            repoCache.set(cacheKey, entry);
            if (!folder && typeof data?.folder === "string") {
              repoCache.set(JSON.stringify([base || "", id, data.folder]), entry);
            }
            return data;
          })
          .finally(() => {
            if (repoInFlight.get(cacheKey) === pending) {
              repoInFlight.delete(cacheKey);
            }
          });
        repoInFlight.set(cacheKey, pending);
      }
      const data = await pending;
      if (seq !== repoSeq || id !== state.repoId || base !== state.project.backend) return;
      applyRepoData(id, data, { notify: true });
    } catch (error) {
      if (seq !== repoSeq) return;
      state.repoError = error.message;
    } finally {
      if (seq === repoSeq) state.repoBusy = false;
    }
  }

  function openRulePicker(ruleId = null) {
    const rule = ruleId ? cfg.value.rules.find((r) => r.id === ruleId) : null;
    if (ruleId && !rule) return;
    state.activeRuleId = ruleId || null;
    state.selectedFiles = new Set((rule?.sources || []).map((f) => f.url));
    state.selectionFiles = new Map(
      [
        ...(rule ? configuredRuleSources(cfg.value) : state.repoFiles),
        ...(rule?.sources || []),
      ].map((f) => [f.url, f]),
    );
    openModal("rule-picker", ruleId ? "选择规则集" : "在线规则仓库");
    if (!rule && !state.repoLoaded && !state.repoBusy) void loadRepo();
  }

  function confirmRuleSources() {
    if (state.activeRuleId) {
      const rule = cfg.value.rules.find((r) => r.id === state.activeRuleId);
      if (!rule) throw Error("规则已被删除");
      rule.sources = [...state.selectedFiles]
        .map((url) => state.selectionFiles.get(url))
        .filter(Boolean)
        .map((file) => ({
          ...clone(file),
          ...(CLIENTS[state.project.client].ruleSetNames
            ? { tag: file.tag || file.name || fileTag(file) }
            : {}),
        }));
      closeModal();
      save({ markCustom: true });
      toast("规则集已更新。");
    } else {
      const files = [
        ...new Map(
          [
            ...state.selectionFiles.values(),
            ...configuredRuleSources(cfg.value),
            ...state.repoFiles,
          ].map((file) => [file.url, file]),
        ).values(),
      ].filter(
        (f) =>
          state.selectedFiles.has(f.url) &&
          compatible(f, state.project.client),
      );
      if (!files.length) throw Error("请先选择兼容的规则文件");
      const r = {
        ...newRule(),
        type: "ruleset",
        sources: files.map((file) => ({
          ...clone(file),
          ...(CLIENTS[state.project.client].ruleSetNames
            ? { tag: file.tag || file.name || fileTag(file) }
            : {}),
        })),
      };
      cfg.value.rules.push(r);
      closeModal();
      save({ markCustom: true });
      toast("已添加 " + files.length + " 个规则集。");
    }
  }

  return {
    clearRulePicker,
    loadRepo,
    openRulePicker,
    confirmRuleSources,
  };
}
