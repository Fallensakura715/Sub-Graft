# SubGraft Docker / Railway 纯后端部署分支

本分支由主仓库自动同步生成，仅包含纯后端 Node.js 服务（`src/server/api-server.mjs`）、瘦身 `Dockerfile` 与 `railway.json`，适用于 Railway 或 Docker 一键部署。

## 常用环境变量

- `SUBGRAFT_ALLOWED_ORIGINS`：允许跨域访问的前端域名列表（纯后端建议设为你的前端地址或 `*`）。
- `SUBGRAFT_STORAGE_KEY`：用于加密存储订阅源与发布配置的密钥（建议 32 字节以上随机字符串）。
- `SUBGRAFT_PUBLIC_URL`：可选，自定义对外生成的订阅链接域名。
- `SUBGRAFT_DATABASE_URL`：可选，连接外部 PostgreSQL；留空时默认使用持久化卷 `/data/subgraft.sqlite`。
- `SUBGRAFT_PUBLIC`：是否启用公开实例模式（默认 `0`）。

健康检查路径为 `/api/health`，持久化数据目录为 `/data`。
