---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-890：`isLeadLog` / `runStateOf` 只看会话头 `agentPreset`，不认 `agent-preset/selected` → 合法 lead 会话的 HITL/present 见证全丢

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；durableAgentPresetOf（header init + selected apply）供 isLeadLog/runStateOf）

## 抓法

读 vendor `agent-preset-registry/src/session.ts` 的投影语义（「Reconstruction reads the `agentPreset` Session projection, never the header alone」）与 `checks/lib/shared/node-gate-session-gates.ts:177-183`、`checks/lib/shared/run-state.ts:232-236`；临时脚本 `runtime/classics-round2/lead/poc-preset-selected.mjs` 用「header 无 agentPreset + `agent-preset/selected: lead`」的真实事件序列调 `scanWitnessLogs` 与 `runStateOf`。

## 症状

- 会话头 `agentPreset` 缺席、随后 `agent-preset/selected` 记为 `lead` 的会话：`scanWitnessLogs` 认为 `logs=1` 但 `boundLogs=0`、`presented=0`。`presentGate` / `hitl2RowGate` 据此判 `NONE` → 门②/③ RED（或 UNATTESTED）。同一日志只把 header 写成 `agentPreset: 'lead'`（负控）→ `boundLogs=1 presented=1`。
- `runStateOf(...).preset` 同样为 `null` → `leadHitlCandidate` 为 false → 该 lead 的挂起 HITL 卡不出现在候选里。
- 反向同样错：header `agentPreset: 'lead'`、随后 `agent-preset/selected: 'method-editor'` 的会话，`isLeadLog` 仍为 true（`witnessFactsOfLog` 返回 slugs）→ 已换岗的会话仍可当 lead 见证（假绿）。
- 触发条件真实存在：vendor 头 `agentPreset` 是 optional（`SessionFormatHeader.agentPreset?`），`reuseLive`/`reuseSetup` 在 blank 会话换 preset 时只 append `agent-preset/selected`，不改 header；vendor 投影 `init: header.agentPreset ?? null; apply: selected ? data.agentPreset : state`。

## 分诊与授权

- 严重级：P1 — 合法 run 的交付门②/③ 会假红、HITL 卡不可选（合法路径被挡）；不是越权绕过。
- 表面 / 边界：checks lib（`node-gate-session-gates.ts`、`run-state.ts`） / ② 行为
- DSH 不变量：verify the world — 会话身份必须取 vendor 的 durable 投影（header + selected），不得取 creation 时的 header 快照
- 触及面：门禁与验收合同 — 门②/③ witness；观察面 `leadHitlCandidate`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lead/poc-preset-selected.mjs`

边界：② 行为（临时 session 日志 + 纯函数）

```text
== header missing (selected=lead): logs=1 boundLogs=0 presented=0 replies=0
   runStateOf.preset=null leadHitlCandidate=false
== header lead (control): logs=1 boundLogs=1 presented=1 replies=0
   runStateOf.preset=lead leadHitlCandidate=false
```

（负控的 leadHitlCandidate=false 是因为该夹具没有挂起 ask；关键是 preset 从 null 变 lead、boundLogs 从 0 变 1。）

## 根因（假设 → 已证）

已证：`isLeadLog(text)` 只解析**第一行** header 并要求 `h.agentPreset === 'lead'`（`node-gate-session-gates.ts:181`）；`runStateOf` 的 `preset` 只取 `firstEvent.agentPreset`（`run-state.ts:232-235`）。两者都没读 `agent-preset/selected` 事件——而 vendor 投影明确说 durable 选择在事件里（BUG-876 已修 `verdict-audit-core.parseSessionFacts` 的 header 缺席分支，但没修这两处）。

## 牵出的失败类

- 同机制第 2 次（BUG-876 的同一失败类）｜处置：类修候选 — 全仓所有 preset 身份消费者统一走一个「header 初始化 → 依次 apply selected」的投影 helper，不得各自读 header。
- 同族：`checks/lib/gates/verdict-audit-core.ts:327-329` 仍只在 header 缺席时读 selected（见 BUG-891）。

## 修法

抽出 vendor 同形的 durable preset 投影 helper：`preset = header.agentPreset ?? null`，按 seq 顺序对每个 `agent-preset/selected` 取 `data.agentPreset`（last wins）。`isLeadLog`、`runStateOf`、`parseSessionFacts` 全部改用它；`isLeadLog` 的「depth 0」判定保持。

## 修复判据

header 无 agentPreset + selected=lead → `boundLogs=1`、presented 可见、`runStateOf.preset==='lead'`；header=lead + selected=critic → 不再是 lead；真实 header=lead 的旧日志（无 selected）仍 lead（负控）；子代理 depth≥1 仍不算 lead。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/shared/run-state.spec.ts BUG-890 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/shared/agent-preset.ts",
    "checks/lib/shared/run-state.ts",
    "checks/lib/shared/node-gate-session-gates.ts",
    "tests/run/shared/run-state.spec.ts",
    "tests/run/gates/node-gate-witness.spec.ts",
    "checks/README.md",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/shared/run-state.spec.ts -t BUG-890",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/shared/run-state.spec.ts -t BUG-890",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/shared/run-state.spec.ts"
  }
}
```
