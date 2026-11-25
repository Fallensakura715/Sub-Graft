import { clone, uid, defaultClient } from "../../shared/model.js";

export function createDnsActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "add-dns-server": {
        const dnsServerIndex = formsFeature.requestedAddIndex(
          el,
          c.dns.servers.length,
          0,
        );
        const dnsServer =
          state.project.client === "xray"
            ? {
                ...clone(defaultClient("xray").dns.servers[0]),
                id: uid(),
                address: "1.1.1.1",
              }
            : {
                ...clone(defaultClient("singbox").dns.servers[0]),
                id: uid(),
                tag: "dns-" + (c.dns.servers.length + 1),
              };
        c.dns.servers.splice(dnsServerIndex, 0, dnsServer);
        state.expandedEntries.add(
          formsFeature.entryKey("dns.servers", dnsServer.id),
        );
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-dns-server": {
        const removed = c.dns.servers[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("dns.servers", removed.id ?? i));
        c.dns.servers.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "add-dns-text-server": {
        const path = el.dataset.path;
        const index = formsFeature.requestedAddIndex(
          el,
          formsFeature.dnsTextServerValues(path).length,
          0,
        );
        state.pendingDnsServer = { client: state.project.client, path, index };
        state.expandedEntries.add(
          formsFeature.entryKey(formsFeature.dnsTextServerKind(path), index),
        );
        sessionFeature.checkpoint();
        layoutFeature.render();
        break;
      }
      case "delete-dns-text-server": {
        const path = el.dataset.path;
        const values = formsFeature.dnsTextServerValues(path);
        const pendingIndex =
          state.pendingDnsServer?.client === state.project.client &&
          state.pendingDnsServer.path === path
            ? state.pendingDnsServer.index
            : null;
        if (pendingIndex === i) {
          state.pendingDnsServer = null;
        } else {
          values.splice(
            i - (pendingIndex !== null && i > pendingIndex ? 1 : 0),
            1,
          );
        }
        formsFeature.setDnsTextServerValues(path, values);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "add-dns-rule": {
        const index = formsFeature.requestedAddIndex(el, c.dns.rules.length, 0);
        const rule = {
          id: uid(),
          type: "domain_suffix",
          values: "",
          action: "route",
          server: c.dns.final,
        };
        c.dns.rules.splice(index, 0, rule);
        state.expandedEntries.add(formsFeature.entryKey("dns.rules", rule.id));
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-dns-rule": {
        const removed = c.dns.rules[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("dns.rules", removed.id));
        c.dns.rules.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "add-dns-policy": {
        const policy = { id: uid(), domains: "", servers: "223.5.5.5" };
        c.dns.policies.splice(
          formsFeature.requestedAddIndex(el, c.dns.policies.length, 0),
          0,
          policy,
        );
        state.expandedEntries.add(
          formsFeature.entryKey("dns.policies", policy.id),
        );
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-dns-policy": {
        const removed = c.dns.policies[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("dns.policies", removed.id));
        c.dns.policies.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
    }
  }
  return Object.fromEntries(
    [
      "add-dns-server",
      "delete-dns-server",
      "add-dns-text-server",
      "delete-dns-text-server",
      "add-dns-rule",
      "delete-dns-rule",
      "add-dns-policy",
      "delete-dns-policy",
    ].map((action) => [action, handleAction]),
  );
}
