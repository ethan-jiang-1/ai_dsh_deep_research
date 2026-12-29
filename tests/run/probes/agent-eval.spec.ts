// agent-eval.spec.ts — 基于 75 场历史 drt_* run 沉淀的 24 题 Agent 真实失效集校验与确定性接缝复现（含 dsh-llm-replay + ToolRuntime）。
import { afterAll, test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { deriveReplayScript, parseSessionLog } from '../../../vendor/dsh/packages/test-support/llm-replay/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply as applyGuards, inject as guardsInject } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { parseReadinessDeclaration, readinessOfSources } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { auditBundle } from '../../../checks/lib/gates/evidence-audit-core.ts'
import { summarizeFirstAttempt } from '../../../checks/lib/analyze/first-attempt.ts'
import { validateVersionTriplet } from '../../../checks/lib/probes/eval-stats.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CORPUS_PATH = join(ROOT, 'tests', 'fixtures', 'agent-eval', 'cases.json')
const REPLAY_FIXTURE_PATH = join(ROOT, 'tests', 'fixtures', 'agent-eval', 'replay', 'retry-masking-session.v4.jsonl')

const tmpDirs: string[] = []
afterAll(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true })
})

interface EvalCase {
  case_id: string
  bucket: string
  repro_mode: string
  source_bundle?: string
  observed_symptom?: string
  target_invariant?: string
  execution?: string
  probe?: string
}

interface EvalCorpus {
  version?: number
  codingBasis?: { corpusSize: number }
  cases?: EvalCase[]
}

test('agent-eval ①：Open/Axial Coding 真实失效集形状、分桶（regression vs capability）与唯一 case_id 契约', () => {
  const corpus = JSON.parse(readFileSync(CORPUS_PATH, 'utf8')) as EvalCorpus
  assert.ok((corpus.codingBasis?.corpusSize ?? 0) >= 75, '须标注真实历史 run 样本基数（>=75）')
  const triplet = validateVersionTriplet({
    model_snapshot_id: 'deepseek-chat',
    pack_git_sha: 'working-tree',
    eval_set_sha: `agent-eval-v${corpus.version ?? 1}-${corpus.cases?.length ?? 0}`,
  })
  assert.ok(triplet.eval_set_sha.startsWith('agent-eval-v'))
  const cases = corpus.cases ?? []
  assert.ok(cases.length >= 20 && cases.length <= 30, `题目数须落在 20–30 区间，实得 ${cases.length}`)

  const reg = cases.filter(c => c.bucket === 'regression')
  const cap = cases.filter(c => c.bucket === 'capability')
  assert.equal(reg.length + cap.length, cases.length, '所有题目 bucket 只能是 regression 或 capability')
  assert.ok(reg.length >= 10 && cap.length >= 8, `regression(${reg.length}) 与 capability(${cap.length}) 均须有充足覆盖`)

  const ids = new Set<string>()
  const deterministicModes = new Set(['in_process_guard', 'in_process_llm_replay', 'in_process_evidence_audit'])
  const deterministicCount = cases.filter(c => deterministicModes.has(c.repro_mode)).length
  assert.ok(deterministicCount >= 7, `至少 7 条高频接缝/证据审计故障可进程内秒级复现，实得 ${deterministicCount}`)
  const executionCounts = new Map<string, number>()
  for (const c of cases) executionCounts.set(c.execution ?? '', (executionCounts.get(c.execution ?? '') ?? 0) + 1)
  assert.deepEqual(Object.fromEntries(executionCounts), { in_process: 14, probe: 8, headroom: 2 },
    'agent-eval 必须显式区分 in_process / probe / headroom；未接线的 capability 不得冒充已执行')

  for (const c of cases) {
    assert.equal(typeof c.case_id, 'string')
    assert.ok(c.case_id.trim() !== '' && !ids.has(c.case_id), `case_id 重复或为空：${c.case_id}`)
    ids.add(c.case_id)
    assert.match(c.source_bundle ?? '', /^drt_/, `${c.case_id}: 必须追溯到真实 drt_* bundle`)
    assert.ok(typeof c.observed_symptom === 'string' && c.observed_symptom.length > 10)
    assert.ok(typeof c.target_invariant === 'string' && c.target_invariant.length > 10)
    if (c.execution === 'in_process') {
      assert.ok(deterministicModes.has(c.repro_mode), `${c.case_id}: in_process 必须使用确定性 repro_mode`)
    } else if (c.execution === 'probe') {
      assert.ok(c.bucket === 'regression' || c.bucket === 'capability', `${c.case_id}: probe 只能用于 regression 或 capability`)
      assert.ok(typeof c.probe === 'string' && existsSync(join(ROOT, c.probe)), `${c.case_id}: probe 入口不在位`)
    } else if (c.execution === 'headroom') {
      assert.equal(c.bucket, 'capability', `${c.case_id}: headroom 只能是 capability`)
    } else {
      assert.fail(`${c.case_id}: 缺 execution（in_process / probe / headroom）`)
    }
  }
})

test('agent-eval ②：高频接缝 regression 集（>=7 条真实失效切片 via ToolRuntime + dsh-llm-replay 秒级全拦/全测）', async () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-agent-eval-'))
  tmpDirs.push(ws)
  const bundle = join(ws, 'drt_eval')
  mkdirSync(join(bundle, 'final'), { recursive: true })
  mkdirSync(join(bundle, 'review'), { recursive: true })
  writeFileSync(join(bundle, 'question.md'), '# Q\n\n- 研究类型: comparison\n\n## Decisions\n- HITL1: scoped\n')
  writeFileSync(join(bundle, 'final', 'v1.md'), '# Report\n')
  writeFileSync(join(bundle, 'review.md'), '# Review\n\nreadiness: PASS\n')
  // reg-05/reg-06：重放 drt_pg-latest-stable / drt_sodium-ion-bess 真实的旧版 invalid readiness.json
  writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
    version: 1, readiness: 'PASS', critical: 0, unverified: 0, ts: '2026-11-20T21:58:29+08:00',
  }))

  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await mountAgentLoopTestHarness(ctx)
  ctx.tools.register(defineTool({
    name: 'write',
    description: 'write',
    parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
    output: { schema: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', required: true }, after: { type: 'string', required: true } } }, render: (_a, v) => [{ type: 'text', text: v.path }] },
    execute: async a => ({ path: a.file_path, after: a.content }),
  }))
  ctx.tools.register(defineTool({
    name: 'present',
    description: 'present',
    parameters: { files: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', required: true } } } } },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: v }] },
    execute: async () => 'ok',
  }))
  const presets = new WeakMap<Context, string>()
  ctx.provide('agentPresets', { composedPreset: (c: Context) => presets.get(c) })
  const fiber = ctx.plugin({ name: 'eval-guards', inject: [...guardsInject], apply: applyGuards })
  await fiber.await()

  try {
    type EvalAgent = NonNullable<Parameters<typeof ctx.tools.execute>[0]['agent']>
    const mkAgent = async (id: string, preset: string): Promise<EvalAgent> => {
      const handle = await ctx.agents.create({
        sessionId: SessionId(id),
        meta: { cwd: ws, agentPreset: preset, isSeeded: false },
      })
      presets.set(handle.agent.ctx, preset)
      return handle.agent
    }
    const call = async (name: string, args: Record<string, unknown>, agent: EvalAgent) => {
      const batch = await ctx.tools.execute({
        signal: new AbortController().signal,
        calls: [{
          type: 'tool-call',
          id: ToolCallId(`eval-${name}-${Math.random().toString(36).slice(2)}`),
          name,
          arguments: JSON.stringify(args),
        }],
        agent,
      })
      const firstResult = batch.results[0]
      assert.ok(firstResult !== undefined)
      return {
        ...firstResult.result,
        additionalContexts: batch.additionalContexts,
      }
    }

    // Case 1 (reg-01): Critic writes final.md -> guard 阻断
    const reg01 = await call('write', { file_path: 'drt_eval/final.md', content: 'x' }, await mkAgent('c1', 'critic'))
    assert.equal(reg01.isError, true)
    assert.match(reg01.error?.message ?? '', /guard:critic-readonly/)

    // Case 2 (reg-02 & reg-03 & reg-05): present with stale v1 readiness + missing readable-v1 + missing HITL2 -> blocked
    const lead = await mkAgent('l1', 'lead')
    const reg02 = await call('present', { files: [{ path: 'drt_eval/final.md' }] }, lead)
    assert.equal(reg02.isError, true)
    const reg05 = await call('present', { files: [{ path: 'drt_eval/final/v1.md' }] }, lead)
    assert.equal(reg05.isError, true)
    assert.match(reg05.error?.message ?? '', /readable-v1\.md|readiness\.json|HITL2/)

    // Case 2b (reg-06): readiness.json missing integer counts -> invalid.
    const reg06 = parseReadinessDeclaration(JSON.stringify({ version: 2, readiness: 'PASS', conditional: false }))
    assert.equal(reg06.ok, false)

    // Case 2c (reg-07): all present prerequisites except HITL2 -> blocked with HITL2 reason.
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 2,
      readiness: 'PASS',
      conditional: false,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
    }))
    writeFileSync(join(bundle, 'final', 'readable-v1.md'), '# Report\n')
    const reg07 = await call('present', {
      files: [
        { path: 'drt_eval/final/readable-v1.md' },
        { path: 'drt_eval/final/v1.md' },
      ],
    }, lead)
    assert.equal(reg07.isError, true)
    assert.match(reg07.error?.message ?? '', /HITL2/)

    // Case 3 (reg-04): readinessOfSources fail-closed when review/ dir lacks readiness.json
    const reg04 = readinessOfSources({ reviewText: '# R\nreadiness: PASS', declarationText: null, hasReviewDir: true })
    assert.equal(reg04.pass, false)
    assert.equal(reg04.source, 'missing')

    // Case 4 (reg-08): bare write to evidence/*.md is hard-blocked pre-execute (Wave E2 evidence_write_card tool-only)
    const reg08 = await call('write', {
      file_path: 'drt_eval/evidence/cross-t1t3.md',
      content: '---\nsource_url: https://example.com\nretrieved_at: 2026-11-29\nquality: A\nfound_by: analyst\nsupports: [C1]\nsource_tier: primary\npublisher: ex\n---\n\n## 原文摘录\n> quote\n\n## 解读\nanalysis\n',
    }, await mkAgent('a1', 'analyst'))
    assert.equal(reg08.isError, true, 'Wave E2: 裸写 evidence/*.md 必须在执行前硬拒')
    assert.match(JSON.stringify(reg08.content), /\[guard:evidence-tool-only\]/)

    // Case 5 (reg-09): bare write to leads.md is hard-blocked pre-execute (Wave E2 leads_commit_index tool-only)
    const reg09 = await call('write', { file_path: 'drt_eval/leads.md', content: '## L1\n- 状态: 建议深挖\n' }, await mkAgent('s1', 'scout'))
    assert.equal(reg09.isError, true, 'Wave E2: 裸写 leads.md 必须在执行前硬拒')
    assert.match(JSON.stringify(reg09.content), /\[guard:leads-tool-only\]/)

    // Case 6 (reg-10 & reg-11): bare write to findings.md & review/claims.json -> pre-execution hard block
    const reg10 = await call('write', { file_path: 'drt_eval/findings.md', content: '## F1: C\n- gap: supported\n- 支撑证据: ev1\n' }, lead)
    assert.equal(reg10.isError, true, 'Wave E2: 裸写 findings.md 必须在执行前硬拒')
    assert.match(JSON.stringify(reg10.content), /\[guard:findings-tool-only\]/)
    const reg11 = await call('write', { file_path: 'drt_eval/review/claims.json', content: '{"version":1,"claims":[]}' }, lead)
    assert.equal(reg11.isError, true, 'D3a: 裸写 review/claims.json 必须在执行前硬拒')
    assert.match(JSON.stringify(reg11.content), /\[guard:claims-tool-only\]/)

    // Case 7 (reg-12 via dsh-llm-replay + first-attempt): replayable JSONL session reveals hidden retry/guard failures
    const rawLog = readFileSync(REPLAY_FIXTURE_PATH, 'utf8')
    const events = parseSessionLog(rawLog)
    const script = deriveReplayScript(events)
    assert.ok(script.length >= 2 && script.every(s => s.kind === 'chunks'), 'dsh-llm-replay deriveReplayScript 还原确定性回放脚本')
    const fa = summarizeFirstAttempt({ sessions: [{ sessionId: 'eval-retry-masking-0001', events }] })
    assert.equal(fa.fetches.firstAttemptOk, 0)
    assert.equal(fa.fetches.finalOk, 1)
    assert.equal(fa.artifacts.guardRemediations, 1)
    assert.equal(fa.artifacts.firstAttemptOk, 0)
  } finally {
    await ctx.fiber.dispose()
  }
})

test('agent-eval ③：cap-01（搜索摘要未抓取 URL）与 cap-02（父域名 ≠ 深层 PDF URL）离线 V4 JSONL 证据审计回归', () => {
  const ws = mkdtempSync(join(tmpdir(), 'dr-agent-eval-cap0102-'))
  tmpDirs.push(ws)
  const sessionsRoot = join(ws, 'sessions', 'grp')
  mkdirSync(sessionsRoot, { recursive: true })

  // cap-01: drt_cn-moe-2026 复现 —— source_url 仅出现在 web_search 摘要中，从未被 web_fetch 成功抓取
  const cap01Bundle = join(ws, 'drt_cn-moe-cap01')
  mkdirSync(join(cap01Bundle, 'evidence'), { recursive: true })
  writeFileSync(join(cap01Bundle, 'topics.md'), '# Topics\n\n## T1\n- lenses: official\n')
  writeFileSync(join(cap01Bundle, 'evidence', 'gapA-a1-safetensors.md'), [
    '---',
    'source_url: https://huggingface.co/api/models/org/moe-model/tree/main',
    'retrieved_at: 2026-11-20',
    'quality: A',
    'found_by: analyst',
    'supports: T1',
    'lens: official',
    'source_tier: primary',
    'publisher: huggingface.co',
    '---',
    '',
    '## 原文摘录',
    '',
    '> safetensors total parameters 671B across 163 shards in main branch.',
    '',
    '## 解读',
    '权重分片汇总。',
  ].join('\n'))
  writeFileSync(join(cap01Bundle, 'final.md'), '# Report\n\n结论 [来源: evidence/gapA-a1-safetensors.md]。\n')
  writeFileSync(join(sessionsRoot, 'cap01.v4.jsonl'), [
    JSON.stringify({ type: 'session', version: 4, id: 'cap01-s1', cwd: ws }),
    JSON.stringify({ type: 'user/message', data: { content: [{ type: 'text', text: 'working on drt_cn-moe-cap01' }] } }),
    JSON.stringify({ type: 'tool/call', data: { callId: 's1', name: 'web_search', arguments: JSON.stringify({ query: 'moe safetensors' }) } }),
    JSON.stringify({
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 's1',
          isError: false,
          content: [{ type: 'text', text: '1. https://huggingface.co/api/models/org/moe-model/tree/main — safetensors total parameters 671B across 163 shards in main branch.' }],
        },
      },
    }),
  ].join('\n'))

  const cap01Res = auditBundle(cap01Bundle, join(ws, 'sessions'))
  assert.equal(cap01Res.stats.srcNeverFetched, 1, 'cap-01: 搜索摘要 URL 未 web_fetch 必计 srcNeverFetched=1')
  assert.ok(
    cap01Res.findings.some(f => f.level === 'MAJOR' && f.kind === 'source_url 未抓取' && f.detail.includes('未真正抓取')),
    `cap-01: 应产出 MAJOR「source_url 未抓取（未真正抓取）」，实得 ${JSON.stringify(cap01Res.findings)}`,
  )

  // cap-02: drt_token-factory 复现 —— 日志仅出现父域名首页，从未抓取深层 PDF URL
  const cap02Bundle = join(ws, 'drt_token-factory-cap02')
  mkdirSync(join(cap02Bundle, 'evidence'), { recursive: true })
  writeFileSync(join(cap02Bundle, 'topics.md'), '# Topics\n\n## T4\n- lenses: official\n')
  writeFileSync(join(cap02Bundle, 'evidence', 'ev-t4-01.md'), [
    '---',
    'source_url: https://reports.example.org/2026/q4/token-factory-deep-dive.pdf',
    'retrieved_at: 2026-11-22',
    'quality: A',
    'found_by: analyst',
    'supports: T4',
    'lens: official',
    'source_tier: primary',
    'publisher: reports.example.org',
    '---',
    '',
    '## 原文摘录',
    '',
    '> Token factory capital expenditure reached 12.4B USD in fiscal 2026.',
    '',
    '## 解读',
    '资本开支数据。',
  ].join('\n'))
  writeFileSync(join(cap02Bundle, 'final.md'), '# Report\n\n资本开支 [来源: evidence/ev-t4-01.md]。\n')
  writeFileSync(join(sessionsRoot, 'cap02.v4.jsonl'), [
    JSON.stringify({ type: 'session', version: 4, id: 'cap02-s1', cwd: ws }),
    JSON.stringify({ type: 'user/message', data: { content: [{ type: 'text', text: 'working on drt_token-factory-cap02' }] } }),
    JSON.stringify({ type: 'tool/call', data: { callId: 'f1', name: 'web_fetch', arguments: JSON.stringify({ url: 'https://reports.example.org/' }) } }),
    JSON.stringify({
      type: 'tool/result',
      data: {
        message: {
          toolCallId: 'f1',
          isError: false,
          content: [{ type: 'text', text: 'Fetched https://reports.example.org/ — Welcome to Reports Portal.' }],
        },
      },
    }),
  ].join('\n'))

  const cap02Res = auditBundle(cap02Bundle, join(ws, 'sessions'))
  assert.equal(cap02Res.stats.srcNeverFetched, 1, 'cap-02: 深层 PDF URL 未抓必计 srcNeverFetched=1')
  assert.ok(
    cap02Res.findings.some(f => f.level === 'MAJOR' && f.kind === '仅域名可溯源'),
    `cap-02: 父域名命中但深层 PDF 未出现应报 MAJOR「仅域名可溯源」，实得 ${JSON.stringify(cap02Res.findings)}`,
  )
  assert.ok(
    cap02Res.findings.some(f => f.level === 'MAJOR' && f.kind === 'source_url 未抓取' && f.detail.includes('仅域名出现过')),
    'cap-02: source_url 未抓取措辞应精确到「仅域名出现过、该 URL 未被抓取」',
  )
})
