# Agent Note: vendor/dsh 升 0.4.0-rc.2：插件先保挂载的兼容迁移

Status: implemented

## Problem

2027-01-01 用户明确授权把 `vendor/dsh` 从官方 `dsh-v0.3.0-rc.4` 升到官方
`dsh-v0.4.0-rc.2`，第一优先级是 deep-research-pack 在新 pin 上仍能安装、挂载并完成研究。
目标版本删除了 workflow/Ralph 整族、workflow run card 与 `research-wave` worker；把
`ctx.commandUi` 移到 `client-commands`、`inputTriggers` 移到 `client-input-trigger`，客户端
Cordis 关联键由 `.` 改为 `:`；把 Workspace 存储升到 v3，只有 `workspaceId` 识别归属，
WorkspaceFiles 六组 RPC 改为 `(sessionId, { path, hostId? }, ...)` 且路径必须绝对；还把
compaction 旧尾保留默认改成 checkpoint 引用、把 session 搜索拆成独立服务、调整
`sdk-preset` 的组合与默认 preset 语义。旧包若只改 pin 或只删几个 workflow 测试，会在
bundle 行、客户端类型、Workspace 身份与文件读面直接失效。

回滚边界也比旧轮更硬：升级后的 Workspace Session 首回合会写入旧版拒收的
`environment/change` 事件，因此备份与回滚必须同时覆盖相关 stores 与 `sessions/`，只恢复
`workspace.json` 不足以回到旧版。升级验证只在隔离 home 进行，不打断正在服务 3080 的
`runtime/harness-home`。

## Decision

### 1. 身份、范围与依赖

- `vendor/dsh` checkout 官方 GitHub tag `dsh-v0.4.0-rc.2`，commit
  `29eacede0b60be1d4943f53ab40854d55a207ffd`；submodule 工作树零修改。pin 身份同 diff 落在
  `AGENTS.md`、`checks/verify/context.ts`、`checks/verify/gates/d-vendor.ts` 与 pack 的
  `engines.dsh`，人类副本与生成物同步。
- 版本范围统一为 `>=0.4.0-rc.2 <0.4.1-0`；pack 的 DSH peer 全部改到该范围，新增
  `@deepseek-ai/dsh-session-search-sqlite` optional peer/meta。删除 `dsh-tool-workflow`、
  `dsh-workflow-ptc` 及其包清单引用。
- 根 `pnpm-workspace.yaml` 把 pi 家族八个包与 pi-ai override/patch 对齐 1.11.0，并补
  `minimumReleaseAgeExclude`；对照实际闭包镜像 `extract-zip>yauzl` 与 `undici@^6/^7/^8` 安全
  覆盖。根 install、vendor frozen install、`bash tools/build/vendor-build.sh --clean` 与
  `pnpm build` 均须通过。`pnpm peers check` 仍有 `openai` 要 `undici ^6` 而根锁安装
  `undici 8.12.4` 的告警，属于目标锁同样存在的 peer 张力，本轮不通过降级安全覆盖来消音。
- root/pack/mcp 版本从 0.5.3 升到 0.5.4；`_dist` 由 `export-dist` 重导出，不发布 npm、不 push、
  不打 tag。

### 2. workflow 活动面退场

- 删除 `workers/research-wave.patch.yml`、`workers/skills/wave-execution/SKILL.md`、
  `content/waves/lens-fanout.js`、`probes/behavior/wave-execution-probe.ts`、
  `tests/pack/contract/wave-contract.spec.ts` 与 `wave-recipes.spec.ts`；从 Lead/Scout/Analyst
  allowlist、persona、skills、plan 模板、evidence 工具说明与 guards 中移除活动 workflow 路由、
  固定配方、`DEFAULT_WORKFLOW_TIMEOUT_MS` 与超时包装。
- 同质 cell 改由 Lead 用原生 `subagent(agent_preset=research-worker)` 一 cell 一个并行派发，
  worker 只做指定 cell、写八字段证据卡，Lead 按文件事实逐卡对账。**没有 typed per-cell
  receipt，也没有单 executor 对账**；历史会话可读，记录已删除 preset 的旧会话不可续。
- 保留历史读侧：`checks/lib/gates/strategy-core.ts` 与 `protocol-audit-core.ts` 仍能解释旧 plan
  的 workflow 通道与 Wave 拓扑；`tool-card.ts` 仍可被动显示历史 `research-wave` 标签。它们不再
  作为活动通道，也不承诺恢复已删的 workflow run card。

### 3. 客户端、命令与触发

- `dsh.client.inject` 的 `remote.session` 等键改为 `remote:session`；类型 import 迁到
  `@deepseek-ai/dsh-client-commands/client` 与 `@deepseek-ai/dsh-client-input-trigger/client`；
  devDeps 改包名；`@deepseek-ai/dsh-util-workspace-path` 作为 optional peer 并在 tsdown client
  bundle 中内联。
- 补 `SidebarSectionOwnerProps.collapsed`、`WorkspaceView.defaultEnvironmentId`、右栏 controller
  参数与 `sessionIds` 成员判断；命令与触发 provider 的测试 fake 同步新形状。
- `settings.agentPreset` 兜底字典覆盖 DSH 0.4 的五个出厂 preset（`standard`/`chat`/`ptc`/
  `minimal`/`cordis`，中英各 10 条）。Hero 仍用 `conversation.hero.brand.mark` 与 keyed CSS
  隐藏原生 `.titleGroup`：0.4 只新增 `conversation.hero.headline`，`previewBadge` 仍在
  titleGroup 内，直接迁过去会留下原生徽标并拆散布局；0.4 的 headline 槽位现在嵌在
  titleGroup 内，因此隐藏规则从“排除含 data-slot 的兄弟”收窄为“排除自身是槽位锚点的
  兄弟”，避免把整个 titleGroup 漏掉。`ContextMeter` 的补偿同理保留，重议条件已写入
  [client-ui.md](../../../docs/contracts/client-ui.md)。

### 4. Workspace v3 身份

- `ProductSettings`/`SettingsPatch` 增可选 `workspaceId`，schema 仍为 2，旧 settings 可读；
  boot 优先 `registry.get(savedWorkspaceId)`，主目录用
  `registry.environments.mainDirectory(defaultEnvironmentId)`，失效才路径回退；写入
  `workspaceId + workspace + sessionId`，新建会话传真实 `workspaceId`。
- 客户端成员判断改读 `WorkspaceView.sessionIds`；`startResearch` 优先活动会话的真实
  `workspaceId`。研究侧栏仍以目录作为选择单位，同目录多个上游 workspace 不拆成两个换选项，
  这一限制写入 [client-ui.md](../../../docs/contracts/client-ui.md)。
- `runtime-clean-core` 支持 v2/v3；未知版本、缺表、缺环境、坏 `sessionIds` 一律 `deferred`
  并原样保留（fail-closed）；v3 读 `defaultEnvironmentId → environments[].resources[0].path`；
  无法完整枚举 session 时不按 workspace 路径猜 projectKey，避免误删。
- `product-boot.entry` 的旧 fixture 改为先写 v2 `workspace.json` 与无 id settings，再验证
  原地升 v3 后保留 id/title/order/资源路径、Lead 归入该 workspace、无重复记录。

### 5. WorkspaceFiles 与读盘

- `createWorkspaceFiles(remote, rootOf)` 每次请求解析绝对 location；`browserRunSource` 同样按
  请求解析 root。无根、相对路径、越界明确失败，不落回本机同名路径。
- 本包自建 `dsh-resource://` 文件地址、右栏 tab 与读盘适配未接入 `hostId`；remote exec-host
  本轮只支持本地 WorkspaceFiles，remote-only 会话显式失败。该边界写入包 README 与
  [client-ui.md](../../../docs/contracts/client-ui.md) 的已知限制，不伪装成远端支持。

### 6. 搜索、compaction 与 MCP

- 两份补丁把 `session-search-sqlite` 钉成内存索引（`:memory:`），Web 保持 `warmup: true`，
  core 设 `warmup: false`；对应 peer/meta 与生成物同步。
- 六个现行 preset/worker 的 `compaction-basic` 全部显式 `thresholdRatio: 0.6` +
  `retainTail: true`，保留旧尾形态；0.4 的压力默认头寸从 65536 降到 32768 并新增小窗口/高
  输出模型的 `TargetPressureConfigError`。支持边界用目标 `resolveCompactSpec`/配置校验做
  representative 模型矩阵，结果见 Verification；真实长程溢出与摘要质量仍归真模型长跑，不用
  静态矩阵冒充。
- MCP 自举继续以 `--patch` 把 `sdk-preset` 的默认 preset 覆盖为 `lead`，叠加 6 个
  preset/worker patch；目标 `sdk-preset` 的五个内置 preset 与未知 preset 拒绝行为由 MCP
  T0–T3/contract 冒烟复核。`packages/deep-research-pack` 的 42 个当前 patch id 只删除目标已
  不存在的 `ui-workflow-run`，其余保留，启动时零 `entry "…" not found`。

## Alternatives considered

- **自写 workflow 替代引擎/调度器**：会变成新产品编排与真模型验收，超出兼容迁移；另开票。
- **只改 pin/engines 或只删几个 workflow 测试**：bundle 行、Workspace v3、WorkspaceFiles RPC
  与客户端类型会直接挂，不能满足“插件先保挂载”。
- **把未知 Workspace storage 版本当空或删记录**：升级后可能静默清掉用户 workspace，不可接受；
  采用 fail-closed 的 `deferred` 保留。
- **只给 WorkspaceFiles 传本地 path、不给 hostId 但宣称支持远端**：文件地址/右栏也未升级，
  会得到半支持；本轮只支持本地并显式失败。
- **同目录多 workspace 在自定义研究侧栏拆成两个换选项**：超出本轮迁移，保留目录选择单位并
  写入 Known Limitations。
- **迁到 `conversation.hero.headline` 并删除现有 CSS 补偿**：0.4 的 headline 槽不替换
  `previewBadge`，会破坏已交付的 Hero 布局；保留补偿并记录重议条件。

## Consequences

- **破坏面**：workflow/Ralph、`research-wave`、`wave-execution`、固定配方与专属 guard/probe
  退场；同质 cell 失去 typed receipt/单 executor 对账；旧会话可读但已删 preset 不能续；
  同目录多 workspace 不在研究侧栏拆分；remote exec-host 文件读不支持；Hero/ContextMeter 仍
  依赖私有 CSS 补偿；回滚必须恢复 stores + sessions。
- **身份与数据安全**：Workspace v3 单向升级，旧 settings 首升补 `workspaceId`；未知 storage
  版本不删除；旧 v2 fixture 原地升级验证保留用户身份。产品设置仍只存 `depth`/`output`/
  `source`，方法默认仍在方法库。
- **环境与制品**：所有 Host/冒烟使用隔离 home/端口，未读取或打印凭据；`_dist` 重导出 0.5.4
  但未发布 npm；`pnpm peers check` 的 `undici` 告警保留并记录，不用降级安全覆盖消音。
- **未跑/阻断**：真模型快照重录、L4-lite 与旧版回滚演练按实际执行结果在 Verification 中逐项
  标注，不用静态绿替代。若环境阻断，业务验收仍归用户。
- **现行 owner**：workflow 退场的现行理由住本篇；旧活跃 Note 已按事实更新或归档，冻结层不
  改写。逐源重审与 54 篇指南处置见下节。

## 逐源重审与 54 篇指南处置

按 `bumping-vendor-pin` §3 重读本仓赖以立论的 vendor 源。0.3.0-rc.4 → 0.4.0-rc.2 的关键
变化是：根 `AGENTS.md` 在 fail-loud 条新增“released version 接受过的值按效果分类”（G.9）；
`docs/architecture.md` 更新 agent-loop 创建/销毁与 fork 语义；`packages/README.md` 删除
workflow 组并新增 `session-search/`；`docs/core-guidelines/` 新增 G.9 与 F.2；其余被本仓
立论的根 `docs/AGENTS.md`、`docs/testing.md`、`.agents/notes`、`.agents/skills`、
`packages/AGENTS.md`、`snapshots/AGENTS.md` 在本跨度未改。三态结论无整行翻转；矩阵更新了
core-guidelines 行，记录 G.9 落在 Workspace v2/v3/未知版本分流与旧 settings 首升补 id，
F.2 复核本包 CSS 补偿仍用局部 keyed selector、本轮零新增全局 `:has()`。外部语料中自钉旧
DSH 版本的条目已在 [external.md](../../../docs/reference/external.md) 标为待按现 pin 复核。
完整重审清单与命中见 [discipline-matrix.md](../../../docs/reference/discipline-matrix.md)。

**54 篇净新增指南逐篇处置（11 篇需动作 / 22 篇实机复核 / 21 篇不适用）：**

- **需动作（11）**：`workflow-ralph-removal`、`client-commands`、`input-trigger`、
  `cordis-associate-colon`、`workspace-environment`、`workspace-client-environments`、
  `workspace-identity-by-id`、`explicit-hostid-workspace-files`、`compaction-basic-retain-keys`、
  `agent-loop-create`、`session-search-service`。处置 = 删除活动 workflow 面、迁客户端包与
  冒号键、Workspace v3/文件签名/清理器适配、补 retainTail 与搜索服务；逐项证据见本文
  Verification。
- **实机复核但无本仓特定代码改动（22）**：`compaction-pressure-trigger`、
  `compaction-summary-output-room`、`auxiliary-models`、`credentials-required-at-startup`、
  `team-menu-default`、`session-search-remote-stream`、`pi-ai-1-10-model-catalog`、
  `pi-ai-1-11-model-catalog`、`subagent-results`、`subagent-fork-step`、
  `subagent-parent-options`、`agent-factory-start`、`agent-request-finish-event`、
  `session-persistence-fork-continuation`、`session-persistence-deletion-members`、
  `session-fork-origin-removed`、`session-fork-stored-cut`、`session-history-events`、
  `session-directory-readers`、`new-text-file-permissions`、`job-registry-detach`、
  `llm-type-map-declarations`。处置 = 由 compiler、L1/L2、MCP 与真浏览器冒烟复核；未在本包
  引入新的持久化/会话 fork 行为，保留为上游能力边界。
- **不适用（21）**：`cua-normalized-coordinates`、`cua-system-input-requests`、
  `cua-helper-build`、`exec-host-allowed-hosts`、`exec-host-policy-rename`、
  `exec-host-workspaces`、`ssh-connect-timeout`、`tool-registry-selector`、`agent-carrier`、
  `forge-worktree-split`、`forge-service-domains`、`conversation-scroll-marks`、
  `new-file-preview-removal`、`transcript-width-variables`、
  `workspace-session-stop-session-ids`、`ptc-remove-execution-mode`、`cordis-event-options`、
  `cordis-std-timer`、`agent-testing-register`、`chat-session-stats`、`pi-image-dimensions`。
  处置 = 本包不挂 CUA/exec-host/forge 等能力或已关闭；不表示上游行为不存在，接入相应面时
  重审。以上 54 个名称与目标 tag 新增 guide 目录逐一对账，分类计数为 11 + 22 + 21 = 54。

## Verification

以下命令均在隔离 `DSH_HOME`/端口下运行；未跑项单独列出，不以静态绿替代。

- **身份/依赖/构建**：官方 tag 与 commit 已核对；根 `pnpm install`、vendor frozen install、
  `bash tools/build/vendor-build.sh --clean`、`pnpm build` 均通过。`pnpm typecheck` 通过；
  `pnpm docs:check` 通过；`_dist` 已导出 0.5.4 与 2027-01-01 手册、market、build manifest。
- **L0 全档**：`pnpm verify` **全绿**（含 md-links/doc-paths/note-integrity/vendor-pin/
  dist-tarball/role-list-sync/pack-lint）；`pnpm lint`（staged）绿；`pnpm lint:type-aware` 绿；
  `pnpm dup` 0 clones；`pnpm release:check` OK（0.5.4）；`DR_TEST_WORKERS=4 pnpm test`
  **384 files / 3572 tests passed**。默认并行度下的前一轮为 3571 passed / 1 failed：MCP
  `BUG-995` 的 AbortSignal 计时在满载下 5060ms 超过 5000ms；单独重跑
  `mcp/tests/unit/service-idempotency.spec.ts` **58/58 passed**、`pnpm test:mcp` **124/124
  passed**，降至 4 workers 后整套 3572/3572 通过，确认是负载计时抖动而非迁移回归。
  归档 docs-only 改动后的最终复跑又遇到 5 个 30s 超时（MCP PBT/BUG-960、guards-access、
  method-library-io-pbt、research-tools）；这些文件单独重跑分别为 58/58、27/27、17/17 全过，
  代码提交上的 4-worker 全量 3572/3572 绿与 docs-only hook 的 28/28 绿共同构成本轮 L0 证据。
- **L1/L2**：`DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts --port 3099` **ALL PASS**：
  5 个角色 + 1 个 worker 真挂载，模块表含本包 client 行，pluginInventory 零 broken preset，
  Lead allowlist 与角色 skills 隔离绿。`node checks/smoke/lifecycle.entry.ts` **ALL PASS**：
  干净 profile 装 tarball、真启动、显示面 10 个 specifier 的中英标题/描述/图标、startup
  v3 注册、卸载无残留与工作区数据保留。`node checks/smoke/product-boot.entry.ts`
  **GREEN**：v2 fixture 原地升 v3 保留 workspaceId/title/order，启动设置写入 id，首屏
  Lead Session 的 cwd = 工作区。首轮发现 0.4 的 headline 槽位嵌在 titleGroup 内导致旧 CSS
  选择器漏隐藏，已修并复跑通过。
- **真浏览器**：`node checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109`
  **ALL PASS**。覆盖 seed v3 membership、旧会话仍在 sessionIds、真实 composer 输入 `/`（研究指令在场
  且 `/permission` 被过滤）、`/研究` 命中「研究方法」、`/lens` 选择「官方口径」后草稿出现分析
  视角指令、`@` 出现「研究证据卡/研究计划节点」、390/350 窄屏 Hero、移动侧栏抽屉、方法库/
  开题默认/终稿/打印/暗色对比度、remote.mux 断连恢复、零 pageerror/console.error/意外 HTTP。
  本轮修复了两处真实兼容问题：0.4 的 `conversation.hero.headline` 槽位嵌在 titleGroup 内使
  旧 CSS 选择器漏隐藏；Preview Notice 在首轮窗口之后才挂出时会留下 mask 拦截点击，改为在
  Hero 读完后与窄屏点击前再次显式关闭。
- **MCP**：`pnpm test:mcp` **5 files / 124 tests passed**；`node checks/smoke/mcp-contract.entry.ts --suite=all`
  **ALL PASS**：T1-A/B/C/D/E（真 SDK HITL、partial_unverified、resume、并发中止隔离与兄弟目录
  零字节改动）、T2-A/B/C（stdio/HTTP 线协议、stdin EOF 连带收割 worker、鉴权/Origin/Host/
  256KB 边界）、T3（双包干净室安装 + 已安装 bin doctor + 真 Loader YAML 解析）全绿。
- **快照**：五个 research-face 角色（lead/scout/analyst/critic/method-editor）已在隔离
  `DSH_HOME` 用真模型重录，`source.codeAnchor` = `8193297bd9f273927d7b69681c4db4a73cbaade1`、
  `vendor` = 新 pin；`snapshot-replay.entry --face research-face --update-expected` 五场景
  **ALL PASS**（A 回放通路、A·spine、A·settlements、B 组装请求 diff、scout C 渲染金标准重写），
  `tests/run/harness/replay-fixtures.spec.ts` 3/3 通过。**L4-lite**：`node checks/smoke/l4-lite.e2e.ts`
  **ALL PASS**——lead/scout/analyst/critic/method-editor 五角色均有真模型 assistant 响应，
  scout 真发生 `web_search` tool/call，且第 2+ 步报告 `cacheReadTokens > 0`。
- **升级/回滚**：**完整旧版回滚演练未跑（环境阻断）**。本机只有 DSH `0.4.0-rc.2` 运行态与旧
  0.5.3 tarball；在隔离 home 尝试安装 0.5.3 时，DSH 以
  `engines.dsh ">=0.3.0-rc.4 <0.4.0-0"` 与当前 `0.4.0-rc.2` 不兼容拒绝安装并回滚事务，
  本机没有可用的 DSH 0.3.0-rc.4 可执行物，因此无法完成“旧版插件/Lead 可开”的闭环。
  已做的替代证据是 `product-boot.entry` 的 v2 store fixture 原地升 v3（保留 id/title/order/
  资源路径、旧会话归属）与 `startup` 的 v2 settings 无 id 首升补写；备份边界仍按本文
  Problem/Consequences 要求记录为 stores + sessions。未把该替代证据写成完整回滚通过。
- **compaction 矩阵**：用目标 `resolveCompactSpec(resolveTargetPolicy(resolveConfig({ thresholdRatio: 0.6, retainTail: true }), target), window, output)` 实跑
  32k/48k/64k/128k × reserved output 0/4k/8k/16k/32k/64k：32k 全部 `TargetPressureConfigError`
  （默认 headroom 32768 已占满窗口）；48k 在 output ≤32k 时通过（threshold 16384、retain
  2621–7864），output 64k 时因无消息预算报错；64k 在 output ≤32k 时通过（threshold 32768、
  retain 5242–10485），output 64k 报错；128k 六档全部通过（threshold 78643、retain
  10485–20971）。因此现行 `0.6 + retainTail` 的支持边界是：**32k 窗口不支持默认 headroom；
  48k/64k 需要 reserved output 小于窗口；128k 在 64k 输出内可用**。不通过降 headroom 或改
  0.6 来偷偷扩大支持面；小窗口模型需要单独调参时另开决定。

## Related

- 发起卡：[2027-01-01-dsh-040rc2-vendor-pin-migration](../../../_backlog/_archived/settled_issues/2027-01-01-dsh-040rc2-vendor-pin-migration.md)
- 研究题：[dsh-vendor-040rc2-migration](../../../_backlog/_archived/research/dsh-vendor-040rc2-migration/README.md)
- 归档历史：[wave-execution-lens-fanout（归档）](../../archived/architecture/2026-11-10-wave-execution-lens-fanout.md)
- 现行合同：[roles.md](../../../docs/contracts/roles.md) · [presets.md](../../../docs/contracts/presets.md) ·
  [client-ui.md](../../../docs/contracts/client-ui.md) · [architecture.md](../../../docs/architecture.md)
