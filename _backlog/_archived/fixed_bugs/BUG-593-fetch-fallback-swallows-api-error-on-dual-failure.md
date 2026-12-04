---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-593：`fetchWithFallback` 在本地与 DeepSeek Fetch API 双腿均失败时吞掉 API 腿报错，只透传本地 HTTP 状态错误

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — fetchWithFallback 对抛错携带 statusCode 按策略回退，双腿均 fail 时抛双腿组合错误，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当 `fetchWithFallback` 因本地抓取遭遇 `fallbackOnStatus`（如 `HTTP 403` / `429`）而触发 DeepSeek Fetch API 回退腿，且 API 腿也以错误失败（如 `DeepSeek Fetch API 502`）时，最终抛出的错误仅含本地的 `"HTTP 403 Forbidden"` 与 `cause: null`，完全丢失“回退 API 腿已执行且失败于 502”的错误信息，令调用方与排障日志无法区分“没触发回退”还是“回退腿也失败了”。

## 分诊与授权
- 严重级：P2（线上双腿皆败时错误摘要掩盖回退腿失败事实与原因，排障误判为本地拦截或未配 key）
- 表面 / 边界：`packages/deep-research-pack/src/fetch-fallback/orchestrate.ts`
- DSH 不变量：当配置了回退腿并已实际执行失败时，对外抛错不得静默吞掉回退腿失败详情（fail-loud）
- 触及面：`packages/deep-research-pack/src/fetch-fallback/orchestrate.ts`
- 授权：待定（在本地错误末尾或 `cause` 中保留 API 回退腿失败信息，类似 `no-key` 附说明行做法）
- 批：none

## 复现
复现状态：稳定 — Batch 6 inline probe（本地抛 `HTTP 403 Forbidden` 且在 `fallbackOnStatus: [403, 429]` 中，API 腿抛 `DeepSeek Fetch API 502`）：

实测捕获异常：
```json
{
  "message": "HTTP 403 Forbidden",
  "code": "HTTP_ERROR",
  "causeMsg": null
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/fetch-fallback/orchestrate.ts` 在 `api` 腿抛错后仅记日志即原样重抛 `localError`，未把 `apiError` 附入异常消息或 `cause`（对比缺 Key 时会在消息末尾附 `"fallback unavailable"` 说明）。

## 牵出的失败类
多腿回退编排仅在「无凭据跳过回退」时附带回退状态说明，回退真实执行失败时却把第二腿失败信息留在了无声日志里。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/fetch-fallback/orchestrate.ts",
    "tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-593：状态回退腿 API 失败时静默返回本地 503 页或抛错带 statusCode=503 跳过回退"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/fetch-fallback/fetch-fallback-orchestration.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
