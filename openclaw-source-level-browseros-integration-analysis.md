# OpenClaw 源码级 BrowserOS 插件集成分析

本文基于当前工作目录下已浅克隆的 `OpenClaw/` 与 `BrowserOS/` 源码，围绕“将 OpenClaw 原有 browser 插件替换为 BrowserOS 60+ 浏览器自动化 tools，并支持多环境 CDP 隔离”的目标，整理源码入口、实现路径、关键风险与分阶段落地方案。

## 一、先澄清目标中的几个逻辑风险

第一，BrowserOS 的 60 多个 tools 不能简单等价于 OpenClaw 的 browser 插件。OpenClaw 现有 browser 插件采用“单工具 browser + action 参数分发”的形式，而 BrowserOS 采用“多工具注册表”的形式。若直接全量搬运，主模型一次可见工具数量会显著增加，可能带来工具选择噪声、schema 体积变大、不同模型兼容性下降等问题。

第二，“替换 browser 插件”不一定意味着修改 OpenClaw 核心源码。OpenClaw 的 browser 本身已经是 `extensions/browser` 下的内置 extension，因此更稳妥的方式是新增一个同级插件，例如 `extensions/browseros-browser`，通过配置禁用或不启用原 `browser` 插件，再启用新插件。这样既便于回退，也避免破坏 OpenClaw 主干插件加载机制。

第三，多环境 CDP 隔离不能只靠 `profile` 字段。真正隔离至少要同时覆盖 CDP endpoint、浏览器进程或连接实例、用户数据目录、cookie/localStorage、下载与上传目录、代理、页面缓存、权限策略和日志归属。否则多店铺并发时仍可能出现串 tab、串登录态、串文件或串代理。

第四，不建议在插件内部再引入 BrowserOS 自带 agent 或第二个模型。项目目标是让 OpenClaw 主模型直接编排工具，BrowserOS 侧只提供浏览器动作能力和结构化页面上下文。如果插件内部再包一层 browser agent，会造成决策链路不透明、错误归因困难，也不利于端侧资源调度。

## 二、OpenClaw 侧关键源码入口

OpenClaw 的插件体系入口主要在 `src/plugins/` 与 `src/plugin-sdk/`。插件一般通过 `definePluginEntry` 定义入口，并在 `register(api)` 中调用 `api.registerTool` 注册工具。相关类型位于 `src/plugin-sdk/plugin-entry.ts` 与 `src/plugins/types.ts`。

现有 browser 插件位于 `extensions/browser/`。其 manifest 文件是 `extensions/browser/openclaw.plugin.json`，插件入口是 `extensions/browser/index.ts`，实际注册逻辑在 `extensions/browser/plugin-registration.ts`。该插件声明的工具 contract 是 `tools: ["browser"]`，并通过 `api.registerTool` 注册名为 `browser` 的单个工具。

现有 browser 工具的 schema 位于 `extensions/browser/src/browser-tool.schema.ts`。它用一个扁平对象 schema 描述 `action`、`profile`、`targetId`、`url`、`request` 等参数，避免复杂 union schema 对不同模型提供商造成兼容问题。这个设计对 BrowserOS 插件有参考价值：如果一次注册 60 多个工具，每个工具都要保证 schema 简洁、模型兼容、错误提示清晰。

现有 browser 工具的执行逻辑位于 `extensions/browser/src/browser-tool.ts`。它根据 `action` 分派到 `doctor`、`status`、`start`、`tabs`、`open`、`snapshot`、`screenshot`、`navigate`、`upload`、`dialog`、`act` 等能力。该文件也展示了 OpenClaw 工具标准返回方式：通常返回 `content` 与 `details`，图片结果使用 `imageResultFromFile`，JSON 结果使用 `jsonResult`。

浏览器配置与 profile 解析位于 `extensions/browser/src/browser/config.ts` 和 `extensions/browser/src/browser/profiles.ts`。OpenClaw 当前已经支持默认 profile、user profile、CDP port 范围、`cdpUrl`、`userDataDir`、`headless`、`attachOnly` 等概念。你的多环境隔离方案可以复用这套思路，但应扩展为 `envId` 驱动的环境管理，而不是只依赖用户手动传入 profile。

## 三、BrowserOS 侧关键源码入口

BrowserOS 工具注册表位于 `BrowserOS/packages/browseros-agent/apps/server/src/tools/registry.ts`。该文件将导航、观察、输入、页面动作、窗口、书签、历史、标签组、信息与 nudges 等工具统一注册，当前可作为 OpenClaw 插件生成工具清单的主入口。

BrowserOS 工具定义框架位于 `BrowserOS/packages/browseros-agent/apps/server/src/tools/framework.ts`。每个工具包含 `name`、`description`、`approvalCategory`、`input`、`output` 和 `handler`。执行时由 `executeTool` 创建 `ToolResponse`，再调用 handler，并在最后构造标准结果。

BrowserOS CDP 后端位于 `BrowserOS/packages/browseros-agent/apps/server/src/browser/backends/cdp.ts`。它封装了 CDP WebSocket 连接、`/json/version` 发现、请求超时、pending 请求管理、session 缓存、事件分发、重连和 keepalive。多环境 CDP 隔离的核心可以借鉴这里的 `CdpBackend`，但需要将其从单端口构造扩展为按 `envId` 管理多个 backend 实例。

BrowserOS 浏览器抽象位于 `BrowserOS/packages/browseros-agent/apps/server/src/browser/browser.ts`。BrowserOS tools 的 handler 依赖 `ctx.browser` 调用页面、窗口、元素、截图、DOM、输入等能力。因此 OpenClaw 插件不能只复制 tools 文件，还必须提供一个兼容 BrowserOS `Browser` 抽象的运行时适配层。

## 四、推荐集成路线

推荐新建独立插件 `extensions/browseros-browser`，而不是直接修改 `extensions/browser`。新插件的 manifest 可声明 `id: "browseros-browser"`，并在 `contracts.tools` 中列出对外暴露的工具名。第一阶段建议只暴露核心工具，例如 `browseros_open_page`、`browseros_snapshot`、`browseros_click`、`browseros_fill`、`browseros_upload_file`、`browseros_handle_dialog`、`browseros_list_pages`、`browseros_close_page`。待 PoC 稳定后再扩展到窗口、书签、历史、标签组等工具。

工具暴露方式建议采用“两层接口”。第一层是面向 OpenClaw 主模型的稳定工具名和简洁 schema，保持模型调用友好；第二层是 BrowserOS 原始 tool adapter，将 OpenClaw tool params 转换成 BrowserOS handler 所需的 `args`、`ToolContext` 和 `ToolResponse`。这样既能复用 BrowserOS 工具能力，又不会把 BrowserOS 内部结构直接泄露给主模型。

如果最终必须“替换原 browser 插件名”，可以提供一个兼容工具 `browser`，内部将 OpenClaw 原 `action` 风格映射到 BrowserOS 工具；同时提供更细粒度的 `browseros_*` 工具供新流程使用。配置层面则通过 `plugins.allow` 或 OpenClaw 插件启用策略选择启用新插件、停用原插件。这样有回退路径，也能渐进迁移。

## 五、多环境 CDP 隔离设计

建议新增 `EnvironmentManager`，以 `envId` 作为所有浏览器动作的第一路由键。`envId` 可对应一个店铺账号、一个运营任务环境或一个代理环境。每个环境应维护独立的 CDP endpoint、BrowserOS Browser adapter、CdpBackend、页面缓存、用户数据目录、下载目录、上传目录、代理配置、ACL 策略和运行日志。

工具调用数据流建议为：OpenClaw 主模型发起工具调用，参数中包含 `envId` 与业务动作参数；OpenClaw 插件根据 `envId` 从 `EnvironmentManager` 获取或启动对应浏览器环境；环境层创建或复用独立 CDP backend；工具适配层调用 BrowserOS tool handler；handler 通过环境绑定的 Browser adapter 操作页面；结果统一转换为 OpenClaw `content` 与 `details` 返回给主模型。

目录隔离建议采用固定结构，例如 `.openclaw-browseros/envs/<envId>/profile` 存放用户数据，`.openclaw-browseros/envs/<envId>/downloads` 存放下载文件，`.openclaw-browseros/envs/<envId>/uploads` 限制可上传素材，`.openclaw-browseros/envs/<envId>/logs` 存放脱敏运行日志。所有文件访问必须校验路径在环境根目录内，避免跨环境读取。

CDP 隔离建议至少支持两种模式。第一种是本地托管模式，由插件为每个 env 启动独立 Chromium 进程、独立 `--user-data-dir`、独立 `--remote-debugging-port`、独立代理参数。第二种是外部 CDP 模式，由配置显式提供 `envId -> cdpUrl`，适配远程浏览器或已有 BrowserOS/Chrome 实例。两种模式都必须通过 `envId` 固定路由，不能在执行中自动切换到其他环境。

## 六、端侧 AI 与 AMD 平台适配关系

本方案适合端侧部署，因为电商后台自动化会处理账号 cookie、商品素材、价格库存、订单截图、客户信息和运营日志，这些数据默认不应上传到云端。OpenClaw 主模型、BrowserOS 工具执行、页面截图解析、OCR、表单状态识别和错误归因均应优先在本地完成。

在 AMD 锐龙 AI MAX+ 平台上，可以将 CPU 用于浏览器进程、CDP 会话、工具调度、文件与权限治理；GPU 用于本地多模态大模型、页面截图理解、素材分析和高吞吐推理；NPU 用于低功耗意图分类、轻量 OCR、表单状态识别、安全策略判断与后台常驻任务。这样既能提高端侧响应速度，也能强化“数据不出本地”的申请价值。

## 七、分阶段实施步骤

第一阶段，完成 OpenClaw 插件骨架。新增 `extensions/browseros-browser/openclaw.plugin.json`、`index.ts`、`plugin-registration.ts`、`src/tool-adapter.ts`、`src/environment-manager.ts`。先注册 3 到 5 个核心工具，验证 OpenClaw 能加载插件、主模型能看到工具、工具能返回标准结果。

第二阶段，完成 BrowserOS tool adapter。读取 BrowserOS `registry.ts` 中的工具定义，将 zod input schema 转换或手写为 TypeBox schema，保证 OpenClaw 工具 schema 与模型兼容。工具执行时构造 BrowserOS `ToolContext`，并将 `ToolResult` 转换为 OpenClaw `content/details`。

第三阶段，实现最小 Browser adapter。优先支持页面导航、快照、点击、填写、上传、弹窗处理、截图等电商上架主流程所需能力。不要一开始追求 60 多个工具全部可用，先保证主链路稳定。

第四阶段，实现 `EnvironmentManager`。支持 `envId` 创建、启动、停止、状态查询、CDP 连接复用、profile 目录隔离、下载上传目录隔离、代理配置、超时回收和错误归因。该阶段是多店铺、多账号并发的关键。

第五阶段，扩展工具覆盖面。按业务优先级逐步接入 BrowserOS 的 navigation、snapshot、input、page-actions、windows、bookmarks、history、tab-groups 等工具。每接入一组工具，就补充 schema 测试、执行测试和多环境隔离测试。

第六阶段，做兼容替换。根据实际使用方式决定是否提供名为 `browser` 的兼容工具。如果需要让旧提示词和旧工作流继续工作，则实现 `browser.action -> browseros_*` 的映射；如果可以更新提示词，则直接启用 `browseros_*` 工具并在配置中停用原 browser 插件。

## 八、源码级验收重点

插件加载验收：OpenClaw 能识别 `browseros-browser` 插件，manifest 中声明的 tools 与实际 `api.registerTool` 注册一致，工具能在主模型工具列表中出现。

工具执行验收：核心工具可以完成打开页面、获取页面状态、点击、填写、上传、处理弹窗、截图、关闭页面等动作，返回结果包含可读文本摘要与结构化 `details`。

环境隔离验收：两个不同 `envId` 同时登录不同店铺账号时，cookie、localStorage、页面列表、下载文件、上传文件、代理和 CDP 连接互不串扰。关闭一个环境不会影响另一个环境。

CDP 稳定性验收：CDP 断开、浏览器崩溃、页面关闭、目标 tab 丢失、请求超时等场景能返回可诊断错误，并支持环境级重连或重启。

隐私安全验收：截图、cookie、素材、日志、下载文件默认保存在本地环境目录；日志默认脱敏；工具不能跨环境读取文件；未授权工具不能访问非当前 `envId` 的页面或文件。

业务 PoC 验收：在至少一个电商后台或模拟后台中完成商品上架流程，包括登录态复用、进入发布页、填写标题与属性、上传素材、提交预览、处理弹窗和返回发布结果。

## 九、下一步建议

下一步建议先不要直接“全量接 60 多个工具”，而是先实现 `browseros-browser` 插件骨架和 `envId` 隔离框架。只要核心 8 到 12 个工具跑通，项目的技术路线就已经成立；后续扩展 60 多个工具主要是工程覆盖工作，而不是架构风险。

从申请资源角度看，最有说服力的 PoC 不是工具数量，而是“端侧多账号电商后台自动化 + 数据不出本地 + 多环境 CDP 隔离 + AMD CPU/GPU/NPU 异构规划”。这四点能更直接证明硬件资源的必要性。
