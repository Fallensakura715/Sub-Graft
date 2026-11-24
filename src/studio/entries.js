import {
  ruleTypeLabel,
  isEntryEnabled,
  newRule,
  ruleTypesFor,
} from "../shared/model.js";
import { esc, icon } from "./helpers.js";
import { bindEntryDisclosure } from "./entryMotion.js";

export function createEntries({
  forms: formsFeature,
  drag: dragFeature,
  state,
  layout: layoutFeature,
  session: sessionFeature,
  repository: repositoryFeature,
}) {
  function collapseEntryEditors() {
    document
      .querySelectorAll(".rule-card, [data-sort-zone]")
      .forEach((card) => {
        const kind = card.dataset.sortZone || "rules";
        const index =
          kind === "rules"
            ? formsFeature
                .cfg()
                .rules.findIndex((r) => r.id === card.dataset.ruleId)
            : Number(card.dataset.sortIndex);
        const item =
          kind === "rules"
            ? formsFeature.cfg().rules[index]
            : dragFeature.sortableItems(kind)?.[index];
        if (!item) return;
        const header = card.querySelector(
          ".rule-top, .server-title, .panel-head",
        );
        if (!header) return;
        const itemId =
          typeof item === "string" ? item || index : (item.id ?? index);
        const stateKey = formsFeature.entryKey(kind, itemId),
          details = document.createElement("details");
        details.dataset.entryKey = stateKey;
        details.open = state.expandedEntries.has(stateKey);
        let name, preview;
        if (kind === "rules") {
          name = formsFeature.ruleDisplayName(item);
          const value =
            item.type === "ruleset"
              ? item.sources.map((f) => f.name || f.path).join(", ")
              : item.values || JSON.stringify(item.nativeRule || {});
          preview =
            ruleTypeLabel(item.type, state.project.client) +
            " · " +
            value.replace(/\s+/g, " ") +
            (item.type === "custom" ? "" : " → " + item.policy) +
            (isEntryEnabled(formsFeature.cfg(), kind, item, index)
              ? ""
              : " · 已停用");
        } else if (kind === "groups") {
          name = String(item.name || "").trim() || item.type;
          preview =
            item.type +
            " · " +
            (item.includeNodes ? "全部订阅节点 + " : "") +
            item.members.join(", ");
        } else if (kind === "balancers") {
          name = String(item.tag || "").trim() || "负载均衡器";
          preview =
            (item.strategy || "random") +
            " · " +
            String(item.selector || "").replace(/\s+/g, ", ");
        } else if (kind === "dns.servers") {
          if (state.project.client === "xray") {
            name = String(item.address || "").trim() || "DNS 服务器";
            preview =
              (item.port ? ":" + item.port + " · " : "") +
              (item.domains ? item.domains.replace(/\s+/g, ", ") : item.queryStrategy || "默认策略");
          } else {
            name = String(item.tag || "").trim() || item.type || item.server;
            preview =
              item.type +
              " · " +
              (item.server || item.inet4 || "系统解析") +
              (item.detour ? " → " + item.detour : "");
          }
        } else if (kind === "dns.rules") {
          name = formsFeature.ruleDisplayName(item, kind);
          preview =
            item.type +
            " · " +
            item.values +
            (item.type === "custom"
              ? ""
              : " → " + (item.action === "reject" ? "reject" : item.server));
        } else if (kind === "inbound.entries") {
          const i = formsFeature.cfg().inbound || {};
          if (state.project.client === "xray") {
            const labels = {
              socks: ["SOCKS5 入站", (i.socks ? "已启用" : "未启用") + " · " + i.socksListen + ":" + i.socksPort],
              http: ["HTTP 入站", (i.http ? "已启用" : "未启用") + " · " + i.httpListen + ":" + i.httpPort],
              tun: ["TUN 虚拟网卡", (i.tun ? "已启用" : "未启用") + " · " + (i.tunName || "xray0")],
              dns: ["本地 DNS 入站", (i.dnsInbound ? "已启用" : "未启用") + " · " + i.dnsListen + ":" + i.dnsPort],
            };
            [name, preview] = labels[item] || [item, ""];
          } else {
            name = item === "tun" ? "TUN 虚拟网卡" : "Mixed 入站";
            preview =
              item === "tun"
                ? (i.tun ? "已启用" : "未启用") + " · " + (i.device || "自动设备")
                : (i.mixed ? "已启用" : "未启用") + " · " + i.listen + ":" + i.port;
          }
        } else if (kind === "mitm.entries") {
          name =
            { https: "HTTPS 解密", rewrite: "URL 重写", script: "脚本" }[
              item
            ] || item;
          preview =
            item === "https"
              ? (formsFeature.cfg().mitm.enabled ? "已启用" : "未启用") +
                " · " +
                formsFeature.cfg().mitm.hostname
              : item === "rewrite"
                ? formsFeature.cfg().mitm.rewrite
                : formsFeature.cfg().mitm.script;
        } else if (kind === "mitm.hostnames") {
          name = item || "新主机名";
          preview = item ? "MITM 主机名" : "填写要匹配的域名";
        } else if (kind.startsWith("dns.textServers:")) {
          name = item || "新 DNS 服务器";
          preview = item ? "" : "填写解析器地址";
        } else {
          name = formsFeature.ruleDisplayName(item, kind);
          preview = item.domains + " → " + item.servers;
        }
        details.innerHTML =
          '<summary><span class="entry-name">' +
          esc(name) +
          '</span>' + (preview ? '<span class="entry-preview">' + esc(preview) + '</span>' : '') +
          "</summary>";
        const editor = document.createElement("div");
        editor.className = "entry-editor";
        const titleInput = header.querySelector("input.rule-title");
        if (titleInput) {
          const label = document.createElement("label");
          label.className = "field";
          label.innerHTML = "<span>规则名称</span>";
          titleInput.className = "";
          label.append(titleInput);
          editor.append(label);
        }
        const controls = document.createElement("div");
        controls.className = "entry-controls";
        const enabled = header.querySelector(
          'input[type="checkbox"][data-bind$=".enabled"]',
        );
        if (enabled) {
          const label = document.createElement("label");
          label.className = "rule-switch";
          label.title = "启用规则";
          enabled.setAttribute("role", "switch");
          label.append(
            enabled,
            Object.assign(document.createElement("span"), {
              ariaHidden: "true",
            }),
          );
          controls.append(label);
        }
        card
          .querySelectorAll('[data-action$="-up"], [data-action$="-down"]')
          .forEach((button) => button.remove());
        header
          .querySelectorAll("button")
          .forEach((button) => controls.append(button));
        card
          .querySelectorAll('[data-action^="delete-"]')
          .forEach((button) => controls.append(button));
        if (kind.startsWith("dns.textServers:")) {
          const value = card.dataset.entryItem || "";
          const entryIndex =
            dragFeature.sortableItems(kind)?.indexOf(value) ?? index;
          if (value && !controls.querySelector('[role="switch"]'))
            controls.insertAdjacentHTML(
              "afterbegin",
              formsFeature.entrySwitchControl(kind, value, entryIndex),
            );
        } else if (
          item &&
          kind !== "inbound.entries" &&
          !controls.querySelector('[role="switch"]')
        )
          controls.insertAdjacentHTML(
            "afterbegin",
            formsFeature.entrySwitchControl(kind, item, index),
          );
        if (["groups", "balancers", "inbound.entries", "mitm.entries"].includes(kind))
          editor.append(...card.querySelector(".panel-body").childNodes);
        else if (kind === "rules")
          editor.append(...card.querySelector(".rule-body").childNodes);
        else {
          header.remove();
          editor.append(...card.childNodes);
        }
        details.append(editor);
        card.replaceChildren(details, controls);
        card.classList.add("entry-card");
        card.style.setProperty(
          "--entry-actions",
          controls.childElementCount * 36 + 8 + "px",
        );
      });
    document
      .querySelectorAll(".toggle-row input[role=switch]")
      .forEach((input) => {
        if (
          ![
            "dns.enabled",
            "dns.fakeDnsEnabled",
            "inbound.mixed",
            "inbound.tun",
            "inbound.socks",
            "inbound.http",
            "inbound.dnsInbound",
            "inbound.sniffEnabled",
            "panel.enabled",
            "panel.v2rayApiEnabled",
            "panel.metricsEnabled",
            "mitm.enabled",
            "general.snifferEnable",
            "general.ntpEnable",
            "general.ntpEnabled",
            "general.observatoryEnabled",
            "outbound.muxEnabled",
          ].includes(input.dataset.bind)
        )
          return;
        const row = input.closest(".toggle-row");
        const card = input.closest(".entry-card");
        const controls =
          card?.querySelector(":scope > .entry-controls") ||
          input.closest(".panel")?.querySelector(":scope > .panel-head");
        if (!controls) return;
        const label = input.closest(".rule-switch");
        label.title = input.getAttribute("aria-label");
        controls.append(label);
        const help = row.querySelector(".section-note");
        if (help) row.replaceWith(help);
        else {
          const body = row.parentElement;
          row.remove();
          if (body.matches(".panel-body") && !body.childElementCount && !body.textContent.trim()) body.remove();
        }
        if (card)
          card.style.setProperty(
            "--entry-actions",
            controls.childElementCount * 36 + 8 + "px",
          );
      });
    document.querySelectorAll(".entry-card").forEach((card) => {
      const control = card.querySelector(
        ':scope > .entry-controls input[role="switch"]',
      );
      card.classList.toggle(
        "entry-disabled",
        control?.checked === false ||
          card.querySelector('[data-bind$=".enabled"]')?.checked === false,
      );
    });
    document.querySelectorAll("details[data-entry-key]").forEach((details) => {
      let edited = false;
      if (details.parentElement.matches(".rule-card[data-rule-id], [data-sort-zone]"))
        details.querySelector("summary").insertAdjacentHTML("afterbegin",
          '<span class="entry-chevron" aria-hidden="true">' + icon("arrow") + '</span>');
      details.addEventListener("input", () => { edited = true; });
      details.addEventListener("change", () => { edited = true; });
      bindEntryDisclosure(details, (expanded) => {
        if (expanded) state.expandedEntries.add(details.dataset.entryKey);
        else state.expandedEntries.delete(details.dataset.entryKey);
      }, (expanded) => {
        if (!expanded && edited) layoutFeature.render();
      });
    });
    document.querySelectorAll("details[data-disclosure-key]").forEach((details) => {
      if (details.dataset.disclosureBound) return;
      details.dataset.disclosureBound = "true";
      details.addEventListener("toggle", () => {
        if (details.open) state.expandedEntries.add(details.dataset.disclosureKey);
        else state.expandedEntries.delete(details.dataset.disclosureKey);
      });
    });
  }

  function refreshRuleLabel(element) {
    const match = element.dataset.bind?.match(
      /^(rules|dns\.rules|dns\.policies)\.(\d+)\.(name|values|type|domains|servers)$/,
    );
    if (!match) return;
    const [, kind, rawIndex] = match;
    const item =
      kind === "rules"
        ? formsFeature.cfg().rules[Number(rawIndex)]
        : kind === "dns.rules"
          ? formsFeature.cfg().dns.rules[Number(rawIndex)]
          : formsFeature.cfg().dns.policies[Number(rawIndex)];
    const title = element
      .closest(".entry-card")
      ?.querySelector(".entry-name, h3");
    if (item && title)
      title.textContent = formsFeature.ruleDisplayName(item, kind);
  }

  function addNativeExtension(
    key,
    values = "",
    name = "",
    index = formsFeature.cfg().nativeExtensionEntries[key].length,
    remote = false,
  ) {
    const entry = formsFeature.newConfigFragment(values, name);
    if (remote) entry.remote = true;
    formsFeature
      .cfg()
      .nativeExtensionEntries[
        key
      ].splice(Math.max(0, Math.min(formsFeature.cfg().nativeExtensionEntries[key].length, index)), 0, entry);
    state.expandedEntries.add(
      formsFeature.entryKey("extensions:" + key, entry.id),
    );
    sessionFeature.save();
    layoutFeature.render();
    requestAnimationFrame(() => document
      .querySelector(
        'textarea[data-extension-key="' +
          key +
          '"][data-extension-id="' +
          entry.id +
          '"]',
      )
      ?.focus());
  }

  function addRuleAt(
    index,
    type = "domain_suffix",
    values = "",
    name = "",
  ) {
    const rule = {
      ...newRule(),
      ...formsFeature.newConfigFragment(values, name),
      type,
    };
    formsFeature
      .cfg()
      .rules.splice(
        Math.max(0, Math.min(index, formsFeature.cfg().rules.length)),
        0,
        rule,
      );
    state.expandedEntries.add(formsFeature.entryKey("rules", rule.id));
    state.activeRuleId = type === "ruleset" ? rule.id : null;
    sessionFeature.save();
    layoutFeature.render();
    if (type === "ruleset") {
      repositoryFeature.openRulePicker(rule.id);
    }
  }

  function chooseRuleTypeAt(index) {
    const types = [
      ...ruleTypesFor(state.project.client),
      ["custom", "自定义配置片段"],
      ["import", "导入片段…"],
    ];
    layoutFeature.modal(
      "添加分流规则",
      '<label class="field"><span>规则类型</span><select id="new-rule-type">' +
        formsFeature.options(types, "domain_suffix") +
        "</select></label>",
      formsFeature.button("取消", "close-modal") +
        formsFeature.button(
          "添加规则",
          "confirm-add-rule",
          "primary",
          'data-index="' + index + '"',
        ),
    );
  }

  return {
    collapseEntryEditors,
    refreshRuleLabel,
    addNativeExtension,
    addRuleAt,
    chooseRuleTypeAt,
  };
}
