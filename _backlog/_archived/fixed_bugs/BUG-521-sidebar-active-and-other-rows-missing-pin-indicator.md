---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-521：左侧栏「进行中」与「其他对话」分组置顶会话不显示图钉徽标

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 参谋台 HITL/常规进行中/研究报告/其他对话四类行统一渲染 renderPinGlyph，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在左侧栏参谋台（`ResearchSidebarBrowser`）中，「进行中」「研究报告」「其他对话」三个分组的行菜单都提供「置顶 / 取消置顶」，且分区排序均支持置顶优先。但实际只有「研究报告」（`delivered`）分组在行内渲染图钉图标（`IconPinFillRegular`）；在「进行中」（`hitlCard` 与 `runningRow`）和「其他对话」（`otherRow`）中把会话置顶后，该行移到组内最上方却**没有任何图钉视觉标记**（实机复测 `hasPinGlyph: false`），用户不点开 `…` 菜单根本看不出该会话已置顶。

## 分诊与授权

- 严重级：P2 — 三个分组均支持置顶操作，但其中两个分组缺少状态可见性反馈，导致用户困惑“为什么它一直排在最上面 / 到底置顶成功没有”。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 置顶状态在列表表面不可见
- 触及面：pack 公共行为 — 侧栏会话行置顶态展示
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 真浏览器复现
边界：client + 浏览器

1. 在左侧栏「进行中」点击 `头部 GPU 显卡游戏选购对比` 的 `…` →「置顶」。
2. 移开鼠标后观察该行：虽然行已排至「进行中」顶部，但行内无任何图钉图标（`[class*="pinGlyph"]` 不存在）。
3. 展开「其他对话」，对任意会话执行「置顶」：同样无图钉图标。

## 根因（假设 → 已证）

已证：
- [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx) 仅在 `delivered` 分组（L408）渲染 `{item.pinned && <span className={css.pinGlyph} aria-hidden="true"><IconPinFillRegular size={11} /></span>}`；
- `hitlCard`（L326-349）、`runningRow`（L352-372）与 `otherRow`（L444-471）均漏掉了 `item.pinned` 图钉图标渲染。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（三段四形态会话行统一渲染 `item.pinned` 标记）

## 修法

待定（本轮不改代码）。在 `hitlCard`、`runningRow`、`otherRow` 同样按 `item.pinned` 渲染 `pinGlyph`（与 `delivered` 行一致，并在 hover 显示操作区时不遮挡布局）。

## 修复判据

1. 在「进行中」（含 `hitl_pending` 卡片与普通 `running` 行）、「研究报告」、「其他对话」四类行中执行置顶后，均可见图钉图标；取消置顶后图标消失。
2. 负控：未置顶行不渲染图钉图标。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-521：进行中与研究对话置顶行缺少 data-testid=research-sidebar-pin-glyph"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
