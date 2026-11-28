import {
  CLIENTS,
  clone,
  compatible,
  configuredRuleSources,
  fileTag,
  newRule,
} from "../../shared/model.js";

export function createRepositoryController({
  state,
  cfg,
  api,
  save,
  toast,
  openModal,
  closeModal,
}) {
  function clearRulePicker() {
    state.activeRuleId = null;
    state.selectedFiles.clear();
    state.selectionFiles.clear();
  }

  async function loadRepo() {
    state.repoBusy = true;
    state.repoError = "";
    try {
      const id = state.repoId;
      const data = await api(
        "/api/rules?repo=" +
          encodeURIComponent(id) +
          (state.repoFolder
            ? "&folder=" +
              encodeURIComponent(
                state.repoFolder === "__root__" ? "" : state.repoFolder,
              )
            : ""),
      );
      if (id !== state.repoId) return;
      state.repoFiles = data.files;
      state.repoFolders = data.folders || [];
      state.repoFolder = data.folder;
      state.repoLoaded = id;
      for (const file of state.repoFiles)
        state.selectionFiles.set(file.url, file);
      toast("已读取 " + data.files.length + " 个仓库文件");
    } catch (error) {
      state.repoError = error.message;
    } finally {
      state.repoBusy = false;
    }
  }

  function openRulePicker(ruleId = null) {
    const rule = ruleId ? cfg.value.rules.find((r) => r.id === ruleId) : null;
    if (ruleId && !rule) return;
    state.activeRuleId = ruleId || null;
    state.selectedFiles = new Set((rule?.sources || []).map((f) => f.url));
    state.selectionFiles = new Map(
      [
        ...configuredRuleSources(cfg.value),
        ...state.repoFiles,
        ...(rule?.sources || []),
      ].map((f) => [f.url, f]),
    );
    openModal("rule-picker", ruleId ? "选择规则集" : "在线规则仓库");
    if (!state.repoLoaded && !state.repoBusy) void loadRepo();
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
