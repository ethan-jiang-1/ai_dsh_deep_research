---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-653：经 `openMember` 打开队员子会话后，`ResearchStatusTab`、`ResearchHeaderPill`、`delivery-watch` 与 `ResearchConfigTab` 全部因裸用子会话 ID 触发 `RemoteError` 崩溃

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — 修复并归档，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在「研究状态」「研究图谱」或工具卡中点击「打开队员会话」（`openMember`）切入 `origin === 'subagent'` 的队员子会话后，除 `ResearchGraphTab` 外的全部研究观察面与配置面全部报错失效：
1. 「研究状态」页签（`ResearchStatusTab`）渲染红错（`data-research-face="error"`）：`RemoteError: subagent Sessions require their durable parent address`；
2. 顶栏胶囊（`ResearchHeaderPill`）消失（返回 `null`），且 `ResearchHeaderPill`、`ResearchStatusTitle` 与 `delivery-watch` 在浏览器控制台连续报出未处理的 `RemoteError: subagent Sessions require their durable parent address`；
3. 「研究配置」页签（`ResearchConfigTab`）静默吞掉该 `RemoteError` 并误报「本会话暂无研究——选一条打法交给 Lead」，若点击「选方法（发给 Lead）」，直接向队员子会话发送指令并失败：`发送失败，草稿已保留：RemoteError: session "..." is owned by subagent routing`。

## 分诊与授权
- 严重级：P1 — 核心 Lead→Teammate 队员排查链路打开子会话后所有研究观察页签崩溃且允许误发 Lead 指令到只读路由子会话
- 表面 / 边界：`packages/deep-research-pack/src/client/research-status/useStatusFeed.ts`（116 行）、`ResearchStatusTab.tsx`（468 行）、`ResearchHeaderPill.tsx`（59 行）、`delivery-watch.ts`（47 行）、`research-config/useConfigFeed.ts`（134, 163, 236 行） / 真实 Chromium + `vendor/dsh` subagent 会话边界
- DSH 不变量：双地址与父会话路由契约（`vendor/dsh/packages/api/session-controller/src/history.ts:348-352` 强制子会话必须使用 `{ kind: 'subagent', parentSessionId, childSessionId }` 或在观察面回溯父 Lead 会话）
- 触及面：none — 客户端观察面遗漏 `subagent` 路由/父会话映射
- 授权：自授权（P1 修理型修复）
- 批：batch-2026-12-05 — 同批卡：BUG-640…656；批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 复现
复现状态：稳定 — 真实 Chromium + DSH Web 会话种子含活跃 `team/member` 与 `subagent` 队员子会话，点击 `[data-testid="status-open-member"]` 切入队员会话并打开「研究状态」「研究配置」页签及点击「选方法」。
边界：`client` / 右栏观察面与配置面真浏览器边界 —
命令：`node --import tsx/esm runtime/smoke-workspace/exp-s2/wave3-browser.mjs` 与 `node --import tsx/esm runtime/smoke-workspace/exp-s2/wave3-verify-remaining.mjs`

实测输出：
```text
Status tab: face='error', RemoteError: subagent Sessions require their durable parent address
Console errors:
  [research-final] 交付监听流失败 RemoteError: subagent Sessions require their durable parent address
  [ResearchStatusTab] 活标题流失败 RemoteError: subagent Sessions require their durable parent address
Config tab after picking method:
  发送失败，草稿已保留：RemoteError: session "session-showcase-scout-0001" is owned by subagent routing
```

## 根因（假设 → 已证）
已证：`vendor/dsh/packages/api/session-controller/src/history.ts:348-352` 在 `validateAddress` 中规定 `address.kind === 'session'` 且 `header.origin === 'subagent'` 时直接抛出 `RemoteError('session/agent-busy', 'subagent Sessions require their durable parent address')`。`ResearchGraphTab.tsx:87` 正确通过 `props.useSession((snapshot) => snapshot.subagent?.address.parentSessionId) ?? props.sessionId` 映射父 Lead 会话；而 `useStatusFeed.ts:116`、`ResearchStatusTab.tsx:468`、`ResearchHeaderPill.tsx:59`、`delivery-watch.ts:47`、`useConfigFeed.ts:134,163,236` 全部直接以裸 `sessionId` 调用 `follow(sessionId)`（且 `useConfigFeed.ts:236` 将 `sendInstruction` 发向子会话本身）。

## 牵出的失败类
- 同机制第 1 次｜处置：统一客户端 `subagent` 父地址/父 Lead 会话解算 helper 并覆盖全部右栏/顶栏/监听组件。

## 修法

新增 `session-observation.ts` 作为快照投影唯一家（`parentSessionIdOf` / `sessionRunningOf` / `useObservedSessionId`）；状态、活标题、配置、顶栏胶囊统一解算父 Lead 会话；交付监听对 `origin === subagent` 的会话不开流（`isObserverOnly`）。


## 修复判据

- `openMember` 进入队员子会话后：研究状态、研究配置、顶栏胶囊、交付监听零 `RemoteError: subagent Sessions require their durable parent address`；配置页签的「选方法（发给 Lead）」发往父 Lead 而非子会话。
- 负控：普通会话仍观察自身（`parentSessionId` 缺席即回退自身）；父地址存在时不再开子会话流。
- 守卫 = BUG-653 例（解算契约 + 胶囊/状态页真实 follow 目标 + 交付监听跳过 + 四文件源码契约）。


## 修复关联

- 落地：同批红→绿修复（见 `## 修复落地`）；去向：implemented — 批 Note
- 批 Note：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch](../settled_issues/2026-12-05-cockpit-shortcuts-fs-refs-17-bug-batch.md)

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/client/session-observation.ts",
    "packages/deep-research-pack/src/client/research-status/useStatusFeed.ts",
    "packages/deep-research-pack/src/client/ResearchStatusTab.tsx",
    "packages/deep-research-pack/src/client/ResearchConfigTab.tsx",
    "packages/deep-research-pack/src/client/ResearchHeaderPill.tsx",
    "packages/deep-research-pack/src/client/delivery-watch.ts",
    "packages/deep-research-pack/src/client/index.ts",
    "packages/deep-research-pack/src/client/dsh-seam.ts",
    "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-653\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 1,
    "output": "顶栏胶囊必须观察父 Lead 会话（裸子会话 id 会被 host 地址守卫拒）"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/tsconfig.tsx.json\" node --import tsx/esm --import ./tests/cockpit/css-module-helpers.mjs --test --test-name-pattern \"BUG-653\" tests/cockpit/client/research-bugs-640-656.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/cockpit/client/research-bugs-640-656.spec.mjs"
  }
}
```
