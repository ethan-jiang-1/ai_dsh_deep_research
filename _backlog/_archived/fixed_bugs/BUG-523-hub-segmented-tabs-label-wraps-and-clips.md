---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-523：「方法与归档」工作台顶部分段页签「研究透镜与默认」折成两行并纵向裁切

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — ResearchHub hub.module.css .tabsControl 改为 fit-content + min-width:360px + max-width:100% + white-space:nowrap，实测中英单行无截断，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

打开左侧栏「方法与归档」（`ResearchHubPanel`）后，顶部 `SegmentedTabs` 的第 3 个页签「研究透镜与默认」在标准 1440×900 桌面视口下折成两行（「研究透镜与默」+ 孤字「认」），且超出 34px 页签高度产生纵向裁切（实机测量：`width: 120, height: 34, clientH: 34, scrollH: 37`）。

## 分诊与授权

- 严重级：P2 — 一级导航页签文字断字折行并被裁切，在默认中文 1440px 桌面视口下直接可见。
- 表面 / 边界：`packages/deep-research-pack/src/client/research-hub/hub.module.css`、`packages/deep-research-pack/src/client/ResearchHubPanel.tsx` / client + 浏览器
- DSH 不变量：不适用（纯布局尺寸约束不足）
- 触及面：pack 公共行为 — Research Hub 顶部分段页签外观
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083`（1440×900, zh-CN）真浏览器复现
边界：client + 浏览器

1. 点击左侧栏「方法与归档」打开 `ResearchHubPanel`。
2. 观察顶部三个分段页签并读取 `#hub-tab-lenses` 尺寸：
   - 观测：3 个页签均分 360px（每格 `width: 120px`），`#hub-tab-lenses`（「研究透镜与默认」）折为两行，`scrollHeight: 37 > clientHeight: 34`。

## 根因（假设 → 已证）

已证：
- [hub.module.css](../../../packages/deep-research-pack/src/client/research-hub/hub.module.css)（L65-68）将 `.tabsControl` 写死为 `max-width: 360px; width: 100%;`，而 `SegmentedTabs` 均分三列后每列仅 120px（减去内边距不足以单行容纳 7 个中文字符「研究透镜与默认」或英文「Lenses & Defaults」）。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（放宽 `.tabsControl` 最大宽度或改为自适应内容宽，并检查 zh/en 双语标签均单行不溢出）

## 修法

待定（本轮不改代码）。将 `.tabsControl` 的 `max-width` 放宽至适配中英文最长标签（如 `480px` 或 `fit-content` + `white-space: nowrap`），或精简页签文案长度。

## 修复判据

1. 在 1440×900 与 1024×768 视口下，中英文三个 Hub 页签均单行展示，且每个 `[role="tab"]` 满足 `scrollHeight <= clientHeight`、`scrollWidth <= clientWidth`。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/hub.module.css",
    "tests/cockpit/client/research-hub-panel.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-523：hub.module.css .tabsControl 写死窄宽度导致三段页签折行裁切"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-hub-panel.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-sidebar-cockpit-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-sidebar-cockpit-bug-batch.md)
- 批总卡：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
