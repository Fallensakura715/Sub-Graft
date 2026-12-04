# SubGraft Cloudflare Workers 全栈部署分支

本分支由主仓库自动同步生成，包含前端静态资源构建与 Cloudflare Workers 后端（`/api/*`、`/s/<token>` 与定时清理）。

## 必填密钥（Secrets）

- `SUBGRAFT_STORAGE_KEY`：用于加密存储订阅源与发布配置的密钥（建议 32 字节以上随机字符串）。

## 常用环境变量

- `SUBGRAFT_PUBLIC`：是否启用公开实例模式（默认 `0`）。
- `SUBGRAFT_PUBLIC_URL`：可选，自定义对外生成的订阅链接域名。
- `CRON_SECRET`：可选，用于手动调用 `/api/cleanup` 的校验密钥。

## D1 数据库

默认使用绑定的 D1 数据库 `DB`（首次请求自动建表）；也可通过设置 `SUBGRAFT_DATABASE_URL`（Turso/libSQL 或任意 PostgreSQL）或绑定 `HYPERDRIVE` 切换到其他 SQL 数据库，并可叠加 S3 兼容存储或独立 PostgreSQL。
