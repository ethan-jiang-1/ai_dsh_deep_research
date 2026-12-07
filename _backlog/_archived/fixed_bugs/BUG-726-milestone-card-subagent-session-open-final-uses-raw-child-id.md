---
status: 已修
severity: P1
opened: 2026-12-07
closed: 2026-12-07
---

# BUG-726：`ResearchMilestoneCard` 在队员子会话内点击「阅读终稿」透传裸子会话 id 给 `openFinal`，触发 Host subagent 地址拒收失败

> 严重级别：P1｜发现：2026-12-07｜状态：已修 — `ResearchMilestoneCard` 统一经 `sessionHookOf` + `useObservedSessionId` 解析父 Lead ID 作为资源归属，保留子会话 ID 作 `expectedSessionId`。

## 症状

`BUG-653` 修复了 `ResearchStatusTab`、`ResearchHeaderPill` 与 `watchDelivery` 在队员子会话内将观测目标回溯至持久父 Lead 会话的问题，但遗漏了同样消费 `useObservedSessionId` 边界的 `ResearchMilestoneCard`（`conversation.chat.turnTail`）。若在队员子会话的回放/对话流里渲染了里程碑「阅读终稿（`openFinal`）」按钮并被点击，`props.openFinal(props.sessionId, m.path)` 会用子会话裸 id 拼接 `dsh-resource://session/<childId>/file/...` 发往 Host `workspaceFiles`，触发 Host 地址守卫拒收错误，且因传入的 `expectedSessionId` 默认等同于被改写的父 id 无法自动对齐。

## 分诊与授权

- 严重级：P1 — `BUG-653` 同家族观察面未收口完的 subagent 裸 id 越权地址调用漏洞
- 表面 / 边界：`packages/deep-research-pack/src/client/ResearchMilestoneCard.tsx` / ② 客户端单测
- DSH 不变量：队员子会话观察/文件读取地址必须统一回溯持久父 Lead 会话（`useObservedSessionId`），同时保持 `expectedSessionId` 为当前实际挂载在右栏上的 `props.sessionId`
- 授权：用户 2026-12-07 显式授权静默自主探索发现、修复并归档本轮 P0/P1 缺陷

## 复现

复现状态：稳定 — 对比 `ResearchHeaderPill.tsx:54-55,195`、`session-observation.ts` 与 `ResearchMilestoneCard.tsx:49-53` 100% 复现
边界：② 客户端组件单测

1. 以队员子会话环境（`sessionId: 'child-scout-1'`, `useSession` 返回 `subagent.address.parentSessionId = 'lead-root-1'`）渲染含 `delivered` 里程碑的 `ResearchMilestoneCard`；
2. 点击「阅读终稿」按钮；
3. 实测 `props.openFinal` 收到首个参数为 `'child-scout-1'` 而非 `'lead-root-1'`，且未传入第 3 个参数 `expectedSessionId = 'child-scout-1'`。

## 根因（已证）

- `packages/deep-research-pack/src/client/ResearchMilestoneCard.tsx:53` 直接执行 `props.openFinal(props.sessionId as SessionId, m.path)`，既没有经 `useObservedSessionId(props.useSession, props.sessionId)` 将资源归属解析为父 Lead 会话，也未保留第 3 参 `props.sessionId` 作为当前挂载会话的 `expectedSessionId`（对照 `ResearchHeaderPill.tsx:195` 的正确范式：`openFinal(sessionId, deliveredPath, ownSessionId)`）。

## 牵出的失败类

- 同机制第 2 次（承接 BUG-653）｜处置：彻底收口 — 确认全 `src/client/` 所有 `openFinal` / `openEvidence` / `follow` / `runSource` 调用点全部通过 `useObservedSessionId` 解算父 Lead，补齐最后一处缺口 `ResearchMilestoneCard.tsx`。

## 修法

1. `packages/deep-research-pack/src/client/ResearchMilestoneCard.tsx`：
   - 复用 `./session-observation.ts` 的 `useObservedSessionId` 与 `SessionSnapshotHook`；
   - 更新 `ResearchMilestoneCardInjected.openFinal` 签名为 `(sessionId: SessionId, path: string, expectedSessionId?: SessionId) => void`（与 `index.ts:471` 注入的真实 `openFinal` 完全一致）；
   - 点击「阅读终稿」时以 `observedSessionId` 作资源归属会话、以 `props.sessionId` 作 `expectedSessionId`：`props.openFinal(observedSessionId, m.path, props.sessionId)`；
2. `tests/cockpit/client/research-turn.spec.mjs`：增补 `BUG-726` 先红后绿单测，覆盖普通会话与队员子会话双路径。

## 修复判据

1. 新增 `BUG-726` 单测修复前实跑报红（exit 1），修复后转绿（exit 0）；
2. 队员子会话内点击里程碑「阅读终稿」把 `leadSessionId` 作为资源归属、把 `childSessionId` 作为 `expectedSessionId`；普通会话保持不变；
3. `pnpm verify && pnpm test` 全绿。

## 修复关联

- 落地：`packages/deep-research-pack/src/client/dsh-seam.ts` 导出 `sessionHookOf(props)`；`ResearchMilestoneCard.tsx` 解析 `observedSessionId = useObservedSessionId(sessionHookOf(props), props.sessionId)` 并传 `(observedSessionId, m.path, props.sessionId)` 给 `openFinal`；`tests/cockpit/client/research-turn.spec.mjs` 增补先红后绿永久守卫。

## 修复落地（2026-12-07）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/dsh-seam.ts",
    "packages/deep-research-pack/src/client/ResearchMilestoneCard.tsx",
    "tests/cockpit/client/research-turn.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern=\"BUG-726\" tests/cockpit/client/research-turn.spec.mjs",
    "exit": 1,
    "output": "AssertionError [ERR_ASSERTION]: BUG-726：队员子会话点击阅读终稿必须以父 Lead ID 为资源归属，并以子会话 ID 为 expectedSessionId"
  },
  "green": {
    "command": "pnpm test && pnpm test:vendor && pnpm verify",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-turn.spec.mjs"
  }
}
```
