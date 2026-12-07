---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-711：DSH 0.2.2 外部子代理（`mode: 'external'`）在状态页签、工具卡与推理图仍渲染失效的「打开队员会话」跳转按钮

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `team-members.ts` 导出共享谓词 `canOpenMemberSession()` 并统一接入 `StatusActivitySection`、`ResearchToolCard`、`ResearchGraphTab` 与 `useStatusFeed`，三处组件均通过正/负控单测。

## 症状

在 DSH 0.2.2 中，子代理支持 `mode: 'external'`（外部执行型子代理，无本地可继续 `continuable` 子会话）。虽然 `useStatusFeed.ts` 已经排除了 `m.mode === 'external'` 的流订阅，但三个客户端 UI 表面——`StatusActivitySection`（状态页队员折叠行）、`ResearchToolCard`（派发工具卡）、`ResearchGraphTab` / `NodeCard`（推理脉络负责人按钮）——依然对 `mode === 'external'` 的队员渲染了可点击的「打开队员会话」跳转按钮，点击后会硬构造 `{ mode: 'continuable', childSessionId }` 去打开不存在的本地子会话。

## 分诊与授权

- 严重级：P1 — DSH 0.2.2 迁移回归：对无本地会话的外部子代理暴露死链接/错误模式跳转，违反 honest controls 原则
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/StatusActivitySection.tsx`、`ResearchToolCard.tsx`、`ResearchGraphTab.tsx` / ② 客户端单测
- DSH 不变量：honest controls · 对齐 DSH 0.2.2 `mode: 'external'` 子代理语义（仅 `continuable` / 非 `external` 成员允许打开本地子会话）
- 授权：用户 2026-12-07 显式授权自主探索发现、修复并归档 P0/P1 缺陷
- 批：2026-12-07 DSH 0.2.2 UI/UX 第三轮探索性测试修复批（BUG-703…713）

## 复现

复现状态：稳定 — 构造 `mode: 'external'` 的 `DerivedTeamMember` 渲染 `StatusActivitySection`、`ResearchToolCard`、`ResearchGraphTab` 100% 复现
边界：② 客户端单测

1. 在会话事件中包含 `subagent/spawn` 且 `mode: 'external'` 的队员记录；
2. 渲染 `StatusActivitySection`、`ResearchToolCard`（delegation 卡片）与 `ResearchGraphTab`（展开对应节点）；
3. 观察三处均渲染了 `[data-testid="status-open-member"]` / `[data-testid="tool-card-open-member"]` / 负责人跳转按钮。

## 根因（已证）

- `src/lib/events/team-members.ts` 已正确把 `mode: 'external'` 保留在 `DerivedTeamMember.mode` 上，`useStatusFeed.ts:123` 也已过滤 `m.mode !== 'external'`；
- 但三处 UI 渲染点各自只判断 `openMember !== undefined` / `matchedMember !== undefined`，未检查 `member.mode !== 'external'`（也没有共享的纯谓词）。

## 牵出的失败类

- 同机制第 1 次｜处置：类修 — 在 `src/lib/events/team-members.ts` 导出共享纯谓词 `canOpenMemberSession(member)`（`member.mode !== 'external'`），并统一接入 `StatusActivitySection.tsx`、`ResearchToolCard.tsx`、`ResearchGraphTab.tsx`（含 `openOwner` 内部防御）以及 `useStatusFeed.ts`，一处事实四处消费。

## 修法

1. `src/lib/events/team-members.ts`：导出 `canOpenMemberSession(member: Pick<DerivedTeamMember, 'mode'>): boolean`；
2. `research-status/StatusActivitySection.tsx`：仅在 `canOpenMemberSession(m)` 时渲染 `headerAccessory` 跳转按钮；
3. `ResearchToolCard.tsx`：仅在 `matchedMember !== undefined && canOpenMemberSession(matchedMember)` 时渲染 `tool-card-open-member` 按钮；
4. `ResearchGraphTab.tsx`：仅在 `node.member !== undefined && canOpenMemberSession(node.member)` 时向 `NodeCard` 传 `onOpenOwner`，同时在 `openOwner` 内做前置守卫；
5. `useStatusFeed.ts`：复用到同一谓词 `canOpenMemberSession`；
6. 增补先红后绿单测覆盖全部三处 UI 表面。

## 修复判据

1. 新增 `BUG-711` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 三处组件对 `mode: 'external'` 队员均不渲染本地会话跳转按钮，对普通 `continuable` 队员保持正常跳转；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/lib/events/team-members.ts` 导出 `canOpenMemberSession()`，`StatusActivitySection.tsx`、`ResearchToolCard.tsx`、`ResearchGraphTab.tsx` 与 `useStatusFeed.ts` 统一消费该谓词屏蔽 `mode === 'external'` 子代理的本地子会话跳转与订阅；`tests/cockpit/client/final-studio-r2.spec.mjs` 与 `tests/cockpit/client/research-status/status-feed-behavior.spec.mjs` 增补先红后绿正负控永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/lib/events/team-members.ts",
    "packages/deep-research-pack/src/client/research-status/StatusActivitySection.tsx",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/ResearchToolCard.tsx",
    "packages/deep-research-pack/src/client/ResearchGraphTab.tsx",
    "tests/cockpit/client/final-studio-r2.spec.mjs",
    "tests/cockpit/client/research-status/status-feed-behavior.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-711\" tests/cockpit/client/research-status/status-state.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-711：team-members 必须导出共享谓词 canOpenMemberSession ('undefined' !== 'function')"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/final-studio-r2.spec.mjs"
  }
}
```
