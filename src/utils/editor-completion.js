import YAML from "yaml";
import {
  configSchemas,
  editorRootSchema,
  iniLineKeywords,
  iniOptions,
  iniRuleTypes,
  iniSectionName,
  mihomoRuleTypes,
  schemaAt,
  schemaChoices,
  schemaNode,
  schemaType,
} from "../shared/config-schema.js";

const tokenPattern =
  /"(?:[^"\\\r\n]|\\.)*"?|\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|[{}\[\]:,]|(?:[^\s{}\[\]:,"\/]|\/(?![\/\*]))+/g;
const at = (root, path) =>
  path.reduce(
    (value, key) =>
      value != null && Object.hasOwn(value, key) ? value[key] : undefined,
    root,
  );
const words = (text) => (text ? text.split(" ") : []);
const matches = (re, text) => re.exec(text)?.[0] || "";
const values = (schema) =>
  schemaChoices(schema).length
    ? schemaChoices(schema).map(String)
    : schemaType(schema) === "boolean"
      ? ["true", "false"]
      : [];

const shortKind = (client, schema) => {
  const node = schemaNode(client, schema);
  if (schemaChoices(node).length) return "enum";
  const type = schemaType(node);
  return (
    {
      boolean: "bool",
      integer: "int",
      number: "num",
      string: "str",
      array: "list",
      object: "obj",
    }[type] || ""
  );
};

const propKinds = (client, properties = {}) =>
  Object.fromEntries(
    Object.entries(properties).map(([key, schema]) => [
      key,
      shortKind(client, schema),
    ]),
  );

function scanJson(text) {
  const stack = [];
  let data;
  const add = (value) => {
    const frame = stack.at(-1);
    if (!frame) {
      data = value;
      return [];
    }
    if (frame.state !== "value") return null;
    const key = Array.isArray(frame.data) ? frame.data.length : frame.key;
    frame.data[key] = value;
    frame.state = "comma";
    return [...frame.path, key];
  };
  for (const [token] of text.matchAll(tokenPattern)) {
    if (token.startsWith("//") || token.startsWith("/*")) continue;
    const frame = stack.at(-1);
    if (token === "{" || token === "[") {
      const value = token === "{" ? Object.create(null) : [];
      const path = add(value);
      if (path)
        stack.push({
          data: value,
          path,
          state: token === "{" ? "key" : "value",
        });
    } else if (token === "}" || token === "]") {
      if (frame && Array.isArray(frame.data) === (token === "]")) stack.pop();
    } else if (token === ",") {
      if (frame) frame.state = Array.isArray(frame.data) ? "value" : "key";
    } else if (token === ":") {
      if (frame?.state === "colon") frame.state = "value";
    } else if (frame?.state === "key") {
      if (!token.startsWith('"') || !token.endsWith('"')) continue;
      try {
        frame.key = JSON.parse(token);
      } catch {
        continue;
      }
      frame.state = "colon";
    } else if (frame?.state === "value") {
      try {
        add(JSON.parse(token));
      } catch {
        add(token);
      }
    }
  }
  return { frame: stack.at(-1), data };
}

function jsonRoot(client, scope, section, data) {
  const schema = editorRootSchema(client, scope, section);
  if (scope === "node-import") {
    const items =
      schema.properties.outbounds?.items ||
      schemaNode(client, schema.properties.outbounds).items;
    if (Array.isArray(data)) return { type: "array", items };
    const outbound = schemaNode(client, items, data, true);
    if (!Object.hasOwn(data || {}, "outbounds"))
      return {
        ...schema,
        properties: {
          ...outbound.properties,
          outbounds: schema.properties.outbounds,
        },
      };
  }
  if (Array.isArray(data) && ["rule", "dns-rule"].includes(scope))
    return { type: "array", items: schema };
  return schema;
}

function isInsideJsonComment(text, position) {
  const before = text.slice(0, position);
  let last = null;
  for (const match of before.matchAll(tokenPattern)) {
    last = match;
  }
  if (!last) return false;
  const token = last[0];
  if (last.index + token.length !== position) return false;
  if (token.startsWith("//")) return true;
  if (token.startsWith("/*") && !token.endsWith("*/")) return true;
  return false;
}

function jsonCompletion(text, position, { client, scope, section }) {
  if (isInsideJsonComment(text, position)) return null;
  const partial = matches(/"?[\w$./-]*$/, text.slice(0, position));
  const start = position - partial.length,
    prefix = partial.replace(/^"/, "");
  const { frame } = scanJson(text.slice(0, start));
  if (!frame || !["key", "value"].includes(frame.state)) return null;
  const isKey = frame.state === "key";
  const tail = isKey
    ? matches(/^[\w$./-]*"?[ \t]*(?::[ \t]*)?/, text.slice(position))
    : matches(/^[\w$./-]*"?/, text.slice(position));
  const { data } = scanJson(text);
  const root = jsonRoot(client, scope, section, data);
  const path = isKey
    ? frame.path
    : [...frame.path, Array.isArray(frame.data) ? frame.data.length : frame.key];
  const shape = schemaAt(client, path, data, root, true);
  const existing = at(data, path);
  const fields = isKey
    ? Object.keys(shape.properties || {}).filter(
        (name) => !Object.hasOwn(existing || {}, name) || name === prefix,
      )
    : values(shape);
  const kinds = isKey
    ? propKinds(client, shape.properties)
    : Object.fromEntries(fields.map((name) => [name, "val"]));
  const numeric = ["number", "integer", "boolean"].includes(schemaType(shape));
  return {
    start,
    end: position + tail.length,
    prefix,
    fields,
    kinds,
    insert: (name) =>
      isKey ? JSON.stringify(name) + ": " : numeric ? name : JSON.stringify(name),
  };
}

function markerPath(node, marker, path = []) {
  if (node === marker) return path;
  if (node == null || typeof node !== "object") return null;
  if (Object.hasOwn(node, marker)) return path;
  for (const [key, child] of Object.entries(node)) {
    const found = markerPath(child, marker, [
      ...path,
      Array.isArray(node) ? Number(key) : key,
    ]);
    if (found) return found;
  }
  return null;
}

function yamlCompletion(
  text,
  position,
  { client, scope, section },
  lineStart,
  before,
) {
  const keyMatch = /^([ \t]*(?:-[ \t]+)?)([\w$.-]*)$/.exec(before);
  const valueMatch = keyMatch
    ? null
    : /^([ \t]*(?:-[ \t]+)?[\w$.-]+:[ \t]*)(["']?[\w./-]*)$/.exec(before);
  const match = keyMatch || valueMatch;
  if (!match || /^[ \t]*#/.test(text.slice(lineStart))) return null;
  const [, lead, partial] = match;
  const start = lineStart + lead.length;
  const tailText = text.slice(position);
  const rule = scope === "rule";
  const tail = matches(
    rule
      ? /^[\w-]*(?:,[ \t]*)?/
      : keyMatch
        ? /^[\w$.-]*[ \t]*(?::[ \t]*)?/
        : /^[\w./-]*["']?/,
    tailText,
  );
  const marker = "__subgraft_completion_cursor__";
  let data, path;
  try {
    const replacement = marker + (keyMatch ? ": " : "");
    const source =
      text.slice(0, start) + replacement + text.slice(position + tail.length);
    data = YAML.parseDocument(source, { logLevel: "silent" }).toJS({
      maxAliasCount: 20,
    });
    path = markerPath(data, marker);
  } catch {
    return null;
  }
  const listRule = path?.some(
    (part) => part === "rules" || part === "sub-rules",
  );
  if (rule || listRule) {
    const list = words(mihomoRuleTypes);
    return {
      start,
      end: position + matches(/^[\w-]*(?:,[ \t]*)?/, tailText).length,
      prefix: partial,
      fields: list,
      kinds: Object.fromEntries(list.map((name) => [name, "rule"])),
      insert: (name) => name + ",",
    };
  }
  if (!path) return null;
  let root = editorRootSchema(client, scope, section);
  if (scope === "node-import" && Array.isArray(data))
    root = configSchemas.mihomo.properties.proxies;
  const shape = schemaAt(client, path, data, root, true);
  const existing = at(data, path);
  const fields = keyMatch
    ? Object.keys(shape.properties || {}).filter(
        (name) => !Object.hasOwn(existing || {}, name) || name === partial,
      )
    : values(shape);
  const kinds = keyMatch
    ? propKinds(client, shape.properties)
    : Object.fromEntries(fields.map((name) => [name, "val"]));
  return {
    start,
    end: position + tail.length,
    prefix: partial.replace(/^["']/, ""),
    fields,
    kinds,
    insert: (name) =>
      keyMatch
        ? name + ": "
        : /^["']/.test(partial) || name === ""
          ? JSON.stringify(name)
          : name,
  };
}

function confCompletion(
  text,
  position,
  { client, scope, section },
  lineStart,
  before,
) {
  const schema = editorRootSchema(client, scope, section);
  const heading = /^[ \t]*\[([\w -]*)$/.exec(before);
  if (heading) {
    const fields = Object.keys(schema.properties);
    return {
      start: position - heading[1].length,
      end: position + matches(/^[\w -]*\]?/, text.slice(position)).length,
      prefix: heading[1],
      fields,
      kinds: Object.fromEntries(fields.map((name) => [name, "section"])),
      insert: (name) => name + "]",
    };
  }
  const title =
    [...text.slice(0, lineStart).matchAll(/^\s*\[([^\]\r\n]+)\]\s*$/gm)]
      .at(-1)?.[1]
      .trim() || "";
  const name = iniSectionName(client, title);
  const shape = configSchemas[client].properties[name];
  const isRule =
    scope === "rule" || ["rule", "filter_local"].includes(name.toLowerCase());
  const optionVal = /,\s*([\w-]+)\s*=\s*([\w.-]*)$/.exec(before);
  if (optionVal && !isRule && shape?.ini === "rows") {
    const options = /remote|plugin/i.test(name)
      ? iniOptions.remote
      : /group|policy/i.test(name)
        ? iniOptions.group
        : /proxy|server_local/i.test(name)
          ? iniOptions.node
          : {};
    const vals = values(options[optionVal[1]] || {});
    if (vals.length) {
      return {
        start: position - optionVal[2].length,
        end: position + matches(/^[\w.-]*/, text.slice(position)).length,
        prefix: optionVal[2],
        fields: vals,
        kinds: Object.fromEntries(vals.map((v) => [v, "val"])),
        insert: (key) => key,
      };
    }
  }
  const value = /^\s*([\w-]+)\s*=\s*([\w.-]*)$/.exec(before);
  if (value && !isRule) {
    const prefix = value[2],
      options = values(shape?.properties?.[value[1]] || {});
    if (name === "Proxy Group") options.push(...words(iniOptions.groupTypes));
    return {
      start: position - prefix.length,
      end: position + matches(/^[\w.-]*/, text.slice(position)).length,
      prefix,
      fields: options,
      kinds: Object.fromEntries(options.map((v) => [v, "val"])),
      insert: (key) => key,
    };
  }
  const option = /,\s*([\w-]*)$/.exec(before);
  if (option && !isRule && shape?.ini === "rows") {
    const prefix = option[1];
    const options = /remote|plugin/i.test(name)
      ? iniOptions.remote
      : /group|policy/i.test(name)
        ? iniOptions.group
        : /proxy|server_local/i.test(name)
          ? iniOptions.node
          : {};
    return {
      start: position - prefix.length,
      end:
        position + matches(/^[\w-]*[ \t]*(?:=[ \t]*)?/, text.slice(position)).length,
      prefix,
      fields: Object.keys(options),
      kinds: propKinds(client, options),
      insert: (key) => key + "=",
    };
  }
  const prefix = /^[ \t]*([\w-]*)$/.exec(before)?.[1];
  if (prefix === undefined) return null;
  const fields = isRule
    ? words(iniRuleTypes[client])
    : shape?.ini === "directives"
      ? Object.keys(shape.properties)
      : words(iniLineKeywords[client]?.[name]);
  const kinds = isRule
    ? Object.fromEntries(fields.map((k) => [k, "rule"]))
    : shape?.ini === "directives"
      ? propKinds(client, shape.properties)
      : Object.fromEntries(fields.map((k) => [k, "kw"]));
  return {
    start: position - prefix.length,
    end:
      position +
      matches(/^[\w-]*[ \t]*(?:[=,][ \t]*)?/, text.slice(position)).length,
    prefix,
    fields,
    kinds,
    insert: (key) =>
      key +
      (isRule ? "," : shape?.properties?.[key]?.ini === "flag" ? "" : " = "),
  };
}

export function editorCompletion(text, position, options) {
  const { format } = options;
  if (format === "json") return jsonCompletion(text, position, options);
  const lineStart = position ? text.lastIndexOf("\n", position - 1) + 1 : 0;
  const before = text.slice(lineStart, position);
  if (format === "yaml")
    return yamlCompletion(text, position, options, lineStart, before);
  if (format === "conf")
    return confCompletion(text, position, options, lineStart, before);
  return null;
}
