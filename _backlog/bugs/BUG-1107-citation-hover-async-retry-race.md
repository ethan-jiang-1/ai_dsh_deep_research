---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1107：CitationHoverLayer 缺请求序列号，慢请求 #1 晚于重试 #2 返回时覆写最新预览

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.03 异步交错审计。

## 症状

悬停引用 A 发出慢请求 #1，用户点击 Retry 发出快请求 #2 并更新成功/新错误后，请求 #1 返回仍通过 `activeRelRef.current === relPath` 校验，把最新状态覆写回旧响应。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack client（src/client/research-final/CitationHoverLayer.tsx:133-138,214-220） / ② 行为
- DSH 不变量：不适用（前端并发竞态）
- 触及面：驾驶舱异步竞态
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证：`openForButton` 与 `retryLoad` 均无单调 reqId）。

## 根因（假设 → 已证）

已证：仅比对 `relPath` 字符串相等，无法区分同一路径的多次并发请求。

## 牵出的失败类

同机制第 2 次（异步竞态）｜处置：实例修。

## 修法

引入单调递增 `reqIdRef.current += 1`，仅当 `reqId === reqIdRef.current` 时提交 `setEntry`。

## 修复判据

- 慢请求 #1 晚于快重试 #2 落地时，界面保持 #2 结果不变。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/CitationHoverLayer.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1107\" tests/cockpit/client/research-final/final-studio-sub.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1107：应保留 #2 最新预览 (FRESH-RESPONSE-2 overwritten by STALE-RESPONSE-1)"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1107\" tests/cockpit/client/research-final/final-studio-sub.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.ts"
  }
}
```
