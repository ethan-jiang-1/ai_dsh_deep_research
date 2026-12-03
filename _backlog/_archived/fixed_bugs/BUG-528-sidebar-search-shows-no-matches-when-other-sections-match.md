---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-528：侧栏搜索命中「进行中/其他对话」但零报告时，中间「研究报告 0」仍硬显「没有匹配的研究或对话」矛盾文案

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 搜索时隐藏 0 命中研究报告空区，仅当三区合计 0 命中时统一呈现一次无匹配提示，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在左侧栏搜索框输入关键词（例如 `乒乓球`）筛选时：

1. 上方「进行中 1」已正确列出命中结果（`中美乒乓球的差异`）；
2. 紧挨其下的「研究报告 0」分组却硬显示「没有匹配的研究或对话」（英文为 `No matching research or chats`），与上方明明可见的搜索命中结果直接自相矛盾。
3. 当搜索词匹配 0 条任何分组时，界面仍渲染带 `0` 徽章的「研究报告」标题而非统一的搜索空态。

## 分诊与授权

- 严重级：P1 — 搜索结果区同时出现命中条目与「没有匹配的研究或对话」否定提示，明显破坏信任感。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` / client + 浏览器
- DSH 不变量：verify the world — 空态文案必须与实际命中总集一致
- 触及面：pack 公共行为 — 侧栏搜索筛选展示
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083`（Chromium 1280×800，zh-CN）端到端复现
边界：client + 浏览器

1. 打开 `http://127.0.0.1:3083/?token=<token>`，点击左侧栏搜索放大镜按钮（或按 `⌥⌘K`）。
2. 输入 `乒乓球`。
3. 观测 DOM：`activeCount: 1`、`delivCount: 0`、`otherCount: 0`，但 `[data-sidebar-section=delivered]` 下直接渲染「没有匹配的研究或对话」。

## 根因（假设 → 已证）

已证：
[ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L383–394）无条件渲染 `data-sidebar-section="delivered"`，并在 `partitioned.delivered.length === 0` 时仅凭 `searchQuery.trim() !== ''` 切换为全局含义的 `t('sidebarNoMatches')`（「没有匹配的研究或对话」），未判断 `partitioned.active.length + partitioned.other.length > 0`。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（搜索态的分区显隐与全局空态由统一总命中数驱动）
- 在多分区列表里把「全局无结果」文案借放到某个必显子分区的空态分支里，一旦其它分区有结果就会产出界面自相矛盾。

## 修法

待定（本轮只建卡排查，不改代码）。方向参考：
- 搜索态（`searchQuery.trim() !== ''`）下：若 `active + delivered + other` 总命中为 `0`，只显示一条居中/统一的 `sidebarNoMatches` 空态；若总命中 `> 0`，隐藏命中数为 `0` 的空分区（包括空的「研究报告」），只展示真正有命中的分区（并保留搜索开关按钮可见，不随分区消失）。

## 修复判据

1. 搜索命中「进行中」或「其他对话」且「研究报告」为 0 条时，页面不得出现「没有匹配的研究或对话」文案。
2. 搜索在全部三区均无命中时，页面只显示一次统一的「没有匹配的研究或对话」提示，且搜索框/清除钮保持可见可用。
3. 非搜索态且尚未交付任何报告时，「研究报告 0」仍保留原有温和引导文案 `sidebarReportsEmpty`。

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
    "output": "not ok - BUG-528：搜索命中进行中但报告 0 条时仍硬显全局没有匹配文案"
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
