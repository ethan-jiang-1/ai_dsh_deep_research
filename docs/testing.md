# 验证宪法 — 评估五面、测试策略与落家规则

> 性质：**合同**（评估怎么判、改动配什么证据、检查落哪一层；只写 now）。改评估标准本身须同变更落决策 Note 进 `notes/`，不悄悄改；时变状态不住本文件。
> L0 全量门禁逐条台账 = [reference/gates-ledger.generated.md](./reference/gates-ledger.generated.md)（自动生成）；全量命令字典 = [reference/commands.md](./reference/commands.md)。
> 配套：[健康度体检 gap 修复 Note](../notes/implemented/testing/2026-12-27-health-audit-gap-remediation.md) · [三面散文卫生与评测真尺子 Note](../notes/implemented/process/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)。
> 制度依据 = [测试命名四车道 Note](../notes/implemented/testing/2026-11-13-test-naming-lanes.md) · [三环四账五关 Note](../notes/implemented/testing/2026-11-13-test-strategy-operating-model.md) · [制度化交付 Note](../notes/archived/testing/2026-11-13-test-strategy-institutionalization.md) · [验证层 Oracle 独立化 Note](../notes/archived/testing/2026-11-14-verification-oracle-hardening.md) · [守卫契约加固 Note](../notes/archived/bug-fix/2026-11-16-guard-contract-hardening.md) · [E2E 发现雷达与 DSH 原语下沉 Note](../notes/archived/testing/2026-11-29-e2e-as-radar-dsh-native-assets.md) · [场景证据层对齐 Note](../notes/implemented/testing/2026-11-30-snapshots-vendor-alignment.md) · [质量架构 v2 Note](../notes/archived/testing/2026-12-05-quality-architecture-v2.md) · [DSH 0.2.2 五件套 Note](../notes/archived/testing/2026-12-07-dsh-022-dev-tooling-adoption.md) · [DSH 0.2.2 第二轮六件套 Note](../notes/archived/testing/2026-12-07-dsh-022-dev-tooling-round2.md) · [ts-02 测试树收敛 Vitest 4 Note](../notes/implemented/testing/2026-12-07-ts-02-tests-vitest-convergence.md) · [门禁入口指纹/出口理由/账本刻度 Note](../notes/implemented/testing/2026-12-09-gate-entry-exit-scale.md) · [门禁观测面与逃逸归因 Note](../notes/archived/testing/2026-12-09-gate-observability-and-attribution.md) · [研发流程尾部治理 Note](../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md) · [交付守卫与 pre-commit 路由修复 Note](../notes/implemented/testing/2026-12-14-harness-p0-guard-routing-vendor-merge.md) · [冒烟槽位减负与 escape-rate-ledger 生成 Note](../notes/implemented/process/2026-12-14-harness-smoke-slot-rebalance-and-escape-gen.md) · [DSH 真源差分与内存变异器 Note](../notes/implemented/testing/2026-12-14-harness-vendor-diff-matrices-and-inproc-mutator.md) · [classics 批复盘预防资产 Note](../notes/implemented/testing/2026-12-20-classics-prevention-assets.md) · [提交期质量与深缝层收口 Note](../notes/implemented/testing/2026-12-21-quality-at-commit-deep-seams.md) · [多仓同机测试 CPU 预算与让路 Note](../notes/implemented/testing/2026-12-24-test-cpu-worker-budget-and-nice.md) · [Markdown token-stream oracle、逐 occurrence 豁免账本与 Critic L4 校准 Note](../notes/implemented/testing/2026-12-25-mdast-markdown-oracle-and-type-escape-closure.md) · [行为探针去考场痕、Transcript 核真与噪底 Note](../notes/implemented/testing/2026-12-26-eval-decontamination-and-noise-floor.md)。

| 想找什么 | 直达节 |
|---|---|
| L0–L4 五面定义与最小真检查 | [§1. 五个评估面](#1-五个评估面l0l4) |
| 选哪一层测 / 四账五关 / Oracle 独立化 | [§2. 测试策略](#2-测试策略三环四账五关与-oracle-独立化) |
| 命名即车道与新检查落家顺序 | [§3. 词汇桥与落家序](#3-词汇桥owner-轴与新检查落家序) |
| 负面判据与里程碑门矩阵 | [§4. 负面判据](#4-负面判据任一出现--框架不合理触发重构而非堆功能) · [§5. 里程碑矩阵](#5-里程碑--面-矩阵与-goal-续驶判定) |

## 0. 一句话与权威血缘

证据要匹配**失败类**，不是匹配「测试金字塔」或「改了几个文件」。先归类，再选最便宜但确实能看见该失败类的层；先证明它会红，再交付绿；拿不准就写「显式未覆盖」，不拿绿冒充充分。

| 原则 | 权威出处 |
|---|---|
| 完成定义 = 该面最小"真检查"通过；发现权在代理一侧 | company repo D15（依据 vendor `docs/testing.md` + postmortem 0001–0003） |
| no-key 测试只证明管道通；with-key 才证明 agent 真的能用 | vendor/dsh `docs/testing.md` "with-key policy" |
| Verify the world, not the self-report（断言重读文件/重跑命令，不信自述） | vendor/dsh `docs/testing.md` |
| 真入口路径 = 发布产物（npm pack → 干净 profile → plugin add → 真会话） | vendor/dsh `docs/testing.md` + company `docs/release.md` |
| 真模型/真浏览器不进 keyless 回归（layering 守卫防混） | company `tests/layering.spec.ts` 模式 |
| 每条新门禁带反证：先注入回归看红 → 还原 → 绿 | vendor/dsh `docs/testing.md` "A guard only guards if…" |
| 挂载失败只有真会话抓得到（dump/roster 看不见） | company postmortem 0001 → `preset.e2e.ts` |

---

## 1. 五个评估面（L0–L4）

每面 = 一个可独立判定的检查域。**面与面不互抵**：L4 绿不能补 L0 红。探针（根 `probes/`）**不是第六个评估面**：它是 L1/L4 的证据工具，定义与操作 = [guides/probe-playbook.md](./guides/probe-playbook.md)。

**本地可跑性单独的判定面**：四条承重证据（① 静态 / ② 真挂载 / ③ 真浏览器 / ④ 干净室安装）的前置齐备度由 `node checks/lib/harness/baseline-preflight.ts` 只读判定（每行给「能不能跑 + 缺什么 + 用哪条命令补」；`bash tools/build/bootstrap.sh --check` 已内嵌全表）。预检只证明「能开始跑」——绿仍由各入口的 `exit 0/1/2` 说话，未跑 ≠ 通过；`preset.e2e` 的 keyless 档拿 ② 行当前置，缺件即 `exit 2` 而非断言红。决定理由 = [接管体检的三处补口](../notes/implemented/process/2026-12-14-handover-baseline-preflight.md)。

### L0 结构面（机械门禁，keyless）

- **定义**：仓库结构、文件卫生、preset 声明完整性、vendor 铁律与静态契约等机械可查的不变量。
- **最小真检查**：`pnpm verify`（= `node checks/verify/verify.ts`，含 `pack-lint` 与 `client-vocab` L0 禁词门禁）+ `pnpm test`（Vitest 4 默认回归，含领域语义扫描）——两件均 keyless；`pnpm verify` 无构建，`pnpm test` 的 spec/checks 面解析 vendor peer 包与原生 addon，clean clone 先按 [bootstrap §1–§2](./guides/bootstrap.md) 建空 `research-workspace/` 并构建 vendor 产物。
  - **入口成本口径**：两条命令都有等价**直调形**（`node checks/verify/verify.ts` / `node_modules/.bin/vitest run --project spec --project checks --project vendor --project mcp`）。`pnpm` 在本仓的巨型 vendor workspace 上每次调用附 ≈5 秒起价（`pnpm --version` 实测 5–8 秒），`pnpm test` 现在以单进程直接跑四项目、不再嵌套三层。**分工：CI 口径 = `pnpm`（与 `ci.yml` 逐字一致，不许在日常改动里漂移）；日常收尾口径 = 直调**（`pre-commit` 早已是直调）。本机实测（2026-12-09，同会话 warm）：直调 verify 5 秒 / `pnpm verify` 10 秒。绝对值随机器与负载漂移，可比的是**同机相对差**——不要把绝对秒数当 CI 基线。
  - **多仓同机 CPU 预算与让路**：[worker-budget.ts](../checks/lib/test-infra/worker-budget.ts) 是唯一正本：测试 worker 预算 `max(1, min(4, floor(cores / 2)))`；`oxlint` 线程（含 `tsgolint` 的 `GOMAXPROCS`）在同一预算内按并发引擎数均分。`vitest.config.ts` 无条件设根级 `maxWorkers`，并在 POSIX 下 `nice 10` 自降优先级；`verify`、`run-lint`、`run-silent`、`src-coverage`、`gates.e2e`、`mutation.e2e`、`run-lane` 与 `pre-push` 同口径（Windows 跳过 nice）。
  - 逃生门 = `DR_TEST_WORKERS`、`DR_LINT_THREADS`、`DR_TEST_NICE`（`0` 关闭降权）。这是多仓同机的**让路**策略，不缩短单仓墙钟耗时；Vitest `isolate: true` 文件切换时旧 fork 异步退出、新 fork 并存，瞬时进程数可能高于 `maxWorkers`。决定与证据 = [多仓同机测试 CPU 预算与让路 Note](../notes/implemented/testing/2026-12-24-test-cpu-worker-budget-and-nice.md)。
- **加跑面**：
  - `pnpm lint`（standalone oxlint 快速无类型档检查 pack `src/`、`checks/`、`tools/`、`probes/`、`tests/`、`mcp/src` 与 `mcp/tests`，并对 `checks/`/`tools/`/`probes/`/`tests/`/`mcp` 严禁无用禁用指令（pack `src/` 的无用禁用由 `lint:type-aware` 承担）；完整 `typeAware` 与 `src/` 无用禁用由 `pnpm lint:type-aware` 承担 `packages/deep-research-pack/src`、`tests`、`mcp/src`、`mcp/tests` 与维护脚本面 `{checks,probes,tools}`）、`pnpm test:silent`（单行绿灯与防空跑包装）与 `pnpm test:vendor`（vendor 源码契约，fresh clone 可跑）；
  - `pnpm typecheck`（pack 双半类型面 + `mcp/` + `tsconfig.scripts.json` 脚本域 + 严格双面 `tsconfig.tests.{json,client.json}`；pack 与 tests 半需要 vendor 构建产物，Push CI 与 nightly 均执行）；
  - 改门禁时可 `--only=<gate[,gate]>`（按门禁短路，不再拉起同域其余门禁）并跑 `node checks/smoke/gates.e2e.ts --gate=<name>`（收尾仍须全量）；全量执行时 `pack-lint` 以异步子进程与同步域 A–F 并发，`allFiles()` 跳过 `runtime/` 与 `vendor/` 等运行态子树（详见 [研发流程尾部治理 Note](../notes/implemented/process/2026-12-13-ci-gate-harness-sweep.md)）；
  - 改驾驶舱（client 面，[contracts/client-ui.md](./contracts/client-ui.md)）默认回归由 `pnpm test` 内的 DSH 生产原语装配层（`browser-plugin.spec.ts` 挂真 `Context`/`SlotRegistry`/`LocaleRuntime`/`SidebarRightTabRegistry` 验 HMR-safety 与服务重载；`cockpit-truth-matrix.spec.ts` 覆 S1–S29 + 交付态坏回执矩阵）秒级覆盖；真浏览器薄装配层加跑 `node --import tsx/esm checks/smoke/client-load.entry.ts`（CI 加 `--seed tests/fixtures/client-load-home`；失败留 `runtime/smoke-workspace/client-load-*`；无交付目标 = exit 2 SKIP，主机不健康 = exit 2 NOT-RUN，未跑 ≠ 通过；所有浏览器入口均须接入 DSH `pageerror` 零异常守卫，由 `test-lanes` 把守），改英文主 tab 宽度布局再跑 `cockpit-locale.entry`（路由正本 = [guides/dev-loop.md §2](./guides/dev-loop.md)）。
- **门禁自动台账与反证口径**：全量门禁与自测覆盖自动生成于 [reference/gates-ledger.generated.md](./reference/gates-ledger.generated.md)（由 `gate-ledger-sync` 对账）。常驻反证 = [gates-cases.ts](../checks/lib/harness/gates-cases.ts) 的 `CASES`；结构性不适门禁列于 `NO_CASE_GATES`，由 `tests/checks/harness/verify-gates.test.ts` 反向对账。L0 门禁维持按域文件组织、不做全量 registry 重构（理由与复活条件见 [gate-registry 否决](../notes/rejected/process/2026-10-23-gate-registry.md)）。
- **契约回归索引（`pnpm test` 守卫族，全量映射见 [tests/INDEX.generated.md](../tests/INDEX.generated.md)）**：
  - **文档与导航**：`docs-consistency`、`docs-reference`、`navigability-contract`、`readme-manual-commands`、`install-copies`；
  - **run 与数据面**：`run-bundle-charter`、`schema-scan`、`verdict-audit`、`findings-contract`、`review-contract`、`protocol-core`、`data-plane-invariants`；
  - **pack 与内容**：`content-injection`、`template-contract`、`content-disclosure`、`presets-wiring`、`content-coverage`、`role-consumer-matrix`、`host-projection-plugin`、`bundle-composition.vendor`、`skill-parser-contract`；
  - **驾驶舱与客户端**：`test-surface`、`module-entrypoint-graph`、`client-domain-graph`、`client-effect-return`、`no-unused-code`、`browser-plugin`、`cockpit-truth-matrix`、`tabs-fault-matrix`、`run-property`、`plan-mdast`；
  - **车道、静态防线与发布**：`test-lanes`、`smoke-oracle-surface`、`smoke-cost-budget`、`ci-workflow`、`shipped-surface`、`release-anchor`、`scripts-typecheck`、`semantic-guardrails`。
- **通过判据**：全绿；门禁自动台账与 `tests/` 守卫完整同步。**何时跑**：每轮 goal 续驶必跑。

### L1 挂载面（真挂载 = preset 类改动的完成定义）

- **定义**：每个研究角色 preset 在**真 DSH 会话**里挂载成功——persona 生效、skills 可见、工具面齐全（dump/roster 可见不算）。
- **最小真检查**：`node checks/smoke/preset.e2e.ts`——keyless 预检 + 真会话档（`DSH_SMOKE_REAL=1`；落地证据 = [L1/L2 绿灯 Note](../notes/archived/testing/2026-09-24-l1-l2-green.md)）。
- **通过判据**：全部角色真挂载绿。**何时跑**：preset 内容/结构改动及里程碑必跑。

### L2 安装面（真实安装形状）

- **定义**：插件以用户实际获得的方式可用——`npm pack` 产物完整，装进**干净 profile** 成功，起会话可用，client 半在场。
- **最小真检查族**（命令正本 = [guides/dev-loop.md §2](./guides/dev-loop.md)）：
  - **发布面/显示面**：`node checks/smoke/lifecycle.entry.ts`（`market.json` 校验 → 装 tarball → dump → 真启动 + token 换 cookie 首页 200 → `readPluginMeta` 中英元数据 → `remove` 回落）；
  - **安装与首启（[contracts/run-forms.md](./contracts/run-forms.md)）**：`release.entry.ts`（`npm pack` → 重建 profile → `plugin add` → doctor `--install-only` → 安装域会话断言）+ `product-boot.entry.ts`；
  - **诊断**：`doctor.e2e.ts`（安装形状判据：缺 pack/engines 不匹配/坏设置/不改写 profile 依赖；运行时装载另由真启动证据承担）。
- **通过判据**：pack 清单与 `files` 一致、安装零缺失警告、roster 三态正确、首屏可达、`lib/client.js` 在场、端口释放无残留。**何时跑**：包结构、startup/client 恢复、release 改动及里程碑必跑。

### L3 领域面（Deep Research 方法论完整性）

- **定义**：从 codex Deep Research harness 提炼的方法论在本插件上有完整落点，且用 DSH 原生载体实现。
- **最小真检查**：[contracts/methodology-mapping.md](./contracts/methodology-mapping.md) 映射表审查 + `tests/checks/analyze/evaluation-contract.test.ts` 与 `tests/contracts/methodology-mapping.spec.ts`。
- **通过判据**（五条全要）：① 生命周期映射完整（立项对齐 / 广度侦察 / 深度挖掘 / 综合写作 / 质量把关 / 审阅交付均有 DSH 落点或弃用理由）；② 角色分工单一职责（每类事实单一 owner）；③ 证据可追溯载体存在（frontmatter 契约与追溯链）；④ 信噪比策略显式（来源分级 / 多源交叉 / 反例判据写进角色 skill）；⑤ 读者版合同（critic PASS 后派生 `final/readable.md` → `final/readable-vN.md`，由 `node-gate` 门C 与 `presets.spec.ts` 把守）。
- **有效证据谓词（开发仓观察面）**：硬五字段（`source_url` / `retrieved_at` / `quality` / `found_by` / `supports`）全齐才算有效；软二字段（`source_tier` / `publisher`）缺失标"未分级"；`evidence-audit` 核实抓取与引用链，日期校准与版式归 critic。

### L4 交付面（真模型端到端）

- **定义**：真模型、真实研究问题、完整研究 run，产出可核查报告。
- **L4-lite（框架里程碑档）**：`l4-lite.e2e.ts` 每角色一条真模型消息 + scout `web_search` 真实调用。
  触发（[测试策略 gap 收口 Note](../notes/archived/testing/2026-11-30-dsh-test-strategy-gap-closure.md)）：`.github/workflows/model-smoke.yml` 在 **master push 与同仓 PR** 自动跑，fork PR 在 job 级条件跳过；缺 `DEEPSEEK_API_KEY` = preflight **硬失败**（未跑 ≠ 通过），且**不进** `ci.yml` 的聚合 needs（真模型档不许挡合并）。契约测试 = [model-workflow](../tests/checks/test-infra/model-workflow.test.ts)。
- **L4 全量（方法论里程碑档）**：真实问题完整 run；六条判据中**四条机器、两条人工走查**：

  | 判据 | 类型 | 载体 / 命令 | 通过 |
  |---|---|---|---|
  | ① 报告存在且含来源清单 | 机器 | `node checks/run-gates/node-gate.ts <bundle>`（门A）+ `final/vN` 在场 | exit 0 |
  | ② 结论能回溯到来源文件 | 机器 | `node checks/run-gates/evidence-audit.ts <bundle>` → `audit.md` | exit 0 且 `CRITICAL=0` |
  | ⑤ claim 级裁决覆盖（新契约 run） | 机器 | `node checks/run-gates/verdict-audit.ts <bundle>` → `review/verdict-audit-r<N>.md` | exit 0（critical 全有结论性裁决） |
  | ⑥ Protocol 工件与审计（新契约 run） | 机器 | `node checks/run-gates/protocol-audit.ts <bundle>` → `protocol-audit.md` | exit 0（schema/effort/output/投影/批准链与无环图自洽） |
  | ⑦ 静默区播报零容忍（2026-12-01 起，BUG-491） | 机器 | `node checks/run-gates/silent-zone-audit.ts <bundle> [--require]` | exit 0（判据内 lead 会话静默区可见文本 = 0；契约日前会话 PRE-CONTRACT 不计红） |
  | ③ 两点交互纪律（HITL 之间静默自主） | 人工走查 | 会话日志里 HITL1 与 HITL2 之间无 `ask_user_question` 或请示汇报（播报面已机械化 = 判据⑦；中途提问面仍归本行走查） | 结论一行 + 日期写入 bundle `acceptance.md`「人工走查」节 |
  | ④ 中断后从 run 工作区恢复 | 人工走查 | 停通道 → 重启 → 新会话说「继续 `<slug>`」可接续且不依赖 chat memory | 同上 |

  人工走查不是"随便看看"：**没有记录 = 未跑**（未跑 ≠ 通过）；`acceptance.md`「人工走查」节不可再生，`run-accept` 重跑与 `--repair` 均保留它。

  **run 门判据的统一规则**：total（缺失/空/未知/非法 → 红）、边界锚定（路径/编号/角色 token 精确，禁子串身份）、单源（写工具复用 `WRITE_TOOLS`/`toolWritePathsOf`，slug 文法复用 `RUN_SLUG_RE`，frontmatter 复用 `splitFrontmatter`）；条件豁免贯穿生命周期，独立验证者只接受 `critic`。决定理由 = [run-gate 判据 Note](../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)。

### 五面的退出语义、完成判断四分离与作用域

每面的最小真检查按三态收口：**exit 0 = 该面绿 / 1 = 红 / 2 = 未跑（前置缺席）**。未跑 ≠ 通过——交付报告必须分列"已跑绿 / 已跑红 / 未跑"（[checks/AGENTS](../checks/AGENTS.md)）。

| 面 | 最小真检查的退出码来源 |
|---|---|
| L0 | `node checks/verify/verify.ts` + `pnpm test`（均 0/1；无 2 态） |
| L1 | `preset.e2e`（缺环境 exit 2） |
| L2 | `lifecycle.entry` / `release.entry` / `product-boot.entry` / `doctor.e2e`（缺前置 exit 2） |
| L3 | `pnpm test` 的 `methodology-mapping` + `evaluation-contract`（0/1） |
| L4 | 机器 ①②⑤⑥ 审计脚本退出码；③④ 人工走查记录在场即"已跑"，缺席即"未跑" |

**完成判断四分离（交付判断公理）**：**能加载 ≠ 有行为证据 ≠ 能安装 ≠ 已获交付批准**——四个结果必须分别观察和记录（[discipline-matrix 源 11](./reference/discipline-matrix.md#source-11)）：能加载 = L1 真挂载；有行为证据 = L1 行为断言 + L3 + L4/run 审计；能安装 = L2 `release.entry`；已获交付批准 = 收尾对账 + 语义自审（[reviewing-a-delivery](../.agents/skills/reviewing-a-delivery/SKILL.md)）+ 用户批准。交付判断四角色（**机械检查 / 语义自审 / 用户批准 / 显式交互**）互不冒充。

**完成判据的四个作用域**：**面级**（本页 §1，下限）→ **任务级**（[guides/dev-loop.md §0/§4](./guides/dev-loop.md)）→ **goal 级**（本页 §5 里程碑矩阵，只对持续目标）→ **语义级**（[reviewing-a-delivery](../.agents/skills/reviewing-a-delivery/SKILL.md)，可否决前三者但不能替代机械面证据）。

### 判据形状：判据不猜，投影不编（跨面）

<a id="verdict-shape"></a>

| 层 | 例子 | 读不出 / 有歧义时 | 禁止 |
|---|---|---|---|
| 判据 | 交付门、审计、验收决定 | **红**，并给出可执行的改法 | 「取最后一个 / 取最像的 / 关键词命中即算」 |
| 投影 | 驾驶舱、仪表盘、回放 | 显式 `unknown` / `unreadable` | 显示一个看起来合理的值 |

权威输入 = 结构化事实（canonical JSON、会话事件、文件事实，交付终局权威 = `review/readiness.json`）；散文仅作交叉核对，不一致 = 红。
不猜、不增兼容分支（既有断代见 [data-model.md](./contracts/data-model.md) · [data-plane-hardening Note](../notes/implemented/architecture/2026-10-28-data-plane-hardening.md)）；变异矩阵与不变量测试住 `tests/contracts/verdict-conformance.spec.ts`（[verdict-shape Note](../notes/archived/process/2026-11-13-verdict-shape.md) + [workflow-substance-gates Note](../notes/archived/process/2026-11-13-workflow-substance-gates.md)）。

---

## 2. 测试策略：三环、四账、五关与 Oracle 独立化

### 2.1 三环与失败类 → 最低可见层

| 环 | 回答 | 资产 | 节奏 | 出口 |
|---|---|---|---|---|
| **回归环** | 旧行为被改坏了吗 | `pnpm test` = `test:spec` + `test:checks` + `test:vendor` + `test:mcp`（单进程） | 每次改动 / commit | 0/1；数十秒（量级与直调等价形见 §L0「入口成本口径」） |
| **装配环** | 组装后的产品还对吗 | L1 `preset.e2e`、L2 `*.entry`、`client-load.entry`、`snapshot-replay.entry`、真模型档 | 改动面触发 + CI + 里程碑 | 0/1/2；分钟级 |
| **发现环** | 哪些输入会静默做错事 | 探索 charter、变异矩阵、probes、后验取证 | 里程碑/大特性/复发后 | bug 卡 / 观察 / 歧义 / 空假设 |

默认往下走，不默认往上走（同一失败类能在纯函数层证，就不上进程/浏览器/模型）：

| 失败类 | 最低可见层 | 最小守卫形态 | 不应先上 |
|---|---|---|---|
| C1 静默接受 / fail-open | 纯函数 / 判据核 | 不变量 + 缺/空/非法/互斥矩阵 + fail-closed 默认 | 浏览器 / 真模型 |
| C2 消费者遗忘 | 静态契约 | 生产者盘上枚举 × 消费者清单；零孤儿 + 全覆盖 + 防空语料 | 真 run |
| C3 双份事实漂移 | 纯函数 | 同源 codec；同一输入两个入口同判；round-trip | 冷启动 |
| C4 边界 / 解析 | 纯函数 | 语法/编码维度矩阵（宽度/空白/注释/BOM/CRLF/后缀） | E2E |
| C5 状态 / 竞态 / 生命周期 | 纯函数 + 假时钟/屏障 | 状态迁移 × 交错矩阵；创建窗口/接管/释放/pid 复用/晚到 | 长跑 soak |
| C6 路径 / 安全 | 临时目录 | 绝对/相对/`..`/symlink/hardlink/目录当文件/空格/unicode；外部世界逐字节不变 | 真 run |
| C7 假绿 | 盘侧 oracle | 重读文件 / 重跑命令 / 计数≥1 / 明细行对账 / 在场≠内容 / 负控 | 只看退出码 |
| C8 假红 | 判据核 + 主机健康 | 选择器/健康前置抽纯并直测；真浏览器只做装配 | 先改断言 |
| C9 夹具漂移 | 夹具同源 | 夹具 import 当前判据；改夹具先预期红；基线带 source/新鲜度 | 刷新金标准 |
| C10 安装/发布/浏览器/模型 | `*.entry` / 真模型档 | 真 profile/tarball/浏览器/模型；exit 2 分列 | keyless 单测 |
| C11 文档/规则漂移 | 门禁/契约 | 文档副本同源、计数正本、路径/锚点门禁 | 人读 |
| C12 残余 | 先归因 | 一次探针/现场；归不进去 = 先补归因，不硬塞 | 猜 |

### 类级守卫三判据与旧性质继承

- **类级三判据（缺一不算类级）**：① 断言含显式全称命题，覆盖整族输入而非单条示例；② 变体由同一事实的多种写法、多读者或多时刻生成；③ 能指名一条**非本次报错原例**的邻近变体使守卫真实报红（负控）。
- **复发前提熔断**：同一判据类在相邻两轮修复中再次出现，或同一条前提连打两次局部补丁仍漏邻接变体时，停止第 3 个逐例补丁；必须先证伪原前提，回到唯一 parser / schema / seam，并以一族邻接变体矩阵验收。单点字符串正则、改 Prompt 或再补一条散文不算熔断。依据 = [健康度体检 gap 修复 Note](../notes/implemented/testing/2026-12-27-health-audit-gap-remediation.md)。
- **旧性质继承**：语义变更先从当前 owner 与已有测试追溯适用性质，优先由公共 Module 拥有操作，用独立 expected 在新实现上重跑原有正反例；保留多实现时须在家族 suite 显式列出批准实现并逐个对账实际执行集合。
- **决策五步**：① 归类（C1–C12）→ ② 选最低可见层 → ③ 同 diff 注入目标回归证会红 → ④ 验外部世界真值 → ⑤ 七问（会红/真入口/验世界/模型可见钉住/最低层/skip 可见/可重复）+ 证据账本 + 显式未覆盖。

### 2.2 五关与四账

| 关 | 问题 | 判据 | 不满足时 |
|---|---|---|---|
| **准入** | 新资产值得存在吗 | 唯一证明面 + 最低可见层 + 负控 + owner + 成本 | 不进；或先写进探索账 |
| **变更类** | 这类变更该带什么证据 | 模型可见→snapshot B；新纯件→直测；新实体→消费者矩阵；新判据→变异矩阵 | 证据账本写「显式未覆盖」并立卡 |
| **必需** | 在 required 路径吗 | 交付面证据必须在 CI/收尾；skip 可见 | 降为诊断或补 job |
| **退役** | 还有消费者吗 | `uniqueClaim` 仍成立、oracle 仍在、成本可承受 | `sunset` 或删除；不静默留着 |
| **复盘** | 为什么流程放它过去 | P0/P1 或同类复发 → 五节复盘 + 新守卫 | 复盘未完成，bug 卡不归档 |

实施前语义准入由 [guides/dev-loop.md §1.3](./guides/dev-loop.md#13-语义变更的验收准备) 拥有；实际执行与证明范围在 [reviewing-a-delivery](../.agents/skills/reviewing-a-delivery/SKILL.md#从什么开始) 核对。

| 账 | 记什么 | 载体 | 何时更新 |
|---|---|---|---|
| **资产账** | lane / class / cost / uniqueClaim / noClaim（仅 smoke registry）/ oracleType / sunset | 慢车道 = [checks/smoke/registry.json](../checks/smoke/registry.json)（`smoke-oracle-surface`）；进程内 spec/check = [asset-ledger/ledger.json](../tests/fixtures/asset-ledger/ledger.json)（AST 推导 `oracleType`，`asset-ledger.test` 重算对账） | 新增/退役/改判据或改 import |
| **失败类与守卫账** | 类 → 代表 BUG → 守卫路径 → `oracleType` → 红配方 | [测试制度 Note](../notes/implemented/testing/2026-11-13-test-strategy-operating-model.md) + 本文表 + [guard-ledger/ledger.json](../tests/fixtures/guard-ledger/ledger.json)（`guard-ledger.test` 双向对账）；**入账键 = 测试标题声称 `BUG-nnn`，故类级守卫不在账**——覆盖率读数口径与否决理由见 [守卫账本主键否决](../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md) | 每次 P0/P1/复发或入账 |
| **证据账** | 证据/层/失败类/负控/CI/显式未覆盖 | [reviewing-a-delivery](../.agents/skills/reviewing-a-delivery/SKILL.md) 证据账本节 | 每次非平凡交付 |
| **探索账** | charter/面/oracle/结果/毕业/日期 | [research 题目录](../_backlog/research/README.md) + [探索技能](../.agents/skills/exploratory-verification/SKILL.md) | 每轮探索 |

### 2.3 命名车道、重资产预算与反模式（[命名车道 Note](../notes/implemented/testing/2026-11-13-test-naming-lanes.md)）

| 后缀 / 位置 | 车道 | 命令 |
|---|---|---|
| `tests/{run,cockpit,pack,contracts}/**/*.spec.{ts,tsx}`（`*.spec.{ts,tsx}`） | 进程内核验 | `pnpm test:spec` |
| `tests/checks/<owner>/*.test.ts` | 门禁自身（owner = `checks/lib/<owner>`） | `pnpm test:checks` |
| `mcp/tests/unit/*.spec.ts` | MCP 服务 T0 | `pnpm test:mcp`（也含在默认 `pnpm test` 内） |
| `checks/smoke/*.e2e.ts`（`*.e2e.ts`） | 真进程 | `pnpm test:e2e` |
| `checks/smoke/*.entry.ts`（`*.entry.ts`） | 真浏览器/profile/tarball | `pnpm test:entry` |
| `tests/vendor/*.vendor.spec.ts` | vendor 源契约（也含在 `pnpm test` 单进程聚合内） | `pnpm test:vendor` |
| `*.support.ts` | 支援件 | 不进车道 |

- **CI 分层与数量 ratchet**：`pnpm test` = spec + checks + vendor + mcp（单进程秒级，pre-commit/CI push 必跑，0 条 smoke）；慢车道 `tier` = `ci` / `nightly` / `dev-only`（`dev-only` 不占 required/nightly 预算，必须有理由；独立 workflow 可按路径触发，`smoke-registry` 对账 `ci.yml`/`nightly.yml`）；`smoke-cost-budget` 守 required ≤3、required slow ≤3、nightly ≤13、slow 总数 ≤11（只降不升）；全 SKIP 时 runner exit 2；`gates.e2e` 支持 `--gate` / `--case` 局部跑与 4 并发。
- **路径触发面**：`ci.yml` 的 typecheck job 跑 `release.entry --install-only`（L2 干净室安装，keyless）；`client-ui.yml` 在 `cordis.patch.yml` / `src/startup/**` / `presets/**` / `src/client/**` / `checks/lib/harness/**` / `checks/smoke/product-boot*` 改动时跑 `client-load` + `product-boot`。路径→入口由 `ci-routing` 契约测试锁定，路径面不占 required/nightly 预算。
- **MCP 跨插件契约（T1–T3）**：`node checks/smoke/mcp-contract.entry.ts --suite=all`（`source tools/env.sh` 后）跑 sdk-wire / mcp-wire / cleanroom。`.github/workflows/mcp.yml` 在 `mcp/**`、`packages/deep-research-pack/**`、`vendor/dsh/**`（pin 触发）与 helper 改动时按路径触发；registry `tier=dev-only`（预算已满），T0 由 `pnpm test:mcp` 常驻。手动驱动：`pnpm mcp:sim` / `pnpm mcp:consumer-dsh`。
- **反模式**：为历史 BUG 逐张补实例测试而不落类级守卫；在端到端发现问题后把回归留在慢速 E2E（端到端只是发现雷达，非真正依赖 CSS 几何/真浏览器连线/干净室安装的缺陷一律下沉至进程内 spec 或 DSH 原语装配测试）；用 E2E/真模型测纯逻辑；用 `.only`/`.todo`/`.skip` 或改断言/加 retry/sleep/改 normalizer 凑绿；用「文件在场/点击计数/自报成功」当内容证明；新资产无 `uniqueClaim`/`noClaim`/`oracle`/`sunset`。

### 2.4 E2E 发现雷达与 DSH 原语下沉宪章

<a id="e2e-radar-charter"></a>

后续迭代凡新增、重构或治理测试资产，一律遵循以下五条宪章条款（依据 = [E2E 发现雷达与 DSH 原语下沉 Note](../notes/archived/testing/2026-11-29-e2e-as-radar-dsh-native-assets.md)）：

1. **发现 ≠ 停留（E2E 是雷达，不是回归终点）**：允许用真浏览器、真进程或真模型探索未知交叉盲区；但一旦抓到缺陷，**必须下沉**成毫秒/秒级进程内回归资产，严禁把纯逻辑、状态折算、故障映射或插件生命周期缺陷留在分钟级 E2E。
2. **DSH 生产原语优先于自造壳**：凡涉及插件挂载、槽位注入、双语字典、右栏页签、事件投影、HMR 卸载与 Cordis 服务重载，优先直接挂载 `vendor/dsh` 生产原语（`Context` / `SlotRegistry` / `LocaleRuntime` / `SidebarRightTabRegistry` / `SessionProjectionRegistry`）在 `pnpm test` 进程内直测，不手抄影子契约，也不默认升档真浏览器。
3. **薄装配边界（慢资产唯一准入理由）**：`checks/smoke/*.entry.ts` / `*.e2e.ts` 只保留**进程内绝对不可观测**的三类物理边界：① 真实浏览器 CSS 几何布局与字体排版（如 `scrollWidth > clientWidth`）；② 真实构建产物 externals/打包连线与真实 HTTP/SSE/RPC 进程装配；③ 真实干净室安装（tarball / profile / CLI）与真模型行为。所有启 Chromium 的入口必须接入 DSH `pageerror` 零异常守卫（由 `test-lanes` 机械把守）。
4. **下沉即退役（零快慢双留）**：慢速 smoke 的 `uniqueClaim` 一旦被 `tests/` 进程内资产完整吸收，**同 diff 删除旧慢脚本**，在 [test-path-redirects.json](../checks/test-path-redirects.json) 登记搬家路径并重指 `guard-ledger`（归档缺陷卡的 `guard.path` 经重定向账本解析存活，无需篡改历史归档卡）。
5. **反弱化与反目标掩盖**：严禁用 `.skip` / `.only` / `.todo`（`test-lanes` 机械封禁）、放宽断言、加固定 sleep/retry 或仅凭「能走通/截图看着像」（Goal-Oriented Masking）制造假绿；探索与回归必须覆盖「正常主路径 × 伴随工件故障」的交叉态。

6. **生成物安全与 hostile 变体**：run 门/验收的派生件（audit/node-gate/protocol-audit/verdict-audit/acceptance/delivered）必须经 `checks/lib/shared/safe-write.ts` 写入——symlink/目录/hardlink 拒绝、父目录 realpath 必须在 bundle 内；HITL 标签、schema 行、事件时间、路径族等「文本判据」的新守卫必须带正负矩阵（否定标签、加粗/尾缀、缺 time、symlink 两向），E2E 只做真进程反证。决定理由 = [2026-12-14 端到端补猎 Note](../notes/implemented/bug-fix/2026-12-14-e2e-sweep-and-class-guards.md)。
7. **间歇失败先归因（flake）**：E2E / 浏览器入口的间歇性失败先按「产品缺陷 / 环境 / 测试自身」三态归因，再决定是否重试；重试只许在外部边界且写明理由。不得用「重跑绿」结案——修完在后续可观察窗口（写明窗口与运行数）看复发；归因为产品缺陷的按 bug 卡走。归因结果写进 bug 卡或提交说明。

**E2E 产物隔离（2026-12-16）**：会建会话的冒烟/探针/录制器一律用 [e2e-sandbox.ts](../checks/lib/harness/e2e-sandbox.ts) 的 `runtime/smoke-workspace/e2e-*` 沙箱（dev home 只读 seed；成功自清，失败/`--keep` 留现场），整条 run 的 E2E 用 `runtime/instances/`；测试 run bundle 不得写进 `research-workspace`。静态守卫 = [e2e-sandbox-isolation.test.ts](../tests/checks/test-infra/e2e-sandbox-isolation.test.ts)；决定 = [Note](../notes/implemented/testing/2026-12-16-e2e-artifact-isolation.md)，清理口径 = [runtime-layout.md](./contracts/runtime-layout.md)。

### 2.5 Agent 本体评测、Judge 校准与规则代谢宪章

<a id="agent-eval-and-metabolism-charter"></a>

面向模型能力边界演进与控制面防膨胀（依据 = [评估指标与规则代谢 Note](../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md)），除 L0–L4 分层外追加五条常驻铁律：

1. **DSH 工具流水线硬边界优先于散文**：强约束（角色越权写禁区、`present` 交付前置、写后结构纠偏）优先随 npm 包落在 DSH `ctx.tools.guard` / 'tools/post-execute'（[`packages/deep-research-pack/src/guards/`](../packages/deep-research-pack/src/guards/index.ts)），并经 Git [`tools/hooks/pre-commit`](../tools/hooks/pre-commit) 写边界守卫与 [`.github/CODEOWNERS`](../.github/CODEOWNERS) 兜底；每落一条硬边界，同 diff 清理对应重复散文与矛盾工具挂载。
2. **多轮统计、`Mb = 0` 与首试穿透**：发版/换代档的行为探针以 `--runs` 输出无偏 `pass@k` / `pass^k` 与版本三元组（`model_snapshot_id` + `pack_git_sha` + `eval_set_sha`）；多角色执行探针必须显式断言无关文件零附带损伤（`Mb = 0`）；轨迹诊断并列拆报 `first-attempt` 成功率，穿透 Retry-Masking。
3. **Judge 校准与防抵消漂移**：生产 Critic 不在提示词挂载误报偏好；对照 [埋雷校准集](../tests/fixtures/critic-calibration/README.md) 与 [judge-calibration](../checks/lib/probes/judge-calibration.ts) 拆报 `TPR`、`TNR`、`leniency` 与 `Youden J`，联合门控 `|ΔJ|` / `|ΔTPR|` / `|ΔTNR|`，堵住双侧反向抵消。`model-smoke.yml` 的 `critic-calibration` job 以 `--runs 3 --rubric-inversion` 跑公开开发集（预注册 J≥0.55），并用 `--judge-provider pi-ai` 再做 3 轮异厂商盲评（缺异源 key 即 preflight 硬失败）；`--holdout-dir` 留给仓外盲集。Producer 端另配离线冻结评测 [`producer-fidelity-probe.ts`](../probes/behavior/producer-fidelity-probe.ts)（`cap-03/04/05/07/08/09`，盲审抽检包将自动判定沉底至 Appendix；[Note](../notes/implemented/feature/2026-12-28-producer-fidelity-eval-narrow-tools-and-prompt-diet.md)）。
4. **独立上下文复核与连续两次盲修熔断**：触及跨面架构、验证入口、宪章或评测语料时，交付审查须由[独立上下文子代理](../.agents/skills/reviewing-a-delivery/SKILL.md)并行执行 `Spec` / `Standards` 双轴隔离审查（Standards 审查期按需读 [review-standards.md](./contracts/review-standards.md)，不挤占实现期常驻上下文）；同一断言连续两轮未取得清晰根因归因即触发盲修熔断，停手复核架构而不是继续碰运气试错。
5. **周期减法代谢与带分母逃逸率**：定期按 DSH `dsh-find-simplifications` 对 `self-referential` 用例与冗余静态检查执行减法代谢（详情归 [guide/dev-loop](./guides/dev-loop.md) 与 [逃逸率台账](./reference/escape-rate-ledger.md)）；任何缺陷复盘或长期趋势统计必须显式列出窗口提交/运行分母，严禁只报绝对故障计数。

### 2.6 质量工程架构 v2：真契约、成功之坑与反虚荣北极星

<a id="quality-architecture-v2"></a>

基于 `BUG-515..639` 六波探索逃逸复盘（依据 = [质量架构 v2 Note](../notes/archived/testing/2026-12-05-quality-architecture-v2.md)），本仓在 D54–D62 基础上追加四条工程铁律并冻结新增纯文档/元数据 L0 门禁：

1. **编译器语义墙与唯一防腐缝（`dsh-seam.ts`）**：`pack-deps` 进 L0 `verify` 与 Push CI 产物闭包；`semantic-guardrails` 经真实 `ts.TypeChecker` 锁死 `src/` 与 `tests/` 类型逃逸逐 occurrence 账本（`checks/type-escape-baseline.json` v4，每条带 reason / owner / expiresAt / approvedBy；新文件与增量 0 容忍；外部 DSH 适配集中于受审 `src/{client,host}/dsh-seam.ts`）、BOM-safe JSON 读入口、大小写无关 `.md` 判定与跨进程文件锁同构契约。
2. **成功之坑（真 DSH 运行时夹具 + 双面严格类型检查）**：新增客户端/Host 测试优先装配 [dsh-client-bench-helpers.ts](../tests/cockpit/dsh-client-bench-helpers.ts)（真 `LayoutController` / `SlotRegistry` / `LocaleRuntime`）与 [dsh-host-bench-helpers.ts](../tests/pack/dsh-host-bench-helpers.ts)（真 `SessionStore` / `SessionTitleService` + 经 `session-format-catalog` V4 `encodeCurrentEvent` 校验的规范 wire 事件构造器），禁止手写虚构宿主字段的影子 Stub；Host 与 Client 测试分别由严格 `tsconfig.tests.json` 与 `tsconfig.tests.client.json` 把守（0 诊断），高危交互机以 `fast-check` 操作序列属性测试锁死不变量。
3. **诚实仪表盘与覆盖率雷达**：`asset-ledger` 的 `canonical` 判据必须命中真实 `vendor/dsh` 原语/规范语料/契约层/盘面正本（已取消 `prodImports.length >= 2` 虚高捷径）；`pnpm test:coverage:src` 按 `packages/deep-research-pack/src/**` 输出 per-file 覆盖率雷达（纯诊断，不设盲目百分比硬红线）；`client-load.entry` 仅在真实 OOM 风险时预检早退，常态高负载只告警不误判 `NOT-RUN`。
4. **四条反虚荣北极星指标与三面证据分轨（EVOI）**：长期质量演进只盯 ① `src/` 非缝层类型逃逸数（只降不升）；② 真 DSH 原语测试占比；③ 合入后 7 天 P0/P1 逃逸密度（每千净增行）；④ 验证资产效率比 `LOC(tests+checks)/LOC(src)`（只控不涨，冻结纯文档/元数据 L0 门禁）。证据按改动面分轨：纯治理文档减法走语义守恒对账 + 现有 L0 门禁；约束能下沉 `src/guards/` 或窄工具则走 C0（keyless）；行为散文增删 ≥5 行按 [probe-playbook.md §5.2](./guides/probe-playbook.md) 走 C0/C1/C2 与 `eval-compare.ts` 非劣效对拍。

### 2.7 UI/UX 变动不变量防线（v3）

为根治 UI/UX 大改后反复成批漏出 P0/P1 缺陷（[v3 Note](../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)），驾驶舱改动除继续受 v2 契约约束外，加设四道正交物理/语义不变量：

1. **编译器唯一门面 + 语义护栏（`L0`）**：`semantic-guardrails.test.ts` 强制 `selectPanel` / `openSession` / `archiveSession` / `openDirectoryPicker` / `openTab` 走唯一门面函数，禁止异步 I/O `useEffect` 依赖 `t`（防切语言断流），禁止 `onClick` 直传非 `Event` 形参回调；`styles.ts` 通过 `COCKPIT_HOST_OVERRIDE_SELECTORS` 同源导出跨宿主 CSS 覆盖选择器正本。
2. **真 Chromium 通用几何神谕 + 活 DOM 命中率（`client-load.entry.ts` + `.github/workflows/client-ui.yml`）**：禁止以源码 CSS 正则作为布局/裁切/打印闭环；PR 触及 `src/client/**`、`cordis.patch.yml`、`src/startup/**`、`presets/**` 或简报样式时触发 `client-ui.yml`，同一 job 顺序跑 `client-load` 与 `product-boot`，在 `1280×720` / `1024×600` / `480×800` / `390×844` / `350×844` 与暗色 `@media print` 下实检溢出/压扁/`elementFromPoint` 可达性/选择器活 DOM `>= 1` 命中。
3. **永恒 UI 扰动契约（[`ui-perturbation-contract.spec.ts`](../tests/cockpit/shared/ui-perturbation-contract.spec.ts)）与 7 维宿主能力矩阵（[`host-capability-matrix.spec.ts`](../tests/cockpit/client/host-capability-matrix.spec.ts)）**：固定检验切语言保草稿、布局切换保页码与即时 Toast、非破坏性预填、并发兄弟隔离、全离场门卫与 `{web, desktop} × {macos, windows} × {blank, active-lead, panel-open}`、wrapper 重入隔离。
4. **抑制按 `BUG-*` 编号堆叠回归**：新 UI 缺陷优先补充到通用不变量或正交能力矩阵，而非单开散装回归脚本拉高 `LOC(tests+checks)/LOC(src)`（脆 CSS 正则与 19 个波次堆叠文件清零 + `SELF_REFERENTIAL_BUDGET` 收紧详见 [测试减负与终稿状态机 Note](../notes/implemented/testing/2026-12-26-test-diet-and-final-tab-state-machine.md)）。

### 2.8 DSH 0.3.0 原生开发、观测与测试「五件套」

在既有 v2/v3 防线之上，紧贴 `dsh-v0.3.0-rc.4` 新增原生能力补齐五类不涨慢冒烟的工程件（决定与取舍见 [DSH 0.2.2 五件套 Note](../notes/archived/testing/2026-12-07-dsh-022-dev-tooling-adoption.md)，测试运行器已由 Vitest 4 收口接管）：

1. **现场观测三连**：`tools/channel/run-driver.ts up --inspector`（默认关）按需挂载 `@deepseek-ai/dsh-experimental-inspector` / `session-inspector` / `client-ui-stats`；`probes/analyze/live-incident.ts` 自动采集脱敏 `$DSH_HOME/logs/startup-*.log`；`probes/analyze/run-trajectory.ts --markdown` 复用 `@deepseek-ai/dsh-session-log-export` 的 `formatSessionMarkdown`。
2. **浏览器静默绊线与抗脆韧性**：`checks/lib/harness/browser-tripwire.ts` + `playwright.ts` 为全部 Chromium 冒烟挂接四重 `console.warn` 绊线（`web boot: warning` / `connection lost` / `gap repair` / `discontinuous`，含 reload 窗口豁免）与 `pinBrowserClock`；`checks/smoke/client-load-resilience.support.ts` 引入上游 `window-drag/regions.ts` 的 `isDraggableAt` 拖拽区神谕与 `page.routeWebSocket` 断连恢复校验；`checks/lib/shared/env.ts` 统一清洗大小写 `*_PROXY` 环境变量。
3. **Host 工具流水线 + V4 线协议 + KV-Cache 前缀稳定性**：`dsh-host-bench-helpers.ts` 切换至 V4 `sessionFormatCatalog.encodeCurrentEvent`；[host-tool-pipeline.spec.ts](../tests/pack/contract/host-tool-pipeline.spec.ts) 复用 `@deepseek-ai/dsh-tool-testkit` + 真实 `AgentLoop` 校验 `guards/` 单调拦截、post-execute 修法钩子、`method-library-tool` 所有权、异常隔离与 `expectPrefixExtension`；`checks/smoke/l4-lite.e2e.ts` 补齐 `cacheReadTokens > 0` 实测断言。
4. **崩溃种盘恢复 + 外科回放 + 流中冻结屏障**：[crash-recovery-replay.spec.ts](../tests/run/harness/crash-recovery-replay.spec.ts) 复用 `JsonlSessionPersistence` 种盘中断的 `tool/call` 与父子冷会话 `subagent/catalog`，并组合 `@deepseek-ai/dsh-llm-replay`（`replay.override.json` `patches` / `hang+readyFile` / `{{fromRequest:<regex>}}` / `childFiles` / `assertConsumed()`）与 Cordis `llm/stream` `{ prepend: true }` 冻结屏障。
5. **构建产物级整壳装配 + 全语种矩阵 + 入口 AST 护栏**：[assembled-client-boot.spec.ts](../tests/cockpit/client/assembled-client-boot.spec.ts) 经真实 `ClientModuleSystem` 加载编译产物 `lib/client.js` 校验外部依赖闭包、零 `web boot: warning` 与 HMR 卸载重载；[host-capability-matrix.spec.ts](../tests/cockpit/client/host-capability-matrix.spec.ts) 覆盖上游 `SHIPPED_LOCALE_IDS` 全部发货语种与占位符/不可见字符校验；[semantic-guardrails.test.ts](../tests/checks/repo/semantic-guardrails.test.ts) 并入函数插件入口多余运行时值导出守卫与模块顶层 `await` 禁令。

#### DSH 原生测试武器库（5 类现成武器，覆盖 `vendor/dsh/packages/test-support/` 全家桶，零新依赖）

<a id="dsh-native-test-weapons"></a>

本包是 DSH 插件，**不要重复造测试框架或手写影子契约**；新增测试资产或把 E2E 探索发现下沉时，直接选用以下 5 类 `vendor/dsh` 现成武器（实测零 `layering` 违规）：

| # | DSH 武器与真实源码入口（`vendor/dsh/`） | 专抓什么缺陷类 | 本仓活范本与量级 | 已验证避坑 / 边界 |
|---|---|---|---|---|
| **W1** | **Client 生产原语直挂**（对标上游 `ui-plan` / `client-ui-agent-team` 的 `browser-plugin.client.spec.ts`）：`vendor/cordis/src/index.ts`（`Context`）· `packages/client/ui-renderer/src/client/index.ts`（`SlotRegistry`）· `packages/client/locale/src/client/index.ts`（`LocaleRuntime`）· `packages/client/ui-sidebar-right/src/client/tab-registry.ts`（`SidebarRightTabRegistry`） | 客户端插件装配、HMR `fiber.dispose()` 泄漏、Cordis 依赖服务重载（`ctx` vs `scoped` 误传）、`slots.inject` 槽位坍塌与重声明、双语实时切换、样式 refcount、React 页签/Hook 故障矩阵 | [browser-plugin.spec.ts](../tests/cockpit/client/browser-plugin.spec.ts)（~70 ms）· [cockpit-truth-matrix.spec.ts](../tests/cockpit/client/cockpit-truth-matrix.spec.ts)（~450 ms）· [method-library-hooks.spec.ts](../tests/cockpit/client/method-library/method-library-hooks.spec.ts)（~150 ms） | 整包 `packages/test-support/client-runtime` 入口引入 `@deepseek-ai/dsh-web-app`；整壳共存只直引子模块 `packages/test-support/client-runtime/src/assembly/test-client.ts`、`roster.ts`、`remote-default-responses.ts`、`packages/test-support/client-runtime/src/access.ts` 与 `context-menu.ts`（已实证跑进 [assembled-client-boot.spec.ts](../tests/cockpit/client/assembled-client-boot.spec.ts)） |
| **W2** | **Host 生产原语与投影注册表直挂**：`vendor/cordis/src/index.ts`（`Context`）· `packages/session/session-projection/src/index.ts`（`SessionProjectionRegistry`） | Host 半插件注册、headless 缺服务安全降级、`init → reduce → view` 状态机、`stateSchema`/`viewSchema` 校验、HMR 卸载重挂、畸形事件 fail-closed fuzz | [host-projection-plugin.spec.ts](../tests/pack/contract/host-projection-plugin.spec.ts)（~5 ms） | 无需 `vendor-build`；`dispose()` 后须验服务注销且二次挂载状态干净 |
| **W3** | **Bundle / Loader / Schema 真实组合契约**（`pnpm test` 单进程含 `--project vendor`；也可单跑 `pnpm test:vendor`）：上游 `applyEntryPatches` / `entryListSchema` / `unwrapExports` 与设置表单 schema | `cordis.patch.yml` override 静默落空（如上游改 entry id）、出厂开关漂移、`export default` / `inject` 形状坏掉、设置页字段泄漏 | [bundle-composition.vendor.spec.ts](../tests/vendor/bundle-composition.vendor.spec.ts) · [export-shape.vendor.spec.ts](../tests/vendor/export-shape.vendor.spec.ts) · [config-volatile.vendor.spec.ts](../tests/vendor/config-volatile.vendor.spec.ts)（合计 ~150 ms） | 走根 `tsconfig.json` 源码映射，fresh clone 无需 `vendor-build`；换 pin 时首批重跑 |
| **W4** | **Client RPC 与活流脚本化 Mock（`dsh-remote-mock`）**：`packages/test-support/remote-mock/src/index.ts`（`RemoteMock` / `ok` / `openStream` / `streams.push` / `streams.fail` / `assertNoUnmatched`） | 无 Host 进程直接挂生产 `createFollow` + `browserRunSource` 驱动真实客户端 `ctx.remote` 一元调用与活流 `session/follow`（`deliverables/presented` 实时交付点亮、上游流死亡/恢复横幅、断连有界重连告警、未登记端点漏配拦截） | [remote-stream-cockpit.spec.ts](../tests/cockpit/client/remote-stream-cockpit.spec.ts)（~260 ms，3 用例）· [browser-plugin.spec.ts](../tests/cockpit/client/browser-plugin.spec.ts)（用例 ⑦） | 不依赖 DOM/React/Node/dsh-web-app；比手写 async generator 更贴近真实 Gateway wire 与流排水控制 |
| **W5** | **无密钥 Model/Loader 故障与回放工具 + Web-Lane 卫生**：`packages/test-support/agent-loop-testkit`（脚本化 provider 跑真 tool loop）· `packages/test-support/llm-mock-server`（`startMockLlmServer` 20+ 协议级 SSE 故障：`partial_disconnect`/`stall`/`malformed_json`/`malformed_event`/`rate_limit`/`server_error`/`context_overflow`/`max_tokens`/`tool_call_success`）· `packages/test-support/loader-smoke`（`runLoaderSmoke`/`runFixtureTurn`）· `packages/test-support/llm-replay` · `packages/subagent/tool-subagent/tests/scripted-provider.ts` · `packages/test-support/session-snapshot/src/identity.ts` + 上游 Web-Lane `pageerror` 纪律（`vendor/dsh/.agents/notes/implemented/testing/2026-07-24-web-gui-browser-e2e-lane.zh.md`） | Host Tool 契约、Prompt/Skill 首请求组装计价、真实 `LlmDeepSeek` + `llm-retry` + `AgentLoop` 协议级 SSE 故障与 `streamFailureOf`/`provider-errors` 双向对账、零密钥多代理路由与 `redactSessionSnapshotIds` 脱敏、薄浏览器入口未捕获异常 | [stream-fault.e2e.ts](../checks/smoke/stream-fault.e2e.ts)（~0.4s，十二类行为，已入 nightly）· [fetch-fallback.e2e.ts](../checks/smoke/fetch-fallback.e2e.ts)（nightly）· [subagent-team-orchestration.spec.ts](../tests/pack/contract/subagent-team-orchestration.spec.ts) · [method-library-tool.e2e.ts](../checks/smoke/method-library-tool.e2e.ts)（含全 preset 首请求计价） · [test-lanes.test.ts](../tests/checks/shared/test-lanes.test.ts)（`pageerror` 门） | `packages/test-support/session-snapshot` 顶层入口可随 Vitest 接入逐步启用；`src/identity.ts` 与 `scripted-provider.ts` 保持零重依赖直引；其余均可在 `checks/smoke/*.e2e.ts` 无密钥直用；凡启 Chromium 的 `*.entry.ts` 强制挂 `.on('pageerror', ...)` |

- **DSH 真源差分与跨面闭集（2026-12-14）**：
  - `tests/vendor/{path-parity,session-v4-parity,preset-switch}.vendor.spec.ts` 直调 vendor 原语，锁 `tool-fs ⊆ WRITE_TOOLS`、V4 fallback title / 冷恢复前缀与全 preset+worker 作用域隔离；
  - `tests/pack/contract/cross-surface-matrices.spec.ts` 建 `WRITE_TOOLS` / 受保护路径 / 方法库工具三张完备闭集矩阵；
  - `semantic-guardrails.test.ts` 增加客户端 XSS / unsafe sink AST 规则；
  - Nightly `checks/smoke/mutation.e2e.ts` 实跑 40 个非等价变异体（支持 `--file` / `--id` 定向），设 100% 击杀门槛。
- **异步 PBT、种盘 collateral、评委退化与 $0 Cut-Point（2026-12-14）**：
  - `fast-check` 属性测试覆盖 5 个高危异步/事务模块（`tests/cockpit/client/*pbt.spec.ts`、`tests/pack/{contract/method-library-io,startup/startup-settings}-pbt.spec.ts`），含 dispose/abort 静默屏障；
  - 3 支种盘探针接 `collateral-check.ts`（`allowedPaths` 外 `Mb>0` fail-loud）；
  - `judge-calibration.ts` 增逐题 `Pass→Fail`、Rubric 反转一致性与 `--holdout-dir` 仓外协议；
  - 2 组 `dsh-llm-replay` Cut-Point 夹具由 `cutpoint-replay.vendor.spec.ts` 以真 `AgentLoop` + `guards` 重放（[Issue 5 Note](../notes/implemented/testing/2026-12-14-async-pbt-collateral-and-cutpoint-replay.md)）。
- **运行态原生补位（2026-12-14）**：
  - 7 个 preset/worker 挂隔离 `compaction` 组（`thresholdRatio: 0.6` + pruner `8192/4096/1024`）；
  - `research:run-anchor` 以真 `RuntimeContextProjection` 证稳定步不重发、压缩替换后自动重发且非深研/未绑定返回空串；
  - `guards` 连败熔断与 `workflow` 超时包装；`fetch-fallback` 的 `200 OK` 挑战页只报 `soft_blocked` 不调 API；`stream-fault.e2e` 扩至 12 类真实故障 + 真 `llm-retry` 恢复（[Issue 4 Note](../notes/implemented/feature/2026-12-14-runtime-compaction-anchor-and-hard-guards.md)）。

### 2.9 DSH 0.3.0 纵深测试与现场观测「六件套」

围绕零新增慢冒烟边界，当前测试与诊断底座常态维持以下六道防线（历史基线见 [第二轮六件套 Note](../notes/archived/testing/2026-12-07-dsh-022-dev-tooling-round2.md)）：

1. **槽位对等自动守卫与真宿主整壳共存**：[slot-parity.vendor.spec.ts](../tests/vendor/slot-parity.vendor.spec.ts) 直连上游 `CLIENT_SLOT_API` 对账本包全部槽位与被取代侧栏子槽位全集；[assembled-client-boot.spec.ts](../tests/cockpit/client/assembled-client-boot.spec.ts) 直接挂载真实 `ui-sidebar-right` 引擎（`createSidebarRightController` / `createSidebarRightStore`）与全量 `webApp`（`TestClient` / `staticAccessPlugin` / `contextMenuHook` / `RemoteMock`）。
2. **静态安全哨兵（局域网 UUID / CSS 设计系统 / UI 文案 AST / 编译器护栏）**：[uuid.ts](../packages/deep-research-pack/src/lib/shared/uuid.ts)（`mintUuid()`）消除客户端纯 HTTP `crypto.randomUUID()` 崩溃并由 `.oxlintrc.json` 封杀；[design-system-contracts.spec.ts](../tests/cockpit/client/design-system-contracts.spec.ts) 复用上游样式扫描与 UI i18n AST 校验；[semantic-guardrails.test.ts](../tests/checks/repo/semantic-guardrails.test.ts) 守卫根绝对 `/api/` 字面量、可选 peer 顶层值 `import`、`insertText` 唯一预填入口及 `openFinal`/`openEvidence` 会话归属传参。
3. **真 Chromium 活 DOM 物理神谕与断连恢复**：[client-load-resilience.support.ts](../checks/smoke/client-load-resilience.support.ts)、[client-load-audit.support.ts](../checks/smoke/client-load-audit.support.ts) 与 [client-load.entry.ts](../checks/smoke/client-load.entry.ts) 组合五点透射拖拽区采样、活 DOM 对比度底线（`>= 3.0`）、焦点环可达、`390×844` 移动端抽屉与 Lexical 真实键入配两次 `1012` WebSocket 断连恢复，以及冷启动 RPC 预算。
4. **现场诊断实时采集**：[live-incident.ts](../probes/analyze/live-incident.ts) 在控制面端口活跃时探询 `pluginInventory/list`；[scene-capture.ts](../probes/analyze/scene-capture.ts) 支持 `--export-zip` 拉取 `session-export.zip`；[preset.e2e.ts](../checks/smoke/preset.e2e.ts) 在 `DSH_SMOKE_REAL=1` 下校验 `pluginInventory/list` 与 `--dump-config-schema`；[guards/index.ts](../packages/deep-research-pack/src/guards/index.ts) 在 `--inspector` 激活时向 `ctx.inspector` 发布 `deep-research:guard` 命中事件。
5. **结构化工具守卫、Host 全家桶、多代理编排与规模化核验**：
   - `guards/` 返回结构化 `ToolGuardDenial.info`（`DeepResearchGuardError`），`method-library-tool` 统一 `[ML_*]` 错误码；
   - [host-tool-pipeline.spec.ts](../tests/pack/contract/host-tool-pipeline.spec.ts) 挂真实插件与 `fetchWithFallback` 契约；
   - [subagent-team-orchestration.spec.ts](../tests/pack/contract/subagent-team-orchestration.spec.ts) 验证 `allowedAgentPresets` 路由、深度上限、外部取消、`guards` 拦截与 `redactSessionSnapshotIds` 脱敏；
   - [bundle-scale-cross-check.spec.ts](../tests/run/gates/bundle-scale-cross-check.spec.ts) 与 [snapshot-replay.entry.ts](../checks/smoke/snapshot-replay.entry.ts) 覆盖规模化多轮交叉审计与 `A·settlements` 全消费断言。
6. **发布打包契约、安装隔离与 Nightly 升格**：
   - [pack.e2e.ts](../checks/smoke/pack.e2e.ts) 接入 `publint` 与 `NodeNext` `.d.ts` 扩展名校验；[release.entry.ts](../checks/smoke/release.entry.ts) 校验安装树零越界 symlink；
   - [bundle-composition.vendor.spec.ts](../tests/vendor/bundle-composition.vendor.spec.ts) 验 `!!js` 语法与行平面隔离；[env-credentials.spec.ts](../tests/run/channel/env-credentials.spec.ts) 对齐 `clearedProxyEnv`；
   - [stream-fault.e2e.ts](../checks/smoke/stream-fault.e2e.ts) 与 [fetch-fallback.e2e.ts](../checks/smoke/fetch-fallback.e2e.ts) 升入 Nightly（[nightly.yml](../.github/workflows/nightly.yml)）。

<a id="quality-prevention-assets"></a>

### 2.10 `classics` 批复盘的类级预防资产（2026-12-20）

`_backlog/_archived/research/classics-batch-retro/` 复盘显示：逐 bug 回归只防原例复发，不防同结构换文件重演。常态资产包括：
- 真实入口 judge 负控语料：`tests/run/gates/prevention-negative-corpus.spec.ts`；
- ParseGap 同源差分：`tests/run/gates/prevention-parsegap-parity.spec.ts`；
- 异步终态矩阵与接缝 parity：`tests/cockpit/client/session-stream-store-terminal-matrix.spec.ts`、`tests/vendor/prevention-seam-parity.vendor.spec.ts`；
- 真实 slot `inject()` 装配表（`browser-plugin.spec.ts`），并将 `follow` / `finalAvailability` 收为 required。

探索/复盘收尾若同轮 ≥3 条缺陷落在同类结构，须把 prevention candidate 落题名页并转 issue 或现有测试资产（[Prevention Note](../notes/implemented/testing/2026-12-20-classics-prevention-assets.md)）。

<a id="quality-at-commit-deep-seams"></a>

### 2.11 提交期深缝层、进程内蜕变神谕与全仓零盲区（2026-12-21）

为把缺陷拦截前移到作者与提交时刻（决定理由与舍弃方案见 [深缝层收口 Note](../notes/implemented/testing/2026-12-21-quality-at-commit-deep-seams.md)），常态防线新增四道机制：

- **深缝层 + AST 封杀绕过**：`followMonotonicEvents` 收口流退避重订与有界快照合并（`watch-method-mutations.ts` 经 `onExhausted` / `wakeRetry` 复用 `followWithCleanEndRetry`）；`durableAgentPresetOf` 与 `ownSessionEventsOf` 收口盘侧会话事实折叠；`MaskedMarkdownLines` 运行时 symbol brand 与 `extractFencedBlocks` 统一遮罩与围栏块抽取。`semantic-guardrails.test.ts` 封杀绕过这三条缝层的裸调用、手写折算与手写围栏正则。
- **进程内毫秒级强神谕**：`tests/contracts/markdown-metamorphic-oracle.spec.ts` 对全仓纯 Markdown 结构读者检验多种非正文包装下的蜕变恒等性（附裸毒丸正控）；`checks/verify/gates/b-pack-surface.ts` 拆分为薄 I/O 壳与全输入纯核 `checks/lib/repo/pack-surface.ts`，由 `tests/checks/repo/gate-core-four-state.test.ts` 校验缺输入 / 空语料 / 锚点丢失 / 自述篡改四态负控矩阵。
- **Nightly 定向变异**：`checks/smoke/mutation.e2e.ts` 增补 `--file` / `--id` 定向参数并将策展变异体扩至 40 个（不进 `pre-commit` 或 Push CI 同步环）。
- **全仓零盲区（含 `mcp/`）**：`mcp/src/**` 与 `mcp/tests/**` 全面接入 `oxlint`、`b-pack-lint`、`tsconfig.tests.json`、`semantic-guardrails.test.ts`、`change-scope-route.ts` 与 `pre-commit-scope.ts`；`change-scope-route.test.ts` 断言全仓零未知兜底桶，`test-surface.test.ts` 对 `packages/deep-research-pack/src/**` 与 `mcp/src/**` 执行传递静态测试可达性检查（仅纯 CLI/进程壳进封顶白名单）。

嵌套 Markdown、JSON 棘轮路由及锁争用的证据边界见[缺陷预防边界 Note](../notes/implemented/testing/2026-12-23-defect-prevention-boundaries.md)。预提交 JSON 棘轮检查索引 blob，工作树测试仍单独读取工作树，二者不一致时可能假红；hook 可被绕过。

snapshot 入口终态与优先级的隔离切片不证明实际回放。信号后不再开下一场、以及清理未确认后停循环，由 [replay-lifecycle.spec.ts](../tests/run/harness/replay-lifecycle.spec.ts) 与 [snapshot-replay-halt.e2e.ts](../checks/smoke/snapshot-replay-halt.e2e.ts) 验证；进程组收割由 [snapshot-lifecycle.e2e.ts](../checks/smoke/snapshot-lifecycle.e2e.ts) 验证。端口收割只在 banner 成功，或 listener 属于本场子进程树时发生。运行锁死 PID 自动接管仍不在 snapshot 入口承诺内。

---

## 3. 词汇桥、owner 轴与新检查落家序

### 测试词汇对照（传统金字塔词汇 → 本仓形态）

不用 unit / integration / e2e 作组织轴：同一标签下纯核与真 IO 的失败含义不同，**标签回答不了"要什么前置"**——本仓用三轴回答（档位 = 凭什么跑 / 验收面 = 证明了什么 / 命名即层 = 住哪怎么选；正本 = 本文、[checks/AGENTS](../checks/AGENTS.md)、[tests/AGENTS](../tests/AGENTS.md)）。

| 传统词汇 | 本仓形态 | 住哪 | 凭据 |
|---|---|---|---|
| 单元（纯函数） | run-state / hitl-fold / activity-fold / tool-card / bundle-bind 等谓词与折算断言（消费 [checks/lib](../checks/README.md) 纯函数） | `tests/<domain>/*.spec.{ts,tsx}` | keyless |
| 契约（结构断言） | layering / smoke-contract / evaluation-contract / presets / export-shape / 各门用例 / navigability-contract | `tests/` + `tests/checks/` + [fixtures](../tests/fixtures/README.md) | keyless |
| 集成（真子系统） | preset.e2e（L1）/ release.entry（L2）/ snapshot-replay / client-load | `checks/` 冒烟族 | keyless（子进程/浏览器，无模型） |
| 端到端（真模型） | l4-lite / team-preflight / client-hitl；完整 run = L4 全量 | `checks/` 真模型档 | 需凭据 |
| 单点机制（探针） | behavior 八支 + browser `cdp-probe`；stream tee 是仪器，不是探针 | `probes/`（指南 = [guides/probe-playbook](./guides/probe-playbook.md)） | 真模型档/连已起 GUI；**不是第六个评估面** |
| 生产审计 | node-gate / schema-scan / evidence-audit / silent-zone-audit（对真实 run bundle 与其绑定 lead 会话） | `checks/` run 门 | keyless |

### 测试 owner 轴

`tests/run/<owner>/` 与 `tests/checks/<owner>/` 均与 `checks/lib/<owner>/` 同名（跨切证据住 `shared/`，无 import 门禁测试住 `repo/`；镜像契约 = [test-owner-mirror](../tests/checks/shared/test-owner-mirror.test.ts)）。
pack 侧：`src/lib/<domain>/` ↔ `tests/cockpit/lib/<domain>/`，`src/client/<sub>/` ↔ `tests/cockpit/client/<sub>/`，`src/<surface>/` ↔ `tests/pack/<surface>/`，包级合同住 `tests/pack/contract/`，跨面产品合同住 `tests/contracts/`，pack 脚本住 `tests/pack/scripts/`（[pack-mirror](../tests/checks/shared/pack-mirror.test.ts)）。

### 新检查落家序（加一个检查时按序找家，单一入口）

1. **`tests/<domain>/*.spec.{ts,tsx}` 契约测试**——断言对象是仓内自控文件、keyless 秒级可判真假。义务：同 diff 在本文对应面登记；新契约测试带反证（[tests/AGENTS](../tests/AGENTS.md)）；
2. **一次性检查**——不复现的核对：跑完即弃（运行区临时脚本），证据进实施记录；**复现第二次即升格契约测试**，不滞留临时态；
3. **`checks/smoke/*.e2e.ts` / `*.entry.ts` 分车道**——真进程 / 真浏览器·profile·tarball；义务：后缀申报车道与档位（[checks/AGENTS](../checks/AGENTS.md)）；
4. **探针 / 真模型档脚本**——真实边界的单点机制证据 → `probes/`（指南 = [guides/probe-playbook](./guides/probe-playbook.md)）；需要凭据与模型调用。义务：头注 + 索引登记（`probe-registry`），closed set 登记（`smoke-contract`）；
5. **verify 门禁**——断言跨条目恒真的仓结构不变量。义务：走 [writing-a-gate](../.agents/skills/writing-a-gate/SKILL.md) 全流程（先想红 + `context.gates` + 域模块 + `pnpm docs:gen` 刷新台账）；
6. **run 门（`*-gate` / `*-audit` / `*-scan`）**——断言真实 run bundle 的文件事实，随 run 消费；
7. **`tests/fixtures/` 支撑样本**——taxonomy 建行，consumer 必须真实（[taxonomy](../tests/fixtures/README.md) + 契约测试零孤儿断言）。

选层成本原则：穷举矩阵不是目标——**能咬中本次回归的红灯才是**；升档前先问"这个红灯真的会咬中本次改动吗"。

---

## 4. 负面判据（任一出现 = 框架不合理，触发重构而非堆功能）

1. 自建机制与 DSH 现成载体重复，且拿不出"DSH 载体不可用"的证据——**不发明纪律**；
2. 角色职责重叠或漂移，某类事实出现双 owner / 无 owner；
3. 挂载假绿：preset 在 dump/roster 可见但真会话缺工具/skill；
4. 生命周期环节在 DSH 上无落点且无弃用登记；
5. keyless 回归里混入真模型/真浏览器依赖（layering 违例）；
6. 评估面互抵尝试（拿 L4 绿掩盖 L0 红）。

---

## 5. 里程碑 × 面 矩阵与 goal 续驶判定

> 里程碑前缀统一为 `MS1` / `MS2` / `MS3+`，与运行形态 `M1–M3`（[contracts/run-forms.md](./contracts/run-forms.md)）彻底分离。

| 里程碑 | L0 | L1 | L2 | L3 | L4 |
|---|---|---|---|---|---|
| MS1 框架搭建 | ✓ | ✓ | ✓ | ✓ | lite |
| MS2 首次完整研究 run | ✓ | 改动则跑 | 改动则跑 | ✓ | **全量** |
| MS3+ 打磨/回归固化 | ✓ | 改动则跑 | 改动则跑 | 改动则跑 | 按需 |

**每轮 goal 续驶判定程序**：① 每轮必跑 L0，改动涉及哪些面就加跑哪些面，只报告实际跑过的检查；② goal 标 `complete` 的唯一条件：当前里程碑矩阵全绿；③ 同一面连续 3 轮无法转绿且阻塞条件明确 → goal 标 `blocked`，区分"缺上游能力"与"设计缺陷"；④ 评估标准本身的变更须同变更落决策 Note 进 `notes/`，禁止静默放宽。

## 已知限制与延后工作

- L1/L2/L4 需要真 DSH 环境与（L4）`DEEPSEEK_API_KEY`；环境未就绪时该面标"未跑"，**不等同通过**。
- `watch-run` 轮询循环与 `tools/env.sh` 本体为壳面不测（状态谓词与折算已下沉 `checks/lib/` 由 `pnpm test` 覆盖）。
