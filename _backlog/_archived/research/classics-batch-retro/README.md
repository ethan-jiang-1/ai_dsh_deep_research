---
status: 已定性
opened: 2026-12-20
---

# 2026-12-20 classics 探索批复盘：33 个 P0/P1 的「找到」与「防住」

> 状态：已定性
> 问题：2026-12-20 第一轮 classics 探索批（BUG-856–888）为什么能在既有全绿测试与 verify 上，用约 28 分钟集中找到 33 个 P0/P1？哪些测试思路高产、哪些盲区在修完之后仍未变成资产，下一笔预防投资应按什么顺序落？
> 消费者：[2026-12-20 classics 批预防资产](../../settled_issues/2026-12-20-prevention-assets-from-classics-batch.md)（已结；用户 2026-12-20 直派复盘）
> 产出的卡：[2026-12-20 classics 批预防资产](../../settled_issues/2026-12-20-prevention-assets-from-classics-batch.md)（已结）
> 结论：33/33 不是被现有 gate 抓住，而是 contract 19 / audit 9 / toolchain 5 的对抗性读源码与临时 PoC 命中；最高杠杆是先把「门禁负控语料」与「ParseGap 同源差分」做成共享数据表，再补生产装配 wiring、异步终态矩阵与 vendor 接缝 parity，并让每次 retro 产出有 owner 的预防资产。
> 归档：2026-12-20

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-20-classics-batch-retro.md](2026-12-20-classics-batch-retro.md) | 逐项复盘：可量事实、高产的测试思路、6 类逃逸结构、按严重度排序的 C1–C7 预防候选与最小验收 | 2026-12-20 |
