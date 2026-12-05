---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-663：`ResearchHubPanel` 切工作区时保留旧目录可点击且在无主会话挂起时跳过 `openSession` 导致打开终稿超时失败

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`ResearchHubPanel` 存在两个与 `activeSessionId` / `mainMountedSessionId` 相关的 P1 生命周期缺陷：
1. **切工作区保留旧 Runs 列表导致串区打开**：在工作区 A 打开 Hub → Runs 后，在侧栏切换到工作区 B，新工作区的 `scanRunsCatalog` 尚未返回期间，UI 既不显示加载态也不清空旧 `catalog`，工作区 A 的档案卡仍可点击；点击 A 的无主归档卡会拿工作区 B 的 `activeSessionId` 去打开工作区 A 的路径；
2. **无 `mainView` 会话时跳过 `openSession` 导致打开终稿静默超时**：当当前没有挂载在 `mainView` 的会话（`mainMountedSessionId === null`，例如用户刚归档当前会话触发 `clearMain()`），而工作区还有其他会话供 `activeSessionId` 兜底时，点击无主归档卡的「查看归档终稿」不会调用 `openSession`，回到空白主区后 `openFinal` 等待目标会话挂载 600ms 超时失败，终稿永远打不开。

## 分诊与授权
- 严重级：P1 — 切工作区瞬态串区请求路径，且在无主会话场景下 Hub 打开无主归档终稿必败。
- 表面 / 边界：client（`ResearchHubPanel.tsx` + `RunsView.tsx` + `startup.ts`）/ ② 行为（组件异步竞态与会话激活）
- DSH 不变量：Identity, initial state & disposal（切换工作区/会话时旧数据必须立即失效）
- 触及面：none — Hub 目录切换复位与激活判据修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码逻辑必现（`ResearchHubPanel.tsx:200-226, 318-326` + `RunsView.tsx:154`）
边界：② 行为（`ResearchHubPanel` 状态流转）
1. **场景 A**：工作区 A 与工作区 B 均已注册；在 Hub → Runs 停留在工作区 A，切侧栏工作区到工作区 B（`scanRunsCatalog` 尚未完成前），界面仍显示 A 的卡片且无 loading；点击 A 的孤立档案卡即用 B 的 `activeSessionId` 打开 A 路径；
2. **场景 B**：工作区含历史会话 S1 与孤立 `drt_old/` 目录；归档当前主会话使 `mainMountedSessionId === null`（`activeSessionId` 落到 S1）；打开 Hub → Runs 点孤立卡「查看归档终稿」：`shouldActivateSession` 为 `false`，不调 `openSession(S1)`，`openResourceWhenMounted` 600ms 后报错超时，终稿不打开。

## 根因（假设 → 已证）
1. `ResearchHubPanel.tsx:200-226` 在 `activeSessionId` 变化重新扫描时调用 `setLoading(true)` 却未清空旧 `catalog`（`setCatalog({ runs: [], dirErrors: [] })`），而 `RunsView.tsx:154` 仅在 `loading && result.runs.length === 0` 时渲染加载态；
2. `ResearchHubPanel.tsx:321-323` 判断是否激活会话的条件为：
   ```ts
   const shouldActivateSession = ownerSessionId !== null
     || (mainMountedSessionId !== null && mainMountedSessionId !== targetSessionId)
   ```
   漏掉了 `mainMountedSessionId === null`（当前无主视图会话）的情况——此时虽然没有会话挂载，仍必须先 `openSession(targetSessionId)` 才能让 `sidebarRight` 挂载并打开终稿页签（`BUG-615` 遗漏分支）。

根因证据：`ResearchHubPanel.tsx:200-226, 318-326` + `RunsView.tsx:154` + `startup.ts:163-174`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（`BUG-615` 漏分支 + 跨工作区目录切换未复位旧结果）｜处置：类修（统一所有切 `activeSessionId` 异步扫描前清空旧列表，并统一 `shouldActivateSession = ownerSessionId !== null || mainMountedSessionId !== targetSessionId`）

## 修法
1. 在 `ResearchHubPanel.tsx:207` `setLoading(true)` 时同步清空旧目录 `setCatalog({ runs: [], dirErrors: [] })`（或为 `catalog` 绑定 `catalogSessionId`，不匹配即不渲染旧列表）；
2. 将 `ResearchHubPanel.tsx:321-322` 改为 `const shouldActivateSession = ownerSessionId !== null || mainMountedSessionId !== targetSessionId`（当 `mainMountedSessionId === null` 时同样调用 `openSession?.(targetSessionId)`）。

## 修复判据
1. 切换工作区时旧工作区的 `Runs` 卡片立即消失并展示加载中，绝不在扫描期间呈现上一工作区卡片；
2. 当 `mainMountedSessionId === null` 时点击无主归档卡「查看归档终稿」，必须触发 `openSession(targetSessionId)` 并成功打开终稿页签；
3. 负控：`mainMountedSessionId === targetSessionId` 且 `ownerSessionId === null` 时不重复无谓重开同一会话。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchHubPanel.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-663\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "切工作区期间残留旧目录卡片且 mainMountedSessionId === null 时跳过 openSession"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-663\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
