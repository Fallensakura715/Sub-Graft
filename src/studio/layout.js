import { availableNavItems, icon, esc, $ } from "./helpers.js";
import { lines, CLIENTS } from "../shared/model.js";

export function createLayout({
  forms: formsFeature,
  state,
  mitmViews: mitmViewsFeature,
  setupViews: setupViewsFeature,
  ruleViews: ruleViewsFeature,
  dnsViews: dnsViewsFeature,
  networkViews: networkViewsFeature,
  groupViews: groupViewsFeature,
  previewViews: previewViewsFeature,
  editor: editorFeature,
  repository: repositoryFeature,
  app,
}) {
  function render() {
    state.viewMarkup.value = app.shell(() => validationBanner() + pageContent());
    state.viewVersion.value++;
  }

  function validationSection(message) {
    const error = String(message);
    if (/dns|解析器|解析策略|FakeIP|nameserver/i.test(error)) return "dns";
    if (/策略组|成员不存在|循环引用/.test(error)) return "groups";
    if (/入站|TUN|Mixed|监听地址/.test(error)) return "inbounds";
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
    return (
      '<h1 class="visually-hidden">' +
      title +
      "</h1>" +
      (actions
        ? '<div class="page-head"><div class="row">' + actions + "</div></div>"
        : "")
    );
  }

  function withInspector(content) {
    return (
      '<div class="workspace"><aside class="inspector" id="inspector"></aside><div class="content">' +
      content +
      "</div></div>"
    );
  }

  function currentSectionSummary() {
    const c = formsFeature.cfg(),
      show = (values) => values.filter(Boolean).join(" · ") || "暂无配置";
    switch (state.page) {
      case "templates":
        return [
          "订阅与配置",
          show([
            c.templateName,
            state.project.subscriptions.length + " 个订阅",
            c.nodes.length + " 个节点",
          ]),
        ];
      case "rules":
        if (state.rulesTab === "repository")
          return [
            "在线仓库",
            show([
              state.repoLoaded
                ? state.repoFiles.length + " 个文件"
                : "尚未读取",
              "已选 " + state.selectedFiles.size + " 个",
            ]),
          ];
        return [
          "分流规则",
          show([
            c.rules.filter((rule) => rule.enabled).length + " 条启用",
            ...c.rules
              .slice(0, 3)
              .map((rule) => formsFeature.ruleDisplayName(rule)),
            "兜底 " + c.final,
          ]),
        ];
      case "groups":
        return [
          "策略组",
          show(c.groups.map((group) => group.name + " · " + group.type)),
        ];
      case "dns": {
        const dns = c.dns;
        const current =
          state.project.client === "singbox"
            ? c.dnsTab === "rules"
              ? dns.rules.map((rule) => rule.type + " · " + rule.values)
              : dns.servers.map((server) => server.tag + " · " + server.type)
            : [
                dns.enabled === undefined
                  ? ""
                  : dns.enabled
                    ? "已启用"
                    : "未启用",
                dns.mode || dns.ipMode,
                ...formsFeature.dnsTextServerValues("dns.servers").slice(0, 3),
                ...(dns.nameservers ? lines(dns.nameservers).slice(0, 3) : []),
              ];
        return ["DNS", show(current)];
      }
      case "inbounds":
        return [
          "TUN / 入站",
          show([
            "Mixed " +
              (c.inbound.mixed ? "已启用" : "未启用") +
              " · " +
              c.inbound.listen +
              ":" +
              c.inbound.port,
            "TUN " +
              (c.inbound.tun ? "已启用" : "未启用") +
              " · " +
              c.inbound.device,
          ]),
        ];
      case "panel":
        return [
          "面板与 API",
          show([
            c.panel.enabled ? "已启用" : "未启用",
            c.panel.listen,
            c.panel.ui,
          ]),
        ];
      case "mitm":
        if (c.mitmTab === "hostnames")
          return ["MITM 主机名", show(mitmViewsFeature.mitmHostValues())];
        if (c.mitmTab === "certificate")
          return [
            "CA 配置",
            c.mitm.enabled ? "HTTPS 解密已启用" : "HTTPS 解密未启用",
          ];
        return [
          "重写与本地配置",
          show([
            "远程重写 " + (c.nativeExtensionEntries.mitm?.length || 0) + " 段",
            c.mitm.rewrite,
            c.mitm.script,
          ]),
        ];
      case "preview":
        return state.previewKind === "section"
          ? [
              sectionName(state.previewSection),
              formsFeature.cfg().sectionOverrides?.[state.previewSection] !==
              undefined
                ? "已应用编辑配置"
                : state.sectionPreviewResult?.errors?.[0] ||
                  "已包含当前模板配置",
            ]
          : [
              "配置预览",
              state.compileResult
                ? state.compileResult.errors?.[0] ||
                  (state.previewDirty
                    ? "有未保存编辑"
                    : state.compileResult.mode === "full"
                      ? "完整配置已生成"
                      : "模板预览已生成")
                : "尚未生成配置",
            ];
      case "settings":
        return ["项目设置", show([state.project.name, state.project.backend])];
      default:
        return ["当前部分", c.templateName];
    }
  }

  function sectionName(section) {
    return (
      {
        templates: "订阅与配置",
        subscriptions: "订阅与配置",
        rules: "分流规则",
        dns: "DNS",
        groups: "策略组",
        inbounds: "TUN / 入站",
        panel: "面板与 API",
        mitm: "MITM 与重写",
        settings: "项目设置",
      }[section] || "当前部分"
    );
  }

  function renderInspector() {
    const el = $("#inspector");
    if (!el) return;
    const c = formsFeature.cfg(),
      rules = c.rules.filter((r) => r.enabled);
    el.innerHTML =
      '<div class="inspector-head">' +
      icon("file") +
      '配置概览</div><div class="inspector-body"><div><div class="meta-row"><span>当前模板</span><span>' +
      esc(c.templateName) +
      '</span></div><div class="meta-row"><span>分流规则</span><span>' +
      rules.length +
      ' 条</span></div><div class="meta-row"><span>策略组 / 节点</span><span>' +
      c.groups.length +
      " / " +
      c.nodes.length +
      '</span></div><div class="meta-row"><span>MITM</span><span>' +
      (CLIENTS[state.project.client].mitm
        ? c.mitm.enabled
          ? "已启用"
          : "未启用"
        : "无此原生模块") +
      '</span></div></div><pre class="mini-code">' +
      esc(
        state.project.client === "singbox"
          ? '{\n  "dns": {\n    "servers": [' +
              c.dns.servers.length +
              ' 个服务器],\n    "rules": [' +
              c.dns.rules.length +
              ' 条规则]\n  },\n  "route": { "final": "' +
              c.final +
              '" }\n}'
          : "模板：" +
              c.templateName +
              "\n\n规则按从上到下匹配。\n同一行中的多个值：任一命中。\n兜底策略：" +
              c.final,
      ) +
      '</pre><div class="inspector-actions">' +
      formsFeature.button(
        state.page === "preview" && state.previewKind === "section"
          ? "返回本部分"
          : state.page === "preview"
            ? "重新生成完整配置"
            : "查看配置",
        state.page === "preview" && state.previewKind === "section"
          ? "back-section"
          : state.page === "preview"
            ? "preview-page"
            : "preview-section",
        "full",
      ) +
      formsFeature.button(
        icon("download") + "导出配置",
        "export-open",
        "primary",
      ) +
      '<p class="sensitive">Token、证书和节点凭据仅保留在当前页面内存中。含凭据的高级配置也不自动保存。</p></div></div>';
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
        state.rulesTab = "rules";
        return ruleViewsFeature.rulesView();
      case "rulesets":
        return app.ruleSetsView();
      case "catalog":
        return heading("在线规则仓库", "") + repositoryFeature.repoView();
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
    el.classList.toggle(
      "wide-modal",
      ["section-preview", "rule-picker", "conversion-preview", "nodes"].includes(kind),
    );
    el.dataset.kind = kind;
    el.innerHTML =
      '<div class="panel-head"><h2>' +
      title +
      "</h2>" +
      formsFeature.button("×", "close-modal", "ghost", 'aria-label="关闭"') +
      '</div><div class="modal-body">' +
      body +
      '</div><div class="modal-foot">' +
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
  }

  return {
    render,
    validationSection,
    validationBanner,
    showValidationTarget,
    heading,
    withInspector,
    currentSectionSummary,
    sectionName,
    renderInspector,
    pageContent,
    modal,
  };
}
