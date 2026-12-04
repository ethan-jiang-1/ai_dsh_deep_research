---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-634：冷对账重命名后立即广播 `agentAvailable: false` 摘要，覆盖 `rename()` 刚拉起的 `agentAvailable: true` 活会话状态

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — reconcileColdSessions 在 sessionController.rename 后不发射 agentAvailable:false 缓存摘要覆盖 live 态，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
在 `reconcileColdSessions`（`index.ts:219-242`）为无标题冷会话补齐标题时，第 219 行先调用 `host.sessionController.rename(...)`。DSH 的 `sessionController.rename` 内部会调用 `resolveAgent(sessionId)` 恢复/激活活会话，并立即向前端广播 `{ agentAvailable: true, projections: { kind: 'live', ... } }` 的 `api-session/added` 事件；紧接着第 241 行插件又无条件发出一条由 `buildColdSessionSummary()` 构造的 `api-session/added`，而该函数硬编码 `agentAvailable: false`（`session-title-fallback.ts:291`），直接把刚激活的活会话在客户端覆写成 `agentAvailable: false` / `kind: 'cached'`。

## 分诊与授权
- 严重级：P1 — 冷启动对账重命名后覆盖真实 `agentAvailable: true` 在线态，导致客户端侧栏/会话列表认为该会话无可用 agent
- 表面 / 边界：`packages/deep-research-pack/src/index.ts`（219–242 行）、`session-title-fallback.ts`（第 291 行）对比 `vendor/dsh/packages/api/session-controller/src/commands.ts`（199–207 行）与 `index.ts`（191–203 行） / 真实 DSH Host 事件总线边界
- DSH 不变量：单一事件真相 — 不得在 `sessionController.rename` 已发活会话事件后用硬编码 `agentAvailable: false` 的缓存摘要覆盖
- 触及面：none — Host 冷对账事件广播缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 监听真实 `ctx.on('api-session/added')`，运行 `reconcileColdSessions` 触发冷重命名。
边界：`host plugin` / `api-session/added` 事件流边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.json" node --import tsx/esm -e "
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from './vendor/dsh/vendor/cordis/src/index.ts'
import StorageHub from './vendor/dsh/packages/storage/storage/src/index.ts'
import * as StorageJson from './vendor/dsh/packages/storage/storage-json/src/index.ts'
import * as StorageDomain from './vendor/dsh/packages/storage/storage-domain/src/index.ts'
import SessionStore, { SessionId, SESSION_FORMAT_VERSION } from './vendor/dsh/packages/core/session/src/index.ts'
import SessionProjectionRegistry from './vendor/dsh/packages/session/session-projection/src/index.ts'
import SessionProjectionCache from './vendor/dsh/packages/session/session-projection-cache/src/index.ts'
import SessionTitleService from './vendor/dsh/packages/session/session-title/src/index.ts'
import { applySessionListMetadata } from './vendor/dsh/packages/api/session-controller/src/list.ts'
import { createUserMessage } from './vendor/dsh/packages/llm/llm/src/index.ts'
import { apply, inject } from './packages/deep-research-pack/src/index.ts'

const root = mkdtempSync(join(tmpdir(), 'dr-bug4-'))
try {
  const ctx = new Context()
  await ctx.plugin(StorageHub).await()
  await ctx.plugin(StorageJson, { root: join(root, 'storages') }).await()
  await ctx.plugin(StorageDomain, { backend: 'json' }).await()
  await ctx.plugin(SessionStore).await()
  await ctx.plugin(SessionProjectionRegistry).await()
  await ctx.plugin(SessionProjectionCache, { writeEveryEvents: 200, writeIntervalMs: 5000 }).await()
  await ctx.plugin(SessionTitleService, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 }).await()
  ctx.sessionProjections.register({
    key: 'sessionListMetadata', stateSchema: { parse: (v) => v },
    init: () => ({ blank: true, lastPromptAt: null }), apply: applySessionListMetadata,
    wire: { viewSchema: { parse: (v) => v }, view: (s) => s }, stateVersion: 1,
  })
  const sid = SessionId('s-bug4')
  const header = { version: SESSION_FORMAT_VERSION, id: sid, createdAt: 1000, cwd: '/ws', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' }
  const coldEvents = [
    { type: 'user/message', seq: 0, time: 1001, surfaceOp: 'append', data: createUserMessage({ content: [{ type: 'image', attachment: { id: 'a1', mediaType: 'image/png', bytes: 10, sha256: '00' } }], source: { kind: 'user' } }) },
    { type: 'turn/start', seq: 1, time: 1002, data: { turn: 1 } },
    { type: 'turn/end', seq: 2, time: 1003, data: { turn: 1 } },
  ]
  const emitted = []
  ctx.on('api-session/added', (summary) => emitted.push({ sessionId: summary.sessionId, agentAvailable: summary.agentAvailable, kind: summary.projections?.kind }))
  ctx.provide('sessionQuery', { listSessions: async () => [{ header, formatStatus: 'current' }] })
  ctx.provide('sessionController', {
    inspect: async () => ({ meta: header, inheritedEventCount: 0, events: coldEvents }),
    rename: async ({ sessionId, title }) => {
      const live = ctx.sessions.create(sessionId, { seed: coldEvents, meta: { cwd: '/ws', agentPreset: 'lead' } })
      const accepted = ctx.sessionTitle.rename(live, title)
      ctx.emit('api-session/added', { sessionId, updatedAt: 1003, agentAvailable: true, formatStatus: 'current', running: false, blank: false, cwd: '/ws', projections: { kind: 'live', asOfSeq: accepted.eventSeq, values: { title: accepted.title } } })
      return { title: accepted.title, seq: accepted.eventSeq }
    },
  })
  await ctx.plugin({ inject, apply }).await()
  await new Promise(r => setTimeout(r, 150))
  console.log('A4:', emitted)
  await ctx.fiber.dispose()
} finally { rmSync(root, { recursive: true, force: true }) }
"
```

实测输出：
```
A4: [
  { sessionId: 's-bug4', agentAvailable: true, kind: 'live' },
  { sessionId: 's-bug4', agentAvailable: false, kind: 'cached' }
]
```

## 根因（假设 → 已证）
已证：`index.ts:241` 在 `rename()` 已通过 DSH `sessionController` 广播 `agentAvailable: true` 之后，仍再次发出 `buildColdSessionSummary()`（硬编码 `agentAvailable: false`、`kind: 'cached'`）覆盖前者。

## 牵出的失败类
外围插件绕过 DSH `sessionController` 状态查询、直接二次发出硬编码 `agentAvailable: false` 的缓存摘要事件。

## 修法

src/index.ts 跟踪 renamedLive，当 rename 成功广播活跃态后跳过后续 buildColdSessionSummary 发射。

## 修复判据

tests/pack/contract/host-session-titles.spec.mjs BUG-634 红→绿。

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
    "output": "✖ BUG-634 reconcileColdSessions：sessionController.rename 唤醒并广播 live 状态后不得再发 agentAvailable:false 缓存摘要覆盖"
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
