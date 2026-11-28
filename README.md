# 订阅工坊

订阅工坊使用结构化项目数据维护各客户端配置，再分别生成 Mihomo、sing-box 1.15、Loon、Quantumult X、Shadowrocket 和 Xray 客户端配置。现有模板源文件位于 `public/defaults/`。

## 启动

从 `subscription-studio` 目录运行开发服务：

需要 Node.js 20.19 或更新版本。

    pnpm install --frozen-lockfile
    pnpm dev

开发服务默认监听 `127.0.0.1:3210`。打开 <http://127.0.0.1:3210>。SubConverter 默认地址为 `http://127.0.0.1:25500`。

生产运行先执行 `pnpm build`，再执行 `pnpm start`；服务同样默认只监听 `127.0.0.1:3210`。

## 目录结构

```text
src/
  App.vue                 Vue 根组件
  main.js                 浏览器入口
  styles/                 模块化 Tailwind CSS v4 样式（main / tokens / theme / base / components / motion）
  stores/                 按领域拆分的响应式状态管理（studio/*）
  composables/            Vue 生命周期组合式函数（拖拽排序、滑块指示器、滚动条显隐）
  utils/                  无 Vue 依赖的纯工具与编辑器补全辅助模块
  components/
    ui/                   通用基础 UI 组件
    studio/               工作台业务复用组件（代码编辑器、分节标题、原生扩展等）
    layout/               顶部导航栏与侧边栏布局组件
    modals/               弹窗组件与按需加载容器
  views/                  页面级视图（订阅转换、设置与各客户端配置页）
  shared/                 前后端共用的项目模型与配置 Schema
  server/                 HTTP 接口、配置编译器与模板适配
  scripts/                开发启动脚本
public/defaults/          默认配置等静态文件
tests/                    回归测试
dist/                     构建产物（不提交）
```

`public/` 是静态资源源目录，Vite 会将其中的文件原样复制到 `dist/`。前端使用原生 Vue 3 SFC 与 Tailwind CSS v4。

## 页面与转换流程

- 桌面端使用固定应用窗口。顶部切换订阅转换、配置页面与设置；配置和设置内容在窗口内滚动。
- 订阅转换页添加或编辑订阅、查看节点文件、更新订阅。流量与到期时间来自后端返回的 `Subscription-Userinfo`，未提供时显示缺失状态。
- 目标客户端分别保留配置。生成链接与“导入”按钮同步使用当前目标客户端。
- “后端默认”直接生成 SubConverter 链接，不传入模板。选择内置或个人模板时，参数变化会更新工坊的 `/s/<token>` 链接；拉取时重新获取订阅节点并编译当前配置。
- 规则页集中管理规则和当前引用的规则集；“在线规则仓库”在弹窗内搜索和添加文件。各配置页右上角可查看本部分配置，预览默认只读。
- 默认客户端、默认后端、后端列表、主题、备份与个人模板集中在设置页。GitHub 图标暂指向 GitHub 首页，待替换为项目地址。

动态转换链接保存后端地址、订阅源和当前配置到 `.runtime/published.json`；链接持有者可以读取转换结果。再次编辑沿用当前客户端的同一链接。页面刷新后会重新生成链接。

## 发布客户端订阅

在“配置预览”中发布完整配置后，工作台会生成 `/s/<token>` 拉取链接。再次发布会更新相同链接；撤销后链接立即失效。发布配置保存在 `.runtime/published.json`，该目录已加入 `.gitignore`。链接持有者可以读取完整配置，包括节点、面板令牌和已填写的证书。

默认监听地址只供本机访问。要让手机或其他设备读取配置，需要将服务部署在它们可访问的主机上，并设置 `HOST=0.0.0.0`；公开使用时应通过 HTTPS 反向代理，并在“公开站点根地址”填写反向代理的站点地址。不要将发布链接公开分享。

## 配置边界

- 各客户端的 DNS、分流规则、策略组/出站、入站、面板与常规设置均在对应栏目中直接可视化编辑，选项较少的参数以分段选择方式呈现。代码编辑器根据客户端、配置段与光标层级自动补全字段名、类型提示及可选值（按 Tab / Enter 接受，按 Ctrl+Space 手动触发）。
- Xray 提供 RealIP 和 FakeIP 客户端模板，支持本机 SOCKS、HTTP、TUN 参数和原生出站 JSON 导入。订阅转换通过 SubConverter 的 Clash 节点接口适配 Xray 出站。遇到暂未适配的协议或参数时可导入原生出站。

- 各客户端分别维护 DNS、分流、策略组、入站、面板及 MITM 字段。sing-box 的 DNS 服务器与 DNS 规则分开编辑。
- Mihomo 和 sing-box 分别使用 MRS 与 SRS 规则文件；编译器不会只改扩展名伪装成另一种格式。iOS 客户端将可转换的规则展开为各自的原生语法。
- Quantumult X 默认配置保留其远程规则、远程重写等未建模段落；转换到其他 iOS 客户端时，无法转换的语法会报错或显示警告。
- SubConverter 按目标格式返回节点。sing-box 后端不支持时，会显式适配受支持的 Clash 节点协议；遇到未适配协议会停止编译。
- sing-box 1.15 的 TUN 配置不包含 `stack` 字段。
- DNS、规则与策略组顺序可拖动调整。“选择规则集”在弹窗中管理当前规则的选择，确认后应用；在线仓库也会列出模板中已有的规则集。
- 配置页面可填写客户端原生 YAML/JSON 片段；INI 客户端可填写原生配置段。高级扩展仅保留在当前页面会话中，不进入普通自动保存。
- MITM 配置只输出到有相应原生能力的客户端。证书需要在客户端生成、安装并信任。

## 字段来源

- Mihomo 参考官方文档、核心的 YAML 字段定义和示例配置。[配置文档](https://wiki.metacubex.one/en/config/) · [示例配置](https://github.com/MetaCubeX/mihomo/blob/Meta/docs/config.yaml)
- sing-box 使用官方 JSON Schema 的本地快照。[JSON Schema](https://sing-box.sagernet.org/schema.json)
- Xray 参考官方客户端配置文档和 Xray-core 的配置定义。[配置文档](https://xtls.github.io/en/config/) · [核心字段](https://github.com/XTLS/Xray-core/tree/main/infra/conf)
- Loon 和 Quantumult X 参考各自公开的配置示例。[Loon](https://github.com/Loon0x00/LoonExampleConfig/blob/master/example.conf) · [Quantumult X](https://github.com/crossutility/Quantumult-X/blob/master/sample.conf)
- Shadowrocket 参考公开配置样例，字段覆盖以样例为准。iOS 的重写和脚本表达式可按原生行编辑。[Shadowrocket 样例](https://github.com/Johnshall/Shadowrocket-ADBlock-Rules-Forever/tree/release)

## 备份与验证

节点、订阅 URL、面板 Token 和 MITM 证书不会写入普通项目备份。加密备份使用浏览器本地 PBKDF2-SHA-256 和 AES-256-GCM。

运行 `node --test tests/*.test.mjs` 执行测试。Mihomo 与 sing-box 模板也可用对应版本的客户端命令行执行配置检查。
