# 基于 OpenClaw 和 BrowserOS 的电商 Agent 平台

本仓库用于交付研电赛作品《基于 OpenClaw 和 BrowserOS 的电商 Agent 平台设计》的 OpenClaw 运行侧代码。平台把 OpenClaw 的任务理解与规划、BrowserOS MCP 的真实浏览器操作、电商后台需要的多店铺隔离、权限控制、调用审计和 PageGraph/RouteGraph 辅助连接成一条可部署、可验证的执行链路。

本项目不是重新实现浏览器，也不是简单暴露一组网页操作工具。我们的核心工作是把通用浏览器自动化能力改造成电商后台可控执行能力：店铺不能选错，写操作要确认，工具调用要受权限约束，失败原因要能回溯，页面经验要能沉淀、验证并按需辅助模型规划。

## 路径约定

本文所有路径均相对于本仓库根目录（本 README 所在目录）。本仓库已包含运行平台所需的全部源码和脚本，无需额外克隆外部仓库。

## 源码位置

| 模块 | 位置 | 作用 |
| --- | --- | --- |
| BrowserOS plugin 入口与 manifest | `extensions/browseros/index.ts`, `extensions/browseros/openclaw.plugin.json` | 注册 `browseros` gateway、18 个公开 contract tools、配置 schema 和命令别名。 |
| BrowserOS plugin 运行时 | `extensions/browseros/src/runtime.ts` | 环境路由、BrowserOS lifecycle ensure、allowlist/denylist/ACL、店铺确认、调用审计、附件路径桥、动作后上下文和 RouteGraph 观察辅助。 |
| 工具 schema 与原生工具映射 | `extensions/browseros/src/config.ts`, `extensions/browseros/src/browseros-tools.ts` | 定义 `discover`、`environment`、`routeGraph`、`status`、`native` 等 gateway action，以及 `browseros_*` 直连工具参数。 |
| BrowserOS MCP client | `extensions/browseros/src/mcp-client.ts` | 通过 MCP Streamable HTTP endpoint 调用 BrowserOS 原生浏览器工具，并归一化结果和错误。 |
| 店铺环境管理器 | `extensions/browseros/bin/browseros-shop-manager.mjs`, `extensions/browseros/bin/lib/browseros-shop-manager.mjs` | 创建多店铺 BrowserOS profile、分配端口、打开首次登录页、导出并写入 OpenClaw plugin 配置。 |
| PageGraph/RouteGraph 运行时辅助库 | `scripts/lib/page-graph-runtime.mjs`, `scripts/lib/page-graph-route-map.mjs`, `scripts/lib/page-graph-adapter.mjs` 等 | 把 BrowserOS 观察结果转换为 PageGraph evidence，裁剪 RouteMap/RouteMapPlanningBrief，保证图谱只做观察辅助。 |
| PDD 电商网页图谱 Skill | `skills/pdd-shop/SKILL.md`, `skills/pdd-shop/skill.json`, `skills/pdd-shop/graphs/final-near-full/page-graph.json` | 存放拼多多后台页面节点、路线、同页状态、恢复规则和任务说明，是 RouteGraph 的主要业务资产。 |
| 测试 | `extensions/browseros/tests/runtime.test.ts` | 覆盖 plugin runtime 的单元测试。 |

## 平台能力

- 通过 OpenClaw 接入大模型，由模型理解自然语言任务并规划步骤。
- 通过外部 BrowserOS 浏览器和 BrowserOS MCP 操作真实页面，包括打开页面、读取 snapshot、点击、填写、上传文件等。
- 通过 `browseros` gateway 收敛低频能力，通过精选 `browseros_*` 直连工具暴露高频动作，减少模型常驻工具 schema。
- 通过多店铺环境配置把不同店铺绑定到独立 BrowserOS profile、端口、下载目录和上传目录。
- 通过 `environment list/confirm` 和 `shopConfirmationId` 防止模型误操作错误店铺。
- 通过 allowlist、denylist 和 ACL 控制交互、写入、上传、脚本执行等高风险工具。
- 通过调用审计记录环境、工具、状态和失败原因，便于回溯。
- 通过 `browseros_get_attachment_paths` 桥接 OpenClaw 会话附件和 BrowserOS 文件上传。
- 通过 PageGraph/RouteGraph 辅助为复杂后台页面附加页面识别、候选路线和恢复提示，但不替代 BrowserOS 的真实页面结果。

## 外部依赖

运行平台需要三类东西同时就绪：

- OpenClaw 运行仓库，也就是本仓库。
- 外部 BrowserOS 桌面浏览器和 `browseros_server`。
- 大模型 API。本文给出无问芯穹 GenStudio API 的 DeepSeek V4 配置，也保留 OpenClaw 内置 DeepSeek provider 的最短路径。

基础工具建议使用 Node 24；最低需要 Node 22.16+。

## 从零部署

下面以 Windows PowerShell 为主。macOS/Linux 使用同名 `git`、`node`、`pnpm`、`openclaw` 命令即可，路径仍保持相对写法。

### Windows 一键启动（推荐）

下载或解压完整仓库后，直接双击根目录的 `start-browseros.cmd`，无需预先安装 Node.js、pnpm 或 BrowserOS。启动器会从官方地址下载缺失组件，校验 Node.js 官方 SHA-256 清单和 BrowserOS 的 `Felafax, Inc.` 数字签名，然后显示遮蔽输入内容的 DeepSeek API key 输入框，将 `deepseek/deepseek-v4-flash` 设为默认模型，再继续完成店铺环境创建、Gateway 启动和 Dashboard 打开。API key 由 OpenClaw 保存到用户认证档案，不会出现在启动命令、日志或仓库配置中。首次运行需要联网并下载约 200 MB。

运行 `start-browseros.cmd --prerequisites-dry-run` 可以只查看依赖检测和计划，不执行安装。以下步骤保留为手动部署和故障排查路径。

### 1. 手动安装基础工具

```powershell
winget install --id Git.Git -e
winget install --id OpenJS.NodeJS.LTS -e

git --version
node --version
npm --version

corepack enable
corepack prepare pnpm@latest --activate
pnpm --version
```

### 2. 准备源码

如果是新机器，从一个新的工作目录开始：

```powershell
git clone https://github.com/<your-org>/openclaw.git openclaw
cd openclaw
```

### 3. 安装外部 BrowserOS

1. 从 BrowserOS 官方下载页安装桌面版 BrowserOS。
2. 启动 BrowserOS，打开 `chrome://browseros/mcp`。
3. 确认页面显示 Server URL，形如 `http://127.0.0.1:<port>/mcp`。官方文档把这一步作为接入 OpenClaw 等 MCP client 的入口。
4. 保持 BrowserOS 可启动；我们的店铺管理器会为每个店铺 profile 生成独立端口，并把对应 `mcpUrl` 写入 OpenClaw plugin 配置。

用管理器检查 BrowserOS 可执行文件、`browseros_server` 和资源目录是否能被发现：

```powershell
$MANAGER = ".\extensions\browseros\bin\browseros-shop-manager.mjs"
node $MANAGER doctor --json
```

如果 `doctor` 找不到 BrowserOS，手动传入你机器上的实际位置。README 只保留占位值：

```powershell
$BROWSEROS_EXE = "<BrowserOS executable>"
$BROWSEROS_SERVER = "<browseros_server command>"
$BROWSEROS_RESOURCES = "<BrowserOS resources directory>"

node $MANAGER doctor `
  --browser-exe $BROWSEROS_EXE `
  --server-command $BROWSEROS_SERVER `
  --resources-dir $BROWSEROS_RESOURCES `
  --json
```

### 4. 安装并初始化 OpenClaw

```powershell
pnpm install
pnpm openclaw setup
pnpm ui:build
pnpm build
pnpm openclaw config file
```

`pnpm openclaw config file` 会输出当前 OpenClaw 配置文件位置。后续命令通过变量读取它，不在 README 中写任何本机路径：

```powershell
$OPENCLAW_CONFIG = "$(pnpm openclaw config file)"
```

### 5. 配置大模型 API

推荐使用无问芯穹 GenStudio API。先让启动 Gateway 的终端能读取 API Key：

```powershell
$env:GENSTUDIO_API_KEY = "<your GenStudio API key>"
```

创建 `openclaw-deepseek-v4.patch.json5`，内容如下：

```json5
{
  models: {
    mode: "merge",
    providers: {
      "genstudio-cp-deepseek": {
        api: "openai-completions",
        baseUrl: "https://cloud.infini-ai.com/maas/coding/v1",
        apiKey: {
          source: "env",
          provider: "default",
          id: "GENSTUDIO_API_KEY",
        },
        models: [
          {
            id: "deepseek-v4-flash",
            name: "DeepSeek V4 Flash",
            reasoning: false,
            input: ["text"],
            contextWindow: 1000000,
            maxTokens: 384000,
            cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
            compat: {
              thinkingFormat: "deepseek",
              supportsStore: false,
              supportsDeveloperRole: false,
              supportsUsageInStreaming: true,
              supportsReasoningEffort: true,
              supportsStrictMode: false,
              maxTokensField: "max_tokens",
              unsupportedToolSchemaKeywords: ["anyOf", "oneOf"],
            },
          },
        ],
      },
    },
  },
  agents: {
    defaults: {
      model: { primary: "genstudio-cp-deepseek/deepseek-v4-flash" },
      models: {
        "genstudio-cp-deepseek/deepseek-v4-flash": {
          alias: "DeepSeek V4 Flash",
        },
      },
      thinkingDefault: "off",
      reasoningDefault: "off",
    },
  },
}
```

应用并验证：

```powershell
pnpm openclaw config patch --file .\openclaw-deepseek-v4.patch.json5 --dry-run
pnpm openclaw config patch --file .\openclaw-deepseek-v4.patch.json5
pnpm openclaw config validate
pnpm openclaw models set genstudio-cp-deepseek/deepseek-v4-flash
pnpm openclaw models status
```

如果不用 GenStudio，也可以使用 OpenClaw 内置 DeepSeek provider：

```powershell
$env:DEEPSEEK_API_KEY = "<your DeepSeek API key>"
pnpm openclaw onboard --auth-choice deepseek-api-key
pnpm openclaw models set deepseek/deepseek-v4-flash
pnpm openclaw models status
```

生产环境需要把 `GENSTUDIO_API_KEY` 或 `DEEPSEEK_API_KEY` 放到启动 Gateway 的进程环境里；不要把真实密钥提交进仓库。

### 6. 构建 BrowserOS plugin

本仓库已包含完整的 `extensions/browseros` 源码，直接构建即可：

```powershell
pnpm install
pnpm build
pnpm ui:build
```

### 7. 生成店铺环境并写入 OpenClaw 配置

先生成默认店铺环境并导出 plugin 配置：

```powershell
node $MANAGER setup --json
node $MANAGER status --json
node $MANAGER export-config --json
node $MANAGER patch-openclaw --config $OPENCLAW_CONFIG --json
```

校验 plugin 安装情况：

```powershell
pnpm openclaw plugins inspect browseros
pnpm openclaw config validate
```

### 8. 启动 OpenClaw Gateway

```powershell
pnpm gateway:watch:raw
```

Windows 上 `gateway:watch:raw` 更稳；macOS/Linux 可以用 `pnpm gateway:watch`。启动后打开：

```text
http://127.0.0.1:18789/
```

如果页面要求 token，使用 Gateway 终端输出的 token，或使用你在 OpenClaw 配置里设置的 token。

## 使用教程

### 1. 确认工具进入 OpenClaw

另开一个 PowerShell，仍在本仓库根目录：

```powershell
pnpm openclaw gateway call tools.catalog --json --timeout 20000
```

工具目录中至少应出现：

```text
browseros
browseros_get_attachment_paths
browseros_list_pages
browseros_get_active_page
browseros_new_page
browseros_navigate_page
browseros_take_snapshot
browseros_take_screenshot
browseros_click
browseros_fill
browseros_press_key
browseros_upload_file
```

### 2. 接入真实店铺

下面以拼多多店铺为例。真实账号登录由人工在 BrowserOS/Chromium 窗口中完成，平台不保存账号密码。

```powershell
node $MANAGER add-shop pdd-main `
  --login-url "https://mms.pinduoduo.com/login" `
  --home-url "https://mms.pinduoduo.com/home" `
  --json

node $MANAGER open-login pdd-main --json
```

在打开的浏览器窗口里完成登录后：

```powershell
node $MANAGER mark-login pdd-main --status ready --json
node $MANAGER login-status pdd-main --json
node $MANAGER export-config --json
node $MANAGER patch-openclaw --config $OPENCLAW_CONFIG --json
```

重启 Gateway 后，新店铺环境会进入 `browseros` plugin 配置。

### 3. 在 OpenClaw Chat 中验证浏览器能力

先做只读验证：

```text
请调用 browseros_list_pages 列出当前 BrowserOS 页面。
```

打开并读取一个公开网页：

```text
请用 BrowserOS 打开 https://example.com，然后读取页面标题。优先使用 browseros_new_page 和 browseros_take_snapshot。
```

### 4. 执行电商后台任务

执行电商任务前，先让模型列出受控店铺并等待人工确认：

```text
请先用 browseros 的 environment list 列出受控店铺。等我确认目标店铺后，再继续执行商品库存查看任务。
```

写入、发布、改价、下架等会影响店铺状态的操作，必须经过店铺确认并携带 `shopConfirmationId`，否则 runtime 会拒绝执行并返回下一步确认形态。

可以验证的典型任务包括：

- 添加店铺环境。
- 选品价格调研。
- 商品上架。
- 库存查看。
- 价格修改。
- 商品下架。

## RouteGraph 辅助

RouteGraph 是观察辅助，默认关闭，不替代 BrowserOS 的真实页面结果。启用后，观察类工具可能附加 `pageGraphEvidence` 或 `routeMapPlanningBrief`，用于减少跨页任务中的重复探索。

在 OpenClaw Chat 中可要求模型调用：

```json
{
  "action": "routeGraph",
  "args": {
    "mode": "enable",
    "skillDir": "skills/pdd-shop"
  }
}
```

查看或关闭：

```json
{ "action": "routeGraph", "args": { "mode": "status" } }
{ "action": "routeGraph", "args": { "mode": "disable" } }
```

## 图谱验证与重建

本仓库提供 PageGraph/RouteGraph 运行时辅助库（`scripts/lib/page-graph-*.mjs`），可在 RouteGraph 启用后自动加载。图谱数据位于 `skills/pdd-shop/graphs/final-near-full/page-graph.json`。

需要基于真实 BrowserOS 观察生成候选图谱时，使用 `page-graph:discover` 或 `page-graph:build` 对应脚本。它们默认写候选 artifact，不直接改正式图谱文件；正式图谱更新应先经过 schema 校验、fixture 回放和 promotion dry-run。

## 验收标准

部署成功需要同时满足：

- OpenClaw 能看到 `browseros` plugin 和 `browseros_*` 工具。
- BrowserOS 桌面浏览器、`browseros_server` 和 BrowserOS MCP URL 均可用。
- 大模型 API Key 能被 Gateway 进程读取，`pnpm openclaw models status` 能看到可用主模型。
- 店铺环境能 `list` 和 `confirm`。
- 只读页面观察能返回真实页面。
- 店铺写操作没有绕过确认、权限检查和调用记录。
- 开启 RouteGraph 后，图谱信息只作为观察 metadata fail-open 附加。

## 外部文档

- BrowserOS MCP client 文档：https://docs.browseros.com/features/use-with-claude-code
- 无问芯穹 GenStudio 接入 OpenClaw 文档：https://docs.infini-ai.com/shared/gen-studio/coding-tools/cp-use-openclaw.html
- OpenClaw 模型配置参考：`docs/providers/deepseek.md`, `docs/cli/config.md`, `docs/cli/models.md`
