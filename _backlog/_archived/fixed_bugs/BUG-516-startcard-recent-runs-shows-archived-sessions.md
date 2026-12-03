---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-516：空白首屏 StartCard「继续最近研究」未过滤已归档会话，点击后主区陷入死空屏并报释放异常

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — StartCard、ResearchHubPanel 与 resolveRunSessionMatch 统一消费 archivedSessionIds 排除已归档会话，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在空白「新研究」首屏（`StartCard`）的「继续最近研究」条中，刚刚在左侧栏被归档的研究会话（如 `头部 GPU 显卡游戏选购对比`）依然留在列表里。用户点击该快捷入口后，不会打开该研究，反而瞬间清掉当前空白会话、`StartCard` 消失、主区退回「选择工作区 / 选择一个工作区开始」的禁用输入死屏，并在浏览器 console 报 `Sidebar Session opening failed: Error: Session reference "..." is released`。

## 分诊与授权

- 严重级：P1 — 首屏高亮推荐一条已归档的死链，用户一点就把当前空白工作台打崩成无工作区死屏。
- 表面 / 边界：`packages/deep-research-pack/src/client/StartCard.tsx` / client + 浏览器
- DSH 不变量：fail-loud — 消费会话列表未与 `archivedSessionIds` 对账，向用户呈现无效入口并导致导航崩溃
- 触及面：pack 公共行为 — 首屏快捷续接条与归档状态一致性
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 真浏览器复现
边界：client + 浏览器

1. 点击「新研究」打开空白首屏，确认「继续最近研究」中出现 `头部 GPU 显卡游戏选购对比`。
2. 在左侧栏「进行中」将该会话归档。
3. 观察空白首屏：`StartCard` 中依然展示 `头部 GPU 显卡游戏选购对比`（`startCardStillShowsArchived: true`）。
4. 点击该胶囊：页面立刻失去工作区绑定，出现「选择工作区 / 选择一个工作区开始」（`startCardVisible: false`, `composerDisabledOrNoWs: true`），console 抛出 `Session reference "session-71b2cce3-..." is released`。

## 根因（假设 → 已证）

已证：
- [StartCard.tsx](../../../packages/deep-research-pack/src/client/StartCard.tsx)（L230-260）构造 `recentRuns` 时仅订阅 `useSessions`，从未读取 `useWorkspaces().archivedSessionIds` 进行过滤；
- 点击已归档会话调用 `openSession(item.sessionId)` 后，上游 `UiWorkspaceService.watchNavigation()`（`vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts` L413/L484）的 `clearArchivedCurrent()` 检测到当前会话在 `archivedSessionIds` 中，立即执行 `clearMain()` 强制清空主视图，导致无工作区死屏与引用释放异常。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（所有消费 `useSessions` 展示可点击会话入口的客户端组件都须统一过滤 `archivedSessionIds`）

## 修法

待定（本轮不改代码）。`StartCard` 订阅 `useWorkspaces`（或注入 `archivedSessionIds`），在 `recentRuns` 计算中跳过已归档会话 ID。

## 修复判据

1. 归档任意最近研究会话后，`StartCard`「继续最近研究」立即移除该会话（或顺位补齐下一条未归档研究）。
2. 负控：未归档的进行中/已交付会话仍正常出现在「继续最近研究」且可正常打开。
3. 单元测试与真浏览器验证均通过，零 console error。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/StartCard.tsx",
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/cockpit/client/research-hub-panel.spec.mjs",
    "tests/cockpit/client/start-card.spec.mjs",
    "tests/cockpit/lib/events/research-projection.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-hub-panel.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-516：StartCard 与 ResearchHubPanel 将已归档会话视为可直开最近研究/Run 归属"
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
