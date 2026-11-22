// Keep a bounded in-memory history; credentials never enter browser storage through it.
export function createEditHistory(limit = 30) {
  let current, lastGroup;
  const past = [];
  return {
    record(snapshot, group) {
      const { client, ...project } = snapshot.project;
      const content = JSON.stringify({ ...snapshot, project });
      if (current && current.content !== content) {
        if (!group || group !== lastGroup) {
          past.push(current);
          if (past.length > limit) past.shift();
        }
        lastGroup = group;
      }
      current = { client, content };
    },
    endGroup() { lastGroup = undefined; },
    undo() {
      const previous = past.pop();
      if (!previous) return;
      current = previous;
      lastGroup = undefined;
      const snapshot = JSON.parse(previous.content);
      snapshot.project.client = previous.client;
      return snapshot;
    },
  };
}
