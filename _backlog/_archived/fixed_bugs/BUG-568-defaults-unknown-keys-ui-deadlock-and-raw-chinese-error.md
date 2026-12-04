---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-568：`DefaultsPanel` 与 `/research-defaults` 对未知键形成编辑死锁且在回执栏暴露硬编码中文错误

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 未知键错误接入 locales 回执且 DefaultsPanel 禁写入控制但不死锁清空动作，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
当工作区 `research-defaults.json` 含未知字段（`warnings.length > 0`）时：
1. `DefaultsPanel` 顶部虽显示黄色 warning，但下方全部选择控件仍可交互（`disabled={false}`）；
2. 用户在 UI 切换任意选项（例如将深度改为 `deep`）都会触发 host `/research-defaults set` 以 `error unknown-keys ...——请先修正 research-defaults.json（未知键不会被静默删除）` 拒绝写入；
3. `DefaultsPanel` 的 `receiptOf` 未映射 `outcome.code === 'unknown-keys'`（`parseCommandOutcome` 把 `error unknown-keys ...` 拆出 `code='unknown-keys'`），导致在英文界面下回执栏也直接原样打印带硬编码中文后缀的错误字符串。

## 分诊与授权
- 严重级：P1（UI 控件看起来可编辑但每次点击都失败；且跨语言回执泄漏硬编码中文）
- 表面 / 边界：`packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx`、`packages/deep-research-pack/src/defaults/command.ts`
- DSH 不变量：machine-facing command text 不得夹带硬编码单语 prose；可点击控件不可长期处于必败闭环
- 触及面：`DefaultsPanel.tsx`、`defaults/command.ts`、`locales/*`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-lib-and-rtl-2.mjs` Q5，写入含 `"customUnknownFlag": true` 的 `research-defaults.json` 并渲染 `DefaultsPanel` 点击改变 Depth。

实测输出：
```json
{
  "cmdSetResult": {
    "kind": "error",
    "text": "error unknown-keys customUnknownFlag=unknown——请先修正 research-defaults.json（未知键不会被静默删除）"
  },
  "depthDisabled": false,
  "receiptAfterUiChange": "error unknown-keys customUnknownFlag=unknown——请先修正 research-defaults.json（未知键不会被静默删除）"
}
```

## 根因（假设 → 已证）
已证：`defaults/command.ts` 第 171 / 193 行在机器码字符串后拼接硬编码中文说明；`DefaultsPanel.tsx` 第 48–56 行 `receiptOf` 只映射了 `stale` / `io` / `invalid`，落入 `default` 直接透传原始 `detail`，且第 76 行 `busy` 未对 `warnings.length > 0` 禁用写操作或提供明确的“移除未知键 / 重写规范结构”修复引导。

## 牵出的失败类
Host 命令把面向用户的提示中文塞进 code-like 返回值，前端又缺少对应 error code 的本地化映射与动作恢复路径。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：host 返回纯结构化 code/fields，client `receiptOf` 映射本地化 `unknown-keys` 提示，并在存在未知键时明确禁改三轴控件（保留「清除」/ 修复引导）或提供安全剥离未知键动作。

## 修复判据
1. `warnings.length > 0` 时英文与中文界面回执均完整本地化、无混杂硬编码中文；
2. 不可写的控件状态与 UI 提示一致（不给可点下拉框却必定写入报错）。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/research-defaults.ts",
    "packages/deep-research-pack/src/defaults/command.ts",
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/pack/defaults/research-defaults.spec.mjs",
    "tests/pack/defaults/defaults-command.spec.mjs",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/research-defaults.spec.mjs tests/pack/defaults/defaults-command.spec.mjs tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-568：unknown-keys 错误含硬编码中文或 DefaultsPanel 锁定 Clear 致死锁"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/pack/defaults/research-defaults.spec.mjs tests/pack/defaults/defaults-command.spec.mjs tests/cockpit/client/defaults/defaults-panel-confirm.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/defaults/research-defaults.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
