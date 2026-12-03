---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-520：「整理旧对话」一键无确认批量归档全部 7 天前对话，无数量预告、无防重入且连已置顶对话一并吞掉

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — 整理旧对话排除 pinned 会话、加 SidebarSweepConfirmModal 数量预览确认、sweeping 锁、当前会话安全落点与部分失败汇总，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状

展开左侧栏「其他对话」后，右侧显示「整理旧对话」按钮（`data-testid="research-sidebar-sweep-other"`）。该按钮存在四处高风险交互缺陷：

1. **零确认、零数量预告的一键批量破坏**：按钮仅写「整理旧对话」，不展示即将归档多少条会话，点击后不弹确认框即立刻循环归档全部 ≥7 天前的「其他对话」（实机上一次误点就会瞬间归档数十条对话，叠加 BUG-515 无撤销无恢复入口，用户直接丢失整批会话可见性）。
2. **已置顶（pinned）的旧对话也被一并归档**：`staleOtherIds` 的计算未排除用户明确置顶的会话，超过 7 天的已置顶对话会被「整理旧对话」静默扫走。
3. **无执行中禁用态 / 防重入**：`sweepStaleOther` 顺序 `await` 逐条调用 `archiveSession`，期间按钮既不置 `disabled` 也无进度/加载反馈，用户连点两次会并发启动多轮重复归档循环。
4. **部分失败时吞掉后续错误细节**：循环中捕获全部失败后只 `throw new Error(failed[0])`，不告知成功几条、失败几条，且落入不可关闭的 `noticeBar`。

## 分诊与授权

- 严重级：P1 — 单次误点即可不可逆地批量清空数十条对话（含用户主动置顶的会话），无确认、无撤销、无防重入。
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx`、`packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts` / pack lib + client
- DSH 不变量：fail-loud — 批量破坏操作无影响范围预告、无执行态、部分失败信息被截断
- 触及面：pack 公共行为 — 「其他对话」批量清理交互
- 授权：已获用户批修与自主落盘授权（2026-12-04，含 P0/触面推荐方案确认）
- 批：[2026-12-04-sidebar-cockpit-bug-batch](../settled_issues/2026-12-04-sidebar-cockpit-bug-batch.md)

## 复现

复现状态：稳定 — 2026-12-04 在实机通道 `http://127.0.0.1:3083` 核验 DOM 按钮与对应源码路径
边界：pack lib + client

1. 在实机界面展开左侧栏「其他对话」，可见 `button[data-testid="research-sidebar-sweep-other"]` 仅显示文本「整理旧对话」（无数量、无确认）。
2. 核对 [sidebar-partition.ts](../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts)（L152-158）：`staleOtherIds` 遍历所有 `other` 项，仅检查 `nowMs - ts >= staleThresholdMs`，未检查 `isPinned(item)`。
3. 核对 [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L221-231, L432-436）：`onClick={sweepStaleOther}` 无确认弹窗、无 `sweeping` 禁用态、无结果回执。

## 根因（假设 → 已证）

已证：
- [sidebar-partition.ts](../../../packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts)（L154-157）漏掉了 `if (isPinned(item)) continue` 保护；
- [ResearchSidebarBrowser.tsx](../../../packages/deep-research-pack/src/client/ResearchSidebarBrowser.tsx)（L221-231, L432-436）将多条破坏性归档直接挂在无确认、无 loading 锁的普通按钮上。

## 牵出的失败类

- 同机制第 1 次｜处置：类修（所有批量归档/删除类动作须遵循：排除 pinned 保护项 + 明确数量确认 + 在途禁用防重入 + 完成/部分失败汇总反馈）

## 修法

待定（本轮不改代码）。① `sidebar-partition.ts` 计算 `staleOtherIds` 时排除已置顶会话；② 点击「整理旧对话」弹出原生 `Modal` 展示待归档数量并要求确认；③ 执行期间禁用按钮防重入，结束后展示成功/失败汇总（并配合 BUG-515 提供恢复路径）。

## 修复判据

1. `partitionSidebarSessions` 对超过 7 天但 `pinned: true`（或在 `pinnedIds` 中）的 `other` 会话绝不纳入 `staleOtherIds`。
2. 点击「整理旧对话」先弹出确认（含准确条数），取消时零归档；确认执行期间按钮禁用不可重入；部分失败时明确展示成功与失败条数。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/sidebar-partition.ts",
    "packages/deep-research-pack/src/client/SidebarRowMenu.tsx",
    "packages/deep-research-pack/src/client/useSidebarSessionActions.ts",
    "packages/deep-research-pack/src/client/locales/zh-cockpit.ts",
    "packages/deep-research-pack/src/client/locales/en-cockpit.ts",
    "tests/cockpit/client/research-sidebar.spec.mjs",
    "tests/cockpit/lib/workspace/sidebar-partition.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-reporter=spec tests/cockpit/client/research-sidebar.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-520：pinned 旧对话被列入 staleOtherIds 且点击整理零确认直接并发归档"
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
