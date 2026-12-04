---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-631：Host 活会话 `turn/end` 标题回退在 `session/event` 派发栈内同步调用 `sessionTitle.rename`，必撞重入报错并中止在途 LLM 命名

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — Host turn/end 兜底命名改用 queueMicrotask 写 fallback 事件，避免重入崩溃与中止 LLM 命名，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`packages/deep-research-pack/src/index.ts:370-399` 订阅了 `scoped.on('session/event', ...)`，试图在 `turn/end` 时为无标题活会话执行 `scoped.sessionTitle.rename(session, fallbackTitle)` 兜底。但 `SessionTitleService.rename()` 内部会同步调用 `session.append('session/title', ...)`，而在 `session/event` 发布回调栈内重入追加事件会被 DSH `Session.publicationEntry()` 直接拦截并抛错：`Error: session append cannot reenter while another append is being published`，导致活会话标题兜底 100% 失败；更严重的是 `SessionTitleService.rename()` 在 `session.append` 之前先执行 `this.supersede(...)`，还会把正在进行的自动 LLM 命名请求中止掉。

## 分诊与授权
- 严重级：P1 — 活会话 `turn/end` 标题回退代码路径必定抛重入异常失效，且误杀在途 LLM 自动命名
- 表面 / 边界：`packages/deep-research-pack/src/index.ts`（370–399 行）对比 `vendor/dsh/packages/session/session-title/src/index.ts`（407–422 行）与 `vendor/dsh/packages/core/session/src/index.ts`（865 行） / 真实 DSH Host 插件边界
- DSH 不变量：registrations are effects / 会话事件发布不可重入 — 在 `session/event` listener 内不得同步写回同一个 `session`
- 触及面：none — Host 插件活会话标题回退调用时序缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 启动真实 DSH `SessionStore` + `SessionTitleService` + pack 插件，向无标题会话追加首条消息与 `turn/start` + `turn/end`。
边界：`host plugin` / 真实 DSH `SessionStore` + `SessionTitleService` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.json" node --import tsx/esm -e "
import { Context } from './vendor/dsh/vendor/cordis/src/index.ts'
import SessionStore, { SessionId } from './vendor/dsh/packages/core/session/src/index.ts'
import SessionProjectionRegistry from './vendor/dsh/packages/session/session-projection/src/index.ts'
import SessionTitleService from './vendor/dsh/packages/session/session-title/src/index.ts'
import { createUserMessage } from './vendor/dsh/packages/llm/llm/src/index.ts'
import { apply, inject } from './packages/deep-research-pack/src/index.ts'

const ctx = new Context()
const warns = []
ctx.logger = () => ({ warn: (m) => warns.push(m), info: () => {} })
await ctx.plugin(SessionStore).await()
await ctx.plugin(SessionProjectionRegistry).await()
await ctx.plugin(SessionTitleService, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 }).await()
await ctx.plugin({ inject, apply }).await()
await new Promise(r => setTimeout(r, 20))

const s1 = ctx.sessions.create(SessionId('s-bug1a'), { meta: { cwd: '/tmp/ws', agentPreset: 'lead' } })
s1.append('user/message', createUserMessage({ content: [{ type: 'image', attachment: { id: 'a1', mediaType: 'image/png', bytes: 10, sha256: '00' } }], source: { kind: 'user' } }), { surfaceOp: 'append' })
s1.append('turn/start', { turn: 1 })
s1.append('turn/end', { turn: 1 })
console.log('A1:', { title: ctx.sessionTitle.get(s1), warns })
await ctx.fiber.dispose()
"
```

实测输出：
```
A1: {
  title: undefined,
  warns: [
    'BUG-514 live session title fallback failed: {"sessionId":"s-bug1a","eventType":"turn/end","error":"Error: session append cannot reenter while another append is being published"}'
  ]
}
```

## 根因（假设 → 已证）
已证：`index.ts:370-399` 在 `scoped.on('session/event', ...)` 同步回调中直接调用 `scoped.sessionTitle.rename()`，违反 `Session.publicationEntry()` 非重入铁律（且未微任务/事件循环排队，未等待或避让进行中的 LLM 命名）。

## 牵出的失败类
在 `session/event` 监听器里同步触发同会话写入，仅靠单元测试 mock 假 `sessionTitle.rename` 蒙混过关而未在真 DSH `SessionStore` 验证（影子契约失效）。

## 修法

src/index.ts 通过 queueMicrotask 脱离 Session 同步发布栈并向真会话 append { kind: "fallback" } 非置顶标题，不再调 supersede 的 rename()。

## 修复判据

tests/pack/contract/host-session-titles.spec.mjs BUG-631 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/index.ts",
    "tests/pack/contract/host-session-titles.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/contract/host-session-titles.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-631 host-session-titles：真实 SessionStore + SessionTitleService 下 turn/end 异步兜底不重入崩溃，也不中止在途 LLM 命名"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/contract/host-session-titles.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/contract/host-session-titles.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
