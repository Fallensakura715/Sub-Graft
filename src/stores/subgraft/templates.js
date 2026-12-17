import { resolveLocale, tx } from "../../shared/i18n.js";
import {
  BUILTIN_TEMPLATE_NAMES,
  CLIENTS,
  applyTemplate,
  clone,
  defaultSingboxLx,
  publicTemplate,
  preservePresetState,
  templateDisplayName,
  uid,
} from "../../shared/model.js";
import { fetchBuiltinPreset, prefetchBuiltinPreset } from "../../utils/presets.js";

export function createTemplateController({
  state,
  cfg,
  locale,
  t,
  save,
  toast,
  navigate,
  closeModal,
  unhydratedClients,
  replaceBaseline,
  endEditGroup,
  savePrefs,
  rememberHydratedPreset,
  scheduleCompile,
}) {
  const currentLocale = () => locale?.value ?? resolveLocale(state?.project?.preferences?.locale);
  const tr = (zh, en) => (t ? t(zh, en) : tx(zh, en, currentLocale()));
  const presetCache = new Map();
  const pendingHydrations = new Map();
  const pendingInstalls = new Map();

  // Only a newer request, edit or adopted sync for this target can supersede it.
  function beginInstall(client) {
    const project = state.project;
    const request = { changed: false };
    pendingInstalls.set(client, request);
    return () => {
      if (pendingInstalls.get(client) !== request || state.project !== project) return false;
      pendingInstalls.delete(client);
      if (request.changed && project.client === client) {
        toast(tr("加载期间配置已修改，未切换模板。", "Config changed during loading. Template not switched."));
      }
      return !request.changed;
    };
  }

  function markClientHydrated(client) {
    if (!client) return;
    unhydratedClients.delete(client);
    const request = pendingInstalls.get(client);
    if (request) request.changed = true;
  }

  function markAllHydrated() {
    unhydratedClients.clear();
    pendingHydrations.clear();
    pendingInstalls.clear();
  }

  function clearPreviewState(client) {
    if (state.pendingDnsServer?.client === client) state.pendingDnsServer = null;
    if (state.project.client !== client) return;
    state.pendingMitmHost = false;
    state.pendingMitmHostIndex = null;
    state.compileResult = null;
    state.previewDraft = "";
    state.previewVerified = "";
    state.previewEdited = false;
    state.sectionPreviewResult = null;
    state.sectionDraft = "";
    state.sectionBaseline = "";
    state.sectionEditMode = false;
  }

  async function installTemplate(id) {
    const project = state.project;
    const client = project.client;
    const custom = project.customTemplates.some(
      (tpl) => tpl.id === id && tpl.client === client,
    );
    if (custom) {
      pendingInstalls.delete(client);
      endEditGroup();
      markClientHydrated(client);
      return applyTemplate(project, id);
    }
    const canInstall = beginInstall(client);
    const config = await fetchBuiltinPreset(client, id, { cache: presetCache });
    if (!canInstall()) return null;
    endEditGroup();
    markClientHydrated(client);
    preservePresetState(client, config, project.clients[client]);
    if (Object.hasOwn(BUILTIN_TEMPLATE_NAMES, id)) {
      config.templateName = BUILTIN_TEMPLATE_NAMES[id];
    }
    state.project.clients[client] = config;
    state.configRevision++;
    return config;
  }

  async function hydrateInitialPreset(client = state.project.client) {
    if (!Object.hasOwn(CLIENTS, client) || !unhydratedClients.has(client)) return false;
    const project = state.project;
    const pending = pendingHydrations.get(client);
    if (pending?.project === project) return pending.task;
    const task = (async () => {
      try {
        const config = await fetchBuiltinPreset(client, "simple", { cache: presetCache });
        if (!unhydratedClients.has(client) || state.project !== project) return false;
        rememberHydratedPreset?.(client, config);
        project.clients[client] = preservePresetState(client, config, project.clients[client]);
        state.configRevision++;
        // Finishing the initial load is not an edit of a user's requested template.
        unhydratedClients.delete(client);
        savePrefs({ hydratedClient: client });
        if (!state.canUndo && !state.canRedo) {
          replaceBaseline?.();
        }
        if (state.project.client === client && !state.previewEdited) {
          scheduleCompile?.();
        }
        return true;
      } catch {
        return false;
      } finally {
        if (pendingHydrations.get(client)?.task === task) pendingHydrations.delete(client);
      }
    })();
    pendingHydrations.set(client, { project, task });
    return task;
  }

  async function chooseTemplate(id) {
    const project = state.project;
    const client = project.client;
    const installed = await installTemplate(id);
    if (!installed || state.project !== project) return;
    clearPreviewState(client);
    const stillActive = state.project.client === client;
    save({ immediatePersist: true, editedClient: client });
    if (stillActive && state.appView === "config" && installed?.templateName) {
      const displayName = templateDisplayName(installed.templateId, installed.templateName, currentLocale());
      toast(tr("已切换模板「" + displayName + "」。", `Switched to template "${displayName}".`));
    }
  }

  async function resetTemplate(id) {
    const project = state.project;
    const client = project.client;
    const installed = await installTemplate(id);
    if (!installed || state.project !== project) return;
    clearPreviewState(client);
    save({ immediatePersist: true, editedClient: client });
  }

  function saveCustomTemplate(name) {
    const trimmed = String(name || "").trim();
    if (!trimmed) throw Error(tr("请填写模板名称", "Please enter a template name"));
    const id = uid();
    state.project.customTemplates.push({
      id,
      client: state.project.client,
      name: trimmed,
      config: publicTemplate(cfg.value),
    });
    cfg.value.templateId = id;
    cfg.value.templateName = trimmed;
    save({ immediatePersist: true });
    toast(tr("已保存并切换至模板「" + trimmed + "」。", `Saved and switched to template "${trimmed}".`));
  }

  function newBlankTemplate() {
    const client = state.project.client;
    pendingInstalls.delete(client);
    markClientHydrated(client);
    endEditGroup();
    applyTemplate(state.project, "custom");
    clearPreviewState(client);
    save({ immediatePersist: true });
    navigate("config", "general");
  }

  async function createFromTemplate(id) {
    const project = state.project;
    const client = project.client;
    const startedModalKind = state.modal.open ? state.modal.kind : "";
    const installed = await installTemplate(id);
    if (!installed || state.project !== project) return;
    const displayName = templateDisplayName(installed.templateId, installed.templateName, currentLocale());
    installed.templateName = displayName + tr(" · 副本", " · Copy");
    installed.templateId = "custom";
    clearPreviewState(client);
    const stillActive = state.project.client === client;
    save({ immediatePersist: true, editedClient: client });
    if (stillActive) {
      if (!startedModalKind || state.modal.kind === startedModalKind) {
        closeModal();
      }
      navigate("config", "general");
    }
  }

  async function copyFromSingbox() {
    if (state.project.client !== "singbox-lx") return;
    const canInstall = beginInstall("singbox-lx");
    const ready = !unhydratedClients.has("singbox") || await hydrateInitialPreset("singbox");
    if (!canInstall() || !ready) return;
    endEditGroup();
    const src = state.project.clients.singbox;
    const dst = state.project.clients["singbox-lx"];
    if (!src || !dst) return;
    const copied = clone(src);
    copied.nodes = dst.nodes || [];
    copied.nodeWarnings = dst.nodeWarnings || [];
    copied.lx = { ...defaultSingboxLx(), ...(dst.lx || {}) };
    copied.templateId = "custom";
    copied.templateName = tr("来自 sing-box 的副本", "Copied from sing-box");
    markClientHydrated("singbox-lx");
    state.project.clients["singbox-lx"] = copied;
    state.configRevision++;
    clearPreviewState("singbox-lx");
    save({ immediatePersist: true, editedClient: "singbox-lx" });
    toast(
      tr(
        "已从原版 sing-box 复制配置，可继续调整 LX 专属项。",
        "Copied config from vanilla sing-box; you can now tune LX-only options.",
      ),
    );
  }

  function prefetchPreset(
    client = state.project.client,
    mode = "simple",
    { onlyIfUnhydrated = false } = {},
  ) {
    if (!Object.hasOwn(CLIENTS, client)) return Promise.resolve(false);
    if (onlyIfUnhydrated && !unhydratedClients.has(client)) {
      return Promise.resolve(false);
    }
    if (presetCache.has(client + ":" + mode)) {
      return Promise.resolve(true);
    }
    return prefetchBuiltinPreset(client, mode, {
      cache: presetCache,
      locale: currentLocale(),
    });
  }

  return {
    installTemplate,
    hydrateInitialPreset,
    prefetchPreset,
    markClientHydrated,
    markAllHydrated,
    chooseTemplate,
    resetTemplate,
    saveCustomTemplate,
    newBlankTemplate,
    createFromTemplate,
    copyFromSingbox,
  };
}
