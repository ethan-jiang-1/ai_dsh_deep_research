# 工程治理、意图载体与维护面合同（Policy）

> 本页拥有本仓三条治理合同的现行正本：① **DSH 纪律载体分工与自定纪律**（逐源三态明细表住 [reference/discipline-matrix.md](./reference/discipline-matrix.md)，机读对账住 [reference/alignment-ledger.json](./reference/alignment-ledger.json)）；② **意图载体边界与单向依赖律**；③ **维护面合同（`checks/` = judge、`probes/` = show、`tools/` = operate）**。
>
> **单向依赖律**：`docs/` 是核心思想主干，可依赖 `notes/`（已定/拟定决定）与源码，不依赖 `_backlog/` 的历史探索卡与具体方法（仅允许链接 `_backlog/triggers.md` 与池入口文档）。

---

## 一、DSH 纪律载体分工与自定纪律

源头 = `vendor/dsh` pinned submodule（tag `dsh-v0.3.0-rc.4`，绝对只读铁律；仅可在人类确定性显性要求下通过同步官方上游调整，正本 = [AGENTS §硬红线](../AGENTS.md#dsh-源码机制权威在哪)，本次升 pin 决策见 [vendor-pin-bump-030rc4 Note](../notes/implemented/process/2026-12-18-vendor-pin-bump-030rc4.md)）。全部源面逐条三态（照搬 / 带证据适配 / 不适用+触发）与升 pin 重审清单见 [reference/discipline-matrix.md](./reference/discipline-matrix.md)。

### 1.1 载体分工（规则改在哪，不复制）

| 载体 | 擅长回答 | 不能替代 | 本仓实例 |
|---|---|---|---|
| `AGENTS.md` | 每轮必须遵守什么 | 情境化长流程、全档命令表 | 入口链、布局表、最小命令表、红线 |
| `docs/` 合同面 | 系统**现在**是什么、怎么用 | 决策历史 | `architecture`、`testing`、`policy`、`contracts/`、`guides/` |
| Skill（`.agents/skills/`） | 面对某类任务怎样调查、判断、验证 | 确定性 pass/fail | 换 pin / 加角色 / 写门禁 / 跑 run / 改轨道 / 交付自审 / 复现间歇缺陷 |
| 门禁与契约测试 | 一个可机械条件是否满足 | 意图与设计质量 | `checks/verify/verify.ts` + `tests/` |
| Agent Note（`notes/`） | 为什么这样决定、放弃了什么 | 当前 API 的唯一说明 | `proposed`（拟定）/ `implemented`（现行）/ `archived`（冻结）/ `rejected`（否决） |
| 运行区记录 | 这次实际发生了什么 | 可复现的回归证据 | `drt_*` bundle、会话日志、仪表盘投影 |

组合使用判据：规则改变 → 只改规则 owner；Skill 只**链接** owner 不复制；门禁只判机械条件，语义判断留给交付自审与用户验收。

### 1.2 本仓自定纪律（非 DSH 源）

| 纪律 | 落点与依据 | 机械把守 |
|---|---|---|
| 测试文件名 = 证据车道 | [tests/AGENTS](../tests/AGENTS.md) / [checks/AGENTS](../checks/AGENTS.md) / [checks/README](../checks/README.md) · [命名车道 Note](../notes/implemented/testing/2026-11-13-test-naming-lanes.md) | [test-lanes](../tests/checks/shared/test-lanes.test.ts) / [smoke-registry](../tests/checks/test-infra/smoke-registry.test.ts) / [smoke-oracle-surface](../tests/checks/test-infra/smoke-oracle-surface.test.ts) / `layering` ④ |
| 三环四账五关 | [testing.md](./testing.md) · [三环四账五关 Note](../notes/implemented/testing/2026-11-13-test-strategy-operating-model.md) | [test-lanes](../tests/checks/shared/test-lanes.test.ts) / [smoke-registry](../tests/checks/test-infra/smoke-registry.test.ts) / [smoke-oracle-surface](../tests/checks/test-infra/smoke-oracle-surface.test.ts) / [ci-jobs](../tests/checks/test-infra/ci-jobs.test.ts) / [docs-consistency](../tests/checks/repo/docs-consistency.test.ts) |
| 根目录准入（顶层白名单 + untracked scratch 面，新增须先与人商量） | [git-boundary.md](./contracts/git-boundary.md) §根目录准入 · [root-layout Gate Note](../notes/implemented/process/2026-12-09-root-layout-gate.md) | `root-layout`（[f-repo.ts](../checks/verify/gates/f-repo.ts) + 登记簿 [checks/root-layout.json](../checks/root-layout.json)） |

---

## 二、意图载体总图（意图从哪进、从哪出）

对照物 = DSH SDLC 参考卷 `09-intake-and-work-items.md`（仓外语料，钉版登记 = [reference/external.md](./reference/external.md)）；本仓按单人文件工作流适配，不承接 GitHub Issue/Project 状态机。

### 2.1 载体清单

| 载体 | owner（规则正文） | 拥有的唯一事实 | 适用条件 | 出场方式 |
|---|---|---|---|---|
| [`_backlog/issues/`](../_backlog/issues/README.md) 问题卡 | [_backlog/README](../_backlog/README.md) | 问题、目标、已知与未决、结论和去向 | 需要跨轮澄清或留存问题判断；不是实施前置 | 按 [_backlog/README](../_backlog/README.md) 结论去向与 [notes/AGENTS](../notes/AGENTS.md) 收件规则选载体后归档 |
| [`_backlog/bugs/`](../_backlog/bugs/README.md) 缺陷卡 | [_backlog/README](../_backlog/README.md) | 已发现但本次不修的缺陷 | 确认暂不修；翻「修复就绪」即自带 P1/P2 修复授权（[backlog 制度 Note](../notes/implemented/process/2026-10-12-backlog-process-borrow.md)，P0/触面走等人拍板） | 修复或查明未修后归档；修完写 `json fix-evidence` 并与代码/测试同变更 |
| [`_backlog/research/`](../_backlog/research/README.md) 调研 | [_backlog/README](../_backlog/README.md) | 按研究题组织的长篇证据；题名页记消费者与产出的卡 | 需要保留并服务问题判断 | 整个研究题目录在最后一张活跃卡离开时归档 |
| [`_backlog/methods/`](../_backlog/methods/README.md) 探索方法 | [_backlog/README](../_backlog/README.md) | `_backlog/` 推敲期内部按需使用的澄清/查证/去向方法（`docs/` 不直接依赖具体方法） | 仅在 `_backlog/` 内部处理未决问题时按需加载；不是实施授权 | 演进为全仓持久规范后沉淀进 `docs/` 或 `notes/` |
| [`_backlog/triggers.md`](../_backlog/triggers.md) | [_backlog/README](../_backlog/README.md) | 工作中可直接观察到的重议条件 | 仅当遗漏会导致重犯，且触发能在正常工作中遇到 | 条件到场后按新决定重进；否则由 owner 保留结论 |
| `_backlog/_archived/` 归档与代谢 | [_backlog/README](../_backlog/README.md) · [_backlog/AGENTS](../_backlog/AGENTS.md) | 归档池热窗（L0）、冷账本（L1）与 Git 历史还原（L2） | 按分池热窗与硬入链保护收敛工作树规模（[归档代谢 Note](../notes/implemented/process/2026-12-13-backlog-archive-metabolism.md)） | 热窗与 `suspended_*` 常驻；超窗经 `pnpm backlog:gc` 出树入账，`pnpm backlog:history` 按需还原 |
| [`notes/proposed/`](../notes/proposed/) RFC | [notes/AGENTS](../notes/AGENTS.md) | 需要显式评审的持久决定提案 | 该决定需在实现前持久化并评审；不是所有工作都需要 | 经批准实施后正文改写并迁 `implemented/`；否决则入 `rejected/` |
| [`notes/implemented/`](../notes/implemented/) | [notes/README](../notes/README.md) | 已交付决定理由及验证 | 持久决定理由不能由代码、测试或现有文档说明 | 不再指导未来变更时冻结归档至 `archived/` |
| [`notes/archived/`](../notes/archived/AGENTS.md) 冻结层 | [notes/archived/AGENTS](../notes/archived/AGENTS.md) | 已冻结历史记忆 | 仅作历史上下文，不再指导未来决策 | **免扫出链**（`md-links` / `md-anchors` 跳过单篇出链），仓根 `.rgignore` 屏蔽默认搜索；活面入链由 `archived-note-pointer` 与 `checks/archived-note-pointers.json` 把守；核心架构负知识留活跃不按年龄归档 |
| `notes/rejected/` | [notes/rejected/AGENTS](../notes/rejected/AGENTS.md) | 有防复犯价值的否决决定（含重启条件） | 明确否决且极可能被重提的诱人方案 | 须被所属活 `docs/` 入链（`note-owner` 把守，杜绝孤岛）；局部复活时原地收窄并与新 owner 互链，完整复活落地后吸收独有理由、删除旧件并同步清理合同入链 |
| 事故复盘（冻结在 `notes/archived/`） | [notes/README §事故复盘](../notes/README.md) | 事故叙事唯一入口：症状 / 为什么没早发现 / 根因 / 修复 / 新增防线 | 达到“bug 到达了不该到达的地方”；已结案 | 防线落 [testing.md](./testing.md) / `triggers.md` 后冻结进 `archived/` |
| 代码 `TODO` / degraded 观察项 | 所属代码文件 | 局部实现缺口 | 具体、局部且不需要跨轮问题分析 | 修复后移除 |
| 用户直派 | 当前请求 | 当轮授权范围 | 用户明确提出工作 | 按授权范围交付；持久决定按 notes 规则记录 |

### 2.2 结论去向流转

```text
用户请求 ── 已授权 ─────────────────────────────→ 按范围直接执行
     │
     └─ 需澄清/查证/比较/留存 ─→ issues/ ←→ research/ methods/ bugs/
                                          │
                                          └─ 结论确定 → 选择去向（_backlog/README + notes/AGENTS）
                                               ├─ 决定本身是交付物 → implemented Note → 卡归档
                                               ├─ 决定绑定实施 → 卡留活跃 → 交付变更 → implemented Note → 卡归档
                                               ├─ 需实施前评审 → proposed RFC → 毕业 → implemented
                                               ├─ 不做 → rejected（有防复犯价值 → 同变更挂活 docs/）/ none
                                               ├─ 并入已有 → none（若实证否决诱人错路 → 回写 owning Note 或另出 rejected）
                                               └─ 延后 → deferred（triggers.md / owning note / 明确 none；伴生否决同上）
```

Backlog 不是实施前置门，RFC 不是普遍实施要求；未裁决的推敲留在 backlog。卡的交接门 = `待落地`（准备进开发，不是授权）；`proposed` 卡在 RFC 成立时归档、`implemented` 卡留到交付并与 Note 同变更。结论去向不转移质量责任：业务验收与产品可接受性（P0/触面例外）归用户；严重级分诊与技术证据归 agent。状态机 = [_backlog/AGENTS](../_backlog/AGENTS.md)；收件规则 = [notes/AGENTS](../notes/AGENTS.md)。

### 2.3 与参考卷的适配与分流接口

| 维度 | 参考卷 | 本仓适配 |
|---|---|---|
| Issue 与远端协作 | GitHub Issue / Project / PR 状态 | 单人仓文件卡；不引入远端协作系统 |
| 需求整理 | 问题澄清、查证、综合与结论去向 | `issues/` + 按需 `methods/` + 消费者导向 `research/` |
| 执行顺序 | tracker 状态机 | 会话内 plan/todo，仅组织已授权工作，不设仓库任务队列 |
| 计划与提案 | 会话内计划与仓库决策记录分开 | DSH Plan Mode 仍是会话内呈批；RFC 只用于需要显式评审的持久决定 |
| 验收 | 条件化证据判断 | 复用本仓证据 owner 与命令；见 [guides/dev-loop.md](./guides/dev-loop.md) 与 [testing.md](./testing.md) |

---

## 三、维护面合同：judge / show / operate

> **词汇隔离**：本节的「面」只指维护面——一个入口主要产出什么、会不会动你的世界；不指 [testing.md](./testing.md) 的 L0–L4 评估面。
> 决策依据 = [维护面三分 Note](../notes/implemented/process/2026-11-16-maintenance-surface-taxonomy.md)（分类法）· [根名统一 Note](../notes/implemented/process/2026-11-16-surface-root-unification.md)（根名统一）；目录门户 = [probes/](../probes/README.md) · [checks/](../checks/README.md) · [tools/](../tools/README.md)。

### 3.1 两层与三面

根名即动词：`checks/` = judge、`probes/` = show、`tools/` = operate（三仓同骨架）。判一个入口只问：**它主要产出什么？** 裁决 → judge，证据 → show，持久状态 → operate；名字与产物冲突时以产物为准，并登记进例外表。

| 层 | 判据 | 住哪 |
|---|---|---|
| **oracle 层**（test 层，非面） | 由 `pnpm test` 的 runner 跑（Vitest 4 单进程：`test:spec` + `test:checks` + `test:vendor` + `test:mcp`） | `tests/`、`mcp/tests/` |
| **entry 层** | 要自己起命令、进程或浏览器（`test:e2e`/`test:entry` 由 [`checks/test/run-lane.ts`](../checks/test/run-lane.ts) 调度） | `probes/`、`checks/`、`tools/` |

| 面 | 主要产出 | 红了意味着 | 谁消费 |
|---|---|---|---|
| **judge** | 裁决 | 放行被挡：有人据此退回 | hook / CI / 验收 |
| **show** | 证据 | 有人来看看，不挡变更 | 人、诊断者 |
| **operate** | 持久状态（**run** = 起/复用进程；**act** = 持久改动） | 世界没到目标态 | 环境 / 仓库 / 发布物 / 生成物 |

**「会红」不等于 judge**：探针也给 PASS/FAIL，但没有 hook/CI/验收吃它的红，所以是 show。判定顺序（第一条命中即止）：① 生命周期（`状态：已耗` → 非面）→ ② 管道件（lib/driver/fixture/runner/生成器/support → 非面）→ ③ 主要产出 → ④ 混合件按终端产物、双模件按主产物、被 judge 调用不改变面 → ⑤ 仍冲突：**产物 > 失败语义 > 名字**。

### 3.2 本仓落点（三仓同骨架：checks / probes / tools）

| 根 | 面 | 装什么 | 不装什么 |
|---|---|---|---|
| `checks/` | judge | `verify/`、`smoke/`、`run-gates/`（含 run-accept / acceptance-check）、`release/`（release-check） | 只读投影（→ `probes/`）、导出与清理（→ `tools/`） |
| `probes/` | show | `behavior/` `browser/` 探针、`analyze/` 只读取证投影、`stream/` 预载仪器 | 裁决入口（→ `checks/`）、持久改动（→ `tools/`） |
| `tools/` | operate（run + act） | `channel/` run 通道与驱动、`build/` 环境与 vendor 构建、`record/` 录制与生成器、`release/` 导出与手册源、`clean/` 运行区与归档代谢清理、`test/` 测试静默包装与提交路由、`hooks/`（judge 例外）；`env.sh` 留根 = 配置入口 | 裁决（→ `checks/`）、只读投影（→ `probes/`） |
| `tests/` | oracle（非面） | `pnpm test` runner 的回归与门禁自测；服务三面，不是第四面 | 入口件（三面各自的家） |
| 启动配置 | 非面 | `tools/env.sh`、`tools/record/research.overlay.yml` 等 sourced 环境 / 生成物 | 不是入口，不进面计数 |

非面支撑：`checks/lib/` 是**维护层公共库**（judge/show/operate 共享，按消费者域分组）；`checks/test/` runner、support、配置 JSON 与消费者同根。各根 README 首屏承载同一份定位（受 `surface-claims` 门禁校验）。

### 3.3 例外清单

未列出的件按所属组的面。路径是事实源，行动前照它去读。

| 路径 | 面 | 理由 |
|---|---|---|
| `probes/analyze/watch-run.ts`、`probes/analyze/session-events.ts`、`probes/analyze/run-dashboard.ts`、`probes/analyze/stream-diagnostics.ts`、`probes/analyze/provider-error-stats.ts`、`probes/analyze/plan-card-stats.ts`、`probes/analyze/session-replay.ts`、`probes/analyze/scene-capture.ts`、`probes/analyze/run-inventory.ts`、`probes/analyze/unconsumed-evidence.ts`、`probes/analyze/bundle-sessions.ts`、`probes/analyze/live-incident.ts`、`probes/analyze/backlog-history.ts`、`probes/analyze/eval-compare.ts` | show | 只读投影/诊断/回放/历史冷指针还原/探针汇总对比；exit 1 是超时、标题歧义、零绑定或对比未过，不是裁决 |
| `checks/run-gates/run-accept.ts`、`checks/run-gates/acceptance-check.ts` | judge | 交付验收原子动作 / 收活判据；红 = 不放行 |
| `tools/clean/runtime-clean.ts`、`tools/clean/backlog-gc.ts` | operate（act） | 清理运行区或按热窗代谢 `_backlog/_archived/`；默认 dry-run，`--yes` / `--apply` 才删 |
| `tools/release/export-dist.ts`、`tools/release/market.ts`、`tools/release/export-handoff.ts` | operate（act） | 产出 `_dist/` 工件 |
| `checks/release/release-check.ts` | judge | 发布前版本/tag 一致性裁决 |
| `tools/release/product-manual.md` | 非面（数据） | 手册源，被 `readme-shape` / `dist-manual-version` 门禁消费 |
| `checks/verify/context.ts` | 非面（助手） | 门禁共享助手（路径常量 / `gitOnce` / `trackedFiles`），不作判定 |
| `checks/test/run-lane.ts` | 非面（runner） | 车道调度 |
| `tools/test/run-silent.ts`、`tools/test/pre-commit-scope.ts` | 非面（管道件） | 静默测试背压包装与 `pre-commit` 暂存改动面路由，消费 `checks/lib/` 纯判据 |
| `checks/lib/*` | 非面（实现） | 维护层公共库：judge/show/operate 共享，按消费者域分组 |
| `checks/smoke/*.support.ts` | 非面（support） | 夹具/支援件 |
| `checks/smoke/registry.json` | 非面（数据） | 车道登记表 |
| `checks/doc-budgets.json`、`checks/archived-note-pointers.json`、`checks/test-path-redirects.json` | 非面（数据） | 门禁消费的配置与登记簿 |
| `probes/_index.ts` | 非面（生成器） | 索引生成/校验；`probe-registry` 用同一渲染对账 |
| `probes/stream/llm-stream-tee.cjs` | 非面（驱动） | 预载仪器，判据不适用；probe-index / probe-registry 按路径排除（`NON_PROBE_PATHS`） |
| `tools/env.sh`、`tools/record/research.overlay.yml` | 非面（配置 / 生成物） | sourced 环境 / `render-overlay` 的产出 |
| `tools/channel/llm-socket-isolation.cjs`、`tools/channel/dev-tab-diag/index.ts`、`tools/channel/dev-tab-diag/client.js` | 非面（驱动） | `NODE_OPTIONS` 预载（socket 隔离）与 dev-overlay 黑匣子诊断插件 |
| `tools/channel/check-session-locks.ts` | 非面（预检助手） | `boot-run-body.sh` 启动前 `session.lock` 活持锁冲突发现（只读扫描 + fail-loud 提示） |
| `tools/build/vendor-host-bundle.config.ts`、`tools/build/vendor-typert-emit.ts` | 非面（管道件） | `vendor-build.sh` 的构建配置与产物生成 |
| `tools/channel/boot-run.sh`、`tools/channel/run-driver.ts` | operate（run） | 起/复用 run 通道 |
| `tools/channel/run-kickoff.ts`、`tools/channel/hitl-answer.ts`、`tools/build/bootstrap.sh`、`tools/build/vendor-build.sh`、`tools/record/record-asset-ledger.ts`、`tools/record/record-ci-oracle.ts`、`tools/record/record-role-fixture.ts`、`tools/record/render-overlay.ts`、`tools/record/render-test-index.ts`、`tools/record/render-docs-reference.ts` | operate（act） | 对活通道或仓库做持久改动：建会话发 kickoff、写 HITL provenance、装环境、产 fixture/索引/overlay/参考文档 |
| `tools/hooks/pre-commit` | judge | git hook 的产物是裁决：红则拦 commit |
| `tools/hooks/pre-push` | judge | git hook 的产物是裁决：push 前只跑增量 typecheck，红则拦 push；全量面归 Push CI |

## 已知限制与延后工作

- **旧根名与旧 `docs/` 路径只活在 redirect 账本**：冻结层旧链接经 `checks/test-path-redirects.json` 解析（链式，append-only）；老 clone 的 `core.hooksPath` 需重 `source tools/env.sh` 幂等恢复（`hooks-active` 门禁点名未激活态）。
- **合同桶不改名**：`tests/pack/contract/` 与 `tests/contracts/` 的二分规则见 [tests/AGENTS](../tests/AGENTS.md)；延后到下一次 pack 版本变更（[triggers](../_backlog/triggers.md)）。
- **`client-load.entry` 已清偿 god-script 债务（D60 第二轮）**：逻辑/坏回执/活流故障下沉至 `tests/cockpit/client/` 进程内套件（含 DSH `RemoteMock` 活流），`client-load.entry` 瘦身为薄装配冒烟。
