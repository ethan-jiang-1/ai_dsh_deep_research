---
status: 修复落地
severity: P1
opened: 2026-12-23
source: contract
---

# BUG-1110：artifactOwnerRestriction 未锁定 question.md/protocol.json/delivered.json，worker 可篡改绕过 Critic 与 HITL2 门

> 严重级别：P1｜发现：2026-12-23｜状态：修复落地

## 抓法

RE-31 Ch.07 RES-REM / 副作用越界审计（对照 `validateSingleBundlePresent` 的信任输入）。

## 症状

`validateSingleBundlePresent` 信任 `question.md` 的 `run_type`（`quick_factual` 可跳过 Critic PASS）和 `§Decisions` HITL2 行，但 `artifactOwnerRestriction` 仅锁定 `review*`/`final*`/`claims`/`verdicts`，任意 Scout/Analyst/worker 子代理可改写 `question.md`、`protocol.json`、`delivered.json`。

## 分诊与授权

- 严重级：P1 — 影响契约正确性、安全边界、投影真实性或运行时稳定性
- 表面 / 边界：pack guards（src/guards/policy.ts:357,402-414） / ② 行为
- DSH 不变量：fail-loud — 交付门判据的权威输入文件必须与产物本身同级保护
- 触及面：pack 公共行为 / 权限边界
- 授权：用户 2026-12-23 直派修复（本轮 goal）
- 批：2026-12-23 classics 第六轮探索（RE-51 × RE-31 全仓深扫 + 第五轮修复复审）

## 复现

复现状态：稳定（源码已证）。

## 根因（假设 → 已证）

已证：`LEAD_OWNED_DELIVERY_REL_RE` 未包含 `question.md`、`protocol.json`、`delivered.json`。

## 牵出的失败类

同机制第 1 次（RE-31 RES-REM 权责漏洞）｜处置：类修。

## 修法

将 `question.md`、`protocol.json`、`delivered.json` 纳入 `LEAD_OWNED_DELIVERY_REL_RE`（仅顶层 lead 可写；同步核对 `content/manual.md` owner 表确认无误杀）。

## 修复判据

- 非顶层 lead（scout/analyst/worker/wave）写 `drt_x/question.md`、`protocol.json`、`delivered.json` 均被 `ARTIFACT_OWNER_FORBIDDEN` 拦截。
- 负控：顶层 lead 仍可正常写入。

## 修复落地（2026-12-23）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/policy.ts",
    "tests/pack/guards/guards-effect.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run -t \"BUG-1110\" tests/pack/guards/guards-effect.spec.ts",
    "exit": 1,
    "output": "AssertionError: worker 不得写 question.md/protocol.json/delivered.json"
  },
  "green": {
    "command": "pnpm exec vitest run -t \"BUG-1110\" tests/pack/guards/guards-effect.spec.ts",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.ts"
  }
}
```
