---
status: 已修
severity: P2
opened: 2026-12-21
source: contract
---

# BUG-940：StartCard「最近研究」仍把 seeded fork 当独立最近 Run——BUG-852 同类修复漏掉的第 4 个消费面（同 slug 两行、fork 在前）

> 严重级别：P2｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/start-and-chrome/StartCard.tsx:116-162` 的 `selectRecentRuns`：`:131` 只排
`row.origin === RESEARCH_TOOL_KEYS[3]`（subagent）；`:133-138` 无 `projection.isSeeded` / `origin==='rewind'` 过滤；
`:148-151` 只按 `phasePriority` + `updatedAt` 排序，没有 `(cwd, slug)` 去重。对照已修
`lib/workspace/sidebar-partition.ts:176-181`（seeded → other）、`:188-218`（(cwd,slug) 去重，BUG-852/887）。PoC
`node --import tsx/esm runtime/classics-round3/workspace-ui/poc-startcard-seeded-recent.ts`（读当前源文件抽出真实
`selectRecentRuns` 执行，并用真 `partitionSidebarSessions` 对照）。

## 症状

对已交付研究做 fork（0.3.0 普通 fork：origin 缺席、`isSeeded:true`、继承事件前缀）后：

```text
[start card] selectRecentRuns = [{"id":"s-fork","slug":"probe","isSeeded":true},{"id":"s-parent","slug":"probe","isSeeded":false}]
duplicate slugs = 1
[sidebar] delivered = [ 's-parent' ] other = [ 's-fork' ]
OBSERVED: rows=2 duplicateSlug=true forkFirst=true
```

首屏「最近研究」同时出现 parent 与 fork 两行同一 `drt_probe`，fork 因 `updatedAt` 更新排在前面；点 fork 那行打开
fork 会话而不是原研究。侧栏用同一组会话已正确只留 parent。

## 分诊与授权

- 严重级：P2 — 首屏最近研究列表重复且指向 fork 副本（选错会话），侧栏已正确。
- 表面 / 边界：client（start-and-chrome/StartCard 的 selectRecentRuns） / ② 行为
- DSH 不变量：不适用（会话归属/去重）
- 触及面：pack 公共行为 — 起步卡最近研究
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/workspace-ui/poc-startcard-seeded-recent.ts`

边界：② 行为（从源文件抽出的真实 selectRecentRuns + 真 partitionSidebarSessions 对照）

```text
rows=2 duplicateSlug=true forkFirst=true
```

## 根因（假设 → 已证）

已证：`selectRecentRuns` 是 BUG-852 之前就有的独立筛选路径，修复时没接上同一组判据：只排 subagent，没读
`projection.isSeeded`、没排 rewind、没做 `(cwd,slug)` 去重；排序把 fork 顶到最前，`slice(0, 2)` 让重复行占掉名额。
BUG-852 的修复面清单只含 `resolveRunSessionMatch` / `partitionSidebarSessions` / Teams，无 `selectRecentRuns`。

## 牵出的失败类

- 同机制第 2 次（BUG-852 seeded fork 继承类）｜处置：类修 — 把「哪些会话是同一份 run」的判据收口到
  `sidebar-partition.ts` 的同一纯函数，StartCard 复用。

## 修法

`selectRecentRuns` 先过滤 `proj.isSeeded === true || row.origin === 'rewind'`（或按非继承优先），再按
`(normalizePath(row.cwd), proj.slug)` 去重；排序仍 phasePriority + updatedAt。

## 修复判据

- parent + seeded fork → 最近研究只留 parent 一行。
- 两个不同 cwd 同 slug 都保留（负控）。
- 普通 fork/非继承新会话不受影响。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/start-card.spec.ts` BUG-940 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/start-and-chrome/StartCard.tsx",
    "tests/cockpit/client/start-card.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/start-card.spec.ts -t BUG-940",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/start-card.spec.ts -t BUG-940",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/start-card.spec.ts"
  }
}
```
