---
topic: DSH 0.4.0-rc.2 升级的 deep-research-pack 兼容迁移
intent: 先查清插件在目标 pin 下会怎样失效，再给出可落地、可验证、可回滚的迁移顺序。
---

# DSH 0.3.0-rc.4 → 0.4.0-rc.2：deep-research-pack 迁移计划

## 结论

**必须适配，范围不小，但主线清楚：先让插件在目标 pin 上重新挂载，再处理上游删除带来的能力收缩。**
本仓不能只改 `engines.dsh` 和子模块指针。目标版本删除了 workflow/Ralph 整族，而本仓当前还有
`research-wave` worker、固定 workflow 配方、专属守卫、probe、策略枚举与一批只服务它的测试；
客户端还依赖已拆出的命令与输入触发服务，Workspace v3 与 WorkspaceFiles 绝对路径新签名也直接咬到启动和读盘。

建议把本轮定为 **兼容迁移**：不借升级重构驾驶舱、不引入辅助模型/会话搜索新产品面，也不在迁移里
重写一套 workflow 替代引擎。`research-wave` 的脚本扇出在本轮明确退场；保留原生 Agent Teams、
具名 subagent 与 `research-worker`：同质取证层改由 Lead 直接并行派 N 个 `research-worker`
（一 cell 一个）并自己核对证据卡，不再有单一 research-wave executor。这样“插件能正常跑”与
“上游已删除的能力不伪装保留”同时成立；失去 typed per-cell receipt 与单 executor 对账这一
能力变化必须写进 issue、skills、README 与 Note。历史 `research-wave` 会话仍可打开读日志，
但其 preset 已不存在，不能承诺续写；旧版专用 workflow run card 也已随上游删除。

Workspace v3 把“目录”和“工作区身份”拆开了：目录只作 cwd 与文件根，真正归属只认
`workspaceId`。本轮不重做整个研究侧栏，但凡启动恢复、建会话、判断当前会话属于哪个产品
workspace 的地方都以 id 为准；研究档案仍按目录落盘。回滚不是恢复一个 JSON，而是停进程后
恢复包含 `sessions/` 在内的同一份 DSH 状态。

## 基线与证据

- 旧 pin `dsh-v0.3.0-rc.4` = `22a53e17f6b4c38096bfa655da76c46f2f9887b3`；
  新 pin `dsh-v0.4.0-rc.2` = `29eacede0b60be1d4943f53ab40854d55a207ffd`。
  2027-01-01 对官方 GitHub 远端 `ls-remote` 两个 tag 均得同一 SHA；目标 tag 是 commit 对象。
- 旧→新跨度 **1,159 commits / 6,893 个文件**。升级指南净增 **54 篇**（含补录到
  `v0.3.0-rc.2..rc.4` 的 25 篇）；persistence 新增 5 篇文档，Session 格式仍为 4、SQL query schema 仍为 8。
- Node 门槛不变（`^24.22.3 || >=26.13.1`），React 19 不变；目标仓库 pnpm 自钉升到 11.28.5，
  本仓仍用 11.7.0，vendor 构建脚本已按“根 11.7 / vendor 11.28”写了兼容路径，本轮不把
  升级包管理器混入插件迁移。
- 目标 Web bundle 行集合与旧版相比：新增 `client-commands`、`input-trigger`、
  `session-search-sqlite`、`ui-code-viewer`；删除 `tool-workflow`、`ui-workflow-run`、
  `workflow-ptc`。本包 `cordis.patch.yml` 当前 patch 的 42 个 id 中，只有 `ui-workflow-run`
  在目标组合里已不存在；其余 41 个仍在目标 base/web-app 组合中。
- `sdk-preset` 的组合语义不是“没变”：目标列出 `standard`、`chat`、`ptc`、`minimal`、
  `cordis` 五个内置 preset，缺省改为 `standard`，并让会话记录的 preset 不存在时直接失败；
  另有多条 Host 行改为 preset 子行。MCP 自举仍以 `--patch` 覆盖 default 为 `lead` 并叠加
  六个 preset/worker patch，但必须用目标 profile 的 `--dump-config` / T1 证明，不能只凭
  行仍然存在。
- 目标明确“只有 `workspaceId` 识别工作区”：同目录可有多个 workspace，`registry.create(path)`
  返回注册顺序中的第一个；`session/create` 只给 `cwd` 不会再把它加入任何 workspace。
  上游 `workspace-identity-by-id` 还要求回滚时连 `session log` 一起保护，因为 workspace
  Session 首回合会写入旧版拒收的 `environment/change` 事件。
- 本仓 `tsconfig.tests.json` 的 400 个 vendor 工程引用里缺 7 个，`tsconfig.tests.client.json`
  的 142 个里缺 1 个，恰好都是 workflow/Ralph/已删呈现包：
  `workflow/{workflow,workflow-ptc,tool-workflow}`、`experimental/{ralph-bundle,tool-ralph}`、
  `experimental/tool-exec-host`、
  `core/agent-tool-presentation`、`client/ui-workflow-run`。
- 反向还有 3 个**新增工程引用**要随本轮 import 变化补进 `tsconfig.tests.client.json`：
  目标 root client 聚合中的 `packages/client/commands`、`packages/client/input-trigger`、
  `packages/util/workspace-path`。前两个是本次新 type-only import 的落点，第三个是运行时
  inline 的 util；当前测试 client 引用表只有旧 `ui-commands` / `ui-input-trigger`，
  只删不补会让 `typecheck` 在测试装配面缺项目。测试 host 表已有 `util/workspace-path`。
- 根 `pnpm-workspace.yaml` 仍把 `@earendil-works/pi-ai` 钉在 1.9.0 并 patch 到
  `vendor/dsh/patches/@earendil-works__pi-ai@1.9.0.patch`；目标 vendor 自锁与 patch 是 **1.11.0**，
  目标 `patches/@earendil-works__pi-ai@1.11.0.patch` 已存在。这是构建面 P0，不是文档噪声。
  根锁里的 pi 家族还不是全 1.11.0（pi-ai 1.9.0、pi-agent-core/coding-agent 等 1.10.0、
  pi-telemetry 1.9.0），目标 vendor 锁是全族 1.11.0，且 `minimumReleaseAgeExclude` 逐包列出
  八个 1.11.0 包；只改 pi-ai 版本号后假设其余会自动跟上不可接受。
  目标根工作区还新增 `extract-zip>yauzl` 与 `undici@^6/^7/^8` 的安全版本覆盖，迁移时对照
  实际根闭包决定镜像并在 Note 记录，不允许“锁漂着但没人知道”。
- 目标源码与升级指南都由官方 tag 核对；工作区另附的 0.3.0→0.4.0 迁移手册只作导航，
  逐条结论以本仓实际消费与目标源码为准。
- 已排掉的假警报：本仓源码 import 的 38 个 DSH 包根在目标均存在（`cordis` / `schemastery`
  属 vendored 包，不在 `packages/` 清单口径内）；目标工具流水线仍保留 `tools.guard(...)`、
  `tools/pre-execute`、`tools/execute`、`tools/post-execute` 与 `agent/pre-step`，失败熔断与写路径守卫
  不需要随 workflow 一起拆；`sessionTitle.get/rename`、`agentTeams.setEnabled/isEnabled` 签名未变；
  `llm` 默认重试码集与旧版一致，本包显式重述不丢新默认；`ui-commands` 仍暴露
  `register` / `decorate`，其内部 `candidates` 原型方法仍可供本包实例级本地化覆写；
  目标仍声明本包依赖的 `settings.action`、`settings.general.group.display.item`、
  `conversation.hero.brand.mark`、`conversation.user.text.node`、`conversation.chat.turnTail`
  等槽位与 `--dsh-frame-top-clearance` / `--dsh-windows-titlebar-height` 等 CSS 变量；
  `remote.session.follow` 与 `session/create` 的用形仍在。它们属于“实机复核”，不是待修断点。
- **Hero 的新公共槽不是可无脑替换的等价物**：目标 `ui-conversation` 新增
  `conversation.hero.headline`（hoc, root）可替换空白首页的默认标题文字，但 titleGroup 里的
  `previewBadge` 仍在其外，品牌 mark 仍由 `conversation.hero.brand.mark` 提供；本包当前由
  `SousaHeroBrand` 在 mark 槽内一次画出「标 + Sousa 标题 + 自己的研究助手徽标」，并用
  `styles.ts` 隐藏原生 titleGroup。直接迁去 headline 槽会留下原生 previewBadge 并拆散布局，
  属于独立 UX 清理而非兼容必改。本轮保留现有补偿并重跑真浏览器；把新槽写进
  `client-ui.md` 的已知限制/重议条件，不假称旧 CSS 补偿已到期。
- **指南之外仍有客户端 API 漂移**：目标 `SidebarSectionOwnerProps` 新增必填 `collapsed`，
  `ui-sidebar-right` 的打开/布局接口与 `ui-settings-general` 新增 `settingsNavigation` 服务、
  `ui-workspace` 增多个会话/环境方法。本包自定义侧栏壳与右栏导航有结构类型与真实 props 消费，
  必须让 `typecheck` + `client-load` 真浏览器决定是否需要小改；不能只按 54 篇指南交差。
- **直接读 `workspace.json` 的生产面只有两处**：`checks/lib/channel/runtime-clean-core.ts` 和
  `checks/smoke/product-boot.entry.ts`；`mcp/`、`tools/channel`、probes 都通过服务/RPC，不直接
  解析存储。但类型面还会咬测试 fixture：`WorkspaceView.defaultEnvironmentId` 必填，且本包自建
  侧栏壳与右栏控制器测试有各自的构造参数。应让 compiler 暴露，不凭指南遗漏。
- **旧的 workflow 读侧不能顺手删**：`checks/lib/gates/strategy-core.ts` 仍从历史 plan 派生
  workflow 通道，`protocol-audit-core.ts` 仍校验它；研究图自己的 `waves_max`、`W<wave>.<index>`、
  `## Wave 执行` 是拓扑语言，不是 workflow 引擎。运行时不再产出/路由 workflow，但旧 plan 的
  audits 必须保持可解释，不能把“删活动执行”误做成历史一律判红。
- **源码里还有三处活的 workflow 文案/授权**：`src/content/index.ts` 注入给模型的脚本/沙箱提示、
  `src/evidence-tool.ts` 的说明、`src/guards/internal/role-ownership.ts` 的角色判定；外加
  doctor、L1 名册、skill-parser、gates 变异集、bundle 组合等直接测试。只删 worker 文件不够。

## 逐面映射

| 面 | 目标变化 | 本仓现实触面 | 迁移动作 | 级别 |
|---|---|---|---|---|
| 身份与版本合同 | 新官方 tag；`engines.dsh` 在 rc 语义下也会拦住旧下界 | `AGENTS.md`、`checks/verify/{context,gates/d-vendor}.ts`、pack `engines.dsh` 与全部 DSH peer、README/合同/手册、测试硬编码 | 四处 pin 与所有 live 版本串同 diff 更新；`docs:gen` 刷新；旧测试范围改成 rc.2 基线 | P0 |
| 工作区依赖闭包 | pi 家族全 1.11.0 + 新 pi-ai patch；目标还新增 undici major / yauzl 安全覆盖 | 根 `pnpm-workspace.yaml` overrides / patchedDependencies / release-age 豁免、`pnpm-lock.yaml` | 把 pi-ai override/patch 对齐 1.11.0；root install 后核 pi-agent-core/coding-agent/codemode/mcp/schema/telemetry/tui 全部为 1.11.0，并逐包补 release-age 豁免。对照目标新增的 `extract-zip>yauzl`、`undici@^6/^7/^8` 决定镜像并在 Note 记录差异。根 install 后按既有教训在 vendor 内 frozen install；clean build 验证 | P0 |
| 工程引用 | workflow/Ralph 等 8 个包删除 | 两个 `tsconfig.tests*.json`、脚本/测试直接 import 的 workflow 包 | 删除 8 个 project refs；没有业务 import 的仅移除引用 | P0 |
| workflow 整族 | 包、工具、引擎、隔离键、workflow run card 全删；旧会话仍可打开，tool-workflow 只留 log-only 事件；已删 preset 的旧会话拒绝续写 | `workers/research-wave.patch.yml`、`content/waves/`、`workers/skills/wave-execution`、Lead 的 `allowedAgentPresets`、persona/skill/模板、guards 配方/超时、probe、`content/index.ts`、`evidence-tool.ts`、`role-ownership.ts`、约 130 处测试/文档引用及 doctor/skill-parser/gates-case/smoke-contract/shipped-surface/bundle-composition 的直接期望 | **退场**：删除活动执行与路由、配方/超时/专属 probe；改写成 Lead **原生 subagent 并行派 N 个 `research-worker`（每 cell 一个）**、Lead 自己按文件事实对账；保留旧研究图 wave 编号/拓扑与 `strategy-core`/`protocol-audit` 对历史 workflow plan 的读侧识别。历史会话可看不可续，`research-wave` 旧子代理标签可被动显示，但不得承诺存在已删的 workflow run card。文档写明不再有 typed receipt / 单 executor 对账 | P0 |
| 客户端 Cordis 键 | 关联服务键从 `.` 改 `:`，本轮仅静默兜底 | `client/index.ts` 的 `remote.session` 等 3 键、`preset-surface.ts` 的 `remote.settings`、测试里的 dotted provide | source、测试、文档同步改 `:`；不留待下轮 | P0 |
| 命令/输入触发拆包 | `ui-commands` 不再定义 `ctx.commandUi`，定义搬到 `client-commands`；`ui-input-trigger` 不再提供 `inputTriggers`，服务搬到 `client-input-trigger`；类型也一起挪走 | `research-commands.ts`、`research-triggers.tsx`、两份命令/触发单测（也从旧 UI 包取类型）、pack 清单、L1/client-load 组合 | 类型导入换新包；新包进 `devDependencies`，`dsh.client.inject` 用新服务定义包替换旧 UI 包（目标参考消费者 `ui-conversation` 注入 `dsh-client-commands`/`dsh-client-input-trigger`，不注入 provider 包）；移除不再直接引用的旧 UI devDeps。二者是 type-only import，不进 peer。标准 web-app 已有 `client-commands→ui-commands`、`client-input-trigger→ui-input-trigger` 两对行，不往 pack 根补行 | P0 |
| Workspace v3 | 内部 `Workspace.path`/`status()` 删除，环境持有主目录；wire `WorkspaceView.path` 仍在；只有 `workspaceId` 识别 workspace；多 workspace 可同目录；只给 cwd 建会话不再归入 workspace；`workspace.json` 变 v3（workspaces 表无 path，environments 表持有 resources）；首回合写 `environment/change` | `startup/boot.ts` 用实体 `.path` 登记后建会话、`startup/settings.ts` 只持久化路径；`checks/lib/channel/runtime-clean-core.ts` 仍以 `tables.workspaces[].path` 判悬空，缺 path 会被当悬空记录由 `--prune-home --yes` 裁掉；`checks/smoke/product-boot.entry.ts` 断言 `ws.path`；`lifecycle.entry` / startup 测试 / `makeWorkspaceStub` 返回旧 shape；client `ensureProductWorkspace` 与 `startResearch` 用 path 反查/判成员 | Host 改读 `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`。settings 增可选 `workspaceId`（保持 schema 2 可回读旧文件）；启动优先 `registry.get(savedId)` 并取该环境主目录，旧文件/失效 id 才按配置路径 `create` 回退，成功且非 env 临时覆盖时持久化 id+path。会话一律优先 `workspaceId`。客户端判断当前会话是否需要切换时改看 `WorkspaceView.sessionIds`，`startResearch` 优先活动会话真实 `workspaceId`；自定义研究侧栏仍以目录为研究选择单位，同目录多 workspace 不靠列表第一个猜身份（写进 client-ui 已知限制）。清理器必须识别 v3：通过 `defaultEnvironmentId → environments[].resources[0].path` 读主目录，未知 `unit.version`、坏环境或无法解析时 **fail-closed 不删**；sessionId membership 改为扫 `sessions/` 所有 group 的全局存在性检查，只裁磁盘上确实不存在的 id。product-boot/lifecycle/fixture 全改 v3 shape，`WorkspaceView` 假件补 `defaultEnvironmentId`；wire client 仍读 `WorkspaceView.path` 作显示/文件根 | P0 |
| WorkspaceFiles | 六个 RPC 改 `(sessionId, {path,hostId?}, ...)`，路径必须绝对；`workspaceRoot` 变 roots bindings；exec-host hostId 只能在 open Session binding 的 `workingDirectoryHost` 投影读到 | `client/contract/workspace-files.ts`、`run-source-browser.ts` 与所有读盘调用；测试假件与 workspaceFiles 检查 | 集中适配层：**每次请求**从 Session 列表投影的 `workingDirectory`（回退 `cwd`）取根，再用浏览器安全 `resolveWorkspacePath` 拼绝对路径；拿不到根、仍是相对路径时显式失败。加新 util 的运行时 import → 必须在 tsdown `alwaysBundle` 内联（同 `util-text-search`），并登记 peer allowlist；不是 `dsh.client.inject` 的宿主模块。本轮不扩 remote exec-host：虽然 open binding 可读 hostId，本包的 `dsh-resource://` 文件地址、右栏 tab 与所有读盘路径都未建立远端面；只发本地请求，remote-only Session 显式报错并写 Known Limitations，不静默错读本机路径。更新所有假 remote 与测试 | P0 |
| 宿主启动行 | `ui-workflow-run` 行已删除；其他被 patch 行仍在 | `cordis.patch.yml` 与 `bundle-composition` | 删除该禁用行；保留其余 41 个；启动时零 “entry not found” / 行落空 | P0 |
| 工具/Agent | `ctx.agentLoop.create` 删除改 `ctx.agents.create`；`tool-registry` 的 MessageSourceMap augmentation 搬家，工具声明类型仍在 `dsh-tools` 根 | 仅 smoke `stream-fault` 使用旧 create；pack 未写 LLM/工具类型 map 声明 | smoke 改 handle API；类型迁移由编译暴露后改；不碰 MCP 自己的 `outputSchema`（那是 MCP wire，不是 subagent 字段） | P1 |
| compaction | 旧尾保留默认变成“引用到 checkpoint”，新 `retainTail` 可显式保旧形；压力默认头寸从 65536 降到 32768、新增小窗口/高输出模型的运行时 `TargetPressureConfigError` | 5 角色 + 1 worker 的 `compaction-basic` 覆盖，只用 DeepSeek 大窗口验证不到边界 | 给各预设显式 `retainTail: true` 保留旧模型可见形态；保留本仓 `thresholdRatio: 0.6`，不试图复刻被删除的旧压力公式。用目标 `resolveCompactSpec` 加 representative 模型矩阵（含 32k/48k/64k/128k 与高 reserved output）证明加载期/运行时边界；若某类模型必然红，写明支持边界或经用户确认再调参，不能靠 L1/snapshot 兜底 | P1 |
| 辅助模型与标题 | 标题/Timeline/翻译改用 `auxiliary-model`；退役配置会阻激活 | 本包无 translator/timeline/title-provider 覆盖；只读/写 `sessionTitle` 并做尾保底 | 不需要配置迁移；`sessionTitle` 服务签名未变。升级后核标题兜底与模型来源，业务上的默认提供方变化如实披露 | P1 |
| 会话搜索拆面 | 侧栏/搜索工具改 `ctx.sessionSearch`（`session-search-sqlite`）；旧 `session/search` 删除；`tool-session-query` 五个工具仍同名但 schema 改了（`availability`/`event_types`/`surfaces` 删除，新增 `fields`） | 本包仍用 `tool-session-query` + `session-query-sqlite` 的旧配置/README 注释，并声称它是检索索引；target `session-search-sqlite` 在 Web 默认是持久 cache + warmup，和本包旧 `:memory:` 无残留设计不同 | 不拼旧端点、不改用 `sessions.search`；把 `session-search-sqlite` 的 `indexPath` 钉为 `':memory:'`（全壳重述 Web 的 `warmup: true`，core 重述 base 的 `warmup: false`），保留不落持久检索副本的旧语义并让模型 search 工具可工作；`session-query-sqlite` 原配置继续给 exact/query 服务（只改注释/文档）；B 重录核五工具新 schema。新增该行后要过 `replace 行不得丢 config 键` 与 overlay 生成 | P1 |
| 团队默认 | UI 的 teamwork 开关会写 `agent-team.defaultEnabled`，新根会话继承 | 本包隐藏开关、Host 只对 Lead 自动 `setEnabled` | 不改 Host 策略；验证新根 Lead 仍自动开、非 Lead 不被误开；不写入全局默认 | P2 |
| CUA | 新坐标/默认系统输入/helper 预构建 | 本包用 `ui-cua.enabled: false` 关闭 CUA | 沿用关闭；目标该行与 config 键仍在，无需新动作 | 不适用 |
| 其他 Web/UI | transcript 宽度变量、scroll mark、`newFilePreview`、workspace UI 改名、新增 `conversation.hero.headline` HOC 等 | 无直接消费；自定义侧栏自管几何；Hero 品牌组合仍走现有 mark 槽 + 标题组补偿 | 不迁没必要迁的样式；`ui-code-viewer` 等新行保持默认；只在 client-ui 已知限制登记新槽与独立清理触发，不动品牌 UI；client-load 真浏览器回归观察 | P2 |
| 指南外客户端 slots/API | `SidebarSectionOwnerProps.collapsed`、`ui-sidebar-right` 的 controller 新 `retainView` 参数、`WorkspaceView.defaultEnvironmentId` 必填、settings/workspace 服务新增面 | 自定义 `ResearchSidebarShell`、右栏导航、preset-surface、两个 WorkspaceView 假件工厂、`assembled-client-boot.spec` 直接调 vendor controller | 壳给 `sidebar.workspaces` 补 `collapsed`，两个 props/WorkspaceView 工厂补字段，测试 controller 调用补 `retainView` stub，顺带把旧 workspaceFiles 假件形状换成新签名。其余由 `typecheck` 与真浏览器定位；只做行为兼容小改，不在本轮追新功能；不恢复 CSS 私有 hack 当补丁 | P2 |
| 持久化/SDK/MCP | 新 session 事件单向、旧进程拒读；`sdk-preset` 有新五预设、缺省 standard、未知 recorded preset 失败、更多 Host 行禁用/转入 preset；旧进程拒绝 v3 store 与含 `environment/change` 的 log | MCP 自举 `sdk-preset` + 6 个 preset/worker patch，独立于 Web bundle | 根 pin 后跑 MCP T0 与 T1–T3；在 T0/T1 断言 profile 仍为 base+sdk-app+sdk-preset、default 被 patch 成 lead、实际列出 5 角色+1 worker 共 6 个 preset/worker patch，未知/已删 preset 不再被接受；同步 bootstrap 的 7→6 注释。更新仍写 0.3.0 的基线注释/doctor 文案；不修改 MCP 协议。回滚备份必须含 sessions 与相关 store | P1 |

### 54 篇新指南的归类

- **本仓需要动作/决策（主线）**：`workflow-ralph-removal`、`client-commands`、`input-trigger`、
  `cordis-associate-colon`、`workspace-environment`、`workspace-client-environments`、
  `workspace-identity-by-id`、`explicit-hostid-workspace-files`、`compaction-basic-retain-keys`、
  `agent-loop-create`、`session-search-service`。
- **需要实机验证但无本仓特定代码改动**：`compaction-pressure-trigger`、
  `compaction-summary-output-room`、`auxiliary-models`、`credentials-required-at-startup`、
  `team-menu-default`、`session-search-remote-stream`、
  `pi-ai-1-10-model-catalog`、`pi-ai-1-11-model-catalog`、`subagent-results`、`subagent-fork-step`、
  `subagent-parent-options`、`agent-factory-start`、`agent-request-finish-event`、
  `session-persistence-fork-continuation`、`session-persistence-deletion-members`、
  `session-fork-origin-removed`、`session-fork-stored-cut`、`session-history-events`、
  `session-directory-readers`、`new-text-file-permissions`、`job-registry-detach`、
  `llm-type-map-declarations`（本包无 LLM map 声明，类型兼容由 compiler 复核）。
- **不适用（本包不挂该能力或已明确关闭）**：CUA 三篇
  （`cua-normalized-coordinates`、`cua-system-input-requests`、`cua-helper-build`）、
  `exec-host-allowed-hosts`、`exec-host-policy-rename`、`exec-host-workspaces`、`ssh-connect-timeout`、
  `tool-registry-selector`、`agent-carrier`、`forge-worktree-split`、`forge-service-domains`、
  `conversation-scroll-marks`、`new-file-preview-removal`、`transcript-width-variables`、
  `workspace-session-stop-session-ids`、`ptc-remove-execution-mode`、
  `cordis-event-options`、`cordis-std-timer`、`agent-testing-register`、`chat-session-stats`、
  `pi-image-dimensions`。
  其中“不适用”是按当前插件实际消费判定，不表示上游行为不存在；只要本包以后接该面就重审。

## 实施顺序

### 1. 身份、范围与依赖先正确

1. `vendor/dsh` checkout 官方 `dsh-v0.4.0-rc.2`，工作树零修改；保留官方 URL 与正源。
2. 同步四处身份：子模块指针、根 `AGENTS.md`、`checks/verify/gates/d-vendor.ts` 的 `PIN`、
   `checks/verify/context.ts` 的 `VENDOR_TAG`。
3. `engines.dsh` 与所有 DSH peer 改 `>=0.4.0-rc.2 <0.4.1-0`：与旧 `0.3.0-rc.4 <0.4.0-0`
   同一“覆盖本 minor 的 rc + final，不跨下一个 minor”口径；继续留 `<0.4.0-0` 会在目标直接失效。
   同步 live 文档与测试。
4. 根 `pnpm-workspace.yaml` 把 pi-ai override/patch 对齐目标 1.11.0；root install 后逐项检查
   pi 家族八个包都在 1.11.0，并补对应 `minimumReleaseAgeExclude`。对照目标新增的
   `extract-zip>yauzl` / `undici` major override 决定镜像（根闭包用到就必须同步）并记录。
   锁文件由 root install 重解析；之后进入 vendor 做 frozen install，避免双层安装把 vendor
   的依赖解析改坏。
5. 删除 8 个不复存在的 TS project refs；不加已被删除包的空壳。
6. 给测试 client 工程补 3 个目标存在且本轮直接消费的 refs（commands / input-trigger /
   util-workspace-path）；`typecheck` 全量是最终对账面。

### 2. 先拆掉已删除的 workflow 面

1. 从 pack bundle 与 `package.json` 删除 `research-wave` patch、`dsh-workflow-ptc`、
   `dsh-tool-workflow` 的 peer/meta/版本；pack 内 runtime/配置文件不再 import 删除包。
2. 删除 `research-wave` worker、`content/waves/lens-fanout.js`、`wave-execution` skill；
   从 Lead `allowedAgentPresets`、`research-planning` / `team-assembly` / `research-brief`、
    analyst persona、`content/templates/run/plan.md` 与通用 handbook 中删除脚本通道与 wave 路由。
   无 `research-wave` 时，`tool-subagent` 的默认仍是 `research-worker`。
3. 删除仅服务 workflow 的 Host 守卫（配方原文匹配、深度 2 拒绝、600s timeout 包装）；
   **保留**通用失败熔断、Team 边界、写路径守卫、沙箱升级守卫，以及历史读侧的
   `strategy-core` / `protocol-audit` workflow 分支。删除 `structured_output`（目标不再存在）
   的熔断逃生名，保留 `send_message`。不得把研究图的 waves 拓扑语言一起删掉。
4. 删除 wave probe 与 recipe/contract 专属测试，逐项修直接依赖：doctor 不再 rm
   `research-wave` patch；`gates-cases` 的 worker-unlisted 变异改咬现存 worker；
   `skill-parser-contract` 不再读 `wave-execution`；`smoke-contract` 名册去掉 wave probe；
   `shipped-surface` 的 worker/行数期望、`presets.spec` / `workers.spec` 的 allowlist、
   `bundle-composition` 的 `ui-workflow-run` 期望全部按目标重写。模型可见的
   `content/index.ts` 脚本/沙箱话术、`evidence-tool.ts` 与 `role-ownership.ts` 中的活动
   workflow 授权同时清零。旧会话仍可打开、看原始工具调用/结果与历史 `research-wave`
   子代理标签；没有专用 workflow run card，且已删 preset 的会话只能看不能续。本包自己拥有的
   历史呈现不能一并删：`apply.ts` 的 `spawn_teammate` toolview 注册、`tool-card.ts` 的
   research-wave/research-worker/W# 提示及对应 `research-tool-card` / `i18n` 测试保留；上游
   已删的 `workflow`/`ralph` 专属 toolview 无法由本包维持，旧事件落在通用 tool 行/原始记录。
   原脚本扇出的替代路径明确写入 `team-assembly` / `research-planning` 与手册：Lead 用原生
   `subagent` 并行派 N 个 `research-worker`（一 cell 一个，8 槽共享），各自写八字段证据卡，
   Lead 按文件事实核对并在 journal 记结果；不再声称存在无人值守脚本扇出或 typed per-cell
   receipt。此能力变化进 issue 与毕业 Note，不允许只删指令让模型无路可走。
5. `docs/contracts/{roles,presets,methodology-mapping}.md`、`architecture.md`、pack README/
   Known Limitations、生成目录与实验性 Note 同步；写清“脚本扇出因上游删除而退场，原生 teams 仍在”。
   活跃 ADR 也同批收口：`2026-11-10-wave-execution-lens-fanout` 被本次取代（迁移后按
   `archiving-a-note` 归档）；`worker-profiles`、`strategy-projection`、
   `runtime-compaction-anchor-and-hard-guards` 保留仍成立的部分并补“workflow 相关段已由
   `notes/implemented/process/2027-01-01-vendor-pin-bump-040rc2.md` 退场”；只在正文里把
   wave 当历史示例、并非当前决策的 Note 不改写。毕业 Note 是这条退场决定的现行 owner。
   同批还要修 `notes/rejected/architecture/2026-09-30-workflow-adoption` 的“受控内线轨已落地”
   状态与指向（主通道否决本身仍有效，受控内线因上游删除原语而退场）；其余只在举例中提
   wave/workflow 的活跃 Note 逐份判定，只有仍声称活动文件/测试/能力的路径才改。冻结归档不动。
6. 新计划/技能/模板的通道枚举收窄为 `team` / `spawn`，不再产出 `workflow` 或派发
   `research-wave`；但 `strategy-core` / `protocol-audit` 对历史 plan 的 workflow 识别与
   worker 对账继续保留，否则旧 bundle 会被迁移后的审计误判。`waves_max`、`W2.1` 等研究图
   拓扑语义保留，它们不等于被删的 workflow engine。旧子代理标签的历史显示可以保留，
   不把它当可执行能力。

#### 2.1 原生并行取证替换的最低同步面

- `presets/lead.patch.yml`：删除“脚本扇出选 research-wave”与 `allowedAgentPresets` 里的
  `research-wave`，换成“同质多 cell 时连续发起多个 `subagent`，每 cell 一个
  `research-worker`，收 completion notice 后由 Lead 核文件”；`presets/analyst.patch.yml`
  的 worker/工作流句同步。
- Lead 技能：`team-assembly` 删 workflow bullet，改成不占 Team 任务板、不 `wait_agent` 的
  并行 worker 组，并把容量公式从 team+worker+executor 改成实际共享的 8 槽；`research-planning`
  删“脚本层 / `## Wave 执行` / waves 报告”，保留证据节点与 owner role 语义；
  `references/plan-rewriting.md` 的“等 waves/<wave>.json”改为“等在飞 worker 完成并核卡”；
  `research-brief` 的通道枚举改为 `<team|spawn>`，删 `W<n>` 脚本授权。
- 模板与通用手册：`content/templates/run/plan.md`、`content/generic/evidence-and-lenses.md`、
  `content/generic/state-and-recovery.md` 清除脚本层、workflow 工具和旧通道示例。
- **删除 `content/waves/lens-fanout.js` 时不能丢掉 child prompt 里的隐性契约**：只做一个 cell、
  一卡一面/八字段、按 lens 与来源边界取证、用 `evidence_write_card`、不综合、不 ask、不递归、
  文件事实优先。这些要求至少保留进 Lead 可加载的 per-cell brief；`research-worker.patch.yml`
  已有“一个 cell、不组队、不递归”的部分保持即可。

> **退场理由**：上游删除的是实现与工具，不是留下一个兼容 shim。若自己实现
> `ctx.subagents.startActivation({ delivery: 'caller' })` 调度器，等于在本轮新造产品编排层，
> 要重新设计预算、取消、事件与真模型验收，不能与“先保挂载”的迁移同优先级。故本轮不做，
> 在读侧的旧记录不删除；若用户要保留同质脚本扇出，另开 issue 以 subagent activation 为目标重做。

### 3. 客户端接口适配

1. `research-commands.ts` 改从 `@deepseek-ai/dsh-client-commands/client` 引入
   `SelectOption` 与 `commandUi` 类型声明；`research-triggers.tsx` 从
   `@deepseek-ai/dsh-client-input-trigger/client` 引入 `InputTriggerCandidate` / `InputTriggerSource`。
2. 两个新包进入 pack `devDependencies`；`dsh.client.inject` 用
   `@deepseek-ai/dsh-client-commands` / `@deepseek-ai/dsh-client-input-trigger` 替换旧的两个
   UI 类型源。它们是 type-only import，**不加 peer**——否则 `pack-deps` 的反向“死 peer”判据会红，
   且现有旧 UI 包正是不在 peer 的先例；源码与测试都不再直接引用旧 UI 包后，从 pack devDeps
   一并移除它们。目标标准 web-app 已自带
   `client-commands → ui-commands`、`client-input-trigger → ui-input-trigger` 两对行，
   所以不往根 patch 增删这些行。
3. 代码、测试 provide 与合同文字里的 `remote.session` / `remote.workspaceFiles` /
   `remote.commands` / `remote.settings` 改为冒号键。
4. 两份命令/触发单测（`research-commands-shortcuts.spec.ts` 等）的类型导入也换新包。
   保持纯历史渲染用的 research-wave 名字不删；只删活动注册。

### 4. Workspace 与文件读面

1. `startup/boot.ts` 的类型从 `Workspace.path` 改为
   `defaultEnvironmentId` + `workspaceRegistry.environments.mainDirectory(...)`；
   规范化主目录后继续用 `workspaceId` 建/恢复 Lead 会话。测试 stub、README 与运行态说明同步。
2. 同一处补上 workspace 身份，不能只用路径：`settings.ts` 增加可选 `workspaceId`（保持
   `schemaVersion` 2；旧文件缺字段仍可读，旧进程忽略新增字段仍可回滚）。启动时若没有显式
   `DEEP_RESEARCH_WORKSPACE` env，先读 settings 的 id 并 `registry.get`；找到且其默认环境
   主目录可用时以该 workspace 为准（用户改过主目录也可正确恢复），失效/缺失才走原有路径
   解析与 `registry.create(path,title)`。显式 env 覆盖仍以 env 为准，并遵守 BUG-802 不覆写
   用户持久设置。成功启动后写回 `workspaceId + workspace + sessionId`。补测试：旧 settings
   无 id 的首升、同目录两个 workspace 时保存 id 命中正确的那个、env 临时覆盖不改写、
   saved id 被删/主目录改动、被删目录但 id 仍能恢复。`registry.create(path)` 在同目录已有
   workspace 时会返回注册顺序第一个且不保证改标题；这是上游语义，不伪造第五个创建入口。
3. 客户端成员判断也改身份：`ensureProductWorkspace` 不再用 cwd 是否匹配某条路径决定要不要
   切产品会话，改看当前 sessionId 是否已在目标/任意 `WorkspaceView.sessionIds`；`startResearch`
   先取活动会话成员关系里的真实 `workspaceId`，再退回保存 id/唯一标题，不按 path 取
   `find(...)` 的第一个。研究侧栏仍以目录为选择单位（研究档案本来就按目录落盘），同目录多
   workspace 在自定义研究侧栏不拆成两条换选项；这是产品约束，写入 `client-ui.md` 的已知
   限制，输入给创建会话的 id 不得退化成“第一个路径匹配”。
4. `createWorkspaceFiles` 与 `browserRunSource` 的所有 `list/read/readBytes/stat` 调用改为
   传入 `{ path }`。在一个适配点把相对路径解析成绝对路径：
   - **每次请求**取根：优先用目标 `@deepseek-ai/dsh-util-workspace-path` 的
     `listedWorkingDirectory`（读取投影 `workingDirectory`，回退原始 `cwd`）。目标
     `workspace-files` 的 `sessionRootOf` 对活会话正是用当前工作目录作授权根，冷会话也优先投影，
     所以这不是随意选根，而是与宿主的旧/新语义一致；不能只缓存一次根，会话 `cd` 后会失配；
   - 无 Session 行时回退到 `workspaceOf(sessionId)?.path`；
   - 仍拿不到绝对根或以相对路径剩余，就 fail-loud，不把 RPC 错误伪装成空目录。
5. 新增 `@deepseek-ai/dsh-util-workspace-path` 的 devDep + optional peer，并在
   `tsdown.config.ts` 的 client `deps.alwaysBundle` 中内联；它是运行时 import，若不内联会留成
   浏览器答不了的 `require`。同步在 `HOST_ROW_PEERS` 添理由（同 `dsh-util-text-search` 的既有形态），
   不放 `dsh.client.inject`（它不是浏览器模块表包）。所有 fake `WorkspaceFilesLike` 改为断言
   `(sessionId, {path}, ...)`，并加正/负例：相对路径拼根、绝对路径直通、无根显式失败、
   `readBytes` 新 options、带 `workingDirectory` 的会话行优先、同会话切目录后下一次请求换根。
   直接受影响的假件/断言：`workspace-files.spec.ts` 的 remote 助手与多个 per-test 假件、
   `run-source-browser.spec.ts` 的 `wire()`/calls、`remote-stream-cockpit.spec.ts` 的三个
   unary handler、`browser-plugin.spec.ts` 的 `workspaceFiles/read` 旧签名与 binding 假件、
   `assembled-client-boot.spec.ts` 的旧 `{content,truncated}` 响应、
   `dsh-client-bench-helpers.ts` 的默认 unary 值与 dotted provide；Node 侧
   `checks/lib/gates/run-source-node.ts` 是本地 FS RunSource，不经 remote，不需要改。
6. Client `workspaces.list` 的 `WorkspaceView.path` 仍存在，用作显示与文件根；两份
   `WorkspaceView` 假件工厂补必填 `defaultEnvironmentId`，`WorkspaceSnapshot` 不变。
   `environments` 只属于 `WorkspaceBaseline`，不要加到 `WorkspaceView`（会成为 excess
   property）；现存夹具没有构造 `WorkspaceBaseline`。本包
   自定义壳给 `sidebar.workspaces` 的 owner props 补 `collapsed`，对应工厂也补；测试里直接
   调目标 `createSidebarRightController` 的补新第 4 参数 `retainView` stub。这些都是编译与
   真浏览器行为回归，不按指南漏项。
7. `workspaceFiles` 的 `hostId` 新面本轮不扩成 remote exec-host 支持：目标确实能从 open
   Session binding 的 `workingDirectoryHost` 投影读到 hostId（列表行没有），但本包的
   `finalAddressOf` / `evidenceAddressOf` 在解析时还会截断/丢弃 query，右栏 tab、
   ContextMenu target 和所有读盘路径也都没有远端面；
   只把 hostId 塞进 RPC 会得到半支持。继续只发本地请求，remote-only Session 显式失败并写
   Known Limitations，不静默错读本机同名路径。若要做远端，另开 issue 连同文件地址/host
   身份一起设计。
8. 清理/首启辅助面同步 v3：`runtime-clean-core` 的悬空工作区裁剪改为按环境主目录解析，
   无法解析 fail-closed 不删；v3 的 sessionId 归属不再靠 workspace.path 猜 group，改为全局
   会话存在性检查（扫所有 group，只删确实不存在的 id，不能列举时也 fail-closed）。
   对未知 `unit.version`、缺 `defaultEnvironmentId`/environments、坏资源记录一律保持不删；
   `product-boot.entry`、`lifecycle.entry` 与
   `tests/pack/startup` / `makeWorkspaceStub` 全部按 v3 shape 改，并保留 v2 记录可读的测试。
   **在 destructive prune 前必须有 v3/v2/未知版本 fixture 测试和 dry-run 证据**。
9. 回滚备份边界扩大到整个相关 DSH_HOME 状态：至少 `storages/workspace.json`、
   `schedule.json` 与 `sessions/`（若域走 SQLite 则备份对应数据库）。目标版 workspace Session
   首回合会写 `environment/change`，旧进程会拒绝含该事件的日志；只恢复 workspace/schedule
   会让旧版打不开这些会话。升级演练必须先让一个 workspace Session 过一回合再验证这一点。

### 5. 其余机械面

- 删除 `cordis.patch.yml` 的 `ui-workflow-run` 禁用行与组合测试条目，保留其余 41 个。
- 两份补丁增加 `session-search-sqlite` 覆盖：一律 `indexPath: ':memory:'`；全壳同时重述 Web
  的 `warmup: true`、core 同时重述 base 的 `warmup: false`（base 行显式 config 含 `warmup`，
  replace 整块换 config 时必须重述）。不覆盖 `indexPath` 时 Web 会把可搜索会话文本持久写进
  cache，偏离本包原先 `session-query-sqlite: ':memory:'` 的数据面承诺；保留 Web 的 warmup
  则避免第一次 tool 查询只拿到未建完索引的部分结果。同步 README 与注释：模型面的
  `session_search` / `session_event_search` 走新 `sessionSearch`，`session-query-sqlite`
  继续服务 exact/query 路径；B 重录会暴露五工具新 schema，不把 schema 漂移当回归去“修”掉。
- 给各 `compaction-basic` 覆盖加 `retainTail: true`，保留旧“尾部原消息”压缩形态。
- 对 compaction 目标配置做模型矩阵直测：用目标 `resolveCompactSpec` 试 32k/48k/64k/128k
  窗口及高 reserved output，明确哪些模型在本仓 `thresholdRatio: 0.6` 下会在运行时抛
  `TargetPressureConfigError`。这是支持的模型边界，不能靠 DeepSeek 大窗口 L1 假绿；
  若需要改阈值/头寸，先经用户确认行为变化。
- smoke `stream-fault` 用 `ctx.agents.create()` + handle 释放；`AgentRegistry` 只作为挂载服务保留。
- MCP 自举的 T0/T1 增加目标 sdk-preset 断言：profile bundles 仍为 base+sdk-app+sdk-preset；
  `--patch` 顺序先 core，再实际列出的 6 个 preset/worker patch，再 overlay；registry default
  被覆盖为 `lead`；尝试会话记录的未知/已删 preset 必须失败。`bootstrap.ts` 的“7 个 patch”
  注释与 doctor 仍写 0.3.0-rc.4 的基线文案同步更新，MCP 协议不动。
- `checks/smoke/registry.json` 对 client-load 的 `uniqueClaim` 不能继续声称已有
  `/research-defaults` 往返而入口里没有交互断言；补上 `/lens`（真实菜单选中并进入草稿）与
  `@` 证据/计划候选后，按实际覆盖面更新该文字，并同时断言 command 的本地化候选过滤
  （例如 `/研究` 能落到研究侧命令），防止 `commandUi.candidates` 反射补丁静默空转。
- 清理 live 0.3.0-rc.4 版本串（README/合同/pack 清单/MCP bootstrap 注释与 doctor 输出/
  pnpm-workspace 注释/测试）；历史 Note、归档、快照旧 note 不改写为当前事实，必要时由新 Note 指向。
  根/pack AGENTS 与 README 的“2 worker/13 行”等当前事实改成仅 `research-worker`；
  历史 Note 里的清单不追改。
- `pnpm-workspace.yaml` 仍保持双层安装对齐，不把"升级 vendor"包装成"去掉根 overrides"。
- 活跃 Note 的退场与取代与本 diff 同落；迁移后若研究题与 issue 已无活跃消费者，按 backlog
  默认闭环归档，并同步活跃目录索引。
- `docs/reference/*.generated.md` 由 `pnpm docs:gen` 刷新；`tools/record/research.overlay.yml`
  由 `node tools/record/render-overlay.ts` 刷新，不手改生成物。
- root/pack/mcp 三处版本按 release 合同从 0.5.3 升 0.5.4；`_dist/` 由 export-dist 重导出。
  本地 annotated tag 只在最终发版步骤由发版 owner 决定，不在迁移中移动历史 tag。

## 证据矩阵

| 层 | 要跑什么 | 证什么 |
|---|---|---|
| 构建 | `bash tools/build/vendor-build.sh --clean`、`pnpm install`、`pnpm build` | 目标 pin 产物可用；pi-ai/依赖/新 TS 引用闭合；无旧 dist 残留 |
| L0 | `pnpm verify`、`pnpm test`、`pnpm typecheck`、`pnpm lint:type-aware`、`pnpm lint`、`pnpm dup`、`pnpm docs:check`、`pnpm release:check` | 身份、范围、生成物、契约测试、静态质量全绿 |
| L1 | `DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts` + `tests/pack/contract/subagent-team-orchestration.spec.ts` 改为从 `presets/lead.patch.yml` 的 `tool-subagent` 行取真实 allowlist 并注册真实角色 id | 5 角色 + 1 worker 真挂载，无 workflow/computer-use 泄漏；实际 Lead 配置可解析并启动 `research-worker`，allowlist 外的 `method-editor` 被拒，wave 已不在角色/worker 清单。scripted provider 的 capabilities 删去目标已移除的 `outputSchema`。`preset.e2e` 只把各 preset 作为根会话创建，现存 cwd-only 会话只能证明角色挂载/工具链，不得拿来证明 workspace 成员或真实委派；子代理路由由上面的真实 allowlist 契约补足 |
| L2 | `release.entry --install-only`、`lifecycle.entry`、`product-boot.entry`、`pack.e2e`、`runtime-clean` v2/v3/未知版本单测与 dry-run | 干净 profile 安装、首启、卸载与更新无残留；product-boot 的 v2 fixture 在目标启动后 file 升 v3、原 workspaceId/title/order/resource 路径保留、pack 建的 Lead 会话进入该 workspace 的 sessionIds、没有重复 workspace；清理器遇未知版本/无法解析环境时保持不删。无 0.4 行落空；发布依赖闭包与 tarball 形状不变 |
| 升级/回滚演练 | 用旧 0.5.3 profile + v2 store 在隔离 home 原地升级到当前包；让一个 workspace Session 过一回合；再停进程、恢复包含 stores 与 sessions 的整份备份到隔离旧版环境 | 覆盖“从旧版本升上来”而不只是 clean install。旧版必须能开插件与 Lead；只恢复 workspace/schedule 会因 `environment/change` 打不开升级后会话，演练要实证备份边界。此项作为 issue 的一次性手动验收，不新增常驻双 pin CI |
| 浏览器 | `client-load.entry --seed tests/fixtures/client-load-home --port 3109`，并补 `/` 菜单与 `@` 证据/计划候选的真实交互断言 | 真 Chromium 零 pageerror/console.error/非预期 HTTP；用目标 composer 的 `[data-composer-input]` 与 `getByRole('listbox', { name: 'Trigger suggestions' })` 真实输入 `/lens` 并从菜单选中，又用 `/研究` 咬本地化过滤；在已绑定 `drt_unsc-p5-members` 的会话输入 `@` 断言“研究证据卡/研究计划节点”分区及至少一个 `evidence/*` 候选。夹具没有 workspace.json，目标需先按历史 cwd 分组；显式 `workspace/create` 后断言两条种子会话仍在该 workspace 的 sessionIds，不只凭创建成功。夹具已有 `evidence/` 与 `plan.md`；`workspaceFiles` 新签名在最终稿/方法库读盘路径可用 |
| MCP | `pnpm test:mcp`、`node checks/smoke/mcp-contract.entry.ts --suite=all` | 独立 sdk-preset 通道未被 pack 退场与 pin 改坏。T0/T1 实证 preset/worker patch 列表=6（core+6+overlay 的 `--patch` 总数=8）、default patched to lead、未知 preset 拒绝；更新 bootstrap 7→6 注释与 doctor 版本串，不改 MCP wire |
| 事件层 | 先 `snapshot-replay --read-only --layers a,b`，B 漂移后按 bumping skill 真模型重录五个 research-face 角色并更身份；再回放 A/B | 上游请求头/技能目录/工具表变化被真实记录，不削判据 |
| 真模型 | `l4-lite.e2e.ts` | 全角色真实交付链；凭据已确认存在，未跑必须写明具体阻断而非算通过。该入口当前有 cwd-only 建会话段，若其 claim 涉及产品 workspace 归属，需把那段改为显式 workspaceId；否则只能引用它证明模型/交付链，不能补上 v3 身份证据 |

隔离纪律：一律用 `DSH_DEV_HOME` / `DSH_RUN_STATE_DIR` / 独立端口，不改正在 3080 服务本轮会话的
`runtime/harness-home`；profile 漂移由 `run-driver` 重建，不手改镜像；任何 `approval: never`
或 `danger-full-access` 都不作为消弹手段。

快照录制身份纪律：`codeAnchor` 必须是被装配进请求的本仓 commit，不是录制时的脏工作树
假签名。模型可见的 pack 改动先形成一个本地 commit（不发布、不推远端），再以该 commit 录五角色并
把 `source.codeAnchor` 填成它；全部证据、Note 与归档随后以另一提交收口。若最终不能做这一步提交，
只能如实标未录，不能沿用旧 `18a69e19…` 冒充当前 pack。

## 验收标准

1. 官方目标 tag 与 clean submodule；pin/tag/engines/peer/README/生成物一致，范围覆盖
   `0.4.0-rc.2` 且不接纳已被上游删掉的下界。
2. 目标 bundle 的全部本包 patch id 存在；没有 workflow 包/行/配方/守卫/策略枚举的活动引用；
   `research-wave` 明示退场并用 Lead→N 个 `research-worker` 的原生并行派发替代，5 角色与
   `research-worker` 全部挂载；模型搜索五工具按新 schema 重录，`session-search-sqlite`
   的内存索引覆盖落地且无持久检索副本。新计划/技能不再产出 workflow；历史 plan 的
   `strategy-core`/`protocol-audit` 仍能解释。旧研究图 `W`/waves 拓扑不被误删。
3. 客户端新服务包与冒号键声明齐全；`WorkspaceFiles` 所有调用使用绝对 `WorkspaceLocation`，
   Workspace v3 启动路径可创建/恢复 Lead；保存的 `workspaceId` 能在同目录多 workspace
   场景恢复正确归属，只给 cwd 的会话不再被当作已入 workspace；runtime-clean/product-boot
   不把 v3 误当悬空，未知版本时只保留不删。相关回归、负例、v2→v3 原地升级与包含 sessions
   的隔离回滚演练、L1/client-load 真交互证明齐。
4. 根/vendor 构建、typecheck、L0 全绿；生成物、docs:check、release:check 无漂移。
5. L1/L2/client-load 实跑通过；快照 B 按 bumping skill 真模型重录 5 角色并更新身份后 A/B 回放绿；
   L4-lite 真模型实跑通过；MCP T0/T1–T3 的 sdk-preset 新语义断言通过。任何受环境阻断的
   未跑项与理由单列，不能以“未跑”换“全档通过”。
6. 毕业 Note 记全 54 篇指南/破坏面/未跑项；issue 归档、research 定性归档、旧活跃 Note 的
   当前结论更新；写清旧 workflow 会话可看不可续、研究侧栏同目录多 workspace 限制、remote
   exec-host 本轮不做，以及 compaction 模型边界；版本升 0.5.4 并重导 `_dist`。

## 风险与回滚

- **最高风险 = 误以为只改版本就能跑**：workflow 包删除会让 bundle patch 直接加载失败，
  WorkspaceFiles 签名会让终稿/方法库读盘 404 或报错。先删/改硬断点，再谈快照。
- **workspace v3 是单向存储**：首次在目标 release 启动后 `workspace.json` 升 v3，旧 release
  拒绝新文件；Session 新事件（workspace Session 首回合的 `environment/change`）也旧进程拒读。
  验证用隔离 home，保留备份；不要把默认用户在用的 3080 通道当迁移试验场。回滚需要停进程后
  恢复旧 runtime 与**整份相关状态备份**（workspace/schedule 等 store + sessions/；SQLite 域则
  数据库）。只恢复 store 不恢复 log，旧版仍打不开升级后走了一回合的会话。
- **只按路径识别工作区会错**：v3 同目录可多 workspace，`create(path)` 返回第一个，
  `session/create` 只给 cwd 不归入 workspace。启动/新建会话若继续用 path 反查，会把 Lead
  建到错误 workspace 或丢失上次会话归属。持久化 `workspaceId` 并让成员判断读 `sessionIds`
  是迁移的一部分，不是可选增强；研究侧栏没有按同目录多 workspace 拆条目，明确写限制。
- **清理器误删**：`runtime-clean-core` 把 `.path` 当作 v2 唯一路径；v3 workspace 记录没有该字段，
  不修就会在 `--prune-home --yes` 时把所有正常 workspace 记成 dangling 整条裁掉。该项必须在
  第一次运行清理器前修好并用 v3 fixture 证明“未知版本/无解析能力时只保留不删”，不能在迁移后
  留作跟进。会话日志本身不走这条裁剪，丢的是 workspace 登记/归属，但恢复并不保证无损。
- **快照 B 必然漂移**（工具/技能/头部与 compaction 文本），不能只改 snapshot 身份或削层凑绿；
  需要真模型重录五个角色。若环境无法跑，降到“未跑”记录并阻断“全档通过”表述。
- **能力退场是可观察变化**：旧 bundle/计划里的 `workflow` 与 `research-wave` 将不可再用；
  新 run 不再接受该通道。历史会话的日志/工具调用仍可打开查看，但旧 preset 已不在目标 roster，
  不能承诺续写；已删除的 workflow run card 也不复活。旧 plan 的读侧审计仍能识别，避免把历史
  记录误判为损坏。该取舍记录在毕业 Note，业务验收归用户。
- **依赖闭包是静态通过率的隐藏雷**：若只更新 vendor 而不同步根 pi-ai override/patch 和
  pi 家族版本/豁免，类型检查可能全绿而实际运行拿到错版本；必须 clean build + 真实加载。

## 明确不做

- 不修改 `vendor/dsh` 源码，不造 fork/私补丁，不追 `0.4.1-alpha.1`。
- 不把本机 8 个全局第三方插件的升版计划搬进本仓；那条线归 `_misc` 手册。
- 不在本轮实现新的脚本 wave 引擎、不切换辅助模型提供者、不迁移到新会话搜索、不重整 UI。
- 不为 remote exec-host 半接 hostId；不重做自定义研究侧栏以区分同目录多个 workspace；不在
  本轮恢复已删除的 workflow run card。
- 不删除历史会话的可读性，也不改写冻结 Note；只更新活跃合同与当前结论。54 篇里判为“验证”
  或“不适用”的不做无收益迁移，但实机/编译红点仍按证据修，不拿分类账当免修券。
