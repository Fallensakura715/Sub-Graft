import { $ } from "../helpers.js";
import {
  SINGBOX_INBOUND_TYPES,
  MIHOMO_LISTENER_TYPES,
  XRAY_EXTRA_INBOUND_TYPES,
  newSingboxInbound,
  newMihomoListener,
  newXrayExtraInbound,
} from "../../shared/model.js";
import { readUpload } from "../backup.js";

function uniqueLabel(existing, base) {
  const taken = new Set(existing.map((x) => String(x || "").trim()).filter(Boolean));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(base + "-" + n)) n++;
  return base + "-" + n;
}

export function createNetworkActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
  drag: dragFeature,
  mitmViews: mitmViewsFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "open-add-inbound": {
        const index = formsFeature.requestedAddIndex(
          el,
          (c.inbounds || []).length,
          (c.inbounds || []).length,
        );
        const types = [
          ...SINGBOX_INBOUND_TYPES,
          ["custom", "自定义 JSON 入站"],
          ["import", "导入片段…"],
        ];
        layoutFeature.modal(
          "添加 sing-box 入站",
          '<label class="field"><span>入站类型</span>' +
            formsFeature.selectWrap(
              '<select id="new-inbound-type">' +
                formsFeature.options(types, "mixed") +
                "</select>",
            ) +
            "</label>",
          formsFeature.button("取消", "close-modal") +
            formsFeature.button(
              "添加入站",
              "confirm-add-inbound",
              "primary",
              'data-index="' + index + '"',
            ),
        );
        break;
      }
      case "confirm-add-inbound": {
        const type = $("#new-inbound-type")?.value || "mixed";
        c.inbounds ??= [];
        const insertAt = Math.max(0, Math.min(c.inbounds.length, Number.isInteger(i) ? i : c.inbounds.length));
        let item;
        if (type === "import") {
          const text = await readUpload(".json,.txt");
          if (text === null) break;
          item = { ...newSingboxInbound("custom", c.inbounds.length + 1), values: text };
        } else {
          item = newSingboxInbound(type, c.inbounds.length + 1);
          if (item.type !== "custom") {
            item.tag = uniqueLabel(
              c.inbounds.map((x) => x.tag),
              item.tag,
            );
          }
        }
        $("#modal").close();
        c.inbounds.splice(insertAt, 0, item);
        state.expandedEntries.add(formsFeature.entryKey("inbounds", item.id));
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-inbound": {
        const removed = c.inbounds?.[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("inbounds", removed.id ?? i));
        c.inbounds?.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "open-add-listener": {
        const index = formsFeature.requestedAddIndex(
          el,
          (c.listeners || []).length,
          (c.listeners || []).length,
        );
        const types = [
          ...MIHOMO_LISTENER_TYPES,
          ["custom", "自定义 YAML 监听"],
          ["import", "导入片段…"],
        ];
        layoutFeature.modal(
          "添加 Mihomo 监听入站",
          '<label class="field"><span>监听类型</span>' +
            formsFeature.selectWrap(
              '<select id="new-listener-type">' +
                formsFeature.options(types, "mixed") +
                "</select>",
            ) +
            "</label>",
          formsFeature.button("取消", "close-modal") +
            formsFeature.button(
              "添加监听",
              "confirm-add-listener",
              "primary",
              'data-index="' + index + '"',
            ),
        );
        break;
      }
      case "confirm-add-listener": {
        const type = $("#new-listener-type")?.value || "mixed";
        c.listeners ??= [];
        const insertAt = Math.max(0, Math.min(c.listeners.length, Number.isInteger(i) ? i : c.listeners.length));
        let item;
        if (type === "import") {
          const text = await readUpload(".yaml,.yml,.txt");
          if (text === null) break;
          item = { ...newMihomoListener("custom", c.listeners.length + 1), values: text };
        } else {
          item = newMihomoListener(type, c.listeners.length + 1);
          if (item.type !== "custom") {
            item.name = uniqueLabel(
              c.listeners.map((x) => x.name),
              item.name,
            );
          }
        }
        $("#modal").close();
        c.listeners.splice(insertAt, 0, item);
        state.expandedEntries.add(formsFeature.entryKey("listeners", item.id));
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-listener": {
        const removed = c.listeners?.[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("listeners", removed.id ?? i));
        c.listeners?.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "open-add-xray-inbound": {
        const index = formsFeature.requestedAddIndex(
          el,
          (c.extraInbounds || []).length,
          (c.extraInbounds || []).length,
        );
        const types = [
          ...XRAY_EXTRA_INBOUND_TYPES,
          ["custom", "自定义 JSON 入站"],
          ["import", "导入片段…"],
        ];
        layoutFeature.modal(
          "添加 Xray 扩展入站",
          '<label class="field"><span>入站类型</span>' +
            formsFeature.selectWrap(
              '<select id="new-xray-inbound-type">' +
                formsFeature.options(types, "socks") +
                "</select>",
            ) +
            "</label>",
          formsFeature.button("取消", "close-modal") +
            formsFeature.button(
              "添加入站",
              "confirm-add-xray-inbound",
              "primary",
              'data-index="' + index + '"',
            ),
        );
        break;
      }
      case "confirm-add-xray-inbound": {
        const type = $("#new-xray-inbound-type")?.value || "socks";
        c.extraInbounds ??= [];
        const insertAt = Math.max(
          0,
          Math.min(c.extraInbounds.length, Number.isInteger(i) ? i : c.extraInbounds.length),
        );
        let item;
        if (type === "import") {
          const text = await readUpload(".json,.txt");
          if (text === null) break;
          item = { ...newXrayExtraInbound("custom", c.extraInbounds.length + 1), values: text };
        } else {
          item = newXrayExtraInbound(type, c.extraInbounds.length + 1);
          if (item.type !== "custom") {
            const existingTags = [
              c.inbound?.socksTag || "socks-in",
              c.inbound?.httpTag || "http-in",
              c.inbound?.tunTag || "tun-in",
              c.inbound?.dnsTag || "dns-in",
              ...c.extraInbounds.map((x) => x.tag),
            ];
            item.tag = uniqueLabel(existingTags, item.tag);
          }
        }
        $("#modal").close();
        c.extraInbounds.splice(insertAt, 0, item);
        state.expandedEntries.add(formsFeature.entryKey("extraInbounds", item.id));
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-xray-inbound": {
        const removed = c.extraInbounds?.[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("extraInbounds", removed.id ?? i));
        c.extraInbounds?.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "add-mitm-host":
        state.pendingMitmHost = true;
        state.pendingMitmHostIndex = formsFeature.requestedAddIndex(
          el,
          dragFeature.sortableItems("mitm.hostnames").length,
          0,
        );
        state.expandedEntries.add(
          formsFeature.entryKey("mitm.hostnames", state.pendingMitmHostIndex),
        );
        sessionFeature.checkpoint();
        layoutFeature.render();
        break;
      case "delete-mitm-host": {
        const hosts = mitmViewsFeature.mitmHostValues();
        if (state.pendingMitmHost && i === state.pendingMitmHostIndex) {
          state.pendingMitmHost = false;
          state.pendingMitmHostIndex = null;
        } else {
          hosts.splice(
            i -
              (state.pendingMitmHost && i > state.pendingMitmHostIndex ? 1 : 0),
            1,
          );
          if (state.pendingMitmHost && i < state.pendingMitmHostIndex)
            state.pendingMitmHostIndex--;
        }
        c.mitm.hostname = hosts.filter(Boolean).join("\n");
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "generate-token":
        c.panel.secret = Array.from(
          crypto.getRandomValues(new Uint8Array(24)),
          (x) => x.toString(16).padStart(2, "0"),
        ).join("");
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("已生成随机 Token，仅保留在当前会话。");
        break;
    }
  }
  return Object.fromEntries(
    [
      "open-add-inbound",
      "confirm-add-inbound",
      "delete-inbound",
      "open-add-listener",
      "confirm-add-listener",
      "delete-listener",
      "open-add-xray-inbound",
      "confirm-add-xray-inbound",
      "delete-xray-inbound",
      "add-mitm-host",
      "delete-mitm-host",
      "generate-token",
    ].map((action) => [action, handleAction]),
  );
}
