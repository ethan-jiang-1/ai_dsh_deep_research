---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-674：同 bundle v2+ rerun 期间 `ResearchHeaderPill` 持续亮绿「报告已就绪」，且进入 v2 HITL2 时状态页也回闪旧「已交付」

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在已交付过 v1 的 `drt_<slug>` bundle 上发起 v2+ 扩研重跑（`question.md` 含 `> rerun: v2 · ...`）后：
1. 整个 v2 重跑进行期间，顶栏胶囊 `ResearchHeaderPill` 始终忽略 `question.md` 的 rerun 声明，继续展示绿色的「报告已就绪」（`dotState: 'done'`），点击直接打开陈旧的 v1 终稿而非研究状态；
2. 当 v2 重跑推进到 HITL2 审阅（`hitl2Pending === true`）时，`ResearchStatusTab` 因为 `useStatusFeed.ts:421` 仅在 `versionFace.state === 'rerun-in-progress'` 时抑制旧交付，`versionFace.state` 切为 `'pending-hitl2'` 后立即解除抑制，导致状态页也把 v1 交付当成当下已交付，亮出绿色 `status-delivered-badge`（「已交付」）和 `'done'` 活动点。

## 分诊与授权
- 严重级：P1 — v2+ rerun 期间状态胶囊与状态页把上一版 v1 交付误报为当前已交付绿灯，掩盖正在进行的扩研与待审 HITL2。
- 表面 / 边界：client（`ResearchHeaderPill.tsx` + `useStatusFeed.ts` + `run-version.ts` + `ResearchStatusTab.tsx`）/ ② 行为（`BUG-601` 漏面与状态覆盖）
- DSH 不变量：One value states one fact（rerun 未完成前不得沿用旧版交付态亮绿灯）
- 触及面：none — 客户端 rerun 交付屏蔽判据收口
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码逻辑必现（`ResearchHeaderPill.tsx:78-147` + `useStatusFeed.ts:405-421` + `run-version.ts:198-206` + `ResearchStatusTab.tsx:172-178`）
边界：② 行为（v1 已交付 bundle 上触发 v2 rerun）
1. 对已有 `deliverables/presented` 与 `delivered.json` 的 `drt_<slug>` 在 `question.md` 写入 `> rerun: v2 · evidence-expansion · ...`；
2. 重跑执行中观察 `ResearchHeaderPill`：未读 `question.md` rerun 版本，仍取到 v1 `deliveredPath` 并亮绿「报告已就绪」；
3. 重跑到达 HITL2（`hitl2Pending === true`）观察 `ResearchStatusTab`：`runVersionFaceOf` 第 198 行因 `hitlPending` 返回 `'pending-hitl2'`，第 421 行 `versionFace.state === 'rerun-in-progress'` 为 `false`，`delivery` 恢复为 v1 `rawDelivery`，状态页显示绿色「已交付」徽章与 `'done'` 活动点。

## 根因（假设 → 已证）
1. `ResearchHeaderPill.tsx:78-147` 没有对 `question.md` 解析 `rerunDeclarationOf` / `runVersionFaceOf` 检查「当前 rerun 版本是否已大于已交付版本」，直接把历史 `delivery` / `diskDelivered` 当成最终交付态；
2. `useStatusFeed.ts:421` 只判断 `versionFace.state === 'rerun-in-progress'`，而 `run-version.ts:198` 让 `hitlPending` 优先返回 `'pending-hitl2'`，覆盖了「本次 rerun 尚未交付（`!deliveredThisRerun`）」这一事实，导致 HITL2 期间漏放旧 `rawDelivery`。

根因证据：`ResearchHeaderPill.tsx:78-147` + `useStatusFeed.ts:405-421` + `run-version.ts:198-215` + `ResearchStatusTab.tsx:172-178, 321-326`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（`BUG-601` 漏修 `ResearchHeaderPill` 与 `pending-hitl2` 状态分支）｜处置：类修（统一消费「本轮 rerun 是否已达交付版本」单一布尔事实，而非依赖排他状态枚举 `'rerun-in-progress'`）

## 修法
1. 在 `run-version.ts`（或共享 helper）显式暴露 `deliveredForCurrentRound` / `rerunPendingDelivery`（`rerun !== null && (deliveredFinalVersion === null || rerun.version > deliveredFinalVersion)`）；
2. `useStatusFeed.ts` 与 `ResearchHeaderPill.tsx` 在未达当前 rerun 版本交付前统一抑制旧版 `rawDelivery` 的「当前已交付」绿标（包括推进期与 HITL2 待审期）。

## 修复判据
1. v1 已交付且 `question.md` 声明 `> rerun: v2` 时，v2 推进期与 HITL2 期间 `ResearchHeaderPill` 与 `ResearchStatusTab` 均不亮绿色「报告已就绪 / 已交付」（推进期显示进行中/待拍板，点击胶囊打开状态页）；
2. 当 v2 正式 `present final/v2.md` 后，胶囊与状态页恢复绿色已交付；
3. 负控：未修复前 `hitl2Pending === true` 时 `useStatusFeed` 的 `delivery` 回退为 v1 交付对象。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/run/run-version.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/ResearchHeaderPill.tsx",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-674\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "v2 rerun 期间 TypeError: isRerunPendingDelivery is not a function 且 HITL2 回闪已交付"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-674\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
