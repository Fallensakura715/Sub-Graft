import { $, esc } from "../helpers.js";
import {
  CLIENTS,
  applyTemplate,
  uid,
  publicTemplate,
  selectedTemplate,
} from "../../shared/model.js";

export function createTemplatesActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "template-tab":
        state.templateTab = el.dataset.tab;
        layoutFeature.render();
        break;
      case "use-template":
        if (c.templateId) {
          layoutFeature.modal(
            "替换当前客户端模板",
            "<p>会替换 " +
              CLIENTS[state.project.client].name +
              " 的 DNS、规则与策略组。其他客户端配置不受影响。</p>",
            formsFeature.button("取消", "close-modal") +
              formsFeature.button(
                "使用此模板",
                "confirm-template",
                "primary",
                'data-id="' + el.dataset.id + '"',
              ),
          );
        } else {
          await sessionFeature.installTemplate(el.dataset.id);
          formsFeature.cfg().backendDefault = false;
          state.appView = "config";
          state.page = "rules";
          sessionFeature.save();
          layoutFeature.render();
        }
        break;
      case "confirm-template":
        await sessionFeature.installTemplate(el.dataset.id);
        formsFeature.cfg().backendDefault = false;
        $("#modal").close();
        state.appView = "config";
        state.page = "rules";
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "use-custom-template":
        applyTemplate(state.project, "custom");
        formsFeature.cfg().backendDefault = false;
        state.appView = "config";
        state.page = "rules";
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "rules-page":
        state.appView = "config";
        state.page = "rules";
        layoutFeature.render();
        break;
      case "reset-template": {
        const template = selectedTemplate(state.project);
        if (!template) break;
        layoutFeature.modal(
          "恢复模板默认值",
          "<p>将 <strong>" + esc(CLIENTS[state.project.client].name) +
            "</strong> 恢复为「<strong>" + esc(template.name) +
            "</strong>」的默认配置。规则、DNS、策略组等修改会被替换；订阅、节点和其他客户端的配置会保留。</p>",
          formsFeature.button("取消", "close-modal") +
            formsFeature.button("确认恢复", "confirm-reset-template", "primary", 'data-id="' + esc(template.id) + '"'),
          "reset-template",
        );
        break;
      }
      case "confirm-reset-template": {
        const client = state.project.client;
        const template = selectedTemplate(state.project);
        if (!template || template.id !== el.dataset.id) break;
        el.disabled = true;
        try {
          await sessionFeature.resetTemplate(template.id);
          const modal = $("#modal");
          if (modal.dataset.kind === "reset-template") modal.close();
          layoutFeature.render();
          sessionFeature.toast(CLIENTS[client].name + " 已恢复模板默认值。");
        } finally {
          el.disabled = false;
        }
        break;
      }
      case "save-template":
        layoutFeature.modal(
          "保存为自定义模板",
          '<label class="field"><span>模板名称</span><input id="template-name" value="' +
            esc(
              c.templateName === "尚未选择模板"
                ? "我的模板"
                : c.templateName + " · 自定义",
            ) +
            '"></label><p class="section-note">只保存 ' +
            CLIENTS[state.project.client].name +
            " 的配置，排除敏感字段。</p>",
          formsFeature.button("取消", "close-modal") +
            formsFeature.button("保存模板", "save-template-confirm", "primary"),
        );
        break;
      case "save-template-confirm": {
        const name = $("#template-name").value.trim();
        if (!name) throw Error("请填写模板名称");
        state.project.customTemplates.push({
          id: uid(),
          client: state.project.client,
          name,
          config: publicTemplate(c),
        });
        $("#modal").close();
        state.templateTab = "custom";
        state.appView = "settings";
        state.page = "templates";
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("自定义模板已保存。");
        break;
      }
    }
  }
  return Object.fromEntries(
    [
      "template-tab",
      "use-template",
      "confirm-template",
      "use-custom-template",
      "rules-page",
      "reset-template",
      "confirm-reset-template",
      "save-template",
      "save-template-confirm",
    ].map((action) => [action, handleAction]),
  );
}
