---
status: 修复落地
severity: P1
opened: 2026-12-22
source: audit
---

# BUG-1024：agent-preset/selected 仅离开 lead 关团队模式，切入 lead 不开启；冷对账跳过后切 lead 的旧会话

> 严重级别：P1｜发现：2026-12-22｜状态：修复落地

## 抓法

Charter C2（RE-51 / RE-31）：审读 `src/index.ts:203,669-678` 的 `agent-preset/selected` 监听与冷对账前置条件。

## 症状

空白 `standard`/`method-editor` 会话切换**进入** `lead` 时，`:675` 的 `if (preset === "lead") return` 早退导致 Agent Teams 永不开启；且 `reconcileColdSessions`（`:203`）仅看创建时 `header.agentPreset`，永久跳过后切为 `lead` 的历史会话。

## 分诊与授权

- 严重级：P1 — 影响明确契约、数据一致性、并发或门禁可信度，应尽快修复
- 表面 / 边界：host plugin（src/index.ts） / ③ 注册
- DSH 不变量：plugins not loop changes — 角色切换状态机必须对称
- 触及面：pack 公共行为
- 授权：用户 2026-12-22 直派修复（本轮 goal）
- 批：2026-12-22 classics 第五轮探索（post-MCP-V2 全仓深度扫描，C1–C8）

## 复现

复现状态：未复现（需挂 `agentTeams` 与 `agent-preset/selected`） — 读码确认 `src/index.ts:203,669-678`

```text
// src/index.ts:674-678
if (preset === 'lead') return // never enables agentTeams when switching INTO lead!
if (!scoped.agentTeams.isEnabled(agent)) return
await scoped.agentTeams.setEnabled(agent, false)
```

## 根因（假设 → 已证）

已证：BUG-881 只补了离开 `lead` 的单向清理；冷对账仍用不可变 `header.agentPreset` 早退（不像活 `turn/end` 用 `presetForSession`）。

## 牵出的失败类

- 同机制第 2 次（状态迁移单向化 + header vs durable 漂移，参考 BUG-890/891/943）｜处置：类修。

## 修法

切入 `lead` 且无显式 `team/mode: false` 时对称调用 `setEnabled(agent, true)`；冷对账改在读取缓存/事件后用 `durableAgentPresetOf` 判定外部预设。

## 修复判据

- 空白 `standard` 会话切换至 `lead` 自动开启 `agentTeams`；已显式关过 `team/mode: false` 的不覆写；冷对账不漏处理后切 `lead` 的会话。

## 修复落地（2026-12-22）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/index.ts",
    "tests/pack/contract/host-session-titles.spec.ts"
  ],
  "red": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-1024",
    "exit": 1,
    "output": "AssertionError confirmed in Wave 2 RED run"
  },
  "green": {
    "command": "pnpm exec vitest run tests/pack/contract/host-session-titles.spec.ts -t BUG-1024",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.ts"
  }
}
```
