// host-tool-boundary.spec.ts — HostToolBoundary 深模块契约测试（零 stubAs、零类型逃逸）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import {
  assertSafeYamlScalar,
  commitFrozenFiles,
  errnoCodeOf,
  logHostTool,
  readAuthorizedToolSession,
  requireAuthorizedToolCaller,
  type ToolCallerExecLike,
} from '../../../packages/deep-research-pack/src/host/tool-tx.ts'

function makeToolExec(opts: {
  readonly preset?: string
  readonly origin?: string
  readonly isSeeded?: boolean
  readonly cwd?: string
  readonly events?: readonly unknown[]
  readonly sessionId?: string
}): ToolCallerExecLike {
  const header: {
    cwd?: string
    agentPreset?: string
    origin?: string
    isSeeded?: boolean
  } = {}
  if (opts.preset !== undefined) header.agentPreset = opts.preset
  if (opts.origin !== undefined) header.origin = opts.origin
  if (opts.isSeeded !== undefined) header.isSeeded = opts.isSeeded
  if (opts.cwd !== undefined) header.cwd = opts.cwd
  const session = {
    id: opts.sessionId ?? 'sess-1',
    header,
    readEvents: () => Promise.resolve(opts.events ?? []),
  }
  return { agent: { session } }
}

test('errnoCodeOf 安全提取 errno code，缺失或非字符串返回 undefined', () => {
  assert.equal(errnoCodeOf(Object.assign(new Error('nope'), { code: 'ENOENT' })), 'ENOENT')
  assert.equal(errnoCodeOf({ code: 'EACCES' }), 'EACCES')
  assert.equal(errnoCodeOf({ code: 42 }), undefined)
  assert.equal(errnoCodeOf(new Error('plain')), undefined)
  assert.equal(errnoCodeOf(null), undefined)
})

test('logHostTool 统一前缀输出且无 logger 时安全跳过', () => {
  const lines: string[] = []
  const ctx = new Context()
  Object.assign(ctx, {
    logger: {
      info: (msg: string) => lines.push(`info:${msg}`),
      warn: (msg: string) => lines.push(`warn:${msg}`),
    },
  })
  logHostTool(ctx, 'probe-tool', 'info', 'hello')
  logHostTool(ctx, 'probe-tool', 'warn', 'careful')
  assert.deepEqual(lines, [
    'info:[deep-research:probe-tool] hello',
    'warn:[deep-research:probe-tool] careful',
  ])
  assert.doesNotThrow(() => {
    logHostTool(new Context(), 'probe-tool', 'info', 'noop')
  })
})

test('assertSafeYamlScalar 拒收控制字符、可选 # 与不安全 YAML 头部', () => {
  assert.doesNotThrow(() => {
    assertSafeYamlScalar('normal-value', 'title', 'EV')
  })
  assert.throws(() => { assertSafeYamlScalar('line1\nline2', 'title', 'EV') }, /\[EV_INVALID_ARGS\]/)
  assert.throws(() => { assertSafeYamlScalar('bad\rval', 'source_url', 'EV') }, /\[EV_INVALID_ARGS\]/)
  assert.throws(() => { assertSafeYamlScalar('bad\u2028val', 'title', 'EV') }, /\[EV_INVALID_ARGS\]/)
  assert.throws(() => {
    assertSafeYamlScalar('analyst # comment', 'found_by', 'EV', { forbidHash: true, checkUnsafeHead: true })
  }, /\[EV_INVALID_ARGS\]/)
  assert.throws(() => {
    assertSafeYamlScalar('- item', 'found_by', 'EV', { forbidHash: true, checkUnsafeHead: true })
  }, /\[EV_INVALID_ARGS\]/)
  assert.doesNotThrow(() => {
    assertSafeYamlScalar('analyst', 'found_by', 'EV', { forbidHash: true, checkUnsafeHead: true })
  })
})

test('requireAuthorizedToolCaller 拦截未授权 preset、subagent 与缺失 cwd', () => {
  const ctx = new Context()
  const opts = {
    allowedPresets: new Set(['lead']),
    codePrefix: 'RT',
    toolName: 'protocol_commit',
    requireTopLevel: true,
  }
  assert.throws(
    () => requireAuthorizedToolCaller(ctx, makeToolExec({ preset: 'critic', cwd: '/tmp/ws' }), opts),
    /\[RT_UNAUTHORIZED_PRESET\]/,
  )
  assert.throws(
    () => requireAuthorizedToolCaller(ctx, makeToolExec({ preset: 'lead', origin: 'subagent', cwd: '/tmp/ws' }), opts),
    /\[RT_UNAUTHORIZED_PRESET\]/,
  )
  assert.throws(
    () => requireAuthorizedToolCaller(ctx, makeToolExec({ preset: 'lead', cwd: '  ' }), opts),
    /\[RT_MISSING_CWD\]/,
  )
  const caller = requireAuthorizedToolCaller(ctx, makeToolExec({ preset: 'lead', cwd: '/tmp/ws', sessionId: 's-top' }), opts)
  assert.equal(caller.cwd, '/tmp/ws')
  assert.equal(caller.preset, 'lead')
  assert.equal(caller.sessionId, 's-top')

  const noIdCaller = requireAuthorizedToolCaller(ctx, {
    agent: { session: { header: { agentPreset: 'lead', cwd: '/tmp/ws' } } },
  }, opts)
  assert.equal(noIdCaller.sessionId, '')

  assert.throws(
    () => requireAuthorizedToolCaller(ctx, { agent: { session: { id: 'no-header' } } }, opts),
    /\[RT_UNAUTHORIZED_PRESET\]/,
  )

  const subCtx = new Context()
  const subExec = makeToolExec({ preset: 'lead', cwd: '/tmp/ws', sessionId: 's-sub' })
  subCtx.provide('subagents', {
    rootOf: () => ({ id: 'root-agent' }),
  })
  assert.throws(
    () => requireAuthorizedToolCaller(subCtx, subExec, opts),
    /\[RT_UNAUTHORIZED_PRESET\]/,
  )
})

test('readAuthorizedToolSession 默认裁除 seeded/forked 继承前缀', async () => {
  const ctx = new Context()
  const inherited = { type: 'tool/call', data: { name: 'web_fetch', callId: 'old' } }
  const seedEnd = { type: 'session/end-seed', data: { inherited: true } }
  const own = { type: 'tool/call', data: { name: 'web_fetch', callId: 'own-1' } }
  const session = await readAuthorizedToolSession(
    ctx,
    makeToolExec({
      preset: 'analyst',
      isSeeded: true,
      cwd: '/tmp/ws',
      events: [inherited, seedEnd, own],
    }),
    { allowedPresets: new Set(['analyst']), codePrefix: 'EV', toolName: 'evidence_write_card' },
  )
  assert.equal('rawEvents' in session, false)
  assert.equal('ownEvents' in session, false)
  assert.deepEqual(session.journal.ownEvents, [own])

  const emptySession = await readAuthorizedToolSession(
    ctx,
    {
      agent: {
        session: {
          id: 'sess-empty',
          header: { agentPreset: 'analyst', cwd: '/tmp/ws' },
          readEvents: () => Promise.resolve(undefined),
        },
      },
    },
    { allowedPresets: new Set(['analyst']), codePrefix: 'EV', toolName: 'evidence_write_card' },
  )
  assert.deepEqual(emptySession.journal.ownEvents, [])
})

test('tool-tx 重导出 commitFrozenFiles 支持失败逆序回滚', () => {
  const opsLog: string[] = []
  assert.throws(() => {
    commitFrozenFiles(
      [
        { targetRel: 'a.md', tempRel: 'a.tmp', content: 'A' },
        { targetRel: 'b.md', tempRel: 'b.tmp', content: 'B' },
      ],
      {
        writeTemp: (rel) => { opsLog.push(`write:${rel}`) },
        rename: (_tmp, target) => {
          opsLog.push(`rename:${target}`)
          if (target === 'b.md') throw new Error('boom')
        },
        remove: (rel) => { opsLog.push(`remove:${rel}`) },
      },
    )
  }, /boom/)
  assert.ok(opsLog.includes('remove:a.md'))
  assert.ok(opsLog.includes('remove:a.tmp'))
  assert.ok(opsLog.includes('remove:b.tmp'))
})
