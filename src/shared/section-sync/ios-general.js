import { clearSectionOverride, generalLock, generalOwner } from "../compiler/ios-general.js";
import { parseIni } from "../compiler/ini.js";
import { canonicalChoice, loonFields } from "../model/ios-fields.js";
import { canonicalEqual, iniSectionLookup } from "./helpers.js";

function canonicalLine(client, line) {
  const i = line.indexOf("=");
  const key = (i < 0 ? line : line.slice(0, i)).trim().toLowerCase();
  const raw = i < 0 ? "" : line.slice(i + 1).trim();
  const field = client === "loon" && Object.values(loonFields).find(
    (field) => field.key === key || field.aliases?.includes(key),
  );
  const value = field?.kind === "choice" ? canonicalChoice(field, raw) || raw : raw;
  return [field?.key || key, value.includes('"') ? value : value.split(",").map((part) => part.trim()).join(",")];
}

/** @typedef {{kind:"form"} | {kind:"extra"|"raw", text:string}} GeneralSync */
/** @returns {GeneralSync} Only a non-representable managed directive needs a raw override. */
function generalSync(client, lines, generated, previous) {
  const expected = new Map(generated.map((line) => canonicalLine(client, line)));
  const seen = new Set();
  const extras = [];
  const socks = loonFields.wifiSocksPort;
  const hasCurrent = client === "loon" && lines.some((line) =>
    line.split("=", 1)[0].trim().toLowerCase() === socks.key,
  );
  for (const line of lines) {
    if (hasCurrent && socks.aliases.includes(line.split("=", 1)[0].trim().toLowerCase())) continue;
    const [key, value] = canonicalLine(client, line);
    if (generalOwner(client, line) === "extra" && !expected.has(key)) {
      extras.push(line);
      continue;
    }
    if (seen.has(key) || expected.get(key) !== value) {
      return { kind: "raw", text: "[General]\n" + lines.join("\n") + "\n" };
    }
    seen.add(key);
  }
  // Missing keys in a pasted snippet need not reset the other editor. But
  // if the user explicitly deleted a generated directive, do not put it back.
  for (const line of previous) {
    const [key] = canonicalLine(client, line);
    if (expected.has(key) && !seen.has(key)) {
      return { kind: "raw", text: "[General]\n" + lines.join("\n") + "\n" };
    }
  }
  return extras.length
    ? { kind: "extra", text: "[General]\n" + extras.join("\n") + "\n" }
    : { kind: "form" };
}

// Both editors include [General]. Leave the separate [Host] override alone
// when the user edited only General; never replay a stale second copy.
export function clearSharedGeneral(next) {
  const overrides = next.sectionOverrides;
  if (!overrides) return;
  clearSectionOverride(overrides, "general");
  if (!overrides.dns) return;
  const host = iniSectionLookup(parseIni(overrides.dns), "Host");
  if (host) overrides.dns = "[Host]\n" + host.join("\n") + "\n";
  else delete overrides.dns;
}

export function saveSharedGeneral(next, client, parsed, compiled, baseline, previousOverrides, generalSlice = parsed) {
  const generated = parseIni(compiled?.text || "");
  const input = Object.entries(parsed)
    .filter(([name]) => name.toLowerCase() === "general")
    .flatMap(([, rows]) => rows);
  const output = iniSectionLookup(generated, "General") || [];
  // A replacement also owns absent keys. The first deletion is visible in
  // the baseline; on subsequent saves only the form still contains that key.
  const previous = generalLock(client, previousOverrides)
    ? output
    : iniSectionLookup(baseline, "General") || [];
  const result = generalSync(client, input, output, previous);
  const fragments = result.kind === "form" ? [] : [result.text];
  // The DNS editor doesn't display sibling sections. Preserve those from
  // the previous General override instead of treating them as deleted.
  for (const [name, rows] of Object.entries(generalSlice)) {
    if (name.toLowerCase() === "general" || canonicalEqual(generated[name], rows)) continue;
    fragments.push("[" + name + "]\n" + rows.join("\n") + "\n");
  }
  clearSectionOverride(next.sectionOverrides, "general");
  if (!fragments.length) return true;
  const overrides = next.sectionOverrides ??= {};
  overrides.general = fragments.join("\n");
  if (result.kind !== "raw") overrides.generalMode = "append";
  return false;
}

// A host-only edit is not a request to replace [General]. Compare just the
// [Host] rows, so a successful form sync never leaves an obsolete override.
export function saveSharedHost(next, parsed, compiled) {
  const host = iniSectionLookup(parsed, "Host") || [];
  const effective = iniSectionLookup(parseIni(compiled?.text || ""), "Host") || [];
  if (canonicalEqual(host, effective)) return true;
  (next.sectionOverrides ??= {}).dns = "[Host]\n" + host.join("\n") + "\n";
  return false;
}
