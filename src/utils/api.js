export async function apiRequest(path, data) {
  const res = await fetch(
    path,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {},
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
