---
status: 已修
severity: P1
opened: 2026-12-21
source: contract
---

# BUG-935：「专注阅读」→ 返回丢失阅读位置——保存的 scrollTop 在进入切换时被对旧 body 消费并清空

> 严重级别：P1｜发现：2026-12-21｜状态：已修（2026-12-21）

## 抓法

读 `client/research-final/ResearchFinalTab.tsx:70-74`（`restoreReadingScroll` 写进传入元素后把 `pos.current` 清 null）、
`:117-120`（`useEffect(..., [isFullscreen, isFloating, bodyEl])`）、`:555-559`（`enterFocusReading` 保存
`bodyEl?.scrollTop` 后 `toggleFullscreen`）、`:613` vs `:636`（studio / sidebar body 是两个元素）；契约
`docs/contracts/client-ui.md:119`「回到进入前位置」。PoC
`pnpm exec vitest run --config runtime/classics-round3/ui-state/vitest.poc.config.ts runtime/classics-round3/ui-state/poc-final-scroll-restore.spec.tsx`
（真实 ResearchFinalTab + 切换 useTabInfo().sidebar.fullscreen）。

## 症状

```text
{"savedScrollTop":500,"bodyAfterReturnScrollTop":0}
AssertionError: scroll position must return to where it was before focus reading
```

侧栏终稿正文滚到 500 → 点「专注阅读」→ 点「返回」/Esc → 新挂载的侧栏 body scrollTop=0，阅读位置丢失。

## 分诊与授权

- 严重级：P1 — 违反 V6.0 S1 明文契约（返回回到进入前滚动位置）；用户每次专注阅读都丢位置。
- 表面 / 边界：client（research-final/ResearchFinalTab） / ② 行为
- DSH 不变量：不适用（UI 交互契约）
- 触及面：pack 公共行为 — 终稿阅读器
- 授权：用户 2026-12-21 直派修复（本轮 goal）
- 批：2026-12-21 classics 第三轮探索 — [classics-round3](../../research/classics-round3/README.md)

## 复现

复现状态：稳定 — `pnpm exec vitest run --config runtime/classics-round3/ui-state/vitest.poc.config.ts runtime/classics-round3/ui-state/poc-final-scroll-restore.spec.tsx`

边界：② 行为（真实组件 + jsdom 滚动值）

```text
{"savedScrollTop":500,"bodyAfterReturnScrollTop":0}
```

## 根因（假设 → 已证）

已证：`readingScrollRef` 在进入时设值，但 effect 在**进入**那次切换就运行（此时 `bodyEl` state 仍是旧侧栏元素），
把位置应用到已 detach 的节点并 `pos.current = null`（`:73`）；返回时 effect 用 studio body（仍是上一次布局的
state）再跑，新的 sidebar body 挂载时 `pos.current` 已是 null，于是从未收到 scrollTop。

## 牵出的失败类

- 同机制第 1 次（布局切换 effect 在 bodyEl state 更新前消费一次性 restore）｜处置：类修 — 只在返回布局且新
  bodyEl 已就位时消费 restore（记录 prevIsFullscreen，或按布局所有权比较）。

## 修法

保存位置后不要在进入 toggle 时清掉；effect 只在 `isFullscreen === false`（从 true 返回）且 `bodyEl` 是当前布局的
body 时应用并清空；bodyEl 替换后触发一次 restore。

## 修复判据

- 侧栏滚到 500 → 进入专注阅读 → 返回 → sidebar body scrollTop === 500。
- Esc 返回同样恢复。
- 首次进入无保存值时不动滚动（负控）。

## 修复关联

已修（2026-12-21）——见「修复落地」。

## 修复落地（2026-12-21）

审查：通过 — agent 自审（2026-12-21；`tests/cockpit/client/final-studio-r2.spec.ts` BUG-935 用例绿）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/research-final/ResearchFinalTab.tsx",
    "tests/cockpit/client/final-studio-r2.spec.ts"
  ],
  "red": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/final-studio-r2.spec.ts -t BUG-935",
    "exit": 1
  },
  "green": {
    "command": "node_modules/.bin/vitest run tests/cockpit/client/final-studio-r2.spec.ts -t BUG-935",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/final-studio-r2.spec.ts"
  }
}
```
