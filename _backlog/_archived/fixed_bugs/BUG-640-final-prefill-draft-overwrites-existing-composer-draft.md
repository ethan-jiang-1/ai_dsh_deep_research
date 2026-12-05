---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-640：`ResearchFinalTab` 的 `prefillDraft` 在二次点击或后续回合直接 `setDraft` 整段清空用户已有输入框草稿

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `ResearchFinalTab` 精读台（`FinalFollowupFooter`）点击「填入草稿」时，如果用户主对话输入框里原本已经有未发送草稿：
1. 首次点击（`prefilledCopy === null`）通常走 `inputActions.insertText(copyText, span)` 追加到用户草稿后，并记录 `setPrefilledCopy(copyText)`；但若 `insertText` 返回 `false`，兜底分支直接调用 `inputActions.setDraft(copyText)` 覆盖整框。
2. 二次点击任意「填入草稿」按钮（例如换选另一条优先项，或者用户在第一轮发送消息并重新输入新草稿后于同个终稿页签再次点击「填入草稿」）时，`prefilledCopy` 依然非 `null`（且从未在消息发送或用户手改草稿时清除），`prefillDraft` 直接执行 `inputActions.setDraft(copyText)`（`vendor/dsh` 内执行 `$getRoot().clear()` + 替换整框），**静默抹除用户正在编写的全部已有草稿文本**。

## 分诊与授权
- 严重级：P1 — 主交互输入区静默丢失用户已编辑草稿，且在后续轮次因 `prefilledCopy` 陈旧状态持续复现
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx`（99, 342–353 行） / 真实 Chromium 客户端交互边界
- DSH 不变量：fail-loud / 用户草稿非破壊性（不得因陈旧局部组件状态覆盖宿主编辑器全文）
- 触及面：none — 客户端预填逻辑缺陷
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 会话打开已交付终稿页签，先在对话输入框输入用户草稿，连续点击两条不同「填入草稿」按钮。
边界：`client` / `ResearchFinalTab` 真浏览器边界 —
1. 在主输入框输入 `USER_IMPORTANT_DRAFT_DO_NOT_LOSE `；
2. 首次点击 `FinalFollowupFooter` 第 1 条「填入草稿」：`insertText` 追加成功，框内保留 `USER_IMPORTANT_DRAFT_DO_NOT_LOSE 请围绕以下下一版优先项...`；
3. 点击第 2 条「填入草稿」：因 `prefilledCopy !== null`，调用 `inputActions.setDraft(copyText)`，输出变为仅含第 2 条文本，`USER_IMPORTANT_DRAFT_DO_NOT_LOSE ` 被静默清空（按 `Meta+z`/`Ctrl+z` 撤销后可恢复原草稿，证实发生了整框清空重写）。

实测输出（`runtime/smoke-workspace/exp-s2/verify-prefill-undo.mjs`）：
```text
Initial draft: USER_IMPORTANT_DRAFT_DO_NOT_LOSE 
After 1st prefill: USER_IMPORTANT_DRAFT_DO_NOT_LOSE 请围绕以下下一版优先项补充研究并更新报告：补充超百张证据卡工作区在浏览器端的内存与加载延迟实测基准，收口 C5 边界
After 2nd prefill: 请围绕以下下一版优先项补充研究并更新报告：在真实 profile 中验证叠加 schedule-bundle 执行跨时区周期研究追踪的稳定性，核实 C6
After Undo (Meta+z / Ctrl+z): USER_IMPORTANT_DRAFT_DO_NOT_LOSE 
```

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/client/ResearchFinalTab.tsx:99,342-353` 使用组件局部 state `prefilledCopy !== null` 决定是否调用 `inputActions.setDraft(copyText)`，既假设「整框等于上次预填副本」，又从未在消息发送或用户手改草稿时重置 `prefilledCopy`；而 `vendor/dsh/packages/client/ui-conversation/src/client/input/editor/runtime.ts:187-194` 的 `setDraft` 会执行 `$getRoot().clear()` 清空全部内容。当用户框内本来就有文本、或后续回合重新起草后点击「填入草稿」，整框草稿会被无条件抹除。

## 牵出的失败类
- 同机制第 1 次｜处置：排查同仓其他 `setDraft` / `insertText` 预填点（`StartCard`、`ResearchGraphTab`、`LensesView` 等）是否存在同构覆盖问题。

## 修法

新增 `research-final/prefill.ts`：`prefillActionOf` 三态决策（空框或整框恰等于上次预填 → replace；同一条再点 → skip；其余 → append）+ `useDraftPrefill` 执行器；页签体经 Session 标准 props 的 `useInput` 读当前草稿，读不到一律只追加，插入失败不再回退 `setDraft`。


## 修复判据

- 空框点击 → 整框替换；框内有用户草稿 → 只在光标处追加，用户前文不丢；框内恰为上次预填 → 换另一条可整框替换（无缝切换）；同一条再点 → 幂等跳过；读不到草稿 → 只追加。
- 负控：插入失败（草稿已改/提交锁）时**零写入**，不得调用 `setDraft`。
- 守卫 = `tests/cockpit/client/research-final/prefill.spec.mjs`（决策表 + 页签接线）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchFinalTab.tsx",
    "packages/deep-research-pack/src/client/research-final/prefill.ts",
    "tests/cockpit/client/research-final/prefill.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-640\" tests/cockpit/client/research-final/prefill.spec.mjs",
    "exit": 1,
    "output": "终稿页签必须走共享的预填执行器（operator: 'match'）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-640\" tests/cockpit/client/research-final/prefill.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-final/prefill.spec.mjs"
  }
}
```
