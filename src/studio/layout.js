import { icon, esc, $ } from "./helpers.js";
import { bindDropdowns } from "./dropdowns.js";
import { captureEntryMotion, playEntryMotion } from "./entryMotion.js";
import { selectedTemplate } from "../shared/model.js";

export function createLayout({
  forms: formsFeature,
  state,
  mitmViews: mitmViewsFeature,
  setupViews: setupViewsFeature,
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
  function render() {
    const main = $("#main-content"), list = $(".source-list"), sidebar = $(".sidebar");
    const editor = $("#config-preview");
    entryMotion = captureEntryMotion(main);
    scrollState = main && {
      route: main.dataset.route, main: main.scrollTop, list: list?.scrollTop,
      sidebar: sidebar?.scrollTop, nav: $(".config-nav")?.scrollLeft, window: window.scrollY,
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
    const snapshot = scrollState, main = $("#main-content");
    scrollState = null;
    if (!snapshot || !main) return;
    if (snapshot.route !== main.dataset.route) {
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    main.scrollTop = snapshot.main;
    for (const [selector, offset, axis] of [[".source-list", snapshot.list, "scrollTop"], [".sidebar", snapshot.sidebar, "scrollTop"], [".config-nav", snapshot.nav, "scrollLeft"]]) {
      const element = $(selector);
      if (element && offset !== undefined) element[axis] = offset;
    }
    if (snapshot.editor) $("#config-preview")?.scrollTo(snapshot.editor);
    window.scrollTo({ top: snapshot.window, behavior: "instant" });
  }

  function validationSection(message) {
    const error = String(message);
    if (/dns|解析器|解析策略|FakeIP|nameserver/i.test(error)) return "dns";
    if (/策略组|成员不存在|循环引用|负载均衡|出站标签/.test(error)) return "groups";
    if (/入站|TUN|Mixed|SOCKS|HTTP|监听地址|端口必须是/.test(error)) return "inbounds";
    if (/面板|API/.test(error)) return "panel";
    if (/MITM|证书|主机名|重写/.test(error)) return "mitm";
    if (/规则|兜底|下载策略|MRS|SRS|端口规则|匹配值/.test(error))
      return "rules";
    if (/节点|订阅|模板/.test(error)) return "templates";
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

  function showValidationTarget(errors) {
    const target = errors.map(validationSection).find(Boolean);
    if (!target) return;
    state.appView = "config";
    state.page = target;
    render();
    requestAnimationFrame(() =>
      $("#validation-errors")?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      }),
    );
  }

  function heading(title, description, actions = "") {
    const sections = ["rules", "dns", "groups", "inbounds", "panel", "mitm", "general"];
    const showSection = sections.includes(state.page);
    if (showSection) actions += formsFeature.button(
      icon("fileCode") + "查看本部分配置", "preview-section", "section-preview-button",
    );
    if (state.appView === "config") actions += templateActions();
    return (
      '<header class="config-section-head"><h1>' + esc(showSection ? sectionName(state.page) : state.page === "preview" ? "完整配置" : title) +
      '</h1>' + (actions ? '<div class="row">' + actions + "</div>" : "") + '</header>'
    );
  }

  function templateActions() {
    const template = selectedTemplate(state.project);
    return '<button type="button" class="dropdown-trigger config-template-menu" data-dropdown="config-template-options" aria-label="模板" title="模板" aria-haspopup="menu" aria-expanded="false">' +
      icon("layers") + '<span>模板</span>' + icon("chevron") + '</button>' +
      '<div id="config-template-options" popover="auto" class="popover studio-dropdown" role="menu"><div class="menu-label">' +
      esc(template?.name || formsFeature.cfg().templateName) + '</div>' +
      formsFeature.button(icon("plus") + '<span>保存为模板</span>', "save-template", "menu-option", 'role="menuitem"') +
      formsFeature.button(icon("refresh") + '<span>恢复模板默认值</span>', "reset-template", "menu-option",
        'role="menuitem"' + (template ? '' : ' disabled title="当前配置没有可恢复的模板"')) + '</div>';
  }

  function withInspector(content) {
    return (
      '<div class="workspace"><div class="content">' +
      content +
      "</div></div>"
    );
  }

  function sectionName(section) {
    return (
      {
        templates: "订阅与配置",
        subscriptions: "订阅与配置",
        rules: "分流规则",
        dns: "DNS",
        groups: state.project.client === "xray" ? "代理出站" : "策略组",
        inbounds: "TUN / 入站",
        panel: "面板与 API",
        mitm: "MITM 与重写",
        settings: "项目设置",
        general: "常规设置",
      }[section] || "当前部分"
    );
  }

  function pageContent() {
    switch (state.page) {
      case "templates":
        return (
          heading(
            "订阅与配置",
            "先添加订阅，再选择或自定义当前客户端的配置。",
            formsFeature.button("导入项目", "import-project"),
          ) +
          withInspector(
            '<div class="setup-layout"><div class="setup-subscriptions">' +
              setupViewsFeature.subscriptionsView(true) +
              '</div><div class="setup-configuration"><section id="configuration"><div class="section-heading"><h2>配置模板</h2><p class="section-note">选择起点后，可继续编辑各项配置。</p></div>' +
              setupViewsFeature.templatesView(true) +
              "</section></div></div>",
          )
        );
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
      case "general":
        return generalViewsFeature.generalView();
      case "subscriptions":
        return setupViewsFeature.subscriptionsView();
      case "preview":
        return previewViewsFeature.previewView();
      case "settings":
        return withInspector(setupViewsFeature.settingsView());
    }
  }

  function modal(title, body, footer, kind = "") {
    const el = $("#modal");
    const editorModal = ["section-preview", "conversion-preview", "nodes", "node-import"].includes(kind);
    const previousEditor = editorModal && el.open && el.dataset.kind === kind
      ? el.querySelector("[data-code-editor]")
      : null;
    const scroll = previousEditor && { top: previousEditor.scrollTop, left: previousEditor.scrollLeft };
    el.classList.toggle("editor-modal", editorModal);
    el.classList.toggle("wide-modal", editorModal || kind === "rule-picker");
    el.dataset.kind = kind;
    el.innerHTML =
      '<div class="panel-head"><h2>' +
      title +
      "</h2>" +
      formsFeature.button(icon("close"), "close-modal", "ghost icon-button", 'aria-label="关闭" title="关闭"') +
      '</div><div class="modal-body">' +
      body +
      '</div><div class="modal-toast" role="status" aria-live="polite" hidden></div><div class="modal-foot">' +
      footer +
      "</div>";
    if (!el.open) el.showModal();
    el.onkeydown = editorFeature.handleEditorKeydown;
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
  }

  return {
    render,
    restoreScroll,
    animateRows,
    validationSection,
    validationBanner,
    showValidationTarget,
    heading,
    withInspector,
    sectionName,
    pageContent,
    modal,
  };
}
