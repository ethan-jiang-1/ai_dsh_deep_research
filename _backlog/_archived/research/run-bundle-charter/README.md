# run-bundle-charter：run bundle 宪章

> 问题：run bundle 装什么、不装什么；断电后靠什么恢复；交付态由谁证明？
> 消费者：[宪章卡](../../settled_issues/2026-10-23-run-bundle-agent-state-and-read-chain.md)、[RFC](../../../../notes/implemented/architecture/2026-10-23-run-bundle-charter.md)
> 产出的卡：—（本卡即落地；后续 D28 / 数据面卡见各卡）
> 归档：2026-10-29（消费者已结）

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-10-23-history-decisions.md](2026-10-23-history-decisions.md) | 历史决定时间线与「可能做错」清单 | 2026-10-23 |
| [2026-10-23-practice-vs-contract.md](2026-10-23-practice-vs-contract.md) | 53 个 run bundle 的实际形态 vs 声明契约 | 2026-10-23 |
| [2026-10-23-resume-behavior.md](2026-10-23-resume-behavior.md) | 「停了能续 / 删了没事 / 交付态可判」实证 | 2026-10-23 |
| [2026-10-23-red-team.md](2026-10-23-red-team.md) | 红队：拆「自包含 / 可丢弃 / 可续 bundle」 | 2026-10-23 |
| [2026-10-23-issue-review-verification.md](2026-10-23-issue-review-verification.md) | 宪章卡复核：数字、口径与三条改变判断的事实 | 2026-10-23 |
| [2026-10-23-p0-baseline.md](2026-10-23-p0-baseline.md) | P0 基线 | 2026-10-23 |
| [2026-10-23-p1-position-neutral.md](2026-10-23-p1-position-neutral.md) | P1：位置 = 操作桶（D28） | 2026-10-23 |
| [2026-10-23-p2-run-contract.md](2026-10-23-p2-run-contract.md) | P2：新 run 契约（run.md + contract epoch） | 2026-10-23 |
| [2026-10-23-p3-delivery-witness.md](2026-10-23-p3-delivery-witness.md) | P3：交付见证（事件链，不读文本） | 2026-10-23 |
| [2026-10-23-p4-observer-neutrality.md](2026-10-23-p4-observer-neutrality.md) | P4：观察面 / 位置中立 | 2026-10-23 |
| [2026-10-23-p5-provenance-manifest.md](2026-10-23-p5-provenance-manifest.md) | P5：溯源 / 可移植 | 2026-10-23 |
| [2026-10-23-p7-blind-baseline.md](2026-10-23-p7-blind-baseline.md) | P7 盲测 baseline（手册改动前） | 2026-10-23 |
| [2026-10-23-p7-manual-batch.md](2026-10-23-p7-manual-batch.md) | P7：手册文本批 + 快照重录 | 2026-10-23 |
| [2026-10-23-p8-final.md](2026-10-23-p8-final.md) | P8：盲续跑收口 | 2026-10-23 |
