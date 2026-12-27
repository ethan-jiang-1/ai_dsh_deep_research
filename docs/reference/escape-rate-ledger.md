# 月度缺陷逃逸率台账（带分母指标）

> 权威 JSON 数据源：[tests/fixtures/escape-ledger/ledger.json](../../tests/fixtures/escape-ledger/ledger.json)，校验回归：[escape-ledger.test.ts](../../tests/checks/repo/escape-ledger.test.ts)。本页随 JSON 同步更新，禁止无分母汇报绝对 BUG 数。

- **分母口径**：`commits`（对应月度仓内 git 提交总量）
- **分子口径**：`_backlog/bugs/` + `_backlog/_archived/fixed_bugs/` 按建卡月份统计的有效缺陷卡数
- **累计比值**：`477 / 1243 = 38.4%`

| 月份 | 分母（commits） | 逃逸总数 | 逃逸率（分子/分母） | P0 / P1 / P2 | 归因拆解（boundary / mock / sync / parser） | 溯源样本 |
|---|---|---|---|---|---|---|
| 2026-09 | 197 | 2 | 1.0% | 0 / 1 / 1 | 0 / 0 / 1 / 1 | BUG-001, BUG-002 |
| 2026-10 | 595 | 43 | 7.2% | 0 / 12 / 31 | 16 / 0 / 4 / 23 | BUG-003, BUG-004, BUG-017 |
| 2026-11 | 451 | 432 | 95.8% | 5 / 77 / 350 | 176 / 5 / 66 / 185 | BUG-046, BUG-412, BUG-414, BUG-447 |

## 观察备注

分母取 git log 各月仓内提交总量；分子统计 _backlog/bugs/ 与 _backlog/_archived/fixed_bugs/ 全部 477 张有效 BUG 卡（按建卡月份、P0/P1/P2 严重级与基于 guard-ledger oracleType + 根因文本关键词的确定性归因桶统计）。2026-10 至 2026-11 的集中波次对应 Pilot A–D 与审计集中清债；R1–R4 运行态硬边界与测试代谢落地后，后续每月末续记新窗口以对比 P0/P1 逃逸率变化。 覆盖率读数口径（2026-12-09）：分子只统计「测试标题声称 BUG-nnn」的守卫；类级守卫（抓整族输入的不变量测试）与只写在注释留证块里的守卫不在账——实测 11 月 434 张逃逸卡有 319 有账、115 无账，抽查 3 族 12 张全部已有类级守卫（证据 = _backlog/_archived/research/gate-network-benchmark/2026-12-09-escape-vs-guard-coverage.md，已代谢至 L2 Git 历史 epoch-009-2026-12-23，可通过 pnpm backlog:history gate-network-benchmark 还原）。故高逃逸率**不得**被读作「门禁没接上」；键的形状与否决理由见 notes/rejected/process/2026-12-09-guard-ledger-mechanism-key.md。
