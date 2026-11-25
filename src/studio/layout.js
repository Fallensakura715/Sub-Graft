import { icon, esc, $ } from "./helpers.js";
import { bindDropdowns } from "./dropdowns.js";
import { captureEntryMotion, playEntryMotion, syncSlidingIndicators } from "./entryMotion.js";
import { selectedTemplate, templatesFor } from "../shared/model.js";

export function createLayout({
  forms: formsFeature,
  state,
  mitmViews: mitmViewsFeature,
  ruleViews: ruleViewsFeature,
  dnsViews: dnsViewsFeature,
  networkViews: networkViewsFeature,
  groupViews: groupViewsFeature,
  generalViews: generalViewsFeature,
  previewViews: previewViewsFeature,
  editor: editorFeature,
  repository: repositoryFeature,
  app,
}) {
  let scrollState;
  let entryMotion;

  const currentViewKey = (main) =>
    main
      ? Array.from(main.querySelectorAll("[data-view-key]"), (el) => el.dataset.viewKey).join("|")
      : "";

  function render() {
    const main = $("#main-content"),
      list = $(".source-list"),
      sidebar = $(".sidebar");
    const editor = $("#config-preview");
    entryMotion = captureEntryMotion(main);
    scrollState = main && {
      route: main.dataset.route,
      viewKey: currentViewKey(main),
      main: main.scrollTop,
      list: list?.scrollTop,
      sidebar: sidebar?.scrollTop,
      nav: $(".config-nav")?.scrollLeft,
      window: window.scrollY,
      editor: editor && { top: editor.scrollTop, left: editor.scrollLeft },
    };
    state.viewMarkup.value = app.shell(() => validationBanner() + pageContent());
    state.viewVersion.value++;
  }

  function animateRows() {
    playEntryMotion($("#main-content"), entryMotion);
    entryMotion = null;
  }

  function restoreScroll() {
    const snapshot = scrollState,
      main = $("#main-content");
    scrollState = null;
    if (!snapshot || !main) return;
    if (
      snapshot.route !== main.dataset.route ||
      snapshot.viewKey !== currentViewKey(main)
    ) {
      main.scrollTop = 0;
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    main.scrollTop = snapshot.main;
    for (const [selector, offset, axis] of [
      [".source-list", snapshot.list, "scrollTop"],
      [".sidebar", snapshot.sidebar, "scrollTop"],
      [".config-nav", snapshot.nav, "scrollLeft"],
    ]) {
      const element = $(selector);
      if (element && offset !== undefined) element[axis] = offset;
    }
    if (snapshot.editor) $("#config-preview")?.scrollTo(snapshot.editor);
    window.scrollTo({ top: snapshot.window, behavior: "instant" });
  }

  function validationSection(message) {
    const error = String(message);
    if (/dns|解析器|解析策略|FakeIP|nameserver/i.test(error)) return "dns";
    if (/策略组|成员不存在|循环引用|负载均衡|出站标签|代理出站/.test(error)) return "groups";
    if (/入站|TUN|Mixed|SOCKS|HTTP|监听地址|端口必须是/.test(error)) return "inbounds";
    if (/面板|API/.test(error)) return "panel";
    if (/MITM|证书|主机名|重写/.test(error)) return "mitm";
    if (/规则|兜底|下载策略|MRS|SRS|端口规则|匹配值/.test(error)) return "rules";
    if (/日志|log-?level|loglevel|NTP|嗅探|sniffer|观测|observatory|GeoData|缓存文件|常规|运行模式/i.test(error))
      return "general";
    if (/节点|订阅|模板/.test(error)) return "convert";
    return "";
  }

  function validationBanner() {
    if (
      state.page === "preview" ||
      state.compileResult?.client !== state.project.client ||
      !state.compileResult?.errors?.length
    )
      return "";
    return (
      '<div id="validation-errors" class="hint error validation-errors" role="alert"><strong>配置检查未通过</strong><ul>' +
      state.compileResult.errors
        .map((message) => {
          const section = validationSection(message);
          return (
            "<li>" +
            (section
              ? '<button type="button" class="validation-jump" data-validation-section="' +
                section +
                '">' +
                esc(message) +
                "</button>"
              : esc(message)) +
            "</li>"
          );
        })
        .join("") +
      "</ul></div>"
    );
  }

  function jumpToValidationSection(target) {
    if (!target) return;
    if (target === "convert") {
      state.appView = "convert";
    } else {
      state.appView = "config";
      state.page = target;
    }
    render();
    if (target !== "convert") {
      requestAnimationFrame(() =>
        $("#validation-errors")?.scrollIntoView({
          block: "start",
          behavior: "smooth",
        }),
      );
    }
  }

  function showValidationTarget(errors) {
    const target = errors.map(validationSection).find(Boolean);
    if (!target) return;
    jumpToValidationSection(target);
  }

  function heading(title, _description, actions = "") {
    const sections = ["rules", "dns", "groups", "inbounds", "panel", "mitm", "general"];
    const showSection = sections.includes(state.page);
    if (showSection) {
      const overridden = Boolean(formsFeature.cfg().sectionOverrides?.[state.page]);
      actions += formsFeature.button(
        icon("fileCode") +
          "<span>查看本部分配置</span>" +
          (overridden ? '<span class="override-dot" title="包含额外自定义字段"></span>' : ""),
        "preview-section",
        "section-preview-button" + (overridden ? " has-override" : ""),
      );
    }
    if (state.appView === "config") actions += templateActions();
    return (
      '<header class="config-section-head"><h1>' +
      esc(
        showSection
          ? sectionName(state.page)
          : state.page === "preview"
            ? "完整配置"
            : title,
      ) +
      "</h1>" +
      (actions ? '<div class="row">' + actions + "</div>" : "") +
      "</header>"
    );
  }

  function templateActions() {
    const c = formsFeature.cfg();
    const client = state.project.client;
    const template = selectedTemplate(state.project);
    const isBackendDefault = client !== "xray" && (c.backendDefault ?? !c.templateId);
    const activeLabel = isBackendDefault
      ? "后端默认"
      : template?.name || c.templateName || "自定义配置";
    const builtIn = templatesFor(client);
    const custom = state.project.customTemplates.filter((t) => t.client === client);
    const tplOption = (t) => {
      const selected = !isBackendDefault && c.templateId === t.id;
      return formsFeature.button(
        "<span>" + esc(t.name) + "</span>" + (selected ? icon("check") : ""),
        "choose-template",
        "menu-option",
        'data-id="' + esc(t.id) + '" role="menuitemradio" aria-checked="' + selected + '"',
      );
    };
    return (
      '<button type="button" class="dropdown-trigger config-template-menu" data-dropdown="config-template-options" aria-label="当前模板：' +
      esc(activeLabel) +
      '" title="切换或管理模板：' +
      esc(activeLabel) +
      '" aria-haspopup="menu" aria-expanded="false">' +
      icon("layers") +
      '<span class="config-template-name">' +
      esc(activeLabel) +
      "</span>" +
      icon("chevron") +
      "</button>" +
      '<div id="config-template-options" popover="auto" class="popover studio-dropdown" role="menu">' +
      '<div class="menu-label">内置模板</div>' +
      builtIn.map(tplOption).join("") +
      (custom.length
        ? '<div class="menu-label">我的模板</div>' + custom.map(tplOption).join("")
        : "") +
      "<hr>" +
      formsFeature.button(
        icon("save") + "<span>保存为新模板</span>",
        "save-template",
        "menu-option",
        'role="menuitem"',
      ) +
      (template
        ? formsFeature.button(
            icon("refresh") + "<span>恢复当前模板默认</span>",
            "reset-template",
            "menu-option",
            'role="menuitem"',
          )
        : "") +
      formsFeature.button(
        icon("plus") + "<span>新建空白配置</span>",
        "new-blank-template",
        "menu-option",
        'role="menuitem"',
      ) +
      formsFeature.button(
        icon("settings") + "<span>管理全部模板</span>",
        "manage-templates",
        "menu-option",
        'role="menuitem"',
      ) +
      "</div>"
    );
  }

  function withInspector(content) {
    return '<div class="workspace"><div class="content">' + content + "</div></div>";
  }

  function sectionName(section) {
    return (
      {
        rules: "分流规则",
        dns: "DNS",
        groups: state.project.client === "xray" ? "代理出站" : "策略组",
        inbounds: "TUN / 入站",
        panel: "面板与 API",
        mitm: "MITM 与重写",
        general: "常规设置",
      }[section] || "当前部分"
    );
  }

  function pageContent() {
    switch (state.page) {
      case "rules":
        return ruleViewsFeature.rulesView();
      case "dns":
        return dnsViewsFeature.dnsView();
      case "inbounds":
        return networkViewsFeature.inboundView();
      case "panel":
        return networkViewsFeature.panelView();
      case "mitm":
        return mitmViewsFeature.mitmView();
      case "groups":
        return groupViewsFeature.groupsView();
      case "preview":
        return previewViewsFeature.previewView();
      case "general":
      default:
        return generalViewsFeature.generalView();
    }
  }

  function modal(title, body, footer, kind = "") {
    const el = $("#modal");
    const editorModal = [
      "section-preview",
      "conversion-preview",
      "nodes",
      "node-import",
    ].includes(kind);
    const previousEditor =
      editorModal && el.open && el.dataset.kind === kind
        ? el.querySelector("[data-code-editor]")
        : null;
    const scroll = previousEditor && {
      top: previousEditor.scrollTop,
      left: previousEditor.scrollLeft,
    };
    el.classList.toggle("editor-modal", editorModal);
    el.classList.toggle("wide-modal", editorModal || kind === "rule-picker");
    el.dataset.kind = kind;
    el.innerHTML =
      '<div class="panel-head"><h2>' +
      title +
      "</h2>" +
      formsFeature.button(
        icon("close"),
        "close-modal",
        "ghost icon-button",
        'aria-label="关闭" title="关闭"',
      ) +
      '</div><div class="modal-body">' +
      body +
      '</div><div class="modal-toast" role="status" aria-live="polite" hidden></div><div class="modal-foot">' +
      footer +
      "</div>";
    const wasClosed = !el.open;
    if (wasClosed) {
      el.setAttribute("tabindex", "-1");
      el.showModal();
    }
    el.onkeydown = (event) => {
      editorFeature.handleEditorKeydown(event);
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.key !== "Enter" ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      const target = event.target;
      if (
        !(target instanceof HTMLInputElement) ||
        ["checkbox", "radio", "button", "submit"].includes(target.type) ||
        target.id === "repo-search" ||
        document.querySelector(".studio-dropdown:popover-open")
      )
        return;
      const primary = el.querySelector(".modal-foot button.primary:not(:disabled)");
      if (primary) {
        event.preventDefault();
        primary.click();
      }
    };
    el.oncancel = () => {
      repositoryFeature.clearRulePicker();
      if (el.dataset.kind === "section-preview" && state.sectionEditMode) {
        state.sectionDraft = state.sectionBaseline;
        state.sectionEditMode = false;
      }
    };
    editorFeature.bindCodeEditors();
    if (scroll) el.querySelector("[data-code-editor]")?.scrollTo(scroll);
    bindDropdowns(el);
    syncSlidingIndicators(el, state.indicatorRects, { animate: false });
    if (wasClosed) {
      const firstInput = el.querySelector(
        ".modal-body input:not([readonly]):not([disabled]), .modal-body textarea:not([readonly]):not([disabled]), .modal-body .select-trigger:not([disabled])",
      );
      (firstInput || el).focus({ preventScroll: true });
    }
  }

  return {
    render,
    restoreScroll,
    animateRows,
    validationSection,
    validationBanner,
    jumpToValidationSection,
    showValidationTarget,
    heading,
    withInspector,
    sectionName,
    pageContent,
    modal,
  };
}
