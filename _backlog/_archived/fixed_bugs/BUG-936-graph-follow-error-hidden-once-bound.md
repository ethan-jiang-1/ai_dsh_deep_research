---
status: 已修
severity: P1
opened: 2026-12-21
source: audit
---

# BUG-936：已绑定 slug 后 graph follow 错误不可见，且 followAttempt 成功后永不重置——重试预算耗尽后的流错误既无横幅也无重试

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/research-graph/state-note.ts:33-47`：`followError` 只在 `boundSlug === null` 分支被读；一旦
`boundSlug !== null`，非空 `followError` 落到 `if (hasPlan && hasEdges) return null`。`useGraphFeed.ts:116-119`
无条件 dispatch `follow-error`，但重试 timer 只在 `followAttempt < 3` 时排；`graph-state.ts:86-87` 的
`follow-retry` 只递增，成功后没有 reset（只有 `reset-session` 在 lead 切换时清）。PoC
`node --import tsx/esm runtime/classics-round3/ui-state/poc-graph-follow-error.mts` 用真实 `reduceGraphFeed` 走
attempt 0/1/2 失败 → 重试 → 成功绑定 → 之后流错误。

## 症状

```text
{"followAttempt":3,"boundSlug":"demo","planState":"ready","followError":"Remote stream WebSocket closed",
 "noteShownWhenBound":null,"noteShownWhenUnbound":"绑定状态读取失败"}
```

状态里 `followError` 非空，但 `graphStateNote` 对已绑定 slug 返回 null → 没有「流断了」横幅、没有重试按钮；
图继续显示旧 plan/task 且静默停更。同时 `followAttempt=3` 已耗尽预算，后续错误不会排重试。

## 分诊与授权

- 严重级：P1 — 观察面撒谎（图停在旧状态、无错误提示、无重试），违反 BUG-045「读不到 ≠ 没有」。
- 表面 / 边界：client（research-graph/state-note + useGraphFeed + graph-state） / ② 行为
- DSH 不变量：fail-loud — 流错误必须可见并给重试
- 触及面：pack 公共行为 — 研究图观察面
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `node --import tsx/esm runtime/classics-round3/ui-state/poc-graph-follow-error.mts`

边界：② 行为（真实 reducer + 真实 state-note）

```text
noteShownWhenBound: null
noteShownWhenUnbound: 绑定状态读取失败
```

## 根因（假设 → 已证）

已证：`graphStateNote` 的 followError 分支只在 `boundSlug === null`；`followAttempt` 只在 `follow-retry` 递增、只有
`reset-session` 清；没有在 `bind-slug` 成功时重置。

## 牵出的失败类

- 同机制第 1 次（错误态只在「未绑定」分支 + 重试预算只增不减）｜处置：类修 — followError 任意时刻非空都出
  banner（已绑定时说明「显示上次 plan，流已断」并给 retry）；成功绑定后 reset followAttempt。

## 修法

`graphStateNote` 把 followError 检查提到 `boundSlug` 分支之前（或独立分支）；`bind-slug`/首个成功帧重置
`followAttempt`。ResearchGraphTab 给此分支提供 retry 入口。

## 修复判据

- boundSlug 非空 + followError 非空 → 出错误横幅（含 retry）。
- 3 次失败后成功绑定 → followAttempt 归 0，之后错误可再次重试。
- unbound + followError 文案保持（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/research-graph/state-note.spec.ts` BUG-936 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-graph/state-note.ts",
    "packages/deep-research-pack/src/client/research-graph/useGraphFeed.ts",
    "packages/deep-research-pack/src/client/research-graph/graph-state.ts",
    "packages/deep-research-pack/src/client/research-graph/ResearchGraphTab.tsx",
    "packages/deep-research-pack/src/client/locales/en-fold.ts",
    "packages/deep-research-pack/src/client/locales/zh-fold.ts",
    "tests/cockpit/client/research-graph/state-note.spec.ts",
    "tests/cockpit/client/research-graph/dag-map.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-graph/state-note.spec.ts -t BUG-936",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/research-graph/state-note.spec.ts -t BUG-936",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-graph/state-note.spec.ts"
  }
}
```
