# SubGraft 私有部署防护

将此目录保存在私有仓库或部署文件中，并在部署检出目录下放到 `deploy/private-protection/`。公开仓库和默认 Docker 构建会忽略整个目录。

- `index.mjs` 实现请求限流、管理操作限流、上游刷新预算和 Turnstile 服务端验证。
- `TurnstileModal.vue` 供 Vite 构建验证组件。设置 `VITE_SUBGRAFT_TURNSTILE=0` 可以构建仅启用限流的前端。

## 环境变量

在后端设置以下变量来显式启用两项功能。密钥通过运行环境注入。

```dotenv
SUBGRAFT_PROTECTION=1
SUBGRAFT_RATE_LIMIT=1
SUBGRAFT_TURNSTILE=1
TURNSTILE_SITE_KEY=
TURNSTILE_SECRET_KEY=
```

将页面域名加入 Turnstile 小组件的允许域名，并通过 `SUBGRAFT_PUBLIC_URL` 或 `SUBGRAFT_ALLOWED_ORIGINS` 配置服务端认可的来源。已有部署可继续使用原来的 Turnstile 密钥和公开地址。将 `SUBGRAFT_TURNSTILE` 或 `SUBGRAFT_RATE_LIMIT` 单独设为 `0` 可关闭对应功能。

| 可选限流变量 | 默认值 |
| --- | ---: |
| `SUBGRAFT_CREATE_PER_IP_HOUR` | 10 |
| `SUBGRAFT_REQUESTS_PER_IP_MINUTE` | 50 |
| `SUBGRAFT_REQUESTS_PER_LINK_MINUTE` | 30 |
| `SUBGRAFT_REQUESTS_GLOBAL_PER_MINUTE` | 300 |
| `SUBGRAFT_MANAGEMENT_PER_IP_MINUTE` | 20 |
| `SUBGRAFT_MANAGEMENT_PER_PUBLICATION_MINUTE` | 10 |
| `SUBGRAFT_MANAGEMENT_ROTATIONS_PER_HOUR` | 4 |
| `SUBGRAFT_UPSTREAM_REQUESTS_PER_DAY` | 1500 |

## 部署

**Node.js**。放入目录后运行 `pnpm build`，再用上述环境变量启动。SQLite 和 PostgreSQL 会自动创建或复用 `studio_quota` 表。

**Docker**。先在宿主机放入私有目录并执行 `pnpm build`。用默认镜像启动时，在原有数据卷之外将这两个目录只读挂载。下面的命令从仓库根目录的 Bash 或兼容 shell 执行。

```sh
docker run --rm -p 127.0.0.1:3210:3210 --env-file .env \
  -v subgraft:/data \
  --mount "type=bind,source=$PWD/deploy/private-protection,target=/app/deploy/private-protection,readonly" \
  --mount "type=bind,source=$PWD/dist,target=/app/dist,readonly" \
  subgraft
```

**Vercel**。在私有 CI 中先运行 `vercel pull --environment=production`，把模块放到构建目录，再运行 `vercel build --prod` 和 `vercel deploy --prebuilt --prod`。Vite 构建会包含小组件，`vercel.json` 会将模块入口加入函数文件。使用部署环境变量和 Secrets 启用后端防护。

**Workers**。把模块放进私有构建目录。首次启用限流时，在应用主库迁移后执行这两条命令，再按项目的 Workers 步骤构建和部署。把 `--remote` 换为 `--local` 可用于本地 D1。

```sh
node -e "import('./deploy/private-protection/index.mjs').then(({quotaSchema}) => console.log(quotaSchema.join(';\n') + ';'))" > protection-schema.sql
pnpm dlx wrangler d1 execute DB --remote --file protection-schema.sql
```

## 验证凭证

页面将 Turnstile 返回的一次性凭证交给服务端验证。验证通过后，服务端用密钥签发绑定浏览器标识及公开地址的五分钟凭证，页面保存在内存中。后续请求由服务端验签，数据库只记录限流配额。发布管理令牌独立使用。

运行 `node --test deploy/private-protection/protection.test.mjs` 可验证模块。
