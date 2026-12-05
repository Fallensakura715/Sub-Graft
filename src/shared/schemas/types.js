export const string = { type: "string" };
export const integer = { type: "integer" };
export const boolean = { type: "boolean" };
export const number = { type: "number" };
export const object = (properties = {}) => ({ type: "object", properties });
export const array = items => ({ type: "array", items });
export const map = additionalProperties => ({ type: "object", additionalProperties });
export const choice = (...values) => ({ enum: values });
export const either = (...schemas) => ({ anyOf: schemas });
export const list = array(string);
export const scalarList = either(string, list);

export function fields(...groups) {
  return Object.fromEntries(groups.flatMap(([names, schema]) =>
    names.split(/\s+/).filter(Boolean).map(name => [name, schema])));
}

export function variant(key, common, variants, fallback) {
  const keys = Array.isArray(key) ? key : [key];
  const discriminator = Object.fromEntries(
    keys.map(k => [k, choice(...Object.keys(variants))]),
  );
  return {
    ...object({ ...common, ...discriminator }),
    variant: { key: keys[0], keys, variants, fallback },
  };
}
