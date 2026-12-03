---
status: 已修
severity: P0
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-515：左侧栏归档交互全链路缺陷——无撤销/恢复入口、归档在途会话无停活确认、归档当前会话陷死空屏并报释放异常

> 严重级别：P0｜发现：2026-12-04｜状态：已修 — 补全归档 6s 撤销 Toast、已归档恢复抽屉、active 停止确认、折叠态 Portal 挂载与归档当前会话工作区空白首屏落点，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

在新的左侧栏参谋台（`ResearchSidebarBrowser` + `SidebarRowMenu`）对会话执行「归档」时，整条端到端交互存在四重联动缺陷（已在实机 `http://127.0.0.1:3083` 真浏览器复现）：

1. **静默不可逆、无撤销与无找回入口**：点击行菜单「归档」后，会话直接从列表消失，**无任何 Toast 提示、无「撤销」按钮**（`hasAnyUndoToast: false`），且整个新 UI 没有任何「已归档会话」筛选或还原入口（「方法与归档」Hub 仅扫描工作区 `drt_*` 目录，不列 DSH 已归档会话）。即便通过快捷键 `Alt+Meta+A` 触发上游 `ui-workspace` 归档，其 Toast 里的「筛选已归档会话」按钮点击后也是死钮（`archived session visible in sidebar: 0`），因为 `ResearchSidebarBrowser` 未消费 `ui-workspace` 的 `archivedFilter` 状态。
2. **归档当前正在打开的会话后主区陷入死空屏并抛控制台异常**：打开任意会话（如 `头部 GPU 显卡游戏选购对比`）后，从左侧栏菜单点「归档」，主区直接退回不可输入的「选择工作区 / 选择一个工作区开始」死状态（`deadNoWorkspaceScreen: true`、`hasStartCard: false`、输入框禁用），且浏览器 console 抛错：`Sidebar Session opening failed: Error: Session reference "session-71b2cce3-..." is released`（源自 `SidebarSessionViews.prune` → `ClientSessionReference.release`）。用户无法直接继续提问，必须手动再点「新研究」或重选工作区。
3. **归档存在运行中回合/子代理的会话缺少原生「停止并归档」确认弹窗**：上游 `ui-workspace`（`vendor/dsh/packages/client/ui-workspace/src/client/index.ts:199-223`）捕获 `activeSessionRefusal(reason)` 并弹出 `SessionArchiveConfirmDialog` 供用户确认停止活跃工作并归档；新侧栏直接调用底层 `uiWorkspace.archiveSession(sessionId)`（不传 `stopActivity`），报错后只把原始英文错误文本塞进不可关闭的 `noticeBar`，用户无法在 UI 里完成「停止并归档」。
4. **（历史复现记录 / 已在工作区未提交改动缓解）**：在 commit `ec8e8462` 上，`.rowActions` 仅在 `:hover` / `:focus-within` 显示，导致鼠标点击 portaled `<Menu>` 任意项（含「归档」）在 `mousedown` 瞬间因 `:focus-within` 脱落而把菜单瞬移到视口左上角 `(12, 12)`、本次点击完全落空。当前工作区未提交的 CSS `:has([aria-expanded='true'])` 补丁已缓解鼠标点击瞬移，但上述 1–3 在当前实机热载版本上仍 100% 复现。

## 分诊与授权

- 严重级：P0 — 归档是侧栏核心管理动作，当前会导致会话永久从 GUI 失踪、主区陷死空屏并抛 console error，且运行中课题无法确认归档。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`、`packages/deep-research-pack/src/client/research-sidebar-wiring.ts` / client + 浏览器
- DSH 不变量：fail-loud — 归档无回执/撤销、快捷键 Toast 按钮静默失效、归档当前会话产生未处理引用释放报错
- 触及面：pack 公共行为 — 新侧栏归档与恢复闭环
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083`（Chromium 1440×900，zh-CN）端到端复现
边界：client + 浏览器

1. 打开 `http://127.0.0.1:3083/?token=<token>`，点击左侧栏「进行中」的 `头部 GPU 显卡游戏选购对比` 进入会话。
2. 悬停该行点击 `…` → 点击「归档」：
   - 观测结果：行消失、无任何 Toast / 撤销按钮；主区退回「选择工作区 / 选择一个工作区开始」（无 StartCard、无法输入）；console 输出 `Sidebar Session opening failed: Error: Session reference "..." is released`；全站无任何界面可查看或恢复该已归档会话。
3. 任意非空白会话下按 `Alt+Meta+A` 触发原生归档快捷键：
   - 观测结果：顶部弹出原生 Toast「会话已归档，可 撤销 或 筛选已归档会话」，点击「筛选已归档会话」无任何反应，侧栏仍不显示已归档会话。

## 根因（假设 → 已证）

已证：
1. [research-sidebar-wiring.ts](../../../packages/deep-research-pack/src/client/research-sidebar-wiring.ts) 直接调用底层 `uiWorkspaceActions.archiveSession(sessionId)`，绕开了 `vendor/dsh/packages/client/ui-workspace/src/client/index.ts`（L199-223）封装的 `notify({ kind: 'archived', sessionId })`（带撤销 Toast）与 `activeSessionRefusal` → `SessionArchiveConfirmDialog` 确认流。
2. [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx) 以 `priority: -1` 接管 `sidebar.workspaces` 后，仅单向剔除 `workspacesState.archivedSessionIds`，未提供已归档会话视图/恢复入口，也未接驳 `ui-workspace` 的 `archivedFilter` 视图状态。
3. `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts`（L368-371）在归档当前会话时调用 `clearMain()` 清空 `mainReference`，新侧栏未在归档当前会话后引导回到工作区空白「新研究」会话，导致主区裸露在无工作区选择态并触发右栏/会话视图释放竞态报错。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（待用户决定后统一设计侧栏归档闭环，联动 BUG-516 / BUG-520）
- 以 `priority: -1` 替换上游 `sidebar.workspaces` 时，仅复用低层 `uiWorkspace` service 而未对齐上游 `WorkspaceBrowser` 的完整交互闭环（Toast 撤销、运行中确认弹窗、已归档查看与还原、清空当前会话后的落点）。

## 修法

待定（本轮只建卡排查，不改代码）。方向参考：
- 归档后给出带「撤销」的可恢复反馈，并在侧栏或 Hub 提供「已归档对话」查看与还原入口；
- 归档当前打开会话时自动切回当前工作区的新研究会话（或下一合理落点），避免裸露「选择工作区」死空屏；
- 捕获 `WorkspaceArchiveError` 的活跃工作拒绝并提供「停止并归档」确认弹窗（传入 `{ stopActivity: true }`）。

## 修复判据

1. 真浏览器端到端点击行菜单「归档」后，立即出现可读的撤销反馈，点击「撤销」可将刚归档会话还原回原分组；且 UI 存在明确入口查看并还原历史已归档会话。
2. 归档当前正在查看的会话后，主区平滑落到可用工作区状态（不陷「选择一个工作区开始」死屏），且浏览器 console 零 `Session reference ... is released` 报错。
3. 归档有活跃回合/子代理的会话时弹出确认弹窗，确认后可停止并归档，取消后会话保持原状。
4. 通过 `Alt+Meta+A` 触发归档后的 Toast 按钮均真实有效，不出现死钮。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "packages/deep-research-pack/src/client/useSidebarSessionActions.ts",
    "packages/deep-research-pack/src/client/SidebarBrowserSections.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx",
    "packages/deep-research-pack/src/client/ResearchSidebarBrowser.module.css",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "packages/deep-research-pack/src/client/research-sidebar-wiring.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/cockpit/lib/workspace/sidebar-partition.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-515：旧实现缺 archiveConfirm / archiveToast / archived drawer / onArchivedCurrent，且 live Console 报 Session reference is released"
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
