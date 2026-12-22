---
status: 排查中
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-1045：citation-linkify 改写链接 URL 目的地与缩进代码块，拒 foo..bar.md 且呈 O(N²)

> 严重级别：P1｜发现：2026-12-22｜状态：排查中

## 抓法

Charter C4（RE-51 / RE-31）：走读 `citation-linkify.ts:36-50,106` 并构造含 `[evidence/e1.md]` 的 URL 与 4 空格缩进代码。

## 症状

跳过 `[label]` + `(url)` 时仅推到 `(` 未跳过 URL 目的地，把 `[see](https://e.com/[evidence/e1.md])` 改成破坏语法的 `[see](https://e.com/[evidence/e1.md](evidence/e1.md))`；也会改写缩进代码块、拒绝合法双点文件名 `evidence/foo..bar.md`，重复 `[` 下扫描 O(N²)。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：pack lib（src/lib/run/citation-linkify.ts） / ② 行为
- DSH 不变量：fail-loud — 渲染层不得损坏既有 Markdown 链接或代码块
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派探索（只报不修；进入修复就绪前由用户拍板优先级）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（纯函数可直验） — 读码确认 `citation-linkify.ts:36-50,106`

```text
// Input:  '[see](https://example.com/[evidence/e1.md])'
// Logic skips only up to '(' at lines 36-50, then rewrites '[evidence/e1.md]' inside URL!
```

## 根因（假设 → 已证）

已证：手工 bracket 扫描未配对跳过 `(...)` URL 目标、未跳过 4 空格/tab 缩进代码块；路径检查用粗糙的 `includes("..")` 而非段检查。

## 牵出的失败类

- 同机制第 1 次（手写 Markdown 链接扫描器缺状态）｜处置：类修。

## 修法

配对跳过完整 `[label]` + `(dest)`、接入缩进代码与围栏遮罩、改用 `split("/").includes("..")` 校验穿越。

## 修复判据

- URL 内与缩进代码块内的 `[evidence/e1.md]` 保持原样；合法 `evidence/foo..bar.md` 可正常链接化；真实 `../` 仍被拒。
