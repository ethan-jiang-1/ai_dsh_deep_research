---
status: 已修
severity: P1
opened: 2026-12-20
source: contract
---

# BUG-872：`readiness: "PASS"` 接受非零 `counts.critical` / `counts.unverified` 并放行交付

> 严重级别：P1｜发现：2026-12-20｜状态：已修（2026-12-20；parseReadinessDeclaration 加 PASS ⇒ critical=0 && unverified=0，present/deliveryGate 同源拒绝；去向：none — 机械修复；审查：通过 — agent 自审，相关 spec 48 passed）

## 抓法
读 `review-readiness.ts` 的 `parseReadinessDeclaration`、`guards/policy.ts` 的 `validateSingleBundlePresent`、`node-gate-delivery-gate.ts`；用临时 node 脚本构造 `review/readiness.json`（critical 4, unverified 5, readiness PASS）跑 `parseReadinessDeclaration`、`validatePresentGuard`、`deliveryGate`。

## 症状
`parseReadinessDeclaration` 只校验 counts 为非负整数，不强制 PASS ⇒ critical===0 && unverified===0；review.md 未写 `## CRITICAL` 列表时 `reviewContractIssues` 也过。实跑：`9_DECL: ok:true`、`9_GUARD: null`（present 放行）、`C7c_9_PASS_WITH_CRIT_GATE: PASS`。

## 分诊与授权
- 严重级：P1 — 带 critical / unverified 的 readiness 仍能 PASS 并过 present / deliveryGate。
- 表面 / 边界：run gates / guard（`review-readiness.ts` + `node-gate-delivery-gate.ts`） / ② 行为
- DSH 不变量：fail-loud — 判据必须 total（计数非零即非 PASS）
- 触及面：门禁与验收合同
- 授权：用户 2026-12-20 直派全面修复（本轮 goal；P0 与门禁触面一并放行）
- 批：2026-12-20 第一轮 classics 探索批（BUG-856–BUG-888）

## 复现
复现状态：稳定 — 临时 node 脚本
边界：② 行为（`parseReadinessDeclaration` / `validatePresentGuard` / `deliveryGate`）

```json
{"version":2,"round":1,"readiness":"PASS","conditional":false,"counts":{"critical":4,"major":2,"minor":0,"unverified":5,"rechecked_urls":0}}
```

```text
9_DECL: {"ok":true,"value":{...,"readiness":"PASS","counts":{"critical":4,"unverified":5,...}}}
9_GUARD: null
C7c_9_PASS_WITH_CRIT_GATE: {"status":"PASS",...}
```

## 根因（假设 → 已证）
`parseReadinessDeclaration` 只做形状校验，没有把 counts 与 readiness 的值联动。

## 牵出的失败类
- 同机制第 1 次｜处置：类修候选 — 「结构化声明只校验形状不校验值间一致性」。

## 修法
在 `parseReadinessDeclaration` / `readinessOfSources` 加 `readiness==='PASS' ⇒ critical===0 && unverified===0`；同判据接到 present 与 deliveryGate。

## 修复判据
上述 counts 的 PASS 被拒；负控：合法 PASS（counts 全 0）通过。

## 修复落地（2026-12-20）

审查：通过 — agent 自审（2026-12-20；`readiness-declaration.spec.ts` + `guards-effect.spec.ts` 48 passed）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/review/review-readiness.ts", "tests/run/gates/readiness-declaration.spec.ts", "tests/pack/guards/guards-effect.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "pnpm exec vitest run tests/run/gates/readiness-declaration.spec.ts tests/pack/guards/guards-effect.spec.ts -t BUG-872", "exit": 1 },
  "green": { "command": "pnpm exec vitest run tests/run/gates/readiness-declaration.spec.ts tests/pack/guards/guards-effect.spec.ts -t BUG-872", "exit": 0 },
  "guard": { "path": "tests/pack/guards/guards-effect.spec.ts" }
}
```
