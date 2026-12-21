---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-943：cold reconcile 的 fallback snapshot 只读 header.agentPreset、忽略 agent-preset/selected——冷会话摘要停在 method-editor，占位标题「方法编辑」永不升级

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/index.ts:413-445`（`coldSnapshotFromEvents`），`:439`
`agentPreset: header.agentPreset ?? null`；consumer `session-title-fallback.ts:255-270` 的
`shouldRenameColdUntitled` 要求 `snapshot.values.agentPreset === 'lead'` 或 researchRun slug。对照 vendor
`agent-preset-registry/src/session.ts:43-52`（header 是 init，`agent-preset/selected` 才是 durable）。PoC
`node --import tsx/esm runtime/classics-round3/content-guards/poc-cold-snapshot-preset.ts`（驱动真实 apply 的
reconcile 路径 + 假 host）。

## 症状

```text
added count: 1
emitted title: "方法编辑"
emitted agentPreset: "method-editor" | last agent-preset/selected: lead
VERDICT STALE header.agentPreset (agent-preset/selected ignored); placeholder title not upgraded: true
```

会话创建时为 method-editor、日志随后记录 `agent-preset/selected: lead`；在 corrupt-v4 fallback 路径
（sessionData.open throws → observeSession → coldSnapshotFromEvents）下，发出的 `api-session/added` 摘要仍带
`agentPreset: "method-editor"`，占位标题「方法编辑」因此不会被升级（正常 getProjections 路径会报 lead）。

## 分诊与授权

- 严重级：P2 — 冷会话摘要的 preset 过期 + 占位标题不升级（无门禁依赖该摘要）。
- 表面 / 边界：pack host（index.ts coldSnapshotFromEvents） / ② 行为
- DSH 不变量：fail-loud — header 是创建快照，current preset 要看 durable selected
- 触及面：pack 公共行为 — 冷恢复摘要
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/content-guards/poc-cold-snapshot-preset.ts`

边界：② 行为（真实 apply reconcile 路径 + 假 host）

```text
emitted title: "方法编辑"; emitted agentPreset: "method-editor"; last selected: lead
```

## 根因（假设 → 已证）

已证：`coldSnapshotFromEvents` 手工重建 projection snapshot 时只从 header 取 `agentPreset`，不折叠
`agent-preset/selected`（researchRun/title 倒是从 events 折叠的）。这是 BUG-890/891 的「header 不是 current
preset」同族里被漏掉的 call site。

## 牵出的失败类

- 同机制第 3 次（BUG-890/891 的 durable preset 类）｜处置：类修 — coldSnapshotFromEvents 里 last selected 覆盖
  header；补冷恢复测试（header method-editor + selected lead + 占位标题）。

## 修法

`coldSnapshotFromEvents` 折叠 `agent-preset/selected`（last wins → data.agentPreset），缺省再回落
`header.agentPreset ?? null`。

## 修复判据

- header method-editor + selected lead → 冷摘要 agentPreset=lead，占位标题被升级。
- 无 selected 事件 → 仍用 header（负控）。
- 正常（非 fallback）投影路径不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/contract/host-session-titles.spec.ts` BUG-943 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/index.ts",
    "tests/pack/contract/host-session-titles.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-943",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-943",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.ts"
  }
}
```
