---
status: 已修
severity: P2
opened: 2026-12-22
source: contract
---

# BUG-991：readiness.json 的 round / at 校验过松：round:1e100、2^53 被接受，at:'banana'/'2026-99-99' 被接受并进 MCP readinessDetails

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `packages/deep-research-pack/src/lib/review/review-readiness.ts:318-319` 的 Number.isInteger(round)&&round>=1 与 typeof at==='string' && trim!==''；pass-through :345-346。PoC：`runtime/classics-round4/domain-surface/poc-readiness-extra.ts`。

## 症状

构造的 readiness.json（其它都合法 PASS）里 round:1e100/round:9007199254740992、at:'banana'/'2026-99-99' 都被 parseReadinessDeclaration 接受；这些值随后进入 readinessDetails.round/at 的 MCP 输出。

## 分诊与授权

- 严重级：P2 — 本应是「已校验的 round（≥1 整数）」/「写入时刻」的字段，接受不安全的超大整数和任意字符串 → 坏 Critic 声明可带荒谬的值通过 PASS 声明。
- 表面 / 边界：pack/review / ② 行为
- DSH 不变量：fail-loud — 声明字段必须按声明契约（safe 整数、可解析时间）校验，不能只查不空
- 触及面：none — `packages/deep-research-pack/src/lib/review/review-readiness.ts:318-319`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/domain-surface/poc-readiness-extra.ts`

```text
round 1e+100 → ACCEPTED round=1e+100
round 9007199254740992 → ACCEPTED round=9007199254740992
at "banana" → ACCEPTED at="banana"
at "  2026-99-99  " → ACCEPTED at="2026-99-99"
```

## 根因（假设 → 已证）

已证：round 用 Number.isInteger 且 >=1 不要求 safe（review-readiness.ts:318），at 只要求非空字符串（:319）；pass-through（:345-346）。

## 牵出的失败类

- 同机制第 1 次（C4 声明边界）｜处置：类修 — 用 Number.isSafeInteger（或上限）并拒非日期 at。

## 修法

round 改 Number.isSafeInteger && round>=1（可加合理上限）；at 用严格 ISO 时间解析；两处都补负控。

## 修复判据

- 1e100 / 2^53 / 'banana' / '2026-99-99' 被拒（detail 说明）。
- 合法整数 round 与 ISO at 仍过。
- 其他声明一致性（BUG-872 等）不变。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`tests/run/gates/readiness-declaration.spec.ts` 的 BUG-991 用例红→绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/review/review-readiness.ts",
    "tests/run/gates/readiness-declaration.spec.ts",
    "packages/deep-research-pack/presets/critic/skills/adversarial-review/SKILL.md"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/run/gates/readiness-declaration.spec.ts -t BUG-991",
    "exit": 1,
    "output": ""
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/run/gates/readiness-declaration.spec.ts -t BUG-991",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/readiness-declaration.spec.ts"
  }
}
```
