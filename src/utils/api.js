export async function apiRequest(path, data, { base = '', headers = {} } = {}) {
  const res = await fetch(
    base + path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json", ...headers },
          body: JSON.stringify(data),
        }
      : { headers },
  );
  const raw = await res.text();
  let json;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    if (!res.ok) {
      throw Error(`服务请求失败（HTTP ${res.status}）`);
    }
    throw Error("服务返回了无法解析的响应内容");
  }
  if (!res.ok || json.error)
    throw Error(json.error || `请求失败（HTTP ${res.status}）`);
  return json;
}
