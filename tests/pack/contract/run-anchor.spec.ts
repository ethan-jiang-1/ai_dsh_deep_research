// run-anchor.spec.ts — 离散 run-anchor 的稳定文本与真实 RuntimeContextProjection 重发（Issue 4 / A2）。
//
// 真源 = vendor/dsh/packages/core/agent-loop/src/runtime-context.ts：稳定步 project() 必须 undefined
// （KV 前缀不重发），压缩替换旧快照后自动重发；run-anchor 文本不得含时间戳/字节数等易变字段。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { createUserMessage } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import SessionStore from '../../../vendor/dsh/packages/core/session-store/src/index.ts'
import { MemorySessionDataService, createLiveSession } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { RuntimeContextProjection } from '../../../vendor/dsh/packages/core/agent-loop/src/runtime-context.ts'
import { runAnchorForCaller, runAnchorTextOf } from '../../../packages/deep-research-pack/src/lib/events/run-anchor.ts'
import type { ResearchRunProjection } from '../../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { presetRoles, workerPresets } from '../../../checks/lib/shared/roles.ts'
import { apply as applyPack } from '../../../packages/deep-research-pack/src/index.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')

const VIEW: ResearchRunProjection = {
  schemaVersion: 1,
  slug: 'drt_demo',
  phase: 'running',
  hitlKind: null,
  deliveredPath: null,
  reopenedAt: null,
  updatedAt: 1000,
}

test('run-anchor 文本只含离散字段：相同离散态但 updatedAt 不同 → 逐字节相同（KV 保真）', () => {
  const a = runAnchorTextOf(VIEW)
  const b = runAnchorTextOf({ ...VIEW, updatedAt: 999999 })
  assert.equal(a, b)
  assert.match(a, /slug=drt_demo/)
  assert.match(a, /phase=running/)
  assert.match(a, /readiness=not-delivered/)
  assert.doesNotMatch(a, /updatedAt|1000|bytes|mtime/i)
  assert.equal(runAnchorTextOf({ ...VIEW, slug: null }), '', '未绑定 slug 必须返回空串')
  assert.equal(runAnchorTextOf(null), '')
})

test('run-anchor 调用者门：非深研 preset（minimal/standard/未知）与未绑定返回空串；manual/defaults 不带 required', () => {
  const presets = new Set([...presetRoles(ROOT), ...workerPresets(ROOT)])
  assert.notEqual(runAnchorForCaller({ preset: 'lead', researchPresets: presets, view: VIEW }), '')
  assert.equal(runAnchorForCaller({ preset: 'minimal', researchPresets: presets, view: VIEW }), '')
  assert.equal(runAnchorForCaller({ preset: 'standard', researchPresets: presets, view: VIEW }), '')
  assert.equal(runAnchorForCaller({ preset: 'method-editor', researchPresets: presets, view: VIEW }), '', 'method-editor 属非研究角色，必须排除')
  assert.equal(runAnchorForCaller({ preset: undefined, researchPresets: presets, view: VIEW }), '')
  assert.equal(runAnchorForCaller({ preset: 'lead', researchPresets: presets, view: { ...VIEW, slug: null } }), '')
  for (const rel of ['src/content/index.ts', 'src/defaults/index.ts']) {
    const source = readFileSync(join(PACK, rel), 'utf8')
    assert.doesNotMatch(source, /required\s*:\s*true/, `${rel} 不得给 research:manual/defaults 加 required:true（避免污染 minimal）`)
  }
  const minimalYaml = readFileSync(join(ROOT, 'vendor', 'dsh', 'packages', 'bundle', 'web-app', 'presets', 'minimal.patch.yml'), 'utf8')
  assert.match(minimalYaml, /includeRuntimeContext:\s*false/, 'minimal 依赖 includeRuntimeContext:false 过滤非 required 上下文')

})

test('真 DSH RuntimeContextProjection：稳定步 undefined，压缩替换旧快照后 run-anchor 自动重发', async () => {
  const ctx = new Context()
  try {
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    const session = await createLiveSession(ctx, { id: SessionId('run-anchor-projection') })
    const sections = [{ name: 'research:run-anchor', text: runAnchorTextOf(VIEW) }]
    const projection = new RuntimeContextProjection(ctx, session)
    const first = projection.project(sections)
    assert.ok(first !== null && first !== undefined, '首次应产生 runtime-context 快照')
    const firstEvent = session.append('user/message', first, { surfaceOp: 'append' })
    assert.equal(projection.project(sections), undefined, '稳定步必须 undefined（不重发、不破坏 KV 前缀）')

    // 模拟压缩：summary 替换掉旧 runtime-context 快照，required 锚点必须在下一请求重发。
    session.append('user/message', createUserMessage({
      content: [{ type: 'text', text: 'compacted summary' }],
      source: { kind: 'user' },
    }), {
      surfaceOp: { op: 'replace', startSeq: firstEvent.seq, endSeq: firstEvent.seq },
      sourceEventSeqs: [firstEvent.seq],
    })
    const resent = projection.project(sections)
    assert.ok(resent !== null && resent !== undefined, '压缩替换旧快照后必须重发 run-anchor 快照')
    assert.match(JSON.stringify(resent.content), /research:run-anchor/)
  } finally {
    await ctx.fiber.dispose()
  }
})

test('生产入口 apply 注册 research:run-anchor：order 207 / required true / interpolate false', async () => {
  const ctx = new Context()
  try {
    let captured: { name?: unknown; order?: unknown; required?: unknown; interpolate?: unknown; text?: unknown } | undefined
    ctx.provide('systemPrompt', {
      context(input: { name?: unknown; order?: unknown; required?: unknown; interpolate?: unknown; text?: unknown }) {
        captured = input
        return () => {}
      },
    })
    applyPack(ctx)
    await new Promise(wake => setTimeout(wake, 20))
    assert.ok(captured !== undefined, 'pack apply 必须向 systemPrompt 注册 run-anchor context')
    assert.equal(captured.name, 'research:run-anchor')
    assert.equal(captured.order, 207)
    assert.equal(captured.required, true)
    assert.equal(captured.interpolate, false)
    assert.equal(typeof captured.text, 'function')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-20：BUG-861——修复前 applyPack 先同步 ctx.get('systemPrompt') 得 undefined 后永不注册
// （异步 provide 后 captured 仍为 undefined）；修复后 ctx.inject 在服务就绪时注册。
test('BUG-861：真实 Cordis 启动序先 apply 后异步 provide systemPrompt 仍注册 research:run-anchor', async () => {
  const ctx = new Context()
  try {
    let captured: { name?: unknown; order?: unknown; required?: unknown; interpolate?: unknown; text?: unknown } | undefined
    applyPack(ctx)
    await new Promise(wake => setTimeout(wake, 10))
    ctx.provide('systemPrompt', {
      context(input: { name?: unknown; order?: unknown; required?: unknown; interpolate?: unknown; text?: unknown }) {
        captured = input
        return () => {}
      },
    })
    await new Promise(wake => setTimeout(wake, 20))
    assert.ok(captured !== undefined, 'BUG-861：延迟 provide 的 systemPrompt 也必须完成 run-anchor 注册')
    assert.equal(captured.name, 'research:run-anchor')
    assert.equal(captured.order, 207)
    assert.equal(captured.required, true)
  } finally {
    await ctx.fiber.dispose()
  }
})

test('BUG-861：reopenedAt 非空时 run-anchor 不得再宣称 delivered', () => {
  const text = runAnchorTextOf({ ...VIEW, phase: 'delivered', deliveredPath: 'drt_demo/final/v1.md', reopenedAt: 2000 })
  assert.match(text, /phase=running/)
  assert.match(text, /readiness=not-delivered/)
})

// 负例留证 2026-12-21：BUG-929——run-anchor 直接 foldResearchRunEvents(snapshotEvents(), header) 无视
// Session.inheritedEventCount，seeded fork 继承的 write 仍渲染出本会话 anchor。
test('BUG-929 run-anchor：seeded fork 的继承前缀不产生 anchor，fork 自己的写仍渲染', async () => {
  const ctx = new Context()
  try {
    let captured: { name?: unknown; text?: unknown } | undefined
    ctx.provide('systemPrompt', {
      context(input: { name?: unknown; text?: unknown }) {
        captured = input
        return () => {}
      },
    })
    applyPack(ctx)
    await new Promise(wake => setTimeout(wake, 20))
    assert.ok(captured !== undefined && typeof captured.text === 'function')
    const text = captured.text as (context: unknown) => string
    const write = (seq: number, path: string) => ({
      type: 'tool/call', seq, time: 1000 + seq,
      data: { turn: 1, name: 'write', arguments: JSON.stringify({ file_path: path }) },
    })
    const forkContext = (inheritedEventCount: number, events: unknown[]) => ({
      agent: {
        session: {
          header: { agentPreset: 'lead', cwd: '/ws', createdAt: 500, isSeeded: true },
          inheritedEventCount,
          snapshotEvents: () => events,
        },
      },
    })
    assert.equal(text(forkContext(1, [write(0, 'drt_fork/question.md')])), '', '继承前缀的 write 不得产生 anchor')
    assert.match(
      text(forkContext(1, [write(0, 'drt_fork/question.md'), write(1, 'drt_fork/plan.md')])),
      /slug=fork\b/,
      '负控：fork 自己的写仍渲染 anchor',
    )
  } finally {
    await ctx.fiber.dispose()
  }
})
