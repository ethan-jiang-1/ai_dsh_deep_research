---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-661：`RunsView` 把同 slug 活会话的 `hitl_pending` 徽章与「进入研究会话」覆盖到 `archive/` 与 `_abandoned/` 历史档案卡上

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在全局「研究工作台 → Runs」中，若磁盘上的 `archive/drt_<slug>` 或 `_abandoned/drt_<slug>` 档案与某个未归档会话的 `researchRun` 投影恰好共享同一 `<slug>`（例如在 HITL1/HITL2 阶段被移入 `_abandoned/`，或同 slug 重新立项），已归档/已废弃的研究档案卡会丢失其「已归档 / 已废弃」状态标签，被错标成琥珀色「立项待拍板 / 终稿待审阅」，且主按钮从「打开终稿」错降级为「进入研究会话」。

## 分诊与授权
- 严重级：P1 — 废弃/归档档案误展示成「待拍板」并引导进入新会话，误导管理者对研究真实状态的判断。
- 表面 / 边界：client（`RunsView.tsx` + `ResearchHubPanel.tsx`）/ ② 行为（投影关联与展示折算）
- DSH 不变量：One value states one fact（`archive/`/`_abandoned/` 操作桶状态与 `hitl_pending` 活会话投影不可混盖）
- 触及面：none — Runs 视图匹配展示逻辑收窄
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码逻辑必现（`ResearchHubPanel.tsx:228-241` + `RunsView.tsx:172-186, 220-249`）
边界：② 行为（`RunsView` 卡片渲染）
1. 在工作区有 `_abandoned/drt_topic-x/` 或 `archive/drt_topic-x/` 目录；同时工作区存在未归档会话，其 `researchRun` 投影为 `{ slug: 'topic-x', phase: 'hitl_pending', hitlKind: 'hitl1' }`（例如原会话停在 HITL1 时被放弃移桶，或同 slug 重跑）；
2. 打开「研究工作台 → Runs」；
3. 该 `_abandoned/` 或 `archive/` 卡片上 `isHitlPending` 成立，原本的「已废弃 / 已归档」徽章被覆盖为「立项待拍板」，并渲染主按钮「进入研究会话」。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/ResearchHubPanel.tsx:228-241` 对 `catalog.runs` 中三位置的每条档案都按 `slug` 调用 `resolveRunSessionMatch`，未区分 `run.location === 'active'` 与 `archive`/`abandoned`。
随后 `packages/deep-research-pack/src/client/research-hub/RunsView.tsx:176-186` 计算：
```ts
const isActiveRun = run.status === 'in_progress'
const isHitlPending = matchedProj?.phase === 'hitl_pending'
const preferEnterSession = isActiveRun || isHitlPending || matchedProj?.phase === 'running'
```
`isHitlPending` 与 `preferEnterSession` 均未约束 `run.location === 'active'`（且 `archive/` 目录本身已交付归档，`_abandoned/` 目录已明确废弃），导致活会话投影直接覆写历史桶档案的状态标签与主操作按钮。

根因证据：`ResearchHubPanel.tsx:228-241` + `RunsView.tsx:176-186, 220-249`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（类似 `BUG-540` 归档目录状态错标）｜处置：类修（`RunsView` 中活会话态徽章与主按钮提升仅适用于 `run.location === 'active'`，并排查同文件对 `archive`/`abandoned` 与活投影的混用）

## 修法
在 `RunsView.tsx` 中限定 `const isLiveLocation = run.location === 'active'`，仅当 `isLiveLocation` 为真时才采用 `matchedProj?.phase === 'hitl_pending'` 与 `matchedProj?.phase === 'running'` 提升徽章和「进入研究会话」主按钮；`archive` / `abandoned` 档案始终保留真实桶状态（`hubStatusArchived` / `hubStatusAbandoned`）并以查看终稿为优先。

## 修复判据
1. `archive/` 与 `_abandoned/` 档案即使在会话投影含同 `slug` 且 `phase: 'hitl_pending' | 'running'` 时，仍固定显示「已归档 / 已废弃」标签且不升格「进入研究会话」为主钮；
2. 根目录 `active` 档案在 `hitl_pending` / `running` 时仍正常显示待拍板徽章与「进入研究会话」主钮；
3. 负控：未限定 `run.location === 'active'` 时 `_abandoned` 卡错显待拍板。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-hub/RunsView.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-661\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "archive/ 与 _abandoned/ 卡片被同 slug 活会话覆写为立项待拍板并升格进入研究会话"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-661\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
