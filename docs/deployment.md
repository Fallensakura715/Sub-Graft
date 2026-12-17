# 部署教程

SubGraft 支持 **完整项目**、**仅后端** 与 **仅前端** 三种部署形态，并可自由组合 SQLite、Cloudflare D1、PostgreSQL、Turso (libSQL) 与 S3 兼容对象存储。完整环境变量定义见 [环境变量说明](environment.md)。

---

## 部署形态总览

| 形态 | 说明 | 自动同步的精简分支 / 镜像 |
| --- | --- | --- |
| **完整项目** | 前端静态资源 + 后端 API 同源一体部署 | `main`、`deploy-workers-full`、`ghcr.io/fallensakura715/sub-graft:latest` |
| **仅后端** | 不含前端与编辑器 Schema，仅提供 `/api/*` 与 `/s/<token>` | `deploy-workers-backend`、`deploy-vercel-backend`、`deploy-docker-backend`、`ghcr.io/fallensakura715/sub-graft:backend` |
| **仅前端** | 纯静态 `dist/`，0 Serverless Function，按需连接外部后端 | `deploy-frontend`、GitHub Pages |

> 仓库的 GitHub Actions 会在 `main` 分支更新或打 tag 时自动同步上述 5 个精简部署分支，并发布双架构（`linux/amd64`、`linux/arm64`）GHCR 镜像。

---

## 纯前端连接自建后端

- 纯前端部署默认启用 `VITE_SUBGRAFT_FRONTEND_ONLY=1`：首次打开页面会自动弹出连接向导，直接填写你的 Workers / Vercel / Docker / Railway 后端地址即可使用。
- 支持通过 URL 参数 `https://你的前端域名/?backend=https://你的后端域名` 快速预填后端地址（经弹窗确认后生效）。
- 如需将纯前端固定绑定到指定后端，构建时设置 `VITE_SUBGRAFT_BACKEND_URL` 和可选的 `VITE_SUBGRAFT_BACKEND_NAME` 即可。
- **跨站点 CORS 配置**：前端与 API 使用不同域名时，务必在后端的 `SUBGRAFT_ALLOWED_ORIGINS` 中加入前端站点地址（支持逗号分隔、自动去除末尾斜杠；纯后端也可设为 `*`，生产环境建议限定为实际前端域名）。

---

## Cloudflare Workers

支持 **D1**、**Turso (libSQL)**、**Neon PostgreSQL** 及全栈版的任意 **PostgreSQL / Hyperdrive**。

### 方式一：一键部署（推荐）

直接点击 [README](../README.md#一键部署) 中对应形态（仅后端 / 仅前端 / 完整项目）的 **Deploy to Cloudflare** 按钮：

- 首次使用按 Cloudflare 平台要求授权连接 GitHub/GitLab（新建仓库可勾选 **Private** 避免占用公开主页）。
- Cloudflare 会自动拉取对应部署分支、在部署页提供 `SUBGRAFT_STORAGE_KEY` 等变量输入框，并自动创建与绑定名为 `DB` 的 D1 数据库。
- **首次收到请求时自动完成建表，无需手动执行 SQL**；`SUBGRAFT_PUBLIC_URL` 可留空（默认自动取 Worker 访问域名）。

### 方式二：Fork `main` 导入部署（支持 Sync fork 更新）

1. [Fork 本仓库](https://github.com/Fallensakura715/Sub-Graft/fork)（保持默认仅复制 `main` 分支即可），进入 Cloudflare Dashboard 的 [**Workers & Pages**](https://dash.cloudflare.com/?to=/:account/workers-and-pages) → **Create → Import a repository** 选择你的 Fork。
2. **完整项目**：保持默认配置（自动读取根目录 `wrangler.toml`，Build command 留空、Deploy command 为 `npx wrangler deploy`）直接部署。
3. **仅后端**：在导入页将 **Project / Worker name** 设为 `subgraft-backend`、**Build command** 留空、**Deploy command** 改为 `npx wrangler deploy -c wrangler.backend.toml`（直接打包 `workers.backend.js`，不构建前端也不引入 `postgres`）。
4. 部署完成后在 Worker 的 **Settings → Variables and Secrets** 中添加 `SUBGRAFT_STORAGE_KEY`（D1 数据库 `DB` 按配置文件自动创建，首次请求自动建表）。后续更新在 GitHub 点一次 **Sync fork → Update branch** 即可触发自动构建部署。

> 说明：Cloudflare Workers 导入已有仓库时固定从默认分支创建，且 Worker 名称须与配置文件中的 `name` 一致，因此不要先按 `main` 部署后再去设置里改切 `deploy-workers-backend`。如确实想直接导入 `deploy-frontend` 等精简分支，需先在 Fork 仓库的 GitHub **Settings → General → Default branch** 中切换默认分支后再导入。

### 方式三：本地 CLI 部署

```sh
# 完整项目（使用 wrangler.toml，自动执行 pnpm build && node src/scripts/prepare-worker.mjs）
pnpm dlx wrangler deploy

# 仅后端（使用 wrangler.backend.toml 与 workers.backend.js，不含前端资源与 postgres 依赖）
pnpm dlx wrangler deploy -c wrangler.backend.toml
```

### 可选其他 SQL 主库（替代 D1）

- **Turso / libSQL**（完整项目与仅后端均支持，零额外依赖）：设置 `SUBGRAFT_DATABASE_URL=libsql://...`（或 `TURSO_DATABASE_URL`）和 `SUBGRAFT_DATABASE_AUTH_TOKEN`（或 `TURSO_AUTH_TOKEN`），可省略 `DB` 绑定；若同时存在 `DB` 绑定，配置外部 SQL URL 时优先使用外部主库，也可通过 `SUBGRAFT_DB_DRIVER=d1|libsql|postgres` 显式指定。
- **Neon PostgreSQL**（完整项目与仅后端均支持，走 HTTPS `/sql`，零 TCP 依赖）：设置 `SUBGRAFT_DATABASE_URL=postgresql://...@*.neon.tech/...`。
- **任意 PostgreSQL / Cloudflare Hyperdrive**（仅完整项目 `workers.js` 支持）：设置 `SUBGRAFT_DATABASE_URL=postgresql://...` 或绑定 `HYPERDRIVE`。

`wrangler*.toml` 默认配置每小时触发一次清理 Cron（`0 * * * *`）。如需查看表结构：5 张主表位于 [`src/server/storage/schema.sql`](../src/server/storage/schema.sql)，D1 分块对象表 `subgraft_blob` 位于 [`deploy/d1-objects.sql`](../deploy/d1-objects.sql)。

---

## Vercel

点击 [README](../README.md#一键部署) 中的 **Vercel 仅后端**（`deploy-vercel-backend` 分支，无 Vite 与 `dist/`）、**Vercel 仅前端**（`deploy-frontend` 分支，纯静态托管）或 **Vercel 完整项目** 按钮：

1. **数据库集成**（后端 / 完整项目）：在部署向导中添加 PostgreSQL 集成（自动兼容 `SUBGRAFT_DATABASE_URL`、`POSTGRES_URL` 与 `DATABASE_URL`，首次启动自动建表并开启 RLS）；也可改用 Turso / libSQL 主库。
2. **核心环境变量**：
   - 填写 `SUBGRAFT_STORAGE_KEY`（详见 [存储配置与加密密钥](#存储配置与加密密钥)）。
   - 自用部署请将 `SUBGRAFT_PUBLIC` 设为 `0`（云端默认按公共模式运行）。
   - 仅后端部署需配置 `SUBGRAFT_ALLOWED_ORIGINS`（前端域名或 `*`）。
3. **域名与定时清理**：`SUBGRAFT_PUBLIC_URL` 默认自动读取 `VERCEL_PROJECT_PRODUCTION_URL` / `VERCEL_URL`（绑定自定义域名后按需手动指定）；配置 `CRON_SECRET` 用于每日 `03:00`（`0 3 * * *`）调用 `/api/cleanup` 定时清理鉴权。

---

## Docker / Docker Compose

GHCR 自动发布双架构（`linux/amd64`、`linux/arm64`）镜像：

- **完整项目**：`ghcr.io/fallensakura715/sub-graft:latest`（以及 `:full`、`:vX.Y.Z`）
- **仅后端**：`ghcr.io/fallensakura715/sub-graft:backend`（以及 `:vX.Y.Z-backend`，仅含 2 个生产依赖，无前端与 Schema，默认 `SUBGRAFT_ALLOWED_ORIGINS=*`）

### 一行启动（默认 SQLite）

SQLite 模式下挂载 `/data` 会自动建表并在同目录生成持久化 `.key` 文件，自用无需额外环境变量：

```sh
# 仅后端
docker run -d --restart unless-stopped -p 127.0.0.1:3210:3210 -v subgraft-data:/data \
  --name subgraft-backend ghcr.io/fallensakura715/sub-graft:backend

# 完整项目
docker run -d --restart unless-stopped -p 127.0.0.1:3210:3210 -v subgraft-data:/data \
  --name subgraft ghcr.io/fallensakura715/sub-graft:latest
```

### Docker Compose

仓库提供 [`docker-compose.yml`](../docker-compose.yml)（完整项目）与 [`docker-compose.backend.yml`](../docker-compose.backend.yml)（仅后端）：

```sh
docker compose -f docker-compose.backend.yml up -d   # 仅后端
docker compose up -d                                 # 完整项目
```

### 本地多阶段构建

```sh
docker build --target backend -t subgraft:backend .  # 仅后端（不安装前端依赖、不构建 dist）
docker build --target full -t subgraft:latest .      # 完整项目
```

> 备份 SQLite 数据卷时，请同时备份相邻的 `subgraft.sqlite.key` 文件或记录部署环境中的 `SUBGRAFT_STORAGE_KEY`。

---

## Railway (Docker)

- **完整项目一键部署**：点击 [README](../README.md#一键部署) 中的 **Deploy on Railway** 按钮，Railway 会读取 [`railway.json`](../railway.json) 与根目录多阶段 [`Dockerfile`](../Dockerfile) 自动构建，并通过 `/api/health` 探活。
- **仅后端部署（两种方式）**：
  1. **零构建直接部署 GHCR 镜像（推荐）**：在 Railway 新建服务选择 **Deploy a Docker Image**，镜像填 `ghcr.io/fallensakura715/sub-graft:backend`，挂载 Volume 到 `/data` 并生成公网域名即可（已默认 `SUBGRAFT_ALLOWED_ORIGINS=*`）。
  2. **从 GitHub 源码构建**：在 Railway 中添加环境变量 `RAILWAY_DOCKERFILE_PATH=deploy/docker/Dockerfile.backend`（或直接连接 `deploy-docker-backend` 分支），构建时不安装前端依赖也不打包静态页面。
- Railway 会自动注入 `PORT` 与 `RAILWAY_PUBLIC_DOMAIN`（自动推导 `SUBGRAFT_PUBLIC_URL`）；挂载 Volume 到 `/data` 可直接使用 SQLite，或附加 Railway PostgreSQL 插件（自动识别 `DATABASE_URL`）。

---

## GitHub Pages

适合作为零成本的纯静态前端托管：

1. Fork 本仓库并在仓库 **Settings → Pages** 中将 Source 设为 **GitHub Actions**。
2. 进入 **Actions**，手动运行 **Deploy Static Frontend to GitHub Pages**（[`.github/workflows/pages.yml`](../.github/workflows/pages.yml)）。
3. 工作流自动适配根路径（`*.github.io` 为 `/`）或仓库子路径（`/<repo>/`），并支持在运行参数中可选填写：
   - `base_path`：自定义子路径前缀（留空自动识别）
   - `backend_url`：预设纯后端地址（例如 `https://api.example.com`）
   - `backend_name`：预设后端显示名称

---

## Node.js 本地与服务器运行

需要 **Node.js >= 24.11** 与 **pnpm 11.25**：

```sh
pnpm install --frozen-lockfile
cp .env.example .env      # 按需编辑环境变量
pnpm build                # 仅运行纯后端时可跳过
pnpm start                # 完整项目（默认 http://127.0.0.1:3210）
# 或
pnpm start:backend        # 仅后端 API（默认 http://127.0.0.1:3210）
```

- `pnpm dev`、`pnpm start` 与 `pnpm start:backend` 会在启动时自动读取根目录 `.env`，修改后需重启进程。
- 置于 Nginx / Caddy 等反向代理之后并对外提供 HTTPS 时，建议设置 `SUBGRAFT_PUBLIC_URL=https://你的域名` 与 `SUBGRAFT_TRUST_PROXY=1`。

---

## 存储配置与加密密钥

### 存储方案对照

| 存储选择 | 配置和产物的存放位置 |
| --- | --- |
| **默认** | 使用部署者配置的发布主库。可通过 `SUBGRAFT_DEFAULT_DATABASE_URL` 指定独立 PostgreSQL 库，或设置 `SUBGRAFT_DEFAULT_STORAGE=s3` 使用部署者配置的 S3 私有桶 |
| **S3 兼容 API** | 用户在前端填写端点、私有桶、区域和访问密钥，支持 Cloudflare R2 与 Supabase Storage 等 S3 兼容服务 |
| **PostgreSQL 数据库 URL** | 用户填写含数据库名、角色和密码的连接 URL（Workers 精简纯后端分支默认关闭以减小体积） |
| **D1** | 仅 Cloudflare Workers 部署方式支持，数据分块存放于绑定的 Cloudflare D1 数据库 |

- 主库保存发布索引、令牌摘要和加密后的连接凭据；配置、上游订阅与编译产物均在落盘前加密。
- 切换远端存储不会改变已有拉取链接；撤销、过期与迁移产生的废弃远端对象由清理任务自动重试删除。
- 请为后端分配专用桶或前缀的读、写、删权限。添加或编辑后端时，「测试连接」和「保存并使用」会通过临时对象校验写入、读回与删除权限。
- 用户自带存储与主库发布共享发布名额；使用公共后端编译时，后端会在运行时读取节点和配置。

### 独立 PostgreSQL 与用户自带 PostgreSQL

- **部署者独立默认库（`SUBGRAFT_DEFAULT_DATABASE_URL`）**：在目标数据库执行 [`deploy/user-supabase.sql`](../deploy/user-supabase.sql) 建表，并将连接串写入服务端 Secrets。新发布直接写入该库，已有的默认发布在点击「更新配置」时自动迁移，原拉取链接继续可用。
- **用户自带 PostgreSQL**：默认支持 Supabase（`db.*.supabase.co`、`*.pooler.supabase.com`）、Neon（`*.neon.tech`）以及部署者通过 `SUBGRAFT_POSTGRES_STORAGE_HOSTS` 加入的白名单主机。连接须能从后端直连并通过 TLS 证书与主机名校验，端口限于 `5432` 或 `6543`，查询参数仅支持 `sslmode`（`require` / `verify-ca` / `verify-full`）。请先执行 [`deploy/user-supabase.sql`](../deploy/user-supabase.sql) 并使用专用角色连接。

### 加密密钥（`SUBGRAFT_STORAGE_KEY`）

发送存储凭据请使用 HTTPS。加密算法为 **AES-256-GCM**，`SUBGRAFT_STORAGE_KEY` 支持以下任一格式：

- **32 字节 Base64**：例如 `openssl rand -base64 32` 或 `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"`
- **64 位 Hex**：例如 `openssl rand -hex 32`
- **≥32 字符的高熵随机字符串**：内部通过 HKDF-SHA256 派生 32 字节密钥

> 请务必将密钥存入部署平台的 Secrets，并在后续重部署时保持不变；更换密钥将导致已有加密数据无法解密。
