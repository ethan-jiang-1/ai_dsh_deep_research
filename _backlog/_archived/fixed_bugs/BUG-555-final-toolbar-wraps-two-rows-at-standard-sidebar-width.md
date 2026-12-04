---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-555：`FinalToolbar` 在常规右栏宽度（575px–611px）下即强制折行成 83px 双行工具栏

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — FinalToolbar 导出按钮配下载图标与 Tooltip + aria-label，680px 以下隐藏标签文本保障 575px 右栏单行对齐，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在标准桌面视口（1280×860 / 1360×860）展开右栏「终稿」页签时，即使右栏宽度达到 `575px`–`611px`，顶部的 `FinalToolbar`（含「读者版 / 审计版 / 核查清单 / 导出 HTML / 全屏 / 分屏看状态 / 过程 →」共 7 个操作按钮）仍因横向空间不足而折成上下两行，高度膨胀到 `83px`，挤压正文/视觉简报可视高度。

## 分诊与授权
- 严重级：P2（常规桌面侧栏宽度下顶部工具栏长期双行折行，视觉碎裂并吞占阅读高度）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx` × `ResearchFinalTab.module.css`
- DSH 不变量：高密度操作工具栏单行紧凑（参考 client-ui 驾驶舱排版）
- 触及面：`packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx`、`packages/deep-research-pack/src/client/ResearchFinalTab.module.css`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 实时测量不同桌面宽度下 `[data-testid="final-toolbar"]` 尺寸（`task-237` 与 `task-431`）
边界：keyless，打开含 `brief-v1.json` / `claims` 按钮的已交付会话终稿页签

实测 DOM 尺寸输出：
- `task-237`（1360px 视口，右栏宽 `611px`）：`tbWidth: 611, tbHeight: 83`
- `task-431`（1280px 视口，右栏宽 `575px`）：`tbRect: { w: 575, h: 83 }`
- `task-431`（1024px 视口，右栏宽 `343px`）：`tbRect: { w: 343, h: 83 }`

## 根因（假设 → 已证）
已证：工具栏一次并排 7 个带较长文案/计数胶囊及图标按钮且使用 `flex-wrap: wrap`，在 575px–611px 典型右栏宽度内总宽已超出一行导致必然换行。

## 牵出的失败类
- 同机制第 1 次｜处置：检查窄右栏下次级动作（如「过程 →」/「导出 HTML」/「分屏」）是否应收口为紧凑图标或「更多」菜单

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：收紧按钮内边距与文案长度，或将次级入口收进紧凑菜单/仅保留图标+tooltip，确保 `>= 520px` 常规右栏下保持单行（`<= 44px`）。

## 修复判据
1. 在 1280×860 常规桌面右栏（约 575px）下，`[data-testid="final-toolbar"]` 高度为单行（`<= 46px`），无双行折行。
2. 窄屏（340px）折行后所有按钮保持居中对齐且无水平溢出。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/FinalToolbar.tsx",
    "packages/deep-research-pack/src/client/ResearchFinalTab.module.css",
    "tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/final-studio-sub.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-555：FinalToolbar Export HTML 缺乏图标/aria-label 及 680px 收起类"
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

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
