---
topic: constitution-internalization-blueprint
intent: 将 RE-01 / RE-02 / RE-04 与 vendor/dsh 沉淀的持久工程法则内化为本仓宪法与宪章（D61 + docs/testing.md §2.5 + docs/policy.md + pack/AGENTS.md），确保跨会话持久生效且严守字节预算
---

# 宪章内化蓝图：把学到的持久工程法则焊进本仓宪法

> 核心动机：一次性调研与单张 issue 归档后，若只留下代码改动而不把背后的**不可违背原则**升格为仓级宪法，几轮迭代后新会话又会重踩旧坑（重新往 persona 塞散文补丁、重新跑 `repeat=1` 单跑放行、重新往 L0 只加不减）。本蓝图规划**每一条持久原则唯一住哪、怎么写才不爆字节预算、以及由哪道机械检查保证它不沦为空口号**。

---

## 一、内化铁律（防止把宪法写成“又长又没人看的口号墙”）

1. **一处事实一个家（严守 [D56](../../../../docs/decisions.md#d56) 与 [D59](../../../../docs/decisions.md#d59)）**：
   - `AGENTS.md`（根常驻入口）**不抄长文**——只保持 1 跳指向 `docs/testing.md` / `docs/policy.md`，绝不膨胀根入口字节；
   - **评估与测试法则**唯一住 [docs/testing.md](../../../../docs/testing.md)（验证宪法）；
   - **治理、归档与减法代谢法则**唯一住 [docs/policy.md](../../../../docs/policy.md)；
   - **产品 Agent Harness 护栏法则**唯一住 [packages/deep-research-pack/AGENTS.md](../../../../packages/deep-research-pack/AGENTS.md)；
   - **仓级决策路由**在 [docs/decisions.md](../../../../docs/decisions.md) 新增 **D61** 一行路由，完整理由与实证落盘于毕业 Note `notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md`。
2. **同步落盘（严守 `doc-now-only`）**：
   - 不在宪法里写“计划未来做到 X”——每一条宪章条款都与支撑它的最小载体（代码守卫 / 统计壳 / 门禁 / 校准集）**同 diff 写入**，写进去的那一刻就是“现在为真”。
3. **无机械挂钩不成宪章**：
   - 每条内化原则尽量绑定一个可复跑的检查或台账（哪怕极轻），避免退化为 Layer 1 劝说标语。

---

## 二、持久原则 → 宪法落点 × 机械承重 × 字节预算总表

| # | 要内化的持久法则（源自 RE-01 / 02 / 04 + DSH） | 唯一宪法落点 | 同步绑定的机械/实证承重 | 预算评估（对照 `checks/doc-budgets.json`） |
|---|---|---|---|---|
| **K1** | **概率评估不信单跑与均分**：任何面向真模型行为的探针或评测集，交付/换代决策必须 `repeat >= 3` 并列报 `pass@k`、`pass^k` 与单实例条件 NFR（分母严格锁旧版答对集 `M_old = 1`），记录三元组（模型快照 + pack SHA + 题集 SHA） | [docs/testing.md](../../../../docs/testing.md) 新增 `§2.5 Agent 本体评测与资产代谢宪章`（作为 **D61** 载体） | `probes/behavior/` 统一 `--runs k` 与 `checks/lib/probes/eval-stats.mjs` 无偏统计单测 | `docs/testing.md` 不在 `doc-budgets.json` 9 件受限表内（但仍保持克制，新增 ≤45 行） |
| **K2** | **有状态 Agent 校验拆清 `Rc` 与 `Mb = 0` + 评测器先自检**：只验目标产物不等于通过，必须借 DSH `dsh-workspace-changes` 或只读基线快照验证无关文件零附带损伤（`Mb = 0`）；评测器上岗前过空操作/参考解自检 | [docs/testing.md](../../../../docs/testing.md) `§2.5` + [docs/guides/probe-playbook.md](../../../../docs/guides/probe-playbook.md) | `wave-execution-probe` 与 Critic 校准脚本内置空操作自检 + `workspace/changes` `Mb = 0` 断言 | 增量 ≤15 行 |
| **K3** | **Judge 无政策化 + 拆报 `TPR/TNR/Youden J`**：LLM-as-a-Judge（含生产 Critic）提示词严禁混入“宁可错杀/误报”等非对称业务惩罚词，刚性放行红线留在确定性代码；评委能力必须用埋雷校准集拆报 `TPR / TNR / leniency / Youden J`（不看裸一致率），跨代必查 `ΔJ / ΔTPR / ΔTNR` | [docs/testing.md](../../../../docs/testing.md) `§2.5` + [packages/deep-research-pack/AGENTS.md](../../../../packages/deep-research-pack/AGENTS.md) | Critic 校准集 + `checks/lib/probes/judge-calibration.mjs` 诊断门禁（零正负例/低 `J`/反向抵消单测）；静态守卫防 `critic.patch.yml` 回流政策惩罚词 | `packages/deep-research-pack/AGENTS.md` 当前 <6,144 B 上限，精炼 6–8 行入表不超限 |
| **K4** | **产品护栏硬边界优先（DSH 工具流水线 > Layer 1 散文）**：凡可由 `ctx.tools.guard`（单调守卫）、`tools/post-execute`（即时修法 `additionalContexts`）或 `ctx.tools.restrict` 强制的不变量，严禁仅靠拉长 persona / `manual.md` 劝说；禁止挂载模型被口头禁止使用的工具 | [packages/deep-research-pack/AGENTS.md](../../../../packages/deep-research-pack/AGENTS.md) + [docs/testing.md](../../../../docs/testing.md) `§2.5` | `packages/deep-research-pack/src/guards/` 单调守卫 + 进程内 DSH 原语单测 + `presets-wiring` 防冗余工具回归 | 同上，且同步削减 `lead.patch.yml` 冗余散文，常驻载荷净减少 |
| **K5** | **防假绿与输出背压硬底线**：测试包装强制 `set -euo pipefail` + 运行时 `executed_tests > 0` + 绿灯静默/红灯全量（`run_silent`）；`git diff` 禁止新增文件级宽抑制注释（`eslint-disable`/`oxlint-disable`/`@ts-nocheck`/`@ts-ignore`）；写边界高危路径用 `.claude/hooks.json`（兼容 `dsh-hooks-claude-code`）锁定 | [docs/testing.md](../../../../docs/testing.md) `§2.5` + [docs/guides/dev-loop.md](../../../../docs/guides/dev-loop.md) | `tools/test/run-silent.mjs` + `no-wide-suppress` L0 门禁 + `.claude/hooks.json` | 零根 `AGENTS.md` 膨胀 |
| **K6** | **资产代谢与减法义务（对抗 3.08× 过载与推土机悖论）**：① 追踪带分母的滚动逃逸率（合并后/真实 run 回归 ÷ 窗口交付数），作为门禁增删依据；② 对齐 DSH `dsh-find-simplifications`：`notes/archived/` 冻结历史绝不扫/修出链；③ 每次模型升级或大 pin 升级执行单变量 `Stress-test & Strip`（主动剥离过时提示补丁、冗余脚手架与低收益 L0 门禁）；④ P0/跨面交付语义自审由独立上下文 Evaluator 执行 | [docs/policy.md](../../../../docs/policy.md) + [docs/testing.md](../../../../docs/testing.md) `§2.5` + [CONTRIBUTING.md](../../../../CONTRIBUTING.md) `§Development charter` | `md-links` 豁免 `notes/archived/` + 月度逃逸率台账 + `reviewing-a-delivery` 独立上下文触发条款 + 周期减法记录 | 全部在预算内，且通过合并冗余门禁与清归档实现净减负 |

---

## 三、D61 决策条目草案（随 R4 载体同 diff 正式写入 [docs/decisions.md](../../../../docs/decisions.md)）

> 注：本节为落地前的目标草案，**严禁提前写入 `docs/decisions.md`**；待 R0–R4 全部载体与证据成立后，与毕业 Note 同变更写入。

```markdown
| <a id="d61"></a>D61 | **Agent 本体评测、运行态硬边界与资产代谢宪章**：产品红线优先走 DSH `tools.guard`/`post-execute` 而非散文劝说；真模型评测强制 `repeat≥3`（`pass@k`/`pass^k`/条件 NFR）与 `Mb=0`；Critic 无政策化并拆报 `TPR/TNR/Youden J`；研发侧以带分母逃逸率 + `Stress-test & Strip` 驱动资产减法、归档免扫 | [testing §2.5](./testing.md#agent-eval-and-metabolism-charter) · [policy](./policy.md) · [pack/AGENTS](../packages/deep-research-pack/AGENTS.md) · [Note](../notes/implemented/testing/2026-11-29-agent-eval-and-harness-evolution.md) |
```

---

## 四、如何检验「真的内化了」而不是「又多写了一份文档」

1. **新会话冷读验证**：新开一个无历史上下文的 Coding Agent 会话，只按根 `AGENTS.md` → `docs/testing.md` / `packages/deep-research-pack/AGENTS.md` 路径，看它能否直接复述并遵守 K1–K6（不再写 `n=1` 行为探针、不再往 `critic.patch.yml` 加“宁可误报”、新增产品约束首选 `ctx.tools.guard`）。
2. **机械防倒退验证**：往 `critic.patch.yml` 重新写入“宁可误报”、往 `src/` 插入文件级 `/* oxlint-disable */`、让测试运行出 `0` 用例、或让 Critic 尝试写入 `final.md`，对应门禁/单调守卫全部真实报红。
3. **净减法验证**：本轮结束后，Lead 常驻提示字节数（`lead.patch.yml` + `manual.md`）、`pre-commit` 本地耗时、`notes/archived/` 维护摩擦、以及 `self-referential` 测试占比均较基线**实测下降**。
