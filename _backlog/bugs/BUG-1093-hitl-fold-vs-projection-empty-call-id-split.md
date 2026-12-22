---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1093：hitl-fold 将空 callId ask_user_question 判为永久 pending，与 research-projection 分裂（BUG-1056 残留）

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地（Wave 1 F1 已落地，待 Wave 5 统一归档）

## 抓法

RE-31 Ch.02 双投影差分对比（`hitl-fold.ts` vs `research-projection.ts`）；node 当场复现。

## 症状

Round 5 `BUG-1056` 修复了 `research-projection.ts:233`（忽略空 `callId`），但 `hitl-fold.ts` 仍用 `typeof id === "string"` 接收 `callId: ""`，导致状态横幅卡死 pending 而侧栏显示 idle。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack lib（src/lib/events/hitl-fold.ts:53,90,142） / ② 行为
- DSH 不变量：fail-loud — 两个事件折叠器对同一畸形事件必须同判
- 触及面：pack 公共行为
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定 — 传入 `callId: ""` 的 `ask_user_question`，`hitl-fold` 返回 `{ pending: true }`，`research-projection` 返回 `pendingAskCallId: null`。

## 根因（假设 → 已证）

已证：`hitl-fold.ts` 仍保留独立且更宽松的 `callId` 谓词，未与 `research-projection.ts` 共享非空校验。

## 牵出的失败类

同机制第 2 次（BUG-1056 漏同步）｜处置：类修。

## 修法

抽出共用 `nonEmptyCallIdOf` 纯函数，两端共同复用。

## 修复判据

- `callId` 为 `""` / `"   "` / `null` / 非字符串时，`hitl-fold` 与 `research-projection` 同判忽略。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/hitl-fold.ts",
    "tests/run/channel/hitl-fold.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/channel/hitl-fold.spec.ts -t \"BUG-1093\"",
    "exit": 1,
    "output": "callId=\"\" true !== false"
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/channel/hitl-fold.spec.ts -t \"BUG-1093\"",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/channel/hitl-fold.spec.ts"
  }
}
```
