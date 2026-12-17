// Keep a bounded in-memory undo/redo history; credentials never enter browser storage through it.
export function createEditHistory(limit = 50) {
  let current = null;
  let lastGroup = undefined;
  const past = [];
  const future = [];

  // Serialize client slices separately: a sync can pin a changed client in
  // all 50 entries without parsing or copying every other client's nodes.
  const clientFields = ["manualNodesTextByClient", "manualFormatsByClient", "manualNodesErrorsByClient", "manualNodesWarningsByClient"];
  const serialize = ({ project: { client, clients, subscriptions, ...project }, liveClientsBySub, unhydratedClients, ...rest }) => {
    const slices = {};
    for (const [id, config] of Object.entries(clients || {})) {
      const part = { config, pending: unhydratedClients?.includes(id) || undefined };
      for (const key of clientFields) part[key] = rest[key]?.[id];
      // Edited source nodes and their snapshot provenance belong to this
      // client. A same-ID replacement URL must not inherit an older edit.
      for (const sub of subscriptions || []) {
        const nodes = sub.nodesByClient?.[id];
        if (nodes) (part.edits ??= []).push({
          id: sub.id, url: sub.url, nodes, base: sub.editBases?.[id],
          live: liveClientsBySub?.[sub.id]?.includes(id),
        });
      }
      const json = JSON.stringify(part);
      slices[id] = json === current?.slices[id] ? current.slices[id] : json;
    }
    for (const key of clientFields) delete rest[key];
    return {
      client, slices,
      scope: JSON.stringify([project.publicationScope, project.backend, subscriptions?.map(({ id, name, url }) => [id, name, url])]),
      sources: JSON.stringify({
        subscriptions: subscriptions?.map(({ nodesByClient, editBases, ...source }) => source),
        liveClientsBySub,
      }),
      content: JSON.stringify({ ...rest, project }),
    };
  };

  const restore = (entry) => {
    const snapshot = JSON.parse(entry.content);
    const { subscriptions, liveClientsBySub } = JSON.parse(entry.sources);
    if (subscriptions) snapshot.project.subscriptions = subscriptions;
    if (liveClientsBySub) snapshot.liveClientsBySub = liveClientsBySub;
    const byId = new Map(subscriptions?.map((source) => [source.id, source]));
    for (const [id, json] of Object.entries(entry.slices)) {
      const { config, pending, edits, ...fields } = JSON.parse(json);
      (snapshot.project.clients ??= {})[id] = config;
      for (const edit of edits || []) {
        const sub = byId.get(edit.id);
        if (!sub || sub.url !== edit.url) continue;
        (sub.nodesByClient ??= {})[id] = edit.nodes;
        if (edit.base) (sub.editBases ??= {})[id] = edit.base;
        if (!edit.live && liveClientsBySub?.[sub.id]) {
          liveClientsBySub[sub.id] = liveClientsBySub[sub.id].filter((client) => client !== id);
        }
      }
      if (pending) (snapshot.unhydratedClients ??= []).push(id);
      for (const [key, value] of Object.entries(fields)) (snapshot[key] ??= {})[id] = value;
    }
    snapshot.project.client = entry.client;
    return snapshot;
  };

  const same = (a, b) => a.content === b.content && a.sources === b.sources &&
    Object.keys(a.slices).length === Object.keys(b.slices).length &&
    Object.keys(a.slices).every((id) => a.slices[id] === b.slices[id]);

  return {
    record(snapshot, group) {
      const next = serialize(snapshot);
      if (current && !same(current, next)) {
        if (!group || group !== lastGroup) {
          past.push(current);
          if (past.length > limit) past.shift();
        }
        future.length = 0;
        lastGroup = group;
      }
      current = next;
    },
    replaceCurrent(snapshot, { afterSync = false } = {}) {
      const next = serialize(snapshot);
      if (afterSync && current) {
        const changed = Object.keys(next.slices).filter((id) => current.slices[id] !== next.slices[id]);
        for (const stack of [past, future]) {
          let adjacent = next;
          for (let i = stack.length - 1; i >= 0; --i) {
            const entry = stack[i];
            // Never replay across a project, backend or shared source change.
            if (entry.scope !== current.scope) {
              stack.splice(0, i + 1);
              break;
            }
            entry.scope = next.scope;
            entry.sources = next.sources;
            for (const id of changed) entry.slices[id] = next.slices[id];
            if (same(entry, adjacent)) stack.splice(i, 1);
            else adjacent = entry;
          }
        }
      }
      current = next;
      lastGroup = undefined;
    },
    endGroup() {
      lastGroup = undefined;
    },
    undo() {
      const previous = past.pop();
      if (!previous) return undefined;
      if (current) {
        future.push(current);
        if (future.length > limit) future.shift();
      }
      current = previous;
      lastGroup = undefined;
      return restore(previous);
    },
    redo() {
      const next = future.pop();
      if (!next) return undefined;
      if (current) {
        past.push(current);
        if (past.length > limit) past.shift();
      }
      current = next;
      lastGroup = undefined;
      return restore(next);
    },
    canUndo() {
      return past.length > 0;
    },
    canRedo() {
      return future.length > 0;
    },
  };
}
