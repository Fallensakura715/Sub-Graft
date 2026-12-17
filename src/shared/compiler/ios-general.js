import { loonFields } from "../model/ios-fields.js";
import { parseIni } from "./ini.js";

export const sharesGeneral = (client) => client === "loon" || client === "shadowrocket";

// Never classify a disabled/empty form field as an extra just because it
// didn't appear in the latest output: the user may enable it again later.
const common = "hijack-dns proxy-test-url internet-test-url test-timeout skip-proxy bypass-tun";
const dnsFields = {
  loon: new Set(["dns-server", "doh-server", "doq-server"]),
  shadowrocket: new Set([
    "dns-server", "fallback-dns-server", "dns-fallback-system",
    "dns-direct-system", "dns-direct-fallback-proxy",
  ]),
};
const generalFields = {
  loon: new Set([
    ...common.split(" "),
    ...Object.values(loonFields).flatMap(({ key, aliases = [] }) => [key, ...aliases]),
    "ip-mode", "sni-sniffing", "disconnect-on-policy-change", "udp-fallback-mode",
    "allow-udp-proxy", "allow-wifi-access", "disable-stun", "enable-dns-hijack",
    "resource-parser", "ssid-trigger", "geoip-url", "ipasn-url", "real-ip",
  ]),
  shadowrocket: new Set([
    ...common.split(" "),
    "ipv6", "prefer-ipv6", "bypass-system", "icmp-auto-reply", "always-reject-url-rewrite",
    "use-local-host-item-for-proxy", "resource-timeout", "auto-update", "update-url",
    "tun-excluded-routes", "tun-included-routes", "always-real-ip", "dns-hijack",
    "private-ip-answer", "block-quic", "udp-policy-not-supported-behaviour",
  ]),
};

/** @returns {"general"|"dns"|"extra"} */
export function generalOwner(client, line) {
  const key = line.split("=", 1)[0].trim().toLowerCase();
  if (sharesGeneral(client)) {
    if (dnsFields[client].has(key)) return "dns";
    if (generalFields[client].has(key)) return "general";
  }
  return "extra";
}

// Older editors also stored sibling sections (e.g. [Module]) on this page.
// Without an explicit append marker, any [General], even empty, is a replacement.
export function isGeneralFragment(client, section, overrides, parsed) {
  if (!sharesGeneral(client) || section !== "general") return false;
  if (overrides?.generalMode === "append") return true;
  const names = Object.keys(parsed ?? parseIni(overrides?.general || ""));
  return names.length > 0 && names.every((name) => name && name.toLowerCase() !== "general");
}

export function clearSectionOverride(overrides, section) {
  if (!overrides) return;
  delete overrides[section];
  if (section === "general") delete overrides.generalMode;
}

/** Return the page owning a whole-section override, not an additive fragment. */
export function generalLock(client, overrides = {}) {
  if (!sharesGeneral(client)) return "";
  try {
    if (overrides?.general && !isGeneralFragment(client, "general", overrides)) return "general";
  } catch {
    return "general";
  }
  if (!overrides?.dns) return "";
  try {
    const parsed = parseIni(overrides.dns);
    return Object.keys(parsed).some((name) => name.toLowerCase() === "general") ? "dns" : "";
  } catch {
    return "dns";
  }
}
