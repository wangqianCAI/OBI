# OpenClaw Browser 插件替换为 BrowserOS Tools 插件实施方案

## 1. 目标

最终目标是将 OpenClaw 原本的 browser 插件替换为 BrowserOS 的 60+ browser automation tools，并封装成可被 OpenClaw 调用的插件，同时支持多环境 CDP 隔离。

目标拆解：

- OpenClaw 侧仍然表现为一个 browser 插件，降低对上层 agent 的改动。
- 插件内部复用 BrowserOS 的 browser tools，而不是复制粘贴工具实现。
- 每个环境拥有独立 CDP backend、Browser 实例、page/session cache、profile 和目录。
- 不同 agent、session、workspace、browser profile 之间不能互相串状态。
- 支持后续按环境启用/禁用工具、接入 ACL、日志、监控和健康检查。

## 2. 先指出关键逻辑风险

### 2.1 “工具插件化”不等于“CDP 隔离”

BrowserOS 的 tools 大多只是调用 `ctx.browser`。真正持有浏览器状态的是：

- `CdpBackend`
- `Browser`
- CDP WebSocket
- page/session cache
- Chromium profile
- download / execution / resources 目录

如果多个 OpenClaw 环境共享同一个 `Browser` 或同一个 CDP 端口，即使 60+ tools 已经被封装成插件，仍然会发生串 tab、串 page id、串 cookie、串下载目录的问题。

### 2.2 BrowserOS tools 不能直接假设可原样迁移

BrowserOS tools 依赖以下上下文：

- Bun runtime
- `@browseros/cdp-protocol`
- BrowserOS 自定义 `Browser` 抽象
- BrowserOS 自定义 CDP domains，例如 `Browser.getTabs`、`Browser.createTab`
- tool approval / ACL / monitoring / response snapshot 机制

因此第一选择应是“适配复用”，不是“复制到 OpenClaw 后重写”。

### 2.3 多环境隔离的最小边界必须清楚

至少需要隔离：

- CDP endpoint 或 CDP port
- `CdpBackend`
- `Browser`
- page id mapping
- CDP target/session cache
- Chromium user data dir / profile
- download dir
- filesystem working dir
- tool permission / ACL
- agent conversation/session

## 3. 推荐总体架构

推荐采用两层架构：

```text
OpenClaw
  -> Browser Plugin Adapter
    -> BrowserOS Tool Plugin Registry
      -> EnvironmentManager
        -> BrowserEnvironment(envId)
          -> CdpBackend(cdpEndpoint / cdpPort)
          -> Browser(cdp)
          -> isolated dirs / profile / policy
```

核心原则：

- OpenClaw 上层只看到一个 browser 插件。
- BrowserOS 60+ tools 由插件注册表统一暴露。
- 每次 tool call 必须解析到一个可信的 `envId`。
- `envId` 对应唯一 `BrowserEnvironment`。
- 不允许跨环境共享 `Browser`、`CdpBackend`、page cache 或 session cache。

## 4. 关键数据流

```text
OpenClaw tool call
  -> BrowserOSBrowserPlugin.callTool(name, args, runtimeContext)
  -> resolve envId from runtimeContext
  -> EnvironmentManager.getOrCreate(envId)
  -> PluginRegistry.getTool(name)
  -> executeTool(tool, args, envScopedToolContext)
  -> ctx.browser
  -> env-local CdpBackend
  -> isolated Chromium / profile / CDP endpoint
  -> normalize result for OpenClaw
```

`envId` 应由 OpenClaw runtime context 提供，不能让 LLM 在 tool args 中任意指定或修改。

## 5. 前置假设与待确认项

这些点不应在实现时默认跳过，需要在 Phase 1 明确确认：

- [ ] OpenClaw browser 插件是否支持异步初始化和释放资源。
- [ ] OpenClaw tool call context 中是否已有 agent/session/environment 标识。
- [ ] OpenClaw 是否允许插件返回 image content 和 structured content。
- [ ] OpenClaw 原 browser 插件是否要求固定 tool names。
- [ ] OpenClaw 是否由自身启动 Chromium，还是只连接外部 CDP endpoint。
- [ ] OpenClaw 是否支持每个 agent/session 配置独立 browser profile。
- [ ] BrowserOS 自定义 CDP domains 是否能在目标 Chromium 构建中使用。
- [ ] 插件运行时是否必须是 Node，还是可以接受 Bun 或预编译 server binary。

## 6. 实施阶段清单

## Phase 1：源码与接口盘点

### 任务

- [ ] 确认 OpenClaw 当前 browser 插件接口：
  - tool schema 格式
  - tool call 入参格式
  - tool result 格式
  - plugin lifecycle
  - session / agent / environment 标识传递方式
- [ ] 确认 OpenClaw 当前 browser 插件如何连接 CDP：
  - 是否单端口
  - 是否每 session 独立 browser
  - 是否支持独立 profile / user-data-dir
  - 是否支持远程 browser endpoint
- [ ] 盘点 BrowserOS tools：
  - navigation
  - observation / snapshot / DOM
  - input
  - page actions
  - windows
  - bookmarks
  - history
  - tab groups
  - console
  - filesystem
  - memory
  - Klavis / external MCP
  - nudges / assistant tools
- [ ] 输出 OpenClaw browser tools 与 BrowserOS tools 的映射表。

### 第一版建议范围

第一版优先迁移 BrowserOS browser automation tools：

- navigation
- snapshot / observation
- input
- page actions
- windows
- bookmarks
- history
- tab groups
- console
- DOM

第一版暂缓：

- filesystem tools
- memory tools
- Klavis / external MCP integrations
- nudges
- scheduling

### 验收标准

- [ ] 已列出 OpenClaw 当前 browser 插件所有工具。
- [ ] 已列出 BrowserOS 可替换工具映射表。
- [ ] 已明确第一版启用和暂缓的 tools。
- [ ] 已明确 OpenClaw runtime context 中是否有可信 `envId`。
- [ ] 已明确现有 browser 插件是否必须保持 tool name 兼容。

## Phase 2：定义插件接口契约

### 任务

定义 BrowserOS Browser Plugin 的内部接口。

建议接口：

```ts
export interface BrowserPlugin {
  id: string
  name: string
  version: string
  tools: ToolDefinition[]
  init?(ctx: PluginInitContext): Promise<void>
  dispose?(): Promise<void>
}

export interface PluginInitContext {
  environmentManager: EnvironmentManager
  logger: Logger
}

export interface PluginToolContext {
  envId: string
  browser: Browser
  directories: {
    workingDir?: string
    resourcesDir?: string
    downloadDir?: string
  }
  aclRules?: AclRule[]
  session?: {
    agentId?: string
    conversationId?: string
    origin?: string
    originPageId?: number
  }
}
```

### 设计要求

- [ ] 插件不能直接 `new CdpBackend`。
- [ ] 插件不能持有全局 `Browser` 单例。
- [ ] tool handler 只能从 `ctx.browser` 访问浏览器。
- [ ] registry 必须支持按环境启用/禁用 tools。
- [ ] tool name 必须稳定，避免 OpenClaw prompt 和 tool history 失效。
- [ ] 插件接口需要支持同步注册和异步初始化。

### 验收标准

- [ ] 插件接口能表达 BrowserOS 当前 `ToolDefinition`。
- [ ] 插件接口能注入环境隔离后的 `Browser`。
- [ ] 插件接口能被 OpenClaw browser plugin adapter 调用。
- [ ] 没有工具直接依赖全局 CDP 单例。
- [ ] 接口文档写明 `envId` 来源和安全边界。

## Phase 3：实现 EnvironmentManager

### 任务

新增多环境管理层。

建议接口：

```ts
export interface BrowserEnvironmentConfig {
  envId: string
  cdpEndpoint?: string
  cdpPort?: number
  cdpHost?: string
  serverPort?: number
  userDataDir?: string
  executionDir: string
  resourcesDir: string
  downloadDir: string
  aclRules?: AclRule[]
  toolAllowlist?: string[]
  toolDenylist?: string[]
}

export interface BrowserEnvironment {
  envId: string
  cdp: CdpBackend
  browser: Browser
  config: BrowserEnvironmentConfig
  status: 'starting' | 'ready' | 'stopped' | 'error'
  createdAt: number
  lastUsedAt: number
  lastError?: string
}

export interface EnvironmentManager {
  getOrCreate(config: BrowserEnvironmentConfig): Promise<BrowserEnvironment>
  get(envId: string): BrowserEnvironment | undefined
  dispose(envId: string): Promise<void>
  list(): BrowserEnvironment[]
}
```

### 关键实现点

- [ ] `envId` 必须唯一且由系统生成或验证。
- [ ] 每个 `envId` 独立 `CdpBackend`。
- [ ] 每个 `envId` 独立 `Browser`。
- [ ] 每个 `envId` 独立 page ID 映射。
- [ ] 每个 `envId` 独立 target/session cache。
- [ ] 每个 `envId` 独立 download / execution / resources 目录。
- [ ] 环境停止时必须关闭 CDP websocket。
- [ ] CDP 断线重连只影响当前环境。
- [ ] 不允许一个 `Browser` 被多个 `envId` 共享。
- [ ] 添加 idle timeout 或显式 dispose 策略，避免环境泄露。

### 验收标准

- [ ] 同时创建两个环境 `env-a` / `env-b`。
- [ ] 两个环境连接不同 CDP port 或 endpoint。
- [ ] `env-a.list_pages` 不返回 `env-b` 的 tab。
- [ ] `env-a.new_page` 不影响 `env-b`。
- [ ] 关闭 `env-a` 不影响 `env-b`。
- [ ] `env-a` CDP 断线不会导致 `env-b` 重连或退出。
- [ ] 环境 dispose 后不再保留 websocket、timer 和 page cache。

## Phase 4：改造 BrowserOS Tools Registry

### 当前问题

BrowserOS 当前 registry 是静态数组：

```ts
export const registry = createRegistry([
  get_active_page,
  list_pages,
  navigate_page,
  ...
])
```

这个结构适合单体服务，但不适合插件启停、多环境策略和按环境权限控制。

### 任务

- [ ] 将 browser tools 拆成插件导出。
- [ ] 新增 `createBrowserosBrowserPlugin()`。
- [ ] 保留原有 `ToolDefinition` 格式，降低改造成本。
- [ ] registry 支持从插件加载 tools。
- [ ] registry 支持按 environment / policy 过滤 tools。
- [ ] 保留一个兼容导出，避免 BrowserOS 原服务一次性大改。

建议结构：

```ts
export function createBrowserosBrowserPlugin(): BrowserPlugin {
  return {
    id: 'browseros-browser',
    name: 'BrowserOS Browser Tools',
    version: '1.0.0',
    tools: [
      get_active_page,
      list_pages,
      navigate_page,
      ...
    ],
  }
}
```

### 验收标准

- [ ] 原有 browser tools 可以通过插件加载。
- [ ] tool count 与迁移前一致，或有明确差异说明。
- [ ] tool name / schema / description 不发生非必要变化。
- [ ] MCP 注册层不再必须直接 import 静态 `registry`。
- [ ] Chat agent toolset 不再必须直接依赖静态 `registry`。
- [ ] BrowserOS 原有 tools 单测仍可复用。

## Phase 5：实现 OpenClaw Browser Plugin Adapter

### 任务

新增 OpenClaw 侧适配器，将 BrowserOS tools 暴露成 OpenClaw browser 插件。

Adapter 职责：

- 接收 OpenClaw tool call。
- 解析可信 `envId`。
- 获取对应 `BrowserEnvironment`。
- 找到 BrowserOS tool。
- 构造 env-scoped `ToolContext`。
- 执行 `executeTool`。
- 将 BrowserOS result 转换为 OpenClaw 期望格式。

### 建议调用流程

```text
OpenClaw
  -> browseros_browser_plugin.callTool(name, args, context)
    -> envId = resolveEnvId(context)
    -> env = environmentManager.getOrCreate(envConfig)
    -> tool = registry.get(name)
    -> executeTool(tool, args, {
         browser: env.browser,
         directories: {
           workingDir: env.config.executionDir,
           resourcesDir: env.config.resourcesDir,
           downloadDir: env.config.downloadDir
         },
         aclRules: env.config.aclRules,
         session: context.session
       })
    -> normalize result
```

### 关键点

- [ ] `envId` 不应由 LLM 自由生成。
- [ ] `envId` 应来自 OpenClaw session / workspace / agent runtime。
- [ ] tool args 中不暴露 `envId`，除非 OpenClaw 的插件协议强制要求。
- [ ] adapter 层负责注入环境上下文。
- [ ] result 需要兼容 OpenClaw 的 text / image / structured output。
- [ ] adapter 层要处理 tool 不存在、环境不存在、CDP 未连接、权限拒绝等错误。

### 验收标准

- [ ] OpenClaw 能发现 BrowserOS browser tools。
- [ ] OpenClaw 能调用 `list_pages`。
- [ ] OpenClaw 能调用 `new_page`。
- [ ] OpenClaw 能调用 `take_snapshot`。
- [ ] OpenClaw 能调用 `click` / `fill` / `press_key`。
- [ ] tool result 能被 OpenClaw agent 正常消费。
- [ ] tool call 错误能以结构化错误返回，而不是让 agent runtime 崩溃。

## Phase 6：CDP 多环境隔离策略

### 隔离级别对比

#### L1：CDP Port 隔离

每个环境连接不同 CDP port。

```text
env-a -> 127.0.0.1:9000
env-b -> 127.0.0.1:9005
env-c -> 127.0.0.1:9010
```

优点：

- 实现简单。
- 与现有 BrowserOS `CdpBackend({ port })` 兼容。

缺点：

- 需要外部负责启动多个 Chromium。
- port 管理复杂。

#### L2：CDP Endpoint 隔离

每个环境直接使用不同 `webSocketDebuggerUrl`。

优点：

- 更灵活。
- 适合容器、远程浏览器、云浏览器环境。

缺点：

- 需要改造 `CdpBackend`，支持 `endpoint` 而不只是 `port`。

#### L3：Browser Profile 隔离

每个环境独立 Chromium profile / user-data-dir。

优点：

- cookie、localStorage、sessionStorage 完整隔离。
- 最适合多 agent 并发。

缺点：

- 需要管理 Chromium 生命周期。
- 资源占用更高。

### 推荐第一版策略

第一版建议采用 L1 + L3：

- 每个环境独立 Chromium process。
- 每个 process 独立 `--remote-debugging-port`。
- 每个 process 独立 `--user-data-dir`。
- 每个环境独立 download / execution 目录。

同时在 `CdpBackend` 中预留 L2 支持，即支持直接传入 websocket URL。

### 验收标准

- [ ] `env-a` 登录的网站不会出现在 `env-b`。
- [ ] `env-a` cookie 不会出现在 `env-b`。
- [ ] `env-a` localStorage 不会出现在 `env-b`。
- [ ] `env-a` 下载文件进入自己的 download dir。
- [ ] `env-b` 下载文件进入自己的 download dir。
- [ ] 两个环境可以同时执行 browser tools。
- [ ] 其中一个环境崩溃不会杀掉另一个环境。

## Phase 7：改造 CdpBackend

### 当前限制

当前 `CdpBackend` 主要接受：

```ts
new CdpBackend({ port })
```

并通过：

```text
http://127.0.0.1:${port}/json/version
```

发现 websocket。

### 任务

- [ ] 支持 `cdpEndpoint` / `websocketUrl`。
- [ ] 支持 `host`。
- [ ] 支持 `port`。
- [ ] 支持环境级 logger tag。
- [ ] 重连逻辑只影响当前 env。
- [ ] 不要在某个 env 重连失败时直接 `process.exit`。

建议配置：

```ts
type CdpBackendConfig =
  | { envId: string; port: number; host?: string }
  | { envId: string; websocketUrl: string }
```

### 必改风险点

当前重连失败如果调用 `process.exit`，多环境模式下会导致一个环境故障杀掉整个插件服务。

多环境模式下应改为：

```ts
this.status = 'error'
this.emit('error', error)
```

或者由 `EnvironmentManager` 接收错误并标记：

```ts
env.status = 'error'
env.lastError = error.message
```

### 验收标准

- [ ] `CdpBackend` 可以通过 port 连接。
- [ ] `CdpBackend` 可以通过 websocket URL 连接。
- [ ] 单环境断线不会退出整个进程。
- [ ] `envId` 出现在 CDP 日志中。
- [ ] 重连只更新当前环境状态。
- [ ] timeout、keepalive、pending request 清理只作用于当前实例。

## Phase 8：改造 Browser 状态隔离

### 当前状态

`Browser` 内部维护：

- `pages`
- `sessions`
- `nextPageId`

这是合理的，但必须确保每个环境一个 `Browser`。

### 任务

- [ ] 给 `Browser` 增加 `envId`。
- [ ] 日志输出带 `envId`。
- [ ] page ID 只在当前环境内有效。
- [ ] 不允许跨环境复用 page ID。
- [ ] 对外文档明确：`pageId` 是 env-local ID，不是全局 ID。

### 验收标准

- [ ] `env-a` 的 page `1` 和 `env-b` 的 page `1` 可以同时存在。
- [ ] `env-a.click(page=1)` 只作用于 `env-a`。
- [ ] `env-b.click(page=1)` 只作用于 `env-b`。
- [ ] snapshot / screenshot 不会串环境。
- [ ] close page、group tabs、window actions 都不会影响其他环境。

## Phase 9：权限与安全策略

### 任务

- [ ] 将 approval category 迁移或映射到插件 manifest。
- [ ] 每个环境支持独立 ACL。
- [ ] 每个环境支持独立 tool allowlist。
- [ ] 每个环境支持独立 tool denylist。
- [ ] 默认禁用或要求确认高风险工具。

高风险工具建议：

- `evaluate_script`
- `download_file`
- `upload_file`
- history delete
- bookmark modification
- window close
- tab close

### 验收标准

- [ ] `env-a` 禁用 `evaluate_script` 时无法调用。
- [ ] `env-b` 启用 `evaluate_script` 时可调用。
- [ ] ACL 阻止点击危险元素时，只影响当前环境。
- [ ] 被拒绝的工具返回明确错误，不导致 agent 崩溃。
- [ ] 日志记录权限拒绝原因、tool name、envId、agentId。

## Phase 10：工具映射与命名策略

### 推荐策略

优先保留 BrowserOS tool name：

- `list_pages`
- `new_page`
- `navigate_page`
- `take_snapshot`
- `click`
- `fill`
- `press_key`
- `save_screenshot`

优点：

- 减少 BrowserOS 代码改动。
- 保留已有测试和 prompt 语义。
- 后续同步上游更容易。

缺点：

- OpenClaw 原 browser 插件如果已有固定 tool name，需要做兼容 alias。

### 可选 alias 层

```ts
const aliases = {
  browser_navigate: 'navigate_page',
  browser_click: 'click',
  browser_snapshot: 'take_snapshot',
}
```

### 验收标准

- [ ] OpenClaw 原有 prompt 不大面积失效。
- [ ] BrowserOS 原有 tool tests 可复用。
- [ ] alias 调用与原始 tool name 调用结果一致。
- [ ] tool name 冲突会在启动时失败，而不是运行时覆盖。

## Phase 11：测试计划

### 单元测试

- [ ] Plugin registry 加载测试。
- [ ] Duplicate tool name 检测。
- [ ] Tool allowlist / denylist 测试。
- [ ] `EnvironmentManager.getOrCreate` 测试。
- [ ] `EnvironmentManager.dispose` 测试。
- [ ] `CdpBackend` endpoint config 测试。
- [ ] OpenClaw adapter result normalization 测试。
- [ ] `envId` 缺失或非法时拒绝执行测试。

### 集成测试

- [ ] 单环境 CDP 调用：
  - `list_pages`
  - `new_page`
  - `navigate_page`
  - `take_snapshot`
  - `click`
  - `fill`
- [ ] 双环境并发：
  - `env-a` 打开 `example.com`
  - `env-b` 打开 `github.com`
  - 两边 `list_pages` 结果不交叉
- [ ] 环境销毁：
  - dispose `env-a`
  - `env-b` 继续可用
- [ ] CDP 崩溃：
  - kill `env-a` browser
  - `env-b` 不受影响
- [ ] 权限隔离：
  - `env-a` 禁用 `evaluate_script`
  - `env-b` 允许 `evaluate_script`

### 回归测试

- [ ] BrowserOS 原有 tools 测试继续通过。
- [ ] OpenClaw 原 browser 插件核心场景继续通过。
- [ ] Chat agent 能正确使用新 tools。
- [ ] MCP client 能正确看到 tools。
- [ ] 工具结果中的 image / structured data 能被上层消费。

## Phase 12：验收标准总表

### 功能验收

- [ ] OpenClaw browser 插件被 BrowserOS tools 插件替换。
- [ ] 至少 50+ BrowserOS browser tools 可调用。
- [ ] 常用浏览器自动化链路可完成：
  - open page
  - snapshot
  - click
  - type/fill
  - scroll
  - screenshot
  - extract content
- [ ] 工具返回结构能被 OpenClaw agent 正常消费。

### 隔离验收

- [ ] 不同 `envId` 使用不同 CDP backend。
- [ ] 不同 `envId` 使用不同 Browser instance。
- [ ] 不同 `envId` 的 page/session cache 不共享。
- [ ] 不同 `envId` 的 cookies/localStorage 不共享。
- [ ] 不同 `envId` 的 downloads 不共享。
- [ ] 一个环境崩溃不影响其他环境。

### 安全验收

- [ ] 支持按环境禁用高风险工具。
- [ ] 支持按环境 ACL。
- [ ] tool call 缺少有效 env 时拒绝执行。
- [ ] LLM 不能通过 args 任意切换 env。
- [ ] 日志中可追踪 tool call 属于哪个 env。

### 可维护性验收

- [ ] BrowserOS tools 不被大量复制粘贴。
- [ ] 上游 BrowserOS tools 更新时可低成本同步。
- [ ] OpenClaw adapter 与 BrowserOS tool implementation 解耦。
- [ ] 插件 manifest 清楚描述工具、能力、权限。
- [ ] 测试覆盖单环境和多环境核心路径。

## 7. 建议里程碑

### Milestone 1：最小可行替换

目标：单环境下 OpenClaw 可以调用 BrowserOS browser tools。

完成项：

- [ ] BrowserOS tools registry 插件化。
- [ ] OpenClaw adapter 可调用 BrowserOS tools。
- [ ] `list_pages` / `new_page` / `take_snapshot` / `click` / `fill` 跑通。
- [ ] 单环境 smoke test 通过。

### Milestone 2：多环境 CDP 隔离

目标：两个 OpenClaw environment 并发控制两个独立浏览器。

完成项：

- [ ] EnvironmentManager。
- [ ] 每 env 独立 CdpBackend。
- [ ] 每 env 独立 Browser。
- [ ] 双环境集成测试通过。
- [ ] 单环境崩溃不影响其他环境。

### Milestone 3：权限、稳定性与生产化

目标：可长期运行，可控、可观测、可恢复。

完成项：

- [ ] tool allowlist / denylist。
- [ ] env-level ACL。
- [ ] CDP 断线隔离。
- [ ] 日志、metrics、health check。
- [ ] 完整验收测试。

## 8. 推荐目录结构

如果在 OpenClaw 仓库内落地：

```text
openclaw/
  plugins/
    browseros-browser/
      plugin.ts
      manifest.ts
      adapter.ts
      tool-normalizer.ts
      environment/
        environment-manager.ts
        browser-environment.ts
        cdp-launcher.ts
      registry/
        plugin-registry.ts
        browseros-tools.ts
      tests/
        plugin.test.ts
        environment-manager.test.ts
        multi-env-cdp.test.ts
```

如果先在 BrowserOS repo 内做原型：

```text
packages/browseros-agent/apps/server/src/plugins/browseros-browser/
  plugin.ts
  manifest.ts
  adapter.ts
  environment/
  registry/
  tests/
```

## 9. 关键工程决策

### 决策 1：BrowserOS tools 是复制进 OpenClaw，还是作为依赖复用？

推荐：作为依赖复用。

优点：

- 后续同步上游容易。
- 测试可复用。
- 减少 fork 分歧。

缺点：

- 需要处理 Bun / TS / package 边界。

### 决策 2：第一版是否支持 websocket URL？

推荐：支持。

原因：

- 只支持 port 会限制容器、远程浏览器、云浏览器环境。
- 多环境 CDP 隔离最终会需要 endpoint 级配置。

### 决策 3：`envId` 放 tool args 里，还是 runtime context 里？

推荐：runtime context。

原因：

- 避免 LLM 任意切换环境。
- 隔离边界由系统控制，不由模型控制。

### 决策 4：是否把 filesystem / memory tools 一起并入？

推荐：第一版不并入。

原因：

- 当前目标是替换 browser 插件。
- filesystem / memory 属于不同权限边界。
- 一起迁移会扩大测试和安全复杂度。

## 10. 风险登记表

| 风险 | 影响 | 缓解措施 | 验收方式 |
| --- | --- | --- | --- |
| 多环境共享 CDP 实例 | 串 tab / 串会话 | 每 env 独立 `CdpBackend` 和 `Browser` | 双环境并发测试 |
| CDP 重连失败导致进程退出 | 一个环境故障拖垮全部环境 | 移除多环境模式下的 `process.exit` | kill 单环境 browser |
| BrowserOS 自定义 CDP domain 不存在 | tools 无法运行 | 要求目标 browser 支持 BrowserOS CDP patches | 启动前能力探测 |
| tool name 与 OpenClaw 旧插件冲突 | agent prompt 失效 | alias 层和迁移映射表 | 原 OpenClaw 场景回归 |
| LLM 修改 envId | 越权操作其他环境 | `envId` 放 runtime context | 非法 envId 调用测试 |
| profile 未隔离 | cookie/localStorage 串环境 | 每 env 独立 user-data-dir | 登录态隔离测试 |
| 下载目录未隔离 | 文件污染 | 每 env 独立 download dir | 下载文件路径测试 |
| 上游 BrowserOS 更新导致适配层破裂 | 维护成本增加 | 尽量复用 `ToolDefinition` 和测试 | CI 跑 BrowserOS tool tests |

## 11. 最小落地顺序

严格建议按以下顺序执行：

1. 盘点 OpenClaw browser 插件接口和现有工具。
2. 盘点 BrowserOS tools，并输出映射表。
3. 做 BrowserOS tools adapter，不先动 CDP。
4. 跑通单环境 5 个核心 tools。
5. 新增 EnvironmentManager。
6. 改 CdpBackend 支持多实例和 websocket URL。
7. 移除多环境模式下单环境故障导致的 `process.exit`。
8. 跑通双环境 CDP 隔离。
9. 扩展到全部 BrowserOS browser tools。
10. 加权限、ACL、日志、metrics 和 health check。
11. 最后再评估 filesystem / memory / external MCP 是否并入。

## 12. Definition of Done

项目完成必须同时满足：

- [ ] OpenClaw 不再使用旧 browser 插件执行浏览器动作。
- [ ] BrowserOS browser tools 以插件形式注册并被 OpenClaw 调用。
- [ ] 单环境核心 browser workflow 稳定通过。
- [ ] 双环境 CDP 隔离测试稳定通过。
- [ ] 一个环境崩溃不会影响其他环境。
- [ ] 权限和 ACL 可以按环境独立配置。
- [ ] 日志可以追踪 `agentId`、`sessionId`、`envId`、`toolName`、执行结果。
- [ ] 文档说明 env、profile、CDP endpoint、目录、权限的隔离边界。
- [ ] CI 至少覆盖单元测试、单环境集成测试、双环境集成测试。
# 第一阶段 Demo 落地说明

已规划并实现一个独立的 OpenClaw 内置 Demo 插件 `extensions/browseros-browser`，用于验证 BrowserOS 风格 tools 封装、多环境浏览器隔离和本地电商商品发布流程。该 Demo 第一阶段不全量迁移 BrowserOS 60+ tools，而是先提供环境启动、状态查看、打开本地商品发布页、页面列表、导航、快照、点击、填写、上传和截图 10 个关键工具，形成可演示闭环。

该 Demo 采用混合路线：对外接口使用 `browseros_*` 工具命名和 `envId` 环境路由，底层先复用 Playwright/本机 Chromium 兼容浏览器完成稳定演示。每个 `envId` 独立维护 profile、uploads、downloads、screenshots、logs 和 CDP 调试端口，所有上传和截图路径均限制在当前环境目录内。后续可在不改工具注册层的前提下，将底层 `BrowserRuntime` 替换为 BrowserOS 原生 Browser adapter，并逐步扩展到完整 BrowserOS tools 集。
