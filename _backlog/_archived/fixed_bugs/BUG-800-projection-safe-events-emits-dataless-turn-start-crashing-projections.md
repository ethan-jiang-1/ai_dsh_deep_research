---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-800：`buildProjectionSafeEvents` 合成缺少 `data.turn` 的 `turn/start` 与缺 `messageSeqs` 的 `session/title`，导致下游投影崩塌并破坏 V4 会话格式

> 严重级别：P1｜发现：2026-12-13｜状态：已修（2026-12-13；用户 2026-12-13 直派系统性修复；去向：implemented — 批 Note [2026-12-13-v4-session-event-shape](../../../notes/implemented/bug-fix/2026-12-13-v4-session-event-shape.md)）

## 症状
在 `packages/deep-research-pack/src/session-log-fallback.ts`（L280–L289）中，当冷恢复回退日志不含真实 `turn/start` 且需补发标题时，`buildProjectionSafeEvents` 合成了三条事件：
- `push('turn/start', lastPromptTime)` —— **`data` 字段完全缺失（`undefined`）**；
- `push('turn/end', lastPromptTime)` —— `data` 缺失；
- `push('session/title', lastPromptTime, { title, source: { kind: 'fallback' } })` —— **缺少必需字段 `messageSeqs`** 且与 `BUG-790` 一样携带 `{ kind: 'fallback' }` 非法空序列语义。

将该结果喂给本仓 `methodLibraryOperationProjection`（`method-library-commands.ts` L43–L45）或 DSH 原生 `turnOutlineProjectionDefinition`（`vendor/dsh/packages/session/session-turn-outline/src/projection.ts` L100）后，一旦命中 `turn/start` 即刻抛出 `TypeError: Cannot read properties of undefined (reading 'turn')`；尝试按 V4 `Session` 恢复时同样因事件信封与关系不满足 V4 合同而失败。

## 分诊与授权
- 严重级：P1 — `BUG-514` 冷恢复回退流在含无轮次日志时产出残缺合成事件，反而直接击穿 `methodLibraryOperationProjection`、`turnOutline` 与 V4 校验
- 表面 / 边界：host (`session-log-fallback.ts`) / 与 `methodLibraryOperationProjection`、`turnOutlineProjectionDefinition` 真实投影联调边界
- DSH 不变量：host synthetic events contract（任何进入投影/冷快照系统的事件必须满足 DSH V4 canonical schema）
- 触及面：none — 局部修复
- 授权：用户 2026-12-13 直派系统性修复（本轮 goal；P0 与门禁触面一并放行）
- 批：W4 — 同批卡：[BUG-790](BUG-790-fallback-session-title-breaks-v4-relationships.md)；批 Note：[2026-12-13-v4-session-event-shape](../../../notes/implemented/bug-fix/2026-12-13-v4-session-event-shape.md)

## 复现
复现状态：稳定 — `buildProjectionSafeEvents` 产出 `hasData: false` 的 `turn/start`，`applyMethodLibraryOperationEvent` 与 `turnOutlineProjectionDefinition.apply` 均立即抛出 `TypeError`
边界：host 回退事件构造 + 宿主投影折叠边界（`node --import tsx/esm`）

```sh
export NVM_DIR="$HOME/.nvm" && [ -s "$NVM_DIR/nvm.sh" ] && source "$NVM_DIR/nvm.sh" && nvm use >/dev/null
node --import tsx/esm -e "
import { buildProjectionSafeEvents } from './packages/deep-research-pack/src/session-log-fallback.ts';
import { applyMethodLibraryOperationEvent, initialMethodLibraryOperationState } from './packages/deep-research-pack/src/lib/method-library/method-library-commands.ts';
import { turnOutlineProjectionDefinition } from './vendor/dsh/packages/session/session-turn-outline/src/projection.ts';
const safe = buildProjectionSafeEvents(
  { createdAt: 1000, cwd: '/tmp/ws', agentPreset: 'method-editor' },
  [{ type: 'user/message', seq: 0, time: 1000, data: { source: { kind: 'user', rpcId: 'r1' }, content: [{ type: 'text', text: 'hi' }] } }],
  true,
);
const turnStart = safe.find(e => e.type === 'turn/start');
let mErr, tErr;
try { applyMethodLibraryOperationEvent(initialMethodLibraryOperationState, turnStart); } catch (e) { mErr = String(e); }
try { let s = turnOutlineProjectionDefinition.init({}); turnOutlineProjectionDefinition.apply(s, turnStart); } catch (e) { tErr = String(e); }
console.log({ turnStart, titleEv: safe.find(e => e.type === 'session/title'), mErr, tErr });
"
```

实测输出：
- `turnStart`: `{ type: 'turn/start', seq: 1, time: 1000 }`（无 `data`）；
- `titleEv`: `{ type: 'session/title', seq: 3, time: 1000, data: { title: ..., source: { kind: 'fallback' } } }`（无 `messageSeqs`）；
- `mErr`: `"TypeError: Cannot read properties of undefined (reading 'turn')"`；
- `tErr`: `"TypeError: Cannot read properties of undefined (reading 'turn')"`。

## 根因（假设 → 已证）
已证：`packages/deep-research-pack/src/session-log-fallback.ts`（L280–L289）手写合成 `turn/start`、`turn/end` 与 `session/title` 时省去了 DSH 事件 schema 要求的 payload 字段：`turn/start` 必须带 `{ turn: <number> }`，`turn/end` 必须带 `{ turn, reason }`，且 V4 `session/title` 要求符合 `assertReleasedV4Relationships` 的 `messageSeqs` 与 `source` 约束。下游所有消费投影（含本包 `methodLibraryOperationProjection` 与 DSH `turnOutline`）都强假定 `event.data.turn` 必存在，因此触发崩溃。

根因证据：`packages/deep-research-pack/src/session-log-fallback.ts` L280–L289、`packages/deep-research-pack/src/lib/method-library/method-library-commands.ts` L43–L45、`vendor/dsh/packages/session/session-turn-outline/src/projection.ts` L100–L104，以及上方复现输出。
DSH 不变量：扩展侧构造任何 DSH 内置事件都必须携带该事件 V4 canonical `data` 结构并通过回归校验。

## 牵出的失败类
- 同机制第 2 次（与 `BUG-790` 同属 `session-log-fallback` / `dsh-seam` 手工造核心事件脱离 V4 schema 校验）｜处置：类修（修正合成 payload 符合 DSH V4 schema 并在投影消费 `applyMethodLibraryOperationEvent` 中同步防御未知异常形状；与 `BUG-790` 联动治理）

## 修法
1. 在 `packages/deep-research-pack/src/session-log-fallback.ts`（L280–L289）补齐合法 DSH payload：`turn/start` 携带 `{ turn: 1 }`、`turn/end` 携带合法终结荷载（含 `turn: 1`），`session/title` 遵循与 `BUG-790` 一致的 V4 合法关系（绑定对应 `messageSeqs` 或合乎 `source` 约束）；
2. 在测试中对 `buildProjectionSafeEvents` 产出的事件运行 `turnOutlineProjectionDefinition`、`methodLibraryOperationProjection` 以及 `restoreReleasedV4Artifact`（校验事件结构合法性）。

## 修复判据
- 报告例：不含原始 `turn/start` 的回退日志经 `buildProjectionSafeEvents(..., true)` 转换后，送入 `applyMethodLibraryOperationEvent` 与 `turnOutlineProjectionDefinition.apply` 均不抛 `TypeError`，且合成标题通过 V4 事件形状与关系校验；
- 邻接变体：原始日志里含有破损 `turn/start`（缺 `data.turn`）时，`buildProjectionSafeEvents` 亦不透传畸形事件或将其修补为合法编号；
- 负控/互补态：已有合法 `turn/start`/`turn/end`/`session/title` 的日志保持原轮次号与标题不变。

## 修复关联
修复已进树（W4 批）：`buildProjectionSafeEvents` 合成 `turn/start {turn}`、`turn/end {turn, reason}`，标题引用 `messageSeqs`，并修补旧日志破损 turn/title。去向：implemented — 批 Note [2026-12-13-v4-session-event-shape](../../../notes/implemented/bug-fix/2026-12-13-v4-session-event-shape.md)。

## 修复落地（2026-12-13）

```json fix-evidence
{
  "changes": ["packages/deep-research-pack/src/host/dsh-seam.ts", "packages/deep-research-pack/src/session-log-fallback.ts", "tests/pack/contract/host-title-state-machine.spec.ts", "tests/fixtures/guard-ledger/ledger.json"],
  "red": { "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/host-title-state-machine.spec.ts -t 'BUG-790 BUG-800'（注入无 data turn 与空 messageSeqs）", "exit": 1, "output": "turn/start 缺 data 导致投影 TypeError；V4 restore 失败" },
  "green": { "command": "node_modules/.bin/vitest run --project spec tests/pack/contract/host-title-state-machine.spec.ts -t 'BUG-790 BUG-800'", "exit": 0 },
  "guard": { "path": "tests/pack/contract/host-title-state-machine.spec.ts" }
}
```

另：原始日志含破损 turn/start（缺 `data.turn`）或 turn/end（缺 reason）时，冷恢复按编号/`completed` 修补后再输出；无可引用 human user/message 的标题被丢弃。
