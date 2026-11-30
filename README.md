# 订阅工坊

订阅工坊编辑结构化配置并编译为 Mihomo YAML、sing-box 1.15 JSON、Loon CONF、Quantumult X CONF、Shadowrocket CONF 或 Xray JSON。每个客户端均有「分流」和「简洁默认」两套独立模板。选中模板会载入该模板的配置。自己的配置可保存为个人模板。

## 本地运行

需要 Node.js 24.11 或更新版本及 pnpm 11.25。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
pnpm start
```

开发和生产页面默认位于 `http://127.0.0.1:3210`。开发环境的 API 监听 3211，由 Vite 代理。部署选项见 `.env.example`。本地可复制成 `.env`，`pnpm dev` 和 `pnpm start` 会在启动时读取。修改 `.env` 后重启工坊。发布主库及本地加密密钥默认写入 `.runtime`。备份 SQLite 文件时应同时备份相邻的 `.key` 或部署环境中的加密密钥。

## 发布与管理

1. 添加上游订阅或手工节点，按需编辑所选客户端。
2. 点击「发布」并选择存储。将生成的 `/s/<token>` 链接导入客户端。
3. 更改配置后点击「更新发布」。同一后端上的配置、来源或存储更新沿用原链接。换发和撤销会使旧链接失效。
4. 在发布窗口查看、复制或换发管理 token。另一台设备选择同一工坊后端后，可通过「管理另一端已发布的配置」输入管理 token 或导入凭据文件。附上原拉取链接即可在新设备继续使用该链接。换发管理 token 会使旧管理凭据失效，客户端链接仍可拉取。管理接口按 IP 和发布分别限流，换发另计小时额度。

客户端拉取时，工坊获取节点并编译完整配置。Loon 和 Quantumult X 的远程来源由客户端获取。Shadowrocket 的来源支持显式选择客户端直拉。由客户端获取的来源只用 HEAD 查询统计。网页可逐源刷新统计。客户端统计头仅在一个远程来源有有效数据时透传。

每份发布保留当前配置及最近一次成功产物。刷新失败或预算不足会回退到已有产物和对应统计。首次构建失败返回 503。公共版默认复用最近 60 秒的成功结果。自托管默认每轮重新拉取，并合并重叠请求。所有拉取响应均使用 `Cache-Control: no-store`。

历史发布链接升级后需要重新签发。运行 `pnpm cleanup:legacy` 查看旧记录数。重新签发并检查新链接后，运行 `pnpm cleanup:legacy --delete` 删除旧 `.runtime/published.json`。相同命令二次运行会提示没有旧发布文件。

## 存储

| 选择 | 配置和产物的存放位置 |
| --- | --- |
| 默认 | 使用部署者配置的工坊主库。可设置 `STUDIO_DEFAULT_DATABASE_URL` 指定独立 PostgreSQL 库，或设置 `STUDIO_DEFAULT_STORAGE=s3` 使用部署者配置的私有桶 |
| S3 兼容 API | 用户填写端点、私有桶、区域和访问密钥，支持 R2 和 Supabase Storage |
| PostgreSQL 数据库 URL | 用户填写包含数据库名、角色和密码的连接 URL |

主库保存发布索引、配额、令牌摘要和加密后的连接凭据。配置、上游订阅和产物在保存前加密。远端存储切换保留链接。撤销、过期和迁移产生的远端对象由清理任务重试删除。请为工坊分配专用桶或前缀的读、写、删权限。用户自带存储与主库发布共享发布名额和刷新预算。使用公共工坊编译时，后台可在运行时读取节点和配置。

部署者设置 `STUDIO_DEFAULT_DATABASE_URL` 时，在该连接串指定的数据库执行 `deploy/user-supabase.sql`，再将连接串保存到服务端 Secrets。这个数据库保存选择「默认」的发布配置、上游订阅与编译产物。新发布直接写入该库，已有的默认发布在点击「更新发布」时迁移，原拉取链接继续可用。

自带 PostgreSQL 支持 Supabase、Neon 和部署者通过 `STUDIO_POSTGRES_STORAGE_HOSTS` 加入的主机。连接需能从工坊访问并通过 TLS 证书校验，端口为 5432 或 6543。常见的 `sslmode=require` 可以保留，工坊始终校验证书和主机名。连接串的其他查询参数不适用。按 `deploy/user-supabase.sql` 在 URL 指定的数据库建表并用专用角色连接。

发送存储凭据应使用 HTTPS。加密使用 AES-256-GCM，部署密钥用 `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"` 生成。密钥应存入部署平台的 Secrets，并在重部署时保留。普通项目备份会剔除上游地址、节点和凭据。

## Vercel + Supabase

1. 创建 Supabase 项目。将专用服务端数据库连接地址配置为 `STUDIO_DATABASE_URL`，可使用兼容 IPv4 的 Supabase 会话连接池。设置 `STUDIO_DB_DRIVER=postgres`。主库迁移位于 `src/server/storage/schema.sql`，服务启动时执行建表，并在 Postgres 上为工坊表启用 RLS。连接角色需要建表与增删改查权限。
2. 使用仓库的 `vercel.json` 部署 Vite 页面和 Node.js Function。设置 `STUDIO_PUBLIC_URL`、`STUDIO_STORAGE_KEY`、`TURNSTILE_SITE_KEY`、`TURNSTILE_SECRET_KEY` 和 `CRON_SECRET`。公开域名须在 Turnstile 允许来源中。每日清理任务使用平台提供的 Bearer 认证。
3. 在公开域名部署 `deploy/pull-worker.mjs`。设置 `STUDIO_VERCEL_ORIGIN` 为 Vercel 原始站点地址，将同一份随机 `STUDIO_PULL_PROXY_SECRET` 配到 Worker 和 Vercel。Worker 将拉取请求转发到固定的 `/api/pull` 路径。禁用边缘入口原始请求 URL 的访问日志和请求头采集。Vercel 的函数及其日志转发也应排除请求头和请求体采集。部署后以测试链接检查入口及函数访问日志。
4. 按配额调整 `.env.example` 中的限制。公共模式默认每个浏览器最多 5 份发布，全站最多 500 份。未成功拉取的发布默认保留 7 天，成功拉取后的闲置期限默认 30 天。客户端成功收到产物才更新使用时间。自带存储默认开放，可设 `STUDIO_ALLOW_USER_STORAGE=0` 关闭。
5. 若把前端与工坊后端放在不同域名，在后端的 `STUDIO_ALLOWED_ORIGINS` 填入前端 HTTPS Origin，用逗号分隔。前端在「设置 → 工坊后端」配置服务地址及默认存储。

## Docker

```sh
docker build -t subscription-studio .
docker volume create subscription-studio
docker run --rm -p 127.0.0.1:3210:3210 -v subscription-studio:/data --name subscription-studio subscription-studio
```

如需覆盖配置，可为 `docker run` 加 `--env-file .env`。继续将 `STUDIO_SQLITE_PATH` 设置在挂载目录，或者切到 PostgreSQL。公开访问时在反向代理启用 HTTPS，并关闭拉取路径和认证头的访问日志。

## 节点解析

工坊使用固定版本的 Sub-Store 官方独立模块，Xray 节点复用工坊的出站适配。同名节点在合并时追加来源名，同一来源重名时追加序号。许可、源码与校验值见 `src/server/vendor/NOTICE.md`。
