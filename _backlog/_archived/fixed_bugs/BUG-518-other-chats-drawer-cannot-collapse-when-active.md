---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-518：打开「其他对话」内任意会话后，「其他对话」折叠抽屉无法手动收起

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 「其他对话」改用 edge-triggered useEffect 仅在新增命中时展开，不再覆写用户手动折叠态，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

展开左侧栏底部的「其他对话」抽屉并点击进入其中任意一条对话后，再点击「其他对话」标题栏试图将其折叠收起时，按钮完全无响应（`aria-expanded` 始终保持 `"true"`，点击 1 次、2 次均无法收起），38 条历史对话永久占满左侧栏底部，用户必须切走会话才能收起抽屉。搜索命中「其他对话」期间同样无法折叠。

## 分诊与授权

- 严重级：P1 — 可见折叠开关点不动，直接违背控件交互契约，且在存在几十条历史对话时严重遮挡左侧栏空间。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 折叠按钮响应点击却无任何状态变化
- 触及面：pack 公共行为 — 侧栏「其他对话」抽屉折叠状态机
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 真浏览器复现
边界：client + 浏览器

1. 点击左侧栏 `button[data-row-key="overflow:other-chats"]` 展开「其他对话」。
2. 点击其中任意一条会话行使其成为当前会话（`currentSessionId` 落在 `partitioned.other`）。
3. 再次点击「其他对话」标题按钮试图折叠：
   - 观测：`aria-expanded` 仍为 `"true"`，列表未收起；再次点击依旧为 `"true"`。

## 根因（假设 → 已证）

已证：
- [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L206-207）将展开态写死为逻辑或：
  `const otherExpanded = otherExpandedManual || shouldAutoExpandOtherDrawer(partitioned.other, currentSessionId, searchQuery)`
- 点击标题按钮（L426）仅执行 `setOtherExpandedManual((prev) => !prev)`。当 `shouldAutoExpandOtherDrawer(...)` 为 `true` 时，无论 `otherExpandedManual` 如何翻转，`otherExpanded` 恒为 `true`，用户手动折叠意图被永久覆盖。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修（将「切入其他对话/输入搜索词时自动展开一次」改为基于 `currentSessionId` / `searchQuery` 变化的 effect 同步，保留用户手动点击覆盖权）

## 修法

待定（本轮不改代码）。用单一 `otherExpanded` 状态或在检测到新选入 `other` 会话 / 非空搜索词变化时置 `true`，之后点击标题按钮一律按用户意图翻转展开/折叠。

## 修复判据

1. 选中「其他对话」中某会话时抽屉自动展开；随后用户点击「其他对话」标题按钮可立即收起（`aria-expanded="false"`），再点可重新展开。
2. 搜索命中「其他对话」时自动展开；用户点击标题按钮可手动收起。
3. 从正式研究切到另一条「其他对话」会话时仍自动展开。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-518：打开其他对话内会话后手动点击标题按钮 aria-expanded 仍被顶回 true"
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
