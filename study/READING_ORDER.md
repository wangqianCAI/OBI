# OpenClaw 代码阅读顺序

这份文档适合第一次系统阅读 OpenClaw 代码时使用。目标不是把所有文件从头到尾读完，而是先读懂运行主线，再按模块边界逐步展开。

## 阅读原则

- 先读入口链路，再读模块细节。
- 先理解职责和边界，不急着记住每个函数。
- 优先读测试，测试通常比实现更快暴露真实行为。
- 每读完一个阶段，尝试做一个很小的改动来验证理解。
- 遇到 `AGENTS.md` 时先读对应目录下的规则。

## 第 0 阶段：仓库地图

目标：知道仓库由哪些部分组成，每个目录大致负责什么。

建议阅读：

1. `AGENTS.md`
2. `README.md`
3. `package.json`
4. `pnpm-workspace.yaml`
5. `.env.example`

重点理解：

- 这是一个 Node 22+、pnpm、TypeScript ESM monorepo。
- 根包提供 `openclaw` CLI。
- `src/` 是核心后端。
- `extensions/` 是内置插件、频道、模型提供商。
- `ui/` 是控制台 Web UI。
- `apps/` 是 Android、iOS、macOS 原生客户端。
- `packages/` 是 SDK 和可复用包。

## 第 1 阶段：启动链路

目标：能说清楚 `pnpm dev` 或 `openclaw gateway` 是怎样进入核心代码的。

建议顺序：

1. `scripts/run-node.mjs`
2. `openclaw.mjs`
3. `src/entry.ts`
4. `src/cli/run-main.ts`
5. `src/cli/gateway-cli/run.ts`
6. `src/cli/gateway-cli/run-loop.ts`
7. `src/gateway/server.ts`
8. `src/gateway/server.impl.ts`

读完后应该能回答：

- 源码模式下为什么要先检查或构建 `dist/entry.js`？
- `openclaw.mjs` 和 `src/entry.ts` 分别负责什么？
- CLI 是在哪里注册和分发命令的？
- 为什么 `gateway run` 有快路径？
- Gateway 是在哪里真正绑定 HTTP/WebSocket 服务的？

推荐搜索：

```bash
rg "runCli|buildProgram|tryRunGatewayRunFastPath" src/cli
rg "startGatewayServer|runGatewayLoop" src
```

## 第 2 阶段：配置系统

目标：理解 OpenClaw 的配置文件、状态目录、环境变量和运行时配置如何进入系统。

建议顺序：

1. `src/config/paths.ts`
2. `src/config/config.ts`
3. `src/config/types.openclaw.ts`
4. `src/config/types.ts`
5. `src/config/defaults.ts`，如果存在或被引用
6. `src/cli/config-cli.ts`
7. `src/gateway/server-startup-config.ts`

重点理解：

- 默认状态目录是 `~/.openclaw`。
- 默认配置文件是 `~/.openclaw/openclaw.json`。
- `OPENCLAW_STATE_DIR` 和 `OPENCLAW_CONFIG_PATH` 可以覆盖路径。
- Gateway 启动时会读取配置快照，并支持配置热重载。

推荐搜索：

```bash
rg "OPENCLAW_CONFIG_PATH|OPENCLAW_STATE_DIR|resolveConfigPath" src/config src/gateway
rg "readConfigFileSnapshot|RuntimeConfig|getRuntimeConfig" src
```

## 第 3 阶段：CLI 系统

目标：理解命令是如何定义、懒加载、执行的。

建议顺序：

1. `src/cli/program/build-program.ts`
2. `src/cli/program/register-command-groups.ts`
3. `src/cli/program/command-registry.ts`
4. `src/cli/program/core-command-descriptors.ts`
5. `src/cli/program/subcli-descriptors.ts`
6. `src/cli/gateway-cli/register.ts`
7. `src/cli/plugins-cli.ts`
8. `src/cli/models-cli.ts`
9. `src/cli/channels-cli.ts`

重点理解：

- CLI 使用 Commander。
- 大部分命令按需注册，避免启动时加载太多模块。
- 插件也可以贡献 CLI 命令。

推荐搜索：

```bash
rg "registerCoreCliByName|registerSubCliByName|registerPluginCliCommands" src/cli src/plugins
rg "program.command|add.*Command" src/cli
```

## 第 4 阶段：Gateway 核心

目标：理解 OpenClaw 的控制面、WebSocket、HTTP API、会话、节点和运行时状态。

建议顺序：

1. `src/gateway/server.impl.ts`
2. `src/gateway/server-runtime-state.ts`
3. `src/gateway/server-request-context.ts`
4. `src/gateway/server-ws-runtime.ts`
5. `src/gateway/server-http.ts`
6. `src/gateway/server-methods.ts`
7. `src/gateway/server-methods-list.ts`
8. `src/gateway/protocol/index.ts`
9. `src/gateway/protocol/schema.ts`
10. `src/gateway/server-methods/*.ts`

重点理解：

- Gateway 是控制平面。
- HTTP 和 WebSocket 都会落到 Gateway request context。
- `server-methods` 是大量控制面能力的入口。
- `protocol/schema` 定义客户端和 Gateway 的协议形状。

推荐搜索：

```bash
rg "GatewayRequestContext|gatewayMethods|attachGatewayWsHandlers" src/gateway
rg "export.*schema|z.object|Type." src/gateway/protocol
```

## 第 5 阶段：插件系统

目标：理解插件如何发现、加载、注册能力、接入 Gateway。

建议顺序：

1. `src/plugins/manifest.ts`
2. `src/plugins/manifest-types.ts`
3. `src/plugins/loader.ts`
4. `src/plugins/registry.ts`
5. `src/plugins/runtime.ts`
6. `src/plugins/runtime/index.ts`
7. `src/plugins/runtime/runtime-registry-loader.ts`
8. `src/plugins/runtime/runtime-channel.ts`
9. `src/gateway/server-plugin-bootstrap.ts`
10. `src/gateway/server-plugins.ts`

重点理解：

- 核心不应该依赖具体插件实现。
- 插件通过 manifest、SDK、运行时注册能力。
- 插件可以贡献模型 provider、频道、工具、hooks、HTTP routes、CLI commands 等。
- `extensions/` 是内置插件目录，但产品文案通常称为 plugins。

推荐搜索：

```bash
rg "loadGatewayStartupPluginRuntime|register.*Plugin|manifest" src/plugins src/gateway
rg "openclaw/plugin-sdk|definePlugin|register" extensions/*/src
```

## 第 6 阶段：频道与消息流

目标：理解 Telegram、Discord、WhatsApp 等频道如何把外部消息变成 OpenClaw 会话，再把回复发回去。

建议顺序：

1. `src/channels/AGENTS.md`
2. `src/channels/message/index.ts`
3. `src/channels/message/receive.ts`
4. `src/channels/message/reply-pipeline.ts`
5. `src/channels/message/send.ts`
6. `src/channels/session.ts`
7. `src/channels/plugins/types.public.ts`
8. `src/channels/plugins/registry.ts`
9. `src/channels/plugins/lifecycle-startup.ts`
10. 选择一个具体频道插件，例如 `extensions/telegram/src/index.ts`

重点理解：

- 频道插件负责连接外部平台。
- 核心频道层负责消息、权限、会话、线程绑定和回复流程。
- 不同频道应该通过统一抽象接入，而不是让核心写死具体平台逻辑。

推荐搜索：

```bash
rg "receive|reply|send|Channel" src/channels extensions/telegram extensions/discord
rg "startChannel|stopChannel|listLoadedChannelPlugins" src
```

## 第 7 阶段：Agent 与模型调用

目标：理解一次用户消息如何触发 Agent、模型、工具和回复。

建议顺序：

1. `src/agents`
2. `src/agents/harness`
3. `src/model-catalog`
4. `src/routing`
5. `src/tools`
6. `src/gateway/server-methods/chat.ts`
7. `src/gateway/server-chat.ts`
8. `extensions/openai/src`
9. `extensions/anthropic/src`
10. `extensions/codex/src`

重点理解：

- Gateway 接收 chat/session 请求。
- Agent harness 负责和具体模型或 CLI backend 对接。
- 模型 provider 主要由插件贡献。
- 工具、hooks、session、streaming 会一起参与一次回复。

推荐搜索：

```bash
rg "sendChat|chat.send|agent|harness|model" src/gateway src/agents src/routing
rg "provider|model|register.*Model" src/plugins extensions/openai extensions/anthropic
```

## 第 8 阶段：Control UI

目标：理解 Web 控制台如何连接 Gateway、展示状态、发起操作。

建议顺序：

1. `ui/package.json`
2. `ui/vite.config.ts`
3. `ui/src`
4. `src/gateway/control-ui.ts`
5. `src/gateway/server-control-ui-root.ts`
6. `src/gateway/control-ui-routing.ts`
7. `src/gateway/control-ui-contract.ts`

重点理解：

- UI 是独立 Vite 应用。
- Gateway 负责提供或代理 Control UI。
- UI 和 Gateway 之间依赖协议/contract。

推荐搜索：

```bash
rg "fetch\\(|WebSocket|gateway|session|method" ui/src
rg "controlUi|Control UI|control-ui" src/gateway ui/src
```

## 第 9 阶段：原生客户端

目标：理解移动端和桌面端如何作为节点连接 Gateway。

建议顺序：

1. `apps/android`
2. `apps/ios`
3. `apps/macos`
4. `src/gateway/protocol/schema/nodes.ts`
5. `src/gateway/server-methods/nodes.ts`
6. `src/pairing`
7. `src/cli/nodes-cli.ts`

重点理解：

- 原生客户端通常通过 Gateway 协议接入。
- pairing、device auth、node invoke 是主线。
- Android/iOS/macOS 的实现语言和构建系统不同，但协议层应一致。

推荐搜索：

```bash
rg "pair|node|device|invoke" src/gateway src/pairing apps
```

## 第 10 阶段：测试与验证体系

目标：知道改完代码应该跑什么测试。

建议阅读：

1. `test/vitest`
2. `test/setup.ts`
3. `test/setup-openclaw-runtime.ts`
4. `scripts/test-projects.mjs`
5. `scripts/run-vitest.mjs`
6. `docs/reference/test.md`

常用命令：

```bash
pnpm test <path-or-filter>
pnpm test:changed
pnpm check:changed
pnpm build
pnpm tsgo:core
pnpm lint:core
```

注意：

- 不要直接跑裸 `vitest`，使用仓库脚本。
- 不要并发跑多个独立 Vitest 命令。
- 小改动优先跑相关测试，大改动再跑更宽的检查。

## 推荐的实战阅读任务

按下面顺序做小改动，每次只改一小处：

1. 给 CLI 增加一个只读命令，例如打印当前配置路径。
2. 给 Gateway health 输出增加一个只读字段。
3. 给某个 `server-methods` 方法补一个测试。
4. 给一个插件 manifest 增加一个元数据字段。
5. 给 `ui/src` 某个状态面板增加一个显示项。
6. 选择 `extensions/telegram` 或 `extensions/discord`，追一次消息接收和回复。
7. 选择 `extensions/openai`，追一次模型 provider 注册。

## 一条完整主线

如果只沿一条主线读，可以按这个顺序：

```text
pnpm dev
  -> scripts/run-node.mjs
  -> openclaw.mjs
  -> dist/entry.js
  -> src/entry.ts
  -> src/cli/run-main.ts
  -> src/cli/gateway-cli/run.ts
  -> src/cli/gateway-cli/run-loop.ts
  -> src/gateway/server.ts
  -> src/gateway/server.impl.ts
  -> src/gateway/server-ws-runtime.ts
  -> src/gateway/server-methods.ts
  -> src/plugins/runtime.ts
  -> src/channels/plugins/registry.ts
  -> extensions/<plugin>/src
```

## 什么时候算读懂了

你不需要记住所有文件。达到下面这些程度，就可以开始有把握地改造：

- 能解释 CLI 命令如何进入对应模块。
- 能找到 Gateway 方法的定义、协议 schema、测试。
- 能区分核心代码和插件代码的边界。
- 能从一个频道插件追到消息进入 OpenClaw 的路径。
- 能从一个 provider 插件追到模型被注册和调用的路径。
- 能判断一个改动应该补单元测试、集成测试还是 e2e 测试。
- 能用 `rg` 快速从关键词定位到实现和测试。

