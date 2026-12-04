# SubGraft Workers 纯后端部署分支

本分支由主仓库自动同步生成，仅包含 Cloudflare Workers 纯后端运行时（`/api/*` 与 `/s/<token>`），不含前端静态资源与 `postgres` 依赖。

## 必填密钥（Secrets）

- `SUBGRAFT_STORAGE_KEY`：用于加密存储订阅源与发布配置的密钥（建议 32 字节以上随机字符串）。

## 常用环境变量

- `SUBGRAFT_ALLOWED_ORIGINS`：允许跨域访问的前端域名列表（默认 `*`，生产建议改为你的前端地址）。
- `SUBGRAFT_PUBLIC`：是否启用公开实例限流保护（默认 `0`）。
- `SUBGRAFT_PUBLIC_URL`：可选，自定义对外生成的订阅链接域名。
- `CRON_SECRET`：可选，用于手动调用 `/api/cleanup` 的校验密钥。

## D1 数据库

默认使用绑定的 D1 数据库 `DB`（首次请求自动建表）；也可不绑 D1 或覆盖主库，通过设置 `SUBGRAFT_DATABASE_URL`（支持 Turso/libSQL `libsql://...` + `SUBGRAFT_DATABASE_AUTH_TOKEN`，或 Neon PostgreSQL `postgresql://...@*.neon.tech/...`）切换到其他 SQL 数据库，并可叠加 S3 兼容存储（`SUBGRAFT_DEFAULT_STORAGE=s3`）。
