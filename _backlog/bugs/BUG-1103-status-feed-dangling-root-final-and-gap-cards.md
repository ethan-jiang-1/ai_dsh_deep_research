---
status: 排查中
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1103：useStatusFeed 对根 final.md 误报 danglingReceipt、将 gap 卡计作 empty，嵌入图忽略 finalMissing

> 严重级别：P1｜发现：2026-12-23｜状态：排查中

## 抓法

RE-51 Ch.03 双投影一致性对比（status tab vs hub catalog vs graph tab）。

## 症状

合法根 `drt_foo/final.md` 拿 `final/` 子目录文件列表比对导致误报悬空；合法 gap 卡落入 `else` 计为 `evidenceEmptyCount` 污染步骤条；`ResearchStatusTab` 传给图视图 `delivered: delivery !== null` 漏掉 `&& !finalMissing`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack client（useStatusFeed.ts:338-343,354-373 · ResearchStatusTab.tsx:329） / ② 行为
- DSH 不变量：投影不编 — 同一 bundle 各视图必须同判
- 触及面：驾驶舱状态与图投影
- 授权：排查中（本轮用户直派只报不修；转修复就绪后再按授权面执行）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`declaredFinalName` 取 `path.split("/").at(-1)` 后直接查 `finalFileNames` 未区分根 `final.md`；`if` 将 `!isGapCardText` 排除但未设 `else if (isGapCardText)` 分支；`ResearchStatusTab:329` 未叠加 `!finalMissing`。

## 牵出的失败类

同机制第 1 次｜处置：实例修。

## 修法

根 `final.md` 按 bundle 根目录存在性核验；gap 卡单列 `gapCount` 不计入 `evidenceEmptyCount`；图视图传入 `delivered: delivery !== null && !finalMissing`。

## 修复判据

- 根 `final.md` 交付不报 `danglingReceipt`；有效 gap 卡不触发 `evidenceIssue="empty"`；终稿缺失时图视图正常展示告警。
