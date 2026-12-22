---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1098：foldEvidenceMatrix 存在损坏空卡（emptyCards > 0）仍报 state: ok，QualityRadar 静默隐藏

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-51 Ch.03 投影完整性审计。

## 症状

输入 0 字节损坏证据卡 `{ name: "e1.md", state: "empty", text: "" }` 时，`foldEvidenceMatrix` 返回 `state: "ok", emptyCards: 1`，`QualityRadar` 直接 `return null` 毫无告警。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib + client（evidence-matrix.ts:292-299 · QualityRadar.tsx:71-80,105-113） / ② 行为
- DSH 不变量：fail-loud — 损坏/空卡不得在绿态下悄然消失
- 触及面：驾驶舱投影
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（Track C 实测复现）— `state: "ok", emptyCards: 1` → `QualityRadar` 返回 `null`。

## 根因（假设 → 已证）

已证：`state` 推导漏判 `emptyCards > 0` 与 `topicsState === "empty"`；`QualityRadar` 仅展示 `unreadableCards`/`invalidCards`。

## 牵出的失败类

同机制第 2 次（有损投影）｜处置：类修。

## 修法

将 `emptyCards > 0 || topicsState === "empty"` 纳入 `partial` 态判定，并在 `QualityRadar` 告警行补显 `emptyCards`。

## 修复判据

- 仅有 `emptyCards` 时 `state !== "ok"` 且 `QualityRadar` 渲染明确缺口提示。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/evidence-matrix.ts",
    "packages/deep-research-pack/src/client/research-status/QualityRadar.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1098\" tests/cockpit/lib/run/evidence-matrix.spec.ts",
    "exit": 1,
    "output": "AssertionError: Expected values to be strictly equal: ok !== partial"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1098\" tests/cockpit/lib/run/evidence-matrix.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/evidence-matrix.spec.ts"
  }
}
```
