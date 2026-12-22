---
status: 已修
severity: P1
opened: 2026-12-22
source: contract
---

# BUG-985：bootstrap 失败的 error.message 经 research_status 泄漏宿主绝对路径（README/AGENTS 却承诺默认隐藏本机路径）

> 严重级别：P1｜发现：2026-12-22｜状态：已修（2026-12-22）

## 抓法

读 `mcp/src/sdk-runner.ts:205` 的 getProfile() 在 try 之外、`mcp/src/bootstrap.ts:128` 的 source does not exist: ${absSource}、service.ts:1226-1227 把 error.message 存 job.error、getStatusView :583 原样回显；sanitizePublicError 不删路径。PoC：`runtime/classics-round4/docs-consumer/path-leak-error.ts`。

## 症状

SdkResearchRunner({packSource:<missing absolute>}) 的一次 inquire → status failed，error.code=RUNNER_UNCAUGHT_ERROR，error.message = deep-research-pack source does not exist: /Users/bowhead/.../definitely-missing-pack；JSON view includes path: true，含用户名。而 README:35/AGENTS:12 说默认隐藏本机绝对路径。

## 分诊与授权

- 严重级：P1 — 任何让 ensureSdkProfile 抛错（pack 缺、tgz 坏等）的 operator 失配都把宿主绝对路径（带用户名）送进下游 model 的可见字段——违反「不诱导下游读本机路径」承诺。
- 表面 / 边界：mcp/sdk-runner / ② 行为
- DSH 不变量：fail-loud — 公开 error 不得含宿主绝对路径（与 report view 的隐藏口径一致）
- 触及面：none — `mcp/src/sdk-runner.ts:205`（try 外）+ `bootstrap.ts:128` 的绝对路径 + `service.ts:1226-1227,583`
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第四轮探索 — [classics-round4](../research/classics-round4/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round4/docs-consumer/path-leak-error.ts`

```text
status: failed
error.code: RUNNER_UNCAUGHT_ERROR
error.message: deep-research-pack source does not exist: /Users/bowhead/.../definitely-missing-pack
contains absolute path: true
contains host username: true
JSON view includes path: true
```

## 根因（假设 → 已证）

已证：getProfile() 不在 sdk-runner 的 try 里（sdk-runner.ts:205），异常上抛到 service.runSingle 的 catch（service.ts:1226-1227）→ RUNNER_UNCAUGHT_ERROR + error.message 落 job.error；getStatusView 的 error 字段（:583）经 tools 交给 sanitizePublicError（tools.ts:311-313）只脱敏 secret 形状，不脱敏 /Users/...。

## 牵出的失败类

- 同机制第 1 次（C6 路径泄漏 / C11 契约）｜处置：类修 — 公开 error 统一做路径脱敏，bootstrap 文案不带绝对路径。

## 修法

对公开 error text 增加 path 脱敏（把 /...、~ 等替换掉）；bootstrap 的 message 只留源的名字/提示；给 status 视图的 error 做与 report 相同的 hidden-local-path 检查。

## 修复判据

- 上述失败触发后 research_status 的 error.message 不含 /Users/、不含 jobsRoot。
- 正常 error code/message 仍可读。
- report 的 localPaths 只在 --expose-local-paths 时出现。

## 修复关联

已修（2026-12-22）——见「修复落地」。

## 修复落地（2026-12-22）

审查：通过 — agent 自审（2026-12-22；`mcp/tests/unit/service-idempotency.spec.ts` 的 BUG-985 用例红→绿）

```json fix-evidence
{
  "changes": [
    "mcp/src/service.ts",
    "mcp/src/tools.ts",
    "mcp/tests/unit/service-idempotency.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-985\"",
    "exit": 1,
    "output": "AssertionError: status 视图 error.message 不得含 /Users 路径 — service-idempotency.spec.ts:1737 (1 failed | 29 skipped (30))"
  },
  "green": {
    "command": "node_modules/.bin/vitest run --project mcp mcp/tests/unit/service-idempotency.spec.ts -t \"BUG-985\"",
    "exit": 0
  },
  "guard": {
    "path": "mcp/tests/unit/service-idempotency.spec.ts"
  }
}
```
