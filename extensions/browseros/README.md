# BrowserOS OpenClaw Plugin

## 项目是什么

本目录是“基于 OpenClaw 和 BrowserOS 的电商 Agent 平台”中的 BrowserOS plugin。它把 OpenClaw 的任务规划能力接到 BrowserOS MCP，让 Agent 能操作真实浏览器，并在此基础上提供多店铺环境隔离、店铺确认、工具权限、调用审计和可选的 RouteGraph 页面经验辅助。

它不是 BrowserOS 浏览器源码，也不是独立运行的网页自动化服务。BrowserOS 是外部运行时，由 [BrowserOS 官方项目](https://github.com/browseros-ai/BrowserOS) 提供；本 plugin 负责 OpenClaw 与 BrowserOS 之间的配置、生命周期和安全边界。

完整项目必须从仓库根目录运行。只复制本目录时可以作为 OpenClaw plugin 发布包使用，但不能获得根目录的 Windows 一键启动入口。

## 后续 AI 快速接手

| 关注点                                | 位置或约定                                                                                               |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| OpenClaw plugin 入口                  | `index.ts`、`openclaw.plugin.json`                                                                       |
| 配置 schema 与工具参数                | `src/config.ts`、`src/browseros-tools.ts`                                                                |
| MCP 客户端                            | `src/mcp-client.ts`                                                                                      |
| 环境路由、安全策略、审计与 RouteGraph | `src/runtime.ts`                                                                                         |
| 多店铺进程和 profile 管理             | `bin/browseros-shop-manager.mjs`、`bin/lib/browseros-shop-manager.mjs`                                   |
| Windows 前置安装                      | `bin/browseros-windows-prerequisites.ps1`                                                                |
| Windows OpenClaw/BrowserOS 编排       | `bin/browseros-windows-bootstrap.mjs`、`bin/lib/browseros-windows-bootstrap.mjs`                         |
| plugin 行为测试                       | `tests/runtime.test.ts`                                                                                  |
| Windows 启动器与发布资源测试          | `../../test/scripts/browseros-windows-bootstrap.test.ts`、`../../test/scripts/runtime-postbuild.test.ts` |

修改前先遵守仓库根 `AGENTS.md` 和 `extensions/AGENTS.md`。需要保持的边界：

- OpenClaw core 保持 plugin-agnostic；BrowserOS 专属检测、安装、配置、生命周期和策略留在本 plugin。
- plugin 生产代码只通过公开的 `openclaw/plugin-sdk/*` 边界接入 OpenClaw，不导入 core `src/**` 私有实现。
- BrowserOS 账号登录由用户在浏览器窗口中完成；代码不得读取、记录或提交账号密码、Cookie、API Key 或真实店铺数据。
- 多店铺操作必须携带明确环境，写操作继续受店铺确认、allowlist/denylist 和 ACL 约束。
- RouteGraph 只提供观察和规划辅助；不可用时必须保留纯 BrowserOS 主流程。
- 不要硬编码本机安装路径。优先使用 CLI 参数、环境变量和管理器检测结果。

关键持久化位置：

- OpenClaw 配置：优先读取 `OPENCLAW_CONFIG_PATH`；否则使用 `OPENCLAW_STATE_DIR/openclaw.json`，默认位于用户的 `.openclaw` 目录。
- BrowserOS 管理器状态：默认位于 OpenClaw state 目录下的 `browseros-shop-manager/state.json`。
- 自动下载的 Node.js：位于 `%LOCALAPPDATA%\OpenClaw\browseros-bootstrap\`，只作为一键启动的受管本地运行时。
- 店铺 profile、下载、上传、日志和端口以管理器 state 为准，不应由其他模块重新推断。

## Windows 一键启动

下载或解压完整仓库后，双击仓库根目录的 `start-browseros.cmd`；也可以在仓库根目录运行：

```powershell
.\start-browseros.cmd
```

无需预先安装 Node.js、pnpm 或 BrowserOS。首次运行会：

1. 缺少 Node.js 22.16+ 时，从 Node.js 官方站点下载 Node 22 ZIP 到用户本地目录，并使用官方 `SHASUMS256.txt` 校验文件。
2. 检测 BrowserOS 浏览器、`browseros_server` 和资源目录；缺失时下载 BrowserOS 官方 Windows 安装器，验证 `Felafax, Inc.` 数字签名后自动安装。
3. 检查 pnpm/Corepack；缺少 workspace 依赖时自动安装并最多重试一次。
4. 启动 DeepSeek V4 配置：首次 onboarding 会显示遮蔽输入内容的 API key 输入框；已有 OpenClaw 配置但缺少 DeepSeek 凭据时也会补充提示，并将默认模型设为 `deepseek/deepseek-v4-flash`。
5. 创建一个受控店铺、更新 OpenClaw 配置并启动 BrowserOS 环境。
6. 安装或修复 OpenClaw Gateway 服务、启动 Gateway 并打开 Dashboard。

首次启动需要联网，Node.js 和 BrowserOS 合计下载约 200 MB。DeepSeek API key 输入内容会被遮蔽，由 OpenClaw 保存到用户目录下的认证档案，不会出现在启动命令、日志或仓库配置中。首次创建店铺时会询问店铺 id、登录 URL 和后台首页 URL。登录由 BrowserOS 窗口中的用户完成；启动器不会读取或保存账号密码。后续再次双击会复用已有安装、DeepSeek 凭据、配置和店铺。

启动成功时会看到 BrowserOS 店铺窗口，并自动打开 OpenClaw Dashboard。启动器可以重复运行：已有依赖、配置和店铺会被复用，OpenClaw 配置仅在内容变化时写入，并在覆盖前创建备份。

检查依赖但不执行下载或安装：

```powershell
.\start-browseros.cmd --prerequisites-dry-run
```

查看全部参数：

```powershell
.\start-browseros.cmd --help
```

无人值守或指定安装路径时可以从 PowerShell 传参：

```powershell
.\start-browseros.cmd --shop-id shop-a `
  --login-url https://seller.example.test/login `
  --home-url https://seller.example.test/home `
  --browser-exe C:\BrowserOS\BrowserOS.exe `
  --server-command C:\BrowserOS\resources\bin\browseros_server.exe `
  --resources-dir C:\BrowserOS\resources
```

使用 `--prepare-only` 可以只完成配置和 BrowserOS 环境启动，不启动 Gateway；使用 `--no-open` 可以不自动打开 Dashboard。`--prerequisites-dry-run` 只显示将执行的依赖安装动作，`--skip-prerequisites` 禁止自动安装，`--skip-deepseek-setup` 跳过 DeepSeek 凭据检查。完整参数运行 `start-browseros.cmd --help` 查看。

## 包内容

- `openclaw.plugin.json`：插件 manifest、配置 schema、UI hints 和工具 contract。
- `package.json`：发布包元信息、依赖、导出和文件白名单。
- `index.ts`：OpenClaw 插件入口。
- `src/browseros-tools.ts`：BrowserOS 原生 MCP 工具清单和 OpenClaw 工具名映射。
- `src/config.ts`：配置解析和工具参数 schema。
- `src/mcp-client.ts`：streamable HTTP MCP 客户端。
- `src/runtime.ts`：工具注册、策略校验、环境路由、锁和审计逻辑。
- `src/types/openclaw-plugin-entry.d.ts`：独立类型检查使用的 OpenClaw SDK 类型 shim。
- `bin/browseros-windows-bootstrap.mjs`：Windows 一键启动的 Node bootstrap。
- `bin/browseros-windows-prerequisites.ps1`：Node.js 和 BrowserOS 的可信下载、校验及安装入口。
- `bin/browseros-shop-manager.mjs`：BrowserOS 多店铺环境管理 CLI。

## OpenClaw 配置

最小配置：

```json
{
  "plugins": {
    "entries": {
      "browseros": {
        "enabled": true,
        "config": {
          "mcpUrl": "http://127.0.0.1:9100/mcp"
        }
      }
    }
  },
  "tools": {
    "alsoAllow": ["browseros"]
  }
}
```

多店铺环境推荐使用受控 lifecycle 配置。配置了 `lifecycle.serverPort` 后，`mcpUrl` 可以省略，插件会默认派生 `http://127.0.0.1:<serverPort>/mcp`；如果 health 不可用且配置了 `startCommand`，插件会先启动该环境再调用 BrowserOS MCP。

```json
{
  "plugins": {
    "entries": {
      "browseros": {
        "enabled": true,
        "config": {
          "defaultEnvId": "shop-a",
          "environments": {
            "shop-a": {
              "shopId": "shop-a",
              "profileDir": "tmp/browseros/shop-a/profile",
              "downloadsDir": "tmp/browseros/shop-a/downloads",
              "uploadsDir": "tmp/browseros/shop-a/uploads",
              "lifecycle": {
                "serverPort": 9203,
                "startCommand": "browseros_server",
                "startArgs": [
                  "--server-port=9203",
                  "--cdp-port=9103",
                  "--profile-dir=tmp/browseros/shop-a/profile"
                ],
                "startupTimeoutMs": 15000
              },
              "allowlist": ["list_pages", "get_active_page", "take_snapshot"]
            }
          }
        }
      }
    }
  }
}
```

插件不会暴露模型可直接调用的 stop/restart 工具；真实 stop/restart recovery 仍应在 C2 live lifecycle 证据里验证。

交互工具需要显式 allowlist。`allowlist` 和 `denylist` 里写 BrowserOS 原生工具名，例如 `click`，不要写 OpenClaw 暴露出的 `browseros_click`。

```json
{
  "plugins": {
    "entries": {
      "browseros": {
        "enabled": true,
        "config": {
          "mcpUrl": "http://127.0.0.1:9100/mcp",
          "allowlist": [
            "list_pages",
            "get_active_page",
            "new_page",
            "navigate_page",
            "take_snapshot",
            "take_screenshot",
            "evaluate_script",
            "get_page_content",
            "focus",
            "clear",
            "fill",
            "press_key",
            "click",
            "close_page"
          ],
          "timeoutMs": 65000
        }
      }
    }
  },
  "tools": {
    "alsoAllow": ["browseros"]
  }
}
```

## 工具面

当前默认公开 18 个 contract tools：

- `browseros` compact gateway，用于环境 list/confirm、RouteGraph 会话开关、status、discover 和低频 native fallback。
- `browseros_get_attachment_paths` 附件路径桥。
- 16 个核心 BrowserOS 直连工具：`browseros_list_pages`、`browseros_get_active_page`、`browseros_navigate_page`、`browseros_new_page`、`browseros_take_snapshot`、`browseros_take_screenshot`、`browseros_search_dom`、`browseros_evaluate_script`、`browseros_click`、`browseros_fill`、`browseros_check`、`browseros_select_option`、`browseros_press_key`、`browseros_scroll`、`browseros_upload_file`、`browseros_create_window`。

其余 BrowserOS 原生工具和 OpenClaw 核心派生工具保留在运行时内部/full test surface 中，不默认进入 OpenClaw 模型上下文。模型需要环境确认、速查表或低频工具时调用 `browseros` 的 action：

```text
discover
environment
routeGraph
status
native
```

常用参数形态：

```json
{
  "action": "discover"
}
```

按需查询某个原生工具参数形态：

```json
{
  "action": "discover",
  "toolName": "take_snapshot"
}
```

兼容旧的原生工具调用形态：

```json
{
  "toolName": "list_pages",
  "args": {}
}
```

也可以显式使用 native action：

```json
{
  "action": "native",
  "toolName": "list_pages",
  "args": {}
}
```

## RouteGraph 辅助

RouteGraph 辅助是会话级开关，默认关闭，不改变纯 BrowserOS 主流程。启用后，观察类工具会尝试附加
`pageGraphEvidence` / `routeMapPlanningBrief`；如果 graph/provider 不可用，会 fail-open，仍返回原生
BrowserOS 结果。

启用后，runtime provider 会优先调用本地端侧模型选择和当前任务相关的 graph nodes/edges，
再由工程层用正式 graph 组装 `RouteMap` / `RouteMapPlanningBrief`。端侧模型不可用或输出
不合格时，会回退到确定性裁剪，并在 metadata 中返回 `edgeModelSelection.status="fallback"`。

```json
{
  "action": "routeGraph",
  "args": {
    "mode": "enable",
    "skillDir": "skills/pdd-shop"
  }
}
```

查看状态和关闭：

```json
{ "action": "routeGraph", "args": { "mode": "status" } }
{ "action": "routeGraph", "args": { "mode": "disable" } }
```

持久化建图仍走仓库脚本。OpenClaw 会话里可以请求 build plan：

```json
{
  "action": "routeGraph",
  "args": {
    "mode": "build",
    "skillDir": "skills/pdd-shop"
  }
}
```

它会返回 `page-graph:discover`、`page-graph:build`、promotion dry-run 和显式 apply 的命令计划；
插件 UI runtime 不直接后台执行长时间建图任务。

## 派生工具依赖的原生 allowlist

- `browseros_reload_page`、`browseros_go_back`、`browseros_go_forward`、`browseros_get_viewport`、`browseros_set_viewport` 需要原生 `evaluate_script`。
- `browseros_wait` 在等待文本或正则时需要原生 `take_snapshot`；纯计时等待不调用 BrowserOS MCP。
- `browseros_wait_for_stable_page` 需要原生 `take_snapshot`。
- `browseros_wait_for_page_idle` 需要原生 `evaluate_script`。
- `browseros_take_stable_screenshot` 需要原生 `take_snapshot` 和 `take_screenshot`。
- `browseros_type` 需要原生 `focus`、`fill`，默认还会用 `clear`；`submit: true` 时还需要 `press_key`。
- `browseros_status` 需要原生 `list_pages` 和 `get_active_page`。
- `browseros_get_page_context` 需要原生 `get_active_page`；包含 snapshot 时还需要 `take_snapshot`。

## 连续任务上下文

- `browseros_type` 的 `page` 参数可省略；省略时会先读取 `get_active_page`，并把解析到的 page id 固定到本次 focus/clear/fill/submit 序列。
- 网关、原生 namespaced 工具和核心派生工具支持保留参数 `postActionContext`。该参数不会透传给 BrowserOS MCP；设为 `true` 会在动作成功后读取 page context，也可以传 `{ "includeSnapshot": true, "maxSnapshotChars": 4000 }` 调整 snapshot。
- 导航派生工具会在结果中返回 `elementReferencePolicy.status = "stale-after-navigation"`，提醒模型导航后刷新 snapshot element id。
- `browseros_type` 遇到 stale-like element failure 且请求了 `postActionContext` 时，会返回新的 page context 用于恢复。

## 本地检查

在仓库根目录运行：

```powershell
pnpm test extensions/browseros
pnpm test test/scripts/browseros-windows-bootstrap.test.ts test/scripts/runtime-postbuild.test.ts -- --reporter=verbose
pnpm tsgo:core:test
```

修改 Windows 启动器、发布资源或 package 边界后还要运行：

```powershell
.\start-browseros.cmd --prerequisites-dry-run
pnpm build
git diff --check
```
