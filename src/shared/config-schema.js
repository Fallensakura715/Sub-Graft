import singbox from "./schemas/sing-box.json" with { type: "json" };
import clash from "./schemas/clash.js";
import xray, { xrayRule } from "./schemas/xray.js";
import { iniSchemas, iniSectionName, iniLineKeywords, iniOptions, iniRuleTypes } from "./schemas/ini.js";
import {
  isObjectConfig,
  sharedSectionSubkeys,
  configSectionKeys,
  configSectionHasKey,
} from "./section-meta.js";

export {
  iniSectionName,
  iniLineKeywords,
  iniOptions,
  iniRuleTypes,
  isObjectConfig,
  sharedSectionSubkeys,
  configSectionKeys,
  configSectionHasKey,
};
export const configSchemas = { clash, singbox, xray, ...iniSchemas };
export const clashRuleTypes = "DOMAIN DOMAIN-SUFFIX DOMAIN-KEYWORD DOMAIN-REGEX GEOSITE IP-CIDR IP-CIDR6 IP-SUFFIX IP-ASN GEOIP SRC-GEOIP SRC-IP-ASN SRC-IP-CIDR SRC-IP-SUFFIX DST-PORT SRC-PORT IN-PORT IN-TYPE IN-USER IN-NAME PROCESS-PATH PROCESS-PATH-REGEX PROCESS-NAME PROCESS-NAME-REGEX UID NETWORK DSCP RULE-SET AND OR NOT SUB-RULE MATCH";

function isObject(value) {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

function valueType(value) {
  return Array.isArray(value) ? "array" : value === null ? "null" : typeof value;
}

export function schemaType(schema) {
  return schema?.type ?? (Object.hasOwn(schema ?? {}, "const") ? valueType(schema.const)
    : schema?.enum?.length ? valueType(schema.enum[0]) : undefined);
}

function resolve(client, schema) {
  if (!schema?.$ref) return schema || {};
  const key = schema.$ref.replace(/^#\/\$defs\//, "");
  return configSchemas[client].$defs?.[key] || {};
}

export function schemaChoices(schema = {}) {
  return schema.enum || (Object.hasOwn(schema, "const") ? [schema.const] : []);
}

function fitsType(value, type) {
  return !type || (type === "integer" ? Number.isInteger(value) : valueType(value) === type);
}

function mergeProperties(target, current) {
  for (const [key, schema] of Object.entries(current || {})) {
    const known = target[key];
    const choices = known && schemaChoices(known), more = schemaChoices(schema);
    target[key] = choices?.length && more.length ? { enum: [...new Set([...choices, ...more])] } : schema;
  }
}

// Resolve a node with its current discriminator and retain the choices that can change it.
export function schemaNode(client, input, value, allUnknown = false) {
  const schema = resolve(client, input);
  if (schema.variant) {
    const { key, variants, fallback } = schema.variant;
    const selected = value?.[key] ?? fallback;
    const properties = { ...schema.properties };
    if (selected !== undefined && Object.hasOwn(variants, selected)) mergeProperties(properties, variants[selected]);
    else if (allUnknown) for (const variant of Object.values(variants)) mergeProperties(properties, variant);
    return { ...schema, properties };
  }
  if (schema.allOf) {
    const properties = Object.create(null), required = new Set();
    for (const child of [schema, ...schema.allOf.map(item => schemaNode(client, item, value, allUnknown))]) {
      mergeProperties(properties, child.properties);
      for (const key of child.required || []) required.add(key);
    }
    return { ...schema, type: "object", properties, required: [...required],
      ...(schema.unevaluatedProperties === false ? { additionalProperties: false } : {}) };
  }
  const options = (schema.oneOf || schema.anyOf)?.map(item => resolve(client, item));
  if (!options) return schema;

  const objectOptions = options.filter(item => schemaType(item) === "object")
    .map(item => item.allOf ? schemaNode(client, item, value, allUnknown) : item);
  if (objectOptions.length === options.length) {
    const properties = Object.create(null);
    const selectors = new Set(objectOptions.flatMap(item => Object.entries(item.properties || {})
      .filter(([, field]) => Object.hasOwn(resolve(client, field), "const")).map(([key]) => key)));
    const matches = objectOptions.filter(item => [...selectors].every(key => {
      if (value?.[key] === undefined) return true;
      const choices = schemaChoices(resolve(client, item.properties?.[key]));
      return !choices.length || choices.includes(value[key]);
    }));
    const ranked = matches.find(item => (item.required || []).every(key => value?.[key] !== undefined));
    mergeProperties(properties, (ranked || matches[0])?.properties);
    if (allUnknown && matches.length > 1) for (const item of matches) mergeProperties(properties, item.properties);
    for (const item of objectOptions) for (const [key, field] of Object.entries(item.properties || {}))
      if (Object.hasOwn(resolve(client, field), "const")) mergeProperties(properties, { [key]: resolve(client, field) });
    const selected = ranked || matches[0];
    return { ...schema, type: "object", properties, required: selected?.required || [], additionalProperties: selected?.additionalProperties };
  }
  const selected = options.find(item => fitsType(value, schemaType(item))) || options[0];
  const variants = [...new Map(options.map(item => [schemaType(item), item])).values()];
  return { ...selected, variants };
}

function schemaChild(client, schema, key, value, allUnknown) {
  const node = schemaNode(client, schema, value, allUnknown);
  if (typeof key === "number") return node.items || {};
  if (node.properties && Object.hasOwn(node.properties, key)) return node.properties[key];
  if (isObject(node.additionalProperties)) return node.additionalProperties;
  return {};
}

export function schemaAt(client, path, data, root = configSchemas[client], allUnknown = false) {
  let schema = root;
  let value = data;
  for (const key of path) {
    schema = schemaChild(client, schema, key, value, allUnknown);
    value = value != null && typeof value === "object" && Object.hasOwn(value, key) ? value[key] : undefined;
  }
  return schemaNode(client, schema, value, allUnknown);
}

export function editorRootSchema(client, scope, section) {
  const schema = configSchemas[client];
  if (scope === "rule" && client === "xray") return xrayRule;
  if (client === "singbox") {
    if (scope === "rule") return { $ref: "#/$defs/Rule" };
    if (scope === "dns-rule") return { $ref: "#/$defs/DNSRule" };
  }
  if (scope === "outbound") {
    const items = schema?.properties?.outbounds?.items || schema?.properties?.proxies?.items;
    if (items) return items;
  }
  if (scope === "inbound") {
    const items = schema?.properties?.inbounds?.items;
    if (items) return items;
  }
  if (scope === "listener") {
    const items = schema?.properties?.listeners?.items;
    if (items) return items;
  }
  if (scope === "section-preview" || scope === "fragment") {
    const keys = configSectionKeys(client, section);
    if (keys.length && schema?.properties) {
      const properties = {};
      for (const key of keys) {
        if (!Object.hasOwn(schema.properties, key)) continue;
        let propSchema = schema.properties[key];
        const subkeys =
          scope === "section-preview"
            ? sharedSectionSubkeys[client]?.[key]?.[section]
            : null;
        if (subkeys) {
          const resolved = schemaNode(client, propSchema, undefined, true);
          if (resolved?.properties) {
            propSchema = {
              ...resolved,
              properties: Object.fromEntries(
                subkeys
                  .filter((sub) => Object.hasOwn(resolved.properties, sub))
                  .map((sub) => [sub, resolved.properties[sub]]),
              ),
            };
          }
        }
        properties[key] = propSchema;
      }
      return { ...schema, properties };
    }
  }
  return schema;
}
