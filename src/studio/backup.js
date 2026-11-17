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
    input.onchange = async () =>
      resolve(input.files?.[0] ? await input.files[0].text() : null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

const toBase64 = (data) => {
  let value = "";
  for (const byte of data) value += String.fromCharCode(byte);
  return btoa(value);
};
const fromBase64 = (value) =>
  Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

export async function encryptedBackup(project, passphrase) {
  if (passphrase.length < 12) throw Error("加密密码至少 12 个字符。");
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(project)),
  );
  return JSON.stringify(
    {
      format: "subscription-studio-encrypted",
      version: 1,
      kdf: "PBKDF2-SHA-256",
      iterations: 250000,
      cipher: "AES-256-GCM",
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(ciphertext)),
    },
    null,
    2,
  );
}

export async function decryptBackup(data, passphrase) {
  if (
    data.version !== 1 ||
    data.kdf !== "PBKDF2-SHA-256" ||
    data.iterations !== 250000 ||
    data.cipher !== "AES-256-GCM"
  )
    throw Error("不支持此加密备份版本。");
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: fromBase64(data.salt),
      iterations: data.iterations,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
  try {
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(data.iv) },
      key,
      fromBase64(data.ciphertext),
    );
    return JSON.parse(new TextDecoder().decode(plaintext));
  } catch {
    throw Error("解密失败，请检查密码或备份文件。");
  }
}
