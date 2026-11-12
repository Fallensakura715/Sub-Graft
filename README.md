# 订阅工坊

从 `subscription-studio` 目录运行：

    pnpm install --frozen-lockfile
    pnpm start

开发服务只监听 `127.0.0.1:3210`。打开 <http://127.0.0.1:3210>。

建议先选择 sing-box 或 Mihomo 的 TUN 模板，再调整规则。规则库按目录浏览，添加规则集之后才会在编译时读取规则内容。

## 配置边界

- 每种客户端有独立的 DNS、策略组、规则和客户端特有选项。切换客户端不会同步不同客户端的字段。
- sing-box 使用 1.15 配置模型。Mihomo 和 sing-box 使用不同的二进制规则文件；编译器会检查扩展名并拒绝不匹配的规则。
- Surge、Loon、Quantumult X 和 Shadowrocket 的规则集会在导出时展开为客户端原生规则。无法无损识别的域名通配写法会报错。
- SubConverter 后端按目标客户端请求原生节点格式。当前后端不支持 sing-box 节点时，工作台仅对已适配协议执行 Clash 格式转换；遇到未支持节点会停止并显示错误。
- Quantumult X 的节点必须为该客户端原生 `[server_local]` 文本格式。
- MITM 页面只为有原生 MITM 配置段的客户端生成配置。需要在客户端内生成、安装并信任解密证书。

## 节点与备份

节点、订阅 URL、面板 token 和 MITM 证书只保存在当前页面内存，不写入浏览器本地自动保存。配置下载会按用户操作包含当前值。普通项目备份会排除敏感字段。加密备份使用浏览器本地 PBKDF2-SHA-256 和 AES-256-GCM。

## 验证

运行 `pnpm test`。Mihomo 和 sing-box 模板还分别使用 Mihomo 1.19.32、sing-box 1.15.0-alpha.13 执行配置检查。
