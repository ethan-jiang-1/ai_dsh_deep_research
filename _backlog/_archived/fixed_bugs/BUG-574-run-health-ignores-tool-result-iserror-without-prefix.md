---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-574：`runHealthOf` 对不带 `Error:` 前缀的 `tool/result` `isError: true` 错误漏检，停摆横幅丢失错误详情

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — runHealthOf 检查 tool/result 的 data.error 与不带 Error: 前缀的 data.isError===true，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`runHealthOf` 在计算末尾回合的错误消息 `lastTurnError` 时，对于 `type === 'tool/result'` 的事件，仅用 `/^\s*Error:/i.test(text)` 匹配 `message.content[].text`。当工具执行返回 `data.isError === true` 且正文不含字面量 `"Error:"` 前缀（例如 `HTTP 503 Service Unavailable` 或业务错误描述）时，`runHealthOf` 返回 `lastTurnError: null`，停摆横幅退化为无原因提示。

## 分诊与授权
- 严重级：P2（真实网络/工具错误常不带 `Error:` 前缀，导致观测面停摆告警无法透出真实卡点原因）
- 表面 / 边界：`packages/deep-research-pack/src/lib/run/health.ts`（`failureOf` 第 24–31 行）
- DSH 不变量：DSH 工具失败契约由 `data.isError === true` 表达，文本前缀仅是约定而非唯一错误载体
- 触及面：`packages/deep-research-pack/src/lib/run/health.ts`、`useStatusFeed.ts`
- 授权：待定（在 `failureOf` 中增加对 `record.data?.isError === true` 文本块提取）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch3.mjs` `D2_healthAndStatus` 调用 `runHealthOf()`。

实测事件：`{ type: 'tool/result', data: { toolName: 'web_fetch', isError: true, message: { content: [{ type: 'text', text: 'HTTP 503 Service Unavailable' }] } } }`，耗时超过 30m：
```json
{
  "runHealthLastTurnErrorOnIsError": null,
  "runHealthStalled": true
}
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/lib/run/health.ts` 第 24–31 行在 `record.type === 'tool/result'` 分支中未读取 `record.data?.isError`，仅靠 `/^\s*Error:/i` 正则匹配正文文本。

## 牵出的失败类
忽略结构化布尔标志 `isError`，仅凭脆性文本前缀识别工具失败。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/health.ts",
    "tests/cockpit/lib/run/health.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/health.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-574：无 Error: 前缀但 isError===true 的 tool/result 未进入 failures 列表"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --test tests/cockpit/lib/run/health.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/run/health.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
