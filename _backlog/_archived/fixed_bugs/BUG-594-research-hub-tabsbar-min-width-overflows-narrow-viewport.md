---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-594：`ResearchHubPanel` 页签栏 `.tabsControl` 硬编码 `min-width: 360px`，375px 窄屏/分栏下水平溢出裁断第 3 个页签

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — ResearchHubPanel 页签栏 .tabsControl 去掉 360px 最小宽并加横向自适应滚动，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在真机 Chromium 375×812 移动端或窄分栏视口下打开「Research Hub（研究工作台）」，顶部 `tabsBar` 内置的 `SegmentedControl`（`.tabsControl`）因 CSS 设死 `min-width: 360px; white-space: nowrap;` 撑破父容器（`scrollW: 382 > clientW: 319`），第三个页签按钮「研究透镜与默认」（`left: 314, right: 434`）直接向右溢出视口外被裁断，在 `Runs`、`Methods`、`Lenses` 三页均重现。

## 分诊与授权
- 严重级：P2（窄屏移动端或左右分栏缩窄后无法完整看到与点按第三个 Hub 页签）
- 表面 / 边界：`packages/deep-research-pack/src/client/research-hub/hub.module.css`（第 65–70 行 `.tabsControl`）
- DSH 不变量：主视区容器在窄视口（≥340px）应自适应收窄或换行/允许局部滚动，不得把按钮推到视口右侧边界外（`right > innerWidth`）
- 触及面：`packages/deep-research-pack/src/client/research-hub/hub.module.css`
- 授权：待定（去掉 `min-width: 360px` 或放进响应式媒体查询 / 允许紧凑折叠）
- 批：none

## 复现
复现状态：稳定 — Playwright 真机 Chromium `r2-e2e-6.mjs` `zh-dark-375-hub-runs` / `methods` / `lenses`。

实测测量（`winW: 375`）：
```json
{
  "overflows": [
    { "sel": "deep-research-hub", "scrollW": 382, "clientW": 319 },
    { "sel": "ZO0vPW_tabsBar", "scrollW": 382, "clientW": 319 }
  ],
  "clipped": [
    { "text": "研究透镜与默认", "left": 314, "right": 434, "winW": 375 }
  ]
}
```

## 根因（假设 → 已证）
已证：`hub.module.css` 第 67 行对 `.tabsControl` 设置了固定 `min-width: 360px` 与 `white-space: nowrap`，加上父层左右 20px 内边距及宿主导轨边距，最小宽度超过 375px 视口。

## 牵出的失败类
桌面态美化的固定像素 `min-width` 未在窄视口媒体查询或弹性布局下放松，导致分栏/移动端向右溢出裁切。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/hub.module.css",
    "tests/cockpit/client/research-hub-panel.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-594：.tabsControl 仍残存 min-width: 360px 硬编码宽度限制"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
