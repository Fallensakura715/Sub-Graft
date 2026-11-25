import { $ } from "../helpers.js";
import { CLIENTS } from "../../shared/model.js";
import { readUpload } from "../backup.js";

export function createSubscriptionsActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
}) {
  async function handleAction(a, _el, c) {
    switch (a) {
      case "import-nodes": {
        const format = CLIENTS[state.project.client].ext;
        layoutFeature.modal(
          "导入 " + CLIENTS[state.project.client].name + " 节点",
          formsFeature.codeEditor(
            "",
            format,
            "node-import",
            'id="node-source" placeholder="粘贴当前客户端原生配置或节点列表"',
            14,
          ),
          formsFeature.button("选择文件", "node-file") +
            formsFeature.button("取消", "close-modal") +
            formsFeature.button("解析并导入", "parse-nodes", "primary"),
          "node-import",
        );
        break;
      }
      case "node-file": {
        const text = await readUpload(".yaml,.yml,.json,.conf,.txt");
        if (text !== null) {
          $("#node-source").value = text;
          $("#node-source").dispatchEvent(new Event("input", { bubbles: true }));
        }
        break;
      }
      case "parse-nodes": {
        const d = await sessionFeature.api("/api/parse-nodes", {
          client: state.project.client,
          text: $("#node-source").value,
        });
        c.nodes = d.nodes;
        if (!state.project.subscriptions.some((s) => s.url)) {
          c.backendDefault = false;
          c.templateId ||= "custom";
          if (c.templateId === "custom") c.templateName = "自定义配置";
        }
        c.nodeWarnings = d.warnings;
        $("#modal").close();
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("导入 " + d.nodes.length + " 个节点。");
        break;
      }
    }
  }
  return Object.fromEntries(
    ["import-nodes", "node-file", "parse-nodes"].map((action) => [
      action,
      handleAction,
    ]),
  );
}
