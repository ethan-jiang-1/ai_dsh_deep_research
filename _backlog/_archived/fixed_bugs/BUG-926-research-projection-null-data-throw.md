---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-926：research-projection 在 pending HITL ask 有真实 callId 时遇到 `tool/result data:null` 直接抛 TypeError（契约说 malformed → 原样返回）

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/events/research-projection.ts:220`（
`const data = typeof e.data === 'object' ? e.data : undefined` 接受 `null`）、`:131-137` 的 `isResultForCall`
（`:132` 只 guard `data === undefined`，`:133` 直接读 `data.message`）、调用点 `:311`/`:330`；函数注释
`:210-211` 声称 uninterested/malformed 事件返回同一 state。PoC
`runtime/classics-round3/events-fold/poc-null-data-crash.ts` 用真实 `foldResearchRunEvents`。

## 症状

```text
THREW: Cannot read properties of null (reading 'message')
control pending: hitl_pending
```

事件序列：一条带 callId 的 pending `ask_user_question`，随后一条畸形 `{type:'tool/result', data:null}`。
期望返回原 state（仍 hitl_pending）；实际抛 TypeError。现有 malformed 用例用 callId 为空的 ask，`isResultForCall`
在 `callId === ''` 处短路，掩盖了这个分支。

## 分诊与授权

- 严重级：P2 — 只读折叠函数被畸形/历史 wire 事件打崩（read 面不可用），非交付主路径阻断。
- 表面 / 边界：pack lib（lib/events/research-projection.ts） / ② 行为
- DSH 不变量：fail-loud — 畸形事件应按契约原样返回 state，不能抛崩
- 触及面：pack 公共行为 — `foldResearchRunEvents`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/events-fold/poc-null-data-crash.ts`

边界：② 行为（纯函数）

```text
THREW: Cannot read properties of null (reading 'message')
control pending: hitl_pending
```

## 根因（假设 → 已证）

已证：`data:null` 通过 `typeof === 'object'`；`isResultForCall` 的 `data === undefined` guard 漏了 `null`，
随后 `data.message` 抛。调用点在有 pending ask 的 callId 时才会进入该函数。

## 牵出的失败类

- 同机制第 1 次（malformed 事件归一化漏 null）｜处置：类修 — 所有 `typeof === 'object'` 归一化统一用
  `asRecord`（null/array 都拒），并补「有 callId 的 pending ask + null data」负控。

## 修法

`research-projection.ts:220` 用 `asRecord(e.data) ?? undefined`；`isResultForCall` 同时 guard `data == null`。

## 修复判据

- `[pending ask with callId, {type:'tool/result', data:null}]` → 不抛，返回原 state（pending 保持）。
- 正常 tool/result 仍能清 pending（负控）。
- 现有 research-projection 用例不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/lib/events/research-projection.spec.ts` BUG-926 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/research-projection.ts",
    "tests/cockpit/lib/events/research-projection.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-926",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/events/research-projection.spec.ts -t BUG-926",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/events/research-projection.spec.ts"
  }
}
```
