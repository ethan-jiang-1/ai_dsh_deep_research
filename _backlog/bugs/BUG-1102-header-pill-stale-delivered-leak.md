---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1102：ResearchHeaderPill 切换 bundle/损坏回执/删终稿后不清零 diskDelivered，持续亮绿「已交付」

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.03 React 状态机泄漏审计。

## 症状

会话从已交付的 `drt_a` 切到尚未创建/回执损坏的 `drt_b`，或 `drt_a` 的终稿/回执事后损坏被删时，`diskDelivered` 状态从未复位，顶栏仍显示绿色已交付且点击打开旧 `drt_a` 终稿。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack client（src/client/research-status/ResearchHeaderPill.tsx:107-151） / ② 行为
- DSH 不变量：fail-loud — 跨 bundle 切换时旧状态必须立即清空
- 触及面：驾驶舱 UI 投影
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证：`useEffect` 仅清了 `setQuestionText(null)`，各提前 `return` 分支从未调 `setDiskDelivered(null)`）。

## 根因（假设 → 已证）

已证：`ResearchHeaderPill.tsx:107-145` 漏重置 `diskDelivered` / `diskDeliveredVersion`。

## 牵出的失败类

同机制第 2 次（跨 bundle 状态残留）｜处置：类修。

## 修法

在 `useEffect` 开头与所有失败/无效/缺文件分支统一重置 `setDiskDelivered(null); setDiskDeliveredVersion(null)`，并绑定 `slug` 守卫防止异步回填串台。

## 修复判据

- `drt_a` → `drt_b` 切换与回执损坏/删终稿后，顶栏立即退出 `pillDelivered` 态。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-status/ResearchHeaderPill.tsx",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1102\" tests/cockpit/client/research-status/status-feed-behavior.spec.ts",
    "exit": 1,
    "output": "ResearchHeaderPill failed to clear diskDelivered on bundle switch/corrupt receipt"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1102\" tests/cockpit/client/research-status/status-feed-behavior.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-status/status-feed-behavior.spec.ts"
  }
}
```
