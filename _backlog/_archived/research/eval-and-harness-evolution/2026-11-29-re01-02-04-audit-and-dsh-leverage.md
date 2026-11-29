---
topic: re01-02-04-audit-and-dsh-leverage
intent: 基于 RE-01 / RE-02 / RE-04 三套交付物对本仓做双视角代码级审计，并盘点 vendor/dsh（dsh-v0.2.1-rc.5）原生可复用机制与本仓最后 20% 专属缺口
---

# RE-01 / RE-02 / RE-04 对照审计与 `vendor/dsh` 原生杠杆矩阵

> 外部输入源（仓外研究库，只读参考）：`ai_dev_harness_testing/20-deliverables/` 下 `re-01-test-strategy`、`re-02-harness-engineering`、`re-04-agent-eval-engineering`。本文件记录对本仓实测盘点后的确定结论、DSH 原生复用映射、明确不做的边界及可证伪条件。

---

## 一、核心诊断：结构性两极分化（3.08× 静态门禁 vs 空白的 Agent 评测）

对本仓源码、门禁、台账与运行区逐项盘点后，最核心的事实并非“没有测试策略”，而是**严重的两极分化**：

1. **静态研发底座已高度成熟（接近甚至局部越过过载线）**：
   - 已落地三环四账五关（[docs/testing.md](../../../../docs/testing.md)）、[D60](../../../../docs/decisions.md#d60) E2E 雷达下沉 + DSH 武器库 W1–W5、63 道 L0 结构门禁 + `gates.e2e` 真注入反证、AST 自动推导 `oracleType` 的 297 条资产账（[asset-ledger/ledger.json](../../../../tests/fixtures/asset-ledger/ledger.json)）、343 条事故守卫账（[guard-ledger/ledger.json](../../../../tests/fixtures/guard-ledger/ledger.json)）、慢资产数量上限（`smoke-cost-budget`）、UTF-8 字节文档预算（[checks/doc-budgets.json](../../../../checks/doc-budgets.json)）、CI `yaml@2 + bash -eo pipefail` 外部判官。
   - **过载信号**：产品核心源码 `packages/deep-research-pack/src/` 约 **103 文件 / 17.9K 行**（全包含 presets/content 约 25.6K 行），而测试与维护基建（`tests/` + `checks/` + `tools/` + `probes/`）已达 **353 文件 / 55.2K 行（`3.08×`）**；`pre-commit` 单次约 ~1 分钟；`notes/archived/` 滞留 138 篇且被 `md-links` 扫描导致 28 篇“冻结归档”被事后修改（[_backlog/triggers.md](../../../triggers.md)）；资产账中仍有 **42 / 297（14.1%）** 进程内测试停在 `self-referential`，且缺乏带分母的逃逸率衡量门禁 ROI。
2. **产品侧 Agent 本体评测（`RE-04`）与终端硬边界近乎空白**：
   - 本仓交付的核心产品是**多角色、长程、有状态、自带生产级 LLM-as-a-Judge（Critic）的 Deep Research Agent**，且 `research-workspace/` + `archive/` 已沉淀约 **75 场真实研究 run**。
   - **关键空白与直击踩坑**：
     1. **Critic 提示词政策污染 + 零校准**：[critic.patch.yml](../../../../packages/deep-research-pack/presets/critic.patch.yml) 显式写入 `"宁可误报也不放过"`（直接命中 `RE-04/03` Kudum et al. 警告的“政策污染概率估计”），而刚性放行红线其实已外置在 [verdict-audit-core.mjs](../../../../checks/lib/gates/verdict-audit-core.mjs) 与 `node-gate` 代码里；且至今从未测量过 Critic 的 `TPR / TNR / leniency / Youden J`；
     2. **全部 6 支行为探针与 `l4-lite` 均为 `repeat = 1` 单跑**：无 `pass@k` vs `pass^k`、无模型快照三元组锁版、无单实例条件 NFR；[rerun-triage-probe.mjs](../../../../probes/behavior/rerun-triage-probe.mjs) 提示词直接泄露 3 条评分细则；[wave-execution-probe.mjs](../../../../probes/behavior/wave-execution-probe.mjs) 只验正向目标（`Rc`），不验无关 bundle 文件的附带损伤（`Mb = 0`）；
     3. **终端用户安装态退回 Layer 1 纯 Markdown 劝说**：开发仓 `checks/run-gates/` 不随 npm 包分发（[_backlog/triggers.md](../../../triggers.md)），真实用户侧的 8 字段证据卡、Critic 只读、五步交付顺序全靠散文自觉；
     4. **Lead 常驻提示膨胀 + 工具/指令冲突**：[lead.patch.yml](../../../../packages/deep-research-pack/presets/lead.patch.yml)（~11 KB 密集规则墙）+ [content/manual.md](../../../../packages/deep-research-pack/content/manual.md)（~17 KB）合计 ~28 KB 在 Lead 每轮每步重传（撞 `RE-04/05` 步数二次 Input Token 墙），两处大段重复；Lead persona 写明 `"你不代跑搜索"` 却仍挂载 `tool-web`，并挂载全部 4 个角色的 `customSkillDirs`。

---

## 二、`vendor/dsh`（`dsh-v0.2.1-rc.5`）原生能力 1-to-1 杠杆矩阵

逐项核验 `vendor/dsh/packages/bundle/{base,web-app}/cordis.patch.yml` 及各子系统源码与文档后，确认 **70%–80% 的能力无需外部框架或自造轮子**：

### 1. DSH `base` / `web-app` 出厂已默认挂载（勿重复造轮子，只校准/消费）

| DSH 原生包 | 位置（`vendor/dsh/`） | 解决的 RE-02 / RE-04 诉求 | 本仓应做动作 |
|---|---|---|---|
| `@deepseek-ai/dsh-spill-policy` + `dsh-spill-local` | `packages/bundle/base/cordis.patch.yml` | 工具超大输出自动落私有文件并返定位符与 `retrievalHint`（输出背压） | **不重造**；核对 `lead.patch.yml` 中 `sampleOverCapGlobResults: false` 等覆盖是否与背压冲突 |
| `@deepseek-ai/dsh-compaction-tool-result-pruner` | `packages/bundle/base/cordis.patch.yml` | 零 LLM 掐头留尾剪枝 + `compaction/prune` 影子计价，原始日志完整留存 | **不重造**；直接依赖 |
| `@deepseek-ai/dsh-repeat-tool-reminder` | `packages/bundle/base/cordis.patch.yml` | 3/5/8 次相同工具调用自动 `additionalContexts` 纠偏（循环防呆） | **不重造**；直接依赖 |
| `@deepseek-ai/dsh-fs-observation-policy` | `packages/bundle/base/cordis.patch.yml` | `fs/write-intent` / `fs/edit-intent` 强制先读后改与原子版本 CAS | **不重造**；继续由 `run-trajectory-core` 统计 `FS_STALE_VERSION` |
| `@deepseek-ai/dsh-workspace-changes` | `packages/bundle/web-app/cordis.patch.yml` | 每 turn 隔离临时 `GIT_OBJECT_DIRECTORY` 拍只读快照 + 写前备份，发 `workspace/changes` 事件 | **直接消费**：作为探针/评测的 **`Mb = 0`（旁表零附带损伤）** 权威数据源 |
| `@deepseek-ai/dsh-session-stats` | `packages/bundle/web-app/cordis.patch.yml` | 全日志纯 fold 算 `turns / steps / llmMs / toolMs / ttftMs / decodeTokens` | **直接对齐**：评测报表与 `run-trajectory-core` 统一口径，不另立第二套统计 |
| `@deepseek-ai/dsh-llm-pi-ai` | `packages/bundle/base/cordis.patch.yml` | 多厂商路由（OpenAI / Anthropic / 自定义网关），与 `dsh-llm-deepseek` 共存零冲突，支持显式 `retryPolicy` | **直接复用**：用于 Critic 校准集的 **L3 异源评委对照** 与多模型评测，不引外部 SDK |

### 2. DSH 原生可扩展 Seam 与测试/治理工具（直接接入，不另造体系）

| RE-01 / RE-02 / RE-04 缺口 | `vendor/dsh` 原生 Seam / 工具 | 落地方案 |
|---|---|---|
| **产品侧 Layer 1 劝说 → 运行态硬边界**（`RE-02/05`, `RE-04/02` 防线 ②） | `ctx.tools.guard(guard)`（单调不可翻盘守卫）+ `tools/post-execute`（`additionalContexts` 即时修法反馈）+ `ctx.tools.restrict(filter)`（见 `vendor/dsh/docs/tool-execution-pipeline.zh.md`） | 在 `packages/deep-research-pack/src/` 新增薄运行态守卫模块（随 npm 包发货）：① 单调守卫锁 Critic 只读边界与 `present` 交付前置条件；② `tools/post-execute` 在写入 `evidence/*.md` / `leads.md` / `findings.md` / `claims.json` 后即刻注入精准修法提示；③ 裁掉 Lead `tool-web` |
| **场景世界树终态比对 + 多 Agent 回放 + 故障注入**（`RE-04/02`, `RE-04/04`） | `@deepseek-ai/dsh-llm-replay`（父子嵌套回放、`replay.override.json` 故障注入、`assertConsumed()`）+ `@deepseek-ai/dsh-session-snapshot`（`src/workspace.ts` `workspace.expected/` 只读终态比对模式）+ `@deepseek-ai/dsh-agent-loop-testkit` | 无密钥场景下用 `llm-replay` + `agent-loop-testkit` 跑通确定性管线与接缝故障注入；对齐 `workspace.expected/` 约定补齐世界树终态比对 |
| **沙箱隔离与环境错分桶**（`RE-04/02` 防线 ④） | `@deepseek-ai/dsh-sandbox-local`（`denialSignatures` vs `runnerFailureRules` 分桶，`read-only` / `workspace-write` 逐调用策略） | 评测与探针沿用上游分类法，严格拆分“环境/沙箱错”与“模型能力错” |
| **研发侧 Hooks 写边界锁**（`RE-01/03`, `RE-02/05`） | `@deepseek-ai/dsh-hooks-claude-code`（原生支持 `.claude/hooks.json` 的 `PreToolUse` / `PostToolUse` / `Stop`） | 一份 `.claude/hooks.json` 同时在 Claude Code 与 DSH 运行时生效，保护 `vendor/dsh/`、`notes/archived/` 与核心契约测试不被同轮静默篡改 |
| **`pre-commit` 按改动面瘦身**（`RE-01/03`） | `vendor/dsh/scripts/change-scope.ts`（`committed/staged/unstaged` 精准路径提取模式） | 借鉴 `change-scope` 将本地提交内环按改动面路由，把耗时 ~1 分钟压缩至 `<15s`，全量重检留 CI |
| **门禁与归档减法治理**（`RE-01/90`, `RE-02/06–07`） | `vendor/dsh/.agents/skills/dsh-find-simplifications/SKILL.md` + `vendor/dsh/scripts/archived-agent-notes.ts` | 对齐上游铁律：`Archived notes are historical examples, not current authority: never inspect, verify, or repair their outbound links`——让 `md-links` 停扫 `notes/archived/`，并定期执行基于消费证据的义务减法 |

### 3. 盘点后真正必须本仓自建的「最后 20%」专属资产

1. **深研域运行态守卫插件（~150 行 TS）**：基于 `ctx.tools.guard` + `tools/post-execute`，复用既有纯核判据，随 npm 包分发。
2. **评测统计与双控薄壳（~100 行 MJS）**：无偏 `pass@k` / `pass^k` / 条件 NFR / 三元组版本锁 / `Mb=0` 断言，挂进 `probes/behavior/` 与 Critic 校准脚本。
3. **两份不可替代的领域数据资产**：
   - 从 ~75 场历史 `drt_*` run 做 Open/Axial Coding 提炼的 **20–30 题真实失败评估集**（拆 Regression / Capability）；
   - **20–30 条埋雷 Critic 校准集**（含空操作/参考解自检，首次量出 `TPR / TNR / leniency / Youden J`）。
4. **研发侧四件轻治理**：`run_silent`（绿灯静音 + `executed_tests > 0` + `set -euo pipefail`）、`no-wide-suppress`、带分母的月度逃逸率账本、独立上下文 Evaluator 路由。

---

## 三、明确不做（拒绝清单与反过载红线）

结合 `RE-01/90`、`RE-02/90`、`RE-04/90` 与本仓体量（~18K 行 TS 插件包），以下重资产明确排除：
- **不引入 Promptfoo / DeepEval / Ragas / Inspect AI**：其默认缓存、自评回退、吞错重试与无沙箱盲区在 `RE-04/04` 已有源码实证，且与 DSH 原生测试栈重叠。
- **不上形式化证明 / 全量 DST / 多 SaaS DTU / C++ 式 AI Fuzzing / 全仓变异扫描 / 覆盖率 KPI**：投入产出比倒挂且不匹配本仓失败类。
- **不把无校准 LLM Judge 或 Shadow 挂为同步阻断门禁**：`RE-04/03` & `06` 已证其高误杀与阻断风险。
- **不新增重型 SDD 或第二套持久任务板**：严守 DSH 既有 `todo_write` / `goal` / `_backlog/` 边界。

---

## 四、什么会改变上述结论（可证伪边界）

1. 若实测 `dsh-v0.2.1-rc.5` 下插件在 `preset` 作用域内注册的 `ctx.tools.guard` / `tools/post-execute` 无法按 `agentPreset` 精准区分角色（例如 Lead vs Critic vs subagent），则需核对 `exec.agent` / `session` 元数据，必要时降级为按写入路径（`evidence/*.md`、`final/vN`、`present`）判定的无角色依赖守卫，并在上游反馈账本登记缺口。
2. 若 20–30 条埋雷校准集实测当前同模 `claim-verdict` Critic 的 `Youden J >= 0.70` 且 `TNR >= 0.90`，则 L3 异源评委降为可选增强而非阻断依赖；反之若 `Youden J < 0.50`，则必须启用 `dsh-llm-pi-ai` 异源复核或把更多核查下沉为确定性代码。
3. 若按 `change-scope` 优化后 `pre-commit` 无法压进 15 秒，则直接将 `scripts-typecheck` 迁出 `pre-commit` 至 push CI（同时将 `pnpm typecheck` 补进 `ci.yml` 消除 TS `gaslight` 窗口）。
