import { $, availableNavItems } from "./helpers.js";
import { stripSecrets, applyTemplate } from "../shared/model.js";
import { createEditHistory } from "./history.js";

export function createSession({
  state,
  forms: formsFeature,
  preview: previewFeature,
  layout: layoutFeature,
}) {
  const history = createEditHistory();
  let editTarget;
  let toastElement;

  function checkpoint() {
    const { updatedAt, ...project } = state.project;
    history.record({
      project,
      pendingDnsServer: state.pendingDnsServer,
      pendingMitmHost: state.pendingMitmHost,
      pendingMitmHostIndex: state.pendingMitmHostIndex,
      preview: state.committedPreview,
    }, editTarget);
  }

  function inEditGroup(target, fn) {
    editTarget = target;
    try { return fn(); } finally { editTarget = undefined; }
  }

  function undoKeydown(event) {
    if (event.defaultPrevented || event.isComposing || event.repeat || event.shiftKey || event.altKey ||
        !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
    // Let the browser handle undo inside text inputs and uncommitted dialogs.
    if (event.target.closest?.('textarea:not([readonly]), input:not([readonly]):not([type="checkbox"]):not([type="radio"]), [contenteditable="true"]') || $("#modal")?.open) return;
    const snapshot = history.undo();
    if (!snapshot) return;
    event.preventDefault();
    const { preview, ...projectState } = snapshot;
    const changedClient = state.project.client !== snapshot.project.client;
    Object.assign(state, {
      ...projectState,
      committedPreview: preview,
      previewDraft: preview?.text || "",
      previewBaseline: preview?.text || "",
      previewVerified: preview?.text || "",
      previewEdited: Boolean(preview),
      previewEditBaselineEdited: Boolean(preview),
      previewEditMode: false,
      previewDirty: false,
    });
    if (!availableNavItems(state.project).some(([id]) => id === state.page)) state.page = "general";
    if (changedClient) {
      state.repoId = state.project.client === "singbox" ? "sing" : "meta";
      state.repoLoaded = state.repoFolder = state.repoError = "";
      state.repoFiles = state.repoFolders = [];
    }
    persist();
    if (preview) state.compileResult = preview;
    layoutFeature.render();
    toast("已撤销上一步修改（Ctrl+Z / ⌘Z）");
  }

  function toast(s) {
    const target = $("#modal[open] .modal-toast") || $("#toast");
    if (toastElement && toastElement !== target) {
      toastElement.classList.remove("toast-leaving");
      toastElement.hidden = true;
    }
    toastElement = target;
    target.classList.remove("toast-leaving");
    target.hidden = false;
    target.textContent = s;
    clearTimeout(state.toastTimer);
    clearTimeout(state.toastHideTimer);
    state.toastTimer = setTimeout(() => {
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
        target.hidden = true;
        return;
      }
      target.classList.add("toast-leaving");
      state.toastHideTimer = setTimeout(() => {
        target.hidden = true;
        target.classList.remove("toast-leaving");
      }, 190);
    }, 3800);
  }

  function markConfigCustom() {
    const c = formsFeature.cfg();
    if (c && !c.templateId) {
      c.templateId = "custom";
      c.templateName = "自定义配置";
      c.backendDefault = false;
    }
  }

  function save() {
    checkpoint();
    persist();
  }

  function persist() {
    state.project.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(
        "subscription-studio-v1",
        JSON.stringify(stripSecrets(state.project)),
      );
    } catch {
      toast("浏览器存储不可用，请导出项目文件。");
    }
    scheduleCompile();
    layoutFeature.updateConversionLink?.();
  }

  function setPath(obj, path, value) {
    const keys = path.split(".");
    let p = obj;
    for (const key of keys.slice(0, -1)) {
      if (["__proto__", "constructor", "prototype"].includes(key)) return;
      if (p[key] == null) p[key] = {};
      p = p[key];
    }
    p[keys.at(-1)] = value;
  }

  async function api(path, data) {
    const res = await fetch(
      path,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    const json = await res.json();
    if (!res.ok || json.error) throw Error(json.error || "请求失败");
    return json;
  }

  function currentPullUrl() {
    try {
      return (
        sessionStorage.getItem(
          "subscription-studio-link:" + state.project.client,
        ) || ""
      );
    } catch {
      return "";
    }
  }

  function currentPullToken() {
    const match = currentPullUrl().match(/\/s\/([A-Za-z0-9_-]{32})$/);
    return match?.[1] || "";
  }

  async function installTemplate(id) {
    const client = state.project.client;
    const custom = state.project.customTemplates.some(
      (t) => t.id === id && t.client === client,
    );
    if (custom) {
      return applyTemplate(state.project, id);
    }
    const previous = formsFeature.cfg(),
      result = await api(
        "/api/default-template?client=" +
          encodeURIComponent(client) +
          "&mode=" +
          encodeURIComponent(id),
      );
    result.config.nodes = previous.nodes;
    result.config.nodeWarnings = previous.nodeWarnings;
    state.project.clients[client] = result.config;
    return result.config;
  }

  async function resetTemplate(id) {
    const client = state.project.client;
    const { backendDefault } = formsFeature.cfg();
    const config = await installTemplate(id);
    config.backendDefault = backendDefault;
    if (state.pendingDnsServer?.client === client) state.pendingDnsServer = null;
    if (state.project.client === client) Object.assign(state, {
      pendingMitmHost: false,
      pendingMitmHostIndex: null,
      committedPreview: undefined,
      previewDraft: "",
      previewBaseline: "",
      previewVerified: "",
      previewEdited: false,
      previewEditMode: false,
      previewEditBaselineEdited: false,
      previewDirty: false,
      sectionPreviewResult: null,
      sectionDraft: "",
      sectionBaseline: "",
      sectionEditMode: false,
    });
    save();
  }

  function scheduleCompile() {
    clearTimeout(state.compileTimer);
    state.compileResult = null;
    state.compileSeq++;
    if (
      state.page === "preview" &&
      !state.previewEdited
    )
      state.compileTimer = setTimeout(
        () => previewFeature.generatePreview("template", false),
        600,
      );
  }

  return {
    toast,
    markConfigCustom,
    save,
    checkpoint,
    inEditGroup,
    undoKeydown,
    endEditGroup: history.endGroup,
    setPath,
    api,
    currentPullUrl,
    currentPullToken,
    installTemplate,
    resetTemplate,
    scheduleCompile,
  };
}
