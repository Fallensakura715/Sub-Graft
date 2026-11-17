import { $, esc } from "../helpers.js";
import {
  CLIENTS,
  applyTemplate,
  uid,
  publicTemplate,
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
      "save-template",
      "save-template-confirm",
    ].map((action) => [action, handleAction]),
  );
}
