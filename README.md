<div align="center">
  <p>
    <img src="public/favicon.svg" width="84" height="84" alt="SubGraft" />
  </p>

  <h1><b>SubGraft</b></h1>

  <p>
    <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/Fallensakura715/Sub-Graft/tree/deploy-workers-full"><img src="https://deploy.workers.cloudflare.com/button" height="32" alt="Deploy to Cloudflare" /></a>
    &nbsp;
    <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FFallensakura715%2FSub-Graft&project-name=subgraft&repository-name=subgraft&env=SUBGRAFT_STORAGE_KEY,SUBGRAFT_PUBLIC&envDescription=SUBGRAFT_STORAGE_KEY%20%E5%A1%AB%E5%86%99%E8%87%B3%E5%B0%91%2032%20%E4%BD%8D%E9%9A%8F%E6%9C%BA%E5%AF%86%E9%92%A5%EF%BC%9BSUBGRAFT_PUBLIC%20%E8%87%AA%E7%94%A8%E5%A1%AB%200&stores=%5B%7B%22type%22%3A%22postgres%22%7D%5D"><img src="https://vercel.com/button" height="32" alt="Deploy with Vercel" /></a>
    &nbsp;
    <a href="https://railway.com/new/github?repo=https://github.com/Fallensakura715/Sub-Graft"><img src="https://railway.com/button.svg" height="32" alt="Deploy on Railway" /></a>
  </p>

  <p>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-111827?style=flat-square&logo=gnu&logoColor=white" alt="License: AGPL-3.0" /></a>
    <img src="https://img.shields.io/badge/Vue-3.5-4FC08D?style=flat-square&logo=vuedotjs&logoColor=white" alt="Vue 3.5" />
    <img src="https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" />
    <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
    <img src="https://img.shields.io/badge/Node.js-%E2%89%A524.11-5FA04E?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node.js >= 24.11" />
    <img src="https://img.shields.io/badge/Cloudflare_Workers-F38020?style=flat-square&logo=cloudflareworkers&logoColor=white" alt="Cloudflare Workers" />
    <img src="https://img.shields.io/badge/Vercel-000000?style=flat-square&logo=vercel&logoColor=white" alt="Vercel" />
    <img src="https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker" />
  </p>
</div>

SubGraft 是一个用于创建、保存和同步代理配置的可视化面板，并提供适用于多种客户端的完整配置订阅链接。

> 文档：[功能说明](docs/features.md) ｜ [部署教程](docs/deployment.md) ｜ [环境变量](docs/environment.md)

## 一键部署

支持 **后端**、**前端** 与 **完整项目** 三种部署方式：纯后端、不打包静态资源；纯前端不含任何 Serverless Function。

存储方式可以通过设置环境变量自由组合，以下是推荐的组合以及懒人部署版：

Cloudflare Workers 推荐直接点击下方 **Deploy to Cloudflare** 一键部署（自动预填命令、绑定 D1 并在部署页填写密钥，新建仓库可勾 **Private**）；如需保留 Fork 以便后续 **Sync fork** 更新，也可 [Fork 本项目](https://github.com/Fallensakura715/Sub-Graft/fork) 后在 [Cloudflare Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages) 导入部署（详见 [Cloudflare Workers 说明](docs/deployment.md#cloudflare-workers)）。

| 形态 | 平台 | 体积特点 | 一键部署 |
| --- | --- | --- | --- |
| **仅后端** | Cloudflare Workers + D1 | 无前端、无 `postgres` 依赖、D1 自动建表 | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Fallensakura715/Sub-Graft/tree/deploy-workers-backend)<br>或 [Fork `main`](https://github.com/Fallensakura715/Sub-Graft/fork) → [Cloudflare 导入](docs/deployment.md#cloudflare-workers) |
| **仅后端** | Vercel + PostgreSQL | 无 Vite、无 `dist/`、单精简 Function | [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FFallensakura715%2FSub-Graft%2Ftree%2Fdeploy-vercel-backend&project-name=subgraft-backend&repository-name=subgraft-backend&env=SUBGRAFT_STORAGE_KEY,SUBGRAFT_ALLOWED_ORIGINS,SUBGRAFT_PUBLIC&envDescription=SUBGRAFT_STORAGE_KEY%20%E5%A1%AB%E5%86%99%E8%87%B3%E5%B0%91%2032%20%E4%BD%8D%E9%9A%8F%E6%9C%BA%E5%AF%86%E9%92%A5%EF%BC%9BSUBGRAFT_ALLOWED_ORIGINS%20%E5%A1%AB%E5%89%8D%E7%AB%AF%E5%9F%9F%E5%90%8D%E6%88%96%20*%EF%BC%9BSUBGRAFT_PUBLIC%20%E8%87%AA%E7%94%A8%E5%A1%AB%200&stores=%5B%7B%22type%22%3A%22postgres%22%7D%5D) |
| **仅后端** | Docker / GHCR | 仅 2 个生产依赖，无前端与 Schema | `ghcr.io/fallensakura715/sub-graft:backend` / [docker-compose.backend.yml](docker-compose.backend.yml) |
| **仅后端** | Railway (Docker) | 零构建拉取镜像或精简 Dockerfile | 见 [Railway (Docker)](docs/deployment.md#railway-docker) |
| **仅前端** | Cloudflare Workers Assets | 纯静态 `dist/`，0 个 Worker 函数 | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Fallensakura715/Sub-Graft/tree/deploy-frontend) |
| **仅前端** | Vercel 静态托管 | 纯静态 `dist/`，0 个 Serverless Function | [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FFallensakura715%2FSub-Graft%2Ftree%2Fdeploy-frontend&project-name=subgraft-web&repository-name=subgraft-web) |
| **仅前端** | GitHub Pages | 自动适配仓库子路径 | Fork 本项目后手动运行 Actions 中的 **Deploy Static Frontend to GitHub Pages** |
| **完整项目** | Cloudflare Workers + D1 | 前端静态资源 + Worker API，D1 自动建表 | [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Fallensakura715/Sub-Graft/tree/deploy-workers-full)<br>或 [Fork `main`](https://github.com/Fallensakura715/Sub-Graft/fork) → [Cloudflare 导入](https://dash.cloudflare.com/?to=/:account/workers-and-pages) |
| **完整项目** | Vercel + PostgreSQL | Vite 前端 + Node Function | [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FFallensakura715%2FSub-Graft&project-name=subgraft&repository-name=subgraft&env=SUBGRAFT_STORAGE_KEY,SUBGRAFT_PUBLIC&envDescription=SUBGRAFT_STORAGE_KEY%20%E5%A1%AB%E5%86%99%E8%87%B3%E5%B0%91%2032%20%E4%BD%8D%E9%9A%8F%E6%9C%BA%E5%AF%86%E9%92%A5%EF%BC%9BSUBGRAFT_PUBLIC%20%E8%87%AA%E7%94%A8%E5%A1%AB%200&stores=%5B%7B%22type%22%3A%22postgres%22%7D%5D) |
| **完整项目** | Railway (Docker) | Dockerfile 构建，内置 `/api/health` 探活 | [![Deploy on Railway](https://railway.com/button.svg)](https://railway.com/new/github?repo=https://github.com/Fallensakura715/Sub-Graft) |
| **完整项目** | Docker / GHCR | 多阶段精简镜像，默认内置 SQLite | `ghcr.io/fallensakura715/sub-graft:latest` / [docker-compose.yml](docker-compose.yml) |

详细平台配置、纯前端连接自建后端与存储方案请查看 [部署教程](docs/deployment.md)。

## Build

需要 Node.js 24.11 或更新版本及 pnpm 11.25。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
pnpm start          # 合并全栈（API + 前端）
pnpm start:backend  # 仅启动纯后端 API
```

开发与生产服务默认监听 `http://127.0.0.1:3210`（开发模式 API 监听 `3211` 由 Vite 代理）。本地可复制 [`.env.example`](.env.example) 为 `.env`，启动时会自动读取；详细说明见 [环境变量](docs/environment.md) 与 [部署教程](docs/deployment.md)。

## License

本项目基于 [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE) 开源发布。第三方组件与图标许可说明分别见 [src/server/vendor/NOTICE.md](src/server/vendor/NOTICE.md) 与 [public/client-icons/SOURCES.md](public/client-icons/SOURCES.md)。

## Credits

- [Sub-Store](https://github.com/sub-store-org/Sub-Store)
- [GUI-for-Cores](https://github.com/GUI-for-Cores)
- [Linux Do](https://linux.do)
