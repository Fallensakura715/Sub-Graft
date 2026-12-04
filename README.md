# SubGraft Vercel 纯后端部署分支

本分支由主仓库自动同步生成，仅包含 Vercel Node.js Function 纯后端（`/api/*` 与 `/s/<token>`），无前端构建步骤。

## 必填环境变量

- `SUBGRAFT_DATABASE_URL`（或 Vercel Postgres 集成自动注入的 `POSTGRES_URL` / `DATABASE_URL`）：PostgreSQL 连接串。
- `SUBGRAFT_STORAGE_KEY`：用于加密存储订阅源与发布配置的密钥（建议 32 字节以上随机字符串）。

## 常用环境变量

- `SUBGRAFT_ALLOWED_ORIGINS`：允许跨域访问的前端域名列表（例如 `https://your-frontend.pages.dev` 或 `*`）。
- `SUBGRAFT_PUBLIC`：是否启用公开实例模式（默认 `0`）。
- `SUBGRAFT_PUBLIC_URL`：可选，自定义对外生成的订阅链接域名。
- `CRON_SECRET`：Vercel Cron 调用 `/api/cleanup` 时的校验密钥。
