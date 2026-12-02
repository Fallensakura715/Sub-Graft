# SubGraft

SubGraft 编辑结构化配置并编译为 Mihomo YAML、sing-box 1.15 JSON、Loon CONF、Quantumult X CONF、Shadowrocket CONF 或 Xray JSON。每个客户端均有「完整分流+去广告」和「默认分流」两套独立模板。选中模板会载入该模板的配置。自己的配置可保存为个人模板。

## 本地运行

需要 Node.js 24.11 或更新版本及 pnpm 11.25。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
pnpm start
```

开发和生产页面默认位于 `http://127.0.0.1:3210`。开发环境的 API 监听 3211，由 Vite 代理。部署选项见 `.env.example`。本地可复制成 `.env`，`pnpm dev` 和 `pnpm start` 会在启动时读取。修改 `.env` 后重启 SubGraft。发布主库及本地加密密钥默认写入 `.runtime`。备份 SQLite 文件时应同时备份相邻的 `.key` 或部署环境中的加密密钥。

`VITE_SUBGRAFT_BACKEND_NAME` 和 `VITE_SUBGRAFT_BACKEND_URL` 设置内置后端的公开名称和 API 站点地址。URL 填 HTTP(S) 站点地址，例如 `https://api.example.com`。变量留空时，名称显示为「内置后端」，地址使用当前页面的站点地址。Vite 在开发启动或构建时读取这两个变量。如果前端与 API 使用不同站点，在后端的 `SUBGRAFT_ALLOWED_ORIGINS` 中加入前端站点地址。

首次打开页面时可以选择内置后端或填写自定义后端。确认使用内置后端时，页面会根据后端设置显示人机验证。勾选「不再提示」并完成选择后，下次直接进入首页。需要验证的操作会在点击时提示，例如刷新远程订阅、远程预览和首次生成拉取链接。

## 发布与管理

1. 添加上游订阅或手工节点，按需编辑所选客户端。
2. 点击「生成链接」，使用所选后端的默认发布存储。后端要求人机验证时，验证组件会出现在首页。生成的 `/s/<token>` 链接可直接导入客户端。
3. 同一套配置在同一后端使用一个管理令牌。六个客户端各自发布，各有独立订阅链接。「更新配置」沿用原链接。在「设置 → 令牌同步 → 管理发布」选中客户端后点「换发当前链接」，旧链接立即失效。
4. 在另一台设备上选择同一发布后端，输入管理令牌并点击「使用令牌并同步配置」，可载入所有已发布客户端的配置和链接。令牌会存入当前浏览器。「换发管理令牌」会使旧管理令牌失效，现有配置和订阅链接继续有效。

更新订阅时，后端对每个上游链接拉取一次，并加密保存一份订阅原文及流量信息。六端的节点列表从同一份快照按各端兼容的协议转换。Mihomo、Loon 和 Quantumult X 的发布配置保留上游订阅链接，由客户端直接拉取。Mihomo 策略组通过 use 引用 proxy-providers。sing-box、Shadowrocket 和 Xray 的发布配置包含转换后的节点。各客户端的手工导入节点均写入配置。可以在策略组或 Xray 的负载均衡器中选择节点来源，并按节点名称填写包含和排除正则。后端支持 Base64 节点订阅，节点导入也可粘贴 Base64 内容。客户端统计头会在只有一个来源且上游提供统计时透传。

生成链接或更新配置时，后端加密保存拉取令牌、上游链接和发布配置。打开或刷新网页时，已关联的发布自动同步链接、订阅和流量信息。网页同步、预览及客户端拉取都会复用近 60 秒内的上游快照。较长的 `SUBGRAFT_REFRESH_SECONDS` 设置会延长复用时间。点击「更新订阅」可立即刷新快照。

每份发布保留当前配置及最近一次成功产物。生成失败时，有成功产物可供回退。首次构建失败返回 503。公共版默认复用最近 60 秒的成功产物。快照更新后，客户端下次拉取时会使用新快照生成配置。所有拉取响应均使用 `Cache-Control: no-store`。

## 安全与脱敏

- **统一敏感信息脱敏**：本地存储、普通项目备份和公开模板统一通过 `src/shared/model/secrets.js` 剔除上游订阅地址、节点、敏感键值、管理密码、入站/出站凭据与 MITM 证书口令。完整迁移请使用带口令的 AES-256-GCM 加密备份。
- **规则集与上游地址校验**：远程规则集拉取仅允许白名单 GitHub 仓库路径，并拒绝路径穿越与查询参数；上游订阅拉取强制公开地址与重定向校验。
- **CSP 与访问防护**：Node、Vercel 与 Cloudflare Workers 入口统一返回严格 CSP（阻止内联脚本与 `<style>` 标签，仅允许运行时动态 `style` 属性）及 `Referrer-Policy: no-referrer`。限流和 Turnstile 的源码位于 `deploy/private-protection/`，启用后覆盖全部高开销 `/api/*` 接口；默认公开构建的 Vercel 函数、Worker 与 Docker 镜像均不包含私有防护模块，发布数量和存储容量上限仍由核心服务执行。启用方法见[部署防护说明](deploy/private-protection/README.md)。

## 存储

| 选择 | 配置和产物的存放位置 |
| --- | --- |
| 默认 | 使用部署者配置的发布主库。可设置 `SUBGRAFT_DEFAULT_DATABASE_URL` 指定独立 PostgreSQL 库，或设置 `SUBGRAFT_DEFAULT_STORAGE=s3` 使用部署者配置的私有桶 |
| S3 兼容 API | 用户填写端点、私有桶、区域和访问密钥，支持 R2 和 Supabase Storage |
| PostgreSQL 数据库 URL | 用户填写包含数据库名、角色和密码的连接 URL |

主库保存发布索引、令牌摘要和加密后的连接凭据。配置、上游订阅和产物在保存前加密。远端存储切换保留链接。撤销、过期和迁移产生的远端对象由清理任务重试删除。请为发布后端分配专用桶或前缀的读、写、删权限。用户自带存储与主库发布共享发布名额。使用公共后端编译时，后端可在运行时读取节点和配置。

部署者设置 `SUBGRAFT_DEFAULT_DATABASE_URL` 时，在该连接串指定的数据库执行 `deploy/user-supabase.sql`，再将连接串保存到服务端 Secrets。这个数据库保存选择「默认」的发布配置、上游订阅与编译产物。新发布直接写入该库，已有的默认发布在点击「更新配置」时迁移，原拉取链接继续可用。

自带 PostgreSQL 支持 Supabase、Neon 和部署者通过 `SUBGRAFT_POSTGRES_STORAGE_HOSTS` 加入的主机。连接需能从发布后端访问并通过 TLS 证书校验，端口为 5432 或 6543。常见的 `sslmode=require` 可以保留，后端始终校验证书和主机名。连接串的其他查询参数不适用。按 `deploy/user-supabase.sql` 在 URL 指定的数据库建表并用专用角色连接。

添加或编辑后端时，「测试连接」和「保存并使用」会验证所选发布存储。独立数据库和对象存储使用临时对象检查写入、读回和删除权限。

发送存储凭据应使用 HTTPS。加密使用 AES-256-GCM，部署密钥用 `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` 生成。密钥应存入部署平台的 Secrets，并在重部署时保留。

## Vercel + Supabase

1. 创建 Supabase 项目。将专用服务端数据库连接地址配置为 `SUBGRAFT_DATABASE_URL`，可使用兼容 IPv4 的 Supabase 会话连接池。设置 `SUBGRAFT_DB_DRIVER=postgres`。主库迁移位于 `src/server/storage/schema.sql`，服务启动时执行建表，并在 Postgres 上为发布相关表启用行级安全策略。连接角色需要建表与增删改查权限。
2. 在 Vercel 导入原仓库或 fork。仓库的 `vercel.mjs` 会构建 Vite 页面和 Node.js Function（服务端运行时仅加载轻量的 `src/shared/section-meta.js`，不打包前端编辑器大体积 JSON Schema）。设置 `SUBGRAFT_PUBLIC_URL`、`SUBGRAFT_STORAGE_KEY` 和 `CRON_SECRET`。每日清理任务使用平台提供的 Bearer 认证。
3. `/s/<token>` 由同一个 Vercel Function 处理。旧部署可将原公开域名直接接到 Vercel 并移除旧 Worker 路由。保留 PostgreSQL 主库、加密密钥和公开域名即可沿用原拉取链接。拉取路径包含读令牌，配置日志转发时应排除该路径及认证头。
4. 按 `.env.example` 调整配额。公共模式默认每个浏览器最多 6 份发布，全站最多 500 份。未成功拉取的发布默认保留 7 天，成功拉取后的闲置期限默认 30 天。自带存储可设 `SUBGRAFT_ALLOW_USER_STORAGE=0` 关闭。
5. 前端与发布后端分开部署时，在 `SUBGRAFT_ALLOWED_ORIGINS` 填入前端 HTTPS 源地址，用逗号分隔。在「设置 → 发布后端」管理服务地址及默认存储。

自用项目可以在 Vercel 的 Production 环境设置 `SUBGRAFT_PROTECTION=1`、`SUBGRAFT_RATE_LIMIT=1`、`SUBGRAFT_TURNSTILE=1`、`TURNSTILE_SITE_KEY` 和 `TURNSTILE_SECRET_KEY`，再触发一次部署。将生产域名加到 Turnstile 小组件的允许主机名。之后推送生产分支会自动构建带防护的版本。公开部署入口只需提供核心服务变量。

## Cloudflare Workers + D1

`workers.js` 处理 `/api/*`、`/s/*` 及定时清理，`wrangler.toml` 将 `dist/` 作为静态页面一起部署。服务端与 Worker 运行时仅依赖轻量的 `src/shared/section-meta.js`，不打包前端编辑器自动补全 Schema。D1 仅在此部署方式中用作发布主库。Node、Docker 和 Vercel 继续使用原有数据库配置。

1. 安装项目依赖，运行 `pnpm dlx wrangler d1 create subgraft`，将返回的 `database_id` 填入 `wrangler.toml`，绑定名保留 `DB`。
2. 连续执行以下命令初始化数据库。用 `--local` 替换 `--remote` 可初始化本地数据库。

   ```sh
   pnpm dlx wrangler d1 execute DB --remote --file src/server/storage/schema.sql
   pnpm dlx wrangler d1 execute DB --remote --file deploy/d1-objects.sql
   ```

   已有 D1 部署升级时，重新执行第一条命令创建订阅快照及配置管理表。

3. 在 `wrangler.toml` 的 `[vars]` 中设置 `SUBGRAFT_PUBLIC_URL` 为实际 HTTPS 域名。使用 `pnpm dlx wrangler secret put SUBGRAFT_STORAGE_KEY` 保存存储密钥。仅通过 Cron 清理时可留空 `CRON_SECRET`。本地开发用 `.dev.vars`，并以本地地址访问 `/api/*`。
4. 执行 `pnpm build` 和 `pnpm dlx wrangler deploy`。本地使用 `pnpm dlx wrangler dev`。Wrangler 会在打包前运行 `src/scripts/prepare-worker.mjs`，校验并生成内嵌的 Sub-Store 模块。

## Docker

```sh
docker build -t subgraft .
docker volume create subgraft
docker run --rm -p 127.0.0.1:3210:3210 -v subgraft:/data --name subgraft subgraft
```

`Dockerfile` 采用多阶段构建，运行镜像仅包含构建产物与服务端运行时（`dist/`、`public/defaults/`、`src/server/`、`src/shared/`、`package.json`、`node_modules/`），并通过 `.dockerignore` 排除本地缓存、测试、文档及无关部署文件。

升级现有部署时，在 `-v` 中继续使用原来的数据卷名。通过 `docker build --build-arg` 传入内置后端的两个 `VITE_SUBGRAFT_BACKEND_*` 变量，运行时后端配置可通过 `docker run --env-file .env` 传入。继续将 `SUBGRAFT_SQLITE_PATH` 设置在挂载目录，或者切到 PostgreSQL。公开访问时在反向代理启用 HTTPS，并关闭拉取路径和认证头的访问日志。

## 节点解析

SubGraft 使用固定版本的 Sub-Store 官方独立模块，并为 Xray 节点转换出站配置。同名节点在合并时追加来源名，同一来源重名时追加序号。许可、源码与校验值见 `src/server/vendor/NOTICE.md`。
