---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-675：同回合写入 `protocol.json` 或 `review.md` 失败后污染里程碑去重表，导致随后重试成功也永不显示里程碑

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在研究对话的同一回合内，如果 Lead 首次 `write`/`edit` 写入 `drt_<slug>/protocol.json` 或 `drt_<slug>/review.md` 失败（例如沙箱拒绝或参数错误返回 `tool/result` `isError: true`），随后 Lead 在同一回合重试写入同一路径并成功，`ResearchMilestoneCard` 依然不渲染该协议/审查里程碑卡片。

## 分诊与授权
- 严重级：P1 — 关键研究节点（协议定稿 / Critic 审查）在工具写错重试成功后，对话流里程碑卡片彻底丢失。
- 表面 / 边界：client（`research-turn.ts`）/ ② 行为（`ConversationNodeDefinition` 状态折叠）
- DSH 不变量：model-visible ⟺ logged / fail-loud（失败记录不得遮蔽后续真实成功的工具调用）
- 触及面：none — 局部回合里程碑去重谓词修复
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05-round2 — 同批卡：BUG-657…679；批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 复现
复现状态：稳定 — 源码折叠状态机必现（`packages/deep-research-pack/src/client/research-turn.ts:57-65, 132-160`）
边界：② 行为（`researchTurnDefinition.update`）
1. 构造同一回合事件序列：`tool/call`（`c1`, `write`, `drt_x/protocol.json`）→ `tool/result`（`callId: "c1"`, `isError: true`）→ `tool/call`（`c2`, `write`, `drt_x/protocol.json`）→ `tool/result`（`callId: "c2"`, `isError: false`）；
2. `c1` 失败时，`c1` 被加入 `failedCallIds`，`visibleMilestonesOf` 将其过滤，但 `c1` 对应的 `TrackedMilestone` 仍留在 `tracked` 中；
3. `c2` 到达时，`addTrackedMilestone` 第 61 行检查 `tracked.some((item) => item.milestone.kind === next.milestone.kind && item.milestone.path === next.milestone.path)` 返回 `true`（未排除已失败的 `callId`），于是直接返回旧 `prevTracked`，永久丢弃 `c2`。

## 根因（假设 → 已证）
`packages/deep-research-pack/src/client/research-turn.ts:57-65` 的 `addTrackedMilestone` 按 `(kind, path)` 去重时，没有把 `failedCallIds` 传进去过滤或更新：失败的尝试 `c1` 依然占据着 `tracked` 中的 `(kind, path)` 槽位，导致同回合后续成功的重试 `c2` 被误判为重复而丢弃。

根因证据：`packages/deep-research-pack/src/client/research-turn.ts:57-65, 132-160`。
DSH 不变量：不适用。

## 牵出的失败类
- 同机制第 2 次（承接 `BUG-621` `research-turn` 失败写过滤修复的遗漏分支）｜处置：类修（去重仅针对尚未失败的条目；失败条目的 `(kind, path)` 允许同回合后续新 `callId` 取代）

## 修法
在 `research-turn.ts` 中向 `addTrackedMilestone` 传入 `failedCallIds`（或收到失败 `tool/result` 时同时从 `tracked` 移除已失败的 `callId`），仅当存在未失败的同 `(kind, path)` 项时才跳过重复追加。

## 修复判据
1. 同回合先 `write protocol.json` / `review.md` 失败（`isError: true`），再重试同一路径成功时，`milestones` 正确产出且包含重试后的里程碑；
2. 同回合两次均未失败的重复写入仍正常去重为 1 条；
3. 负控：未修复前失败后重试同一路径产出 `milestones.length === 0`。

## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-round2-23-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-round2-23-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-turn.ts",
    "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-675\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 1,
    "output": "protocol.json 失败后同回合重试成功里程碑数量 0 !== 1"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-675\" tests/cockpit/shared/research-bugs-657-679.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/shared/research-bugs-657-679.spec.mjs"
  }
}
```
