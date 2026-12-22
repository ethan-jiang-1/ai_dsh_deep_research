---
status: 已修
severity: P2
opened: 2026-12-22
source: audit
---

# BUG-951：幂等指纹绑定的是补完服务默认值后的请求：defaultHitlMode 改了，同一 payload 的 key 重试被判 IDEMPOTENCY_CONFLICT

> 严重级别：P2｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

比较 `mcp/src/service.ts:438-445` 的 `hitlMode = input.hitlMode ?? this.defaultHitlMode` 与 :162-176 的指纹输入；PoC：`runtime/classics-round4/mcp-service/poc-07-fingerprint-default-change.ts`。

## 症状

同一 {topic, idempotencyKey}（没传 hitlMode）在 defaultHitlMode 从 auto_all 变为 interactive_bridge 后重发（重启后），得到 IDEMPOTENCY_CONFLICT，还说是 different request payload。

## 分诊与授权

- 严重级：P2 — 幂等 key 绑定的不是调用方实际发的激励载荷，而是服务当次默认值——运维改默认后会拒掉本应去重的重试。
- 表面 / 边界：mcp/service / ② 行为
- DSH 不变量：fail-loud — idempotency 冲突应是「载荷不同」，不是服务默认值变更
- 触及面：none — `mcp/src/service.ts` 的 computeRequestFingerprint / inquire
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/mcp-service/poc-07-fingerprint-default-change.ts`

```text
retry threw: IDEMPOTENCY_CONFLICT
idempotencyKey "idem-default-change" is already bound to a different request payload ...
BUG: caller sent the identical payload (hitlMode omitted); only the server default changed
```

## 根因（假设 → 已证）

已证：inquire() 在算 fingerprint 之前就 hitlMode = input.hitlMode ?? this.defaultHitlMode（:438-445），computeRequestFingerprint 把该 effective 值一起吃进去（:162-176）。存下来的 requestFingerprint 因此绑定了当时的服务默认。

## 牵出的失败类

- 同机制第 1 次（C3 指纹身份）｜处置：类修 — 指纹只覆盖调用方提供的字段，或把默认值纳入 job 展示/迁移。

## 修法

指纹用 caller-supplied 的字段（未提供的 hitlMode 记为 null），另存 resolved 值；或每次把 default 冻结进 job 并承认它是该次请求的一部分。

## 修复判据

- 缺省 hitlMode 的请求在默认变更后仍 deduplicate。
- 真正不同的 hitlMode/topic/context/preferences 仍冲突（N25）。
- 重启加载后一致。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-951 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-951",
    "exit": 1,
    "output": "ResearchServiceError: idempotencyKey \"idem-bug-951\" is already bound to a different request payload (existing jobId=drj_b928a60b5e40415b) — 服务默认 hitlMode 从 auto_all 变成 interactive_bridge 后，同一 omitted-hitlMode payload 的重试被拒（1 failed | 19 skipped）"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/service-idempotency.spec.ts -t BUG-951",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
