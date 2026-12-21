---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-891：`parseSessionFacts` 只在 header 缺席时才读 `agent-preset/selected`，preset 切换后仍返回 header 旧值

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21；parseSessionFacts 任意 selected 覆盖 header（last wins））

## 抓法

读 vendor `agent-preset-registry/src/session.ts` 的 `agentPresetProjectionDefinition`（`init: header.agentPreset ?? null` + `apply: selected → event.data.agentPreset`，注释明说「Reconstruction reads the `agentPreset` Session projection, never the header alone」）；对照 `checks/lib/gates/verdict-audit-core.ts:327-329` 的 `parseSessionFacts`；用 `runtime/classics-round2/lead/poc-preset-override.mjs` 喂「header=lead + selected=critic」的会话日志。

## 症状

`parseSessionFacts` 对 header `agentPreset: 'lead'` 的会话，即使后续 `agent-preset/selected: critic`，仍返回 `preset: 'lead'`。vendor 的 durable 投影语义是 **critic**（header 只记录「创建时的 preset」，blank 会话可以改选，selected 事件才是当前组合）。

- `verdict-audit` 的 `session-preset` 判据（`facts.preset !== 'critic'`）会把一个合法切到 critic 的验证批判 RED（假红）。
- 反向：header 写 `critic`、之后切到别的 preset 的会话，`parseSessionFacts` 仍返回 `critic` → 可被当作独立 critic 验证批（身份判定失真）。
- 只有 header 无 `agentPreset` 的分支才会读 selected（BUG-876 修的那一半）。

## 分诊与授权

- 严重级：P1 — claim 裁决的验证者身份判据可错判（假红 + 潜在假绿），属于交付判据可信度。
- 表面 / 边界：run gates（`checks/lib/gates/verdict-audit-core.ts`） / ② 行为
- DSH 不变量：verify the world — preset 身份取 vendor 的 durable 投影（header init + selected apply），不取 creation 快照
- 触及面：门禁与验收合同 — verdict-audit `session-preset`
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第二轮探索 — [classics-round2](../../research/classics-round2/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round2/lead/poc-preset-override.mjs`

边界：② 行为（`parseSessionFacts` 直调）

```text
header only: lead
header + selected critic: lead (vendor projection = critic)
header absent + selected critic: critic
```

最小输入：

```json
{"type":"session","version":4,"id":"s","createdAt":1,"cwd":"/w","isSeeded":false,"delegationDepth":1,"agentPreset":"lead","parentSession":"p"}
{"type":"agent-preset/selected","seq":0,"time":2,"data":{"agentPreset":"critic"}}
```

## 根因（假设 → 已证）

已证：`parseSessionFacts` 在 `event.type === 'session'` 时把 `preset` 设为 `event.agentPreset`；`agent-preset/selected` 分支写成 `if (preset === null && …) preset = …`。因此 header 一旦非空，后续 selected 永远被忽略。正确语义是 last-selected-wins（vendor 投影），而不是「仅缺席时兜底」。

## 牵出的失败类

- 同机制第 2 次（BUG-876 只修了「header 缺席」）｜处置：类修 — 与 BUG-890 共用 durable preset 投影 helper。
- 同类读者：`checks/lib/shared/run-state.ts`、`node-gate-session-gates.isLeadLog`（见 BUG-890）。

## 修法

`parseSessionFacts` 不再「header 非空就锁死」：先取 header 值，之后每个 `agent-preset/selected` 一律覆盖（按日志顺序 last wins，即 vendor 投影）；与 BUG-890 共用一个 helper。

## 修复判据

header=lead + selected=critic → `preset==='critic'`；header 缺席 + selected=critic → critic（负控）；header=lead 无 selected → lead（负控）；header=critic + selected=lead → lead。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；tests/run/gates/verdict-audit.spec.ts BUG-891 用例绿）

```json fix-evidence
{
  "changes": [
    "checks/lib/gates/verdict-audit-core.ts",
    "tests/run/gates/verdict-audit.spec.ts",
    "tests/run/gates/verdict-audit-fixture.spec.ts",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/run/gates/verdict-audit.spec.ts -t BUG-891",
    "exit": 1
  },
  "green": {
    "command": "pnpm exec vitest run tests/run/gates/verdict-audit.spec.ts -t BUG-891",
    "exit": 0
  },
  "guard": {
    "path": "tests/run/gates/verdict-audit.spec.ts"
  }
}
```
