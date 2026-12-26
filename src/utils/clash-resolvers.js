import { CLASH_DNS_RESOLVERS, entryStateKey, isEntryEnabled, lines, uid } from "../shared/model.js";

const fields = Object.keys(CLASH_DNS_RESOLVERS);
const kind = (field) => "dns.textServers:dns." + field;

// Store the address with each field in UI metadata so duplicate resolver types
// can be reordered independently after a reload.
export function readResolvers(config, order = []) {
  const remaining = new Map(fields.map((field) => [field, lines(config.dns?.[field]).map((value) => ({
    id: uid(), field, value, enabled: isEntryEnabled(config, kind(field), value),
  }))]));
  const rows = [];
  function take(descriptor) {
    const field = typeof descriptor === "string" ? descriptor : descriptor?.field;
    const wanted = typeof descriptor === "string" ? "" : String(descriptor?.value ?? "");
    const queue = remaining.get(field);
    if (!queue) return;
    const index = wanted ? queue.findIndex((item) => item.value === wanted) : 0;
    if (index >= 0 && queue.length) rows.push(queue.splice(index, 1)[0]);
  }
  for (const field of order) take(field);
  for (const field of fields) {
    while (remaining.get(field).length) take(field);
  }
  return rows;
}

export function writeResolvers(config, rows) {
  const values = new Map(fields.map((field) => [field, []]));
  const order = [];
  for (const field of fields) {
    for (const value of lines(config.dns[field])) {
      delete config.entryEnabled?.[entryStateKey(kind(field), value)];
    }
  }
  for (const { field, value, enabled } of rows) {
    if (!values.has(field)) continue;
    for (const address of lines(value)) {
      values.get(field).push(address);
      order.push({ field, value: address });
      if (!enabled) (config.entryEnabled ??= {})[entryStateKey(kind(field), address)] = false;
    }
  }
  for (const [field, addresses] of values) config.dns[field] = addresses.join("\n");
  return order;
}
