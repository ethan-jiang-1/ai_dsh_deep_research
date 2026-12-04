---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-633：冷启动回退 `buildProjectionSafeEvents` 原样复制未校验的 `user/message`，`coldSnapshot` 必抛 `TypeError` 放弃整条恢复

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — buildProjectionSafeEvents 补齐缺失 source 的旧 user/message 且冷对账隔离单条 fallback 异常，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
当 `sessionController.inspect()` 或首轮 `coldSnapshot()` 因历史/损坏会话日志失败时，`reconcileColdSessions`（`index.ts:165-182, 201-212`）退回到 `buildProjectionSafeEvents()` 构建“安全事件前缀”，再直接传给 `host.sessionProjectionCache.coldSnapshot(header, 0, safeEvents)`（且此次调用未包 `try/catch`）。然而 `buildProjectionSafeEvents` 原样保留了历史 `user/message` 的 `event.data`，未补齐/校验 `data.source` 与 `data.content`；DSH 投影器（`applySessionListMetadata` 读 `data.source.kind`、`titleInput` 读 `data.source.kind` 与 `data.content.filter`）直接抛出 `TypeError: Cannot read properties of undefined (reading 'kind')`，触发外层 `catch` 跳过整条会话，导致冷投影恢复与标题兜底同时失败。

## 分诊与授权
- 严重级：P1 — 专门用于兜底受损历史会话日志的 `safeEvents` 路径遇到缺 `source` 的旧事件直接 `TypeError` 崩溃并放弃整条会话恢复
- 表面 / 边界：`packages/deep-research-pack/src/index.ts`（165–182, 201–212 行）、`session-log-fallback.ts`（249–251 行）对比 `vendor/dsh/packages/api/session-controller/src/list.ts`（52 行） / 真实 `SessionProjectionCache` 边界
- DSH 不变量：fail-loud 与真格式校验 — 所谓“安全事件前缀”必须真实满足下游 DSH 投影器读取的 schema 约束
- 触及面：none — Host 冷对账安全前缀构造与容错缺失
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 构造缺 `seq: 1` 且含旧版无 `source` `user/message` 的 `session.v4.jsonl`，运行真实 `SessionProjectionCache` + `apply` 冷对账。
边界：`host plugin` / 真实 `SessionProjectionCache` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.json" node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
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
import { apply, inject } from './packages/deep-research-pack/src/index.ts'

const root = mkdtempSync(join(tmpdir(), 'dr-bug3-'))
try {
  const sdir = join(root, 'sessions', '--ws--', 's-bug3')
  mkdirSync(sdir, { recursive: true })
  writeFileSync(join(sdir, 'session.v4.jsonl'), [
    JSON.stringify({ type: 'session', version: 4, id: 's-bug3', createdAt: 1000, cwd: '/ws', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' }),
    JSON.stringify({ type: 'user/message', seq: 0, time: 1001, data: { content: [{ type: 'text', text: 'Legacy research topic' }] } }),
    JSON.stringify({ type: 'turn/start', seq: 2, time: 1002 }),
    JSON.stringify({ type: 'turn/end', seq: 3, time: 1003 }),
  ].join('\n') + '\n')
  const ctx = new Context()
  const warns = []
  ctx.logger = () => ({ warn: (m) => warns.push(m), info: () => {} })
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
  const header = { version: SESSION_FORMAT_VERSION, id: SessionId('s-bug3'), createdAt: 1000, cwd: '/ws', isSeeded: false, delegationDepth: 0, agentPreset: 'lead' }
  ctx.provide('dshHomePath', (seg) => join(root, seg))
  ctx.provide('sessionQuery', { listSessions: async () => [{ header, formatStatus: 'current' }] })
  ctx.provide('sessionController', { inspect: async () => { throw new Error('v4 validation failed: missing seq 1') }, rename: async () => { throw new Error('unexpected') } })
  await ctx.plugin({ inject, apply }).await()
  await new Promise(r => setTimeout(r, 150))
  console.log('A3:', { warns, cached: ctx.sessionProjectionCache.cachedSnapshot(header) })
  await ctx.fiber.dispose()
} finally { rmSync(root, { recursive: true, force: true }) }
"
```

实测输出：
```
A3: {
  warns: [
    'BUG-514 coldSnapshot fell back to safe event prefix: {"sessionId":"s-bug3","error":"Error: session projection \\"title\\" cannot restore across missing seq 1"}',
    `BUG-514 cold session reconcile skipped failed record: {"sessionId":"s-bug3","error":"TypeError: Cannot read properties of undefined (reading 'kind')"}`
  ],
  cached: undefined
}
```

## 根因（假设 → 已证）
已证：`session-log-fallback.ts:249-251` 在 `buildProjectionSafeEvents` 中未对 `user/message` 的 `data.source` / `data.content` 做校验或归一化，`index.ts:201-212` 第二次 `coldSnapshot` 未包 `try/catch` 且直接被 `TypeError` 击穿退出整条冷恢复。

## 牵出的失败类
回退净化函数只洗了部分事件（如跳过 gap/session/title）而假定旧 `user/message` 字段齐备，导致二次回退继续崩溃。

## 修法

session-log-fallback.ts 规范化旧 user/message 默认 source；src/index.ts reconcileColdSessions 用 try/catch 包裹单条 fallback coldSnapshot。

## 修复判据

tests/pack/contract/host-session-titles.spec.mjs BUG-633 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/session-log-fallback.ts",
    "packages/deep-research-pack/src/index.ts",
    "tests/pack/contract/host-session-titles.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/contract/host-session-titles.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-633 session-log-fallback & reconcileColdSessions：补齐缺失 source 的旧 user/message 且单条 fallback 失败不阻断后续对账"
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
