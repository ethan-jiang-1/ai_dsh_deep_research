---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-803：`health.ts` 在无显式 `.error` 的中断 `turn/end` 后清空 `lastTurnError`/`stalled`，且 `research-turn.ts` 漏认 DSH v4 `tool/result` 失败并在 `apply_patch` 删除时误发里程碑

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-run-projection-v4-wire-and-attribution](../../../notes/implemented/bug-fix/2026-12-13-run-projection-v4-wire-and-attribution.md)）

## 症状
回合健康判据与对话流 Turn 里程碑投影对 DSH 运行态边界有两处同批失真：
1. **`runHealthOf` 在无嵌字 `.error` 的中断 `turn/end` 后把错误清空（`packages/deep-research-pack/src/lib/run/health.ts` L65–L78、L113–L118）**：当回合内发生 `llm/retry` 失败（记下 `lastTurnError`），随后以 `{ type: 'turn/end', data: { turn: 1, reason: { type: 'interrupted' } } }`（无 `reason.error`/`reason.failure`）收尾时，`failureOf` 返回 `null`；L114–L117 的 `if (failure === null) lastTurnError = null` 把原本未解决的 retry 失败彻底抹除，并令 `turnOpen = false`，停摆检测返回 `{ lastTurnError: null, stalled: false }`；
2. **`researchTurnDefinition` 漏读 DSH v4 工具失败回执且把 `apply_patch` 删除当建成里程碑（`packages/deep-research-pack/src/client/research-status/research-turn.ts` L75–L96、L143–L158）**：
   - `toolResultOutcomeOf` 仅读顶层 `data.callId` / `message.source.callId` 与 `data.isError` / `block.isError`，完全忽略 DSH v4 标准 `message.toolCallId` 与 `message.isError === true`——导致写 `protocol.json` / `review.md` 的失败工具回执无法撤回里程碑；
   - `tool/call` 分支复用返回增删改全集的 `toolWritePathsOf`，导致 `apply_patch` 执行 `*** Delete File: drt_demo/protocol.json` 时反而在 Turn 卡片点亮「`protocol` 里程碑」。

## 分诊与授权
- 严重级：P1 — retry 失败接中断终止的停摆现场失声，且失败写盘或删除 `protocol.json` / `review.md` 反而在 Turn 尾长期挂着虚假里程碑
- 表面 / 边界：pack lib (`lib/run/health.ts`) + client (`client/research-status/research-turn.ts`) / 纯投影状态折叠边界（`node --import tsx/esm`）
- DSH 不变量：verify the world & wire parity（按 DSH v4 真实事件形状 `message.toolCallId`/`message.isError` 与 patch 操作类型区分成功写与删除）
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W8 — 批 Note：[2026-12-13-run-projection-v4-wire-and-attribution](../../../notes/implemented/bug-fix/2026-12-13-run-projection-v4-wire-and-attribution.md)

## 复现
复现状态：稳定 — `runHealthOf` 清空错误并报 `stalled: false`；`researchTurnDefinition` 面对 DSH v4 `message.toolCallId + message.isError: true` 未撤回，面对 `*** Delete File: drt_demo/protocol.json` 照常发射 `protocol` 里程碑
边界：纯状态折叠函数边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { runHealthOf } from './packages/deep-research-pack/src/lib/run/health.ts';
import { researchTurnDefinition } from './packages/deep-research-pack/src/client/research-status/research-turn.ts';
const h = runHealthOf([
  { type: 'turn/start', seq: 0, time: 1000, data: { turn: 1 } },
  { type: 'llm/retry', seq: 1, time: 2000, data: { failure: { message: '429 rate limit' } } },
  { type: 'turn/end', seq: 2, time: 3000, data: { turn: 1, reason: { type: 'interrupted' } } },
], { now: 3000 + 45 * 60_000 });
let st = researchTurnDefinition.start({}, { id: '1', role: 'start', event: { type: 'turn/start', seq: 0, time: 100, data: { turn: 1 } } });
st = researchTurnDefinition.update({ state: st, turn: {} }, { id: '1', role: 'update', event: { type: 'tool/call', seq: 1, time: 101, data: { turn: 1, callId: 'c1', name: 'write', arguments: '{\"path\":\"drt_demo/protocol.json\",\"content\":\"{}\"}' } } });
st = researchTurnDefinition.update({ state: st, turn: {} }, { id: '1', role: 'update', event: { type: 'tool/result', seq: 2, time: 102, data: { turn: 1, message: { toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'Permission denied' }] } } } });
let stDel = researchTurnDefinition.start({}, { id: '2', role: 'start', event: { type: 'turn/start', seq: 10, time: 200, data: { turn: 2 } } });
stDel = researchTurnDefinition.update({ state: stDel, turn: {} }, { id: '2', role: 'update', event: { type: 'tool/call', seq: 11, time: 201, data: { turn: 2, callId: 'c2', name: 'apply_patch', arguments: JSON.stringify({ input: '*** Begin Patch\n*** Delete File: drt_demo/protocol.json\n*** End Patch' }) } } });
console.log({ h, v4FailedMilestones: st.milestones, deleteMilestones: stDel.milestones });
"
```

实测输出：
- `h`: `{ lastActivityAt: 3000, lastTurnError: null, quietMs: 2700000, stalled: false }`；
- `v4FailedMilestones`: `[ { kind: 'protocol', path: 'drt_demo/protocol.json', seq: 1 } ]`；
- `deleteMilestones`: `[ { kind: 'protocol', path: 'drt_demo/protocol.json', seq: 11 } ]`。

## 根因（假设 → 已证）
已证：1）`health.ts` L114–L117 假设所有无 `reason.error` 的 `turn/end` 都是「已恢复正常收口」，未识别 `reason.type`/`reason.kind` 为 `'interrupted'` / `'aborted'` / `'cancelled'` 等非成功结束；2）`research-turn.ts` 的 `toolResultOutcomeOf` 未像 `health.ts` L45 与 `research-projection.ts` L116 一样读取 `message.toolCallId` 与 `message.isError`；同时在 `apply_patch` 识别里直接用全量路径表 `toolWritePathsOf`，未借助 `extractApplyPatchOps` 过滤 `op.kind === 'delete'`。

根因证据：`packages/deep-research-pack/src/lib/run/health.ts` L65–L78 & L113–L118、`packages/deep-research-pack/src/client/research-status/research-turn.ts` L75–L96 & L143–L158，及上方复现输出。
DSH 不变量：wire 解码必须对齐 DSH v4 规范字段，失败与删除均不可伪装成里程碑达成或健康完结。

## 牵出的失败类
- 同机制第 2 次（继 `BUG-774` 把 `apply_patch` 接入 `WRITE_TOOLS` 后暴露删除 op 混作写里程碑与 v4 字段漏对齐）｜处置：类修（在 `health.ts` 区分成功 `turn/end` 与中断 `turn/end`；在 `research-turn.ts` 对齐 `message.toolCallId`/`message.isError` 并剔除 `apply_patch` delete）

## 修法
1. 在 `health.ts` 解析 `turn/end.data.reason` 的中断/取消态（如 `reason.type === 'interrupted'` 或 `reason.kind === 'interrupted' | 'aborted'` 且无成功回复时，保留前一错误或标记中断错误而不清空 `lastTurnError`）；
2. 在 `research-turn.ts` 的 `toolResultOutcomeOf` 增加 `message.toolCallId`（回落顺序：`data.callId` / `message.toolCallId` / `message.source.callId` / `block.toolCallId`）与 `message.isError === true` 判定；
3. 对 `apply_patch` 改用 `extractApplyPatchOps`，过滤掉 `op.kind === 'delete'` 的原路径（保留 `add`/`update` 及 `moveTo` 目标）。

## 修复判据
- 报告例：`llm/retry` 失败后跟 `turn/end { reason: { type: 'interrupted' } }` 超过 `stallMs` 仍保留失败语义并可被标为停摆；DSH v4 `message: { toolCallId, isError: true }` 准确撤回对应里程碑；`apply_patch` 删除 `protocol.json` / `review.md` 不发出里程碑；
- 邻接变体：`apply_patch` 同时 `Move to: drt_demo/protocol.json` 且成功时正常记录目标里程碑，失败时撤回；
- 负控/互补态：`llm/retry` 后出现正常 `turn/end`（如 `stop`/`complete`）仍清除旧 retry 错误；成功 `write`/`apply_patch`（`add`/`update`）`protocol.json`/`review.md` 正常展示里程碑。

## 修复关联
修复已进树（W8 批）：`health` 区分 interrupted/aborted 收口，`research-turn` 认 v4 `message.toolCallId`/`isError` 并过滤 `apply_patch` delete。去向：implemented — 批 Note [2026-12-13-run-projection-v4-wire-and-attribution](../../../notes/implemented/bug-fix/2026-12-13-run-projection-v4-wire-and-attribution.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/lib/run/health.ts", "packages/deep-research-pack/src/client/research-status/research-turn.ts", "tests/cockpit/lib/run/health.spec.ts", "tests/cockpit/client/research-turn.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/run/health.spec.ts tests/cockpit/client/research-turn.spec.ts -t 'BUG-803'（注入旧成功收口与旧字段读取）", "exit": 1 },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/cockpit/lib/run/health.spec.ts tests/cockpit/client/research-turn.spec.ts -t 'BUG-803'", "exit": 0 },
  "guard": { "path": "tests/cockpit/lib/run/health.spec.ts" }
}
```
