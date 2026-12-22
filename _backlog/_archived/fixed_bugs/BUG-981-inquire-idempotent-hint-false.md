---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-981：research_inquire 的 annotations.idempotentHint=true，但不带可选 idempotencyKey 时同参调用每次都开新 job

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/tools.ts:228-235` 的 description（说 retry 要带 key）与 annotations.idempotentHint:true；service.ts:447-462 只在有 key 时查 index。PoC：`runtime/classics-round4/docs-consumer/idempotency-annotation.ts`。

## 症状

tools/list 的 annotations 是 {readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:true}；同一 {topic} 调两次（不带 key）得到两个不同 jobId、deduplicated:false；只有带 key 才同 job。

## 分诊与授权

- 严重级：P1 — MCP 规范里 idempotentHint 的意思是「同参数重复调用无额外效果」，而 research_inquire 每次都会新建一个 3–12 分钟、会花钱的研究任务。客户端按该 hint 做传输重试 → 重复下单。
- 表面 / 边界：mcp/tools / ② 行为
- DSH 不变量：fail-loud — annotation 是对外契约，不能宣称做 label 没做的幂等
- 触及面：none — `mcp/src/tools.ts:235` 的 idempotentHint
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/docs-consumer/idempotency-annotation.ts`

```text
research_inquire annotations: {"readOnlyHint":false,"destructiveHint":false,"idempotentHint":true,"openWorldHint":true}
no key → distinct jobs: true drj_... drj_... deduplicated: false false
with key → same job: true deduplicated(2nd): true
```

## 根因（假设 → 已证）

已证：research_inquire 的 annotation 写 idempotentHint:true（tools.ts:235）；去重分支只在 idempotencyKey !== undefined 时进入（service.ts:451-471），key optional。同一段 description 还提示「retry 时传 key」——自相矛盾。

## 牵出的失败类

- 同机制第 1 次（C11 对外契约/annotation lie）｜处置：实例修 — 改 annotation 或改行为，二选一。

## 修法

若保留可选 key：把 idempotentHint 改成 false（准确）；若要 true：必须把同参数去重内置（例如由规范 topic 派生 key），需产品确认。

## 修复判据

- tools/list 的 idempotentHint 与实际同参重复调用行为一致。
- 带 key 的冲突/去重语义不变。
- 既有 N17 断言（只查名字）不冲突。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/deals-guard-compat.spec.ts` 的 BUG-981 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/tools.ts",
    "mcp/tests/unit/deals-guard-compat.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/deals-guard-compat.spec.ts -t BUG-981",
    "exit": 1,
    "output": "assert.equal(inquire?.annotations?.idempotentHint, false) — true !== false"
  },
  "green": {
    "command": "node_modules/.bin/vitest run mcp/tests/unit/deals-guard-compat.spec.ts -t BUG-981",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/deals-guard-compat.spec.ts"
  }
}
```
