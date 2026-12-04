---
status: 已修
severity: P1
opened: 2026-12-05
closed: 2026-12-05
---

# BUG-632：`guards` 后置纠偏注入的 `UserMessage` 伪装为 `source: { kind: 'user' }`，污染 DSH 会话标题与 `lastPromptAt` 等人类输入投影

> 严重级别：P1｜发现：2026-12-05｜状态：已修 — guards 后置纠偏消息使用专属 { kind: "deep-research-guard" } source，不再冒充 user，去向：implemented — 批 Note，审查：agent（2026-12-05）

## 症状
`packages/deep-research-pack/src/guards/index.ts:130-137, 206-210` 的 `makeRemediationContext(text)` 在工具执行后通过 `additionalContexts` 注入 `[guard:...]` 纠偏提示时，把消息来源标成 `source: { kind: 'user' }`。当 `agent-loop` 将该消息写入会话日志（`user/message`）后，DSH 上游多个消费者（`SessionTitleService`、`sessionListMetadata.lastPromptAt`、聊天界面用户气泡渲染等）均把内部守卫告警当成真实人类用户提问，直接污染会话标题（如变成 `"[guard:leads-format] leads.md 结构存"`）与最近提问时间戳，并把自动纠偏错误归类为真人消息。

## 分诊与授权
- 严重级：P1 — 守卫机制伪造 `kind: 'user'` 冒充真人发言，在整条 DSH 会话链中污染标题、时间戳与消息归属真值
- 表面 / 边界：`packages/deep-research-pack/src/guards/index.ts`（130–137, 206–210 行）对比 `vendor/dsh/packages/core/agent-loop/src/agent.ts`（434, 551–554 行）、`session-title`、`session-controller/src/list.ts` / 真实 DSH 工具运行时边界
- DSH 不变量：model-visible ⟺ logged / 来源真实性 — 内部插件/守卫注入不得伪装为 `{ kind: 'user' }`
- 触及面：none — `guards/index.ts` 消息 `source` 构造缺陷
- 授权：已授权 — 用户本轮直派按照仓库流程修复全部活跃缺陷并静默自主推动
- 批：2026-12-05-cockpit-host-gates-full-bug-batch

## 复现
复现状态：稳定 — 在真实 DSH `ToolRuntime` + `SessionStore` + `SessionTitleService` + `applySessionListMetadata` 上触发 `guards` 纠偏输出。
边界：`guards` / 真实 DSH `ToolRuntime` + `SessionTitleService` 边界 —

```bash
TSX_TSCONFIG_PATH="$(pwd -P)/tsconfig.json" node --import tsx/esm -e "
import { Context } from './vendor/dsh/vendor/cordis/src/index.ts'
import SystemPrompt from './vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime, { defineTool } from './vendor/dsh/packages/core/tools/src/index.ts'
import SessionStore, { SessionId } from './vendor/dsh/packages/core/session/src/index.ts'
import SessionProjectionRegistry from './vendor/dsh/packages/session/session-projection/src/index.ts'
import SessionTitleService from './vendor/dsh/packages/session/session-title/src/index.ts'
import { applySessionListMetadata } from './vendor/dsh/packages/api/session-controller/src/list.ts'
import { apply as applyGuards } from './packages/deep-research-pack/src/guards/index.ts'
import { ToolCallId } from './vendor/dsh/packages/llm/llm/src/index.ts'

const ctx = new Context()
await ctx.plugin(SessionStore).await()
await ctx.plugin(SystemPrompt).await()
await ctx.plugin(ToolRuntime).await()
await ctx.plugin(SessionProjectionRegistry).await()
await ctx.plugin(SessionTitleService, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 }).await()
ctx.sessionProjections.register({
  key: 'sessionListMetadata', stateSchema: { parse: (v) => v },
  init: () => ({ blank: true, lastPromptAt: null }), apply: applySessionListMetadata,
  wire: { viewSchema: { parse: (v) => v }, view: (s) => s }, stateVersion: 1,
})
ctx.tools.register(defineTool({
  name: 'write', description: 'write',
  parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
  output: { schema: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', required: true }, after: { type: 'string', required: true } } }, render: (_a, v) => [{ type: 'text', text: v.path }] },
  async execute(args) { return { path: args.file_path, after: args.content } },
}))
applyGuards(ctx)
const session = ctx.sessions.create(SessionId('s-bug2'), { meta: { cwd: '/tmp/ws', agentPreset: 'lead' } })
session.append('turn/start', { turn: 1 })
const res = await ctx.tools.execute({ callId: ToolCallId('c1'), name: 'write', arguments: { file_path: 'drt_demo/leads.md', content: 'bad leads format' }, agent: { id: session.id, session, ctx }, signal: new AbortController().signal })
for (const msg of res.additionalContexts ?? []) session.append('user/message', msg, { surfaceOp: 'append' })
await new Promise(r => setTimeout(r, 20))
console.log('A2:', { title: ctx.sessionTitle.get(session)?.title, listMeta: ctx.sessionProjections.stateOf(session, 'sessionListMetadata') })
await ctx.fiber.dispose()
"
```

实测输出：
```
A2: {
  title: '[guard:leads-format] leads.md 结构存',
  listMeta: { blank: false, lastPromptAt: 1796419055382 }
}
```

## 根因（假设 → 已证）
已证：`guards/index.ts:130-137` 构造 `createUserMessage({ ..., source: { kind: 'user' } })` 而未使用非用户的系统/插件来源类型（或通过工具渲染输出反馈而非伪造 `kind: 'user'`）。

## 牵出的失败类
插件把系统/守卫提示消息的 `source.kind` 填成 `'user'`，在所有下游人类输入判定点触发误判（类似 `BUG-508` 真人消息豁免被内部文本污染的风险）。

## 修法

src/guards/index.ts makeRemediationContext 改用专属 producer kind，不再触发标题生成和污染 lastPromptAt。

## 修复判据

tests/pack/guards/guards-effect.spec.mjs BUG-632 红→绿。

## 修复落地（2026-12-05）

```json fix-evidence
{
  "changes": [
    "packages/deep-research-pack/src/guards/index.ts",
    "tests/pack/guards/guards-effect.spec.mjs",
    "tests/fixtures/guard-ledger/ledger.json"
  ],
  "red": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/guards/guards-effect.spec.mjs",
    "exit": 1,
    "output": "✖ BUG-632 guards：post-execute 纠偏注入不得伪装 source.kind=\"user\" 污染会话标题与 lastPromptAt"
  },
  "green": {
    "command": "TSX_TSCONFIG_PATH=\"$(pwd -P)/packages/deep-research-pack/tsconfig.client.json\" node --test --import tsx/esm tests/pack/guards/guards-effect.spec.mjs",
    "exit": 0
  },
  "guard": {
    "path": "tests/pack/guards/guards-effect.spec.mjs"
  }
}
```

## 修复关联

- 批 Note：[2026-12-05-cockpit-host-gates-full-bug-batch](../../../notes/implemented/bug-fix/2026-12-05-cockpit-host-gates-full-bug-batch.md)
- 批总卡：[2026-12-05-cockpit-host-gates-full-bug-batch](../settled_issues/2026-12-05-cockpit-host-gates-full-bug-batch.md)
