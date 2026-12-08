// agent-eval.spec.mjs — 基于 75 场历史 drt_* run 沉淀的 24 题 Agent 真实失效集校验与确定性接缝复现（含 dsh-llm-replay + ToolRuntime）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import SystemPrompt from '../../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime, { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import * as NativeToolExecutor from '../../../vendor/dsh/packages/core/tool-executor-native/src/index.ts'
import { Session, SessionId, SESSION_FORMAT_VERSION } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { deriveReplayScript, parseSessionLog } from '../../../vendor/dsh/packages/test-support/llm-replay/src/index.ts'
import { apply as applyGuards, inject as guardsInject } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { readinessOfSources } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { summarizeFirstAttempt } from '../../../checks/lib/analyze/first-attempt.mjs'
import { validateVersionTriplet } from '../../../checks/lib/probes/eval-stats.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const CORPUS_PATH = join(ROOT, 'tests', 'fixtures', 'agent-eval', 'cases.json')
const REPLAY_FIXTURE_PATH = join(ROOT, 'tests', 'fixtures', 'agent-eval', 'replay', 'retry-masking-session.v4.jsonl')

const tmpDirs = []
test.after(() => {
  for (const dir of tmpDirs) rmSync(dir, { recursive: true, force: true })
})

test('agent-eval ①：Open/Axial Coding 真实失效集形状、分桶（regression vs capability）与唯一 case_id 契约', () => {
  const corpus = JSON.parse(readFileSync(CORPUS_PATH, 'utf8'))
  assert.ok(corpus.codingBasis?.corpusSize >= 75, '须标注真实历史 run 样本基数（>=75）')
  const triplet = validateVersionTriplet({
    model_snapshot_id: 'deepseek-chat',
    pack_git_sha: 'working-tree',
    eval_set_sha: `agent-eval-v${corpus.version ?? 1}-${corpus.cases?.length ?? 0}`,
  })
  assert.ok(triplet.eval_set_sha.startsWith('agent-eval-v'))
  const cases = corpus.cases ?? []
  assert.ok(cases.length >= 20 && cases.length <= 30, `题目数须落在 20–30 区间，实得 ${cases.length}`)

  const reg = cases.filter((c) => c.bucket === 'regression')
  const cap = cases.filter((c) => c.bucket === 'capability')
  assert.equal(reg.length + cap.length, cases.length, '所有题目 bucket 只能是 regression 或 capability')
  assert.ok(reg.length >= 10 && cap.length >= 8, `regression(${reg.length}) 与 capability(${cap.length}) 均须有充足覆盖`)

  const ids = new Set()
  const deterministicModes = new Set(['in_process_guard', 'in_process_llm_replay'])
  const deterministicCount = cases.filter((c) => deterministicModes.has(c.repro_mode)).length
  assert.ok(deterministicCount >= 5, `至少 5 条高频接缝故障可进程内秒级复现，实得 ${deterministicCount}`)

  for (const c of cases) {
    assert.equal(typeof c.case_id, 'string')
    assert.ok(c.case_id.trim() !== '' && !ids.has(c.case_id), `case_id 重复或为空：${c.case_id}`)
    ids.add(c.case_id)
    assert.match(c.source_bundle ?? '', /^drt_/, `${c.case_id}: 必须追溯到真实 drt_* bundle`)
    assert.ok(typeof c.observed_symptom === 'string' && c.observed_symptom.length > 10)
    assert.ok(typeof c.target_invariant === 'string' && c.target_invariant.length > 10)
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
  await ctx.plugin(SystemPrompt, {})
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(/** @type {any} */ (NativeToolExecutor))
  ctx.tools.register(defineTool({
    name: 'write',
    description: 'write',
    parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
    output: { schema: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', required: true }, after: { type: 'string', required: true } } }, render: (_a, v) => [{ type: 'text', text: v.path }] },
    execute: async (a) => ({ path: a.file_path, after: a.content }),
  }))
  ctx.tools.register(defineTool({
    name: 'present',
    description: 'present',
    parameters: { files: { type: 'array', required: true, items: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', required: true } } } } },
    output: { schema: { type: 'string' }, render: (_a, v) => [{ type: 'text', text: String(v) }] },
    execute: async () => 'ok',
  }))
  const presets = new WeakMap()
  ctx.provide('workingDirectory', { get: () => ws })
  ctx.provide('agentPresets', { composedPreset: (c) => presets.get(c) })
  const fiber = ctx.plugin({ name: 'eval-guards', inject: [...guardsInject], apply: applyGuards })
  await fiber.await()

  try {
    const mkAgent = (id, preset) => {
      const c = new Context()
      presets.set(c, preset)
      return { id: SessionId(id), ctx: c, session: Session.create(SessionId(id), [], { version: SESSION_FORMAT_VERSION, id: SessionId(id), createdAt: Date.now(), cwd: ws, isSeeded: false }) }
    }
    const call = async (name, args, agent) => {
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
      return {
        ...batch.results[0].result,
        additionalContexts: batch.additionalContexts,
      }
    }

    // Case 1 (reg-01): Critic writes final.md -> guard 阻断
    const reg01 = await call('write', { file_path: 'drt_eval/final.md', content: 'x' }, mkAgent('c1', 'critic'))
    assert.equal(reg01.isError, true)
    assert.match(reg01.error?.message ?? '', /guard:critic-readonly/)

    // Case 2 (reg-02 & reg-03 & reg-05): present with stale v1 readiness + missing readable-v1 + missing HITL2 -> blocked
    const lead = mkAgent('l1', 'lead')
    const reg02 = await call('present', { files: [{ path: 'drt_eval/final.md' }] }, lead)
    assert.equal(reg02.isError, true)
    const reg05 = await call('present', { files: [{ path: 'drt_eval/final/v1.md' }] }, lead)
    assert.equal(reg05.isError, true)
    assert.match(reg05.error?.message ?? '', /readable-v1\.md|readiness\.json|HITL2/)

    // Case 3 (reg-04): readinessOfSources fail-closed when review/ dir lacks readiness.json
    const reg04 = readinessOfSources({ reviewText: '# R\nreadiness: PASS', declarationText: null, hasReviewDir: true })
    assert.equal(reg04.pass, false)
    assert.equal(reg04.source, 'missing')

    // Case 4 (reg-08): cross-t1t3 evidence card missing lens -> post-execute remediation context
    const reg08 = await call('write', {
      file_path: 'drt_eval/evidence/cross-t1t3.md',
      content: '---\nsource_url: https://example.com\nretrieved_at: 2026-11-29\nquality: A\nfound_by: analyst\nsupports: [C1]\nsource_tier: primary\npublisher: ex\n---\n\n## 原文摘录\n> quote\n\n## 解读\nanalysis\n',
    }, mkAgent('a1', 'analyst'))
    assert.match(reg08.additionalContexts?.[0]?.content?.[0]?.text ?? '', /\[guard:evidence-format\].*lens/)

    // Case 5 (reg-09): leads.md drifted 建议深挖 -> [guard:leads-format]
    const reg09 = await call('write', { file_path: 'drt_eval/leads.md', content: '## L1\n- 状态: 建议深挖\n' }, mkAgent('s1', 'scout'))
    assert.match(reg09.additionalContexts?.[0]?.content?.[0]?.text ?? '', /\[guard:leads-format\]/)

    // Case 6 (reg-10 & reg-11): findings.md shorthand & review/claims.json stale schema -> post-execute catches both
    const reg10 = await call('write', { file_path: 'drt_eval/findings.md', content: '## F1: C\n- gap: supported\n- 支撑证据: ev1\n' }, lead)
    assert.match(reg10.additionalContexts?.[0]?.content?.[0]?.text ?? '', /\[guard:findings-format\]/)
    const reg11 = await call('write', { file_path: 'drt_eval/review/claims.json', content: '{"version":1,"claims":[]}' }, lead)
    assert.match(reg11.additionalContexts?.[0]?.content?.[0]?.text ?? '', /\[guard:claims-schema\]/)

    // Case 7 (reg-12 via dsh-llm-replay + first-attempt): replayable JSONL session reveals hidden retry/guard failures
    const rawLog = readFileSync(REPLAY_FIXTURE_PATH, 'utf8')
    const events = parseSessionLog(rawLog)
    const script = deriveReplayScript(events)
    assert.ok(script.length >= 2 && script.every((s) => s.kind === 'chunks'), 'dsh-llm-replay deriveReplayScript 还原确定性回放脚本')
    const fa = summarizeFirstAttempt({ sessions: [{ sessionId: 'eval-retry-masking-0001', events }] })
    assert.equal(fa.fetches.firstAttemptOk, 0)
    assert.equal(fa.fetches.finalOk, 1)
    assert.equal(fa.artifacts.guardRemediations, 1)
    assert.equal(fa.artifacts.firstAttemptOk, 0)
  } finally {
    await ctx.fiber.dispose()
  }
})
