import { reorder } from "../../shared/model.js";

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
      case "add-tun": {
        const entries = formsFeature.uiEntryOrder("inboundEntries"),
          tunIndex = entries.indexOf("tun");
        formsFeature.moveToInsertionIndex(
          entries,
          tunIndex,
          formsFeature.requestedAddIndex(el, entries.length, 0),
        );
        c.inbound.tun = true;
        state.expandedEntries.add(
          formsFeature.entryKey("inbound.entries", "tun"),
        );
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
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "mitm-host-up":
      case "mitm-host-down": {
        const hosts = dragFeature.sortableItems("mitm.hostnames");
        reorder(hosts, i, i + (a === "mitm-host-up" ? -1 : 1));
        state.pendingMitmHost = hosts.includes("");
        state.pendingMitmHostIndex = state.pendingMitmHost
          ? hosts.indexOf("")
          : null;
        c.mitm.hostname = hosts.filter(Boolean).join("\n");
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "generate-token":
        c.panel.secret = Array.from(
          crypto.getRandomValues(new Uint8Array(24)),
          (x) => x.toString(16).padStart(2, "0"),
        ).join("");
        sessionFeature.save();
        layoutFeature.render();
        sessionFeature.toast("已生成随机 Token，仅保留在当前会话。");
        break;
    }
  }
  return Object.fromEntries(
    [
      "add-tun",
      "add-mitm-host",
      "delete-mitm-host",
      "mitm-host-up",
      "mitm-host-down",
      "generate-token",
    ].map((action) => [action, handleAction]),
  );
}
