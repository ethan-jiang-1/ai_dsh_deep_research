---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-668：`FinalToolbar`「分屏看状态 / 过程」在已分屏态重复新开 `research-status` 覆盖终稿窗格（`BUG-655` 工具栏侧漏口）

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在「终稿」页签点击顶部工具栏右侧的「分屏看状态」后，`research-status` 在第二个分屏窗格打开。此时若用户再次点击终稿工具栏上的「过程 →」或「分屏看状态」，不会聚焦到已打开的 `research-status` 页签，而是在**终稿所在的第一个窗格内重复打开第二个「研究状态」页签**，直接遮盖/劫持用户正在阅读的终稿。

## 分诊与授权
- 严重级：P1 — 终稿主阅读工作流中点击「过程」/「分屏看状态」重复开页签并盖掉当前终稿视图。
- 表面 / 边界：client（`ResearchFinalTab.tsx` × `vendor/dsh` `ui-sidebar-right`）/ ② 行为（多窗格去重交互）
- DSH 不变量：plugins not loop changes（复用 `revealStatusTab` 跨窗格查重能力）
- 触及面：none — 局部回调改走跨窗格去重导航
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码必现（`ResearchFinalTab.tsx:466-467` + `vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-domain.ts:168-202` + `service.ts:429`）
边界：② 行为（`FinalToolbar` 分屏交互）
1. 在右栏窗格 1 打开终稿页签，点击工具栏「分屏看状态」，`research-status` 在窗格 2 打开；
2. 在窗格 1 的终稿工具栏再次点击「过程 →」或「分屏看状态」；
3. `ResearchFinalTab.tsx:466-467` 直接调用 `tab.tab.actions.openTab(RESEARCH_STATUS_TAB_KIND, ...)`；
4. 在 `ui-sidebar-right` 中，`tabActions.openTab` 固定传 `{ paneId: held.paneId }`（即窗格 1），而 `stores.ts` 仅在目标窗格内部去重（且已有 2 个 dock 窗格时 `service.ts:429` 强行把 `preferNewPane` 置为 `false`），结果在窗格 1 又开出一个重复的 `research-status` 覆盖终稿。

## 根因（假设 → 已证）
`BUG-655` 修复了 `rightbar-nav.ts:129-150` 的 `revealStatusTab`（先查 `sidebarRight.tabsIn(sessionId)` 跨全窗格去重并 `focus` 既有页签），但 `ResearchFinalTab.tsx:466-467` 的 `onOpenSplitStatus` 和 `onOpenProcess` 仍直接调用 `tab.tab.actions.openTab(...)`，绕过了跨窗格查重逻辑。

根因证据：`ResearchFinalTab.tsx:466-467` + `rightbar-nav.ts:129-150` + `vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-domain.ts:168-202` + `service.ts:429`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（`BUG-655` 漏修的同构调用点）｜处置：类修（检查全客户端所有直接调用 `openTab(RESEARCH_STATUS_TAB_KIND)` 处，统一走跨窗格查重逻辑）

## 修法
在 `ResearchFinalTab` 的 `onOpenProcess`（以及当兄弟窗格已存在 `research-status` 时的 `onOpenSplitStatus`）中复用 `revealStatusTab` / 跨窗格查重（或由 `index.ts` 注入 `openStatus`）：若本会话任一窗格已有 `research-status`，直接 `focus` 它，仅在确实不存在时才按 `preferNewPane` 新开。

## 修复判据
1. 窗格 1 终稿 + 窗格 2 已开「研究状态」时，点击窗格 1 的「过程 →」或「分屏看状态」，仅聚焦窗格 2 的「研究状态」，窗格 1 仍保持终稿且不产生第二个状态页签；
2. 当全右栏尚无「研究状态」时，点击「分屏看状态」仍正常在分屏新开；
3. 负控：直接调 `tabActions.openTab` 在 2 窗格下会在窗格 1 重复开第二个状态页签。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/startup.ts",
    "packages/deep-research-pack/src/client/rightbar-nav.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-668\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "Expected { preferNewPane: true } vs undefined / direct tab.actions.openTab overwrites pane 1"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-668\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
