// Keep a bounded in-memory undo/redo history; credentials never enter browser storage through it.
export function createEditHistory(limit = 50) {
  let current = null;
  let lastGroup = undefined;
  const past = [];
  const future = [];

  const serialize = (snapshot) => {
    const { client, ...project } = snapshot.project;
    return { client, content: JSON.stringify({ ...snapshot, project }) };
  };

  const restore = (entry) => {
    const snapshot = JSON.parse(entry.content);
    snapshot.project.client = entry.client;
    return snapshot;
  };

  return {
    record(snapshot, group) {
      const next = serialize(snapshot);
      if (current && current.content !== next.content) {
        if (!group || group !== lastGroup) {
          past.push(current);
          if (past.length > limit) past.shift();
        }
        future.length = 0;
        lastGroup = group;
      }
      current = next;
    },
    replaceCurrent(snapshot) {
      current = serialize(snapshot);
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
    undoCount() {
      return past.length;
    },
    redoCount() {
      return future.length;
    },
    clear() {
      past.length = 0;
      future.length = 0;
      lastGroup = undefined;
    },
  };
}
