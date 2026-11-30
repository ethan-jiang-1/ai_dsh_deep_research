---
status: 已结
opened: 2026-11-29
---

# 推敲：Agent 本体评测底座、DSH 原生运行态硬边界与测试资产代谢演进（Goal-Driven 实施卡）

> 立卡：2026-11-29 ｜ 状态：已结 ｜ 类型：Feature ｜ 结论倾向：现在做 ｜ 可关闭：是
> 去向：implemented — `notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md`（业务验收 owner = 用户；含 `D61` 宪章升级，须用户拍板授权后启动 `/goal` 推进）
> 调研依据：[eval-and-harness-evolution 调研题](../research/eval-and-harness-evolution/README.md)（[RE-01/02/04 审计与 DSH 原生杠杆矩阵](../research/eval-and-harness-evolution/2026-11-29-re01-02-04-audit-and-dsh-leverage.md) · [宪章内化蓝图](../research/eval-and-harness-evolution/2026-11-29-constitution-internalization-blueprint.md)）

**问题与期望结果：** 吸收 `RE-01`（测试策略）、`RE-02`（Harness 控制面）与 `RE-04`（Agent 应用本体评测）并对照本仓现状与 `vendor/dsh`（`dsh-v0.2.1-rc.5`）实测盘点后，暴露出一条影响长期复利的结构性失衡：① **研发静态门禁已接近过载**——测试/门禁代码量达产品 `src/` 的 `3.08×`（55.2K vs 17.9K 行，63 道 L0 门禁、4 本互锁台账、`pre-commit` ~1 分钟、`pnpm test` 绿灯倾倒数千行日志、`md-links` 扫 `notes/archived/` 逼改 28 篇冻结归档、42/297 测试停在 `self-referential`、缺乏带分母的逃逸率）；② **产品侧 Agent 本体评测与终端硬边界几乎空白**——`critic.patch.yml` 存在“宁可误报也不放过”提示词政策污染且从未测过 `TPR/TNR/Youden J`，全部 6 支行为探针与 `l4-lite` 均为 `repeat=1` 单跑且缺 `Mb=0` 附带损伤断言，工作区已有 ~75 场真实 run 却未沉淀为 Error-Analysis-First 评估集，Lead 常驻提示达 ~28 KB 且挂载了口头禁用的 `tool-web`，终端用户安装态仍完全退回 Layer 1 纯 Markdown 劝说。期望结果：**最大化复用 `vendor/dsh` 原生原语、净减法并行**，按 **R0 → R4** 五个垂直轮，立住「研发控制面轻快防假绿 + 产品侧 DSH 工具流水线硬边界 + `pass^k`/Critic 校准/75 场真实 run 评估底座 + `D61` 宪章持久化内化」，让本仓在未来模型换代与功能演进中越跑越稳、越跑越轻。

**当前情况：** 调研题 `eval-and-harness-evolution` 已定性，并已逐项核实 `vendor/dsh` `base`/`web-app` 出厂默认挂载能力（`spill-policy`、`compaction-tool-result-pruner`、`repeat-tool-reminder`、`fs-observation-policy`、`workspace-changes`、`session-stats`、`llm-pi-ai`）与原生可扩展 Seam（`ctx.tools.guard`、`tools/post-execute`、`dsh-llm-replay`、`dsh-session-snapshot`、`dsh-hooks-claude-code`、`dsh-sandbox-local`）。本卡已按 Goal-Driven 结构收口至 `待落地`（注：`待落地` 不是实施授权，待用户拍板后直接用 `/goal` 驱动）。

**未决问题：** 架构主线已收敛，无前置设计阻塞。执行期有三个实测核对点按实测事实决策：① **R1.1** 实测 `dsh-v0.2.1-rc.5` 下 Host 插件内注册的 `ctx.tools.guard` / `tools/post-execute` 能否从 `exec` 上下文直接读取当前会话 `agentPreset`（若仅能读路径/会话元数据，则以 bundle 路径与会话身份精确兜底并在上游账本记录）；② **R3.2** 依据 20–30 条埋雷校准集实测同模 Critic 的 `Youden J`（`≥0.70` 且 `TNR ≥ 0.90` 时异源 `dsh-llm-pi-ai` 留作可选高可靠档，`<0.50` 时升为强建议/下沉更多代码断言）；③ **R0.4** 核实 `pre-commit` 按改动面路由后的实测耗时是否压进 `<15s`（否则将 `scripts-typecheck` 迁至 push CI 并同步将 `pnpm typecheck` 补入 `ci.yml`）。

**下一步：** 请用户审阅本卡与调研材料（尤其是 `D61` 宪章内化范围与 R0–R4 节奏）；拍板授权后，直接以本卡作为 `/goal` 驱动目标，按 **R0 → R1 → R2 → R3 → R4** 顺序自主推进，每轮过齐红→绿证与机械门禁后再进入下一轮。

---

## 一、Owner 长期战略与四条不可违背铁律

1. **DSH 原生优先，绝不重复造轮子（严守 `vendor/dsh/` 只读与 [D60](../../../docs/decisions.md#d60)）**：
   - `base` / `web-app` 已有输出背压（`spill-policy` + `compaction-tool-result-pruner`）、循环防呆（`repeat-tool-reminder`）、先读后改（`fs-observation-policy`）、每 turn 隔离差分（`workspace-changes`）、全会话统计（`session-stats`）、多厂商路由（`llm-pi-ai`）——一律直接消费，绝不自建第二套。
   - 坚决不引入 Promptfoo / DeepEval / Ragas / Inspect AI，不上形式化证明 / 全量 DST / DTU / 覆盖率 KPI / 重型 SDD。
2. **减法与加法并行（净复杂度下降）**：
   - 产品侧每落一条 `ctx.tools.guard` / `tools/post-execute` 运行态硬边界，同轮删掉 `lead.patch.yml` / `critic.patch.yml` 中对应的重复散文与历史补丁；
   - 研发侧补 `run_silent` / `no-wide-suppress` 的同时，按 DSH `dsh-find-simplifications` 铁律停扫 `notes/archived/`、压减 `pre-commit` 耗时并合并/退役冗余 L0 门禁与低价值 `self-referential` 用例。
3. **宪章内化与载体同 diff（严守 `doc-now-only` 与 `doc-budgets.json`）**：
   - 每轮机制一旦落地绿灯，同 diff 将对应持久条款写入唯一宪法落点（[docs/policy.md](../../../docs/policy.md) / [packages/deep-research-pack/AGENTS.md](../../../packages/deep-research-pack/AGENTS.md) / [docs/testing.md](../../../docs/testing.md) §2.5 / [docs/decisions.md](../../../docs/decisions.md) `D61` / [CONTRIBUTING.md](../../../CONTRIBUTING.md)），绝不先写空头宪法，也绝不把持久原则留在即将归档的卡里。
4. **双视角诚实边界**：
   - 真模型评测（R2/R3）继续严格隔离在 `REAL_MODEL` 闭集与非 keyless 车道，严禁污染 `pnpm test`（`layering` 守卫）；无凭据环境如实报 exit 2（未跑 ≠ 通过）。

---

## 二、Goal-Driven 五轮演进路线（R0 → R4）

> **每轮推进协议（供 `/goal` 自主迭代）**：每轮开始前先立该轮红证 → 实施并跑通该轮验证面 + `pnpm verify && pnpm test` → 刷新对应宪法段（只写已成立事实）→ 进入下一轮；同一面连续 3 轮无法转绿则按 [docs/testing.md §5](../../../docs/testing.md) 标 `blocked` 并给出精确阻塞因。

### R0 · 研发控制面止血、输出背压与归档减负（先让开发内环轻快且不撒谎）

- **Goal**：消除测试日志上下文洪灾、堵住 `0` 用例空跑与宽抑制绕过漏洞、对齐 DSH 冻结归档纪律、压缩 `pre-commit` 耗时并堵住 push CI 的 TS `gaslight` 窗口。
- **核心动作**：
  1. **输出背压与防空跑包装（`tools/test/run-silent.mjs` + `package.json` 入口）**：实现全绿单行汇总（含实际 `executed_tests` 与 `skipped == 0` 断言）、失败全量倾倒 + 日志落盘、`set -euo pipefail`；同步将 [tools/hooks/pre-commit](../../../tools/hooks/pre-commit) 升级为 `set -euo pipefail`。
  2. **零历史债硬墙（`no-wide-suppress`）**：在 `checks/verify/` 新增 diff/全量门禁，拦截新增文件级宽抑制注释（`/* eslint-disable`、`/* oxlint-disable`、`// @ts-nocheck`、`// @ts-ignore`），`.oxlintrc.json` 开启 unused-disable 检查并按需扩面至 `checks/`、`tools/`。
  3. **归档免扫与账本清债（对齐 DSH `dsh-find-simplifications`）**：让 `md-links` / `md-anchors` 停止校验冻结的 `notes/archived/` 出链（保留入口指针约束），彻底终结“改活面逼改 28 篇冻结归档”的内耗；清理 [_backlog/triggers.md](../../triggers.md) 中已清偿/已退役的 7 条滞留行。
  4. **`pre-commit` 按改动面提速 + Push CI 补类型面**：借鉴 `vendor/dsh/scripts/change-scope.ts` 压缩本地 `pre-commit` 耗时至 `<15s`（重型全量检查留 CI），并评估/补齐 [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml) 的类型检查（消除 TS `gaslight` 窗）。
  5. **即时宪章内化（K5/K6 研发段）**：在 [docs/policy.md](../../../docs/policy.md) 写入“冻结归档免扫”与减法代谢条款，在 [docs/guides/dev-loop.md](../../../docs/guides/dev-loop.md) 登记 `run_silent` 与 `pre-commit` 路由。
- **R0 完成判据（红→绿）**：
  - 注入 0 用例测试过滤 → `run-silent` 真实红灯；正常全绿输出 ≤10 行；
  - 注入 `/* oxlint-disable */` 或 `// @ts-nocheck` → `no-wide-suppress` 真实报红（含 `gates.e2e --gate=no-wide-suppress` 绿）；
  - `pre-commit` 局部改动实测耗时 `<15s`；`pnpm verify && pnpm test` 全绿。

### R1 · 产品 Agent 瘦身 + DSH 原生工具流水线运行态硬边界（终结用户安装态纯散文劝说）

- **Goal**：把终端用户侧最致命的研究契约红线从 Layer 1 散文迁入 DSH 原生工具流水线（随 npm 包发货），并同步大幅削减 `lead.patch.yml` / `critic.patch.yml` 的重复提示与冲突工具。
- **DSH 原生 Seam**：`ctx.tools.guard(guard)`（单调守卫）、`tools/post-execute`（`additionalContexts` 即时修法反馈）、`ctx.tools.restrict`、DSH 生产原语 `Context` + `ToolRuntime` 进程内直测（`D60`）。
- **核心动作**：
  1. **Judge 去政策污染 + Lead 减法瘦身**：
     - 删除 [critic.patch.yml](../../../packages/deep-research-pack/presets/critic.patch.yml) 的 `"宁可误报也不放过"` 偏置句（刚性放行由外部确定性代码守卫）；
     - 从 [lead.patch.yml](../../../packages/deep-research-pack/presets/lead.patch.yml) 移除与 `"你不代跑搜索"` 直接冲突的 `tool-web` 及非 Lead 角色的 `customSkillDirs`，消除与 [content/manual.md](../../../packages/deep-research-pack/content/manual.md) 逐字重复的规则段（同步下调 `checks/lib/repo/content-budget.mjs` 对应常驻上限，防回弹）。
  2. **随包内嵌 DSH 运行态硬边界模块（`packages/deep-research-pack/src/guards/`，~150 行 TS）**：
     - **单调守卫（`ctx.tools.guard`，Minefield 硬雷区）**：① Critic / `claim-verdict` 写入 `final.md` / `evidence/*.md` 一票拒绝；② `present` 交付前置单调守卫——校验 `final/readable-vN.md` + `final/vN` + `review/readiness.json (PASS)` + `question.md §Decisions` 拍板行齐备（复用 `src/lib/` 同源纯核，不抄影子契约），缺项同步拒绝并输出精确修法；
     - **写后即时纠偏（`tools/post-execute` + `additionalContexts`）**：写入 `evidence/*.md`（缺八字段）、`leads.md`（状态值漂移）、`findings.md`（缺 `F#`/路径简写）或 `review/claims.json`（非法 schema）后，当步注入带精准修法的 `additionalContexts`，保留原始 `tool/result` 审计真相。
  3. **进程内 DSH 原语回归（D60）+ 静态反回流门**：
     - 直接挂载 `vendor/dsh` `Context` + `ToolRuntime` 在 `pnpm test` 秒级测试全部正反例（恶意越权写、缺件 `present`、缺字段 `evidence` 触发即时纠偏、HMR `dispose()` 无残留）；
     - 新增静态测试防 `critic.patch.yml` 回流“宁可错杀/误报”政策词及 Lead 挂载冲突 `tool-web`。
  4. **即时宪章内化（K3/K4 产品段）**：在 [packages/deep-research-pack/AGENTS.md](../../../packages/deep-research-pack/AGENTS.md) 写入“DSH 工具流水线硬边界优先于散文劝说”“Judge 无政策化”“禁挂口头禁用工具”条款（严守 6,144 B 上限）。
- **R1 完成判据（红→绿）**：
  - Lead 常驻提示（`lead.patch.yml` + `manual.md`）总字节数较基线 `27,747 B` **实测显著下降**；
  - 进程内 DSH 原语测试证明 Critic 越权写与缺件 `present` 被单调守卫 100% 拦红、合法路径绿灯、HMR 卸载干净；
  - `pnpm verify && pnpm test && pnpm typecheck && pnpm build` 全绿；L1 `preset.e2e` + `pack.e2e` + `lifecycle.entry` 绿（含 tarball 随包产物验证）。

### R2 · Agent 评测底座：`pass@k / pass^k` + `Mb = 0` + 75 场历史 Run 真实失效集

- **Goal**：结束行为探针 `n=1` 单跑与“只验正向产物不验附带损伤”的状态，把工作区 ~75 场真实历史 run 沉淀为可复跑、分 Regression/Capability 的 Error-Analysis-First 评估集。
- **DSH 原生 Seam**：`@deepseek-ai/dsh-workspace-changes`（`workspace/changes` 隔离快照差分）、`@deepseek-ai/dsh-session-stats`（全会话成本/时延口径）、`@deepseek-ai/dsh-llm-replay`（无密钥回放与故障注入）、`@deepseek-ai/dsh-sandbox-local`（环境错 vs 能力错分桶口径）。
- **核心动作**：
  1. **无偏评测统计纯核（`checks/lib/probes/eval-stats.mjs` + keyless 单测）**：实现组合数无偏 `pass@k` / `pass^k`（U-statistic）、95% 区间、单实例条件 NFR（分母严格锁死 `M_old = 1`，强校验 `case_id` 全集对齐与 `1 <= k <= n`）、三元组版本记录（`model_snapshot_id` + `pack_git_sha` + `eval_set_sha`）。
  2. **升级 `probes/behavior/*.mjs`**：
     - 支持 `--runs <k>`（默认保留快速单跑供开发调试，发版/换代门禁模式 `--runs 3+` 输出 `pass@k` / `pass^k` JSON 摘要）；
     - 修正 [rerun-triage-probe.mjs](../../../probes/behavior/rerun-triage-probe.mjs) 提示泄题（去掉 prompt 中明写 3 条评分细则的引导，仅给真实用户一句不满）；
     - 在 [wave-execution-probe.mjs](../../../probes/behavior/wave-execution-probe.mjs) 接入 `workspace/changes` / 初始文件哈希基线，显式断言无关 bundle 文件零改动（`Mb = 0`）并补评测器空操作自检。
  3. **扩展 [`run-trajectory-core.mjs`](../../../checks/lib/analyze/run-trajectory-core.mjs) 穿透 Retry-Masking**：并列拆报 `first-attempt`（首次写入/抓取/Critic r1 通过率）与终态通过率，对齐 `dsh-session-stats` 统计口径。
  4. **Error-Analysis-First 真实失效集（基于 ~75 场历史 `drt_*` run）**：
     - 对 `research-workspace/` + `archive/` 批量运行 `run-trajectory` 聚类 Smells + 人工 Open/Axial Coding，整理并冻结 **20–30 条真实失效场景清单**（存 `tests/fixtures/agent-eval/`，严格拆分为 `regression` 与 `capability` 两桶，标注失败类、预期不变量与对应无密钥回放/真模型验证路径）。
- **R2 完成判据（红→绿）**：
  - `eval-stats.mjs` 境界单测全绿（含非法 `n < k`、`case_id` 失配、单实例负翻转、零样本 fail-closed 拦红）；
  - 至少 2 支核心行为探针（`discipline-probe`、`rerun-triage-probe` 或 `wave-execution-probe`）跑通 `--runs 3` 并产出含 `pass@3` / `pass^3` / `Mb=0` / 三元组的留档报告（若无密钥环境则记 exit 2 + 进程内合成日志回归证）；
  - 20–30 条真实失效集落地，至少 5 条高频接缝故障可通过 `dsh-llm-replay` / 进程内确定性测试秒级复现。

### R3 · Critic（生产 LLM-as-a-Judge）埋雷校准闭环与 `dsh-llm-pi-ai` 异源对照

- **Goal**：第一次真正量化本仓最核心的生产 LLM Judge（Critic / `claim-verdict`）的真实判别力，堵住“只核 JSON 格式不核判得准不准”的盲区。
- **DSH 原生 Seam**：`@deepseek-ai/dsh-llm-pi-ai`（`base` 已挂载，零新 SDK 依赖支持多厂商异源路由）+ `@deepseek-ai/dsh-llm-deepseek`。
- **核心动作**：
  1. **Judge 校准诊断门禁纯核（`checks/lib/probes/judge-calibration.mjs` + keyless 单测）**：
     - 强制拆报 `TPR`、`TNR`、`leniency = FP / (FP + FN)`、`Youden J = TPR + TNR - 1` 与 Agresti-Coull 95% CI；
     - 实现跨代/跨模型漂移诊断门禁：零正/负例 fail-closed、低 `J` 拦红、并列门控 `|ΔJ|` / `|ΔTPR|` / `|ΔTNR|`（堵住 `TPR`/`TNR` 反向等幅抵消致 `ΔJ = 0` 的后门），超阈自动 `REJECT_FALLBACK_HUMAN_OR_CODE`。
  2. **20–30 条埋雷 Critic 校准集（`tests/fixtures/critic-calibration/`）**：
     - 覆盖正例（真实一手支撑）与典型坏例（伪引用、偷换单位/口径、二手冒充一手、未抓原文编造 quote、矛盾反证静默省略、无充分证据应判 `unverifiable`），附独立人工金标；
     - 前置空操作/恒假与参考解自检（验证评测脚本本身零污染）。
  3. **首次实测与同模 vs 异源对照（`probes/behavior/critic-calibration-probe.mjs`，登记 `REAL_MODEL` 与 `probes/INDEX.generated.md`）**：
     - 实测当前 DeepSeek Critic 在无政策提示下的 `TPR / TNR / leniency / Youden J`；
     - 预留并验证经 `dsh-llm-pi-ai` 切换异源模型跑同一校准集的配置路径（有异源 Key 时实测对比 `ΔJ / ΔTPR / ΔTNR`，无 Key 时经 keyless 契约测试验证路由配置并诚实标注未跑）。
- **R3 完成判据（红→绿）**：
  - `judge-calibration.mjs` 单测拦红全部 4 类坏输入（零负例、低 `J`、`ΔJ=0` 但 `ΔTPR=-0.10 / ΔTNR=+0.10` 反向抵消、空操作被判 PASS）；
  - 校准集基线数据与实测报告落盘（有 Key 跑出真实混淆矩阵；无 Key 时明确标 exit 2，绝不造假绿）。

### R4 · 宪章总成（`D61`）、带分母逃逸率、写边界锁与资产减法收口

- **Goal**：把 R0–R3 的所有成果升级为仓级永久法律与代谢机制，完成一轮实打实的资产减法，让后续任何模型换代或新会话都自动运行在这套体系内。
- **DSH 原生 Seam**：`@deepseek-ai/dsh-hooks-claude-code`（`.claude/hooks.json` 跨 Claude Code & DSH 通用）、`vendor/dsh/.agents/skills/dsh-find-simplifications/SKILL.md` 义务减法法。
- **核心动作**：
  1. **正式内化宪法与 `D61`（严格按[宪章内化蓝图](../research/eval-and-harness-evolution/2026-11-29-constitution-internalization-blueprint.md)）**：
     - 在 [docs/testing.md](../../../docs/testing.md) 新增 `§2.5 Agent 本体评测与资产代谢宪章`（锚点 `#agent-eval-and-metabolism-charter`），收束 K1–K6；
     - 在 [docs/decisions.md](../../../docs/decisions.md) 新增 **D61** 路由行；
     - 在 [CONTRIBUTING.md](../../../CONTRIBUTING.md) `§Development charter` 补入资产减法与换代 `Stress-test & Strip` 原则；
     - 升级 [.agents/skills/reviewing-a-delivery/SKILL.md](../../../.agents/skills/reviewing-a-delivery/SKILL.md)：P0/跨面/宪章类交付强制要求**独立上下文子代理 Evaluator** 复核（打破同会话自审偏置）与 2 轮盲修熔断提醒。
  2. **写边界保护（`.claude/hooks.json` + `.github/CODEOWNERS`）**：
     - 配置 `.claude/hooks.json`（`PreToolUse` 拦截对 `vendor/dsh/`、`notes/archived/` 的误写，对核心契约测试修改显式告警/确认），兼容 DSH `dsh-hooks-claude-code` 与 Claude Code；补 `.github/CODEOWNERS`。
  3. **带分母的月度逃逸率台账 + 一轮真实资产减法**：
     - 建立极简滚动逃逸率记录（窗口合入数/真实 run 数作分母，合并后回归/run 逃逸作分子，按失败类归因）；
     - 按 DSH `dsh-find-simplifications` 跑一轮真实减法：① 消化 `asset-ledger` 中至少 10 条高价值 `self-referential` 测试为外部/性质/变异守卫（含对 `packages/deep-research-pack/src/lib/` 补核心 PBT 或 diff 级变异验证）；② 合并或退役 ≥3 道重复/低收益的 L0 门禁或冗余测试文件（净减负）；③ 放宽 `client-file-size` 为受控例外表形态（对齐 `script-file-size`）。
  4. **毕业 Note 与归档收口**：
     - 撰写 `notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md`（仅录实际跑过的真红→真绿证据）；
     - 刷新 `pnpm docs:gen`、`node probes/_index.mjs --write`、asset/guard 台账；
     - 跑独立上下文对抗自审，全部绿灯后提请用户最终验收并同变更归档本卡与研究题。

---

## 判据形状（D51 / D52 必填）

本卡在 R0–R3 引入四组机器判据，均严守「判据不猜，投影不编」：

- **权威事实**：
  1. `run-silent`：读取测试 runner 结构化输出（TAP / test count 汇总）与进程真实退出码（`pipefail`），不靠 grep “PASS” 字样；
  2. `packages/deep-research-pack/src/guards/`：读取工具调用实参 + bundle 磁盘权威 JSON（`review/readiness.json`、`question.md §Decisions`、`evidence/*.md` frontmatter），不信模型口头自述；
  3. `eval-stats.mjs`：读取独立采样 `0/1` 结果表与三元组 SHA 清单；
  4. `judge-calibration.mjs`：读取人工金标与 Judge 结构化 JSON 裁决生成的混淆矩阵 `(TP, FP, TN, FN)`。
- **读取方**：本地/CI 测试包装器、DSH 运行态 `ToolRuntime` 流水线、行为探针与 Critic 校准脚本。
- **坏输入（fail-closed）**：
  - `run-silent`：缺用例计数 / `executed == 0` / `skipped > 0` → **红**；
  - `guards`：`readiness.json` 缺席/不可解析/`readiness !== 'PASS'` / 目标路径越界 → **拒绝调用并给出可执行修法**；
  - `eval-stats`：`n < k` / `case_id` 集合失配 / 布尔冒充整数 / 缺三元组字段 → **抛错阻断**；
  - `judge-calibration`：`n_pos == 0` 或 `n_neg == 0` / `J < min_j` / `|ΔJ|`·`|ΔTPR|`·`|ΔTNR|` 任一超阈 → **`REJECT_FALLBACK_HUMAN_OR_CODE`**。
- **旧形态**：`probes/behavior/` 单跑模式保留兼容（默认 `--runs 1` 仅作开发快探，发版/换代统计门禁要求 `--runs >= 3`）；`notes/archived/` 旧历史文件保持冻结只读，不再由 `md-links` 强行改写。
- **反证**：每组判据同 diff 在 `tests/` 落地边界/变异矩阵单测（空跑 0 用例、越权写、缺件 `present`、`n < k`、零负例、`ΔJ=0` 反向抵消、空操作污染），并经注入回归真红→真绿证明。

---

## 验收标准

1. **研发控制面（R0）**：`run-silent`（含 `executed_tests > 0` 与 `skipped == 0` 负控）落地；`no-wide-suppress` L0 门禁落地且 `gates.e2e --gate=no-wide-suppress` 绿；`md-links` 免扫 `notes/archived/`；`_backlog/triggers.md` 零滞留已清偿项；本地 `pre-commit` 局部改动实测 `<15s`。
2. **产品硬边界与减法（R1）**：`critic.patch.yml` 零“宁可误报/错杀”偏置词；`lead.patch.yml` 移除 `tool-web` 与非 Lead 技能目录、消除与 `manual.md` 重复段且常驻总字节较 `27,747 B` 实测下降；`src/guards/` 基于 `ctx.tools.guard` + `tools/post-execute` 随 npm 包落地，DSH 生产原语进程内测试 + `pack.e2e` + `lifecycle.entry` 全绿。
3. **Agent 评测底座（R2）**：`eval-stats.mjs` 无偏 `pass@k` / `pass^k` / 条件 NFR 边界单测全绿；`probes/behavior/` 支持 `--runs k`、`rerun-triage-probe` 消除提示泄题、`wave-execution-probe` 增 `Mb = 0` 断言；`run-trajectory-core` 并报 `first-attempt`；基于历史 run 的 20–30 题真实失效集落地并区分 `regression` / `capability`。
4. **Critic 校准闭环（R3）**：`judge-calibration.mjs` 诊断门禁单测全绿；20–30 条埋雷 Critic 校准集 + 空操作/参考解自检落地；产出首次同模实测混淆矩阵（或无 Key 诚实 exit 2 + keyless 路由验证），并打通 `dsh-llm-pi-ai` 异源评委配置路径。
5. **宪章内化与净减法（R4）**：`D61` 写入 `docs/decisions.md`，`docs/testing.md §2.5`、`docs/policy.md`、`packages/deep-research-pack/AGENTS.md`、`CONTRIBUTING.md` 全部同步且 `doc-budgets` / `doc-now-only` / `docs-reference-fresh` 全绿；`.claude/hooks.json` 与月度逃逸率台账落地；完成一轮实测减法（消化 ≥10 条 `self-referential` 资产 + 合并/退役 ≥3 项冗余门禁/测试）；毕业 Note 仅录实际运行证据并经独立上下文自审通过。
6. **全局收尾门禁**：`pnpm verify && pnpm test && pnpm lint && pnpm typecheck && pnpm test:vendor && pnpm release:check` 全绿；涉及改动面对应的 L1 / L2 / 真模型档按 [docs/guides/dev-loop.md §2](../../../docs/guides/dev-loop.md) 实跑或分列未跑原因。

---

## 关闭条件

- R0–R4 验收标准全部满足且机械门禁全绿；
- 独立上下文对抗自审（`reviewing-a-delivery`）结论记录且无未决阻断项；
- 毕业 Note `notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md` 与 `D61` 落盘；
- 用户完成阶段与业务验收确认后，同变更将本卡 `git mv` 至 `_backlog/_archived/settled_issues/`（`status: 已结`、`可关闭：是`）并将研究题 `eval-and-harness-evolution/` 同变更迁入 `_backlog/_archived/research/`。
