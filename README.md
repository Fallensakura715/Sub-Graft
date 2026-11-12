# 订阅工坊

订阅工坊使用结构化项目数据维护各客户端配置，再分别编译为 Mihomo、sing-box 1.15、Loon、Quantumult X 或 Shadowrocket 配置。默认模板来自 `public/defaults/` 中的 Mihomo 适配数据和用户提供的 Quantumult X 配置。

## 启动

从 `subscription-studio` 目录运行：

    pnpm install --frozen-lockfile
    pnpm start

默认只监听 `127.0.0.1:3210`。打开 <http://127.0.0.1:3210>。SubConverter 默认地址为 `http://127.0.0.1:25500`。

## 发布客户端订阅

在“配置预览”中发布完整配置后，工作台会生成 `/s/<token>` 拉取链接。再次发布会更新相同链接；撤销后链接立即失效。发布配置保存在 `.runtime/published.json`，该目录已加入 `.gitignore`。链接持有者可以读取完整配置，包括节点、面板令牌和已填写的证书。

默认监听地址只供本机访问。要让手机或其他设备读取配置，需要将服务部署在它们可访问的主机上，并设置 `HOST=0.0.0.0`；公开使用时应通过 HTTPS 反向代理，并在“公开站点根地址”填写反向代理的站点地址。不要将发布链接公开分享。

## 配置边界

- 各客户端分别维护 DNS、分流、策略组、入站、面板及 MITM 字段。sing-box 的 DNS 服务器与 DNS 规则分开编辑。
- Mihomo 和 sing-box 分别使用 MRS 与 SRS 规则文件；编译器不会只改扩展名伪装成另一种格式。iOS 客户端将可转换的规则展开为各自的原生语法。
- Quantumult X 默认配置保留其远程规则、远程重写等未建模段落；转换到其他 iOS 客户端时，无法转换的语法会报错或显示警告。
- SubConverter 按目标格式返回节点。sing-box 后端不支持时，会显式适配受支持的 Clash 节点协议；遇到未适配协议会停止编译。
- sing-box 1.15 的 TUN 配置不包含 `stack` 字段。
- DNS、规则与策略组顺序可拖动或使用上下按钮调整。规则卡片上下的插入点可直接创建选定类型的规则。
- 配置页面可填写客户端原生 YAML/JSON 片段；INI 客户端可填写原生配置段。高级扩展仅保留在当前页面会话中，不进入普通自动保存。
- MITM 配置只输出到有相应原生能力的客户端。证书需要在客户端生成、安装并信任。

## 备份与验证

节点、订阅 URL、面板 Token 和 MITM 证书不会写入普通项目备份。加密备份使用浏览器本地 PBKDF2-SHA-256 和 AES-256-GCM。

运行 `node --test tests/*.test.mjs` 执行测试。Mihomo 与 sing-box 模板也可用对应版本的客户端命令行执行配置检查。
