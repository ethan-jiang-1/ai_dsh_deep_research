---
status: 已定性
opened: 2026-12-07
---

# 编程语言选型、TypeScript 全仓对齐 vendor/dsh 与代码反膨胀重构调研

> 状态：已定性
> 问题：借鉴上游宿主 `vendor/dsh`（`dsh-v0.2.2-rc.5` @ `9c2670d3bce5275e0d1610272958121af87787bb`）与跨仓通用语言宪法（参考仓 `ai_dsh_bsimulation` 调研），对 `ai_dsh_deep_research` 全仓三层（产品包 / 测试树 / 维护脚本）做实盘缺口解剖：做这件事的根本目的是什么？本仓现状与标准之间 Gap 到底有多大？应该拆几张重构 Issue 卡才能低风险、可分期、不踩历史 ADR 与机械门禁地落地？
> 消费者：[ts-01 产品面 100% 对齐与停血线（已结）](../../_archived/settled_issues/2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md) · [ts-02 测试树收敛 Vitest 4（已结）](../../_archived/settled_issues/2026-12-07-ts-02-tests-vitest-convergence.md) · [ts-03 维护脚本收敛 tsx 与 Tier A 闭环](../../issues/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md)
> 产出的卡：[2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md（已结）](../../_archived/settled_issues/2026-12-07-ts-01-oxlint-domain-graph-and-stop-bleeding.md)（1/3 · Phase 0+1）→ [2026-12-07-ts-02-tests-vitest-convergence.md（已结）](../../_archived/settled_issues/2026-12-07-ts-02-tests-vitest-convergence.md)（2/3 · Phase 2）→ [2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md](../../issues/2026-12-07-ts-03-scripts-tsx-convergence-and-closure.md)（3/3 · Phase 3）
> 结论：本仓处于「起点 B+」——`packages/deep-research-pack/src/` 已实现 100% TS/TSX + CSS Modules + 双编译面 + `lib/` 不入库 + `publint`/NodeNext/TypeChecker 语义守卫，直接免去重构产品核心的巨额搬迁；但真实 Gap 集中在五处：① 缺 Go 类型感知 `oxlint-tsgolint` / `sonarjs` / `@stylistic`（干跑 `pack/src` 仅 2.85s 即抓出 `1,232` 条告警，含 `no-deprecated`、`no-base-to-string`、`unbound-method`、`no-unsafe-*` 与 `sonarjs` 真缺陷）；② 正踩在 500L/550L 行数悬崖病理上（15 个 Client 文件贴线 460–499L 且字典被迫拆半、16 个脚本贴线 480–550L），同时 `src/client/` 存在 `72` 处 `verify-client-domain-graph` 违例（64 顶层非装配导入子目录 + 8 跨兄弟域）与 `15` 处 `jscpd` 克隆；③ 包内 `scripts/` 仍留 8 份 `.mjs`（且 `version-range.mjs` 被裸 `node` 门禁直接 import），另有 2 组入口多余导出待清；④ `tests/` 停留在 `354` 份 `node:test` `.mjs` + `css-module-helpers.mjs` + `2,116` 条历史 `checkJs` 棘轮；⑤ 仓内维护脚本有 `245` 份 `.mjs`（体量为参考仓两倍多）与 `39` 处 JS 克隆，且 `73` 份不在 `tsconfig.scripts.json` 内。据此收敛为 **3 张有序自包含 Tier A 重构卡**：卡 1（2.5–4 人日）可独立交付、一次性打穿产品面全部对齐 + 域分层废 500L 悬崖 + `doctor` TS 化 + 全仓零新增 `.mjs` 停血线；卡 2（5–8 人日，需开工前用户确认取代局部「零 Vitest」Note）与卡 3（5–7 人日）分期收口测试树与脚本树；Tier B（逐文件 100% 覆盖率，当前均行 97.91% / 均分支 88.84%）独立后置。

## 阅读分流

本调研围绕「消化本质目的 → 实盘工具取证 → 三层重构设计 → 3 卡落地细则」拆为三份独立材料：

1. **想搞清“为什么做”以及本仓真实 Gap 有多大**：先读主报告 [2026-12-07-deep-research-language-and-gap-audit.md](2026-12-07-deep-research-language-and-gap-audit.md)。
2. **准备直接拆重构方案、动 `src/client/` 目录或审核例外闭集**：读架构蓝图 [2026-12-07-client-topology-and-refactor-blueprint.md](2026-12-07-client-topology-and-refactor-blueprint.md)。
3. **实施期按文件/行号逐条消告警、清克隆、改耦合**：读原始取证清单 [2026-12-07-oxlint-jscpd-and-coupling-inventory.md](2026-12-07-oxlint-jscpd-and-coupling-inventory.md)。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-07-deep-research-language-and-gap-audit.md](2026-12-07-deep-research-language-and-gap-audit.md) | 主报告：核心目的消化、本仓三层体量盘点、已有高配资产清单、五大真实 Gap 实测解剖、历史 ADR 对账、Tier B 评估与决策表 | 2026-12-07 |
| [2026-12-07-client-topology-and-refactor-blueprint.md](2026-12-07-client-topology-and-refactor-blueprint.md) | 重构蓝图：5 个本地适配槽位、全仓永久/临时例外闭集表、`src/client/` 113 文件三层拓扑逐文件映射、6 处同步改账清单与 Commit 切片纪律 | 2026-12-07 |
| [2026-12-07-oxlint-jscpd-and-coupling-inventory.md](2026-12-07-oxlint-jscpd-and-coupling-inventory.md) | 原始取证附卷：`oxlint` 1,232 条全规则命中表与高危行号、`jscpd` 15+39 处克隆明细、500L/550L 贴线清单、`tests/` 与 `checks/` 耦合全谱及 `src-coverage` 基线 | 2026-12-07 |
