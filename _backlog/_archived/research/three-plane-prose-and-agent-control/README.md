---
status: 已定性
opened: 2026-12-27
---

# 三面散文卫生、评测真尺子与 AI 时代控制体系：怎么把兄弟仓思路适配为本仓可落地的纪律

> 状态：已定性 ｜ 立题：2026-12-27 ｜ 归档：2026-12-27
> 问题：汲取兄弟仓 `ai_dsh_assitant` 三面散文卫生与 AI Agent 控制流派调研思路，针对本仓独有的三面结构（pack+mcp 代码与守卫 / 5 角色+2 worker+手册+8 支独立行为探针 / 68 道 L0 门禁与预算化治理文档）完成全量一手盘点与双路独立红蓝对抗，找出本仓实锤真问题（a）与高杠杆 L1/L2 防复犯机制（b），确保方案 100% 可落地。
> 消费者：[2026-12-27 三面散文卫生、评测真尺子与高信噪比治理推敲卡](../../settled_issues/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)
> 产出的卡：[2026-12-27 三面散文卫生、评测真尺子与高信噪比治理推敲卡](../../settled_issues/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)
> 结论：已完成三面一手实测、双路独立 Fresh-Context 红队 A/B 源码证伪与二次可落地抽核——① Plane A 源码整体健康（0 死代码/0 TODO/0 护身符/0 宽抑制，670 行 `BUG-NNN` 为 L1/L2 冷库外键禁剥壳），实锤 4 处精准外科债（`BriefView.tsx:431` 假理由抑制后藏真实 stale-callback 缺陷、`mcp/src/sdk-client.ts:222` 脱钩孤儿 `@silent-catch` + 7 处非静默标去假豁免、`model.ts:65` + `library-fold.ts:374` 隐性空安全隐患与 20 处过时 `line` 号、`type-escape-ledger.ts:44` 漏拦联合字面量强转 `pack/src` 21 处 + `tests/` 43 处且棘轮禁增豁免/抬高 `seamCaps`）；② Plane B 实锤 10 处确定性评测/探针尺子缺陷（6 支 pack 探针缺 overlay 新鲜度预检、`method-library-probe.ts:210` 幻影工具名致过触发空转、`critic-calibration-probe.ts:485` `eval_set_sha` 混入模型 ID 且 `:380/634` 末轮掩盖第 2 轮失败、`transcript-audit.ts` `~/` 与 `multiedit` 盲区、`eval-stats.ts` 对比核零 CLI 消费者且 `n=3` 死锁、`artifact-freshness.ts` 漏 3 项 `PACK_INPUTS`；保留 `wave-execution-probe.ts:186` 嵌套 PTC 所需的 `danger-full-access`）及运行态 prompt-vs-guard 冲突（`research-worker.patch.yml:19,30` / `research-wave.patch.yml:27` / `workers.spec.ts:69-71` 撞 `ARTIFACT_OWNER_FORBIDDEN`、`manual.md:84` 与 `:34`/`state-and-recovery.md:27` 终局块三方矛盾、2 支 Lead 技能逼近 96.3% 截断崖；侧车重录全程 keyless）；③ Plane C 实锤 `docs/README.md` 0 B 余量崖边（95.0%）与 4 份高危 `AGENTS.md` 挤压、`_backlog/research/README.md` 12.6 KB 过期共享上下文、`_backlog/triggers.md` 66 行保守分桶（确定删 `R46`/`R63` 2 行 + 刷新 12 行含 `R27`/`R61` + 5 行旧观察待拍板）、`docs/reference/discipline-matrix.md` 事实失真、`docs/testing.md` 65.8 KB 编年史墙与 `behavior 六支`→八支漂移；收敛为 4 个独立可验证落地切片 S1–S4（含 S2b 可选），0 新增纯文档 L0 门禁，已 promote 至待拍板 issue 卡。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-27-plane-a-code-comments-and-waivers-audit.md](2026-12-27-plane-a-code-comments-and-waivers-audit.md) | 坏注释分类学 + Plane A（`pack/src`、`mcp/src`、维护脚本与测试树）注释、抑制、`@silent-catch` 与类型逃逸基线全量实测 | 2026-12-27 |
| [2026-12-27-plane-b-runtime-content-and-probe-rulers-audit.md](2026-12-27-plane-b-runtime-content-and-probe-rulers-audit.md) | Plane B 运行态 5 角色/2 worker/手册/15 技能 vs `src/guards/` 软硬边界，以及 8 支独立行为探针与评测统计核 10 处尺子缺陷实测 | 2026-12-27 |
| [2026-12-27-plane-c-governance-budgets-and-drift-audit.md](2026-12-27-plane-c-governance-budgets-and-drift-audit.md) | Plane C 字节预算崖边、`triggers.md` 66 行分流、`discipline-matrix.md` / `testing.md` / `escape-ledger` 失真、`notes/implemented/` 代谢分析与硬锁地图 | 2026-12-27 |
| [2026-12-27-red-blue-adversarial-and-evoi-adaptation.md](2026-12-27-red-blue-adversarial-and-evoi-adaptation.md) | 双路独立 Fresh-Context 红队 A/B 勘误、优效/非劣效统计压力测试、10 大事前验尸、K1–K6 裁决与本仓 EVOI 三轨适配 | 2026-12-27 |
| [2026-12-27-landability-blueprint.md](2026-12-27-landability-blueprint.md) | 最终 `a（修存量）+ b（防未来）` 四切片（S1–S4，含 S2b 可选）改动清单、先红后绿反证与门禁防爆表 | 2026-12-27 |

## 证据边界说明

- **参照关系**：本调研汲取兄弟仓 `ai_dsh_assitant` 的三面分析框架（反影子散文、AI Agent 控制五大流派、同模型红蓝对抗只是 L0 逻辑证伪滤网、EVOI 分轨证明），但**所有数字、行号、缺陷定性与统计测算均独立实测自本仓工作树**，未套用兄弟仓结论。
- **零改动声明**：本研究阶段仅写入 `_backlog/research/three-plane-prose-and-agent-control/` 与对应推敲卡/索引，未修改任何生产源码、运行态提示词、门禁、探针、活合同文档、`notes/` 或 `vendor/dsh/`。
