# 开发环：条目生命周期、面选择与操作手册

> 层：指南（怎么操作）。流程纪律的权威在 DSH（vendor 树）与本仓治理合同（[policy.md](../policy.md)；依据 = [Backlog 方法论吸收 Note](../../notes/implemented/process/2026-10-09-backlog-methodology-absorption.md)）；本文是本仓开发闭环落点。首次克隆准备见 [bootstrap.md](./bootstrap.md)。

| 想找什么 | 直达节 |
|---|---|
| 接手怎么走闭环（工作类型分支 / 六步闭环 / 验收准备） | [§1. 六步闭环](#1-六步闭环实施期) |
| 改了什么该跑哪条验证命令（L0–L4 全档路由） | [§2. 面选择与路由](#2-面选择任务型路由与全档命令运行时入口) |
| 本地环境变量 / 隔离 home / 提交收尾五件 | [§3. 开发环境](#3-开发环境) · [§4. 收尾程序](#4-收尾程序同-diff五件) |
| 密钥与中断恢复交接 | [§5. 密钥](#5-密钥) · [§6. 中断恢复](#6-中断恢复开发通道上个-agent-干到一半死了下一个怎么接) |

## 0. 条目生命周期（反馈双门）

```
用户授权（本轮请求或已有明确授权）→ 按授权范围工作
  → 【验收门】按风险与改动面定义可检查的结果；能机械的先立红
  → 【反馈门①】Plan Mode 呈批：仅当任务复杂、用户要求，或 DSH 软计划有助于降低风险时使用
  → 实施期【反馈门②】todo_write 活清单：多步实施时列可验证步骤、逐项更新；按红→绿推进
  → 【反馈门③】收尾前按风险做对抗自审（开发技能 reviewing-a-delivery：跨面/持久决定/入口链/
    门禁与验收合同/pack 公共行为/P0-P1 必做；局部机械改动可跳并记 `审查：跳过 — 理由`；
    判据 = evaluation §完成判断四分离）
  → 同 diff 收尾（§4）：按适用验收判据对账，报告实际证据与未运行项

可选支路：问题需澄清/查证 → _backlog/issues/ 与按需 methods/research/；
持久决定需显式评审 → notes/proposed/ RFC
```

- 两门都是 DSH 自带机制（base bundle，零接线）；**不要发明 tasks.md**（DSH 明文否决计划
  文件："a plan directory creates a second durable home"——会话日志即计划与清单的持久真相）。
- **验收门（TDD 式）**：对已授权工作，在实施前把可判定的验收判据绑定检查方式；可机械者先立红，人工判据明确记录走查证据。验收尚不明确时，澄清是当前任务需要，不会自动阻断已授权且可独立推进的工作；证据设计复用本仓现有 owner，不另造队列。
  四条硬边界：①**改断言迁就实现不是修法**——断言只在行为/合同真实变化时同 diff 改（[tests/AGENTS](../../tests/AGENTS.md)）；②**未验项不得写 implemented**，被阻断检查如实注明；③**复发升格**——implemented 缺真实验证证据复发时，才考虑升为机械门禁并配负例；④证据和结论不得超出检查实际证明的范围（依据见 [reference/external.md](../reference/external.md) 与 [item-lifecycle-tdd Note](../../notes/archived/process/2026-10-05-item-lifecycle-tdd.md)）。
- **修复卡证据（红→绿）**：bug 翻 `修复落地/已修` 必须写 `## 修复落地` 的 `json fix-evidence` 块（changes/red/green/guard；exit 是 oracle；红证可重放或 changes 含测试/门禁资产），且归档与代码/测试同暂存集；只翻状态/移卡 = 假修（规则 = [_backlog/bugs/README.md](../../_backlog/bugs/README.md)；工艺依据 = [缺陷修复工艺 Note](../../notes/implemented/process/2026-11-15-bug-fix-process-dsh-plugin.md)）。
- 同一授权范围内直接实施、验证、自审和修复，不重复询问是否开始或继续；只有缺少必要的人类判断或范围变化时才澄清。阶段验收中的产品取舍归用户，技术证据与自主审查归 agent（[研发宪章](../../CONTRIBUTING.md#development-charter)）。
- 工具执行许可由当前运行时的 sandbox/approval policy 单独强制，与实施授权、Plan Mode 和业务验收分开；遇到实际拒绝时按工具支持的最窄权限请求，不另发问卡重复确认，也不从仓库内任务推导对其他路径或任意操作的许可。原生机制见 `vendor/dsh/packages/interaction/user-approval/README.md`；项目指南不改变运行时策略。用户限定只改 repo 时，不以 Full access 或全局配置消除弹窗；受限检查记未跑，继续独立工作，不为同类操作反复申请升权。
- 多步实施按可独立验收结果拆解；小问题不强行拆成子任务。一次需要多个相互独立的人类判断时，分别记录问题与依赖，不把它们伪装成执行步骤。
- steer（用户插话）开启新 turn = 清单重排的信号，看得见反馈被吸收。

## 1. 六步闭环（实施期）

### 1.1 入口链契约（按需查阅）

根 [AGENTS.md](../../AGENTS.md) §入口链拥有仓级路由。收到工作后先确定用户本轮授权和目标；仅在需要澄清、查证或跨轮留存时，才按 [意图载体总图](../policy.md) 使用 backlog。

| 情况 | 读什么 | 读完应知道 | 卡住怎么办 |
|---|---|---|---|
| 所有改仓工作 | 根 `AGENTS.md`、`docs/README.md` + 受影响 `docs/contracts/*.md` | 仓库形态、相关 owner、现行决策与 ADR 二步找法（合同页挂链 → `notes/rejected/` + 搜活跃 `notes/`） | 只问仓库概况时，到此为止 |
| 改文档 / 审文档 | [docs/AGENTS.md](../AGENTS.md) | 层级归属、写作规则、slop 清单、预算处置序 | 规则与当前文档冲突时先修规则，再改文档 |
| 需澄清或查证 | 对应 [_backlog/issues/](../../_backlog/issues/README.md)、按需 methods/research | 目标、范围、已知事实、未决问题、下一步；卡到 `待落地` = 准备进开发（不是授权） | 暂停依赖未决点的判断；独立且已授权的工作照常继续 |
| 持久决定需显式评审 | 对应 [notes/proposed/](../../notes/proposed/) RFC | 被评审的决定、备选与验收 | 不需显式评审时无需创建 RFC |
| 任何实施工作 | 本页 §1/§2 与 §4 | 与改动面相称的证据和收尾动作 | 按任务类型路由验证 |

**按工作类型分支**（证据和操作不同，不意味着必须先建卡或 RFC）：

- **代码 / 卫生型** → 本页 §1.2 六步闭环 + §2 面选择表与任务型路由表 + §4 收尾；
- **研究 run 型** → [guides/run-ops.md](./run-ops.md)（含**硬前置**：`research-workspace` 必须已注册进
  DSH，会话 cwd 才落在研究工作区）+ 开发技能 `running-a-research-run`；
- **交付收尾** → `reviewing-a-delivery`；**加/改角色** → `adding-a-research-role`；
  **加/改门禁** → [writing-a-gate](../../.agents/skills/writing-a-gate/SKILL.md)；**加/调节点轨道** → `changing-node-topology`；
  **归档/删除/合并 Note** → `archiving-a-note`；
  **换 vendor pin** → `bumping-vendor-pin`；**间歇/环境依赖缺陷** → `reproducing-a-failure`；
  **已建缺陷卡** → [_backlog/bugs/README.md](../../_backlog/bugs/README.md)（表面/边界 → 证据 → 红绿；工艺依据 = [缺陷修复工艺 Note](../../notes/implemented/process/2026-11-15-bug-fix-process-dsh-plugin.md)）；
  **真实边界单点证据** → `using-a-probe`；**回归绿但输入空间没枚举** → `exploratory-verification`；
  **新增测试资产 / 选证据层** → [adding-a-test-asset](../../.agents/skills/adding-a-test-asset/SKILL.md)。

任务命中 `.agents/skills/` 某条 description（上列项）时**先读该 `SKILL.md` 全文再动手**，不从
摘要猜流程。

### 1.2 六步闭环

1. 读取本轮授权、对应 owner 合同与历史 ADR（二步找法：受影响合同页挂链 → 扫 `notes/rejected/` 目录树 + 搜活跃 `notes/`，`.rgignore` 默认屏蔽 `notes/archived/`）；存在 backlog 问题时读卡片及其直接证据；存在 RFC 时按其范围执行；语义变更先按 §1.3 准备验收；
2. 复杂的多步实施列 todo（一 concrete step 一条，完成即更新）；
3. 改动（源码/文档/配置同 diff 维护"现在为真"）；
4. 按改动面选跑验证（§2 面选择表 + 任务型路由表）；
5. 修复 → 复跑，只报告**实际跑过的检查**；
6. 收尾（§4）。

### 1.3 语义变更的验收准备

新增或替换 parser、机器判据、资源 ownership/lifecycle 操作，或改变这些合同、共享事实写方、生产者/消费者集合、模型能力与可见行为时，先查相关 owner、已有 Module/Interface、旧性质及其测试，再进入改动。

在本次既有验收记录中说明：哪些旧性质继续成立、全部受影响的真实入口/消费者、复用公共操作或另建实现的理由，以及正常与失败/取消后的外部结果；将这些结果绑定最低可见层的正反证据。没有同类旧性质时说明查过的范围与新增承诺，类级守卫与旧性质继承见 [testing.md §2](../testing.md#类级守卫三判据与旧性质继承) 与 [测试制度 Note](../../notes/implemented/testing/2026-11-13-test-strategy-operating-model.md)。

普通改名、唯一写方的闭集常量投影或保持上述语义不变的整理，沿原任务型验证即可；更名若改变解析、发现或消费者可达性，仍按语义变更处理。记录沿用当前 issue/验收说明/交付报告，不新增必填字段或独立总账；交付核对由[语义自审](../../.agents/skills/reviewing-a-delivery/SKILL.md#从什么开始)承担。

**三项高杠杆常驻纪律（质量架构 v2）**：
- **原生表面替换 Parity 清单**：凡在 `cordis.patch.yml` 禁用或覆写 DSH 原生表面（如 `ui-sidebar`、`sidebar.workspaces`），实施前必须盘点 `vendor/dsh` 对应包的测试不变量（快捷键、归档撤销、确认弹窗、无障碍角色、错误回执），逐项显式声明「已继承 / 有意裁剪」。
- **高风险薄片合入前独立探索**：单批净增 >500 行、涉及原生表面替换或 Host 会话生命周期改动时，合入前须由独立上下文子代理执行 1 轮轻量对抗探索（不限于合入后救火）。
- **修 Bug 兄弟调用点全仓清零**：修复编码/BOM、`.md` 大小写、文件锁、空态/退化态等结构性缺陷时，必须同变更 `rg` 全仓所有同类调用点一并收口或升格 `semantic-guardrails`，严禁单点止血留兄弟雷。
- **UI/UX 变动走不变量防线（v3，[Note](../../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)）**：禁止用 `readFileSync` CSS 正则闭环布局/裁切/遮挡/打印问题（必须实跑真浏览器几何或活 DOM 命中率）；禁止按 `BUG-*` 编号堆叠散装回归文件，优先扩展通用扰动/能力矩阵并以竖向切片交付与核验；涉及 [client-ui §5.2 高危接缝](../contracts/client-ui.md) 必附重入与多平台矩阵证据。
- **子代理派活短约（5 放 3 删）**：向子代理下发任务简报时，**放** ① 输入/输出数据形状、② 边界不变量、③ 最小红灯命令、④ 精确 `file:line` 锚点、⑤ 明确不做范围；**删** ① 过程叙事与历史流水账、② 写死内部实现步骤（How）、③ 无关背景卷，避免上下文污染与指令漂移。

## 2. 面选择、任务型路由与全档命令（运行时入口）

> 选测试证据（失败类 → 最低可见层；五关/四账）= [testing.md](../testing.md)。

| 面 | 什么时候跑 | 命令 |
|---|---|---|
| L0 结构 | 每次收尾必跑；实施期随手 | `pnpm verify` + `pnpm test`（=`test:spec`+`test:checks`+`test:vendor`+`test:mcp` 单进程；正本=`package.json`；fresh clone 首次先 source，见下） |
| L1 挂载 | preset 内容/结构改动（其完成定义） | `source tools/env.sh && DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts`（源码域，keyless；未 source 自拒）；安装域加 `--profile <p> --no-patch` |
| L2 安装 | 包结构/release 相关改动 | `source tools/env.sh && node checks/smoke/release.entry.ts`（pack→干净 profile→plugin add→安装域冒烟；无模型调用，安装验收使用 `--install-only`，默认 doctor 仍检查凭据；未 source 自拒） |
| L2 发布面/显示面 | 清单字段、locale/icon、市场索引、安装文档取向 | `node checks/smoke/lifecycle.entry.ts`（market.json 过 DSH 校验器 → 装 tarball → 本包行 dump → 真启动 + token 换 cookie 首页 200 → `readPluginMeta` 四行显示面 → remove 回落；缺 `_dist` 产物 exit 2） |
| L2 首启 | startup/client 恢复/首屏/StartCard/`cordis.patch.yml` 改动 | `node checks/smoke/product-boot.entry.ts`（纯 `dsh --profile deep-research` + 真 Web + 浏览器；工作区会话、首屏、目录按钮；无模型；缺前置 exit 2） |
| L3 领域 | 方法论/preset 内容改动 | 映射表审查（contracts/methodology-mapping.md 对账）+ `pnpm exec vitest run tests/checks/analyze/evaluation-contract.test.ts` |
| L4 交付 | 里程碑级 | `source tools/env.sh && node checks/smoke/l4-lite.e2e.ts`（真模型档：需 `DEEPSEEK_API_KEY`，未 source 自拒）/ 完整 run（授权范围） |

**source 口径**：fresh clone 首次跑 L0 前先 `source tools/env.sh`（激活 pre-commit / pre-push；此后幂等），建 gitignored 空目录 `research-workspace/`，并按 [bootstrap §2](./bootstrap.md) 构建 vendor 产物（`pnpm test` 的 spec/checks 面会解析 vendor peer 包与原生 addon；`pnpm verify` 本身不需要构建；CI 由 setup-vendor 完成同名准备/构建）。表中标 source 的命令必须 source；`lifecycle.entry` / `product-boot.entry` 自行设定 home、不依赖 source；`checks/run-gates/` 的 `evidence-audit` / `run-accept` 与 `probes/analyze/` 的 `plan-card-stats` / `provider-error-stats` 需要 source（见命令块注记）。

判据与负面判据（什么算"框架不合理"）见 [testing.md](../testing.md)——面与面不互抵。

### 任务型路由表（必改 → 次序 → 必跑面 → 必写 → done）

本表是**执行程序**的唯一 owner（面判据 = [testing.md](../testing.md)；改 pack 的文件级影响面 =
[guides/plugin-authoring.md §改动影响面](./plugin-authoring.md)——那两处是细节，不在这里复述）。
「必写」列是[收件判据](../../notes/README.md#何时写一篇)的下游：先过三问，判据不成立时写 `none`，不因任务型强制写 Note。

| 任务型 | 同 diff 必改 | 生成物与检查次序 | 必跑面 | 必写 | done |
|---|---|---|---|---|---|
| 改 preset 结构（角色/工具行/roster 接线；新增 skill 文件按下行） | pack 源 `presets/` | **`render-overlay` 先于 L1**（L1 挂的是 overlay，不是 pack 源） | L0 + L1 | 行为/发布集变才写 Note | 全部 preset 真挂载绿 + 文档同步 |
| 改 persona / skill / 手册文本（模型可见） | pack 源（`presets/`、`workers/`、`content/`） | `render-overlay` 先于 L1 → L1 → snapshot-replay B 层（CI `snapshot-replay` job 自动跑；本地 `--layers a,b` 定向；细则 = 表后脚注①）→ 重启 run 通道（web 缓存 boot 时文本） | L0 + L1 + L4-lite | 同上 | 真模型档证据 + L1 绿 + CI B 绿 |
| **改驾驶舱**（观察面 client 面——`src/client/` 套件，[构成正本](../contracts/client-ui.md)） | `src/client/` + tsconfig include + `dsh.client.inject` + keyed 字面量进 `keys.ts` + 唯一门面与高危接缝约束（禁 `t` 进异步 `useEffect` deps、`onClick` 禁误接 Event、跨宿主 CSS 进 `COCKPIT_HOST_OVERRIDE_SELECTORS`）+ **可见文案 zh/en 键**（步骤 = [changing-ui-copy](../../.agents/skills/changing-ui-copy/SKILL.md)） | `pnpm test`（含 `browser-plugin.spec.ts`、`cockpit-truth-matrix.spec.ts`、`ui-perturbation-contract.spec.ts`、`host-capability-matrix.spec.ts` 与 `semantic-guardrails.test.ts`）→ `pnpm build` → `client-load.entry`（通用物理几何、活 DOM 选择器命中率与 `@media print`；PR 触及由 `.github/workflows/client-ui.yml` 门禁；改挂起再跑 `client-hitl.entry`；改英文主 tab CSS 宽度再跑 `cockpit-locale.entry`） | L0 + client-load.entry（CSS 截断加跑 cockpit-locale.entry） | 同上 | 快速装配/扰动/矩阵与真浏览器物理几何全绿 |
| 改 `src/lib/` 纯函数 / 类型面（pack 两半的编译面） | 对应 `src/lib` / `src/client` 类型位 | `pnpm typecheck` → `pnpm test`（typecheck 前置 = vendor 构建产物在场） | L0 + typecheck | 同上 | typecheck + 对应测试绿 |
| **新增/修改机器判据**（门禁/审计/交付决定从散文里判值） | 设计卡 `## 判据形状` + 判据测试（不变量+矩阵） | 先写变异矩阵（红）→ 实现 → L0 | L0 + 判据测试 | 判据形状 + 反证 | 歧义会红 + 矩阵绿 |
| 加 / 改机械门禁（步骤 = [writing-a-gate](../../.agents/skills/writing-a-gate/SKILL.md)） | `context.ts` gates 数组 + 该域 `verify/gates/<域>.ts` + `pnpm docs:gen` 刷新 `gates-ledger.generated.md`（案例表有增删再动 `gates-cases.ts`） | **注入回归红 → 还原 → 绿** → `gates.e2e --gate=<改的门禁>` | L0 + `gates.e2e --gate=<改的门禁>`（日常只跑该门禁的案例；全量 = 发布档，见下） | 带反证记录 | 红证实跑 + `gate-ledger-sync` 绿 + `--gate` 绿 |
| 改 run 通道工具 / 审计门（run-driver / boot-run / watch-run / hitl-answer / run-dashboard / evidence-audit / node-gate / schema-scan / snapshot-replay） | 对应 `checks/` / `tools/` / `probes/` 脚本 | 启动 owner、公开入口或锁变更另跑 `node checks/smoke/channel-start.e2e.ts`（dev-only 真进程；影响触发，不进默认回归或 nightly） | L0 + 对应 `tests/<domain>/*.spec.ts` 契约测试必跑（用例即其反证记录） | 判据变更才写 Note | 对应契约测试及适用进程 smoke 绿 |
| 改 checks/lib 支撑模块 / dev 基建本体（`lib/*.ts`、env.sh、render-overlay） | 支撑模块 + 其**全部消费方**（消费面 grep：roles.ts 的角色枚举消费方、render-overlay → `overlay-fresh`、run-state → watch-run/hitl-answer/run-dashboard） | 消费方门禁在同 diff 复跑 | L0 + lib 对应契约测试 | 判据变更才写 Note | 消费方门禁与契约测试绿 |
| 查/加探针（真实边界单点证据） | `probes/` 头注 + `probes/INDEX.generated.md` | `node probes/_index.ts --write` → 跑探针本体 | L0 + 目标探针（真模型档需凭据） | 头注/索引变更才写 | 索引门绿 + 探针红→绿 |
| 改研究工作区手册 / 模板（结构性调整：模板增删 / 路径与格式修正；**手册正文文本 = 模型可见，走上行〔改 persona / skill / 手册文本〕**） | `packages/deep-research-pack/content/` | 无生成器 | L0 + `content-shape` | — | `content-shape` 绿 |
| 改部署面（doctor / 发布集） | pack `checks/` + `package.json` 的 files/bin | — | L0 + L2 | 部署 Note | `release.entry` ALL PASS |
| 换 vendor pin（**硬前置**：仅人类确定性显性要求下且只通过同步官方上游执行） | `.gitmodules` + 运行中 dsh 的 exact 版本（兼容矩阵字段已删，见 D41） | `vendor-build.sh`（含 host 半补建 + 前端壳重建）→ 逐条重审（含 agent-team 合同 diff 与货架增量对账——正本 = [discipline-matrix §重审触发路径](../reference/discipline-matrix.md)） | L0 + L1 + L2 + client-load.entry + L4-lite（0.2.0 轮实证：漏跑观察面 = client bundle 的 build-time externals 漂移漏网） | 升 pin 毕业 Note（重审结论正本） | 全档绿 + 重审入 Note |
| 纯文档 / 卫生 | 文档自身 | — | L0；改动面含 AGENTS/入口链时加跑 `entry-chain-probe`（真模型档；无凭据退化为语义版人工） | 仅持久决定理由才写 | 门禁绿 |
| **用户直派** | 按本轮授权直接执行；如需跨步排序使用会话内 todo；仅需显式评审的持久决定才建立 RFC；交付后按 notes 规则决定是否记录决定理由 | 同对应任务型 | 同对应任务型 | 同对应任务型 | 同对应任务型 |

> ① snapshot-replay（模型可见文本变化的 keyless 秒级信号）：A 通路（哨兵 + `turn/end completed`）+
> A·spine 回环脊柱（事件类型序 + `tool/call` + `turn/end` reason 与录制逐位一致）+ 声明了 `workspaceFinal`
> 的 A·world 终态世界树 + B 组装请求 diff（persona 全文 + 全部 request/header + 四处 `user/message` 注入：
> 工作区手册全文 / skill 目录 description / 运行时上下文 / 时钟结构）；两侧 fixture 都是归一化不动点
> （[snapshots/README.md](../../snapshots/README.md)），比对零正则。skill 正文不进组装请求，其证据 = L1 可见面 + L4-lite 行为。
> 有意变更 → 红 = 已捕获，按面分流：**persona / 工具表**（住侧车）→ `--refresh-sidecars --why <载体>`（keyless，
> fixture 不动）；**skill 目录 / 手册 / 新工具调用**（住 fixture 正文）→ 重录场景（真模型档，同 diff 更新
> `snapshot.json` 的 source 身份）；**渲染 / 终态世界**金标准 → `--update-expected` / `--update-workspace-expected`
> + 人审——金标准只许重写，不许放宽比对或加归一化凑绿（fix fixtures, not normalizers）。

**门禁分层（日常轻、发布重——本层是"跑什么/什么时候跑"的唯一 owner）**：

| 层 | 何时 | 跑什么 | 量级 |
|---|---|---|---|
| 日常 commit | 每次 commit（pre-commit hook） | `git diff --cached --check` + `tools/test/pre-commit-scope.ts` 按暂存改动面路由 `verify.ts --only` 与 `tools/test/run-silent.ts`（`executed_tests > 0` / `skipped == 0`）；`PRE_COMMIT_FULL=1` 可强制全量 | `<15s`（日常窄路由） |
| push 前 | 每次 push（pre-push hook） | 只跑增量仓库类型门 `pnpm typecheck`；全量 tests / 构建 / L2 仍归 Push CI，不复制到 hook（DSH 上游 `dsh-pre-push-checks` 的分层） | 类型检查成本 |
| Push CI | 每次 push / PR（`.github/workflows/ci.yml`） | keyless job = `pnpm verify` + `release:check` + `docs:check` + `lint` + `test`；typecheck job = `pnpm typecheck` + `lint:type-aware` + `dup` + `build` + `verify --only=pack-deps` + `pack.e2e` + `preset.e2e` + `export-dist` + `release.entry --install-only`（L2 安装，keyless） | 分钟级 |
| 日常改门禁 | 动了 `checks/verify/gates/**`、`context.ts`、`gates-cases.ts` | `node checks/smoke/gates.e2e.ts --gate=<改的门禁>`（只跑该门禁的案例；`--case` 可再收窄） | 十几秒 |
| 发布 / nightly | 发布候选、nightly CI | 全量门禁自测 + 策展内存变异（`mutation.e2e`）+ 干净室入口（pack.e2e / lifecycle / release）+ `release-check` | 分钟级，可接受 |

静默输出包装入口为 `pnpm test:silent`（`tools/test/run-silent.ts`）：全绿仅打印含实测 `executed_tests` 的单行摘要，失败则把完整日志写入 `runtime/smoke-workspace/run-silent.last.log` 并回显错误详情；过滤零命中（含 Node 空文件包装）或存在 `skipped` 用例时一律判红。

`pre-push` 的类型门是 **D9 本地/CI 口径缺口的补口**：它把 TypeChecker 放回 push 前，pre-commit 仍保持秒级；全量构建与干净室安装继续由 Push CI 拥有。取舍与反证 = [接手体检 D9/D10 补口 Note](../../notes/implemented/process/2026-12-14-handover-pre-push-and-browser-evidence.md)。

- **日常不跑发布档**：不跑全量 `gates.e2e`、不跑 `*.entry.ts`、不为一次 commit 等 CI；重档不是"更彻底的自审"，
  是证据面换档——日常证"改动面没破"，发布证"全量面仍绿"。
- 改门禁时的 `--gate` 就是日常档：案例只断言目标门禁，所以跑该门禁的案例即可；全量留给发布门。
- 发布档的存在不改变日常判定：`pnpm verify` + `pnpm test` 绿 = 可提交（hook 同款；工作流前导收敛至 `.github/actions/setup-vendor/action.yml` 且恢复后无条件运行 `checks/lib/harness/vendor-artifacts.ts`，`change-scope-route.ts` 将 CI 与 `.oxlintrc*` 与文档门禁拆开路由——依据见 [研发流程尾部治理 Note](../../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)）。


**值级改动**（只改一个配置**值**，如超时/阈值/开关）：本仓**没有值级断言**——门禁只证结构，L1 只证
"还能挂载"。所以 done 只能证到"仍挂载 + 文档同步"；要可证伪就**同 diff 补一条断言**（进 `tests/` 或
对应冒烟），否则在交付报告里显式写"**值级不可证**"，不许留白。

**新增常驻工具/门禁/选项**：同变更写明它替代的手工步骤、当前消费者、sunset 或重估条件；
没有消费者的 option 不落地。

### 全档命令正本（含前置与档位）

```sh
bash tools/build/bootstrap.sh --check          # 独立环境前置预检（不安装/不构建；Node/pnpm/git → submodule → install → vendor 构建 → env → 凭据/端口工具）
bash tools/build/bootstrap.sh                  # 同上，缺件时执行 submodule/install/vendor 构建（幂等）
bash tools/build/vendor-build.sh              # vendor 树构建（换 pin 后必做：--clean 清陈旧产物；tsc host/client + typert 产物 + client bundle + host 半补建 + 前端壳重建——0.1.7 起启动依赖构建产物）
pnpm verify                           # L0 结构门禁（keyless，收尾必跑）
pnpm test                             # L0 keyless 聚合 = spec + checks + vendor + mcp（单进程；layering ④ 钉形状）
pnpm test:spec                        # 进程内 spec（tests/{run,cockpit,pack,contracts}/**/*.spec.{ts,tsx}）
pnpm test:checks                      # 门禁自身（tests/checks/*/*.test.ts）
pnpm test:e2e                         # 真进程车道（registry lane=e2e，默认 tier=ci；--all 带 dev-only）
pnpm test:entry                       # 真浏览器/profile/tarball 车道（lane=entry）
pnpm test:vendor                      # vendor 源码契约（组合层 + 设置 schema；根 tsconfig 的源映射，无需 vendor 构建）
pnpm typecheck                        # pack 双半 + mcp + scripts + tests 双面 TS 类型检查（CI typecheck job 必跑；keyless job 不装 vendor 产物；本地前置 = vendor 构建产物在场）
pnpm lint:type-aware                  # 全量严格档 oxlint（typeAware + sonarjs；与 CI typecheck job 同口径，本地收尾与 typecheck 同跑）
node checks/smoke/gates.e2e.ts --gate=<改的门禁>    # 门禁自测（keyless：临时副本注入回归经真实 verify 入口点名报红 + 零注入对照组；**日常改门禁只跑该门禁的案例**；--case=<id> 再收窄；省略两个 flag = 全量 = 发布/nightly 档）
node tools/record/render-overlay.ts            # 生成物：从 pack 渲染 tools/record/research.overlay.yml（改 pack 后必跑，且**必须先于 L1**）
```

> **入口成本口径（2026-12-14 实测）**：`pnpm` 在本仓（`pnpm-workspace.yaml` 挂了 `vendor/dsh` 数百个 workspace 包）每次调用附 ≈5 秒起价（`pnpm --version` 自身 5–8 秒）。**分工：`pnpm` = CI 口径（与 `.github/workflows/ci.yml` 逐字一致）；日常收尾 = 直调**（`node checks/verify/verify.ts` / `node_modules/.bin/vitest run --project spec --project checks --project vendor --project mcp`；`pre-commit` 早已直调）。两套口径必须同步改，不许让文档只教慢的那一套（决定与基线 = [日常验证入口成本口径 Note](../../notes/implemented/testing/2026-12-09-daily-entry-cost-caliber.md)）。

> 门禁预算余量 = [doc-budgets 5% 余量 Note](../../notes/implemented/process/2026-12-12-doc-budget-margin.md)；doc-budgets 只防常驻入口膨胀。

```sh
source tools/env.sh                     # ⚠ 双 home + 裸 dsh 拦截（DSH_HOME=runtime/harness-home）；下列 L1/L2 必须先 source，否则脚本自拒 exit 2
node checks/smoke/preset.e2e.ts         # L1 预检（keyless）；DSH_SMOKE_REAL=1 真挂载档（keyless：roster+逐角色建会话+skills 隔离；--profile <p> --no-patch 切安装域通道）
cd packages/deep-research-pack && pnpm build   # pack 双半构建（tsc -b . + tsdown → lib/index.js + lib/client.js——观察面 client 面，D18）
# 首次/换机先装 Chromium：pnpm run browser:install（与 harness 同源的 Playwright CLI）；已有缓存可设 PLAYWRIGHT_BROWSERS_PATH=<dir>
node --import tsx/esm checks/smoke/client-load.entry.ts    # 观察面 client 面真浏览器加载（keyless：boot web + headless chromium——插件零失败 + 页签与渐进面硬断言；渐进面断言 = 磁盘侧绑定会话的真值对账；失败留 png/html/console/meta 现场；无窗口内交付目标 = exit 2 SKIP；主机不健康 = exit 2 NOT-RUN（预检；失败时连接死亡同判，判据 = lib/host-health））
node --import tsx/esm checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home --port 3109   # 干净机器/CI：用种子夹具自建 home（会话 + 已交付 bundle；不依赖 dev home/凭据），CI job `client-load` 跑的就是这条
node --import tsx/esm checks/smoke/cockpit-locale.entry.ts   # 观察面英文真实 CSS 宽度截断验证（S30 主 tab 完整可读，scrollWidth ≤ clientWidth）；en locale overlay，dev-only；先 build；exit 1（原 S1–S29 已下沉进 pnpm test 的 cockpit-truth-matrix.spec.ts）
node probes/browser/cdp-probe.ts '<gui-url>' --open-session '<标题>' --open-status --expect-face '<文本>' [--expect-no-leak '<文本>'] [--ask '<消息>'] [--screenshot <path>]   # 交互探针（裸 CDP，借鉴 ai_dsh_loop_advisor）：Playwright actionability 被 DSH UI 挡死时的交互驱动工具——JS 派发点击/输入，JSON 判决；--ask = 完整交互环（输入→发送→等回复）。老会话可能要先在 GUI 里让它进侧栏近列表
node checks/smoke/release.entry.ts        # L2 真实安装形状：pack→干净 profile→plugin add→安装域冒烟；无模型调用，安装模式跳过模型就绪检查
node probes/behavior/method-library-probe.ts  # 偏好库可发现性三问（真模型档；BUG-042 修复判据）
node checks/smoke/l4-lite.e2e.ts        # L4-lite 真模型冒烟（真模型档，需凭据：全角色响应 + scout web_search 调用）
node checks/smoke/team-preflight.e2e.ts # team 机制预检（真模型档，需凭据：0.3.0 具名 subagent(agent_preset=scout/analyst) 组队 + send_message 回报 lead + list_agents + research-worker 探针）
node tools/channel/run-driver.ts up          # **run 通道驱动入口（常用）**：起/复用通道（复用先验安装镜像=当前 pack 源）+ 验浏览器面 + 呈交块（exit 0 可呈交/1 红/2 未跑；镜像漂移/未取证 = 2）；--bootstrap 先跑冷启动前置；--profile/DSH_RUN_STATE_DIR 支持多实例；probe = 只验已起通道（同样先验镜像）；url = 打印当前 URL
node tools/channel/run-e2e.ts --prompt "<研究问题>"   # 无人值守跑完一次 run（隔离实例；盯场 + HITL 代答 + 收口跑门；exit 0/1/2 = 收口且门绿/未收口或需人/未跑）
bash tools/channel/boot-run.sh                  # run 通道底层启动面：自检→组合检查/必要补装→漂移门；仪表盘后台观察、web 前台 3083；用法 = guides/run-ops.md（驱动入口内部调它）
node probes/analyze/stream-diagnostics.ts --recent N   # 流失败归因诊断（尝试时间线/失败密度/provider 实名；出问题第一步）
node probes/analyze/live-incident.ts [--instance <name>] [--json]   # 一键活态现场探针（keyless，严格隔离 home/state：控制面/幽灵监听对照 + session.lock 活持锁 + dev 黑匣子快照 + 活跃会话与 web.log 尾部）
node --import tsx/esm probes/analyze/run-dashboard.ts --latest --out <html>   # run 只读投影（多场扫描 + 步骤条 + HITL 等待横幅；--watch 持续再生成）
node probes/analyze/plan-card-stats.ts   # 计划确认卡字数跨场分布（keyless，须先 source；升硬门前置 = 连续多场 ≤200 字达标）
node probes/analyze/provider-error-stats.ts   # 上游流错误（回合被终结）跨场分布——BUG-022 的"可数"面（keyless，须先 source）
node tools/channel/run-kickoff.ts --port 3083 --token <横幅 token> --prompt-file <file>        # run 会话驱动（建会话+发 kickoff）
node --import tsx/esm probes/analyze/watch-run.ts <session-id>   # run 盯场（谓词化状态判定：事件形状，非字符串 grep——HITL-PENDING/RUN-SETTLED 时退出自报；grep 会误报 request/header 工具 schema）
node probes/analyze/scene-capture.ts '<gui-url>' --out runtime/scenes/<name>   # 场景包：page.png/html/body/console/meta（看见当时页面；token 脱敏）；事后读取 = --list / --show <name>（agent 看历史现场，纯读盘）
node probes/analyze/session-replay.ts <session-id|标题子串> [--group <子串>] [--open-status|--open-graph]   # **任意历史会话**在真实 UI 里重开并抓场景包（keyless；起一次性通道 + 登记该会话 cwd 工作区 + 按 id 打开）；判读含日志/工作区/场景包路径；边界 = 现在的客户端代码 + 当年的数据（不是像素级复现）
node --import tsx/esm probes/analyze/session-events.ts <session-id|标题> --tail 30   # 会话事件尾部（agent 看"刚才发生了什么"：tool/call、tool/result、turn/end 摘要；--type/--grep/--json）
node --import tsx/esm tools/channel/hitl-answer.ts --port 3083 --token <t>   # HITL 代答（代理模拟；默认逐题选推荐项——先盘侧谓词自拒：无真挂起不开浏览器；answerer 只在浏览器客户端，故用真浏览器）
pnpm dsh <args…>                      # 机制基线 CLI（vendor/dsh 钉 tag 源码；等价 tools/env.sh 的 dsh 函数）
node --import tsx/esm checks/smoke/client-hitl.entry.ts   # 观察面活标题触发验证（真模型档：RPC followup 造挂起态 + 盘侧谓词 + 浏览器观察点）
node --import tsx/esm checks/smoke/cdp-ask.entry.ts    # 交互探针端到端（真模型档：一次性通道跑 --ask，断言发出 + journal 落盘；空闲态与在飞态两阶段）
# 注：research 手工 profile 已弃用；回放/录制/团队预检统一用 deep-research（tools/channel/boot-run.sh 维护版本面），残留的 research 档不再扩用。

node checks/smoke/snapshot-replay.entry.ts --read-only --layers a,b   # keyless 回放冒烟（须先 source tools/env.sh，端口 3103）：CI job `snapshot-replay` 跑同一条 A/B；场景集由 snapshots/replay/research-face/snapshot.json 声明（研究角色集与盘上 presets/ 对账；方法编辑不属 run 生命周期）——逐场景 A 通路（哨兵 + turn/end completed）+ A·spine 回环脊柱 + 声明 `workspaceFinal` 的 A·world 终态世界树 + B 组装请求 diff（persona 全文 + 全部 request/header + 四处 user/message 注入；两侧投影态逐字比，D63）；`--layers c` + 声明了 renderExpected 的场景做 C 渲染金标准比对（C 本地/里程碑）；`--scenario <id>` 单场景；三类重写都须 `--why <载体>`：`--refresh-sidecars`（persona / 工具表，keyless）、`--update-expected`（渲染）、`--update-workspace-expected`（终态世界树，独立 oracle）
node --import tsx/esm tools/record/record-role-fixture.ts --role <scout|analyst|critic|lead>   # 角色组装面 fixture 录制（真模型档一次性：`deep-research` profile（与回放同域，boot-run 维护版本面）+ 哨兵「探针完成」收尾 + 日志静默判定；录制品人审后入库 + 在场景声明登记 source 身份，此后 keyless 永久回放）
node checks/run-gates/run-accept.ts <bundle>   # 交付验收原子动作：门 A + 证据审计 + 未来日期 sanity → acceptance.md；--archive 才归档
node tools/clean/runtime-clean.ts [--audit] [--cache] [--prune-home] [--older-than 14] [--yes]   # 运行区审计与清理：默认 dry-run，--yes 才删；四桶契约/滚动裁剪/在飞锁保护/四档套路 = docs/contracts/runtime-layout.md
node checks/run-gates/evidence-audit.ts <bundle>|--latest  # 证据溯源审计（**须先 source tools/env.sh**：它锚定本仓 dev home，DSH_HOME 指向别处即自拒）（keyless：URL/摘录/final 链对会话日志机械对账 → audit.md；CRITICAL 即 exit 1）
node checks/run-gates/node-gate.ts <bundle>|--latest [--sessions <dir>] [--write]  # 节点交接契约门（keyless：交付两门 = §Decisions 拍板行 + present 声明；RED = exit 1 / UNATTESTED = exit 2；默认只读，--write 才落 bundle node-gate.md）
node checks/run-gates/schema-scan.ts [<bundle-dir>…]     # schema 保真度扫描（keyless：八节点输出件在场断言；断代定红——新 run 按 `schema` 整数（低/高版本都判红），旧场按 contract 日期（契约日 2026-09-29）；现行形态违约 = exit 1，契约前/旧场如实报告不计红；默认扫 archive 全量）
source tools/env.sh && node probes/behavior/entry-chain-probe.ts    # 入口链探针（真模型档：授权范围、RFC 条件、开发环路径三问；词面断言与原文留档人工复核）
source tools/env.sh && node probes/behavior/discipline-probe.ts     # 纪律行为探针（真模型档：A2 超界 / B1 差集 / 收活缺件·UNVERIFIED / 计划确认卡·quick_factual 免发互补对五场景标记断言——先读技能正本再作答；--scenario <id> 定向；留档人工复核）
node packages/deep-research-pack/scripts/doctor.mjs --workspace <dir>   # 安装形状诊断（pack 自带 bin：引擎/profile/安装副本/配置行/工作区/凭据；不安装、不启动、不装载插件）
```

CI 另跑 `run-accept.e2e` / `pack.e2e` / `doctor.e2e`；逐件命令索引 = [checks/README](../../checks/README.md)（本块是操作入口，不是全量清单）。

真模型冒烟/探针/录制器一律在 `runtime/smoke-workspace/e2e-*` 沙箱里建会话（成功自清、失败/`--keep` 留现场；dev home 只读 seed），整条 run 的 E2E 用 `runtime/instances/`；测试 run bundle 不进 `research-workspace/`。口径 = [runtime-layout](../contracts/runtime-layout.md) §3，清理 = 同页 §4。

档位词汇（keyless / 真模型档）与密钥定义 = [AGENTS.md §硬红线](../../AGENTS.md)；脚本头注各带设计依据
与 RFC 出处。

五条与面选择同级的纪律（前三条 = `_agent_ready_development` 吸纳，2026-09-25；后两条 = 姊妹仓
`ai_dsh_assitant` 借入，2026-10-05，钉版见 [reference/external.md](../reference/external.md)）：

- **先加载匹配的开发技能**：任务命中 `.agents/skills/` 某条 description（换 pin / 加角色 /
  写门禁 / 跑 run / 改轨道 / 交付自审 / 复现间歇缺陷 / 用探针——清单 = 盘上 `.agents/skills/`）→ 先读该 `SKILL.md` 全文再动手，不从摘要猜流程；
- **查询实际配置树，别从源码猜部署**：`pnpm dsh --profile deep-research --dump-config` 是
  profile/bundle/patch 叠加后的官方查询（"会加载什么"）；`boot-run.sh` 的漂移检测管另一问
  ——"镜像是否等于 pack 源"；
- **未运行项如实分开**：交付报告里"未跑"与"通过"分列（例：无凭据自动跳过的 e2e 不算验过
  真实 provider，mock 测试不能替代真实入口证据）。
- **互补案例规则**：断言是条件命题（"仅当 X"）时，证据必须含非 X 的互补案例——只覆盖单一
  状态的证据集抓不到状态 bug（姊妹仓实案：首屏证据全是空会话，"仅空会话渲染"看似证毕，
  实则全状态渲染）；
- **仪器对准目标，不对准跑者**：检查脚本扫描的对象必须显式锚定目标 home / 目录——扫错
  对象会拿无关残留凑绿（本仓 evidence-audit 锚定 dev home 自拒是同精神实例）。

## 3. 开发环境

fresh clone 一次性准备（submodule / `pnpm install` / `source tools/env.sh` / `vendor-build.sh` / 凭据 / 端口约定）已独立成可执行教程，见 [guides/bootstrap.md](./bootstrap.md)。常用环境铁律摘要：

- **双 home + 裸 `dsh` 拦截**：`source tools/env.sh` 将 `DSH_HOME` 重定向到 `runtime/harness-home/` 并拦截全局 `dsh` 指向本仓 `vendor/dsh` 源码。
- **换 pin 后先构建**：`bash tools/build/vendor-build.sh --clean`（全流程 = [bumping-vendor-pin 技能](../../.agents/skills/bumping-vendor-pin/SKILL.md) §2/§4）。
- **run 通道**：`node tools/channel/run-driver.ts up`（底层 = `bash tools/channel/boot-run.sh`），用法见 [run-ops.md](./run-ops.md)。
- **提交门禁**：`source tools/env.sh` 幂等启用 `tools/hooks/pre-commit` 与 `tools/hooks/pre-push`（commit = `set -euo pipefail` + 暂存面改动路由与静默背压——改 `packages/deep-research-pack/src/**` 自动带上 `semantic-guardrails`，红灯或 `executed_tests == 0` 即拦 commit，`PRE_COMMIT_FULL=1` 可跑全量；push 前只跑增量 `pnpm typecheck`，全量归 Push CI，教训见 [agent-friendly-polish Note 教训 4](../../notes/archived/process/2026-09-24-agent-friendly-polish.md)）；应急 `--no-verify` 须在 commit message 说明跳过的面与理由。
- **模块编译缓存**：`tools/env.sh`、`tools/hooks/pre-commit` 与 `tools/hooks/pre-push` 在 `NODE_COMPILE_CACHE` 未设置时默认注入 `${XDG_CACHE_HOME:-$HOME/.cache}/node-compile-cache`（保留既有覆写与空串关闭，不执行 `mkdir`）；CI 经 `.github/actions/setup-vendor/action.yml` 与 `.github/workflows/release-anchor.yml` 重定向到 `${{ runner.temp }}/node-compile-cache`（不做 `actions/cache` 持久化；决策与重评估条件 = [NODE_COMPILE_CACHE Note](../../notes/implemented/process/2026-12-27-node-compile-cache-adoption.md)）。

## 4. 收尾程序（同 diff，五件）

收尾前置（§0 验收门 + 反馈门③）：按本轮授权与已有验收判据逐项核对；适用判据全部有实际证据，未运行或受阻项明确列出。存在 RFC 时同时确认实现没有偏离获批内容。存在 `_backlog` 卡时，收尾与卡的去向/载体同变更：`待落地` 只选去向（不写 Note）；先按 [收件判据](../../notes/README.md#何时写一篇) 选载体——无独有规则则 `none`，`implemented` 才与交付同变更写 Note 并归档，`proposed` 与 RFC 成立同变更归档（RFC 毕业才写 implemented），具防复犯价值的否决（`rejected`）须同变更写否决 Note、挂入所属活 `docs/` 并归档。

1. docs 只写 now：改过的语义面同步对应文档（合同随代码同 diff；新持久决策落 `notes/` + 原地挂靠所属合同页）；
2. 若本次交付承载持久决定理由（直接落盘，或由 `proposed/` RFC 毕业改写为已交付事实），同变更写/迁 `notes/implemented/<class>/`。骨架遵循 [notes/README §文件格式](../../notes/README.md#文件格式)（`# Agent Note:` / `Status: implemented` / `## Problem` / `## Decision` / `## Alternatives considered` / `## Consequences`，按需附现在时 `## Verification`），取代与复活核销见 [notes/AGENTS](../../notes/AGENTS.md)；并非每项交付都要求 Note；
3. `pnpm verify` + `pnpm test` 全绿（涉及面按 §2 加跑；跨面、门禁或发布锚改动按 `reviewing-a-delivery` 独立复核并反向验证「打完本版 tag 后下一轮升版是否死锁」）；
4. 入口链探针（条目改动面含根/子树 AGENTS 或入口链时必跑，否则按节奏）——机械版：`source tools/env.sh && node probes/behavior/entry-chain-probe.ts`（真模型档；真值机械抽取 + 软断言；无凭据时退化为语义版人工）；
5. commit（窄证据切片：只提交本条目相关改动；pre-commit 钩子自动复跑 verify+tests 拦红灯——§3）；push 前由 pre-push 自动跑增量 typecheck，全量 CI 仍是最终裁决。

## 5. 密钥

- 独立真模型档 = `tests/checks/shared/smoke-contract.test.ts` 的 REAL_MODEL 闭集（成员以测试为准；`tools/record/record-role-fixture.ts` 是单独录制工具，完整 run 属 L4）；手动 CI 通道 = `.github/workflows/model-smoke.yml`（`workflow_dispatch`；缺 secret 由脚本 preflight exit 2 硬失败；不进 PR）。
  调用凭据可在开发 home 配置（根 [AGENTS §硬红线](../../AGENTS.md)）。CDP `--ask` 按当前会话档位；
  永不提交密钥；
- L1 真挂载无模型调用、无凭据可跑；L2 安装验收无模型调用并使用 `--install-only`，默认 doctor 仍检查凭据在场；
- web 搜索无需独立 key（D9 实证）：与 chat 同一把 `DEEPSEEK_API_KEY`。

## 6. 中断恢复（开发通道：上个 Agent 干到一半死了，下一个怎么接）

按本轮授权与真实工作痕迹恢复，不维护第二份控制状态：

1. 用户当前请求及仍有效的授权范围；
2. 若适用，读取问题卡、已批准 RFC 或工作记录，不假定每项工作都有这些载体；
3. `git log`、`git status` 与工作树，确认已提交和未提交的实际进度，先解决记录与现场不一致再继续。

研究 run 通道的恢复另有程序：[guides/run-ops.md §5](./run-ops.md)，以 run bundle（`drt_<slug>/`）文件事实为准。
