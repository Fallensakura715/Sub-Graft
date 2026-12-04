# SubGraft 纯静态前端部署分支

本分支由主仓库自动同步生成，仅包含浏览器端静态应用，可直接部署至 Cloudflare Workers Static Assets / Pages、Vercel 或其他静态托管平台。

## 可选构建环境变量

- `VITE_SUBGRAFT_BACKEND_URL`：可选，预设纯后端 API 地址（例如 `https://api.example.com`）；留空时也可在网页「设置 → 后端」中随时填写。
- `VITE_SUBGRAFT_BACKEND_NAME`：可选，预设后端显示名称。
- `VITE_BASE_PATH`：可选，子路径部署前缀（默认 `/`）。

所有配置编辑、规则编译、校验与预览均在浏览器本地完成；仅远程订阅拉取与发布管理需要连接后端。
