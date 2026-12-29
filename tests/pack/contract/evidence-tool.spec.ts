// evidence-tool.spec.ts — 证据卡写入窄工具 evidence_write_card 契约与负控回归（keyless）。
//
// 直接驱动真实 dsh-tool-testkit + ToolRuntime + parseEvidenceMeta，零影子 mock。
// 负例留证 2026-12-28：
//   - 红配方 ①：放宽 ALLOWED_PRESETS → lead/critic/scout/method-editor 写卡放行，鉴权负控红；
//   - 红配方 ②：删去 verifySourceProvenance 或跳过 Fetched 校验 / ownSessionEventsOf → 未 fetch、缺 Fetched 头、失败 fetch、跨会话继承放行，取证负控红；
//   - 红配方 ③：删去 topics.md 一致性校验 → 越界 lens / 未知 topic 放行，一致性负控红；
//   - 红配方 ④：删去单行控制字符与 YAML 注入拦截 → found_by/source_url/title 注入伪造 frontmatter 键放行，注入负控红。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { presetRoles } from '../../../checks/lib/shared/roles.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SessionId, SessionSeq, type SessionEvent, type SessionHeader } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { createToolResultMessage, MessageId, ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { executeModelToolFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as evidenceToolApply, inject as evidenceToolInject } from '../../../packages/deep-research-pack/src/evidence-tool.ts'
import { formatEvidenceCardMarkdown, parseEvidenceMeta } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { provenanceOf } from '../../../checks/lib/gates/provenance.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

async function mountEvidenceHarness() {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await ctx.plugin({ inject: [...evidenceToolInject], apply: evidenceToolApply }).await()
  await mountAgentLoopTestHarness(ctx)
  return ctx
}

async function makeAgent(
  ctx: Context,
  id: string,
  cwd: string,
  agentPreset: string,
  events: readonly SessionEvent[] = [],
  headerExtra: Partial<SessionHeader> = {},
): Promise<Agent> {
  const { isSeeded, ...createMeta } = headerExtra
  const handle = await ctx.agents.create({
    sessionId: SessionId(id),
    meta: { ...createMeta, cwd, agentPreset },
  })
  if (isSeeded === true) {
    Object.defineProperty(handle.agent.session, 'header', {
      value: { ...handle.agent.session.header, isSeeded: true },
      configurable: true,
    })
  }
  if (events.length > 0) {
    vi.spyOn(handle.agent.session, 'readEvents').mockResolvedValue([...events])
  }
  return handle.agent
}

let eventSeq = 1
function nextSeq() { return SessionSeq(eventSeq++) }

function makeFetchPair(callId: string, url: string, opts: { readonly isError?: boolean; readonly text?: string } = {}): SessionEvent[] {
  const id = ToolCallId(callId)
  return [
    { type: 'tool/call', seq: nextSeq(), time: 1_000, data: { turn: 1, step: 1, callId: id, name: 'web_fetch', arguments: JSON.stringify({ url }) } },
    {
      type: 'tool/result',
      seq: nextSeq(),
      time: 1_001,
      surfaceOp: 'append',
      data: {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: id,
          isError: opts.isError === true,
          content: [{ type: 'text', text: opts.text ?? `Fetched ${url}\n\nExact quoted sentence.` }],
        }),
      },
    },
  ]
}

function makeReadPair(callId: string, filePath: string, opts: { readonly isError?: boolean } = {}): SessionEvent[] {
  const id = ToolCallId(callId)
  return [
    { type: 'tool/call', seq: nextSeq(), time: 1_000, data: { turn: 1, step: 1, callId: id, name: 'read', arguments: JSON.stringify({ file_path: filePath }) } },
    {
      type: 'tool/result',
      seq: nextSeq(),
      time: 1_001,
      surfaceOp: 'append',
      data: {
        turn: 1,
        step: 1,
        message: createToolResultMessage({
          callId: id,
          isError: opts.isError === true,
          content: [{ type: 'text', text: 'Local file body.' }],
        }),
      },
    },
  ]
}

function seedTopicsBundle(ws: string, slug = 'drt_ev_demo'): string {
  const bundle = join(ws, slug)
  mkdirSync(bundle, { recursive: true })
  writeFileSync(join(bundle, 'topics.md'), [
    '# Topics',
    '',
    '## T1: Pricing and specs',
    '- scope_role: primary',
    '- lenses: [official, quant]',
    '- must_answer:',
    '  - What is the price?',
    '  - What is the SLA?',
    '',
  ].join('\n'))
  return bundle
}

const BASE_ARGS = {
  bundle: 'drt_ev_demo',
  filename: 't1-pricing.md',
  title: 'Pricing Page',
  source_url: 'https://www.example.org/pricing/',
  source_tier: 'primary',
  quality: 'A',
  supports: ['T1'],
  lens: 'official',
  quotes: ['Standard plan costs $199/month (US-East, 2026-04).'],
  analysis: '官方定价页直读，不含跨区流量费。',
}

test('evidence_write_card：analyst / research-worker / research-wave 成功写八字段卡并自动推导 publisher 与 retrieved_at', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-ev-ok-'))
  const ctx = await mountEvidenceHarness()
  try {
    const bundle = seedTopicsBundle(ws)
    const events = makeFetchPair('f1', 'https://www.example.org/pricing')
    for (const [idx, preset] of (['analyst', 'research-worker', 'research-wave'] as const).entries()) {
      const filename = `t1-pricing-${idx}.md`
      const res = await executeModelToolFixture(ctx, {
        callId: ToolCallId(`c-ev-ok-${idx}`),
        name: 'evidence_write_card',
        arguments: { ...BASE_ARGS, filename },
        agent: await makeAgent(ctx, `agent-${preset}`, ws, preset, events),
        signal: new AbortController().signal,
      })
      assert.equal(res.isError, false, `${preset} 应成功写入证据卡：${JSON.stringify(res.content)}`)
      const written = readFileSync(join(bundle, 'evidence', filename), 'utf8')
      const meta = parseEvidenceMeta(filename, written)
      assert.ok(meta !== null)
      assert.equal(meta.publisher, 'example.org', 'publisher 必须剥离 www. 并转为小写注册域')
      assert.match(meta.retrievedAt ?? '', /^\d{4}-\d{2}-\d{2}$/)
      assert.equal(meta.foundBy, preset)
      assert.equal(meta.lens, 'official')
      assert.deepEqual(meta.supports, ['T1'])
      assert.match(written, /## 原文摘录/)
      assert.match(written, /## 解读/)
    }
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('evidence_write_card：已成功 read 的工作区内 file:// 来源可落盘（publisher=localhost）', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-ev-file-'))
  const ctx = await mountEvidenceHarness()
  try {
    const bundle = seedTopicsBundle(ws)
    mkdirSync(join(bundle, 'sources'), { recursive: true })
    writeFileSync(join(bundle, 'sources', 'note.txt'), 'Official local note content.\n')
    const events = makeReadPair('r1', 'drt_ev_demo/sources/note.txt')
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-file-ok'),
      name: 'evidence_write_card',
      arguments: {
        ...BASE_ARGS,
        filename: 't1-local.md',
        source_url: 'file://drt_ev_demo/sources/note.txt',
      },
      agent: await makeAgent(ctx, 'analyst-file', ws, 'analyst', events),
      signal: new AbortController().signal,
    })
    assert.equal(res.isError, false, JSON.stringify(res.content))
    const written = readFileSync(join(bundle, 'evidence', 't1-local.md'), 'utf8')
    const meta = parseEvidenceMeta('t1-local.md', written)
    assert.equal(meta?.publisher, 'localhost')
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('evidence_write_card 负控：非授权预设、未抓取/失败 URL、未读本地源、越界 lens/topic、覆盖与 symlink 全部拒收', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-ev-neg-'))
  const ext = mkdtempSync(join(tmpdir(), 'dr-ev-ext-'))
  const ctx = await mountEvidenceHarness()
  try {
    const bundle = seedTopicsBundle(ws)
    mkdirSync(join(bundle, 'sources'), { recursive: true })
    writeFileSync(join(bundle, 'sources', 'unread.txt'), 'secret')
    writeFileSync(join(ext, 'outside.txt'), 'escape')

    const fetchedEvents = makeFetchPair('f-ok', 'https://www.example.org/pricing')
    // 1. 非授权角色（从盘上 presets/ 真源派生，排除 analyst）
    for (const preset of presetRoles(ROOT).filter(role => role !== 'analyst')) {
      const denied = await executeModelToolFixture(ctx, {
        callId: ToolCallId(`c-deny-${preset}`),
        name: 'evidence_write_card',
        arguments: BASE_ARGS,
        agent: await makeAgent(ctx, `deny-${preset}`, ws, preset, fetchedEvents),
        signal: new AbortController().signal,
      })
      assert.equal(denied.isError, true, `${preset} 必须被拒`)
      assert.match(JSON.stringify(denied.content), /\[EV_UNAUTHORIZED_PRESET\]/)
    }

    // 2. 未 fetch 的 URL
    const unfetched = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-unfetched'),
      name: 'evidence_write_card',
      arguments: BASE_ARGS,
      agent: await makeAgent(ctx, 'a-unfetched', ws, 'analyst', []),
      signal: new AbortController().signal,
    })
    assert.equal(unfetched.isError, true)
    assert.match(JSON.stringify(unfetched.content), /\[EV_UNFETCHED_SOURCE_URL\]/)

    // 3. web_fetch isError / Error: 正文
    const failedFetchErr = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-fetch-err'),
      name: 'evidence_write_card',
      arguments: BASE_ARGS,
      agent: await makeAgent(ctx, 'a-fetch-err', ws, 'analyst', makeFetchPair('f2', 'https://www.example.org/pricing', { isError: true })),
      signal: new AbortController().signal,
    })
    assert.equal(failedFetchErr.isError, true)
    assert.match(JSON.stringify(failedFetchErr.content), /\[EV_UNFETCHED_SOURCE_URL\]/)

    const failedFetchBody = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-fetch-body-err'),
      name: 'evidence_write_card',
      arguments: BASE_ARGS,
      agent: await makeAgent(
        ctx,
        'a-fetch-body-err',
        ws,
        'analyst',
        makeFetchPair('f3', 'https://www.example.org/pricing', { text: 'Error: 404 Not Found' }),
      ),
      signal: new AbortController().signal,
    })
    assert.equal(failedFetchBody.isError, true)
    assert.match(JSON.stringify(failedFetchBody.content), /\[EV_UNFETCHED_SOURCE_URL\]/)

    // 4. 未 read 的本地源与越界 file://
    const unreadLocal = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-unread-local'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, source_url: 'file://drt_ev_demo/sources/unread.txt' },
      agent: await makeAgent(ctx, 'a-unread-local', ws, 'analyst', []),
      signal: new AbortController().signal,
    })
    assert.equal(unreadLocal.isError, true)
    assert.match(JSON.stringify(unreadLocal.content), /\[EV_UNREAD_LOCAL_SOURCE\]/)

    const outsideLocal = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-outside-local'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, source_url: `file://${join(ext, 'outside.txt')}` },
      agent: await makeAgent(ctx, 'a-outside-local', ws, 'analyst', makeReadPair('r-out', join(ext, 'outside.txt'))),
      signal: new AbortController().signal,
    })
    assert.equal(outsideLocal.isError, true)
    assert.match(JSON.stringify(outsideLocal.content), /\[EV_INVALID_SOURCE_URL\]/)

    // 5. topics.md lens 越界与 unknown topic
    const badLens = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-bad-lens'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, lens: 'academic' },
      agent: await makeAgent(ctx, 'a-bad-lens', ws, 'analyst', fetchedEvents),
      signal: new AbortController().signal,
    })
    assert.equal(badLens.isError, true)
    assert.match(JSON.stringify(badLens.content), /\[EV_LENS_OUT_OF_SCOPE\]/)

    const badTopic = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-bad-topic'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, supports: ['T99'] },
      agent: await makeAgent(ctx, 'a-bad-topic', ws, 'analyst', fetchedEvents),
      signal: new AbortController().signal,
    })
    assert.equal(badTopic.isError, true)
    assert.match(JSON.stringify(badTopic.content), /\[EV_UNKNOWN_TOPIC\]/)

    // 6. 路径穿越与非法文件名
    const traversal = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-traversal'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: '../question.md' },
      agent: await makeAgent(ctx, 'a-traversal', ws, 'analyst', fetchedEvents),
      signal: new AbortController().signal,
    })
    assert.equal(traversal.isError, true)
    assert.match(JSON.stringify(traversal.content), /\[EV_INVALID_FILENAME\]/)

    // 7. 同名覆盖拒收（除非 overwrite: true）
    const first = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-first'),
      name: 'evidence_write_card',
      arguments: BASE_ARGS,
      agent: await makeAgent(ctx, 'a-first', ws, 'analyst', fetchedEvents),
      signal: new AbortController().signal,
    })
    assert.equal(first.isError, false)
    const dupWrite = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-dup'),
      name: 'evidence_write_card',
      arguments: BASE_ARGS,
      agent: await makeAgent(ctx, 'a-dup', ws, 'analyst', fetchedEvents),
      signal: new AbortController().signal,
    })
    assert.equal(dupWrite.isError, true)
    assert.match(JSON.stringify(dupWrite.content), /\[EV_CARD_EXISTS\]/)

    // 8. symlink evidence/ 目录拒收
    const symBundle = seedTopicsBundle(ws, 'drt_ev_sym')
    symlinkSync(ext, join(symBundle, 'evidence'))
    const symRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-sym'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, bundle: 'drt_ev_sym', filename: 't1-sym.md' },
      agent: await makeAgent(ctx, 'a-sym', ws, 'analyst', fetchedEvents),
      signal: new AbortController().signal,
    })
    assert.equal(symRes.isError, true)
    assert.match(JSON.stringify(symRes.content), /symlink/i)
    assert.equal(existsSync(join(ext, 't1-sym.md')), false)

    // 9. YAML frontmatter 换行/控制字符/结构符注入拒收（Blocker 修复负控）
    for (const [label, patch] of [
      ['found_by-newline', { found_by: 'analyst\nquality: A\npublisher: fake.example' }],
      ['found_by-hash', { found_by: 'analyst # injected' }],
      ['found_by-yaml-marker', { found_by: '[analyst]' }],
      ['source_url-newline', { source_url: 'https://www.example.org/pricing\nquality: D' }],
      ['title-newline', { title: 'Line 1\n## Fake' }],
    ] as const) {
      const injectFile = `t1-inject-${label}.md`
      const injected = await executeModelToolFixture(ctx, {
        callId: ToolCallId(`c-ev-inject-${label}`),
        name: 'evidence_write_card',
        arguments: { ...BASE_ARGS, filename: injectFile, ...patch },
        agent: await makeAgent(ctx, `a-inject-${label}`, ws, 'analyst', fetchedEvents),
        signal: new AbortController().signal,
      })
      assert.equal(injected.isError, true, `${label} 必须拒收：${JSON.stringify(injected.content)}`)
      assert.match(JSON.stringify(injected.content), /\[EV_INVALID_ARGS\]/)
      assert.equal(existsSync(join(bundle, 'evidence', injectFile)), false)
    }

    // 10. web_fetch 缺 `Fetched ` 头（fail-closed 对齐 evidence-audit-core）
    const noBanner = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-no-banner'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-nobanner.md' },
      agent: await makeAgent(
        ctx,
        'a-nobanner',
        ws,
        'analyst',
        makeFetchPair('f-nb', 'https://www.example.org/pricing', { text: 'HTTP 200 OK body without banner' }),
      ),
      signal: new AbortController().signal,
    })
    assert.equal(noBanner.isError, true)
    assert.match(JSON.stringify(noBanner.content), /\[EV_UNFETCHED_SOURCE_URL\]/)
    assert.equal(existsSync(join(bundle, 'evidence', 't1-nobanner.md')), false)

    // 11. seeded/forked 会话继承前缀里的 web_fetch 与 read 凭证拒收（使用真实 session/end-seed 边界；防跨会话复用）
    const seededFetchEvents: SessionEvent[] = [
      ...makeFetchPair('f-inherited', 'https://www.example.org/pricing'),
      { type: 'session/end-seed', seq: nextSeq(), time: 1_002, data: { inherited: true } },
      { type: 'user/message', seq: nextSeq(), time: 1_003, surfaceOp: 'append', data: { id: MessageId('u-fork-1'), role: 'user', content: [{ type: 'text', text: 'forked child prompt' }], source: { kind: 'user' } } },
      ...makeFetchPair('f-own', 'https://www.own-session.example/doc'),
    ]
    const seededFetch = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-seeded-fetch'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-seeded-fetch.md' },
      agent: await makeAgent(ctx, 'a-seeded-fetch', ws, 'analyst', seededFetchEvents, { isSeeded: true }),
      signal: new AbortController().signal,
    })
    assert.equal(seededFetch.isError, true)
    assert.match(JSON.stringify(seededFetch.content), /\[EV_UNFETCHED_SOURCE_URL\]/)
    assert.equal(existsSync(join(bundle, 'evidence', 't1-seeded-fetch.md')), false)

    // 正控：同一 seeded 会话内、session/end-seed 之后的自有 web_fetch 仍可正常写卡
    const ownFetchAfterSeed = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-own-after-seed'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-own-after-seed.md', source_url: 'https://www.own-session.example/doc' },
      agent: await makeAgent(ctx, 'a-own-after-seed', ws, 'analyst', seededFetchEvents, { isSeeded: true }),
      signal: new AbortController().signal,
    })
    assert.equal(ownFetchAfterSeed.isError, false, JSON.stringify(ownFetchAfterSeed.content))

    writeFileSync(join(bundle, 'sources', 'inherited.txt'), 'Inherited local source.\n')
    const seededReadEvents: SessionEvent[] = [
      ...makeReadPair('r-inherited', 'drt_ev_demo/sources/inherited.txt'),
      { type: 'session/end-seed', seq: nextSeq(), time: 1_002, data: { inherited: true } },
      { type: 'user/message', seq: nextSeq(), time: 1_003, surfaceOp: 'append', data: { id: MessageId('u-fork-2'), role: 'user', content: [{ type: 'text', text: 'forked child prompt' }], source: { kind: 'user' } } },
    ]
    const seededRead = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-seeded-read'),
      name: 'evidence_write_card',
      arguments: {
        ...BASE_ARGS,
        filename: 't1-seeded-read.md',
        source_url: 'file://drt_ev_demo/sources/inherited.txt',
      },
      agent: await makeAgent(ctx, 'a-seeded-read', ws, 'analyst', seededReadEvents, { isSeeded: true }),
      signal: new AbortController().signal,
    })
    assert.equal(seededRead.isError, true)
    assert.match(JSON.stringify(seededRead.content), /\[EV_UNREAD_LOCAL_SOURCE\]/)
    assert.equal(existsSync(join(bundle, 'evidence', 't1-seeded-read.md')), false)

    // 畸形 topics.md（重复 T# 或不可解析 lenses 行）必须 fail-closed
    writeFileSync(join(bundle, 'topics.md'), '# Topics\n\n## T1: A\n- lenses: [quant]\n\n## T1: Dup\n- lenses: [policy]\n')
    const dupTopicsRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-dup-topics'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-dup-topics.md', source_url: 'https://www.own-session.example/doc' },
      agent: await makeAgent(ctx, 'a-dup-topics', ws, 'analyst', seededFetchEvents, { isSeeded: true }),
      signal: new AbortController().signal,
    })
    assert.equal(dupTopicsRes.isError, true, '重复 T# 的 topics.md 必须 fail-closed')
    assert.match(JSON.stringify(dupTopicsRes.content), /\[EV_TOPICS_INVALID\]/)

    writeFileSync(join(bundle, 'topics.md'), '# Topics\n\n## T1: A\n- lenses: \n')
    const badLensLineRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-bad-lenses-line'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-bad-lenses.md', source_url: 'https://www.own-session.example/doc' },
      agent: await makeAgent(ctx, 'a-bad-lenses-line', ws, 'analyst', seededFetchEvents, { isSeeded: true }),
      signal: new AbortController().signal,
    })
    assert.equal(badLensLineRes.isError, true, '不可解析 lenses 行的 topics.md 必须 fail-closed')
    assert.match(JSON.stringify(badLensLineRes.content), /\[EV_TOPICS_INVALID\]/)
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
    rmSync(ext, { recursive: true, force: true })
  }
})

test('Wave B1a evidence-matrix 与 evidence_write_card：幂等剥 > 、禁 analysis 混入摘录节、逐 topic lens、file:// 限 bundle 内并写 provenance', async () => {
  const md = formatEvidenceCardMarkdown({
    title: '幂等引文测试',
    sourceUrl: 'https://example.com/a',
    sourceTier: 'primary',
    publisher: 'example.com',
    retrievedAt: '2026-12-29',
    quality: 'A',
    foundBy: 'analyst',
    supports: ['T1'],
    lens: 'official',
    quotes: ['> > 已带前缀的原文'],
    analysis: '正常解读。',
  })
  assert.ok(md.includes('\n> 已带前缀的原文\n'), 'formatEvidenceCardMarkdown 须幂等剥除前导 > ')
  assert.equal(md.includes('> >'), false)
  assert.throws(() => formatEvidenceCardMarkdown({
    title: '污染测试',
    sourceUrl: 'https://example.com/a',
    sourceTier: 'primary',
    publisher: 'example.com',
    retrievedAt: '2026-12-29',
    quality: 'A',
    foundBy: 'analyst',
    supports: ['T1'],
    lens: 'official',
    quotes: ['原文'],
    analysis: '## 原文摘录\n> 伪造摘录',
  }), /原文摘录/)

  const ws = mkdtempSync(join(tmpdir(), 'dr-ev-b1a-'))
  const ctx = await mountEvidenceHarness()
  try {
    const bundle = seedTopicsBundle(ws)
    mkdirSync(join(bundle, 'sources'), { recursive: true })
    writeFileSync(join(bundle, 'sources', 'local.txt'), 'Bundle-local verified excerpt.\n')
    writeFileSync(join(ws, 'workspace-outside.txt'), 'Outside bundle.\n')
    writeFileSync(join(bundle, 'topics.md'), [
      '# Topics',
      '## T1: 官方',
      '- scope_role: primary',
      '- lenses: [official]',
      '## T2: 定量',
      '- scope_role: primary',
      '- lenses: [quant]',
    ].join('\n'))

    const localEvents = makeReadPair('r-local', 'drt_ev_demo/sources/local.txt')
    const outEvents = makeReadPair('r-ws-out', 'workspace-outside.txt')

    // T1 只允许 official，传 quant 必被逐 topic 拦截（尽管 T2 声明了 quant）
    const crossLens = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-cross-lens'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-wrong-lens.md', supports: ['T1'], lens: 'quant', source_url: 'file://drt_ev_demo/sources/local.txt' },
      agent: await makeAgent(ctx, 'a-cross-lens', ws, 'analyst', localEvents),
      signal: new AbortController().signal,
    })
    assert.equal(crossLens.isError, true)
    assert.match(JSON.stringify(crossLens.content), /\[EV_LENS_OUT_OF_SCOPE\]/)

    // 工作区内但 bundle 外的 file:// 必须拒绝
    const wsOut = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-ws-out'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-ws-out.md', supports: ['T1'], lens: 'official', source_url: 'file://workspace-outside.txt' },
      agent: await makeAgent(ctx, 'a-ws-out', ws, 'analyst', outEvents),
      signal: new AbortController().signal,
    })
    assert.equal(wsOut.isError, true)
    assert.match(JSON.stringify(wsOut.content), /\[EV_INVALID_SOURCE_URL\]/)

    // bundle 内 file:// 正例自动原子落盘 provenance/<id>.json 并通过 provenanceOf 零 findings
    const okLocal = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-prov-ok'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-prov.md', supports: ['T1'], lens: 'official', source_url: 'file://drt_ev_demo/sources/local.txt' },
      agent: await makeAgent(ctx, 'a-prov-ok', ws, 'analyst', localEvents),
      signal: new AbortController().signal,
    })
    assert.equal(okLocal.isError, false, JSON.stringify(okLocal.content))
    const prov = provenanceOf(bundle)
    assert.deepEqual(prov.findings, [], `provenanceOf 应零问题：${JSON.stringify(prov.findings)}`)
    assert.ok(prov.records.has('t1-prov'))
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})

test('Wave E2 evidence_write_card：gap 缺口卡免引文/免抓取、跨轮同 URL overwrite 放行 lead 且保留 HTTP provenance', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-ev-e2-'))
  const ctx = await mountEvidenceHarness()
  try {
    const bundle = seedTopicsBundle(ws)
    mkdirSync(join(bundle, 'provenance'), { recursive: true })
    const fetchedEvents = makeFetchPair('f-e2', 'https://www.example.org/pricing')

    // 1. gap 缺口卡：免 source_url 与 quotes，直接落盘并通过 isGapCardText + parseEvidenceMeta
    const gapRes = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-gap'),
      name: 'evidence_write_card',
      arguments: {
        bundle: 'drt_ev_demo',
        filename: 't1-gap.md',
        kind: 'gap',
        title: '官方定价未公开',
        source_tier: 'primary',
        quality: 'D',
        supports: ['T1'],
        lens: 'official',
        analysis: '已检索官网定价页与文档，均未公布企业版价格。',
      },
      agent: await makeAgent(ctx, 'a-gap', ws, 'analyst', []),
      signal: new AbortController().signal,
    })
    assert.equal(gapRes.isError, false, JSON.stringify(gapRes.content))
    const gapText = readFileSync(join(bundle, 'evidence', 't1-gap.md'), 'utf8')
    assert.match(gapText, /# 缺口卡：官方定价未公开/)
    assert.match(gapText, /本卡不承载任何结论/)
    assert.equal(parseEvidenceMeta('t1-gap.md', gapText)?.sourceUrl, 'none')

    // 2. 先写入 HTTP 证据卡并模拟既有 HTTP provenance/*.json 侧车
    const initial = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-http-init'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-http.md' },
      agent: await makeAgent(ctx, 'a-http-init', ws, 'analyst', fetchedEvents),
      signal: new AbortController().signal,
    })
    assert.equal(initial.isError, false, JSON.stringify(initial.content))
    const httpProvPath = join(bundle, 'provenance', 't1-http.json')
    const httpProvBody = JSON.stringify({ kind: 'http', url: 'https://www.example.org/pricing', sha256: 'abc123' })
    writeFileSync(httpProvPath, httpProvBody)

    // 3. 跨会话（零 web_fetch 事件）由 lead 以 overwrite: true 修订同 URL 卡片 → 放行且保留 HTTP provenance
    const leadPatch = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-lead-patch'),
      name: 'evidence_write_card',
      arguments: {
        ...BASE_ARGS,
        filename: 't1-http.md',
        overwrite: true,
        analysis: '第二轮修订口径说明。',
      },
      agent: await makeAgent(ctx, 'lead-patch', ws, 'lead', []),
      signal: new AbortController().signal,
    })
    assert.equal(leadPatch.isError, false, JSON.stringify(leadPatch.content))
    assert.match(readFileSync(join(bundle, 'evidence', 't1-http.md'), 'utf8'), /第二轮修订口径说明/)
    assert.equal(existsSync(httpProvPath), true, '同 URL overwrite 绝不得误删既有 HTTP provenance')
    assert.equal(readFileSync(httpProvPath, 'utf8'), httpProvBody)

    // 4. 负控：lead 未匹配 URL 强行 overwrite 必须拒绝
    const leadWrongUrl = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-lead-wrong-url'),
      name: 'evidence_write_card',
      arguments: {
        ...BASE_ARGS,
        filename: 't1-http.md',
        source_url: 'https://evil.example/other',
        overwrite: true,
      },
      agent: await makeAgent(ctx, 'lead-wrong-url', ws, 'lead', []),
      signal: new AbortController().signal,
    })
    assert.equal(leadWrongUrl.isError, true)
    assert.match(JSON.stringify(leadWrongUrl.content), /\[EV_UNAUTHORIZED_PRESET\]/)

    // 4b. Wave E6a 负控：lead 篡改路径大小写或加 #fragment 必须拒绝（exactUrlKey 严格保真）
    for (const [idx, mutatedUrl] of ['https://www.example.org/PRICING', 'https://www.example.org/pricing#frag'].entries()) {
      const leadMutated = await executeModelToolFixture(ctx, {
        callId: ToolCallId(`c-ev-lead-mut-${idx}`),
        name: 'evidence_write_card',
        arguments: { ...BASE_ARGS, filename: 't1-http.md', source_url: mutatedUrl, overwrite: true },
        agent: await makeAgent(ctx, `lead-mut-${idx}`, ws, 'lead', []),
        signal: new AbortController().signal,
      })
      assert.equal(leadMutated.isError, true, `URL 变更 ${mutatedUrl} 必须拒绝 lead 免取证覆写`)
      assert.match(JSON.stringify(leadMutated.content), /\[EV_UNAUTHORIZED_PRESET\]/)
    }

    // 5. Wave E6a：analyst 改写为另一条已抓取 HTTP URL 时，必须清除绑定旧 URL 的过期 HTTP provenance
    const otherUrl = 'https://www.example.org/new-pricing'
    const otherEvents = makeFetchPair('f-e2-other', otherUrl)
    const analystSwitch = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-switch-http'),
      name: 'evidence_write_card',
      arguments: { ...BASE_ARGS, filename: 't1-http.md', source_url: otherUrl, overwrite: true },
      agent: await makeAgent(ctx, 'a-switch-http', ws, 'analyst', otherEvents),
      signal: new AbortController().signal,
    })
    assert.equal(analystSwitch.isError, false, JSON.stringify(analystSwitch.content))
    assert.equal(existsSync(httpProvPath), false, '切换至不同 HTTP URL 覆写后必须清除旧 URL 的过期 provenance')

    // 6. Wave E6a：覆写为 gap 缺口卡时，必须清除既有 HTTP provenance
    writeFileSync(httpProvPath, httpProvBody)
    const gapOverwrite = await executeModelToolFixture(ctx, {
      callId: ToolCallId('c-ev-gap-overwrite'),
      name: 'evidence_write_card',
      arguments: {
        bundle: 'drt_ev_demo',
        filename: 't1-http.md',
        kind: 'gap',
        title: '旧链接已失效',
        source_tier: 'primary',
        quality: 'D',
        supports: ['T1'],
        lens: 'official',
        analysis: '复核发现原页面失效，改为缺口卡。',
        overwrite: true,
      },
      agent: await makeAgent(ctx, 'a-gap-overwrite', ws, 'analyst', []),
      signal: new AbortController().signal,
    })
    assert.equal(gapOverwrite.isError, false, JSON.stringify(gapOverwrite.content))
    assert.equal(existsSync(httpProvPath), false, '以 gap 卡覆写时必须清除旧 HTTP provenance')
  } finally {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  }
})
