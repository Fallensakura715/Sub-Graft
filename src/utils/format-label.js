import { getLocale, tx } from "../shared/i18n.js";
import { ruleTypeLabel, uid } from "../shared/model.js";

export function splitFieldLabel(text) {
  const str = String(text ?? "");
  const match = str.match(
    /^(.*?)\s*·\s*([A-Za-z\[(][A-Za-z0-9._\-\s&/()\[\]]*?)(（[^）]*）)?$/,
  );
  if (
    !match ||
    !match[1].trim() ||
    !/[A-Za-z]/.test(match[2]) ||
    (!/[一-鿿]/.test(match[1] + (match[3] || "")) && !/^[a-z\[]/.test(match[2]))
  )
    return null;
  return {
    main: match[1].trim(),
    key: match[2].trim(),
    tail: match[3] || "",
  };
}

export function plainLabel(text) {
  const parts = splitFieldLabel(text);
  if (!parts) return String(text ?? "");
  return parts.main + parts.tail + " " + parts.key;
}

function firstLine(value) {
  return (
    String(value ?? "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean) || ""
  );
}

export function ruleDisplayName(item, client = "clash", kind = "rules", locale = getLocale()) {
  const name = String(item?.name ?? "").trim();
  if (name) return name;
  if (kind === "dns.policies")
    return firstLine(item.domains) || firstLine(item.servers) || tx("未指定域名", "Unspecified Domain", locale);
  if (kind === "dns.rules") {
    if (item.type === "custom")
      return firstLine(item.values) || tx("自定义 DNS 规则", "Custom DNS Rule", locale);
    return firstLine(item.values) || item.type || tx("DNS 规则", "DNS Rule", locale);
  }
  if (item.type === "ruleset") {
    const source = item.sources?.[0];
    return source?.name || source?.tag || source?.path || source?.url || tx("规则集", "Ruleset", locale);
  }
  if (item.type === "custom") return firstLine(item.values) || tx("自定义配置", "Custom Config", locale);
  if (item.type === "all") return tx("全部流量", "All Traffic", locale);
  const native = item.nativeRule;
  return (
    firstLine(item.values) ||
    firstLine(
      native?.value ||
        native?.protocol ||
        native?.clash_mode ||
        native?.network ||
        native?.raw,
    ) ||
    (native?.ip_is_private
      ? tx("私有 IP", "Private IP", locale)
      : item.type
        ? ruleTypeLabel(item.type, client, locale)
        : tx("分流规则", "Routing Rule", locale))
  );
}

export const fragmentDisplayName = (item, locale = getLocale()) =>
  String(item?.name ?? "").trim() ||
  firstLine(
    String(item?.values ?? "")
      .split(/\r?\n/)
      .filter((line) => !/^\s*(?:\[[^\]]+\]\s*$|[#;])/.test(line))
      .join("\n"),
  ) ||
  firstLine(item?.values) ||
  tx("自定义配置", "Custom Config", locale);

export const newConfigFragment = (values = "", name = "") => ({
  id: uid(),
  name,
  values,
});

export function withAddRow(items, addPos, keyOf) {
  const list = (items || []).map((item, idx) => ({
    isAdd: false,
    item,
    idx,
    key: keyOf(item, idx),
  }));
  const pos = Math.max(0, Math.min(list.length, addPos ?? 0));
  list.splice(pos, 0, { isAdd: true, key: "__add_row__" });
  return list;
}
