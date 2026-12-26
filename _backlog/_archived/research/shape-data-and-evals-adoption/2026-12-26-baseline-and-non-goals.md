---
topic: shape-data-and-evals-adoption
intent: 确立全仓真实基线、本仓既有领先资产、明确不借项与 11 篇历史否决红线，防止重复造轮子与重踩旧坑
---

# 全仓基线、既有优势与明确不借红线

> 参考来源：外部资料包 `pstack/_for_coding_agents/05-shape-data-and-evals/`（6 份材料：`README.md`、`BRIEF.md`、`input-data-and-schema.md`、`delegation-and-state-schema.md`、`output-behavior-and-evals.md`、`ideas-and-source-map.md`，上游源自 `cursor/plugins` 的 `pstack` 技能体系）。
> 核心命题：同时覆盖**传统软件**与**智能体系统**——删掉脆弱易折旧的中间 `How`，把 80% 精力压在左头（Data & Schema）、中间确定性底座（`build-the-lever` 与信任前置）和右头（双编辑行为测、`explain-the-number` 与零泄题盲测 Eval）。

---

## 1. 本仓真实代码与保障资产基线（2026-12-26 实测）

在判断“要不要借”之前，必须先看清本仓已经长到什么体量——否则极易在已经极重的治理面上继续叠床架屋。

| 资产面 | 实测规模（文件数 / LOC） | 关键事实与锚点 |
|---|---|---|
| 产品包 `packages/deep-research-pack/src/` | 217 文件 / 48,477 LOC（不含 `.css`；含 `.css` 54,610） | `client` 25,951 · `lib` 13,320 · root 3,582 · `guards` 1,693 · `doctor` 1,248 · `fetch-fallback` 955 · `defaults` 732 · `startup` 415 · `host` 218 · `content` 146 |
| 独立服务 `mcp/src/` | 16 文件 / 8,237 LOC | source-only/private MCP V2 服务（`service.ts`、`schemas.ts` 等；Wave 0 已清零 9 处类型逃逸并补 `parsePersistedJobRecord`） |
| **生产源码合计** | **233 文件 / 56,714 LOC** | — |
| 裁决面 `checks/` | 238 文件 / 56,315 LOC | `lib/` 39,295 (178 files) · `smoke/` 11,696 (35 files) · `verify/` 3,739 (**68 道 L0 门禁**) · `run-gates/` 1,346 |
| 回归层 `tests/` + `mcp/tests/` | 453 文件 / 107,948 LOC | `pnpm test` 单进程 431 suites / 3,623 tests；`tests/` 103,081 LOC + `mcp/tests/` 4,867 LOC |
| 证据与运维 `probes/` + `tools/` | 64 文件 / 12,968 LOC | `probes/` 25 文件（8 `behavior` + 14 `analyze` + 1 `browser` + 仪器/索引）；`tools/` 39 文件 |
| **关键杠杆比（反虚荣北极星）** | **`LOC(tests+checks)/LOC(pack src 无 CSS)` = 3.29** | 含 `mcp` 双侧为 **2.90**；`checks/` 单面已达 **1.16× `pack src`**。详细数学核算见 [code-schema-and-test-diet.md](2026-12-26-code-schema-and-test-diet.md) §3.2（单靠删脆测试天花板仅 ~2.3–3.1k LOC，无法单步回到 v2 目标 `2.63`，须拆为 Wave 2 质量抗脆减负 + Wave 3 `checks/` 瘦身） |
| **三本台账现状** | 资产账 431 · 守卫账 1,057 · 逃逸账停在 2026-11 | `asset-ledger` 含 **46 个 `self-referential`**（实测 6,193 LOC 有价值纯函数单测，不可盲删）；`guard-ledger` 达 8,503 行手工 JSON（最新 `BUG-1237`）；[escape-rate-ledger.md](../../../../docs/reference/escape-rate-ledger.md) 等 12 月末完整收口后一次记实 |
| **类型逃逸账本（v3）** | 65 条非 seam + `seamCaps` 5/6 | [type-escape-baseline.json](../../../../checks/type-escape-baseline.json) 67.7%（44 条）集中在 `src/client/`；Wave 0 已将 `mcp/src/` 永久零豁免纳管进 `type-escape-ledger.ts` |

**基线核心诊断**：本仓不是“缺治理、缺门禁、缺测试”的早期仓；恰恰相反，本仓的**主要风险是治理设施自重过高（`checks/` 已达 `1.00x` 生产源码）+ 局部关键真缝隙仍漏风（内容哈希未绑定、考场痕泄露、评委顺序污染、MCP 三头漂移）**。因此本次借鉴的总原则必须是：**精准补真缝 + 用工具删散文 + 给测试资产做减法**。

---

## 2. 本仓已领先于 `05-shape-data-and-evals` 的 6 大资产（切忌重复造轮子）

| # | 既有资产 | 仓内正本锚点 | 为什么比通用范式更深 |
|---|---|---|---|
| 1 | **双源真相交叉审计（Session Log ⟺ Bundle）** | `checks/run-gates/{evidence-audit,verdict-audit,silent-zone-audit,node-gate}.ts` | 直接拿 DSH 底层只追加 `jsonl/zstd` 会话事件对账 bundle 文件：核 URL 真抓过、核引文逐字覆盖、核 Critic child 原文无篡改且验证者零写工具调用、核静默区零播报 |
| 2 | **物理组合隔离 + 单调守卫 + 写后即时纠偏** | `packages/deep-research-pack/src/guards/{index,policy}.ts`、`presets/*.patch.yml` | 组合层物理裁剪非 Lead 工具（无 `ask-user`/`present`/`goal`）；11 类 `ctx.tools.guard` 含连败熔断与 `namei` 物理 symlink 防护；`tools/post-execute` 当步向模型回喂 `additionalContexts` 修法，比纯事后报错收敛快得多 |
| 3 | **DSH 生产原语测试武器库（W1–W5）** | `docs/testing.md §2.8`、`tests/cockpit/dsh-client-bench-helpers.ts`、`tests/pack/dsh-host-bench-helpers.ts` | 直挂 `vendor/dsh` 的 `Context`/`SlotRegistry`/`LocaleRuntime`/`SessionStore`/`RemoteMock`/`AgentLoop`/`dsh-llm-replay`，远胜通用手写 mock |
| 4 | **反自证独立神谕与零落盘内存变异** | `tests/contracts/markdown-{mask-conformance,metamorphic-oracle}.spec.ts`、`checks/smoke/mutation.e2e.ts` | 用 `micromark` token-stream 独立验证围栏解析 + CommonMark 五态蜕变恒等性 + Nightly 40 个内存变异体 100% 击杀门槛 |
| 5 | **标杆级严格 JSON + 跨进程锁 + 窄 Host 工具范式** | `src/lib/shared/json-strict.ts`、`src/method-library-io.ts`、`src/method-library-tool.ts` | 拒 Unicode 转义重复键；`wx` + `fsync` + `rename` + `.reclaim` 防 ABA 抢锁；`method-library-tool` 已跑通“强 Schema + `flock` + UI claim + 写后回读” |
| 6 | **完成判断四分离与三态退出码契约** | `docs/testing.md §1`、`.agents/skills/reviewing-a-delivery/SKILL.md` | 严格区分 `0/1/2`（未跑 ≠ 通过）、能加载/有行为/能安装/已批准四分离、非平凡交付强制证据账本与连续两次盲修熔断 |

---

## 3. 明确不借清单与历史红线核对（`notes/rejected/` 全量 11 篇 + 既有宪章）

任何由本研究题 promote 出的 issue 都**不得触碰**以下禁区（除非明确触发对应 Note 的重启条件）：

| `05` 中的概念 / 诱人提议 | 判定 | 本仓红线依据与不借理由 |
|---|---|---|
| 用仓级 `decisions.tsv` 替代或并列于决策记录 | **不借（仓级）；只借思路到单次 run bundle 轨迹** | `AGENTS.md` 硬红线 #3 明确“不设中央手写决策总表”，仓级已有活合同原地挂链 + `notes/{proposed,implemented,archived,rejected}`；但单次研究 run 的 `journal.md`/`## Decisions` 非常适合借鉴只追加结构化 TSV/JSONL 思路 |
| 引入新任务队列文件 `tasks.md` 或独立纸面规划层 | **不借** | `docs/guides/dev-loop.md §0` 沿袭 DSH 纪律，明文否决第二持久计划源 |
| 把 L0 68 道门禁重构为声明式 Descriptor Registry | **不借** | 命中 [gate-registry 否决](../../../../notes/rejected/process/2026-10-23-gate-registry.md)（未触发重启条件） |
| 改写 `guard-ledger` 主键为机制键 / 增加手写 `covers` 声明 | **不借** | 命中 [guard-ledger-mechanism-key 否决](../../../../notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md)（防重开手写凭证口子） |
| 新增纯文档/元数据 L0 门禁（例如把“5 放 3 删”或“原则点名”做成 L0 门禁） | **不借** | `docs/testing.md §2.6` 已冻结新增纯文档/元数据 L0 门禁，控制 `LOC(tests+checks)/LOC(src)` |
| 给研究质量加数值 Floor 机械门禁或 evidence `caliber` 必填门禁 | **不借** | 命中 [floor-gates 否决](../../../../notes/rejected/process/2026-09-24-floor-gates.md) 与 [frontmatter-caliber-gate 否决](../../../../notes/rejected/process/2026-09-24-frontmatter-caliber-gate.md) |
| 用 `workflow` 替代 Agent Teams 做研究主编排 / 拆第 5 研究角色 `synthesizer` / 加机械文本 HITL 标签 / 引 `browser-use` / 做网络代理自愈 | **不借** | 分别命中 [workflow-adoption](../../../../notes/rejected/architecture/2026-09-30-workflow-adoption.md)、[synthesizer-role](../../../../notes/rejected/architecture/2026-09-24-synthesizer-role.md)、[hitl-feedback-protocol](../../../../notes/rejected/feature/2026-10-06-hitl-feedback-protocol.md)、[browser-use-adoption](../../../../notes/rejected/feature/2026-09-30-browser-use-adoption.md)、[channel-restart-selfheal](../../../../notes/rejected/process/2026-10-12-channel-restart-selfheal.md)、[network-vanilla-restore](../../../../notes/rejected/simplification/2026-10-13-network-vanilla-restore.md) 与 [ui-skin](../../../../notes/rejected/feature/2026-09-24-ui-skin.md) |
| 引入 Promptfoo / DeepEval / Ragas 等重型外部 Eval 框架 | **不借** | [agent-eval-and-harness-evolution Note](../../../../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md) 已否决平行依赖树，Eval 全部建立在 `vendor/dsh` 原生能力之上 |
| 把 Critic 校准或真模型 Eval 塞进 required CI，或设强制代码覆盖率百分比硬线 | **不借** | [2026-12-25 Note](../../../../notes/implemented/testing/2026-12-25-mdast-markdown-oracle-and-type-escape-closure.md) 与 [quality-architecture-v2 Note](../../../../notes/implemented/testing/2026-12-05-quality-architecture-v2.md) 明确锁定 |
| 把 `mutation.e2e.ts` 塞进 `pre-commit` 或 Push CI，或为本仓建 `.claude/` / `CLAUDE.md` | **不借** | [2026-12-21 Note](../../../../notes/implemented/testing/2026-12-21-quality-at-commit-deep-seams.md) 与 `AGENTS.md` 硬红线 #5 |

---

## 4. 四条主线的共同约束（准入硬尺）

1. **先减法再加法**：凡新增 1 个窄 Host 工具或硬守卫，同 diff 必须清理对应的重复散文约束；凡升级测试防线，必须同步清退脆测试或波次堆叠文件，不得让 `LOC(tests+checks)/LOC(pack src)` 从 3.16 继续走高。
2. **绝不碰 `vendor/dsh/`**：所有借鉴完全在 `packages/deep-research-pack/`、`mcp/`、`checks/`、`probes/`、`tests/`、`docs/` 与 `.agents/skills/` 内完成。
3. **不新增纯文档/元数据 L0 门禁**：研发流程借鉴（“5 放 3 删”派活、异厂商 `Attention` 复查、`explain-the-number` 汇报）作为轻指导融入既有指南与技能，不堆新门禁。
4. **单源与红灯先证**：所有新增校验/解析必须复用单源纯函数，且每项落地必先注入目标回归见到真实红灯。

## 5. 什么会改变本基线结论

- 若续记 `escape-rate-ledger` 2026-12 窗口后发现 P0/P1 逃逸热点已彻底转移（例如全部集中在 MCP 跨进程并发或某类具体回归），应按 12 月真实逃逸归因重排 Wave 1 与 Wave 2 的先后顺序；
- 若 `vendor/dsh` 后续由人类显性升 pin 并原生提供结构化团队任务板字段、原生 append-only run 日志或跨厂商 Eval runner，相关自建窄工具方案应立即收敛或退让给 DSH 原语。
