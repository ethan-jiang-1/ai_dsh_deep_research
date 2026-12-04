---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-635：`runStartup` 忽略 `workspaceRegistry.create` 返回的规范路径 `workspace.path`，在 macOS/软链工作区下把会话全部错判为 `orphan`

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — runStartup 统一使用 workspaceRegistry.create 返回的 canonical workspace.path，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
DSH `WorkspaceRegistry.create(resolved.path, title)` 内部通过 `realpathNormalize` 规范化路径（如在 macOS 把 `/var/...` 解析为 `/private/var/...`，或解开用户软链目录），并把规范结果存为 `workspace.path`。但 `packages/deep-research-pack/src/startup/index.ts:72-100` 在拿到返回的 `workspace` 后丢弃了 `workspace.path`，继续把未经 `realpath` 规范化的 `resolved.path` 传给 `sessions.create({ cwd: resolved.path })` 与 `writeSettings({ workspace: resolved.path })`。由于 `resolveRunSessionMatch` 按字符串精确比对 `rowCwd !== targetCwd`，软链或 macOS `/tmp`/`/var` 工作区下的研究会话全部无法匹配当前工作区，被错判为 `{ kind: 'orphan' }`（新建会话与启动复用亦可能撞 `ApiSessionCwdConflict`）。

## 分诊与授权
- 严重级：P1 — 软链目录或 macOS 典型临时/符号链接工作区下，所有启动研究会话的 `cwd` 与工作区 `path` 永久不相等，研究与会话绑定断裂
- 表面 / 边界：`packages/deep-research-pack/src/startup/index.ts`（72–100 行）、`research-projection.ts`（416–417 行）对比 `vendor/dsh/packages/workspace/workspace/src/index.ts`（第 239 行） / 真实 `WorkspaceRegistry` 边界
- DSH 不变量：单一规范路径真值 — 会话创建与设置持久化必须消费 `workspaceRegistry` 返回的规范化 `workspace.path`
- 触及面：none — `runStartup` 工作区路径规范化遗漏
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 创建软链工作区 `link-ws -> real-ws`，通过 `DEEP_RESEARCH_WORKSPACE` 运行 `runStartup` 后调用 `resolveRunSessionMatch`。
边界：`startup` / 真实 `WorkspaceRegistry` + `resolveRunSessionMatch` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.json" node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from './vendor/dsh/vendor/cordis/src/index.ts'
import StorageHub from './vendor/dsh/packages/storage/storage/src/index.ts'
import * as StorageJson from './vendor/dsh/packages/storage/storage-json/src/index.ts'
import * as StorageDomain from './vendor/dsh/packages/storage/storage-domain/src/index.ts'
import SessionStore, { SessionId } from './vendor/dsh/packages/core/session/src/index.ts'
import { WorkspaceRegistry } from './vendor/dsh/packages/workspace/workspace/src/index.ts'
import { runStartup } from './packages/deep-research-pack/src/startup/index.ts'
import { resolveRunSessionMatch, foldResearchRunEvents } from './packages/deep-research-pack/src/lib/events/research-projection.ts'

const root = mkdtempSync(join(tmpdir(), 'dr-bug5-'))
const prevWs = process.env.DEEP_RESEARCH_WORKSPACE, prevHome = process.env.DSH_HOME
try {
  const realWs = join(root, 'real-ws'), linkWs = join(root, 'link-ws')
  mkdirSync(realWs, { recursive: true }); symlinkSync(realWs, linkWs)
  const dshHome = join(root, 'dsh-home')
  process.env.DEEP_RESEARCH_WORKSPACE = linkWs; process.env.DSH_HOME = dshHome
  const ctx = new Context()
  await ctx.plugin(StorageHub).await()
  await ctx.plugin(StorageJson, { root: join(dshHome, 'storages') }).await()
  await ctx.plugin(StorageDomain, { backend: 'json' }).await()
  await ctx.plugin(SessionStore).await()
  ctx.provide('sessionPersistence', { list: async () => [], stat: async () => undefined })
  await ctx.plugin(WorkspaceRegistry).await()
  const createdSessions = []
  ctx.provide('sessionController', { create: async (input) => { const sid = SessionId('s-bug5'); createdSessions.push({ sid, cwd: input.cwd }); return { sessionId: sid } } })
  await runStartup(ctx, new AbortController().signal)
  const workspaces = ctx.workspaceRegistry.list()
  const proj = foldResearchRunEvents([{ type: 'tool/call', data: { name: 'write', arguments: { file_path: 'drt_demo/question.md' } } }])
  const match = resolveRunSessionMatch({
    slug: 'demo', workspaceCwd: workspaces[0].path, activeSessionId: createdSessions[0].sid,
    sessions: { ids: [createdSessions[0].sid], byId: { [createdSessions[0].sid]: { id: createdSessions[0].sid, cwd: createdSessions[0].cwd, updatedAt: 100 } }, projectionsBySession: { [createdSessions[0].sid]: { values: { researchRun: proj } } } },
  })
  console.log('A5:', { wsPath: workspaces[0].path, sessCwd: createdSessions[0].cwd, match })
  await ctx.fiber.dispose()
} finally {
  if (prevWs === undefined) delete process.env.DEEP_RESEARCH_WORKSPACE; else process.env.DEEP_RESEARCH_WORKSPACE = prevWs
  if (prevHome === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prevHome
  rmSync(root, { recursive: true, force: true })
}
"
```

实测输出：
```
A5: {
  wsPath: '/private/var/folders/0_/42sp51652_79fdjkf6s2xj3w0000gp/T/dr-bug5-2hfOic/real-ws',
  sessCwd: '/var/folders/0_/42sp51652_79fdjkf6s2xj3w0000gp/T/dr-bug5-2hfOic/link-ws',
  match: { kind: 'orphan' }
}
```

## 根因（假设 → 已证）
已证：`startup/index.ts:72-100` 在调用 `workspaceRegistry.create(resolved.path, title)` 后未读取其返回的 `workspace.path`（亦未按 `realpathSync` 规范化），仍把原始 `resolved.path` 用于创建会话与保存 `settings.json`。

## 牵出的失败类
跨过 DSH 服务返回值继续持有入参原路径，在符号链接与 macOS `/var -> /private/var` 场景造成工作区路径字符串分裂。

## 修法

src/startup/index.ts 拿到 canonical workspace.path 后统一用于 settings 查找、sessions.create 与 settings.json 持久化。

## 修复判据

tests/pack/startup/startup.spec.mjs BUG-635 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/startup/index.ts",
    "tests/pack/startup/startup.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/startup/startup.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-635 runStartup：workspaceRegistry.create 返回规范路径后，复用匹配/sessions.create/writeSettings 均使用 canonical workspace.path"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/startup/startup.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/startup/startup.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
