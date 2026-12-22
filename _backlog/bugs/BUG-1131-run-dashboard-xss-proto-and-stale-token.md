---
status: 修复落地
severity: P1
opened: 2026-12-23
source: toolchain
---

# BUG-1131：run-dashboard HTML 未转义 XSS、javascript: URL、Invalid Date 崩溃、原型 in 污染与过期 web.log token

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.03 / 安全审计（`run-dashboard-html.ts` + `run-dashboard-core.ts`）。

## 症状

`renderReview`/`renderScenes`/`renderStepBar` 未转义 `r.readiness`/`badge`/`s.state`（HTML/属性 XSS）；`guiBase` 未检 scheme（放行 `javascript:`）；坏 `mtimeMs` 抛 `RangeError`；`isQualityGrade`/`isGapKey` 用 `in` 可污染原型属性为 `NaN`；`readGuiBase` 取首条 `dsh web:` 泄漏旧 token URL。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：checks analyze（run-dashboard-html.ts:65-98 · run-dashboard-core.ts:345-368,518） / ② 行为
- DSH 不变量：fail-loud — HTML 输出必须转义并仅允许安全 URL scheme
- 触及面：诊断报告安全
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：缺少 `esc()` 与 `http:/https:` 校验、`Object.hasOwn` 校验、有限日期校验，以及日志末行匹配。

## 牵出的失败类

同机制第 1 次｜处置：类修。

## 修法

全部动态值过 `esc()`；`guiBase` 仅放行 `http:`/`https:`；日期格式化容错；`in` 改 `Object.hasOwn`；`readGuiBase` 取最后一条匹配行。

## 修复判据

- 注入 `<script>`、`javascript:alert(1)`、`gap: toString`、`mtimeMs: NaN` 均无 XSS、无污染、无崩溃。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "checks/lib/analyze/run-dashboard-html.ts",
    "checks/lib/analyze/run-dashboard-core.ts",
    "tests/run/analyze/run-dashboard.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1131\" tests/run/analyze/run-dashboard.spec.ts",
    "exit": 1,
    "output": "run-dashboard unescaped readiness/javascript: URL/prototype in check/first web.log line"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1131\" tests/run/analyze/run-dashboard.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/analyze/run-dashboard.spec.ts"
  }
}
```
