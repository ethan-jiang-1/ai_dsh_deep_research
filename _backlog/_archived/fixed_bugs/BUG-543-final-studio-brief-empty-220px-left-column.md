---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-543：全屏精读台（Studio）处于 `BriefView` 视图时左侧 220px 目录轨渲染为空 `<div>` 留白浪费主内容宽度

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — Studio 模式下 BriefView 或少标题正文不渲染占位空 <div> 并改挂两列 studioShellNoToc 布局，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在已交付研究会话中点击进入「全屏精读台」（`[data-testid="final-fullscreen-toggle"]`）且当前处于「简报总览 / 16:9 演示」视图（`showingBrief === true`）时，三栏网格布局（`grid-template-columns: 220px minmax(0, 1fr) 330px`）左侧第一个孩子节点仍渲染一个完全空的 `<div></div>`，白白占去 `220px` 横向空间并将简报主体向右推挤。

## 分诊与授权
- 严重级：P2（全屏精读模式有效可用宽带被 220px 幽灵空列浪费，影响对比矩阵/16:9 幻灯片展示空间）
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx` 全屏网格 × `ResearchFinalTab.module.css`
- DSH 不变量：布局整洁 / 视口利用率
- 触及面：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx:440-445`、`packages/deep-research-pack/src/client/ResearchFinalTab.module.css:461-466`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 实时全屏 DOM/几何实测（`explore-e2e-3.mjs` P1）
边界：包含合法 `brief-v1.json` 的已交付会话进入全屏精读台

实测输出（`task-401`）：
```json
"briefStudioFullscreenWithBrief": {
  "hasBriefInsideStudio": true,
  "gridCols": "220px 809px 330px",
  "kids": [
    { "tag": "DIV", "w": 220, "empty": true, "html": "<div></div>" },
    { "tag": "DIV", "w": 809, "empty": false, "html": "<div class=\"zgUWea_body zgUWea_studioBody\">..." },
    { "tag": "ASIDE", "w": 330, "empty": false, "html": "<aside class=\"zgUWea_studioInspector\"..." }
  ]
}
```

## 根因（假设 → 已证）
已证：`ResearchFinalTab.module.css` 将 `.studioShell` 固定定义为 3 列网格 `220px minmax(0, 1fr) 330px`，而 `ResearchFinalTab.tsx` 在 `showingBrief === true` 时用 `<div />` 占位左列以维持列索引，结果始终保留一条 220px 空白列。

## 牵出的失败类
- 同机制第 1 次｜处置：同步检查无 TOC 标题的短 Markdown 全屏模式下是否也出现同款 220px 空占位列

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：当不展示左栏大纲（`showingBrief || headings.length < 2`）时，去掉空占位 `<div />` 并切换为两栏网格 `minmax(0, 1fr) 330px`（或仅留 inspector 展开时保留两栏）。

## 修复判据
1. `showingBrief === true` 进入 Studio 全屏时，不存在宽度 > 0 的空白 `<div></div>` 左列，简报视图获得完整左半区宽度。
2. 切回正文视图（且章节数 >= 2）时，220px Sticky `FinalToc` 正常恢复呈现。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-final/brief-status.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.module.css",
    "tests/cockpit/client/research-final/brief-view.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-543：无左栏目录时不得渲染占位空 <div> 造成左侧 220px 空白"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-final/brief-view.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/brief-view.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
