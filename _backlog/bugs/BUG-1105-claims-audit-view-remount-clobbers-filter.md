---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1105：ClaimsAuditView 侧栏重挂时重置 userOverrodeRef 并覆写父组件受控 claimsFilter

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.03 React 受控状态生命周期审计。

## 症状

侧栏模式下用户将筛选器从 `risk` 切到 `all`，切到 `reader` 再切回 `claims`，`ClaimsAuditView` 重挂后 `userOverrodeRef` 回到 `false`，`useEffect` 立即回调 `onFilterChange(defaultFilter)` 覆盖用户选择（破坏 `BUG-763`）。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack client（src/client/research-final/ClaimsAuditView.tsx:74-95） / ② 行为
- DSH 不变量：不适用（UI 受控状态不变量）
- 触及面：驾驶舱交互状态
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：组件用本地 `useRef` 跟踪覆盖意图，卸载即失。

## 牵出的失败类

同机制第 2 次（BUG-763 回归）｜处置：实例修。

## 修法

将 `userOverrode` 提升到父级（或仅在受控值为 `undefined`/未初始化时写入默认筛选器）。

## 修复判据

- 切筛选器 `all` → 切 `reader` → 切回 `claims`，筛选器仍保持 `all`。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ClaimsAuditView.tsx",
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1105\" tests/cockpit/client/research-final/final-studio-sub.spec.ts",
    "exit": 1,
    "output": "AssertionError: BUG-1105：受控 filter=all 重挂时不得回调 onFilterChange(\"risk\") 覆盖用户选择"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1105\" tests/cockpit/client/research-final/final-studio-sub.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.ts"
  }
}
```
