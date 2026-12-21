import { isEnglish, parseAcceptLanguage } from "../shared/i18n.js";

export { parseAcceptLanguage };

const EXACT_TRANSLATIONS = new Map([
  ["密码带引号的节点只保留在 Quantumult X，其他格式已跳过。", "Nodes with quoted passwords were kept in Quantumult X only."],
  ["Quantumult X 转换无法保留含逗号的密码，已跳过这些节点。", "Skipped nodes whose passwords contain commas that cannot be preserved in Quantumult X."],
  // handler.mjs
  ["请求正文不是有效的 JSON", "Request body is not valid JSON"],
  ["请求正文须为 JSON 对象", "Request body must be a JSON object"],
  ["请求超过 12 MB", "Request exceeds the 12 MB size limit"],
  ["未知客户端", "Unknown client"],
  ["缺少客户端配置", "Missing client configuration"],
  ["请求地址无效", "Invalid request URL"],
  ["订阅链接不存在或已撤销", "Subscription link does not exist or has been revoked"],
  ["拒绝跨站请求", "Cross-site requests are not allowed"],
  ["仅接受 JSON 请求", "Only JSON requests are accepted"],
  ["节点正文超过大小限制", "Node payload exceeds size limit"],
  ["接口不存在", "Endpoint not found"],
  ["不支持该请求", "Method not allowed"],
  ["文件不存在", "File not found"],
  ["服务暂不可用", "Service temporarily unavailable"],

  // server.mjs
  ["无效路径", "Invalid path"],
  ["发布存储初始化或清理失败", "Failed to initialize or clean up publication storage"],

  // worker-core.mjs
  ["D1 发布数据库尚未初始化", "D1 publication database is not initialized yet"],
  ["发布存储繁忙，请稍后重试", "Publication storage is busy; please retry shortly"],
  ["D1 发布对象不存在", "D1 publication object does not exist"],
  ["Workers 后端缺少数据库配置：请绑定 D1（DB）或配置 SUBGRAFT_DATABASE_URL（Turso libSQL / PostgreSQL）", "Workers backend is missing database configuration: bind D1 (DB) or set SUBGRAFT_DATABASE_URL (Turso libSQL / PostgreSQL)"],
  ["Workers 后端缺少 D1 数据库绑定 DB", "Workers backend is missing the D1 database binding (DB)"],
  ["Workers 后端的 SUBGRAFT_DB_DRIVER 须为 d1、libsql 或 postgres", "Workers backend SUBGRAFT_DB_DRIVER must be d1, libsql, or postgres"],
  ["Workers 后端缺少有效的 libSQL 连接地址（SUBGRAFT_DATABASE_URL 或 TURSO_DATABASE_URL）", "Workers backend is missing a valid libSQL database URL (SUBGRAFT_DATABASE_URL or TURSO_DATABASE_URL)"],
  ["Workers 后端缺少有效的 PostgreSQL 连接地址（SUBGRAFT_DATABASE_URL 或 HYPERDRIVE 绑定）", "Workers backend is missing a valid PostgreSQL connection URL (SUBGRAFT_DATABASE_URL or HYPERDRIVE binding)"],
  ["精简版 Workers 后端不含 PostgreSQL TCP 驱动，请改用 D1、Turso (libSQL)、Neon PostgreSQL 或全栈版 Workers", "Slim Workers backend does not include the PostgreSQL TCP driver; use D1, Turso (libSQL), Neon PostgreSQL, or the full Workers build"],
  ["Workers 后端的数据库连接地址协议无效，仅支持 libsql://、https:// 或 postgresql://", "Invalid Workers database URL protocol; only libsql://, https://, or postgresql:// is supported"],
  ["Workers 后端缺少存储密钥 SUBGRAFT_STORAGE_KEY", "Workers backend is missing the storage key SUBGRAFT_STORAGE_KEY"],
  ["Workers 后端配置无效，请检查环境变量和数据库绑定", "Invalid Workers backend configuration; check environment variables and database bindings"],

  // upstream.mjs & worker-core.mjs
  ["上游地址无效", "Invalid upstream URL"],
  ["公共后端的上游地址须使用 HTTPS", "Upstream URLs must use HTTPS on a public backend"],
  ["上游地址须使用 HTTP 或 HTTPS", "Upstream URL must use HTTP or HTTPS"],
  ["公共后端的上游地址须使用默认 HTTPS 端口 443", "Upstream URLs must use the default HTTPS port 443 on a public backend"],
  ["上游地址不能在域名前包含用户名或密码", "Upstream URL cannot include credentials before the host"],
  ["上游地址不能包含 # 片段", "Upstream URL cannot include a # fragment"],
  ["上游地址指向受限网络", "Upstream URL points to a restricted network"],
  ["上游域名解析失败", "Failed to resolve upstream domain"],
  ["上游重定向不受支持", "Upstream redirects are not supported"],
  ["上游重定向地址无效", "Invalid upstream redirect URL"],
  ["上游响应超过大小限制", "Upstream response exceeds size limit"],
  ["上游请求超时", "Upstream request timed out"],
  ["上游响应解压失败", "Failed to decompress upstream response"],
  ["上游响应编码不受支持", "Unsupported upstream response encoding"],

  // repositories.mjs
  ["GitHub API 请求额度已用完，请稍后重试。", "GitHub API rate limit exceeded; please retry later."],
  ["GitHub 返回了无效的目录结构", "GitHub returned an invalid directory listing"],
  ["这个目录的文件树被 GitHub 截断，请选择更小的目录。", "This directory tree was truncated by GitHub; please choose a smaller folder."],
  ["未知规则仓库", "Unknown ruleset repository"],
  ["目录不在指定仓库范围内", "Directory is outside the allowed repository path"],

  // publications.mjs
  ["SUBGRAFT_ALLOWED_ORIGINS 包含无效的源地址", "SUBGRAFT_ALLOWED_ORIGINS contains an invalid origin"],
  ["Vercel 需要配置 PostgreSQL 或 libSQL 主库", "Vercel requires a PostgreSQL or libSQL primary database"],
  ["SUBGRAFT_DB_DRIVER 须为 sqlite、postgres 或 libsql", "SUBGRAFT_DB_DRIVER must be sqlite, postgres, or libsql"],
  ["公开站点地址无效", "Invalid public site URL"],
  ["公共模式或云端部署需要配置存储密钥 SUBGRAFT_STORAGE_KEY", "Public mode or cloud deployment requires SUBGRAFT_STORAGE_KEY"],
  ["公共模式需要配置公开站点地址和存储密钥", "Public mode requires both a public site URL and a storage key"],
  ["SUBGRAFT_DEFAULT_STORAGE 须为 database 或 s3", "SUBGRAFT_DEFAULT_STORAGE must be database or s3"],
  ["SUBGRAFT_DEFAULT_DATABASE_URL 须为包含数据库名的 PostgreSQL 连接地址", "SUBGRAFT_DEFAULT_DATABASE_URL must be a PostgreSQL connection URL including a database name"],
  ["此后端未启用 PostgreSQL 存储", "PostgreSQL storage is not enabled on this backend"],
  ["已启用部署防护，但缺少私有防护模块", "Deployment protection is enabled, but the private protection module is missing"],
  ["发布的配置产物格式无效", "Published config artifact format is invalid"],
  ["配置产物超过大小限制", "Compiled config artifact exceeds size limit"],
  ["缺少有效的客户端配置", "Missing valid client configuration"],
  ["客户端配置结构无效或节点过多", "Invalid client configuration structure or too many nodes"],
  ["发布配置超过大小限制", "Published configuration exceeds size limit"],
  ["发布存储容量已达上限", "Publication storage capacity has been reached"],
  ["当前浏览器的发布数量已达上限", "Publication limit reached for this browser"],
  ["无效负载类型", "Invalid payload type"],
  ["存储清理队列已达上限", "Storage cleanup queue has reached its limit"],
  ["无法读回存储中的发布配置", "Unable to read back the published configuration from storage"],
  ["发布数据库尚未初始化", "Publication database is not initialized yet"],
  ["发布不存在或管理凭据无效", "Publication not found or invalid management credentials"],
  ["新管理令牌无效", "Invalid new management token"],
  ["旧版令牌仅管理一个客户端，请先同步配置", "Legacy token manages only a single client; please sync configuration first"],
  ["管理令牌已关联配置，请先使用令牌同步", "Management token is already bound to a configuration; sync with the token first"],
  ["发布已变化，请重试", "Publication changed concurrently; please retry"],
  ["当前浏览器已有该客户端的发布，请使用已保存的管理令牌或同步令牌", "This browser already has a publication for this client; use the saved management token or sync it"],
  ["旧版管理令牌无效", "Invalid legacy management token"],
  ["配置生成失败", "Failed to compile configuration"],
  ["订阅暂不可用，请稍后重试", "Subscription is temporarily unavailable; please retry shortly"],
  ["今日刷新次数已达上限", "Daily refresh limit reached"],

  // subscriptions.mjs
  ["节点转换模块校验失败", "Node conversion module integrity check failed"],
  ["订阅来源超过配置上限", "Number of subscription sources exceeds the configured limit"],
  ["订阅名称和来源标识必须唯一", "Subscription names and source IDs must be unique"],
  ["保存的节点格式无效或数量过多", "Saved node format is invalid or node count exceeds limit"],
  ["订阅 Base64 编码无效", "Invalid subscription Base64 encoding"],
  ["订阅 Base64 内容不是有效的 UTF-8 文本", "Subscription Base64 content is not valid UTF-8 text"],
  ["内容不是有效的 Base64 编码", "Content is not valid Base64 encoding"],
  ["Base64 解码结果为空", "Decoded Base64 content is empty"],
  ["Base64 内容不是有效的 UTF-8 文本", "Base64 content is not valid UTF-8 text"],
  ["无法解析订阅节点，或来源含目标客户端不支持的协议", "Failed to parse subscription nodes, or the source contains protocols unsupported by the target client"],
  ["Base64 内容未解析到有效节点", "No valid nodes parsed from Base64 content"],
  ["未识别到有效的节点链接（如 vless://、vmess://、ss://、trojan:// 等）", "No valid node URIs detected (such as vless://, vmess://, ss://, trojan://)"],
  ["无法解析节点链接，请检查链接格式或协议是否受支持", "Unable to parse node URIs; check the URI format and whether the protocol is supported"],
  ["未知节点输入格式", "Unknown node input format"],
  ["节点内容不能为空", "Node content cannot be empty"],
  ["拉取失败", "Fetch failed"],

  // presets.mjs
  ["不支持的客户端", "Unsupported client"],
  ["模板类型无效", "Invalid template mode"],

  // storage/*.mjs
  ["缺少 PostgreSQL 连接地址", "Missing PostgreSQL connection URL"],
  ["缺少 libSQL 数据库连接地址", "Missing libSQL database URL"],
  ["libSQL 数据库连接地址无效", "Invalid libSQL database URL"],
  ["libSQL 数据库请求失败", "libSQL database request failed"],
  ["libSQL 数据库返回格式无效", "Invalid libSQL database response"],
  ["libSQL 查询执行失败", "libSQL query execution failed"],
  ["libSQL 事务执行失败", "libSQL transaction failed"],
  ["libSQL 事务步骤执行失败", "libSQL transaction step failed"],
  ["libSQL 发布数据库尚未初始化", "libSQL publication database is not initialized yet"],
  ["Neon PostgreSQL 连接地址无效", "Invalid Neon PostgreSQL connection URL"],
  ["Neon PostgreSQL 请求失败", "Neon PostgreSQL request failed"],
  ["PostgreSQL 发布数据库尚未初始化", "PostgreSQL publication database is not initialized yet"],
  ["SUBGRAFT_STORAGE_KEY 须为 32 字节 Base64/Hex 密钥，或至少 32 个字符的随机密钥", "SUBGRAFT_STORAGE_KEY must be a 32-byte Base64/Hex key or a random key of at least 32 characters"],
  ["数据库 URL 仅支持 sslmode 连接参数", "Database URL only supports the sslmode connection parameter"],
  ["请填写含数据库名、角色和密码的 PostgreSQL URL。端口须为 5432 或 6543，连接参数仅支持 sslmode", "Enter a PostgreSQL URL with database name, user, and password. Port must be 5432 or 6543, and only the sslmode parameter is supported"],
  ["此后端未允许该 PostgreSQL 主机", "This PostgreSQL host is not allowed by the backend"],
  ["此后端未启用自带存储", "Custom user storage is not enabled on this backend"],
  ["存储类型无效", "Invalid storage type"],
  ["请填写有效的存储端点、私有桶和专用访问密钥", "Provide a valid storage endpoint, private bucket, and dedicated access credentials"],
  ["对象存储端点路径无效", "Invalid object storage endpoint path"],
  ["对象存储端点地址异常", "Invalid object storage endpoint URL"],
  ["对象存储操作失败", "Object storage operation failed"],
  ["上游订阅刷新失败，请稍后重试", "Failed to refresh upstream subscription; please retry shortly"],
  ["上游订阅刷新已变化，请重试", "Upstream subscription refresh changed concurrently; please retry"],
  ["PostgreSQL 发布存储操作失败", "PostgreSQL publication storage operation failed"],

  // deploy/private-protection/index.mjs
  ["SUBGRAFT_RATE_LIMIT 须为 0 或 1", "SUBGRAFT_RATE_LIMIT must be 0 or 1"],
  ["SUBGRAFT_TURNSTILE 须为 0 或 1", "SUBGRAFT_TURNSTILE must be 0 or 1"],
  ["启用 Turnstile 需要配置站点密钥和服务端密钥", "Enabling Turnstile requires both site key and secret key"],
  ["启用 Turnstile 需要配置公开站点地址或允许来源", "Enabling Turnstile requires a public URL or allowed origins"],
  ["请求过于频繁，请稍后重试", "Too many requests; please retry later"],
  ["请完成人机验证", "Please complete the verification challenge"],
  ["人机验证失败，请重试", "Verification failed; please retry"],
  ["管理令牌换发过于频繁，请稍后重试", "Management token rotated too frequently; please retry later"],

  // shared compiler / nodes / validate fallbacks (e.g., called inside publications.mjs or subscriptions.mjs)
  ["未返回有效的 Clash proxies 节点", "No valid Clash proxies nodes returned"],
  ["节点缺少 name/type/server", "Node is missing name, type, or server"],
  ["未返回有效的 sing-box 出站", "No valid sing-box outbounds returned"],
  ["节点缺少 tag/type", "Node is missing tag or type"],
  ["没有解析到节点", "No nodes could be parsed"],
  ["节点格式无效", "Invalid node format"],
  ["无法识别节点名称", "Unable to identify node name"],
  ["Xray outbounds 须为数组", "Xray outbounds must be an array"],
  ["Xray 代理出站须填写 protocol 和唯一的 tag", "Xray proxy outbounds must specify protocol and a unique tag"],
  ["Xray 出站标签重复", "Duplicate Xray outbound tags"],
  ["规则集地址无效", "Invalid ruleset URL"],
  ["规则集地址须为 HTTPS", "Ruleset URL must use HTTPS"],
  ["规则集地址不支持查询参数或片段", "Ruleset URL does not support query parameters or fragments"],
  ["规则集不属于已配置仓库", "Ruleset does not belong to a configured repository"],
  ["仅允许已配置 GitHub 仓库中的原始规则地址", "Only raw ruleset URLs from configured GitHub repositories are allowed"],
  ["发布的配置内容不能为空", "Published config content cannot be empty"],
  ["Clash 配置顶层必须是 YAML 对象", "Clash config top level must be a YAML object"],
  ["Clash 配置缺少有效字段", "Clash config is missing valid fields"],
  ["CONF 配置需使用 [section] 标题和对应的配置内容", "CONF config must use [section] headers with configuration entries"],
  ["远程订阅地址无效", "Remote subscription URL is invalid"],
  ["远程订阅在公共模式下须使用 HTTPS", "Remote subscription must use HTTPS in public mode"],
  ["远程订阅在公共模式下仅允许默认 HTTPS 端口 443", "Remote subscription only allows default HTTPS port 443 in public mode"],
  ["远程订阅不能包含用户名或密码", "Remote subscription cannot contain a username or password"],
  ["远程订阅指向受限或内网地址", "Remote subscription points to a restricted or private address"],
  ["远程订阅须使用 HTTP 或 HTTPS", "Remote subscription must use HTTP or HTTPS"],
  ["请删除原生扩展中的 TUN stack，1.15 模板不输出该字段", "Remove TUN stack from native extensions; sing-box 1.15 templates do not emit it"],
  ["原生扩展包含无效字段", "Native extension contains an invalid field"],
  ["完整配置的顶层必须是对象", "Top-level config must be an object"],
  ["未闭合的块注释 /*", "Unclosed block comment /*"],
]);

const PATTERN_TRANSLATIONS = [
  [
    /^订阅「(.+?)」：(.*)$/s,
    (_, name, detail) => `Subscription "${name}": ${translateEn(detail)}`,
  ],
  [
    /^订阅「(.+?)」(.+)$/s,
    (_, name, detail) => `Subscription "${name}": ${translateEn(detail)}`,
  ],
  [
    /^自定义规则「(.+?)」：(.*)$/s,
    (_, name, detail) => `Custom rule "${name}": ${translateEn(detail)}`,
  ],
  [
    /^节点「(.+?)」包含未适配的 Xray 参数 ([^，]+)，请导入原生出站 JSON$/,
    (_, name, param) =>
      `Node "${name}" uses unsupported Xray parameter "${param}"; please import native outbound JSON`,
  ],
  [
    /^Xray 暂不支持参数或协议 (.+)$/,
    (_, types) => `Xray does not support parameter or protocol: ${types}`,
  ],
  [
    /^已跳过 (\d+) 个无法转换为 (.+?) 格式的节点。$/,
    (_, count, clientName) =>
      `Skipped ${count} node(s) that could not be converted to ${clientName} format.`,
  ],
  [
    /^无法完整转换为 (.+?)：(.+)$/s,
    (_, clientName, reason) => `Could not fully convert to ${clientName}: ${translateEn(reason)}`,
  ],
  [
    /^Shadowrocket 配置行暂不支持动态 DNS ECH，已保留 (\d+) 个节点并省略动态 ECH（如需 ECH 请提供 Base64 ECHConfigList）。$/,
    (_, count) =>
      `Shadowrocket lines do not support dynamic DNS ECH yet; kept ${count} node(s) without dynamic ECH (provide a Base64 ECHConfigList to enable ECH).`,
  ],
  [
    /^拉取失败（上游 HTTP (\d+)）$/,
    (_, status) => `Fetch failed (upstream HTTP ${status})`,
  ],
  [
    /^拉取失败（(.+)）$/,
    (_, reason) => `Fetch failed (${translateEn(reason)})`,
  ],
  [
    /^GitHub 返回 HTTP (\d+)$/,
    (_, status) => `GitHub returned HTTP ${status}`,
  ],
  [
    /^仓库中不存在该目录：(.+)$/,
    (_, folder) => `Directory does not exist in repository: ${folder}`,
  ],
  [
    /^请求超过 (\d+) MB$/,
    (_, mb) => `Request exceeds the ${mb} MB size limit`,
  ],
  [
    /^最多支持 (\d+) 个订阅$/,
    (_, count) => `Up to ${count} subscriptions are supported`,
  ],
  [
    /^([A-Z0-9_]+) 设置无效$/,
    (_, key) => `Invalid ${key} setting`,
  ],
  [
    /^CONF 包含无效的配置段名称：(.*)$/,
    (_, name) => `CONF contains an invalid section name: ${name}`,
  ],
  [
    /^CONF 第 (\d+) 行的配置段标题无效$/,
    (_, lineNum) => `Invalid CONF section header on line ${lineNum}`,
  ],
  [
    /^此部分不包含配置字段：(.+)$/,
    (_, field) => `This section does not contain config field: ${field}`,
  ],
  [
    /^配置包含非规范大小写字段：(.+)$/,
    (_, key) => `Config contains non-canonical field casing: ${key}`,
  ],
  [
    /^sing-box 1\.13\+ 已移除 (.+?) 出站类型，请改用路由规则 action（如 action: "reject"）$/,
    (_, type) =>
      `sing-box 1.13+ removed the "${type}" outbound type; use a route rule action instead (such as action: "reject")`,
  ],
  [
    /^Clash 配置 YAML 语法无效：(.*)$/s,
    (_, detail) => `Invalid Clash YAML syntax: ${detail}`,
  ],
  [
    /^(.+?) 配置必须是严格 JSON：(.*)$/s,
    (_, clientName, detail) => `${clientName} config must be strict JSON: ${detail}`,
  ],
  [
    /^(.+?) 配置顶层必须是 JSON 对象$/,
    (_, clientName) => `${clientName} config top level must be a JSON object`,
  ],
  [
    /^(.+?) 配置缺少有效字段$/,
    (_, clientName) => `${clientName} config is missing valid fields`,
  ],
  [
    /^(.+?) 配置缺少有效配置段$/,
    (_, clientName) => `${clientName} config is missing valid sections`,
  ],
  [
    /^正则表达式过长（最多 (\d+) 个字符）$/,
    (_, max) => `Regular expression is too long (maximum ${max} characters)`,
  ],
  [
    /^正则表达式包含危险的嵌套量词「(.+)」$/,
    (_, raw) => `Regular expression contains unsafe nested quantifiers: "${raw}"`,
  ],
  [
    /^正则表达式无效「(.+?)」：(.*)$/s,
    (_, raw, detail) => `Invalid regular expression "${raw}": ${detail}`,
  ],
  [
    /^解析失败：(.*)$/s,
    (_, detail) => `Parse failed: ${translateEn(detail)}`,
  ],
];

function translateEn(text) {
  if (typeof text !== "string" || !text) return text;
  const exact = EXACT_TRANSLATIONS.get(text);
  if (exact !== undefined) return exact;

  if (text.includes("；")) {
    const parts = text.split("；");
    return parts.map((part) => translateEn(part)).join("; ");
  }

  for (const [pattern, formatter] of PATTERN_TRANSLATIONS) {
    const match = pattern.exec(text);
    if (match) return formatter(...match);
  }

  // Source-prefixed warnings/errors: "<sourceName>：<message>"
  const colonIdx = text.indexOf("：");
  if (colonIdx > 0) {
    const prefix = text.slice(0, colonIdx);
    const rest = text.slice(colonIdx + 1);
    const translatedRest = translateEn(rest);
    if (translatedRest !== rest) {
      return `${prefix}: ${translatedRest}`;
    }
  }

  return text;
}

export function translateServerText(message, locale) {
  if (!isEnglish(locale) || typeof message !== "string" || !message) {
    return message;
  }
  return translateEn(message);
}

function translateClientMap(map, locale) {
  if (!map || typeof map !== "object" || Array.isArray(map)) return map;
  let changed = false;
  const out = {};
  for (const [key, item] of Object.entries(map)) {
    const next = translateServerPayload(item, locale);
    if (next !== item) changed = true;
    out[key] = next;
  }
  return changed ? out : map;
}

function translateItemList(list, locale) {
  if (!Array.isArray(list)) return list;
  let changed = false;
  const out = list.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    if (
      typeof item.error !== "string" &&
      typeof item.warning !== "string" &&
      !Array.isArray(item.warnings) &&
      (!item.conversions || typeof item.conversions !== "object") &&
      (!item.clients || typeof item.clients !== "object" || Array.isArray(item.clients))
    ) {
      return item;
    }
    const next = translateServerPayload(item, locale);
    if (next !== item) changed = true;
    return next;
  });
  return changed ? out : list;
}

export function translateServerPayload(payload, locale) {
  if (!isEnglish(locale) || !payload || typeof payload !== "object" || Array.isArray(payload)) {
    return payload;
  }
  let changed = false;
  const out = { ...payload };

  if (typeof out.error === "string") {
    const next = translateEn(out.error);
    if (next !== out.error) {
      out.error = next;
      changed = true;
    }
  }
  if (typeof out.warning === "string") {
    const next = translateEn(out.warning);
    if (next !== out.warning) {
      out.warning = next;
      changed = true;
    }
  }
  if (Array.isArray(out.warnings)) {
    let warnChanged = false;
    const nextWarnings = out.warnings.map((w) => {
      if (typeof w !== "string") return w;
      const next = translateEn(w);
      if (next !== w) warnChanged = true;
      return next;
    });
    if (warnChanged) {
      out.warnings = nextWarnings;
      changed = true;
    }
  }
  if (Array.isArray(out.entries)) {
    const nextEntries = translateItemList(out.entries, locale);
    if (nextEntries !== out.entries) {
      out.entries = nextEntries;
      changed = true;
    }
  }
  if (Array.isArray(out.sources)) {
    const nextSources = translateItemList(out.sources, locale);
    if (nextSources !== out.sources) {
      out.sources = nextSources;
      changed = true;
    }
  }
  if (out.conversions && typeof out.conversions === "object" && !Array.isArray(out.conversions)) {
    const nextConversions = translateClientMap(out.conversions, locale);
    if (nextConversions !== out.conversions) {
      out.conversions = nextConversions;
      changed = true;
    }
  }
  if (out.clients && typeof out.clients === "object" && !Array.isArray(out.clients)) {
    const nextClients = translateClientMap(out.clients, locale);
    if (nextClients !== out.clients) {
      out.clients = nextClients;
      changed = true;
    }
  }

  return changed ? out : payload;
}
