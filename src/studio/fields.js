import { $, availableNavItems } from "./helpers.js";
import { entryStateKey, lines } from "../shared/model.js";

export function createFields({
  editor: editorFeature,
  state,
  forms: formsFeature,
  session: sessionFeature,
  entries: entriesFeature,
  repository: repositoryFeature,
  mitmViews: mitmViewsFeature,
  layout: layoutFeature,
  app,
}) {
  function handleInput(event) {
    const el = event.target;
    if (app.input(event)) return;
    if (el.matches("[data-code-editor]")) {
      editorFeature.handleEditorInput(el, event);
      if (el.dataset.editorScope === "preview") {
        state.previewDraft = el.value;
        state.previewEdited = true;
        state.previewDirty = true;
        state.previewVerified = "";
        state.compileSeq++;
        clearTimeout(state.compileTimer);
      } else if (el.dataset.editorScope === "section-preview") {
        state.sectionDraft = el.value;
      } else if (el.dataset.extensionKey) {
        const entry = formsFeature
          .cfg()
          .nativeExtensionEntries[
            el.dataset.extensionKey
          ]?.find((item) => item.id === el.dataset.extensionId);
        if (entry) {
          entry.values = el.value;
          el.closest("details")?.querySelector(".entry-name")?.replaceChildren(formsFeature.fragmentDisplayName(entry));
        }
        sessionFeature.save();
      } else if (el.dataset.editorScope === "rule") {
        const index = Number(el.dataset.ruleIndex);
        if (formsFeature.cfg().rules[index]) {
          formsFeature.cfg().rules[index].values = el.value;
          el.closest(".entry-card")
            ?.querySelector(".entry-name")
            ?.replaceChildren(
              formsFeature.ruleDisplayName(formsFeature.cfg().rules[index]),
            );
        }
        sessionFeature.save();
      } else if (el.dataset.bind) {
        bindValue(el);
        entriesFeature.refreshRuleLabel(el);
        sessionFeature.save();
      }
      editorFeature.checkEditor(el, {
        compilePreview: el.dataset.editorScope === "preview",
      });
      return;
    }
    if (el.hasAttribute("data-extension-name")) {
      const entry = formsFeature
        .cfg()
        .nativeExtensionEntries[
          el.dataset.extensionKey
        ]?.find((item) => item.id === el.dataset.extensionId);
      if (entry) entry.name = el.value;
      const summary = el.closest("details")?.querySelector(".entry-name");
      if (summary)
        summary.textContent = formsFeature.fragmentDisplayName(entry);
      sessionFeature.save();
      return;
    }
    if (el.hasAttribute("data-dns-text-server-index")) {
      const index = Number(el.dataset.dnsTextServerIndex);
      const value = el.value.trim();
      const row = el.closest(".dns-text-server");
      const name = row?.querySelector(".entry-name, h3");
      if (name) name.textContent = value || "新 DNS 服务器";
      row
        ?.querySelector('[data-action="dns-row-up"]')
        ?.toggleAttribute("disabled", index === 0 || !value);
      row
        ?.querySelector('[data-action="dns-row-down"]')
        ?.toggleAttribute(
          "disabled",
          index ===
            row.parentElement.querySelectorAll(".dns-text-server").length - 1 ||
            !value,
        );
      return;
    }
    if (el.hasAttribute("data-mitm-host-index")) {
      const index = Number(el.dataset.mitmHostIndex);
      const value = el.value.trim();
      const row = el.closest(".mitm-host-card");
      const name = row?.querySelector(".entry-name, h3");
      if (name) name.textContent = value || "新主机名";
      row
        ?.querySelector('[data-action="mitm-host-up"]')
        ?.toggleAttribute("disabled", index === 0 || !value);
      row
        ?.querySelector('[data-action="mitm-host-down"]')
        ?.toggleAttribute(
          "disabled",
          index ===
            row.parentElement.querySelectorAll(".mitm-host-card").length - 1 ||
            !value,
        );
      return;
    }
    if (el.id === "repo-search") {
      state.repoSearch = el.value;
      $("#repo-results").innerHTML = repositoryFeature.repoResults();
      return;
    }
    if (
      el.dataset.bind &&
      !["checkbox", "radio"].includes(el.type) &&
      el.tagName !== "SELECT"
    ) {
      bindValue(el);
      entriesFeature.refreshRuleLabel(el);
      sessionFeature.save();
    }
    if (el.dataset.projectBind) {
      sessionFeature.setPath(state.project, el.dataset.projectBind, el.value);
      sessionFeature.save();
    }
  }

  function bindValue(el) {
    let value =
      el.type === "checkbox"
        ? el.checked
        : el.type === "number"
          ? el.value === ""
            ? ""
            : Number(el.value)
          : el.value;
    let p = el.dataset.bind;
    const target = p.startsWith("@") ? state.project : formsFeature.cfg();
    if (p.startsWith("@")) p = p.slice(1);
    if (/^groups\.\d+\.members$/.test(p)) value = lines(value);
    sessionFeature.setPath(target, p, value);
  }

  function updateTextRow(el, kind, index, oldValue, value) {
    const card = el.closest(".entry-card");
    const details = card?.querySelector("details[data-entry-key]");
    if (!details || oldValue === value) return;
    const nextKey = formsFeature.entryKey(kind, value);
    state.expandedEntries.delete(details.dataset.entryKey);
    if (details.open) state.expandedEntries.add(nextKey);
    details.dataset.entryKey = nextKey;
    const toggle = card.querySelector("[data-entry-enable]");
    if (toggle) {
      const nextStateKey = entryStateKey(kind, value, index);
      const config = formsFeature.cfg();
      if (config.entryEnabled && Object.hasOwn(config.entryEnabled, toggle.dataset.entryEnable)) {
        const oldKey = toggle.dataset.entryEnable;
        config.entryEnabled[nextStateKey] = config.entryEnabled[oldKey];
        delete config.entryEnabled[oldKey];
      }
      toggle.dataset.entryEnable = nextStateKey;
    } else {
      card.querySelector(".entry-controls")?.insertAdjacentHTML("afterbegin", formsFeature.entrySwitchControl(kind, value, index));
    }
  }

  function handleChange(event) {
    const el = event.target;
    if (app.change(event)) return;
    if (el.hasAttribute("data-entry-enable")) {
      (formsFeature.cfg().entryEnabled ??= {})[el.dataset.entryEnable] =
        el.checked;
      el.closest(".entry-card")?.classList.toggle(
        "entry-disabled",
        !el.checked,
      );
      sessionFeature.save();
      return;
    }
    if (el.hasAttribute("data-dns-text-server-index")) {
      const path = el.dataset.dnsPath;
      const values = formsFeature.dnsTextServerValues(path);
      const displayIndex = Number(el.dataset.dnsTextServerIndex);
      const pendingIndex =
        state.pendingDnsServer?.client === state.project.client &&
        state.pendingDnsServer.path === path
          ? state.pendingDnsServer.index
          : null;
      const isPending = pendingIndex === displayIndex;
      const index =
        displayIndex -
        (pendingIndex !== null && displayIndex > pendingIndex ? 1 : 0);
      const value = el.value.trim();
      if (value) {
        const oldValue = isPending ? "" : values[index];
        if (isPending) values.splice(index, 0, value);
        else if (index === values.length) values.push(value);
        else if (index < values.length) values[index] = value;
        else return;
        if (isPending) state.pendingDnsServer = null;
        formsFeature.setDnsTextServerValues(path, values);
        updateTextRow(el, formsFeature.dnsTextServerKind(path), index, oldValue, value);
        el.closest(".entry-card")?.setAttribute("data-entry-item", value);
        const counter = [...document.querySelectorAll('[data-group="mihomo-resolver"]')].find(button => "dns." + button.dataset.tab === path);
        if (counter) counter.textContent = counter.textContent.replace(/\d+$/, values.length);
        sessionFeature.save();
      } else if (!isPending && index < values.length) {
        el.value = values[index];
        el.closest(".entry-card")
          ?.querySelector(".entry-name")
          ?.replaceChildren(values[index]);
      }
      return;
    }
    if (el.hasAttribute("data-mitm-host-index")) {
      const hosts = mitmViewsFeature.mitmHostValues();
      const displayIndex = Number(el.dataset.mitmHostIndex);
      const pendingIndex = state.pendingMitmHost
        ? state.pendingMitmHostIndex
        : null;
      const isPending = pendingIndex === displayIndex;
      const index =
        displayIndex -
        (pendingIndex !== null && displayIndex > pendingIndex ? 1 : 0);
      const value = el.value.trim();
      if (value) {
        const oldValue = isPending ? "" : hosts[index];
        if (isPending) hosts.splice(index, 0, value);
        else if (index === hosts.length) hosts.push(value);
        else if (index < hosts.length) hosts[index] = value;
        else return;
        if (isPending) {
          state.pendingMitmHost = false;
          state.pendingMitmHostIndex = null;
        }
        formsFeature.cfg().mitm.hostname = hosts.join("\n");
        updateTextRow(el, "mitm.hostnames", index, oldValue, value);
        sessionFeature.save();
      } else if (!isPending && index < hosts.length) {
        el.value = hosts[index];
        el.closest(".entry-card")
          ?.querySelector(".entry-name")
          ?.replaceChildren(hosts[index]);
      }
      return;
    }
    if (el.id === "client-select" || el.id === "mobile-client-select") {
      state.project.client = el.value;
      state.sectionEditMode = false;
      state.committedPreview = undefined;
      state.page =
        availableNavItems(state.project).some(([id]) => id === state.page)
          ? state.page
          : "rules";
      if (state.appView === "config" && !formsFeature.cfg().templateId) {
        formsFeature.cfg().templateId = "custom";
        formsFeature.cfg().templateName = "自定义配置";
        formsFeature.cfg().backendDefault = false;
      }
      state.repoError = "";
      state.compileResult = null;
      state.previewDraft = "";
      state.previewEdited = false;
      state.previewDirty = false;
      state.previewEditMode = false;
      state.previewBaseline = "";
      state.previewEditBaselineEdited = false;
      state.previewVerified = "";
      state.compileSeq++;
      clearTimeout(state.compileTimer);
      state.repoId = state.project.client === "singbox" ? "sing" : "meta";
      state.repoFiles = [];
      state.repoFolders = [];
      state.repoFolder = "";
      state.repoLoaded = "";
      state.selectedFiles.clear();
      state.activeRuleId = null;
      sessionFeature.save();
      layoutFeature.render();
      return;
    }
    if (el.dataset.bind) {
      bindValue(el);
      if (el.getAttribute("role") === "switch")
        el.closest(".entry-card")?.classList.toggle(
          "entry-disabled",
          !el.checked,
        );
      sessionFeature.save();
      if (el.hasAttribute("data-rerender")) {
        if (el.getAttribute("role") === "switch")
          setTimeout(layoutFeature.render, 200);
        else {
          layoutFeature.render();
          if (el.type === "radio") requestAnimationFrame(() =>
            [...document.querySelectorAll('input[type="radio"][data-bind]:checked')]
              .find(input => input.dataset.bind === el.dataset.bind)?.focus({ preventScroll: true }));
        }
      }
      return;
    }
    if (el.id === "repo-select") {
      state.repoId = el.value;
      state.repoFiles = [];
      state.repoFolders = [];
      state.repoFolder = "";
      state.repoLoaded = "";
      if (!repositoryFeature.rulePickerIsOpen()) state.selectedFiles.clear();
      state.repoError = "";
      repositoryFeature.refreshRepositoryView();
      return;
    }
    if (el.id === "repo-ext") {
      state.repoExt = el.value;
      $("#repo-results").innerHTML = repositoryFeature.repoResults();
      return;
    }
    if (el.dataset.file) {
      el.checked
        ? state.selectedFiles.add(el.dataset.file)
        : state.selectedFiles.delete(el.dataset.file);
      document.querySelectorAll("input[data-file]").forEach((input) => {
        input.checked = state.selectedFiles.has(input.dataset.file);
      });
      $("#selected-count").textContent =
        "已选 " + state.selectedFiles.size + " 个文件";
    }
  }

  return { handleInput, bindValue, handleChange };
}
