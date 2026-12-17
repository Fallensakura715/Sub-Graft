// sing-box v1.15.0-beta.1: dns/router.go and protocol/*/outbound.go.
// Form names are read aliases; only the native key is written to JSON.
// Do not import the editor schema here: this module also runs in Workers.
export const singboxVersion = "1.15";
export const requiredTlsTypes = ["tuic", "anytls", "shadowtls", "hysteria2"];
export const hysteriaObfs = ["salamander", "gecko"];
export const tlsEnabled = { form: "tlsEnabled", key: "enabled", choices: [true] };
export const cacheFields = [
  { form: "cache", key: "disable_cache", invert: true, conflicts: ["optimistic"] },
  { form: "disableExpire", key: "disable_expire", conflicts: ["optimistic"] },
  { form: "optimistic", key: "optimistic", conflicts: ["disable_cache", "disable_expire"] },
];

export function usesTlsForm(type, isLx) {
  return isLx ? type === "hysteria2" : requiredTlsTypes.includes(type);
}

function active(value) {
  return value === true || value?.enabled === true;
}

export function cacheOptions(form) {
  const output = {};
  for (const { key, form: alias, invert } of cacheFields) {
    const enabled = invert ? !form[alias] : Boolean(form[alias]);
    if (key === "optimistic" && form.optimisticOptions) {
      output[key] = { ...form.optimisticOptions, enabled };
    } else if (enabled || invert) output[key] = enabled;
  }
  return output;
}

export function syncCacheOptions(form, dns) {
  for (const { key, form: alias, invert } of cacheFields) {
    form[alias] = invert ? !active(dns[key]) : active(dns[key]);
  }
  delete form.optimisticOptions;
  if (dns.optimistic && typeof dns.optimistic === "object") {
    const { enabled, ...rest } = dns.optimistic;
    form.optimisticOptions = rest;
  }
}

export function cacheChoices(dns, key) {
  const field = cacheFields.find((item) => item.key === key);
  if (!field) return;
  return field.conflicts.some((other) => active(dns?.[other])) ? [false] : [true, false];
}

export function blockedCacheFields(form) {
  const dns = cacheOptions(form);
  // Even inconsistent imported drafts must allow switching either side off.
  return cacheFields.filter(({ key }) => !active(dns[key]) && !cacheChoices(dns, key).includes(true))
    .map(({ form }) => form);
}

export function cacheConflict(dns) {
  return cacheFields.find(({ key }) => active(dns?.[key]) && !cacheChoices(dns, key).includes(true))?.key;
}

export function missingOutboundField(outbound) {
  if (!requiredTlsTypes.includes(outbound?.type)) return;
  if (!tlsEnabled.choices.includes(outbound.tls?.[tlsEnabled.key])) return "tls.enabled";
  if (outbound.type === "hysteria2" && outbound.obfs != null) {
    if (!hysteriaObfs.includes(outbound.obfs.type)) return "obfs.type";
    if (typeof outbound.obfs.password !== "string" || !outbound.obfs.password) return "obfs.password";
  }
}
