import { $ } from "../helpers.js";
import { CLIENTS, uid } from "../../shared/model.js";
import { readUpload } from "../backup.js";

export function createSubscriptionsActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "add-subscription":
        state.project.subscriptions.push({
          id: uid(),
          name: "订阅 " + (state.project.subscriptions.length + 1),
          url: "",
        });
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "delete-subscription":
        state.project.subscriptions.splice(i, 1);
        sessionFeature.save();
        layoutFeature.render();
        break;
      case "check-backend": {
        el.disabled = true;
        $("#backend-status").textContent = "连接中…";
        try {
          const d = await sessionFeature.api("/api/backend-check", {
            backend: state.project.backend,
          });
          $("#backend-status").textContent = d.version || "已连接";
        } catch (e) {
          $("#backend-status").textContent = e.message;
        } finally {
          el.disabled = false;
        }
        break;
      }
      case "fetch-nodes": {
        el.disabled = true;
        el.textContent = "正在获取…";
        const key = state.project.client;
        try {
          const d = await sessionFeature.api("/api/convert", {
            client: key,
            backend: state.project.backend,
            urls: state.project.subscriptions.map((s) => s.url).filter(Boolean),
          });
          state.project.clients[key].nodes = d.nodes;
          state.project.clients[key].nodeWarnings = d.warnings;
          sessionFeature.save();
          layoutFeature.render();
          sessionFeature.toast("已获取 " + d.nodes.length + " 个节点。");
        } finally {
          el.disabled = false;
          el.textContent = "获取节点";
        }
        break;
      }
      case "import-nodes":
        {
          const format =
            state.project.client === "mihomo"
              ? "yaml"
              : state.project.client === "singbox"
                ? "json"
                : "conf";
          layoutFeature.modal(
            "导入 " + CLIENTS[state.project.client].name + " 节点",
            formsFeature.codeEditor(
              "",
              format,
              "node-import",
              'id="node-source" placeholder="粘贴当前客户端原生配置或节点列表"',
              14,
            ) +
              '<div class="row">' +
              formsFeature.button("选择文件", "node-file") +
              "</div>",
            formsFeature.button("取消", "close-modal") +
              formsFeature.button("解析并导入", "parse-nodes", "primary"),
          );
        }
        break;
      case "node-file": {
        const text = await readUpload(".yaml,.yml,.json,.conf,.txt");
        if (text !== null) {
          $("#node-source").value = text;
          $("#node-source").dispatchEvent(
            new Event("input", { bubbles: true }),
          );
        }
        break;
      }
      case "parse-nodes": {
        const d = await sessionFeature.api("/api/parse-nodes", {
          client: state.project.client,
          text: $("#node-source").value,
        });
        c.nodes = d.nodes;
        if (!state.project.subscriptions.some(s => s.url)) {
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
    [
      "add-subscription",
      "delete-subscription",
      "check-backend",
      "fetch-nodes",
      "import-nodes",
      "node-file",
      "parse-nodes",
    ].map((action) => [action, handleAction]),
  );
}
