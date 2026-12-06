---
status: 已修
severity: P2
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-683：ResearchGraphTab.resolveExec 忽略 0.2.2 TeamTaskView.ownerId 且未复用 member.running 回退

> 严重级别：P2｜发现：2026-12-07｜状态：已修 — ResearchGraphTab 与 plan-graph 补齐 ownerId 解析与 summaries.running 回退，去向：none — 局部 UI 成员关联修复，审查：agent（2026-12-07）

## 症状

在「推理脉络（ResearchGraphTab）」中，当 `0.2.2` `agentTeam` 投影的 `TeamTaskView` 存在 `ownerId` 但 `ownerName` 缺席（上游注释明确说明历史匿名 owner 无 `ownerName`）或 `ownerName` 为完整 agent 路径与 `subagentCatalog` 显示名不同时：
1. 节点无法关联到对应的 `DerivedTeamMember`，导致「打开负责人会话」按钮（`onOpenOwner`）静默消失；
2. 当 `useSessionStatus` 尚未推送而 `useSessions.byId[id].running` 已为 `true` 时，节点 `running` 读到 `undefined`，与 `StatusActivitySection` 及 `deriveTeamMembers` 的忙闲口径不一致。

## 分诊与授权

- 严重级：P2 — 边界场景下观察面负责人跳转与运行态指示降级，不影响主路径数据正确性
- 表面 / 边界：client（`packages/deep-research-pack/src/client/ResearchGraphTab.tsx`） / ② 行为（组件/纯函数单测）
- DSH 不变量：不适用
- 触及面：none — 局部 UI 成员关联修复
- 授权：自授权（P1/P2 修理型修复）
- 批：none

## 复现

复现状态：稳定 — 读码实证 + 可直接通过组件渲染测试稳定复现
边界：② 行为（`ResearchGraphTab.tsx:128-180` 对照 `vendor/dsh/packages/team/agent-team/src/types.ts:86-88`）

```sh
TSX_TSCONFIG_PATH=./tsconfig.tsx.json node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs -e '
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ResearchGraphTab } from "./packages/deep-research-pack/src/client/ResearchGraphTab.tsx";
import { translateZh } from "./packages/deep-research-pack/src/lib/shared/i18n.ts";
const snapshot = {
  byId: { child1: { id: "child1", running: true } },
  projectionsBySession: {
    lead1: {
      values: {
        subagentCatalog: [{ id: "child1", name: "scout-1", label: "侦察", mode: "continuable" }],
        agentTeam: { enabled: true, tasks: [{ id: "W1.1", revision: 1, subject: "S1", description: "", status: "in_progress", blockedBy: [], writeScopes: [], ownerId: "child1", ready: true, writeScopeWarnings: [] }] },
      },
    },
  },
};
const html = renderToStaticMarkup(React.createElement(ResearchGraphTab, {
  sessionId: "lead1",
  useSession: (sel) => sel({ subagent: null }),
  useSessions: (sel) => sel(snapshot),
  useSessionStatus: (sel) => sel(new Map()),
  follow: async function* () {},
  readFile: async () => ({ ok: false, reason: "absent" }),
  listDir: async () => ({ ok: false, reason: "absent" }),
  openOwner: () => {},
  t: translateZh,
}));
assert.ok(html.includes("scout-1") || html.includes("打开"), "expected ownerId-only task to resolve catalog member");
'
```

## 根因（已证）

- `vendor/dsh/packages/team/agent-team/src/types.ts:86-88`：`TeamTaskView` 同时携带 `ownerId?: SessionId` 与 `ownerName?: string`（后者在匿名历史 owner 场景下缺席，且为不可变 agent 路径）；
- `packages/deep-research-pack/src/client/ResearchGraphTab.tsx:128-135, 174-180` 仅按 `member.name` 建 `memberByName`，`resolveExec` 只查 `memberByName.get(owner)` 忽略 `task.ownerId`，且 `running` 直接取 `statuses.get(member.id)?.running` 未复用 `member.running`（`deriveTeamMembers` 已按 `(statuses.get(id)?.running ?? summaries[id]?.running) === true` 计算）。
- DSH 不变量：不适用。

## 牵出的失败类

- 同机制第 1 次｜处置：实例修 — 仅 `ResearchGraphTab.tsx` 存在按名查找忽略 `ownerId` 的局部逻辑（`StatusActivitySection` 直接遍历 `members`，`ResearchToolCard` 已走 `matchCatalogMember` 支持 `name || id`）。

## 修法

在 `ResearchGraphTab.tsx` 中同时维护 `memberById`（`Map<string, DerivedTeamMember<SessionId>>`）：
1. `resolveExec` 优先通过 `task?.ownerId !== undefined ? memberById.get(task.ownerId) : undefined` 定位成员，缺失时再回退 `ownerName` / `fallbackOwner` 查 `memberByName`；
2. `owner` 展示名优先 `task?.ownerName ?? member?.name ?? fallbackOwner`；
3. `running` 优先 `statuses.get(member.id)?.running ?? summaries[member.id]?.running`（或直接读 `member.running`），并在 `tests/cockpit/client/research-graph/` 补充 `ownerId`-only 与 `summaries` 回退单测。

## 修复判据

1. 仅带 `ownerId`（无 `ownerName`）或 `ownerName` 为路径前缀的 `TeamTaskView` 均能解析到目录成员、展示正确运行态并渲染 `onOpenOwner` 入口；
2. 负控：`ownerId` 与 `ownerName` 均缺席的未分配任务不误绑定任何成员；
3. `pnpm test` 与 `pnpm typecheck` 全绿。

## 修复关联

- 落地：`ResearchGraphTab.tsx` 新增 `memberById` 查找并优先消费 `task.ownerId`，`running` 回退 `summaries[member.id]?.running`，同时修复未映射任务区与 `plan-graph.ts:331` 兄弟点。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/ResearchGraphTab.tsx",
    "packages/deep-research-pack/src/lib/plan/plan-graph.ts",
    "tests/cockpit/client/research-graph/dag-map.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-graph/dag-map.spec.mjs",
    "exit": 1,
    "output": "AssertionError: 仅带 ownerId 的任务必须解析并展示目录成员名 scout-1 (W1.1 ... owner：未指派)"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test tests/cockpit/client/research-graph/dag-map.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-graph/dag-map.spec.mjs"
  }
}
```
