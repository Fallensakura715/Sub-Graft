import YAML from "yaml";
import { configSectionKeys } from "../../shared/section-meta.js";

export function createDisabledComments() {
  return {
    arrays: new Map(),
    maps: new Map(),
    extensions: new Map(),
  };
}

export function addArrayComment(comments, pathKey, index, block) {
  if (!comments || !block) return;
  let slots = comments.arrays.get(pathKey);
  if (!slots) {
    slots = new Map();
    comments.arrays.set(pathKey, slots);
  }
  let list = slots.get(index);
  if (!list) {
    list = [];
    slots.set(index, list);
  }
  list.push(String(block).trimEnd());
}

export function shiftArrayComments(comments, pathKey, delta) {
  if (!comments || !delta) return;
  const slots = comments.arrays.get(pathKey);
  if (!slots || !slots.size) return;
  const next = new Map();
  for (const [idx, list] of slots) {
    next.set(idx + delta, list);
  }
  comments.arrays.set(pathKey, next);
}

export function addMapComment(comments, pathKey, block) {
  if (!comments || !block) return;
  let list = comments.maps.get(pathKey);
  if (!list) {
    list = [];
    comments.maps.set(pathKey, list);
  }
  list.push(String(block).trimEnd());
}

export function addExtensionComment(comments, section, block) {
  if (!comments || !block) return;
  const trimmed = String(block).trim();
  if (!trimmed) return;
  let list = comments.extensions.get(section);
  if (!list) {
    list = [];
    comments.extensions.set(section, list);
  }
  list.push(trimmed);
}

export function commentOutLines(text, prefix = "# ") {
  return String(text ?? "")
    .trimEnd()
    .split(/\r?\n/)
    .map((l) => prefix + l)
    .join("\n");
}

export function hasApplicableComments(obj, comments, sectionFilter) {
  if (!comments) return false;
  const rootKeys = new Set(Object.keys(obj || {}));
  for (const [pathKey, slots] of comments.arrays) {
    if (!slots.size) continue;
    const rootKey = pathKey.split(".")[0];
    if (rootKeys.has(rootKey)) return true;
  }
  for (const [pathKey, list] of comments.maps) {
    if (!list.length) continue;
    const rootKey = pathKey.split(".")[0];
    if (rootKeys.has(rootKey)) return true;
  }
  if (sectionFilter) {
    if ((comments.extensions.get(sectionFilter) || []).length) return true;
  } else {
    for (const list of comments.extensions.values()) {
      if (list.length) return true;
    }
  }
  return false;
}

export function stringifyYamlWithComments(
  obj,
  comments,
  { client, sectionFilter } = {},
) {
  if (!hasApplicableComments(obj, comments, sectionFilter)) {
    return YAML.stringify(obj, { lineWidth: 0 });
  }
  const doc = new YAML.Document(obj);
  const toComment = (block) =>
    String(block)
      .trimEnd()
      .split(/\r?\n/)
      .map((l) => " " + l)
      .join("\n");
  const appendComment = (existing, added) =>
    existing ? existing + "\n" + added : added;

  for (const [pathKey, slotMap] of comments.arrays) {
    if (!slotMap.size) continue;
    const seq = doc.getIn(pathKey.split("."), true);
    if (!seq || !YAML.isSeq(seq)) continue;
    for (const [idx, blocks] of [...slotMap.entries()].sort(
      (a, b) => a[0] - b[0],
    )) {
      const text = blocks.map(toComment).join("\n");
      if (idx < seq.items.length) {
        seq.items[idx].commentBefore = appendComment(
          seq.items[idx].commentBefore,
          text,
        );
      } else {
        seq.comment = appendComment(seq.comment, text);
      }
    }
  }

  for (const [pathKey, blocks] of comments.maps) {
    if (!blocks.length) continue;
    const mapNode = doc.getIn(pathKey.split("."), true);
    if (!mapNode || !YAML.isMap(mapNode)) continue;
    mapNode.comment = appendComment(
      mapNode.comment,
      blocks.map(toComment).join("\n"),
    );
  }

  const extEntries = sectionFilter
    ? [[sectionFilter, comments.extensions.get(sectionFilter) || []]]
    : [...comments.extensions.entries()];
  const pairs = YAML.isMap(doc.contents) ? doc.contents.items : [];
  for (const [sec, blocks] of extEntries) {
    if (!blocks?.length) continue;
    const text = blocks.map(toComment).join("\n");
    let targetIdx = -1;
    if (client) {
      const secKeys = configSectionKeys(client, sec);
      for (let idx = pairs.length - 1; idx >= 0; idx--) {
        if (secKeys.includes(String(pairs[idx].key?.value ?? ""))) {
          targetIdx = idx;
          break;
        }
      }
    }
    if (targetIdx >= 0 && targetIdx + 1 < pairs.length) {
      const nextKey = pairs[targetIdx + 1].key;
      nextKey.commentBefore = appendComment(nextKey.commentBefore, text);
    } else {
      doc.comment = appendComment(doc.comment, text);
    }
  }

  return doc.toString({ lineWidth: 0 });
}
