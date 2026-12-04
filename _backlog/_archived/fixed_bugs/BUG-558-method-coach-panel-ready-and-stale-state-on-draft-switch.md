---
status: 已修
severity: P1
opened: 2026-12-04
closed: 2026-12-04
---

# BUG-558：`MethodCoachPanel` 无条件渲染「就绪」徽标且切换 `draftKey` 不重置 `coach`/`started` 状态

> 严重级别：P1｜发现：2026-12-04｜状态：已修 — MethodCoachPanel 随 sessionId/draftKey 重置状态并在 error/未加载时禁用就绪标，去向：implemented — 批 Note，审查：agent（2026-12-04）

## 症状
方法库右侧「方法编辑（`MethodCoachPanel`）」面板存在两处耦合状态缺陷：
1. 头部永远固定渲染 `{readyLabel}`（「就绪」），即便 `ensure()` 仍在连接中（`coach === null`）甚至 `ensure()` 已抛错（`error !== null`），界面仍同时显示「就绪」和「方法编辑暂不可用：…」；
2. 当外部 `draftKey` 切换（新建/编辑不同方法草稿）时，`MethodCoachPanel` 内 `useEffect` 只释放旧 `held` 引用而不清空 `coach` / `started` / `startBusy` 状态，导致新草稿继续沿用旧草稿的「已开始（`disabled`）」按钮状态（且在新 `ensure` 报错后仍显示旧状态）。

## 分诊与授权
- 严重级：P1（方法访谈区在连接失败与切草稿后误导性显示就绪并锁死「开始访谈」按钮）
- 表面 / 边界：`packages/deep-research-pack/src/client/method-library/coach.tsx`、`MethodLibraryView.tsx`
- DSH 不变量：面板就绪态必须真值对应当前 `coach !== null && error === null`，切换草稿上下文必须洁净复位瞬态
- 触及面：`packages/deep-research-pack/src/client/method-library/coach.tsx`
- 授权：待定（只建卡排查，不改代码）
- 批：none

## 复现
复现状态：稳定 — RTL 挂载 `MethodCoachPanel`（`r2-rtl-probe.mjs` P2）：
1. 传入悬空 Promise 的 `ensure`，首帧即见「就绪」；
2. 让 `draft-1` 的 `ensure` 成功并点击「开始访谈」（按钮变为禁用态「已开始」），再 `rerender` 传入新 `draftKey='draft-2'` 且 `ensure` 拒绝。

实测输出：
```json
{
  "hasReadyWhileLoading": true,
  "draft2ShowsBothReadyAndUnavailable": true,
  "draft2StartBtnText": "已开始",
  "draft2StartBtnDisabled": true
}
```

## 根因（假设 → 已证）
已证：`coach.tsx` 第 261 行无条件输出 `<span className={css.coachReady}>{readyLabel}</span>`；第 188–228 行 `useEffect([sessionId, draftKey, ...])` 清理时未将 `coach`、`started`、`startBusy`、`error` 复位于当前 `draftKey`。

## 牵出的失败类
子组件在未加 `key={draftKey}` 的场景下自身持有跨上下文生命周期状态（`coach`/`started`/`startBusy`），且只写清理不复位 UI 状态。

## 修法
待定（本轮只建卡排查，不改代码）。方向参考：按当前 `coach` / `error` / loading 三态条件渲染头部状态徽标；在 `draftKey`/`sessionId` 变更 effect 开头重置 `setCoach(null)`、`setStarted(false)`、`setStartBusy(false)`、`setError(null)`。

## 修复判据
1. RTL 覆盖加载中、报错、切换 `draftKey` 三态：loading 时不显示「就绪」，报错时不显示「就绪」，切入新 `draftKey` 后恢复可点击的「开始访谈」初始态。

## 修复落地（2026-12-04）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/method-library/coach.tsx",
    "tests/cockpit/client/method-library/coach-panel.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/coach-panel.spec.mjs",
    "exit": 1,
    "output": "not ok - BUG-558：切换 draftKey 保留旧 coach 且 error!=null 时仍渲染「就绪」徽标"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/method-library/coach-panel.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/method-library/coach-panel.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-04-cockpit-host-guards-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-04-cockpit-host-guards-full-bug-batch.md)
- 批总卡：[2026-12-04-cockpit-host-guards-full-bug-batch](../settled_issues/2026-12-04-cockpit-host-guards-full-bug-batch.md)
