# 验证宪法 — 评估五面、测试策略与落家规则

> 性质：**合同**（只写 now）。改评估标准须同变更落 Note 进 `notes/`。L0 台账 = [gates-ledger.generated.md](./reference/gates-ledger.generated.md)；命令字典 = [commands.md](./reference/commands.md)。
> 核心依据：[四车道](../notes/implemented/testing/2026-11-13-test-naming-lanes.md) · [三环四账五关](../notes/implemented/testing/2026-11-13-test-strategy-operating-model.md) · [评测与代谢](../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md) · [测试减负](../notes/implemented/testing/2026-12-26-test-diet-and-final-tab-state-machine.md) · [体检 gap](../notes/implemented/testing/2026-12-27-health-audit-gap-remediation.md) · [Wave 1 减负](../notes/implemented/process/2026-12-28-wave1-governance-docs-and-gates-diet.md)。

直达：[§1 五面](#1-五个评估面l0l4) · [§2 策略与宪章](#2-测试策略三环四账五关与核心宪章) · [§3 词汇桥与落家序](#3-词汇桥owner-轴与新检查落家序) · [§4 负面判据](#4-负面判据) · [§5 里程碑矩阵](#5-里程碑--面-矩阵与-goal-续驶判定)。

## 0. 核心原则

证据匹配**失败类**，不匹配金字塔标签：选能看见该失败类的最低层；先证会红再交付绿；拿不准写「显式未覆盖」。

- `no-key` 证管道通，`with-key` 才证模型能力；**Verify the world, not the self-report**。
- 真入口 = 发布产物（`npm pack` → 干净 profile → `plugin add` → 真会话）；keyless 回归禁混真模型/浏览器（`layering`）。
- 新门禁/守卫必带反证：注入回归看红 → 还原 → 绿。

## 1. 五个评估面（L0–L4）

面与面**不互抵**；探针（`probes/`）不是第六面（[probe-playbook.md](./guides/probe-playbook.md)）。前置可跑性由 `node checks/lib/harness/baseline-preflight.ts` 预检（缺件 `exit 2`）。

### L0 结构面（keyless）

- **最小真检查**：`pnpm verify`（`node checks/verify/verify.ts`）+ `pnpm test`（Vitest 4 单进程 `spec + checks + vendor + mcp`）。CI 用 `pnpm`，日常可直调以省起价。
- **CPU 让路**：[worker-budget.ts](../checks/lib/test-infra/worker-budget.ts) 限 `maxWorkers`、`oxlint` 线程与 `nice 10`（逃生口 `DR_TEST_WORKERS`/`DR_LINT_THREADS`/`DR_TEST_NICE=0`）。
- **静态面**：`pnpm lint`、`pnpm lint:type-aware`、`pnpm typecheck`、`pnpm dup`、`pnpm release:check`；改门禁跑 `--only=<gate>` + `gates.e2e.ts --gate=<name>`。
- **驾驶舱分层**：默认靠原语装配（`browser-plugin.spec.ts` / `cockpit-truth-matrix.spec.ts`）；真浏览器几何跑 `node --import tsx/esm checks/smoke/client-load.entry.ts`（CI 带 `--seed tests/fixtures/client-load-home`），英文宽度跑 `cockpit-locale.entry`。
- **台账与反证**：L0 门禁自动生成于 [gates-ledger.generated.md](./reference/gates-ledger.generated.md)（`docs-reference-fresh` 对账）。反证 = [gates-cases.ts](../checks/lib/harness/gates-cases.ts) 的 `CASES`/`NO_CASE_GATES`（`verify-gates.test.ts` 对账）；不做全量 registry 重构（[gate-registry 否决](../notes/rejected/process/2026-10-23-gate-registry.md)）。映射见 [tests/INDEX.generated.md](../tests/INDEX.generated.md)。

### L1–L4 最小真检查

- **L1 挂载面**：`node checks/smoke/preset.e2e.ts`（`DSH_SMOKE_REAL=1` 真会话，dump/roster 可见不算）。
- **L2 安装面**：`lifecycle.entry.ts`（`market.json` → 装包 → token 换 cookie 首页 200 → `readPluginMeta` → `remove`）+ `release.entry.ts` + `product-boot.entry.ts` + `doctor.e2e.ts`。
- **L3 领域面**：[methodology-mapping.md](./contracts/methodology-mapping.md) + `evaluation-contract.test.ts` + `methodology-mapping.spec.ts`（硬五字段 `source_url`/`retrieved_at`/`quality`/`found_by`/`supports`、单一 owner、门C）。
- **L4 交付面**：`l4-lite.e2e.ts`（`model-smoke.yml`，不挡 `ci.yml`）；L4 全量含机器 + 人工走查（没有记录 = 未跑）：

| 判据 | 类型 | 载体 / 命令 |
|---|---|---|
| ① 报告与来源清单 | 机器 | `node checks/run-gates/node-gate.ts <bundle>`（门A）+ `final/vN` |
| ② 引用链溯源 | 机器 | `node checks/run-gates/evidence-audit.ts <bundle>`（`CRITICAL=0`） |
| ⑤ Claim 级裁决覆盖 | 机器 | `node checks/run-gates/verdict-audit.ts <bundle>` |
| ⑥ Protocol 设计审计 | 机器 | `node checks/run-gates/protocol-audit.ts <bundle>` |
| ⑦ 静默区播报零容忍 | 机器 | `node checks/run-gates/silent-zone-audit.ts <bundle>` |
| ③ 两点交互纪律 | 人工走查 | 结论 + 日期写入 bundle `acceptance.md`「人工走查」节 |
| ④ 中断恢复 | 人工走查 | 结论 + 日期写入 bundle `acceptance.md`「人工走查」节 |

run 门遵循 total（缺失/非法/未知 → 红）、边界锚定与单源复用（[run-gate 判据 Note](../notes/implemented/bug-fix/2026-12-13-run-gate-total-boundary-single-source.md)）。

### 五面的退出语义、四分离与判据形状

统一三态：`exit 0 = 该面绿 / 1 = 红 / 2 = 未跑`（前置缺席）；未跑 ≠ 通过。**完成判断四分离**：能加载 ≠ 有行为证据 ≠ 能安装 ≠ 已获批准。
**完成判据的四个作用域**：面级（下限）→ 任务级 → goal 级 → 语义级。

<a id="verdict-shape"></a>

| 层 | 读不出 / 有歧义时 | 禁止 |
|---|---|---|
| 判据（交付门、审计） | **红** + 改法 | 取最后/最像/关键词猜测 |
| 投影（驾驶舱、仪表盘） | `unknown` / `unreadable` | 显示看起来合理的值 |

终局权威 = `review/readiness.json`；散文仅交叉核对（[data-model.md](./contracts/data-model.md) · [data-plane-hardening](../notes/implemented/architecture/2026-10-28-data-plane-hardening.md)）。

## 2. 测试策略：三环、四账、五关与核心宪章

### 2.1 三环与失败类 → 最低可见层

- **回归环**（`pnpm test`，秒级 0/1）· **装配环**（L1/L2/`client-load`/`snapshot-replay`/真模型，分钟级 0/1/2）· **发现环**（探索 charter/变异矩阵/probes）。

| 失败类 | 最低可见层 | 最小守卫形态 |
|---|---|---|
| C1 静默接受 | 纯函数 | 缺/空/非法/互斥矩阵 + fail-closed |
| C2 消费者遗忘 | 静态契约 | 盘扫生产者 × 消费者 + 防空语料 |
| C3 双份事实漂移 | 纯函数 | 同源 codec / round-trip |
| C4 边界/解析 | 纯函数 | 宽度/空白（含 `U+3000`）/BOM/CRLF/后缀矩阵 |
| C5 状态/竞态 | 纯函数 + 假时钟 | 迁移 × 交错矩阵；禁 `sleep` |
| C6 路径/安全 | 临时目录 | 穿越/symlink/hardlink/空格/unicode；外部零写 |
| C7 假绿 | 盘侧 oracle | 重读文件/计数 ≥1/明细对账/负控 |
| C8 假红 | 判据核 + 预检 | 选择器/前置抽纯直测 |
| C9 夹具漂移 | 夹具同源 | import 当前判据；改夹具先预期红 |
| C10 安装/浏览器/模型 | `*.entry`/真模型 | 真环境；exit 2 分列 |
| C11 文档漂移 | 门禁/契约 | 路径/锚点/副本同源 |
| C12 残余 | 先归因 | 探针取证后再归类 |

**类级守卫三判据**：① 显式全称命题；② 同源多写法/多读者/多时刻变体；③ 非原例邻近负控能红。**复发熔断**：相邻两轮复发即停打第 3 个补丁，回唯一 parser/schema/seam 重做矩阵。**旧性质继承**：经公共 Module 用独立 expected 重跑正反例。

<a id="22-五关与四账"></a>

### 2.2 五关与四账

| 关 | 问题 | 不满足时 |
|---|---|---|
| **准入** | 唯一证明面 + 最低层 + 负控 + 成本 | 不进或写探索账 |
| **变更类** | 带齐对应证据（模型可见→snapshot B / 新判据→矩阵） | 标「显式未覆盖」立卡 |
| **必需** | 在 required 路径且 skip 可见 | 降为诊断或补 job |
| **退役** | `uniqueClaim` 与 oracle 仍有效 | `sunset` 或删除 |
| **复盘** | P0/P1/复发完成五节复盘与新守卫 | bug 卡不归档 |

准入见 [dev-loop.md §1.3](./guides/dev-loop.md#13-语义变更的验收准备)；核对见 [reviewing-a-delivery](../.agents/skills/reviewing-a-delivery/SKILL.md#从什么开始)。

| 账 | 记什么 | 载体 |
|---|---|---|
| **资产账** | 慢车道 `lane`/`cost`/`uniqueClaim`/`oracle`/`sunset` | [checks/smoke/registry.json](../checks/smoke/registry.json)（Wave 1 已退役 `asset-ledger`） |
| **失败类与守卫账** | 类 → `BUG-nnn` 标题与负控注释 | 本文表 + 测试头注（Wave 1 已退役 `guard-ledger`；[主键否决](../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)） |
| **证据账** | 证据/层/失败类/负控/未覆盖 | [reviewing-a-delivery](../.agents/skills/reviewing-a-delivery/SKILL.md) |
| **探索账** | charter/面/oracle/结果/毕业 | [_backlog/research/](../_backlog/research/README.md) + [exploratory-verification](../.agents/skills/exploratory-verification/SKILL.md) |

### 2.3 命名车道与重资产预算

| 后缀 / 位置 | 车道 | 命令 |
|---|---|---|
| `tests/{run,cockpit,pack,contracts}/**/*.spec.{ts,tsx}`（`*.spec.{ts,tsx}`） | 进程内核验 | `pnpm test:spec` |
| `tests/checks/<owner>/*.test.ts` | 门禁自身 | `pnpm test:checks` |
| `mcp/tests/unit/*.spec.ts` / `tests/vendor/*.vendor.spec.ts` | MCP / vendor | `pnpm test:mcp` / `pnpm test:vendor` |
| `checks/smoke/*.e2e.ts`（`*.e2e.ts`） / `*.entry.ts` | 真进程 / 真浏览器·安装 | `pnpm test:e2e` / `pnpm test:entry` |
| `*.support.ts` | 支援件 | 不进车道 |

`smoke-cost-budget` 守 required ≤3、required slow ≤3、nightly ≤13、slow ≤11。路径触发：`client-ui.yml`（`client-load`+`product-boot`）、`mcp.yml`（`mcp-contract.entry.ts --suite=all`，手动驱动 `pnpm mcp:sim` / `pnpm mcp:consumer-dsh`）。禁 `.only`/`.todo`/`.skip`、改断言/加 sleep 凑绿。

<a id="e2e-radar-charter"></a>

### 2.4 E2E 发现雷达与 DSH 原语下沉宪章

1. **发现 ≠ 停留**：纯逻辑/折算/生命周期缺陷抓到后须下沉进程内回归。
2. **DSH 原语优先**：直挂 `Context` / `SlotRegistry` / `LocaleRuntime` / `SidebarRightTabRegistry` / `SessionProjectionRegistry`，不造影子壳。
3. **薄装配边界**：慢资产只留真实 CSS 几何、打包/RPC 连线、干净室安装与真模型；启 Chromium 须挂 `pageerror` 零异常守卫（`test-lanes`）。
4. **下沉即退役**：被吸收的慢脚本同 diff 删除并记入 [test-path-redirects.json](../checks/test-path-redirects.json)。
5. **沙箱与写入**：建会话冒烟/探针用 [e2e-sandbox.ts](../checks/lib/harness/e2e-sandbox.ts)（[runtime-layout.md](./contracts/runtime-layout.md)）；派生件经 `safe-write.ts` 原子写入；flake 先三态归因禁重跑掩盖。

<a id="agent-eval-and-metabolism-charter"></a>

### 2.5 Agent 本体评测、Judge 校准与规则代谢宪章

1. **硬边界优先**：越权/`present`/纠偏优先落 `src/guards/` 与 `HostToolBoundary`（`src/host/tool-tx.ts`），同 diff 删重复散文。
2. **多轮与防掩盖**：探针 `--runs` 报无偏 `pass@k`/`pass^k` 与三元组；查 `Mb = 0` 与 `first-attempt`。
3. **Judge/Producer 评测**：Critic 对照 [critic-calibration](../tests/fixtures/critic-calibration/README.md) 拆报 `TPR/TNR/leniency/J` 与 `|ΔJ|`（`model-smoke.yml`）；Producer/多角色行为用统一 [`probes/behavior/eval-ai.ts`](../probes/behavior/eval-ai.ts) 门（26 题去泄题、7 大 Capability Seam、`--compare-schema-only` 配对增益、仓外盲集；[Note](../notes/implemented/feature/2026-12-28-wave3-honest-eval-narrow-tools-and-prompt-diet.md)）。
4. **独立双轴审查与熔断**：跨面/架构/门禁变动走独立 `Spec`/`Standards` 审查（[review-standards.md](./contracts/review-standards.md)）；连续两轮无根因即熔断复核。
5. **周期减法代谢**：清理冗余门禁与失修手维护账（Wave 1 退役 `escape-rate-ledger`/`guard-ledger`/`asset-ledger`）；北极星盯逃逸数、原语测试占比、P0/P1 逃逸密度与 `LOC(tests+checks)/LOC(src)`。

### 2.6 编译语义墙、真夹具、UI/UX 与武器库

- **语义墙**：`pack-deps`、`module-entrypoint-graph`（深模块 `internal/` 私有边界与零环）、`semantic-guardrails` + `checks/type-escape-baseline.json`（只降不升，`src/{client,host}/dsh-seam.ts` 封顶）。
- **真夹具与 UI v3**：用 [dsh-client-bench-helpers.ts](../tests/cockpit/dsh-client-bench-helpers.ts) / [dsh-host-bench-helpers.ts](../tests/pack/dsh-host-bench-helpers.ts)；禁源码 CSS 正则锁布局或按 `BUG-*` 堆叠（[v3 Note](../notes/implemented/testing/2026-12-05-ui-ux-invariant-defense-v3.md)）。
- **雷达与变异**：`pnpm test:coverage:src`（无硬阈值）、Nightly `mutation.e2e.ts`（40 变异体 100% 击杀）、`fast-check` 覆盖 5 个高危异步模块。

<a id="dsh-native-test-weapons"></a>

| # | DSH 武器（`vendor/dsh/`，零新依赖） | 专抓缺陷类 | 活范本 |
|---|---|---|---|
| **W1** | Client 原语（`Context`/`SlotRegistry`/`LocaleRuntime`/`SidebarRightTabRegistry`） | 插件装配、HMR、槽位/双语矩阵 | `browser-plugin` · `cockpit-truth-matrix` |
| **W2** | Host 投影（`SessionProjectionRegistry`） | 注册/降级、状态机、畸形事件 | `host-projection-plugin` |
| **W3** | Bundle/Loader/Schema（`pnpm test:vendor`） | override 落空、导出漂移 | `bundle-composition` · `export-shape` |
| **W4** | `dsh-remote-mock` 活流 | RPC/`session/follow`、断连 | `remote-stream-cockpit` |
| **W5** | `agent-loop-testkit`/`llm-mock-server`/`loader-smoke`/`llm-replay` + `pageerror` | SSE 故障、计价、崩溃回放 | `stream-fault.e2e` · `host-tool-pipeline` · `crash-recovery-replay` |

<a id="quality-prevention-assets"></a>

- **预防资产与深缝层**（[Prevention](../notes/implemented/testing/2026-12-20-classics-prevention-assets.md) · [深缝层](../notes/implemented/testing/2026-12-21-quality-at-commit-deep-seams.md) · [边界](../notes/implemented/testing/2026-12-23-defect-prevention-boundaries.md)）：`prevention-negative-corpus`、`prevention-parsegap-parity`、`markdown-metamorphic-oracle` 与 `followMonotonicEvents`/`durableAgentPresetOf`/`ownSessionEventsOf`/`MaskedMarkdownLines` 绕过封杀；`mcp/` 与 `packages/` 同受 `test-surface` 传递可达性约束。

## 3. 词汇桥、owner 轴与新检查落家序

### 测试词汇对照

不用 unit/integration/e2e 作组织轴：标签答不了「**要什么前置**」。

| 传统词汇 | 本仓形态 | 位置 | 凭据 |
|---|---|---|---|
| 单元 | 谓词/折算/状态机（[checks/lib](../checks/README.md)） | `tests/<domain>/*.spec.{ts,tsx}` | keyless |
| 契约 | layering / export-shape / navigability / 门禁测试 | `tests/` + `tests/checks/` + [fixtures](../tests/fixtures/README.md) | keyless |
| 集成 | `preset.e2e` / `release.entry` / `snapshot-replay` / `client-load` | `checks/smoke/` | keyless |
| 端到端 | `l4-lite` / `team-preflight` / `client-hitl` / 完整 run | `checks/smoke/` | 真模型档 |
| 生产审计 | `node-gate` / `schema-scan` / `evidence-audit` / `silent-zone-audit` | `checks/run-gates/` | keyless |

镜像：`tests/{run,checks}/<owner>/` ↔ `checks/lib/<owner>/`；`tests/cockpit/` 与 `tests/pack/` ↔ `packages/deep-research-pack/src/`。

### 新检查落家序

1. **契约测试**（`tests/<domain>/*.spec.{ts,tsx}`）——keyless 带反证；
2. **一次性**检查——跑完即弃，复现第二次升格契约测试；
3. **冒烟车道**（`checks/smoke/*.e2e.ts` / `*.entry.ts`）——真进程/浏览器/安装；
4. **探针 / 真模型档**——`probes/`（[probe-playbook.md](./guides/probe-playbook.md)）并登记 `smoke-contract`；
5. **verify 门禁**——走 [writing-a-gate](../.agents/skills/writing-a-gate/SKILL.md)（先红 + `context.ts` + 域文件 + `pnpm docs:gen`）；
6. **run 门（`*-gate`/`*-audit`/`*-scan`）**——断言真实 bundle 事实；
7. **`tests/fixtures/`**——登记 [taxonomy](../tests/fixtures/README.md) 并有 ≥1 消费者。

**穷举矩阵不是目标**——能咬中本次回归的红灯才是。

## 4. 负面判据

1. 重复 DSH 原语且无不可用证据；2. 双 owner / 无 owner；3. 挂载假绿；4. keyless 混入真模型/浏览器；5. 跨面互抵。

## 5. 里程碑 × 面 矩阵与 goal 续驶判定

| 里程碑 | L0 | L1 | L2 | L3 | L4 |
|---|---|---|---|---|---|
| MS1 框架搭建 | ✓ | ✓ | ✓ | ✓ | lite |
| MS2 首次完整 run | ✓ | 改动则跑 | 改动则跑 | ✓ | **全量** |
| MS3+ 打磨固化 | ✓ | 改动则跑 | 改动则跑 | 改动则跑 | 按需 |

每轮必跑 L0 + 受影响面；goal 标 `complete` 的唯一条件 = 当前里程碑矩阵全绿；连续 3 轮阻塞明确标 `blocked`；改评估标准须同变更落 Note；缺前置标「未跑」。
