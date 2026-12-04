---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-585：`createWorkspaceFiles` 对结构化 RPC 错误直接调用 `String(result.error)`，UI 报错退化为 `[object Object]`

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — createWorkspaceFiles 改用 errorDetailOf 提取结构化 RPC 错误字段代替 String(error)，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
`packages/deep-research-pack/src/client/workspace-files.ts` 中 `readLibrary` 与 `readPreview` 在 `remote.read` 返回 `{ ok: false, error }` 时（第 57、80、88 行），直接用 `String(result.error ?? ...)` 生成返回给 UI 的 `detail`。当 DSH 宿主通道拒绝对象为结构化错误（如 `{ code: 'EACCES', message: 'Permission denied' }`）时，`MethodLibraryView` 与证据预览区向用户展示 `"[object Object]"`。

## 分诊与授权
- 严重级：P2（文件权限或远端读取故障时 UI 丢失可读故障原因，违反 BUG-410 同类人话化契约）
- 表面 / 边界：`packages/deep-research-pack/src/client/workspace-files.ts`（第 57、80、88 行）
- DSH 不变量：客户端错误详情提取必须统一走 `errorDetailOf`（`lib/shared/error-detail.ts`），不得对 `unknown` 错误调用裸 `String(error)`
- 触及面：`packages/deep-research-pack/src/client/workspace-files.ts`
- 授权：待定（改为调用 `errorDetailOf(result.error, ...)` 与 `errorDetailOf(cause, ...)`）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch5.mjs` `K1_workspaceFilesObjectObjectError`。

实测输出：
```json
{
  "libRes": { "kind": "error", "detail": "[object Object]" },
  "prevRes": { "kind": "error", "detail": "[object Object]" }
}
```

## 根因（假设 → 已证）
已证：`workspace-files.ts` 多处直接 `String(result.error ?? 'workspace read failed')` 与 `String(cause)`，未接入已存在的 `lib/shared/error-detail.ts` 正本 `errorDetailOf`。

## 牵出的失败类
客户端适配器新增或迁移文件通道时未接入共享 `errorDetailOf` 守卫，导致 structured error → `"[object Object]"` 回归。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/workspace-files.ts",
    "tests/cockpit/client/workspace-files.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/workspace-files.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-585：RPC 返回对象 error 时 createWorkspaceFiles 抛包含 [object Object] 的消息"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/workspace-files.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/workspace-files.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
