import { $ } from "./helpers.js";
import { stripSecrets, applyTemplate } from "../shared/model.js";

export function createSession({
  state,
  forms: formsFeature,
  preview: previewFeature,
  layout: layoutFeature,
}) {
  function toast(s) {
    $("#toast").textContent = s;
    $("#toast").hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => ($("#toast").hidden = true), 4000);
  }

  function save() {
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
      p = p[key];
      if (p == null) return;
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
      applyTemplate(state.project, id);
      return;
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

  function scheduleCompile() {
    clearTimeout(state.compileTimer);
    state.compileResult = null;
    state.compileSeq++;
    if (
      state.page === "preview" &&
      state.previewKind === "full" &&
      !state.previewEdited
    )
      state.compileTimer = setTimeout(
        () => previewFeature.generatePreview("template", false),
        600,
      );
    else layoutFeature.renderInspector();
  }

  return {
    toast,
    save,
    setPath,
    api,
    currentPullUrl,
    currentPullToken,
    installTemplate,
    scheduleCompile,
  };
}
