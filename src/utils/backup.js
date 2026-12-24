import { getLocale, tx } from "../shared/i18n.js";

export function download(name, text, type = "text/plain") {
  const url = URL.createObjectURL(
    new Blob([text], { type: type + ";charset=utf-8" }),
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readUpload(accept) {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      try {
        resolve(await file.text());
      } catch {
        resolve(null);
      }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export function readFragmentUpload(ext, accept = "") {
  return readUpload(accept || (ext === "yaml" ? ".yaml,.yml,.txt" : `.${ext},.txt`));
}

export function encodeBase64Json(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const chunks = [];
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(""));
}

export function decodeBase64Json(rawText, locale = getLocale()) {
  const cleaned = String(rawText ?? "").replace(/\s+/g, "");
  if (!cleaned) {
    throw Error(tx("Base64 备份内容不能为空", "Base64 backup content cannot be empty", locale));
  }
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(cleaned) || cleaned.length % 4 === 1) {
    throw Error(tx("不是有效的 Base64 备份内容", "Invalid Base64 backup content", locale));
  }
  const normalized = cleaned.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  let binary;
  try {
    binary = atob(padded);
  } catch {
    throw Error(tx("不是有效的 Base64 备份内容", "Invalid Base64 backup content", locale));
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw Error(tx("Base64 备份不是有效的 UTF-8 文本", "Base64 backup is not valid UTF-8 text", locale));
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error(tx("Base64 解码后的内容不是有效的 JSON", "Decoded Base64 content is not valid JSON", locale));
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw Error(tx("不是有效的 SubGraft 备份内容", "Not a valid SubGraft backup", locale));
  }
  return data;
}

export function parseBackupText(rawText, locale = getLocale()) {
  const trimmed = String(rawText ?? "").trim();
  if (!trimmed) {
    throw Error(tx("备份内容不能为空", "Backup content cannot be empty", locale));
  }
  if (trimmed.startsWith("{")) {
    let data;
    try {
      data = JSON.parse(trimmed);
    } catch {
      throw Error(tx("备份 JSON 格式无效", "Invalid backup JSON format", locale));
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      throw Error(tx("不是有效的 SubGraft 备份内容", "Not a valid SubGraft backup", locale));
    }
    return { data, format: "json" };
  }
  return { data: decodeBase64Json(trimmed, locale), format: "base64" };
}
