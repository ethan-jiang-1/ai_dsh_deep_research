---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-939：countWorkspaceRuns 把任意 `drt_` 前缀条目（普通文件、空/非法 slug）都算研究档案——首屏计数 4 而 Hub 合法 run 仅 1

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `packages/deep-research-pack/src/lib/workspace/start-card.ts:62-64`：`entries.filter(e => e.name.startsWith('drt_')).length`
不看 `type`、不校验 slug；调用链 `client/start-and-chrome/StartCard.tsx:346`（`listDir(sessionId, '.')` 返回根目录
全部条目，带 `{type,name}`）→ `:352` `diskRunCount: countWorkspaceRuns(entries)`。对照
`lib/workspace/runs-catalog.ts:79`（`DRT_DIR_RE = /^drt_([A-Za-z0-9][A-Za-z0-9._-]*)$/`）与 `:132`（只认
`type === 'directory' || 'other'`）、`lib/run/run-context.ts:124` 的 `RUN_SLUG` + `listRuns` 同样要求目录。PoC
`node --import tsx/esm runtime/classics-round3/workspace-ui/poc-count-workspace-runs.ts`。

## 症状

工作区根目录有 `drt_notes.md` 普通文件、`drt_`、`drt_bad name` 目录、`drt_ok` 合法目录：

```text
countWorkspaceRuns(listDir(".")) = 4
legal run bundles (directory + RUN_SLUG) = 1 ["drt_ok"]
EXPECTED: diskRunCount = 1
OBSERVED: diskRunCount = 4
```

首屏起步卡显示「本工作区已有 4 份研究档案」并给「打开研究工作台」入口；点进 Hub 的 `scanRunsCatalog` 只有 1 条。
同一「drt_ 档案」事实两个投影不一致。

## 分诊与授权

- 严重级：P2 — 首屏档案计数被普通文件/非法名虚增（回访用户看到假计数）。
- 表面 / 边界：pack lib（lib/workspace/start-card.ts） / ② 行为
- DSH 不变量：不适用（双投影一致性）
- 触及面：pack 公共行为 — 起步卡工作区档案数
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/workspace-ui/poc-count-workspace-runs.ts`

边界：② 行为（真实 listDir 适配器 + 假 remote + countWorkspaceRuns）

```text
countWorkspaceRuns(...) = 4; legal = 1
```

## 根因（假设 → 已证）

已证：`countWorkspaceRuns` 的入参类型故意收窄成 `{name}[]`，丢掉 `type`；实现只做 `startsWith('drt_')`。对照
`scanRunsCatalog`/`listRuns` 的合法 bundle 判据（目录 + RUN_SLUG）。现有 `start-card.spec.ts:59` 只喂 `{name}`，
没覆盖普通文件/非法 slug。

## 牵出的失败类

- 同机制第 1 次（`drt_` 档案合法判据第三份）｜处置：类修 — 复用 `DRT_DIR_RE` + 目录类型判据，把正则提成单一正本。

## 修法

`countWorkspaceRuns` 接受 `{name,type?}[]`，只计目录且 `DRT_DIR_RE` 命中的条目；`StartCard.tsx` 传带 `type` 的
真实条目；`start-card.spec.ts` 夹具补 `type`。

## 修复判据

- `drt_notes.md` / `drt_` / `drt_bad name` / `drtish.md` 均不计；`drt_ok` 计 1。
- 现有合法多 run 计数保持（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/lib/workspace/start-card.spec.ts` BUG-939 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/workspace/start-card.ts",
    "packages/deep-research-pack/src/lib/workspace/runs-catalog.ts",
    "tests/cockpit/lib/workspace/start-card.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/workspace/start-card.spec.ts -t BUG-939",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/lib/workspace/start-card.spec.ts -t BUG-939",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/lib/workspace/start-card.spec.ts"
  }
}
```
