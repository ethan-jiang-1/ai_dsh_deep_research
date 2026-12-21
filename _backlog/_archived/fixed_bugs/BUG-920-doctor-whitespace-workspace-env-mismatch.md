---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-920：纯空白 DEEP_RESEARCH_WORKSPACE——doctor 当成已设置并报不存在，startup trim 后回落 settings 工作区

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `doctor/cli.ts:188-194`（`workspaceArg ?? process.env.DEEP_RESEARCH_WORKSPACE ?? settingsWorkspace`，只判
`=== ''`）与 `startup/settings.ts:215-218`（`explicit.trim() !== ''` 才用 env）。PoC
`runtime/classics-round3/doctor-startup/poc-doctor-parity.ts`（case 3）：settings 有合法 workspace，env 为
`'   '`，分别跑 doctor 与 `resolveStartupWorkspace`。

## 症状

```text
doctor: warn 工作区 — /Users/bowhead/ai_dsh_deep_research/    不存在
startup: {"path":"…/fixtures/doctor-parity/ws","source":"settings","problem":null}
```

doctor 把纯空白当成已设置（拼 cwd 后报「不存在」），并忽略 settings 中真实合法的工作区；startup 则 trim 后回落
settings 并正常使用该目录。两面对同一 env 给出不同结论。

## 分诊与授权

- 严重级：P2 — doctor/startup 的 env 优先级分叉（诊断误报，且 `--install-only` 等验收判断失真）。
- 表面 / 边界：pack lib（doctor/cli.ts） / ② 行为
- DSH 不变量：fail-loud — 未设置的空白值应视为未设置（与 startup 同判）
- 触及面：pack 公共行为 — doctor 工作区解析
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/doctor-startup/poc-doctor-parity.ts`

边界：② 行为（spawn doctor + 纯函数）

```text
doctor: warn 工作区 — /Users/bowhead/ai_dsh_deep_research/    不存在
startup: {"path":"…/ws","source":"settings","problem":null}
```

## 根因（假设 → 已证）

已证：doctor 的 `??` 链不 trim；`workspace === ''` 只拦空串，纯空白落进后续 `resolve`。startup 明确
`explicit.trim() !== ''` 才用 env，否则回落 settings。

## 牵出的失败类

- 同机制第 1 次（doctor 与 startup 的 env 归一化分叉）｜处置：类修 — doctor 直接复用 `resolveStartupWorkspace`。

## 修法

doctor 用 `resolveStartupWorkspace(process.env, …)` 或至少在 env 候选上 `trim()` 后再做 `??` 链。

## 修复判据

- env 为 `'   '` + settings 合法 workspace → doctor 报 ok 并指向 settings 路径。
- env 非空合法 → 仍按 env（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/pack/scripts/doctor-cli.spec.ts` BUG-920 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/doctor/cli.ts",
    "packages/deep-research-pack/src/doctor/doctor-core.ts",
    "tests/pack/scripts/doctor-cli.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-cli.spec.ts -t BUG-920",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/pack/scripts/doctor-cli.spec.ts -t BUG-920",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/scripts/doctor-cli.spec.ts"
  }
}
```
