---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-564：`FinalToolbar` 在展示简报视图时压制 `decisionNotice`，掩盖 `final/vN` 或读者版的读失败/空文件告警

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — FinalToolbar 解除 showingBrief 对 decisionNotice 产物告警条的压制，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在 `final/brief-vN.json` 可读并默认展示「简报」视图时，即便同版本的审计版 `final/vN.md` 或读者版 `final/readable-vN.md` 损坏、为空或不可读（`decisionNotice` 为 `'auditUnreadable'` / `'auditEmpty'` / `'readerUnreadable'` / `'readerEmpty'`），工具栏的 `noticeKey` 也因 `showingBrief === true` 被强制折成 `null`，页面不向用户揭示底层事实源 Markdown 读失败的隐患。

## 分诊与授权
- 严重级：P2（违反“读失败显性呈现，不被可用衍生视图掩盖”观察面原则）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx`（`finalToolbarMetaOf`）
- DSH 不变量：文件读取失败/为空不可被兄弟视图的成功渲染静默吞没（`BUG-388` 类原则）
- 触及面：`packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx`、`ResearchFinalTab.tsx`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — `r2-rtl-probe.mjs` P4 调用 `finalToolbarMetaOf({ ..., showingBrief: true, decisionNotice: 'auditUnreadable' })`。

实测输出：
```json
{
  "toolbarMetaNoticeKeySuppressedWhenBriefTrue": null
}
```

## 根因（假设 → 已证）
已证：`FinalToolbar.tsx` 第 74 行写为 `noticeKey: showingBrief || decisionNotice === null ? null : NOTICE_KEY[decisionNotice]`，将「简报处于当前活动视图」与「无需告知主报告/读者版读取错误」混为一谈。

## 牵出的失败类
多产物叠加视图中用“当前显示子页签成功”短路屏蔽底层基础产物的读取告警。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：当 `decisionNotice` 为 `'readerUnreadable'` / `'auditUnreadable'` / `'auditMissing'` 等真实故障态时，保留或按条件展示工具栏告警条。

## 修复判据
1. `showingBrief: true` 且 `decisionNotice: 'auditUnreadable'` / `'readerUnreadable'` 时，`finalToolbarMetaOf` 不再吞掉真实读失败提示。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-564：展示 Brief 视图时 FinalToolbar 隐藏 decisionNotice 告警条"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/final-studio-sub.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
