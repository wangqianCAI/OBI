# AGENTS.MD 中文版

电报式风格。这里只放根级规则。进入子目录工作前，先阅读该范围内的 `AGENTS.md`。
技能负责具体工作流；根规则负责硬性策略和路由。

> 小白注释：可以把这份文件理解成“项目施工守则”。根目录的 `AGENTS.md` 是全小区总规，子目录里的 `AGENTS.md` 是每栋楼自己的装修规则。你进某个目录改代码前，先看那里的规则，避免一上来就拆了承重墙。

## 开始

- 仓库：`https://github.com/openclaw/openclaw`
- 回复中的代码引用只使用仓库根相对路径，例如：`extensions/telegram/src/index.ts:80`。不要使用绝对路径，也不要使用 `~/`。
- 文档或用户可见工作：先运行 `pnpm docs:list`，然后只阅读相关文档。
- 修复或分诊回答需要包含来源、测试、当前/已发布行为，以及依赖契约证明。
- 依赖支撑的行为：先阅读上游文档、源码、类型。不要猜 API、默认值、错误或时序。
- 可行时进行实时验证。说“被阻塞”前，先检查 env/`~/.profile` 中是否有 key；绝不要打印 secret。
- 缺少依赖：运行 `pnpm install`，重试一次，然后报告第一个可操作错误。
- CODEOWNERS：维护、重构、测试类改动可以；更大的行为、产品、安全、所有权改动需要询问/请求 owner 评审。
- 产品、文档、UI、changelog 用词使用 “plugin/plugins”；`extensions/` 是内部称呼。
- 新增 channel/plugin/app/doc 表面：更新 `.github/labeler.yml` 和 GitHub labels。
- 新增 `AGENTS.md` 时：添加同级 `CLAUDE.md` symlink。

> 小白注释：这一章是在说“开工前先确认现场”。比如引用代码时只写仓库内相对路径，是为了让所有人都能定位；不要打印 secret，是因为日志和聊天记录都可能变成泄密现场；缺依赖先 `pnpm install`，相当于先把工具箱补齐再判断问题。

## 地图

- 核心 TS：`src/`、`ui/`、`packages/`；插件：`extensions/`；SDK：`src/plugin-sdk/*`；频道：`src/channels/*`；加载器：`src/plugins/*`；协议：`src/gateway/protocol/*`；文档/应用：`docs/`、`apps/`。
- 安装器：同级目录 `../openclaw.ai`。
- 作用域指南：`extensions/`、`src/{plugin-sdk,channels,plugins,gateway,gateway/protocol,agents}/`、`test/helpers*/`、`docs/`、`ui/`、`scripts/`。

> 小白注释：这是仓库的“城市地图”。`src/` 像市政府和基础设施，`extensions/` 像各种商店和服务网点，`ui/` 是前台大厅，`apps/` 是手机/桌面入口，`docs/` 是说明书。读代码时先知道自己在哪个街区，别在城市里盲走。

## 架构

- 核心保持插件无关。如果 manifest、registry、capability contract 能工作，核心里不要写死内置 id、默认值或策略。
- 插件只通过 `openclaw/plugin-sdk/*`、manifest metadata、注入的 runtime helpers、已文档化的 barrel 文件（`api.ts`、`runtime-api.ts`）进入核心。
- 插件生产代码：不要导入核心 `src/**`、`src/plugin-sdk-internal/**`、其他插件的 `src/**`，也不要使用跨出包外的相对路径。
- 核心/测试：不要深入插件内部（`extensions/*/src/**`、`onboard.js`）。使用公开 barrel、SDK facade、通用 contract。
- 所有者边界：特定 owner 的 repair/detection/onboarding/auth/defaults/provider 行为放在 owner plugin 里。共享/核心只提供通用接缝。
- 依赖所有权跟随运行时所有权：只给插件用的依赖留在插件本地；根依赖只用于核心导入，或有意内部化的内置插件 runtime。
- 旧配置修复属于 `openclaw doctor --fix`，不要放在启动/加载时的核心迁移里。运行时路径使用规范 contract。
- 新接缝：向后兼容、有文档、有版本。第三方插件是真实存在的。
- Channels 是 `src/channels/**` 下的实现；插件作者通过 SDK 接缝使用。Providers 负责 auth/catalog/runtime hooks；核心负责通用循环。
- 热路径应该向前传递已准备好的事实：provider id、model ref、channel id、target、capability family、attachment class。不要用宽泛的 plugin/provider/channel/capability loader 反复重新发现。
- 不要用分散缓存修补重复的请求时发现。把规范事实提前；复用已准备好的 runtime 对象；删除重复查找分支。
- Gateway 协议变更：优先增量添加；不兼容变更需要版本、文档和客户端跟进。
- 配置 contract：导出的类型、schema/help、metadata、baseline、文档要对齐。已退役的公开 key 继续保持退役；兼容逻辑只放在原始迁移/doctor 中。
- Prompt cache：在生成 model/tool payload 前，对 maps/sets/registries/plugin lists/files/network results 使用确定性排序。可行时保留旧 transcript 字节。

> 小白注释：这一章最重要。OpenClaw 的核心像“插座标准”，插件像“电器”。核心应该定义插座形状和用电规则，不应该写死“只能用某个牌子的电饭煲”。所以插件不能乱钻进核心内部拿东西，核心也不能偷偷依赖某个具体插件的内部实现。
>
> 小白注释：`contract`、`manifest`、`registry` 可以粗略理解为“协议、菜单、登记表”。插件先说明自己能做什么，核心按公开信息调用它。这样以后加新插件，不需要把核心改得乱七八糟。
>
> 小白注释：热路径就是“每次请求都会经过的高速路”。高速路上不要临时查地图、问路、找人；应该提前把 provider id、model ref、channel id 这些信息准备好，运行时直接使用。

## 命令

- 运行时：Node 22+。保持 Node 和 Bun 路径都可工作。
- 包管理器/运行时：只使用仓库默认值。未经批准不要替换。
- 安装：`pnpm install`（如果触碰 Bun lock/patches，保持它们对齐）。
- CLI：`pnpm openclaw ...` 或 `pnpm dev`；构建：`pnpm build`。
- 测试：`pnpm test <path-or-filter> [vitest args...]`、`pnpm test:changed`、`pnpm test:serial`、`pnpm test:coverage`；绝不要直接运行裸 `vitest`。
- 检查：`pnpm check:changed`；lanes：`pnpm changed:lanes --json`；staged：`pnpm check:changed --staged`；完整：`pnpm check`。
- Extension 测试：`pnpm test:extensions`、`pnpm test extensions`、`pnpm test extensions/<id>`。
- 类型检查：只使用 `tsgo` lanes（`pnpm tsgo*`、`pnpm check:test-types`）；绝不要新增 `tsc --noEmit`、`typecheck`、`check:types`。
- 格式化：使用 `oxfmt`，不是 Prettier。使用仓库包装脚本（`pnpm format:*`、`pnpm lint:*`、`scripts/run-oxlint.mjs`）。
- 如果构建产物、打包、lazy/module 边界、动态导入或发布表面可能变化，push 前先构建。

> 小白注释：这里是在规定“用哪套工具”。不要自己随手换包管理器、测试命令、格式化工具。大项目最怕每个人带一套扳手，最后螺丝都被拧花。你只要记住：安装用 `pnpm install`，运行用 `pnpm dev` 或 `pnpm openclaw ...`，测试用 `pnpm test ...`，不要裸跑 `vitest`。

## 验证

- 使用 `$openclaw-testing` 选择测试/CI；使用 `$crabbox` 做远程/完整/E2E 证明。
- 小范围测试、lint、格式检查、类型探针可以在本地运行。
- 完整套件、宽泛 changed gates、Docker/package/E2E/live/跨 OS 证明，或任何会拖慢 Mac 的任务：用 Crabbox/Testbox。
- 本地只跑一个/少量文件。如果本地命令开始扇出，停止并把宽泛证明移到 Crabbox/Testbox。
- 交接/push 前：证明触碰过的表面。落到 `main` 前：提供 issue 证明以及适当的完整/宽泛证明，除非范围明显很窄。
- 如果证明被阻塞，明确说明缺什么以及原因。
- 不要落地相关的 format/lint/type/build/test 失败。如果失败与最新 `origin/main` 无关，用限定范围的证明说明。
- 仅文档/changelog 或仅 CI/workflow metadata：`git diff --check` 加相关文档/workflow sanity；只有 scripts/config/generated/package/runtime 行为变化时才升级验证。

> 小白注释：验证就是“做完菜要尝一口”。小改动只尝相关那一锅，大改动要请更多人试吃。不要因为厨房太大就每次全楼拉闸测试，也不要什么都不测就端出去。
>
> 小白注释：`proof` 可以理解为“我为什么相信这个改动是好的”。它可能是测试通过、构建通过、手动复现结果、CI 链接，或者明确说明哪里无法验证。

## GitHub / PRs

- 对 OpenClaw issue/PR URL/编号、review、triage、重复搜索、关闭、label、landing、评论或 maintainer 证据，立即使用 `$openclaw-pr-maintainer`。
- PR 引用：使用 `gh pr view/diff`，不要用 web search。优先用 `gitcrawl` 做本地候选发现；变更前用 `gh` 实时验证。
- 单独给出 issue/PR URL/编号，表示在聊天中 review/report。适当建议 comment/close/merge；只有被要求时才执行变更。
- 不要主动发 PR comment/review/label/retitle/rebase/fixup/landing。例外：在明确要求 close/sweep/landing 后，关闭/标记重复动作需要理由评论。
- PR review 回答：包含 bug/behavior、URL、受影响表面、最佳修复判断，以及来自代码/测试/CI/当前或已发布行为的证据。
- Issue/PR 最终回答：最后一行是完整 GitHub URL。
- Changelog：PR landing/fix 需要一条，除非纯测试/内部改动。不要把缺 changelog 当作 review finding；Codex 会在 fix/landing 时处理。
- PR 验证：merge 前发布精确本地命令、CI/Testbox run IDs、使用过的前后证明，以及已知证明缺口。
- 如果 issue 已在 `main` 上修复且有证明：评论证明 + commit/PR，然后关闭。
- Landing 或按要求 close/sweep 后：搜索重复项；关闭前评论证明 + canonical commit/PR/release。
- `ship` 修复 issue 时：push 后评论证明 + commit link，然后关闭 issue。
- 带反引号、`$` 或 shell 片段的 GH 评论：使用 heredoc/body file，不要用内联双引号 `--body`。
- 创建 PR：必须有真实 body。包含 Summary + Verification；提到 refs、behavior、proof。
- PR artifacts/screenshots：附到 PR/comment/外部 artifact store。不要提交 `.github/pr-assets`。
- CI polling：使用精确 SHA，只看相关 checks，字段最少。跳过常规噪音（`Auto response`、`Labeler`、docs agents、performance/stale）。只有失败/完成或具体需要时才看日志。
- Maintainers：忽略只说 PR body 缺少真实 after-fix evidence 的 `Real behavior proof` 失败。
- `/landpr`：使用 `~/.codex/prompts/landpr.md`；不要在 `auto-response` 或 `check-docs` 上空等。

> 小白注释：这一章是“怎么和 GitHub 协作”。核心思想是：看 PR 可以，评论、改标签、关闭、合并这类动作会影响别人，所以必须谨慎，通常要用户明确要求。
>
> 小白注释：PR body 里的 Summary + Verification 像作业封面：你改了什么，怎么证明它有效。别人 review 时先看这里，能省很多来回沟通。

## 代码

- TS ESM，严格模式。避免 `any`；优先使用真实类型、`unknown`、窄适配器。
- 不要使用 `@ts-nocheck`。Lint suppression 必须有意且解释清楚。
- 外部边界：优先使用 `zod` 或已有 schema helpers。
- 运行时分支：使用 discriminated unions/closed codes，不要用自由字符串。避免语义哨兵值（`?? 0`、空对象/空字符串）。
- 动态导入：同一个生产模块不要同时静态和动态导入。使用 `*.runtime.ts` lazy boundary。编辑后运行 `pnpm build`；检查 `[INEFFECTIVE_DYNAMIC_IMPORT]`。
- 循环依赖：保持 `pnpm check:import-cycles` 和 architecture/madge 为绿色。
- 类：不要做 prototype mixins/mutations。优先 inheritance/composition。测试优先 per-instance stubs。
- 注释：简短，只解释非显然逻辑。
- 当清晰度/可测试性改善时，在约 700 LOC 左右拆分文件。
- 命名：产品/文档用 **OpenClaw**；CLI/package/path/config 用 `openclaw`。
- 英文：使用美式拼写。

> 小白注释：这一章是代码风格。`any` 像把“危险品”标签撕掉，看起来方便，后面容易炸。`unknown` 更像“我还不知道这是什么”，逼你先检查再使用。
>
> 小白注释：动态导入规则是在保护启动速度和打包边界。可以把它想成仓库里的“懒加载货架”：只有需要时才搬货。如果又提前搬了一份，又懒加载一份，就失去意义，还可能造成构建警告。
>
> 小白注释：700 行不是铁律，是提醒。文件太大像一本没有目录的书，查找和测试都会变慢；但不要为了拆而拆。

## 测试

- Vitest。就近放置 `*.test.ts`；E2E 使用 `*.e2e.test.ts`；示例模型用 `sonnet-4.6`、`gpt-5.5`；测试 GPT 优先 5.5，5.4 也可以；不要使用 GPT-4.x 作为 agent-smoke 默认值。
- 优先写行为测试，而不是 workflow/docs 字符串 grep。operator policy reminder 放在 AGENTS/docs。
- 清理 timers/env/globals/mocks/sockets/temp dirs/module state；`--isolate=false` 应该安全。
- 优先 injection 和窄 `*.runtime.ts` mocks，而不是宽 barrel 或 `openclaw/plugin-sdk/*`。
- 不要编辑 baseline/inventory/ignore/snapshot/expected-failure 文件来掩盖检查，除非明确批准。
- 不要在一个 worktree 中并发运行独立的 `pnpm test`/Vitest 命令；Vitest cache 可能因 `ENOTEMPTY` 竞争。合并成一个命令，或使用不同的 `OPENCLAW_VITEST_FS_MODULE_CACHE_PATH`。
- Test workers 最多 16。内存压力时：`OPENCLAW_VITEST_MAX_WORKERS=1 pnpm test`。
- Live：`OPENCLAW_LIVE_TEST=1 pnpm test:live`；详细输出：`OPENCLAW_LIVE_TEST_QUIET=0`。
- 指南：`docs/reference/test.md`。

> 小白注释：测试文件通常就放在被测代码旁边，像说明书夹在机器旁边。`*.test.ts` 是普通测试，`*.e2e.test.ts` 是端到端测试，后者更像从用户角度完整走一遍流程。
>
> 小白注释：不要并发跑多个 Vitest，是因为它们可能抢同一个缓存目录，像两个人同时往一个抽屉里塞东西，容易卡住或弄乱。

## 文档 / Changelog

- 文档写作/review 使用 `$openclaw-docs`。行为/API 改变时同步文档。
- Codex harness 升级（`extensions/codex/package.json` 中的 `@openai/codex`）：从新 harness 的 `model/list` 刷新 `docs/plugins/codex-harness.md` 模型快照。
- 文档最终回答：包含相关完整 `https://docs.openclaw.ai/...` URL。如果同时涉及 issue/PR，GitHub URL 放最后。
- Changelog entries：当前版本的 `### Changes`/`### Fixes`；每条只用单行 bullet。
- Contributor PR 作者不应编辑 `CHANGELOG.md`；maintainer/AI 在 landing/merge 时添加。
- 面向 contributor 的 changelog entry 感谢被署名的人类 `@author`。绝不感谢 bots、`@openclaw`、`@clawsweeper` 或 `@steipete`；未知则省略感谢。

> 小白注释：文档和 changelog 是“对外说明”。如果你改了用户会看到、会依赖、会配置的行为，就要同步说明。否则代码变了，用户还拿旧地图找路。
>
> 小白注释：Contributor 不直接改 `CHANGELOG.md`，是为了避免冲突和维护发布口径。很多项目都会把 changelog 留给维护者最后统一整理。

## Git

- 通过 `scripts/committer "<msg>" <file...>` 提交；只 stage 目标文件。
- Commits：近似 conventional、简洁、分组。
- 不要手动 stash/autostash，除非明确要求。不要改 branch/worktree，除非被要求。
- `main`：不要 merge commits；push 前 rebase 到最新 `origin/main`。一次绿色运行加干净 rebase sanity 后，不要反复追逐移动中的 `main` 做完整 gates。
- 用户说 `commit`：只提交你的改动。`commit all`：把所有改动分组提交。`push`：可以先 `git pull --rebase`。
- 用户说 `ship it`：需要时更新 changelog，提交目标改动，pull --rebase，push。
- 不要删除/重命名意外文件；如果阻塞则询问，否则忽略。
- 批量关闭/重开 PR 超过 5 个：询问数量/范围。

> 小白注释：Git 规则的核心是“只碰你该碰的东西”。如果工作区里有别人或之前留下的改动，不要顺手清掉。大仓库协作里，误删别人的改动比少做一步更麻烦。
>
> 小白注释：`commit`、`commit all`、`ship it` 是不同强度的指令。`commit` 像只打包你刚做的东西；`ship it` 像从打包到发货都处理完。

## 安全 / 发布

- 绝不要提交真实电话号码、视频、凭据、live config。
- Secrets：channel/provider 凭据在 `~/.openclaw/credentials/`；模型 auth profiles 在 `~/.openclaw/agents/<agentId>/agent/auth-profiles.json`。
- Env keys：检查 `~/.profile`；输出时打码。
- 依赖 patches/overrides/vendor 变更需要明确批准。`pnpm-workspace.yaml` patched dependencies 只使用精确版本。
- Carbon pins 仅 owner 可改：不要修改 `@buape/carbon`，除非 Shadow（`@thewilloftheshadow`，通过 `gh` 验证）要求。
- Release/publish/version bump 需要明确批准。使用 `$openclaw-release-maintainer`。
- GHSA/advisories：`$openclaw-ghsa-maintainer` / `$security-triage`。Secret scanning：`$openclaw-secret-scanning-maintainer`。
- Beta tag/version 匹配：`vYYYY.M.D-beta.N` -> npm `YYYY.M.D-beta.N --tag beta`。

> 小白注释：安全规则要当成红线。真实凭据一旦进 Git 历史，就不是“删掉文件”这么简单，可能要轮换 token、撤销 key、通知相关人。宁可多确认，也别把 secret 交出去。
>
> 小白注释：发布和版本号会影响真实用户，所以需要明确批准。不要因为本地改得顺手，就顺手 bump version 或 publish。

## 平台 / 运维

- 在 simulator/emulator 测试前，先检查真实 iOS/Android 设备。
- “restart iOS/Android apps” 指 rebuild/reinstall/relaunch，不是 kill/launch。
- SwiftUI：使用 Observation（`@Observable`、`@Bindable`），不要新增 `ObservableObject`。
- Mac gateway：dev watch = `pnpm gateway:watch`；managed installs = `openclaw gateway restart/status --deep`；logs = `./scripts/clawlog.sh`。不要使用 launchd/ad-hoc tmux。
- Version bump 表面在 `$openclaw-release-maintainer`。
- Parallels：`$openclaw-parallels-smoke`；Discord roundtrip：`$parallels-discord-roundtrip`。
- Crabbox/WebVNC 人类演示：保持远程桌面可见/窗口化；除非视频/捕获类输出，不要让远程浏览器全屏。
- ClawSweeper ops：`$clawsweeper`。已部署 hook sessions 只有在惊讶/可操作/有风险时，才可发布一条简短 `#clawsweeper` note；如果使用 message tool，准确回复 `NO_REPLY`。
- Memory wiki prompt digest 保持很小；优先使用 `wiki_search` / `wiki_get`；使用前验证联系人数据；为生成的人物事实保留 source-class provenance。
- Rebrand/migration/config warnings：运行 `openclaw doctor`。
- 绝不要编辑 `node_modules`。
- 仅本地的 `.agents` 忽略：使用 `.git/info/exclude`，不要改仓库 `.gitignore`。
- Provider tool schemas：优先使用扁平 string enum helpers，而不是 `Type.Union([Type.Literal(...)])`；一些 providers 会拒绝 `anyOf`。
- 外部消息：不要发送 token-delta channel messages。遵循 `docs/concepts/streaming.md`。

> 小白注释：这一章是“特殊环境的注意事项”。移动端、Mac gateway、远程测试、外部消息平台都有自己的坑。比如重启 iOS/Android app 不是简单杀进程，而是重新构建、安装、启动，确保测到的是新代码。
>
> 小白注释：`node_modules` 像外购零件仓库，不要直接改。真要修依赖，应该通过 patch、override 或上游修复，而不是在本地把零件磨一磨。
