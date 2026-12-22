---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-959：读不动的 review/verdicts-rN.json 被静默跳过并回退旧 verdicts.json——claimsSummary 报 stale supported，canonical 却是 unreadable

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/artifacts.ts:365-390` 的 verdicts 轮次读取：if (vr.text !== null) verdictsTexts.push(...) 对 unreadable 直接跳过；全空才回退根 verdicts.json。PoC：`runtime/classics-round4/mcp-artifacts/poc-05-verdicts-unreadable-fallback.ts`。

## 症状

存在 review/verdicts-r2.json 但 chmod 000 → inspectBundleState().claimsSummary 为 {claimsState:'ok', verdictsState:'ok', counts:{total:2,supported:2,...}}（来自过时 root verdicts.json）；同一盘面 canonical readClaimsAndVerdicts 得 verdicts.state='unreadable'，value=null，所有 claim UNVERIFIED。

## 分诊与授权

- 严重级：P1 — 最新一轮裁决不可读时，MCP 用旧轮的 supported 计数冒充当前状态（又一处「零影子」没做到）；会把未核验 claim 展示为已支持。
- 表面 / 边界：mcp/artifacts / ② 行为
- DSH 不变量：fail-loud — 最新轮读失败必须保持 unreadable，不能静默回退到更旧的裁决
- 触及面：none — `mcp/src/artifacts.ts:365-390` 的 verdicts 读取/回退
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-artifacts/poc-05-verdicts-unreadable-fallback.ts`

```text
domain claimsSummary: {"claimsState":"ok","verdictsState":"ok","counts":{...,"supported":2,...}}
canonical claims.state: ok verdicts.state: unreadable
canonical verdicts.value: null
expected (canonical): claims verdictsState=unreadable, all UNVERIFIED (no stale supported)
```

## 根因（假设 → 已证）

已证：artifacts.ts:376-383 用 readOptionalSafe 读每个 verdicts-rN.json，vr.text === null 的条目悄悄不 push；:384-386 在 verdictsTexts.length === 0 时回退到根 verdicts.json 并继续当 ok。readClaimsAndVerdicts（canonical）对 unreadable 会返回 unreadable 状态。

## 牵出的失败类

- 同机制第 1 次（C1 回退/双读）｜处置：类修 — 把「读」的状态传进 decode；不要以「有没有文本」替代状态。

## 修法

用与 canonical 相同的读取态（ok/absent/unreadable/empty/invalid）；任一轮 unreadable → verdictsState='unreadable' 且不得回退旧的根裁决。

## 修复判据

- 最新轮 unreadable 时 claimsSummary.verdictsState=unreadable（不再是 ok/supported）。
- 真 absent 时才回退根 verdicts.json（旧契约）。
- 正常 r1/r2 合并（高轮覆盖）仍绿。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-959 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/artifacts.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-959\"",
    "exit": 1,
    "output": "AssertionError: 最新轮不可读必须保持 unreadable ('ok' !== 'unreadable') — service-idempotency.spec.ts:1420 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-959\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
