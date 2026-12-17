# 环境变量说明

本文档列出 SubGraft 核心服务与前端构建支持的环境变量。完整示例可参考仓库根目录的 [`.env.example`](../.env.example)（本地开发/生产启动时自动读取 `.env`，修改后需重启进程）；Cloudflare Workers 本地调试可参考 [`.dev.vars.example`](../.dev.vars.example)。

---

## 服务监听（Node.js / Docker）

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Node.js 监听地址；Docker 镜像默认 `0.0.0.0` |
| `PORT` | `3210` | Node.js 监听端口（开发模式 `pnpm dev` 中 API 固定监听 `3211` 并由 Vite 代理；Railway 等平台自动注入） |

---

## 部署模式与安全控制

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SUBGRAFT_STORAGE_KEY` | 空 | **公共模式与云端部署必填**。AES-256-GCM 主加密密钥，支持 32 字节 Base64、64 位 Hex 或不少于 32 位的高熵随机字符串。本地非公共 SQLite 模式留空时会自动在数据库旁生成 `.key` 文件 |
| `SUBGRAFT_PUBLIC` | Node/Docker `0`<br>云端默认 `1` | `0` 为自用模式，`1` 为公共实例模式。Vercel 与 Cloudflare Workers 未显式设置时默认按公共模式运行，自用部署建议设为 `0`（仓库 `wrangler*.toml` 已预设 `"0"`） |
| `SUBGRAFT_PUBLIC_URL` | 自动推导 | 对外生成的 `/s/<token>` 订阅链接站点地址（不含路径，如 `https://sub.example.com`）。留空时依次自动读取 `VERCEL_PROJECT_PRODUCTION_URL`、`VERCEL_URL`、`RAILWAY_PUBLIC_DOMAIN`，或回退至当前请求 Origin。自建非云端公共模式（`SUBGRAFT_PUBLIC=1`）下必填且须为 HTTPS |
| `SUBGRAFT_ALLOWED_ORIGINS` | 空（仅同源） | 允许跨域访问 `/api/*` 的前端站点地址，多个用英文逗号分隔（自动去除末尾斜杠），纯后端可设为 `*`（生产建议限定具体域名）。Docker 仅后端镜像与 `wrangler.backend.toml` 默认 `*` |
| `SUBGRAFT_TRUST_PROXY` | `0`（Vercel 自动 `1`） | 设为 `1` 时信任反向代理透传的 `X-Forwarded-Proto`、`X-Forwarded-For` 与 `X-Real-IP` |
| `CRON_SECRET` | 空 | `/api/cleanup` 接口的 Bearer 鉴权密钥（`Authorization: Bearer <CRON_SECRET>`），用于 Vercel Cron 或外部定时清理 |
| `GITHUB_TOKEN` | 空 | 可选。用于 `/api/rules` 访问 GitHub API 浏览白名单规则仓库时提高 API 速率限制额度 |

---

## 前端构建变量（Vite Build-Time）

以下变量在执行 `pnpm build` 时注入静态前端产物，修改后需重新构建：

| 变量                            | 默认值    | 说明                                                                                      |
| ----------------------------- | ------ | --------------------------------------------------------------------------------------- |
| `VITE_SUBGRAFT_BACKEND_NAME`  | `内置后端` | 内置后端在前端显示的名称                                                                            |
| `VITE_SUBGRAFT_BACKEND_URL`   | 空      | 内置后端的 HTTP(S) 站点地址（不含路径，如 `https://api.example.com`）。留空时合并部署默认使用当前页面同源地址                |
| `VITE_SUBGRAFT_FRONTEND_ONLY` | `0`    | 设为 `1` 且 `VITE_SUBGRAFT_BACKEND_URL` 留空时，不注入内置后端，进入纯前端模式（用户在网页中自定义后端或通过 `?backend=` 预填） |
| `VITE_BASE_PATH`              | `/`    | 前端静态资源部署子路径前缀（如 GitHub Pages 仓库路径 `/Sub-Graft/`）    |

---

## 主数据库配置

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SUBGRAFT_DB_DRIVER` | 自动识别 | 显式指定主库驱动：Node/Docker 支持 `sqlite`、`postgres`、`libsql`；Cloudflare Workers 支持 `d1`、`libsql`、`postgres`。留空时按连接串协议自动推断（无连接串时 Node 默认 `sqlite`，Workers 默认绑定的 D1 `DB`） |
| `SUBGRAFT_SQLITE_PATH` | `.runtime/subgraft.sqlite` | SQLite 数据库文件路径（仅 Node/Docker 生效；Docker 镜像默认 `/data/subgraft.sqlite`） |
| `SUBGRAFT_DATABASE_URL` | 空 | 外部主库连接 URL，支持 PostgreSQL（`postgresql://` / `postgres://`）与 Turso / libSQL（`libsql://` / `https://`）。留空时自动回退读取 `POSTGRES_URL`、`DATABASE_URL`、`TURSO_DATABASE_URL`（Workers 同时兼容 `HYPERDRIVE` 绑定） |
| `SUBGRAFT_DATABASE_AUTH_TOKEN` | 空 | Turso / libSQL 鉴权令牌；留空时自动回退读取 `TURSO_AUTH_TOKEN`（也可直接通过 URL 查询参数 `authToken` 提供） |

> **平台变量与绑定自动识别**：后端会自动兼容 `POSTGRES_URL`、`DATABASE_URL`、`TURSO_DATABASE_URL`、`TURSO_AUTH_TOKEN`、`VERCEL_PROJECT_PRODUCTION_URL`、`VERCEL_URL`、`RAILWAY_PUBLIC_DOMAIN` 以及 Cloudflare Workers 的 `DB`、`HYPERDRIVE` 与 `ASSETS` 绑定。

---

## 发布对象存储（可选）

用于将配置、上游订阅与编译产物存放至独立 PostgreSQL 或 S3 兼容对象存储（如 Cloudflare R2、Supabase Storage），详见 [存储配置与加密密钥](deployment.md#存储配置与加密密钥)。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SUBGRAFT_DEFAULT_STORAGE` | `database` | 用户选择「默认」存储时的落盘目标：`database`（主库或独立默认 PostgreSQL；Workers D1 存入 `subgraft_blob` 分块表）或 `s3`（存入下方配置的 S3 私有桶） |
| `SUBGRAFT_DEFAULT_DATABASE_URL` | 空 | 当 `SUBGRAFT_DEFAULT_STORAGE=database` 时，可选指定独立 PostgreSQL 库存放默认发布对象（需先执行 [`deploy/user-supabase.sql`](../deploy/user-supabase.sql)）。Workers 精简纯后端不支持 |
| `SUBGRAFT_ALLOW_USER_STORAGE` | `1` | 是否允许用户在前端配置自带对象存储（S3 / PostgreSQL）；设为 `0` 禁用 |
| `SUBGRAFT_ALLOW_POSTGRES_STORAGE` | `1` | 是否允许 PostgreSQL 对象存储（含独立默认库与用户自带库）；设为 `0` 禁用（Workers 精简纯后端固定关闭） |
| `SUBGRAFT_POSTGRES_STORAGE_HOSTS` | 空 | 允许用户自带 PostgreSQL 连接的额外主机名白名单（逗号分隔）。默认已内置允许 `db.*.supabase.co`、`*.pooler.supabase.com` 与 `*.neon.tech` |
| `SUBGRAFT_S3_ENDPOINT` | 空 | 部署者 S3 兼容 API 端点地址（如 R2 或 Supabase Storage S3 端点） |
| `SUBGRAFT_S3_BUCKET` | 空 | S3 私有桶名称 |
| `SUBGRAFT_S3_REGION` | `auto` | S3 区域标识 |
| `SUBGRAFT_S3_ACCESS_KEY` | 空 | S3 Access Key ID |
| `SUBGRAFT_S3_SECRET_KEY` | 空 | S3 Secret Access Key |

---

## 刷新策略、过期清理与配额限制

| 变量 | 自用默认 (`SUBGRAFT_PUBLIC=0`) | 公共默认 (`SUBGRAFT_PUBLIC=1`) | 说明 |
| --- | --- | --- | --- |
| `SUBGRAFT_REFRESH_SECONDS` | `0`（最小 `0`） | `60`（最小 `15`） | 上游订阅快照缓存窗口（秒）；`0` 表示每次拉取即时刷新 |
| `SUBGRAFT_UNUSED_DAYS` | `0` | `30` | 连续未被拉取的发布自动过期天数（`0` 表示禁用自动过期） |
| `SUBGRAFT_NEVER_PULLED_DAYS` | `0` | `7` | 创建后从未被拉取的发布自动过期天数（`0` 表示禁用） |
| `SUBGRAFT_MAX_PUBLICATIONS` | `1000` | `500` | 当前后端允许保存的发布总数上限 |
| `SUBGRAFT_MAX_PER_BROWSER` | `100` | `7` | 单个浏览器标识（或同来源 IP）可创建的发布上限（公共模式默认对应全部 7 个客户端键） |
| `SUBGRAFT_MAX_DB_BYTES` | `134217728` | `134217728` | 主库总存储字节配额（默认 128 MiB） |
| `SUBGRAFT_MAX_CONFIG_BYTES` | `524288` | `524288` | 单份发布配置及 `/api/parse-nodes` 请求正文最大字节数（默认 512 KiB） |
| `SUBGRAFT_MAX_ARTIFACT_BYTES` | `1048576` | `1048576` | 单份编译产物最大字节数（默认 1 MiB） |
| `SUBGRAFT_MAX_SOURCES` | `8` | `8` | 单份发布最多绑定的上游订阅源数量 |
| `SUBGRAFT_MAX_UPSTREAM_BYTES` | `1048576` | `1048576` | 单次上游订阅抓取响应最大字节数（默认 1 MiB） |
| `SUBGRAFT_UPSTREAM_TIMEOUT_MS` | `15000` | `15000` | 上游订阅请求超时（毫秒；`.env.example` 示例值为 `8000`） |
| `SUBGRAFT_UPSTREAM_CONCURRENCY` | `3` | `3` | 单次任务并发拉取上游订阅的最大并发数 |
| `SUBGRAFT_TRUSTED_UPSTREAM_HOSTS` | 空 | 忽略 | 仅本地/自建非公共模式生效，逗号分隔允许跳过受限内网地址检查的上游主机名白名单 |
