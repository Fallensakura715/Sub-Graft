import { clone, uid, defaultClient } from "../../shared/model.js";

export function createGroupsActions({
  state,
  layout: layoutFeature,
  forms: formsFeature,
  session: sessionFeature,
}) {
  async function handleAction(a, el, c, i) {
    switch (a) {
      case "add-group": {
        const groupIndex = formsFeature.requestedAddIndex(
          el,
          c.groups.length,
          0,
        );
        const group = {
          ...clone(defaultClient(state.project.client).groups[0]),
          id: uid(),
          name: "策略组 " + (c.groups.length + 1),
        };
        c.groups.splice(groupIndex, 0, group);
        state.expandedEntries.add(formsFeature.entryKey("groups", group.id));
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-group": {
        const removed = c.groups[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("groups", removed.id ?? i));
        c.groups.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "add-balancer": {
        c.balancers ??= [];
        const index = formsFeature.requestedAddIndex(el, c.balancers.length, 0);
        const balancer = {
          id: uid(),
          tag: "balancer-" + (c.balancers.length + 1),
          selector: "",
          strategy: "random",
          fallbackTag: "",
        };
        c.balancers.splice(index, 0, balancer);
        state.expandedEntries.add(formsFeature.entryKey("balancers", balancer.id));
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-balancer": {
        const removed = c.balancers?.[i];
        if (removed)
          state.expandedEntries.delete(formsFeature.entryKey("balancers", removed.id ?? i));
        c.balancers?.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
      }
      case "delete-xray-node":
        c.nodes?.splice(i, 1);
        sessionFeature.markConfigCustom?.();
        sessionFeature.save();
        layoutFeature.render();
        break;
    }
  }
  return Object.fromEntries(
    [
      "add-group",
      "delete-group",
      "add-balancer",
      "delete-balancer",
      "delete-xray-node",
    ].map((action) => [action, handleAction]),
  );
}
