---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-588：`research-defaults` 把空 `updatedAt` 标错为 `unknown-keys` 并阻断保存

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — parseDefaults 静默忽略空白/非法 updatedAt 并严格仅因 unknown 未知键触发写入保护，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当 `research-defaults.json` 中的纯元数据时间戳字段 `updatedAt` 为空串 `""`（非有效时间戳）时，`parseDefaults`（`research-defaults.ts:247-249`）将其压入 `warnings` 队列，而非自动忽略/在保存时覆盖刷新；随后 `command.ts` 返回错误文案 `"error unknown-keys updatedAt=invalid——请先修正 research-defaults.json（未知键不会被静默删除）"`，既把已知元数据字段错说成 `unknown-keys`，又导致默认值面板无法写盘恢复。

## 分诊与授权
- 严重级：P2（元数据时间戳空串本身就是标准写入要覆盖的字段，却反过来锁死整个默认设置写入并在 UI 报误导性 `unknown-keys` 文案）
- 表面 / 边界：`packages/deep-research-pack/src/lib/workspace/research-defaults.ts`（第 247–249 行）与 `defaults/command.ts`
- DSH 不变量：报错文案与拦截原因须名实相符；只用于防覆盖未知用户字段的锁不得误伤标准可选元数据字段
- 触及面：`research-defaults.ts`、`defaults/command.ts`
- 授权：待定（只把 `code === 'unknown'` 计入防丢失锁，元数据时间戳畸形仅降级或保存覆盖）
- 批：none

## 复现
复现状态：稳定 — `r2-probe-batch5.mjs` `K6_defaultsNestedUnknownKeyDeadlock`。

实测输出（`{"schema":1,"revision":2,"effort":"quick","updatedAt":""}`）：
```json
{
  "emptyUpdatedAtRes": {
    "kind": "error",
    "text": "error unknown-keys updatedAt=invalid——请先修正 research-defaults.json（未知键不会被静默删除）"
  }
}
```

## 根因（假设 → 已证）
已证：`research-defaults.ts` 第 248 行把 `updatedAt` 的 `invalid` 问题推进本应仅承载不可静默丢弃字段的 `warnings` 数组，而 `command.ts` 把任何 `warnings` 条目一律冠以 `unknown-keys` 错误码拦截写操作。

## 牵出的失败类
复用 `warnings` 列表承载非“未知键”问题，下游统一报 `unknown-keys` 引发误导报错与无谓锁死。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/research-defaults.ts",
    "packages/deep-research-pack/src/defaults/command.ts",
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "tests/pack/defaults/research-defaults.spec.mjs",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/research-defaults.spec.mjs tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-588：空字符串 updatedAt 引发整页写入死锁并显示误导性的 unknown-keys 错误"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/research-defaults.spec.mjs tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
