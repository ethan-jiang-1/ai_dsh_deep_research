---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-900：HITL 两套折叠器只把 `source.kind==='user'` 当「已应」——迟到的 `user-question-reply` 永不清 pending，普通 user 消息反而清掉

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；HITL settle 判据 = user-question-reply + callId（与 vendor 同判））

## 抓法

读 vendor `interaction/user-questions/src/projection.ts:295-300`（`user/message` 仅当 `source.kind === 'user-question-reply'` 才 settle）与 `index.ts:233`（迟到答复创建的就是该 kind）；对照 `packages/deep-research-pack/src/lib/events/hitl-fold.ts:77-80,137` 与 `research-projection.ts:344` 的 `kind === 'user'` 判据。`runtime/classics-round2/lifecycle-hunter/poc-late-reply.ts` / `poc-late-reply-converse.ts` 对拍 vendor fold 与 pack fold。

## 症状

- 迟到的 `user/message`（`source.kind: 'user-question-reply'`，带 callId）：vendor `userQuestions` → active 0 / settled 1；pack `foldHitlPending` 仍 `pending:true`，`researchRun` 仍 `phase: hitl_pending`。
- 反向：普通 `source.kind:'user'` 的 user/message（例如 time-context 之外的真人新指令）：vendor 仍 `active:1`，pack `pending:false`。
- 即同一事件流 pack 与 vendor 投影结论相反（双向错）。

## 分诊与授权

- 严重级：P1 — 挂起 HITL 状态失真：迟到答复后仍显示待答（可重复作答/阻塞）；普通用户消息会错误清掉未答的 pending。
- 表面 / 边界：pack lib（`src/lib/events/hitl-fold.ts`、`research-projection.ts`） / ② 行为
- DSH 不变量：verify the world — 以 vendor `userQuestions` 投影为真值（同一事件同判）
- 触及面：pack 公共行为 — HITL 状态机 / 驾驶舱 phase
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lifecycle-hunter/poc-late-reply.ts`（及 `-converse.ts`）

边界：② 行为（纯函数对拍 vendor fold）

```text
pack foldHitlPending after late reply : {"pending":true,...}
pack researchRun phase after reply   : {"phase":"hitl_pending","hitlKind":"hitl1"}
vendor userQuestions active/settled  : {"active":0,"settled":1}

pack foldHitlPending after plain user msg : {"pending":false}
vendor userQuestions active after same   : 1
```

## 根因（假设 → 已证）

已证：BUG-884 把「真人消息才关闭 pending」写成 `source.kind === 'user'`，但 vendor 的答复来源是 `user-question-reply`（`user-questions/src/index.ts:233` 写的就是这个 kind）；`research-projection.ts:344` 是同一份判据的第二份拷贝。vendor 的 `applyUserQuestionEvent` 只对 `user-question-reply` settle。

## 牵出的失败类

- 同机制第 2 次（BUG-884 的修复把语义收窄错了方向）｜处置：类修 — 两套折叠器共用一个「settle 判据」helper，与 vendor 的 `source.kind === 'user-question-reply'` + callId 对齐。
- 另有 `session-title-fallback.ts:218` / `index.ts:439` 仍只读 header agentPreset（见 BUG-890 家族，未单列）。

## 修法

`isHumanUserMessage` 改为「`source.kind === 'user-question-reply'` 且 callId 匹配当前 pending 的 ask」（vendor 语义）；普通 `user` 消息不关 pending。两处折叠器共用同一 helper；补与 vendor `foldUserQuestions` 的 parity 测试。

## 修复判据

迟到 `user-question-reply` 后 pack pending=false（与 vendor 同判）；普通 `user` 消息后 pending 仍 true（vendor 正控）；`TOOL_OUTCOME_UNKNOWN` / timed pending 仍保持 pending。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/channel/hitl-fold.spec.ts BUG-900 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/hitl-fold.ts",
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/run/channel/hitl-fold.spec.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts",
    "tests/run/analyze/run-dashboard.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/channel/hitl-fold.spec.ts -t BUG-900",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/channel/hitl-fold.spec.ts -t BUG-900",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/channel/hitl-fold.spec.ts"
  }
}
```
