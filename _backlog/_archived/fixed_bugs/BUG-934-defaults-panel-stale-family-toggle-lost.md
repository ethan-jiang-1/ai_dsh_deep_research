---
status: 已修
severity: P1
opened: 2026-12-21
source: audit
---

# BUG-934：DefaultsPanel 用陈旧渲染快照算下一次 source-family 补丁——快速连点 academic→official，academic 被静默覆盖

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/defaults/DefaultsPanel.tsx:82`（`families` 来自 `state.value.source`）、`:88-89`（`controlsDisabled =
loadBlocked || unknownKeysPresent`——pending 故意不禁用，BUG-666）、`:116-119`（`changeFamilies` 用渲染闭包的
`families` 构造 `next`）、`:297-299`/`:312-314`（authority/recency 同样用闭包 families）。store 侧
`client/defaults/store.ts:180-188`（`enqueueWrite` 只串行化已经算好的 task/patch）。PoC 真实 `createDefaultsStore` +
真实 `DefaultsPanel`：`pnpm exec vitest run --config runtime/classics-round3/ui-state/vitest.poc.config.ts runtime/classics-round3/ui-state/poc-defaults-lost-update.spec.tsx`。

## 症状

无 source families 时，点 `academic` 再点 `official`（第一次写还在途，UI 按 BUG-666 保持可点）：

```text
{"clicks":["academic","official"],"finalFamilies":["official"],"academicPressed":"false","officialPressed":"true"}
AssertionError: both clicked source families must end up selected
```

第二次 click 的 handler 仍看到 `families=[]`，于是排队 `{source:{families:["official"]}}`；第一次写成功后，排队的
第二次写整体替换 source 轴（mergeDefaults 整组替换 `source`），academic 消失。

## 分诊与授权

- 严重级：P1 — 普通快速点击即可静默丢失用户选择的研究默认值（研究配置被改）。
- 表面 / 边界：client（defaults/DefaultsPanel） / ② 行为
- DSH 不变量：fail-loud — 用户选择不得静默丢失
- 触及面：pack 公共行为 — 默认值面板
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `pnpm exec vitest run --config runtime/classics-round3/ui-state/vitest.poc.config.ts runtime/classics-round3/ui-state/poc-defaults-lost-update.spec.tsx`

边界：② 行为（真实 store + 真实组件 + deferred execute）

```text
{"clicks":["academic","official"],"finalFamilies":["official"]}
```

## 根因（假设 → 已证）

已证：`changeFamilies` 闭包捕获 render 时的 `families`；write #1 pending 时 `state.value.source` 尚未刷新，write #2
基于旧数组计算。`writeQueues` 只串行执行已算好的 patch，不会按最新值重算。authority/recency handler 同型。

## 牵出的失败类

- 同机制第 1 次（pending 期间可交互 + 基于陈旧快照的 patch）｜处置：类修 — 排队 intent（toggle family / set authority
  / set recency）并在执行时从最新 snapshot 派生 patch（functional patch）。

## 修法

store 的 enqueueWrite 支持 `(latest) => patch` 的函数形式；`changeFamilies`/authority/recency 用函数形式（或排
intent）。不要恢复 pending 禁用以规避（会回退 BUG-666）。

## 修复判据

- pending 期间连点 academic、official → finalFamilies 含两者，两个 pill 都 aria-pressed=true。
- pending 期间改 authority/recency 不与 families 写互丢（负控）。
- BUG-666（pending 不禁用）不回退。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts` BUG-934 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/defaults/DefaultsPanel.tsx",
    "packages/deep-research-pack/src/client/defaults/store.ts",
    "packages/deep-research-pack/src/client/contract/defaults-contract.ts",
    "tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts -t BUG-934",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts -t BUG-934",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/defaults/defaults-panel-confirm.spec.ts"
  }
}
```
