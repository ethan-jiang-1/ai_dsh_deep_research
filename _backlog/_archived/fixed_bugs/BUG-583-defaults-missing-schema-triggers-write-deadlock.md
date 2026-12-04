---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-583：`research-defaults.json` 缺失可选 `schema` 时 `parseDefaults` 将其计入 `warnings`，触发整页写入死锁

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — parseDefaults 对缺失可选 schema 默认回填 1 而不计入 warnings 死锁页端写入，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`parseDefaults` 第 231 行设计明确记录当文件缺少 `schema` 字段时按 v1 兼容处理（`"schema missing; treated as 1"`），但把该条兼容说明写入了 `warnings`（`{ field: 'schema', code: 'default' }`）。然而 `defaults/command.ts` 对任何 `parsed.warnings.length > 0` 一律拒写并返回 `unknown-keys` 报错，导致手写合法极简 `research-defaults.json`（如 `{"revision":1,"effort":"quick"}`）时，无论 `/research-defaults set/unset` 还是 `DefaultsPanel` 下拉选择全部被 `schema=default` 死锁拒绝保存。

## 分诊与授权
- 严重级：P1（按规范可省略的 `schema` 字段一旦省略即造成整个默认值配置面板与命令不可写）
- 表面 / 边界：`packages/deep-research-pack/src/lib/workspace/research-defaults.ts`（第 231 行）与 `packages/deep-research-pack/src/defaults/command.ts`
- DSH 不变量：合法兼容默认推导（`schema missing; treated as 1`）不得复用会阻断写盘的 `unknown-keys` 拦截通路
- 触及面：`research-defaults.ts`、`defaults/command.ts`、`DefaultsPanel.tsx`
- 授权：待定（需区分「可安全自动升级的兼容缺省」与「不得静默丢弃的未知用户字段」）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch4.mjs` `H2_defaultsSchemaMissingDeadlock`。

实测输入 `{"revision":1,"effort":"quick"}`：
```json
{
  "parsedWarnings": [
    { "field": "schema", "code": "default", "detail": "schema missing; treated as 1" }
  ],
  "cmdSetOutcome": {
    "kind": "error",
    "text": "error unknown-keys schema=default——请先修正 research-defaults.json（未知键不会被静默删除）"
  }
}
```

## 根因（假设 → 已证）
已证：`research-defaults.ts` 第 231 行把 `schema` 缺省提示推进 `warnings` 数组（同时 `normalizeOutput`/`normalizeSource` 的子未知键与 `updatedAt` 空串也在 `warnings`），而 `command.ts` 未过滤 `code === 'unknown'`，只要 `warnings.length > 0` 就整包拒绝写入。

## 牵出的失败类
诊断告警队列混装「仅作提示的兼容态」与「阻断写入的结构冲突态」，导致无害兼容性警告升级为写操作死锁。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/research-defaults.ts",
    "packages/deep-research-pack/src/defaults/command.ts",
    "tests/pack/defaults/research-defaults.spec.mjs",
    "tests/pack/defaults/defaults-command.spec.mjs",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/research-defaults.spec.mjs tests/pack/defaults/defaults-command.spec.mjs tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-583：缺失 schema 的合法 research-defaults.json 被判 unknown-keys 锁死保存与斜杠设置"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/research-defaults.spec.mjs tests/pack/defaults/defaults-command.spec.mjs tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/defaults/defaults-command.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
