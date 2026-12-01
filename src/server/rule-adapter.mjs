import { isIP } from "node:net";
const supported = new Set([
  "DOMAIN",
  "DOMAIN-SUFFIX",
  "DOMAIN-KEYWORD",
  "IP-CIDR",
  "IP-CIDR6",
  "GEOIP",
  "DST-PORT",
  "USER-AGENT",
]);
const aliases = {
  HOST: "DOMAIN",
  "HOST-SUFFIX": "DOMAIN-SUFFIX",
  "HOST-KEYWORD": "DOMAIN-KEYWORD",
  "IP6-CIDR": "IP-CIDR6",
  "DEST-PORT": "DST-PORT",
};
export function normalizeList(text) {
  return String(text)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter((s) => s && !/^(#|;|\/\/)/.test(s))
    .map((s) => {
      if (s.includes(",")) {
        const [type, value, ...flags] = s.split(",").map((s) => s.trim()),
          upper = type.toUpperCase(),
          kind = Object.hasOwn(aliases, upper) ? aliases[upper] : upper;
        if (!supported.has(kind) || !value)
          throw Error("无法无损转换规则类型：" + type);
        return [kind, value, ...flags.filter((x) => x === "no-resolve")].join(
          ",",
        );
      }
      const [ip, prefix] = s.split("/");
      if (isIP(ip)) {
        if (
          prefix !== undefined &&
          (!/^\d+$/.test(prefix) || +prefix > (isIP(ip) === 6 ? 128 : 32))
        )
          throw Error("无效 IP CIDR：" + s);
        return (
          (isIP(ip) === 6 ? "IP-CIDR6" : "IP-CIDR") +
          "," +
          ip +
          "/" +
          (prefix ?? (isIP(ip) === 6 ? "128" : "32")) +
          ",no-resolve"
        );
      }
      if (s.startsWith("+.")) return "DOMAIN-SUFFIX," + s.slice(2);
      if (s.startsWith(".")) return "DOMAIN-SUFFIX," + s.slice(1);
      if (s.includes("*") || s.includes("?") || /[\s/:]/.test(s))
        throw Error("无法无损转换域名模式：" + s);
      return "DOMAIN," + s;
    })
    .join("\n");
}
export function inlineNormalizedList(normalized, policy) {
  return String(normalized || "")
    .split("\n")
    .filter(Boolean)
    .map((s) => {
      const [type, value, ...flags] = s.split(",");
      return [type, value, policy, ...flags].join(",");
    });
}
export function inlineList(text, policy) {
  return inlineNormalizedList(normalizeList(text), policy);
}
