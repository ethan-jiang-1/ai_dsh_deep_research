---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-570：`ResearchConfigTab` 在已绑定 run 但缺 `question.md` 或方法节时隐藏「切方法」菜单入口

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — ResearchConfigTab 在 missing / unrecorded / unparsable 缺失状态保留切方法选择器，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在「研究配置（`ResearchConfigTab`）」页签的「本次研究（`configThisRun`）」卡片中，当当前会话已绑定到 `drt_<slug>/`，但因研究尚在早期或文件缺失而处于 `adoption.kind === 'missing'`（无 `question.md`）、`'unrecorded'`（`question.md` 缺方法节）或 `'unparsable'` 状态时，页面仅渲染灰色状态文案，完全隐藏了 `methodPicker`（「换一条」/「为本次研究选用方法」）按钮；而仅在 `'recorded'` 与 `'no-run'` 两态显示切方法菜单。

## 分诊与授权
- 严重级：P2（已开 `drt_<slug>` 但还未写齐 `question.md` 方法节期间，用户无法从配置页签指定/切换本次研究方法）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchConfigTab.tsx`
- DSH 不变量：除明确不可写入或无会话外，关键纠偏控制入口不应因阶段过渡文件尚未落盘而消失
- 触及面：`packages/deep-research-pack/src/client/ResearchConfigTab.tsx`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-lib-and-rtl-2.mjs` Q9，模拟会话 journal 已写 `drt_cfg/plan.md`（已绑定 run），而 `question.md` 返回 `missing`，渲染 `ResearchConfigTab`。

实测输出：
```json
{
  "hasSwitchButton": false
}
```

## 根因（假设 → 已证）
已证：`ResearchConfigTab.tsx` 第 92–126 行只把 `methodPicker(...)` 放在 `adoption.kind === 'recorded'`（第 97 行）和 `adoption.kind === 'no-run'`（第 103 行）两个分支下，遗漏 `'missing'` / `'unrecorded'` / `'unparsable'`（以及读取故障恢复提示下）的方法切换入口。

## 牵出的失败类
状态分支枚举只给理想态（已有记录）和未开跑态挂操作入口，中间过渡态缺少操作可达性。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：在 `adoption.kind === 'missing' | 'unrecorded' | 'unparsable'` 时同样附带 `methodPicker(props.t('pickMethodForLead'))`（或统一抽到 `thisRunBox` 公共尾部）。

## 修复判据
1. RTL 验证 `'recorded'`、`'no-run'`、`'missing'`、`'unrecorded'`、`'unparsable'` 态均存在可用的方法选择菜单。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchConfigTab.tsx",
    "tests/cockpit/client/research-config/config-feed-behavior.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-config/config-feed-behavior.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-570：已绑定 run 但缺 question.md 或方法节时切方法菜单按钮不可见"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-config/config-feed-behavior.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-config/config-feed-behavior.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
