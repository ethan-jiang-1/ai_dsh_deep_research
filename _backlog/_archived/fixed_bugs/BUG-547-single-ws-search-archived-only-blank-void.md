---
status: 已修
severity: P2
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-547：单工作区下搜索仅命中「已归档」会话时，结果区空白、已归档抽屉不展开、搜索入口也随之消失

> 严重级别：P2｜发现：2026-12-04｜状态：已修 — 单工作区搜索仅命中已归档条目时边沿自动展开已归档抽屉并在已归档标题栏保留搜索切换钮，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
在单工作区模式（`!showWorkspaceBar`，常见默认布局）下，当用户搜索一个只存在于「已归档」里的会话标题时：
1. 左侧栏主列表为空（`visibleTreeItems: []`）；
2. `[data-row-key="overflow:archived-chats"]` 依然保持折叠（`aria-expanded="false"`），不展示命中项；
3. `[data-testid="research-sidebar-no-matches"]` 也不显示（因为内部按 `archived.length > 0` 跳过了空态提示）；
4. 如果搜索框随后失焦/切状态或从单工作区视图重渲染，搜索触发按钮 `research-sidebar-search-toggle` 因宿主节未渲染而找不到，整个侧栏变成既无匹配行又无「无匹配提示」的空白区域。

## 分诊与授权
- 严重级：P2（搜索存在却已归档的历史研究时出现“假空白/搜索失踪”，用户以为记录丢失）
- 表面 / 边界：`packages/deep-research-pack/src/client/SidebarBrowserSections.tsx` 搜索空态与已归档分支
- DSH 不变量：搜索结果可见性（有命中须可见/可点击，或显性告知结果在已归档抽屉中）
- 触及面：`packages/deep-research-pack/src/client/SidebarBrowserSections.tsx:122-142, 328-365`
- 授权：待定（需评审：只写卡排查）
- 批：none

## 复现
复现状态：稳定 — Playwright 单工作区实时搜索归档会话实测（`explore-e2e-5.mjs` Phase A）
边界：keyless，单工作区下将一个已存在会话通过 UI 归档，然后在侧栏搜索栏输入该会话标题

实测输出（`task-526` `phaseA.singleWsArchivedOnlySearch`）：
```json
{
  "searchToggleStillPresent": false,
  "searchInputStillPresent": true,
  "noMatchesVisible": false,
  "emptyBoxVisible": false,
  "archExpanded": "false",
  "visibleTreeItems": []
}
```

## 根因（假设 → 已证）
已证：`SidebarBrowserSections.tsx` 对搜索框/「无匹配」分别写了条件：`emptyHint` 只在 `totalVisibleMatches === 0 && partitioned.archived.length === 0` 时展示，而在 `partitioned.archived.length > 0` 时直接返回空白，`active` / `delivered` / `other` 全部隐藏，且搜索期间也没有自动展开 `archived` 抽屉或渲染搜索入口替代栏，结果只剩一条收起的已归档折叠标题且无匹配提示。

## 牵出的失败类
- 同机制第 1 次｜处置：核查单工作区 + 无其他会话（仅剩归档）场景下工具按钮挂载位稳定性

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：当 `isSearching && partitioned.archived.length > 0` 时，自动（临时）展开已归档结果列表或在主结果区直接呈现匹配的归档项；至少不得让 `searchToggleButton` 随列表区卸载并保证结果可触达。

## 修复判据
1. 单工作区搜索仅命中已归档会话时，界面立即可见该归档匹配项（或自动展开已归档区）且搜索框与切换钮稳定可用。
2. 补充单工作区纯归档搜索回归单测/无密钥 UI 用例。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-547：搜索仅命中已归档时抽屉未自动展开且 search-toggle 消失"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-sidebar.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-final-sidebar-method-bug-batch](../settled_issues/2026-12-04-cockpit-final-sidebar-method-bug-batch.md)
- 去向：implemented
- 审查：agent 对抗交付审校（2026-12-04）
