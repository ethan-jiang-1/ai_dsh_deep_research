// guards-effect.spec.ts — DSH 原生 ToolRuntime 进程内合同：ctx.tools.guard 单调守卫 + tools/post-execute 写后修法 + HMR dispose。
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, workerPresets } from '../../../checks/lib/shared/roles.ts'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import SystemPrompt from '../../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime, { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import * as NativeToolExecutor from '../../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import { Session, SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { createMessage, createToolResultMessage, ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply, inject, name as guardsPluginName } from '../../../packages/deep-research-pack/src/guards/index.ts'
import { extractSlugFromToolArgs, latestWriteBundleSlugOf, OwnSessionJournal } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { RUN_SLUG } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { toolCall, toolResult } from '../../fixtures/events.ts'
import {
  artifactOwnerRestriction,
  extractApplyPatchTargets,
  inspectWrittenArtifact,
  isCriticRestrictedTarget,
  isMethodEditorRestrictedTarget,
  isReadinessDeclarationTarget,
  isWorkspaceDefaultsTarget,
  isWorkspaceMethodLibraryTarget,
  normalizeGuardPath,
  validateAskUserGuard,
  validatePresentGuard,
  validateSandboxEscalationGuard,
} from '../../../packages/deep-research-pack/src/guards/policy.ts'
import { planIndex } from '../../../packages/deep-research-pack/src/lib/plan/plan-core.ts'
import { validatePlanDocument } from '../../../packages/deep-research-pack/src/lib/plan/plan-validate.ts'
import { validateProtocol } from '../../../packages/deep-research-pack/src/lib/run/protocol-schema.ts'
import { validateReadableDocument } from '../../../packages/deep-research-pack/src/lib/run/readable-schema.ts'
import { parseTopicsReport } from '../../../packages/deep-research-pack/src/lib/run/topics-schema.ts'
import { validateVerdictsFile } from '../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts'
import { validateProtocol as gateValidateProtocol } from '../../../checks/lib/gates/protocol-core.ts'
import { parseTopicsReport as gateParseTopicsReport } from '../../../checks/lib/gates/findings-core.ts'


const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

function makeWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dr-guards-effect-'))
  dirs.push(dir)
  return dir
}

const VALID_EVIDENCE = [
  '---',
  'source_url: https://example.com/spec',
  'retrieved_at: 2026-11-29',
  'quality: A',
  'found_by: scout',
  'supports: [C1]',
  'source_tier: primary',
  'publisher: example.com',
  'lens: official',
  '---',
  '',
  '## 原文摘录',
  '> Original technical specification excerpt with concrete measurement.',
  '',
  '## 解读',
  'This primary document confirms C1 under the tested configuration.',
  '',
].join('\n')

function seedValidBundle(cwd: string, slug = 'drt_demo', {
  quickFactual = false,
  readinessStatus = 'PASS',
  hitl2 = true,
  withReader = true,
  withClaimCoverage = true,
  reviewText,
  rawReadinessJson,
}: {
  quickFactual?: boolean
  readinessStatus?: string | null
  hitl2?: boolean
  withReader?: boolean
  withClaimCoverage?: boolean
  reviewText?: string
  rawReadinessJson?: string
} = {}) {
  const bundle = join(cwd, slug)
  mkdirSync(join(bundle, 'final'), { recursive: true })
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  mkdirSync(join(bundle, 'review'), { recursive: true })

  const qLines = [
    '# Research Question',
    quickFactual ? '- 研究类型: quick_factual' : '- 研究类型: comparison',
    '',
    '## Decisions',
    ...(hitl2 ? ['- HITL2: 用户拍板通过，允许交付'] : ['- HITL1: 范围锁定']),
    '',
  ]
  const finalBody = '# Final Report\n\nVerified claim [来源: evidence/e1.md].\n'
  const finalSha256 = createHash('sha256').update(Buffer.from(finalBody, 'utf8')).digest('hex')
  writeFileSync(join(bundle, 'question.md'), qLines.join('\n'))
  writeFileSync(join(bundle, 'final.md'), finalBody)
  writeFileSync(join(bundle, 'final', 'v1.md'), finalBody)
  if (withReader) {
    writeFileSync(join(bundle, 'final', 'readable-v1.md'), '# Readable Final\n\nSummary.\n')
  }
  if (!quickFactual) {
    const effStatus = readinessStatus ?? 'PASS'
    writeFileSync(join(bundle, 'review.md'), reviewText ?? `# Review\n\nreadiness: ${effStatus}\n`)
    if (rawReadinessJson !== undefined) {
      writeFileSync(join(bundle, 'review', 'readiness.json'), rawReadinessJson)
    } else if (readinessStatus !== null) {
      writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
        version: 3,
        readiness: readinessStatus,
        conditional: false,
        round: 1,
        at: '2026-12-26T00:00:00.000Z',
        counts: {
          critical: 0,
          major: readinessStatus === 'FAIL' ? 1 : 0,
          minor: 0,
          unverified: 0,
          rechecked_urls: 0,
        },
        ...(readinessStatus === 'PASS' ? { finalSha256, finalRef: 1 } : {}),
      }))
    }
  }
  if (!quickFactual && withClaimCoverage) seedClaimCoverage(bundle)
  return bundle
}

function seedClaimTable(bundle: string, finalRef = 1): void {
  writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
    version: 2,
    finalRef,
    claims: [{
      id: 'C1',
      text: 'Verified claim',
      critical: true,
      topics: ['T1'],
      evidence: ['evidence/e1.md'],
      urls: [],
    }],
  }))
}

function seedClaimCoverage(bundle: string, finalRef = 1): void {
  seedClaimTable(bundle, finalRef)
  const rawItem = {
    claim_id: 'C1',
    verdict: 'supported',
    quote: 'Verified claim',
    reason: 'ok',
    rechecked_urls: [],
    source_tier_ok: true,
  }
  writeFileSync(join(bundle, 'review', 'verdicts-r1.json'), JSON.stringify({
    version: 1,
    round: 1,
    batches: [{ session: 'child-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
    verdicts: [{ ...rawItem, batch: 0 }],
  }))
}

function approvedProtocol(critic: 'light' | 'report', claimVerification: 'on' | 'off'): Record<string, unknown> {
  return {
    schema: 1,
    version: 1,
    status: 'approved',
    created: '2026-12-26T00:00:00Z',
    approved_at: '2026-12-27T00:00:00Z',
    approval_basis: 'card',
    method: {
      id: '方案比较',
      kind: 'preset',
      library_name: null,
      library_fields_sha256: null,
      fields: { source: '官方文档', verify: '交叉核验', report: '对比表', limit: '不作投资建议' },
      adjustments: [],
    },
    source_scope: { families: ['official'], domains: [], exclude_domains: [], recency: null, language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', band_v: 1, nodes_max: 12, cells_max: 8, waves_max: 6, allowed_depths: ['L1', 'L2'] },
    output: { shape: 'full_report', sections: ['结论'], length: null, format: 'md', audience: '研发团队' },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic, claim_verification: claimVerification },
    deviations: [],
  }
}

function approvedProtocolQuestion(version = 1): string {
  return [
    '# Research Question',
    '- 研究类型: comparison',
    '',
    '## Protocol',
    `protocol: v${version}`,
    '',
    '## Decisions',
    '- HITL2: 用户拍板通过，允许交付',
    `- 2026-12-27 protocol: v${version}`,
    '',
  ].join('\n')
}

async function createRuntimeHarness(cwd: string, options: { workflowTimeoutMs?: number } = {}) {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx)

  const counts = {
    write: 0,
    edit: 0,
    apply_patch: 0,
    present: 0,
    ask_user_question: 0,
    create_goal: 0,
    team_task_update: 0,
    wait_agent: 0,
    send_message: 0,
    structured_output: 0,
  }
  const textOutput = {
    schema: { type: 'string' } as const,
    render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: String(value) }],
  }

  ctx.tools.register(defineTool({
    name: 'write',
    description: 'write file',
    parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { path: { type: 'string', required: true }, after: { type: 'string', required: true } },
      },
      render: (_args, value) => [{ type: 'text', text: `wrote:${value.path}` }],
    },
    async execute(args) {
      counts.write += 1
      return { path: args.file_path, after: args.content }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'edit',
    description: 'edit file',
    parameters: {
      file_path: { type: 'string', required: true },
      old_string: { type: 'string', required: true },
      new_string: { type: 'string', required: true },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { path: { type: 'string', required: true }, after: { type: 'string', required: true } },
      },
      render: (_args, value) => [{ type: 'text', text: `edited:${value.path}` }],
    },
    async execute(args) {
      counts.edit += 1
      return { path: args.file_path, after: args.new_string }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'apply_patch',
    description: 'apply patch',
    parameters: { input: { type: 'string', required: true } },
    output: textOutput,
    async execute() {
      counts.apply_patch += 1
      return 'patched'
    },
  }))

  ctx.tools.register(defineTool({
    name: 'present',
    description: 'present deliverables',
    parameters: {
      files: {
        type: 'array',
        required: true,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: { path: { type: 'string', required: true }, description: { type: 'string' } },
        },
      },
    },
    output: textOutput,
    async execute() {
      counts.present += 1
      return 'presented'
    },
  }))

  for (const teamTool of ['ask_user_question', 'create_goal', 'team_task_update', 'wait_agent', 'send_message', 'structured_output'] as const) {
    ctx.tools.register(defineTool({
      name: teamTool,
      description: teamTool,
      parameters: {},
      output: textOutput,
      async execute() {
        counts[teamTool] += 1
        return `ok:${teamTool}`
      },
    }))
  }

  const presetMap = new WeakMap<Context, string>()
  const sessionPresetMap = new WeakMap<Session, string>()
  const rootMap = new WeakMap<object, object>()
  const nameMap = new WeakMap<object, { self: string; parent: string | undefined }>()

  const wdMap = new WeakMap<Session, string>()

  ctx.provide('workingDirectory', {
    get: (session: Session) => wdMap.get(session) ?? session.header.cwd,
  })
  ctx.provide('agentPresets', {
    composedPreset: (agentCtx: Context) => presetMap.get(agentCtx),
    presetForSession: (session: Session) => sessionPresetMap.get(session) ?? null,
  })
  ctx.provide('subagents', {
    rootOf: (agent: object) => rootMap.get(agent) ?? agent,
    namesOf: (agent: object) => nameMap.get(agent) ?? { self: 'lead', parent: undefined },
  })

  ctx.tools.register(defineTool({
    name: 'boom',
    description: 'always fail',
    parameters: {},
    output: textOutput,
    async execute() { throw new Error('boom') },
  }))

  ctx.tools.register(defineTool({
    name: 'workflow',
    description: 'wait until aborted',
    parameters: {},
    output: textOutput,
    async execute(_args, exec) {
      await new Promise<void>((done) => {
        if (exec.signal.aborted) { done(); return }
        exec.signal.addEventListener('abort', () => { done() }, { once: true })
      })
      return 'aborted'
    },
  }))

  const fiber = ctx.plugin({ name: guardsPluginName, inject: [...inject], apply: (c: Context) => { apply(c, options) } })
  await fiber.await()
  await mountAgentLoopTestHarness(ctx)

  async function makeAgent(id: string, {
    preset,
    teamMemberName,
    parentAgent,
    loadedSkill,
    delegationDepth,
  }: {
    preset?: string
    teamMemberName?: string
    parentAgent?: object
    loadedSkill?: string
    delegationDepth?: number
  } = {}): Promise<Agent> {
    const isChild = parentAgent !== undefined || teamMemberName !== undefined
    const handle = await ctx.agents.create({
      sessionId: SessionId(id),
      meta: {
        cwd,
        isSeeded: false,
        ...(preset === undefined ? {} : { agentPreset: preset }),
        ...(isChild ? { origin: 'subagent' } : {}),
        ...(delegationDepth === undefined ? {} : { delegationDepth }),
      },
    })
    const { agent } = handle
    if (loadedSkill) {
      const msg = createMessage({
        role: 'assistant',
        content: [{
          type: 'tool-call',
          id: ToolCallId('call-skill-1'),
          name: 'skill',
          arguments: JSON.stringify({ name: loadedSkill }),
        }],
        source: { kind: 'model', provider: 'mock', model: 'mock-model' },
      })
      agent.session.append('assistant/message', { turn: 1, step: 1, message: msg, stream: [] }, { surfaceOp: 'append' })
    }
    if (preset !== undefined) {
      presetMap.set(agent.ctx, preset)
      sessionPresetMap.set(agent.session, preset)
    }
    if (isChild) {
      rootMap.set(agent, parentAgent ?? { id: SessionId('root-lead') })
      nameMap.set(agent, { self: teamMemberName ?? id, parent: 'lead' })
    } else {
      rootMap.set(agent, agent)
      nameMap.set(agent, { self: 'lead', parent: undefined })
    }
    return agent
  }

  async function runTool(toolName: string, args: Record<string, unknown>, agent?: Agent) {
    const callId = ToolCallId(`call-${toolName}-${Math.random().toString(36).slice(2)}`)
    const batch = await ctx.tools.execute({
      signal: new AbortController().signal,
      calls: [{
        type: 'tool-call',
        id: callId,
        name: toolName,
        arguments: JSON.stringify(args),
      }],
      ...(agent === undefined ? {} : { agent }),
    })
    const firstResult = batch.results[0]
    assert.ok(firstResult !== undefined)
    return {
      ...firstResult.result,
      ...(batch.additionalContexts.length > 0 ? { additionalContexts: batch.additionalContexts } : {}),
    }
  }

  return {
    ctx,
    fiber,
    counts,
    makeAgent,
    runTool,
    setWorkingDir: (agent: Agent, dir: string) => { wdMap.set(agent.session, dir) },
  }
}

// 负例留证 2026-12-20：BUG-857——修复前 lead+teamMemberName critic 写 review/readiness.json 放行、
// analyst+loadedSkill adversarial-review 写 final 报 CRITIC_READONLY；修复后两者均走 ARTIFACT_OWNER_FORBIDDEN，
// critic preset 仍可写 readiness。
test('BUG-857：critic 身份只认 preset，loadedSkills / teamMemberName 不得提权', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const leadNamedCritic = await makeAgent('a-857-lead-named-critic', { preset: 'lead', teamMemberName: 'critic' })
    const blockedReview = await runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, leadNamedCritic)
    assert.equal(blockedReview.isError, true, 'BUG-857: lead named critic must not gain critic-owned writes')
    assert.deepEqual(blockedReview.error?.info, { name: 'DeepResearchGuardError', code: 'ARTIFACT_OWNER_FORBIDDEN' })

    const blockedReady = await runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{"version":3,"readiness":"PASS"}' }, leadNamedCritic)
    assert.equal(blockedReady.isError, true, 'M1.1: bare write to readiness.json must be blocked')
    assert.deepEqual(blockedReady.error?.info, { name: 'DeepResearchGuardError', code: 'READINESS_BARE_WRITE' })

    const skillHolder = await makeAgent('a-857-skill-holder', { preset: 'analyst', loadedSkill: 'adversarial-review' })
    const blockedFinal = await runTool('write', { file_path: 'drt_demo/final.md', content: 'tamper' }, skillHolder)
    assert.equal(blockedFinal.isError, true, 'BUG-857: adversarial-review skill must not grant critic identity')
    assert.deepEqual(blockedFinal.error?.info, { name: 'DeepResearchGuardError', code: 'ARTIFACT_OWNER_FORBIDDEN' })

    const critic = await makeAgent('a-857-critic', { preset: 'critic' })
    const criticReview = await runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, critic)
    assert.equal(criticReview.isError, false, 'critic preset can still write review.md')
    const criticBareReady = await runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{}' }, critic)
    assert.equal(criticBareReady.isError, true, 'M1.1: even critic must use review_submit_readiness instead of bare write')
    assert.deepEqual(criticBareReady.error?.info, { name: 'DeepResearchGuardError', code: 'READINESS_BARE_WRITE' })
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-20：BUG-858——修复前 setWorkingDir 到 drt_858_block/final 后 present v1.md 放行，
// drt_858_ok 下 final/readable-v1.md 相对路径被误拒；修复后按会话 cwd 解析 + workspaceRoot 判归。
test('BUG-858：present 前置守卫与 tool-present 共用会话 cwd（cd 进 bundle 不得绕过 / 合法相对路径不误拒）', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool, setWorkingDir, counts } = await createRuntimeHarness(cwd)
  try {
    seedValidBundle(cwd, 'drt_858_block', { readinessStatus: 'FAIL' })
    const lead = await makeAgent('a-858-lead', { preset: 'lead' })
    setWorkingDir(lead, join(cwd, 'drt_858_block', 'final'))
    const blocked = await runTool('present', { files: [{ path: 'v1.md' }] }, lead)
    assert.equal(blocked.isError, true, 'BUG-858: relative path from inside bundle/final must not bypass present-prereq')
    assert.match(blocked.error?.message ?? '', /\[guard:present-prereq\]/)
    assert.equal(counts.present, 0)

    seedValidBundle(cwd, 'drt_858_ok')
    const lead2 = await makeAgent('a-858-lead-ok', { preset: 'lead' })
    setWorkingDir(lead2, join(cwd, 'drt_858_ok'))
    const ok = await runTool('present', { files: [{ path: 'final/readable-v1.md' }, { path: 'final/v1.md' }] }, lead2)
    assert.equal(ok.isError, false, 'BUG-858: valid present from inside bundle cwd must be allowed')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-20：BUG-859——修复前祖先 /drt_projects/ 让 isCriticRestrictedTarget(readiness) 返回 true、
// artifactOwnerRestriction 返回 null；修复后按最末 drt_ 段判归并返回正确 owner。
test('BUG-859：祖先目录含 drt_* 不得让 owner 守卫失效或拒绝 critic 合法写入', () => {
  const root = '/Users/alice/drt_projects'
  const review = '/Users/alice/drt_projects/drt_demo/review.md'
  const readiness = '/Users/alice/drt_projects/drt_demo/review/readiness.json'
  assert.equal(isCriticRestrictedTarget(review), false)
  assert.equal(isReadinessDeclarationTarget(readiness), true)
  assert.deepEqual(artifactOwnerRestriction(readiness, root, { isCritic: false, isTopLevelLead: true }), { owner: 'critic', rel: 'review/readiness.json' })
  assert.deepEqual(artifactOwnerRestriction('/Users/alice/drt_projects/drt_demo/final/v1.md', root, { isCritic: false, isTopLevelLead: false }), { owner: 'lead', rel: 'final/v1.md' })
})

test('guards ①：Critic / claim-verdict 单调守卫阻断写 final 与 evidence，放行 review 与其他角色', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const criticPreset = await makeAgent('a-critic-preset', { preset: 'critic' })
    const analystAgent = await makeAgent('a-analyst', { preset: 'analyst' })

    const r1 = await runTool('write', { file_path: 'drt_demo/final.md', content: 'tamper' }, criticPreset)
    assert.equal(r1.isError, true)
    assert.match(r1.error?.message ?? '', /\[guard:critic-readonly\]/)
    assert.deepEqual(r1.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const r2 = await runTool('edit', { file_path: 'drt_demo/final/v1.md', old_string: 'a', new_string: 'b' }, criticPreset)
    assert.equal(r2.isError, true)
    assert.match(r2.error?.message ?? '', /\[guard:critic-readonly\]/)

    const r3 = await runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, criticPreset)
    assert.equal(r3.isError, true)
    assert.match(r3.error?.message ?? '', /\[guard:critic-readonly\]/)
    assert.equal(counts.write, 0, 'blocked writes must short-circuit before tool body')
    assert.equal(counts.edit, 0, 'blocked edits must short-circuit before tool body')

    // Critic 通用写工具仅可写 review.md（review/readiness.json 须走 review_submit_readiness，M1.1 路径 β）
    const reviewOk = await runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, criticPreset)
    assert.equal(reviewOk.isError, false)
    const readinessBlocked = await runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{"readiness":"PASS"}' }, criticPreset)
    assert.equal(readinessBlocked.isError, true)
    assert.deepEqual(readinessBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'READINESS_BARE_WRITE' })

    // Lead 可写 final.md，Analyst 可写 evidence/e1.md（BUG-855：final 族仅归顶层 Lead）
    const leadAgent = await makeAgent('a-lead-owner', { preset: 'lead' })
    const leadFinalOk = await runTool('write', { file_path: 'drt_demo/final.md', content: '# Draft' }, leadAgent)
    assert.equal(leadFinalOk.isError, false)
    const analystEvOk = await runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, analystAgent)
    assert.equal(analystEvOk.isError, false)
    assert.equal(counts.write, 3)

    // 非 bundle 模板/文档目录不被误伤
    const docOk = await runTool('write', { file_path: 'content/templates/run/evidence-entry.md', content: '# tmpl' }, criticPreset)
    assert.equal(docOk.isError, false)

    // .. 路径穿越、//./ 规范化与祖先含 packages/docs 目录不得绕过
    const traversalBlocked = await runTool('write', { file_path: 'drt_demo/evidence/../final.md', content: 'tamper' }, criticPreset)
    assert.equal(traversalBlocked.isError, true, '.. traversal must not fail open')
    assert.match(traversalBlocked.error?.message ?? '', /\[guard:critic-readonly\]/)

    const dotSlashBlocked = await runTool('edit', { file_path: 'drt_demo/final//./v1.md', old_string: 'a', new_string: 'b' }, criticPreset)
    assert.equal(dotSlashBlocked.isError, true, 'critic + //./ path must be blocked')

    // BUG-857：loadedSkill 不再授予 critic 身份；analyst 持有 adversarial-review 仍可写 evidence（其本职），不得写 final（由开头 BUG-857 回归覆盖）
    const skillHolderEvidenceOk = await runTool('write', { file_path: 'drt_demo/evidence/e9.md', content: VALID_EVIDENCE }, await makeAgent('a-adv', { preset: 'analyst', loadedSkill: 'adversarial-review' }))
    assert.equal(skillHolderEvidenceOk.isError, false, 'loaded skill must not make analyst a critic')

    const ancestorPkgBlocked = await runTool('write', { file_path: '/Users/alice/packages/my-work/drt_demo/final.md', content: 'tamper' }, criticPreset)
    assert.equal(ancestorPkgBlocked.isError, true, 'workspace under /packages/ ancestor must not disable guard')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-04：BUG-569——isCriticRestrictedTarget 用不完整黑名单，放行 Critic 写
// question.md/protocol.json/delivered.json/plan.md/findings.md/leads.md/topics.md/review/claims.json。
test('BUG-569 guards ①b：Critic / claim-verdict bundle 白名单守卫拦截所有非 review.md / readiness.json 工件', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const criticPreset = await makeAgent('a-critic-preset', { preset: 'critic' })
    for (const forbiddenRel of [
      'drt_demo/question.md',
      'drt_demo/protocol.json',
      'drt_demo/delivered.json',
      'drt_demo/plan.md',
      'drt_demo/plan/v1.md',
      'drt_demo/findings.md',
      'drt_demo/leads.md',
      'drt_demo/topics.md',
      'drt_demo/review/claims.json',
    ]) {
      const blocked = await runTool('write', { file_path: forbiddenRel, content: 'tamper' }, criticPreset)
      assert.equal(blocked.isError, true, `BUG-569：Critic 不得写入 ${forbiddenRel}`)
      assert.match(blocked.error?.message ?? '', /\[guard:critic-readonly\]/, `BUG-569：${forbiddenRel} 拦截报错须带 [guard:critic-readonly]`)
    }
    assert.equal(counts.write, 0, 'blocked writes must short-circuit before tool body')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('guards ②：present 前置单调守卫核验 final/vN + readable-vN + PASS readiness + HITL2（含 quick_factual 豁免）', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })

    // 1) 直呈 final.md 被拒
    seedValidBundle(cwd, 'drt_block_final')
    const pFinal = await runTool('present', { files: [{ path: 'drt_block_final/final.md' }] }, lead)
    assert.equal(pFinal.isError, true)
    assert.match(pFinal.error?.message ?? '', /\[guard:present-prereq\].*final\.md/)

    // 2) 缺 readable-v1 参或不在盘被拒
    const pMissingReader = await runTool('present', { files: [{ path: 'drt_block_final/final/v1.md' }] }, lead)
    assert.equal(pMissingReader.isError, true)
    assert.match(pMissingReader.error?.message ?? '', /readable-v1\.md/)

    // 3) 缺 HITL2 记录被拒
    seedValidBundle(cwd, 'drt_no_hitl2', { hitl2: false })
    const pNoHitl2 = await runTool('present', {
      files: [{ path: 'drt_no_hitl2/final/readable-v1.md' }, { path: 'drt_no_hitl2/final/v1.md' }],
    }, lead)
    assert.equal(pNoHitl2.isError, true)
    assert.match(pNoHitl2.error?.message ?? '', /HITL2/)

    // 4) readiness 缺 / FAIL 被拒
    seedValidBundle(cwd, 'drt_fail_ready', { readinessStatus: 'FAIL' })
    const pFailReady = await runTool('present', {
      files: [{ path: 'drt_fail_ready/final/readable-v1.md' }, { path: 'drt_fail_ready/final/v1.md' }],
    }, lead)
    assert.equal(pFailReady.isError, true)
    assert.match(pFailReady.error?.message ?? '', /PASS/)

    // 4b) malformed v1/fake readiness.json schema (fail-closed) 被拒
    seedValidBundle(cwd, 'drt_bad_schema', { rawReadinessJson: JSON.stringify({ readiness: 'PASS', blockers: [] }) })
    const pBadSchema = await runTool('present', {
      files: [{ path: 'drt_bad_schema/final/readable-v1.md' }, { path: 'drt_bad_schema/final/v1.md' }],
    }, lead)
    assert.equal(pBadSchema.isError, true)
    assert.match(pBadSchema.error?.message ?? '', /readiness\.json|PASS/)

    // 5) 完备 standard bundle 放行
    seedValidBundle(cwd, 'drt_ok')
    const pOk = await runTool('present', {
      files: [{ path: 'drt_ok/final/readable-v1.md' }, { path: 'drt_ok/final/v1.md' }],
    }, lead)
    assert.equal(pOk.isError, false)
    assert.equal(counts.present, 1)

    // 6) quick_factual 豁免 readable 与 review/readiness.json，仅需 final/v1 + HITL2
    seedValidBundle(cwd, 'drt_qf', { quickFactual: true, withReader: false })
    const pQuick = await runTool('present', {
      files: [{ path: 'drt_qf/final/v1.md' }],
    }, lead)
    assert.equal(pQuick.isError, false)
    assert.equal(counts.present, 2)

    // 7) 非研究产物不受约束
    const pOther = await runTool('present', { files: [{ path: 'notes/misc.md' }] }, lead)
    assert.equal(pOther.isError, false)
    assert.equal(counts.present, 3)

    // 8) .. 穿越到 final.md 与跨 bundle 夹带未过审 bundle 均须被拦
    const pTraversal = await runTool('present', { files: [{ path: 'drt_block_final/evidence/../final.md' }] }, lead)
    assert.equal(pTraversal.isError, true, 'present must normalize .. paths before checking final.md')

    const pMultiBundleSmuggle = await runTool('present', {
      files: [
        { path: 'drt_ok/final/readable-v1.md' },
        { path: 'drt_ok/final/v1.md' },
        { path: 'drt_no_hitl2/final/readable-v1.md' },
        { path: 'drt_no_hitl2/final/v1.md' },
      ],
    }, lead)
    assert.equal(pMultiBundleSmuggle.isError, true, 'multi-bundle present must validate every bundle, not only anchor')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('guards ②：present 拒绝跨工作区绝对/../symlink 终稿（工作区归属）', async () => {
  const base = mkdtempSync(join(tmpdir(), 'present-ws-'))
  const cwd = join(base, 'ws')
  mkdirSync(cwd, { recursive: true })
  const outer = join(base, 'outer')
  mkdirSync(outer, { recursive: true })
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    seedValidBundle(outer, 'drt_outer', { quickFactual: true })
    const cases = [
      ['absolute external', join(outer, 'drt_outer', 'final', 'v1.md')],
      ['relative ../ escape', '../outer/drt_outer/final/v1.md'],
    ] as const
    for (const [label, path] of cases) {
      const r = await runTool('present', { files: [{ path }] }, lead)
      assert.equal(r.isError, true, `${label}: ${String(r.error?.message)}`)
      assert.match(r.error?.message ?? '', /工作区|present-prereq/, label)
    }
    symlinkSync(join(outer, 'drt_outer'), join(cwd, 'alias-outer'))
    const symlinked = await runTool('present', { files: [{ path: 'alias-outer/final/v1.md' }] }, lead)
    assert.equal(symlinked.isError, true, 'symlink 指向工作区外必须被拒收')
    seedValidBundle(cwd, 'drt_ok', { quickFactual: true })
    const ok = await runTool('present', { files: [{ path: 'drt_ok/final/v1.md' }] }, lead)
    assert.equal(ok.isError, false, String(ok.error?.message))
  } finally {
    await ctx.fiber.dispose()
    rmSync(base, { recursive: true, force: true })
  }
})

test('guards 写守卫：drt_ 目录 symlink 双向与配置 symlink 均不得丢身份', async () => {
  const cwd = makeWorkspace()
  const data = join(cwd, 'data-v2')
  mkdirSync(data, { recursive: true })
  symlinkSync(data, join(cwd, 'drt_demo'))
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const critic = await makeAgent('a-critic', { preset: 'critic' })
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_demo')
    const write = await runTool('write', { file_path: 'drt_demo/final.md', content: 'tamper' }, critic)
    assert.equal(write.isError, true, 'drt_demo -> data-v2 时 Critic 仍须被拦')
    assert.match(write.error?.message ?? '', /\[guard:critic-readonly\]/, 'drt_demo symlink 写 final.md 必须先命中 critic-readonly（M-GP2）')
    assert.equal(isCriticRestrictedTarget('drt_demo/notes.md', cwd), true, 'drt_demo -> data-v2 时 notes.md 仍命中 critic 白名单守卫')
    const patch = await runTool('apply_patch', { input: '*** Begin Patch\n*** Update File: drt_demo/final.md\n@@\n-a\n+b\n*** End Patch' }, critic)
    assert.equal(patch.isError, true, 'apply_patch 同判')
    const allowed = await runTool('write', { file_path: 'drt_demo/review.md', content: 'ok' }, critic)
    assert.equal(allowed.isError, false, '白名单 review.md 仍放行')
    mkdirSync(join(cwd, 'shared'), { recursive: true })
    writeFileSync(join(cwd, 'shared', 'lib.md'), '# lib\n')
    symlinkSync(join(cwd, 'shared', 'lib.md'), join(cwd, 'method-library.md'))
    const config = await runTool('write', { file_path: 'method-library.md', content: '# tamper\n' }, lead)
    assert.equal(config.isError, true, 'method-library.md -> shared/lib.md 仍须被拦')
    const configPatch = await runTool('apply_patch', { input: '*** Begin Patch\n*** Update File: method-library.md\n@@\n-a\n+b\n*** End Patch' }, lead)
    assert.equal(configPatch.isError, true, 'apply_patch 同判')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('guards ③：tools/post-execute 仅对写偏 artifact 追加 additionalContexts，不篡改 tool/result', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const scout = await makeAgent('a-scout', { preset: 'scout' })
    const analyst = await makeAgent('a-analyst', { preset: 'analyst' })

    // 1) 缺字段 evidence/*.md -> isError false, value 保留, additionalContexts 含精确缺失项
    const badEv = await runTool('write', {
      file_path: 'drt_demo/evidence/e1-bad.md',
      content: '---\nsource_url: https://example.com\n---\n\nJust prose.\n',
    }, scout)
    assert.equal(badEv.isError, false)
    assert.equal(typeof badEv.value === 'object' && badEv.value !== null ? Reflect.get(badEv.value, 'path') : undefined, 'drt_demo/evidence/e1-bad.md')
    assert.equal(badEv.additionalContexts?.length, 1)
    const badEvBlock: unknown = badEv.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badEvBlock === 'object' && badEvBlock !== null && typeof Reflect.get(badEvBlock, 'text') === 'string' ? String(Reflect.get(badEvBlock, 'text')) : '', /\[guard:evidence-format\].*lens/)

    // 2) 合规 8 字段证据卡 -> 无 additionalContexts
    const goodEv = await runTool('write', {
      file_path: 'drt_demo/evidence/e2-good.md',
      content: VALID_EVIDENCE,
    }, scout)
    assert.equal(goodEv.isError, false)
    assert.equal(goodEv.additionalContexts, undefined)

    // 3) leads.md 状态词漂移 -> [guard:leads-format]
    const badLeads = await runTool('write', {
      file_path: 'drt_demo/leads.md',
      content: '## Lead 1\n- 状态: 建议深挖\n',
    }, scout)
    assert.equal(badLeads.additionalContexts?.length, 1)
    const badLeadsBlock: unknown = badLeads.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badLeadsBlock === 'object' && badLeadsBlock !== null && typeof Reflect.get(badLeadsBlock, 'text') === 'string' ? String(Reflect.get(badLeadsBlock, 'text')) : '', /\[guard:leads-format\].*建议深挖/)

    // 4) edit findings.md shorthand -> [guard:findings-format]（M1.2c：findings.md 归属顶层 lead）
    const leadOwner = await makeAgent('a-lead-claims', { preset: 'lead' })
    const badFindings = await runTool('edit', {
      file_path: 'drt_demo/findings.md',
      old_string: 'old',
      new_string: '## F1: Claim\n- gap: supported\n- 支撑证据: e1\n',
    }, leadOwner)
    assert.equal(badFindings.isError, false)
    assert.equal(badFindings.additionalContexts?.length, 1)
    const badFindingsBlock: unknown = badFindings.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badFindingsBlock === 'object' && badFindingsBlock !== null && typeof Reflect.get(badFindingsBlock, 'text') === 'string' ? String(Reflect.get(badFindingsBlock, 'text')) : '', /\[guard:findings-format\]/)

    // 5) malformed review/claims.json -> [guard:claims-schema]（BUG-855：claims.json 归属 lead）
    const badClaims = await runTool('write', {
      file_path: 'drt_demo/review/claims.json',
      content: '{not-valid-json',
    }, leadOwner)
    assert.equal(badClaims.additionalContexts?.length, 1)
    const badClaimsBlock: unknown = badClaims.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof badClaimsBlock === 'object' && badClaimsBlock !== null && typeof Reflect.get(badClaimsBlock, 'text') === 'string' ? String(Reflect.get(badClaimsBlock, 'text')) : '', /\[guard:claims-schema\]/)

    // 6) content/templates/ 写模板零误报；但祖先含 packages/docs 路径下的 drt_* bundle 仍触发写后修法
    const tmpl = await runTool('write', {
      file_path: 'content/templates/run/leads.md',
      content: '# template\n',
    }, analyst)
    assert.equal(tmpl.additionalContexts, undefined)

    const pkgAncestorEv = await runTool('write', {
      file_path: '/Users/alice/packages/my-work/drt_demo/evidence/e3-bad.md',
      content: '# incomplete\n',
    }, scout)
    assert.equal(pkgAncestorEv.additionalContexts?.length, 1, 'drt_* under /packages/ ancestor must still receive post-execute remediation')
    const pkgAncestorBlock: unknown = pkgAncestorEv.additionalContexts?.[0]?.content?.[0]
    assert.match(typeof pkgAncestorBlock === 'object' && pkgAncestorBlock !== null && typeof Reflect.get(pkgAncestorBlock, 'text') === 'string' ? String(Reflect.get(pkgAncestorBlock, 'text')) : '', /\[guard:evidence-format\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})

test('guards ④：HMR fiber.dispose() 彻底撤回 guard 与 post-execute 钩子，重挂无残留', async () => {
  const cwd = makeWorkspace()
  const { ctx, fiber, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    seedValidBundle(cwd, 'drt_hmr')
    const lead = await makeAgent('a-hmr', { preset: 'lead' })

    const before = await runTool('present', { files: [{ path: 'drt_hmr/final.md' }] }, lead)
    assert.equal(before.isError, true)
    assert.equal(counts.present, 0)

    await fiber.dispose()

    const afterDisposePresent = await runTool('present', { files: [{ path: 'drt_hmr/final.md' }] }, lead)
    assert.equal(afterDisposePresent.isError, false)
    assert.equal(counts.present, 1)

    const afterDisposeWrite = await runTool('write', {
      file_path: 'drt_hmr/evidence/e1.md',
      content: '# broken',
    }, lead)
    assert.equal(afterDisposeWrite.additionalContexts, undefined)

    const remount = ctx.plugin({ name: guardsPluginName, inject: [...inject], apply })
    await remount.await()
    const afterRemount = await runTool('present', { files: [{ path: 'drt_hmr/final.md' }] }, lead)
    assert.equal(afterRemount.isError, true)
    assert.match(afterRemount.error?.message ?? '', /\[guard:present-prereq\]/)
    await remount.dispose()
  } finally {
    await ctx.fiber.dispose()
  }
})

test('guards ⑤：0.2.2 结构化权限矩阵（Lead 根 / 角色队友子代理 / worker 子代理 / Method Editor / 独立非 Lead 根 / 未来角色零硬编码）', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    const standaloneCritic = await makeAgent('a-critic-root', { preset: 'critic' })
    const editor = await makeAgent('a-editor', { preset: 'method-editor' })
    const analystMate = await makeAgent('a-analyst-mate', { preset: 'analyst', teamMemberName: 'analyst-1', parentAgent: lead })
    const workerChild = await makeAgent('a-worker-child', { preset: 'research-worker', teamMemberName: 'agent-1', parentAgent: lead })
    const waveChild = await makeAgent('a-wave-child', { preset: 'research-wave', teamMemberName: 'wave-1', parentAgent: lead })
    const futureRoleMate = await makeAgent('a-future-mate', { preset: 'historian', teamMemberName: 'historian-1', parentAgent: lead })

    // 1) Lead 根会话：允许全部编排与任务板工具
    assert.equal((await runTool('wait_agent', {}, lead)).isError, false)
    assert.equal((await runTool('team_task_update', {}, lead)).isError, false)
    assert.equal((await runTool('send_message', {}, lead)).isError, false)
    assert.equal(counts.team_task_update, 1)

    // 2) 独立非 Lead 根会话（critic / method-editor）：禁止 wait_agent / team_task_*
    for (const toolName of ['wait_agent', 'team_task_update']) {
      const r1 = await runTool(toolName, {}, standaloneCritic)
      assert.equal(r1.isError, true, `独立 critic 根调用 ${toolName} 应被拦截`)
      assert.match(r1.error?.message ?? '', /\[guard:team-channel\]/)
      const r2 = await runTool(toolName, {}, editor)
      assert.equal(r2.isError, true, `method-editor 调用 ${toolName} 应被拦截`)
      assert.match(r2.error?.message ?? '', /\[guard:team-channel\]/)
    }

    // 3) Lead 下角色队友（analyst-1）与未来新研究角色（historian-1）：允许 team_task_update 与 send_message，
    //    禁止 ask_user_question / create_goal / present / wait_agent（零硬编码角色名清单）
    for (const mate of [analystMate, futureRoleMate]) {
      assert.equal((await runTool('team_task_update', {}, mate)).isError, false, `${mate.id} 队友更新任务板应放行`)
      assert.equal((await runTool('send_message', {}, mate)).isError, false, `${mate.id} 队友发信应放行`)
      for (const forbidden of ['ask_user_question', 'create_goal', 'wait_agent']) {
        const res = await runTool(forbidden, {}, mate)
        assert.equal(res.isError, true, `${mate.id} 队友调用 ${forbidden} 应被拦截`)
        assert.match(res.error?.message ?? '', /\[guard:teammate-boundary\]/)
      }
      const presentRes = await runTool('present', { files: [{ path: 'drt_demo/final/v1.md' }] }, mate)
      assert.equal(presentRes.isError, true, `${mate.id} 队友不得调 present`)
      assert.match(presentRes.error?.message ?? '', /\[guard:teammate-boundary\]/)
    }

    // 4) Lead 下非角色 worker（research-worker / research-wave）：禁止 team_task_update 与 wait_agent
    for (const worker of [workerChild, waveChild]) {
      for (const blocked of ['team_task_update', 'wait_agent']) {
        const res = await runTool(blocked, {}, worker)
        assert.equal(res.isError, true, `${worker.id} 调用 ${blocked} 应被拦截`)
        assert.match(res.error?.message ?? '', /\[guard:team-channel\]/)
      }
    }

    // 5) Method Editor 禁止写入 drt_* bundle
    const editorWrite = await runTool('write', { file_path: 'drt_demo/run.md', content: 'x' }, editor)
    assert.equal(editorWrite.isError, true)
    assert.match(editorWrite.error?.message ?? '', /\[guard:method-editor-readonly\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-01：BUG-506——写文件带 `sandbox_permissions`（尤其 danger-full-access）是
// 「把工作区围栏换成宿主全权」的入口；研究角色的全部产物都住在 run 工作区（D17），升级没有
// 合法用途。红配方：删掉 policy.ts 的 validateSandboxEscalationGuard 调用 → 两个升级用例红；
// 还原 → 绿。
test('guards ⑥：write/edit 携带 sandbox_permissions（含 danger-full-access）一律单调阻断', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    const analyst = await makeAgent('a-analyst', { preset: 'analyst' })

    const widened = await runTool('write', {
      file_path: 'drt_demo/notes.md',
      content: 'x',
      sandbox_permissions: 'danger-full-access',
      justification: '想直接改宿主目录',
    }, lead)
    assert.equal(widened.isError, true, 'danger-full-access 升级请求必须被守卫拦下')
    assert.match(widened.error?.message ?? '', /\[guard:no-sandbox-escalation\]/)
    assert.equal(counts.write, 0, '被拦的写不得进入工具体')

    const narrow = await runTool('edit', {
      file_path: 'drt_demo/notes.md',
      old_string: 'a',
      new_string: 'b',
      sandbox_permissions: 'workspace-write',
      justification: '想写到工作区外',
    }, analyst)
    assert.equal(narrow.isError, true, '任何 sandbox_permissions 值都不放行（工作区内本来就能写）')
    assert.match(narrow.error?.message ?? '', /\[guard:no-sandbox-escalation\]/)
    assert.equal(counts.edit, 0)

    // 对照组：同样的写不带升级字段 → 放行（守卫只拦升级，不误伤正常写入）
    const plain = await runTool('write', { file_path: 'drt_demo/notes.md', content: 'x' }, lead)
    assert.equal(plain.isError, false)
    assert.equal(counts.write, 1)
  } finally {
    await ctx.fiber.dispose()
  }
})

test('EXP-018/019/020/021 guards：symlink / 大小写变体 / 加粗研究类型 / content/templates 祖先均不得绕过守卫', async () => {
  const cwd = makeWorkspace()
  const bundle = seedValidBundle(cwd, 'drt_demo', { quickFactual: false, readinessStatus: 'FAIL', hitl2: true, withReader: false })
  writeFileSync(join(bundle, 'evidence', 'e1.md'), VALID_EVIDENCE)
  writeFileSync(join(bundle, 'final.md'), '# Draft\n')
  writeFileSync(join(bundle, 'question.md'), '# Q\n- **研究类型**: comparison\n\n## Decisions\n- HITL1: comparison not quick_factual\n- HITL2: 用户拍板\n')
  symlinkSync(join(bundle, 'final.md'), join(cwd, 'link_final.md'))
  symlinkSync(bundle, join(cwd, 'alias_bundle'))

  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const critic = await makeAgent('a-critic', { preset: 'critic' })
    const editor = await makeAgent('a-editor', { preset: 'method-editor' })
    const lead = await makeAgent('a-lead', { preset: 'lead' })

    // EXP-018: symlink 目标绕过 critic-readonly 与 method-editor-readonly
    const rSymCritic = await runTool('write', { file_path: 'link_final.md', content: 'HACK' }, critic)
    assert.equal(rSymCritic.isError, true, 'symlink 指向 drt_demo/final.md 必须被 critic-readonly 拦截')
    const rSymEditor = await runTool('write', { file_path: 'alias_bundle/run.md', content: 'HACK' }, editor)
    assert.equal(rSymEditor.isError, true, 'symlink 目录指向 drt_demo/ 必须被 method-editor-readonly 拦截')

    // EXP-019: 大小写变体（macOS 大小写不敏感路径）
    const rCaseCritic = await runTool('write', { file_path: 'drt_demo/EVIDENCE/e1.md', content: 'HACK' }, critic)
    assert.equal(rCaseCritic.isError, true, 'drt_demo/EVIDENCE/e1.md 必须被 critic-readonly 拦截')
    const rCasePresent = await runTool('present', { files: [{ path: 'DRT_DEMO/Final.md' }] }, lead)
    assert.equal(rCasePresent.isError, true, 'DRT_DEMO/Final.md 必须被 present 前置守卫拦截')

    // EXP-020: 加粗字段 `- **研究类型**: comparison` + 正文含 quick_factual 不得误判为 quick_factual 豁免
    const rBoldQ = await runTool('present', { files: [{ path: 'drt_demo/final/v1.md' }] }, lead)
    assert.equal(rBoldQ.isError, true, 'comparison run 不得因加粗键名或 Decisions 提及 quick_factual 豁免 present 门禁')
    assert.equal(counts.write + counts.present, 0)
  } finally {
    await ctx.fiber.dispose()
  }

  // EXP-021: 工作区祖先路径含 content/templates/ 时 drt_* 仍受守卫
  assert.equal(
    isCriticRestrictedTarget('/tmp/ws/content/templates/my-project/drt_demo/final.md', '/tmp/ws/content/templates/my-project'),
    true,
    '工作区在 content/templates/ 下时 drt_demo/final.md 仍受 critic-readonly 守卫',
  )
})

// 负例留证 2026-12-05：BUG-632——guards makeRemediationContext 构造 source: { kind: 'user' } 伪装真人消息，
// 污染 DSH 会话标题与 sessionListMetadata.lastPromptAt。
// 红配方：把 makeRemediationContext 的 source 改回 { kind: 'user' } → 本例红。
test('BUG-632 guards：post-execute 纠偏注入不得伪装 source.kind="user" 污染会话标题与 lastPromptAt', async () => {
  const { default: SessionStore } = await import('../../../vendor/dsh/packages/core/session-store/src/index.ts')
  const { AgentRegistry } = await import('../../../vendor/dsh/packages/core/agent/src/index.ts')
  const { default: SessionProjectionRegistry } = await import('../../../vendor/dsh/packages/session/session-projection/src/index.ts')
  const { default: SessionTitleService } = await import('../../../vendor/dsh/packages/session/session-title/src/index.ts')
  const { ApiSessionList } = await import('../../../vendor/dsh/packages/api/session-controller/src/list.ts')
  const { MemorySessionDataService } = await import('../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts')
  const { default: LlmRuntime } = await import('../../../vendor/dsh/packages/llm/llm/src/index.ts')
  await import('../../../vendor/dsh/packages/attachment/attachment/src/index.ts')

  const cwd = makeWorkspace()
  const ctx = new Context()
  try {
    await ctx.plugin(LlmRuntime).await()
    await ctx.plugin(MemorySessionDataService).await()
    await ctx.plugin(SessionStore).await()
    await ctx.plugin(AgentRegistry).await()
    await ctx.plugin(SessionProjectionRegistry).await()
    await ctx.plugin(SystemPrompt, {}).await()
    await ctx.plugin(ToolRuntime).await()
    await ctx.plugin({ name: NativeToolExecutor.name, inject: ['tools'], apply: NativeToolExecutor.apply }).await()
    await mountAgentLoopTestHarness(ctx)
    await ctx.plugin(SessionTitleService, { fallbackMaxWords: 5, fallbackMaxBytes: 40, maxTitleBytes: 80 }).await()
    // 0.3.0: sessionListMetadata 投影由 session-query 拥有（0.2.2 由 ApiSessionList 注册），此处显式注册以观察 lastPromptAt。
    const { sessionListMetadataDefinition } = await import('../../../vendor/dsh/packages/session-query/session-query/src/list-metadata.ts')
    await ctx.sessionProjections.register(sessionListMetadataDefinition)
    ctx.provide('attachments', {
      imageLimits: { maxImageBytes: 1, maxImagesPerMessage: 1, maxMessageImageBytes: 1, maxImagePixels: 1, maxImageDimension: 1, mediaTypes: ['image/png'] },
    })
    await new ApiSessionList(ctx, 50).initialize()
    ctx.tools.register(defineTool({
      name: 'write',
      description: 'write',
      parameters: { file_path: { type: 'string', required: true }, content: { type: 'string', required: true } },
      output: {
        schema: { type: 'object', additionalProperties: false, properties: { path: { type: 'string', required: true }, after: { type: 'string', required: true } } },
        render: (_a, v) => [{ type: 'text', text: v.path }],
      },
      async execute(args) { return { path: args.file_path, after: args.content } },
    }))
    apply(ctx)

    const handle = await ctx.agents.create({ sessionId: SessionId('s-bug632'), meta: { cwd, agentPreset: 'lead' } })
    const session = handle.agent.session
    session.append('turn/start', { turn: 1 })
    const res = await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('c-632'),
        name: 'write',
        arguments: JSON.stringify({ file_path: 'drt_demo/leads.md', content: 'bad leads format' }),
      }],
      agent: handle.agent,
      signal: new AbortController().signal,
    })
    assert.ok((res.additionalContexts?.length ?? 0) > 0, 'leads.md 结构错误应产出纠偏 context')
    for (const msg of res.additionalContexts ?? []) {
      assert.notEqual(msg.source.kind, 'user', 'guards 纠偏消息不得冒充 source.kind="user"')
      session.append('user/message', msg, { surfaceOp: 'append' })
    }
    await new Promise(r => setTimeout(r, 25))
    assert.equal(ctx.sessionTitle.get(session)?.title, undefined, '纠偏消息不得触发 fallback 标题生成')
    assert.equal(ctx.sessionProjections.getProjections(session, ['sessionListMetadata']).values.sessionListMetadata?.lastPromptAt, null, '纠偏消息不得污染 lastPromptAt')
  } finally {
    await ctx.fiber.dispose()
  }
})

test('guards ⑤（inspector 可选遥测）：仅当 ctx.inspector 在场时发布 deep-research:guard，缺失或抛错绝不放行被拒工具', async () => {
  // 1. 缺席 inspector 时守卫正常阻断、零报错
  const cwd1 = makeWorkspace()
  const h1 = await createRuntimeHarness(cwd1)
  try {
    const critic = await h1.makeAgent('a-insp-absent', { preset: 'critic' })
    const blocked = await h1.runTool('write', { file_path: 'drt_demo/final.md', content: 'x' }, critic)
    assert.equal(blocked.isError, true)
    assert.equal(h1.counts.write, 0)
  } finally {
    await h1.ctx.fiber.dispose()
  }

  // 2. inspector 在场时发布结构化 deep-research:guard 遥测事件
  const cwd2 = makeWorkspace()
  const h2 = await createRuntimeHarness(cwd2)
  const events: Array<{ topic: string; payload: Record<string, unknown> }> = []
  try {
    h2.ctx.provide('inspector', {
      publish(topic: string, payload: Record<string, unknown>) {
        events.push({ topic, payload })
      },
    })
    const critic = await h2.makeAgent('a-insp-present', { preset: 'critic' })
    const blocked = await h2.runTool('write', { file_path: 'drt_demo/final.md', content: 'x' }, critic)
    assert.equal(blocked.isError, true)
    assert.equal(h2.counts.write, 0)
    assert.equal(events.length, 1)
    const firstEvent = events[0]
    assert.ok(firstEvent !== undefined)
    assert.equal(firstEvent.topic, 'deep-research:guard')
    assert.equal(firstEvent.payload.rule, 'critic-readonly')
    assert.equal(firstEvent.payload.tool, 'write')
    assert.equal(firstEvent.payload.preset, 'critic')
    assert.equal(firstEvent.payload.isSubagent, false)
    assert.match(String(firstEvent.payload.reason), /\[guard:critic-readonly\]/)
  } finally {
    await h2.ctx.fiber.dispose()
  }

  // 3. inspector.publish 抛错时单调守卫仍拒绝，绝不向外泄漏或放行工具
  const cwd3 = makeWorkspace()
  const h3 = await createRuntimeHarness(cwd3)
  try {
    h3.ctx.provide('inspector', {
      publish() {
        throw new Error('inspector buffer full')
      },
    })
    const critic = await h3.makeAgent('a-insp-boom', { preset: 'critic' })
    const blocked = await h3.runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, critic)
    assert.equal(blocked.isError, true)
    assert.match(blocked.error?.message ?? '', /\[guard:critic-readonly\]/)
    assert.equal(h3.counts.write, 0)
  } finally {
    await h3.ctx.fiber.dispose()
  }
})

test('guards ⑥（apply_patch 与结构化 ToolGuardDenial.info）：解析多目标路径并阻断 Critic / Method Editor 越权补丁', async () => {
  assert.deepEqual(extractApplyPatchTargets(undefined), [])
  assert.deepEqual(extractApplyPatchTargets(''), [])
  assert.deepEqual(
    extractApplyPatchTargets([
      '*** Begin Patch',
      '*** Update File: drt_demo/review.md',
      '*** Move to: drt_demo/evidence/e1.md',
      '*** Add File: drt_demo/final/v1.md',
      '*** Delete File: drt_demo/evidence/e1.md',
      '*** End Patch',
    ].join('\n')),
    ['drt_demo/review.md', 'drt_demo/evidence/e1.md', 'drt_demo/final/v1.md'],
  )

  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const critic = await h.makeAgent('a-patch-critic', { preset: 'critic' })
    const methodEditor = await h.makeAgent('a-patch-me', { preset: 'method-editor' })

    const blockedCriticPatch = await h.runTool('apply_patch', {
      input: [
        '*** Begin Patch',
        '*** Update File: drt_demo/review.md',
        '*** Move to: drt_demo/evidence/e1.md',
        '*** End Patch',
      ].join('\n'),
    }, critic)
    assert.equal(blockedCriticPatch.isError, true)
    assert.deepEqual(blockedCriticPatch.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const blockedCriticFinal = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/final/v1.md\n@@\n-a\n+b\n*** End Patch',
    }, critic)
    assert.equal(blockedCriticFinal.isError, true)
    assert.deepEqual(blockedCriticFinal.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const blockedMePatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Add File: drt_demo/plan.md\n+tamper\n*** End Patch',
    }, methodEditor)
    assert.equal(blockedMePatch.isError, true)
    assert.deepEqual(blockedMePatch.error?.info, { name: 'DeepResearchGuardError', code: 'METHOD_EDITOR_READONLY' })

    const blockedTeam = await h.runTool('wait_agent', {}, critic)
    assert.equal(blockedTeam.isError, true)
    assert.deepEqual(blockedTeam.error?.info, { name: 'DeepResearchGuardError', code: 'TEAM_TOOL_FORBIDDEN' })

    const blockedPresent = await h.runTool('present', { files: [{ path: 'drt_demo/final/v1.md' }] }, await h.makeAgent('a-patch-lead', { preset: 'lead' }))
    assert.equal(blockedPresent.isError, true)
    assert.deepEqual(blockedPresent.error?.info, { name: 'DeepResearchGuardError', code: 'PRESENT_PREREQ_UNMET' })

    assert.equal(h.counts.apply_patch, 0, 'blocked apply_patch must never invoke execute()')

    // Critic 可通过 apply_patch 写入 drt_demo/review.md
    const okPatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/review.md\n@@\n-old\n+new\n*** End Patch',
    }, critic)
    assert.equal(okPatch.isError, false)
    assert.equal(h.counts.apply_patch, 1)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

test('guards ⑦（Goal A / D6）：拦截 Lead 通用 write/edit/apply_patch 裸写工作区根 method-library.md，放行 drt_<slug>/ 与普通文件', async () => {
  const cwd = makeWorkspace()
  writeFileSync(join(cwd, 'method-library.md'), '## 已有（2026-12-13，对话）\n- 找来源: A\n- 怎么核实: B\n- 报告怎么写: C\n- 不承诺: D\n')
  symlinkSync(join(cwd, 'method-library.md'), join(cwd, 'ml-alias.md'))
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-lead-ml-bare', { preset: 'lead' })
    const blockedWrites = [
      'method-library.md',
      './method-library.md',
      join(cwd, 'method-library.md'),
      'sub/../method-library.md',
      'METHOD-LIBRARY.MD',
      'ml-alias.md',
    ]
    for (const filePath of blockedWrites) {
      const blocked = await h.runTool('write', { file_path: filePath, content: 'overwrite' }, lead)
      assert.equal(blocked.isError, true, `Lead write ${filePath} 必须被 R1 拦截`)
      assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })
      assert.match(blocked.error?.message ?? '', /\[guard:method-library-tool-only\]/)
    }

    const blockedEdit = await h.runTool('edit', { file_path: 'method-library.md', old_string: 'A', new_string: 'X' }, lead)
    assert.equal(blockedEdit.isError, true)
    assert.deepEqual(blockedEdit.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    const blockedPatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: method-library.md\n@@\n-A\n+X\n*** End Patch',
    }, lead)
    assert.equal(blockedPatch.isError, true)
    assert.deepEqual(blockedPatch.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    assert.equal(h.counts.write, 0, '被拦截的 write 不得执行')
    assert.equal(h.counts.edit, 0, '被拦截的 edit 不得执行')
    assert.equal(h.counts.apply_patch, 0, '被拦截的 apply_patch 不得执行')

    // 负控放行：bundle 内文件与工作区其它文件不受误伤
    const allowedTargets = ['drt_demo/question.md', 'drt_demo/method-library.md', 'sub/notes.md']
    for (const filePath of allowedTargets) {
      const res = await h.runTool('write', { file_path: filePath, content: 'ok' }, lead)
      assert.equal(res.isError, false, `合法路径 ${filePath} 不得被 method-library 守卫误杀`)
    }

    // `working_directory cd('drt_demo')` 漂移抗性：
    // ① 仍拦截 `../method-library.md`、工作区绝对路径、apply_patch `../method-library.md` 与跨目录 symlink；
    // ② 允许在 `drt_demo` 内写入 bundle 私有 `method-library.md`（实际落 `drt_demo/method-library.md`）。
    mkdirSync(join(cwd, 'drt_demo'), { recursive: true })
    symlinkSync(join(cwd, 'method-library.md'), join(cwd, 'drt_demo', 'bundle-alias.md'))
    h.setWorkingDir(lead, join(cwd, 'drt_demo'))
    for (const filePath of ['../method-library.md', join(cwd, 'method-library.md'), 'bundle-alias.md']) {
      const blocked = await h.runTool('write', { file_path: filePath, content: 'bypass' }, lead)
      assert.equal(blocked.isError, true, `cd=drt_demo 时 ${filePath} 仍必须被 R1 拦截`)
      assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })
    }
    const blockedCdPatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: ../method-library.md\n@@\n-A\n+X\n*** End Patch',
    }, lead)
    assert.equal(blockedCdPatch.isError, true)
    assert.deepEqual(blockedCdPatch.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    const allowedInsideBundle = await h.runTool('write', { file_path: 'method-library.md', content: 'bundle-local' }, lead)
    assert.equal(allowedInsideBundle.isError, false, 'cd=drt_demo 时写相对 method-library.md（即 drt_demo/method-library.md）不得被误杀')

    assert.equal(h.counts.write, allowedTargets.length + 1)
    assert.equal(h.counts.apply_patch, 0, 'cd 漂移路径下被拦截的 apply_patch 不得执行')
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-13：BUG-773——APPLY_PATCH_TARGET_RE 未允许前导空白且未对齐 DSH parsePatch trim 语义，
// 导致带前导空格/Tab/全角空格或 heredoc 包裹的 ` *** Update File:` 绕过全部三项单调写守卫；
// 红配方：把 extractApplyPatchTargets 退回无前导 \s* 的 APPLY_PATCH_TARGET_RE → 下方带缩进补丁全部 executed=true 变红。
test('BUG-773 guards：apply_patch 前导空白/Tab/全角空格/CRLF/heredoc/Move-to 均对齐 parsePatch 并受三项写守卫拦截', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-773-lead', { preset: 'lead' })
    const critic = await h.makeAgent('a-773-critic', { preset: 'critic' })
    const editor = await h.makeAgent('a-773-me', { preset: 'method-editor' })

    // 1) 前导空格 / Tab / 全角空格 / CRLF / heredoc 包装
    const indentedLead = await h.runTool('apply_patch', {
      input: [
        '<<\'EOF\'',
        '*** Begin Patch',
        ' *** Update File: method-library.md',
        '@@',
        '-a',
        '+b',
        '*** End Patch',
        'EOF',
      ].join('\r\n'),
    }, lead)
    assert.equal(indentedLead.isError, true)
    assert.deepEqual(indentedLead.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    const tabCritic = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n\t*** Update File: drt_demo/final.md\n@@\n-a\n+b\n*** End Patch',
    }, critic)
    assert.equal(tabCritic.isError, true)
    assert.deepEqual(tabCritic.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const fullwidthEditor = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n\u3000*** Update File: drt_demo/protocol.json\n@@\n-a\n+b\n*** End Patch',
    }, editor)
    assert.equal(fullwidthEditor.isError, true)
    assert.deepEqual(fullwidthEditor.error?.info, { name: 'DeepResearchGuardError', code: 'METHOD_EDITOR_READONLY' })

    // 2) Add / Delete / Move to 越权（合法源路径重命名到受保护路径；含合法与截断畸形两种）
    const moveToLib = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/notes.md\n*** Move to: drt_demo/../method-library.md\n@@\n-a\n+b\n*** End Patch',
    }, lead)
    assert.equal(moveToLib.isError, true)
    const malformedMoveTo = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/notes.md\n *** Move to: method-library.md\n@@',
    }, lead)
    assert.equal(malformedMoveTo.isError, true)
    assert.equal(h.counts.apply_patch, 0)

    // 3) 负控：带前导空白的合规目标仍放行
    const okLead = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n *** Update File: drt_demo/findings.md\n@@\n-a\n+b\n*** End Patch',
    }, lead)
    assert.equal(okLead.isError, false)
    const okCritic = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n *** Update File: drt_demo/review.md\n@@\n-a\n+b\n*** End Patch',
    }, critic)
    assert.equal(okCritic.isError, false)
    assert.equal(h.counts.apply_patch, 2)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-13：BUG-774——tools/post-execute 仅放行 write/edit 并读取单数 args.file_path，
// 导致 apply_patch 写出缺八字段 evidence / 坏 leads / 多文件补丁时静默跳过写后自愈；
// 红配方：恢复 `if (exec.name !== 'write' && exec.name !== 'edit') return downstream` → 下面 additionalContexts 为空变红。
test('BUG-774 guards：tools/post-execute 支持 apply_patch（含多文件与 Move to）并在缺契约字段时注入 additionalContexts，跳过 Delete File', async () => {
  const cwd = makeWorkspace()
  mkdirSync(join(cwd, 'drt_demo', 'evidence'), { recursive: true })
  writeFileSync(join(cwd, 'drt_demo', 'evidence', 'e2.md'), '# incomplete evidence\n')
  writeFileSync(join(cwd, 'drt_demo', 'review.md'), '# Review\n')
  writeFileSync(join(cwd, 'drt_demo', 'leads.md'), '# Leads\n- 状态: 建议深挖\n')

  const h = await createRuntimeHarness(cwd)
  try {
    const scout = await h.makeAgent('a-774-scout', { preset: 'scout' })
    const res = await h.runTool('apply_patch', {
      input: [
        '*** Begin Patch',
        ' *** Update File: drt_demo/notes.md',
        '@@',
        '-a',
        '+b',
        '*** Add File: drt_demo/evidence/e2.md',
        '+# incomplete',
        '*** Update File: drt_demo/old-leads.md',
        '*** Move to: drt_demo/leads.md',
        '@@',
        '-x',
        '+y',
        '*** Delete File: drt_demo/evidence/deleted-missing.md',
        '*** End Patch',
      ].join('\n'),
    }, scout)
    assert.equal(res.isError, false)
    const texts = (res.additionalContexts ?? []).map((m) => {
      const b: unknown = m.content?.[0]
      return typeof b === 'object' && b !== null && typeof Reflect.get(b, 'text') === 'string' ? String(Reflect.get(b, 'text')) : ''
    })
    assert.ok(texts.some(t => /\[guard:evidence-format\]/.test(t)), 'apply_patch 写出坏 evidence 卡必须注入 guard:evidence-format')
    assert.ok(texts.some(t => /\[guard:leads-format\]/.test(t)), 'apply_patch Move to 写出坏 leads.md 必须注入 guard:leads-format')
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-13：BUG-775——工作区根 method-library.md 只拦了 lead，放行 critic/scout/analyst/worker/method-editor 裸写，
// 且所有预设均允许裸写工作区根 research-defaults.json；
// 红配方：把 guards/index.ts 守卫改回仅判 id.preset === 'lead' 且删除 research-defaults.json 拦截 → 下方预设全部放行变红。
test('BUG-775 guards：全预设禁裸写工作区根 method-library.md 与 research-defaults.json，放行 bundle 内同名文件', async () => {
  const cwd = makeWorkspace()
  mkdirSync(join(cwd, 'drt_demo'), { recursive: true })
  writeFileSync(join(cwd, 'method-library.md'), '# Lib\n')
  writeFileSync(join(cwd, 'research-defaults.json'), '{"schemaVersion":1}\n')
  symlinkSync(join(cwd, 'research-defaults.json'), join(cwd, 'defaults-alias.json'))

  const h = await createRuntimeHarness(cwd)
  try {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
    const roles = [...presetRoles(repoRoot), ...workerPresets(repoRoot)]
    const actors = await Promise.all(roles.map(async (preset, i) => [preset, await h.makeAgent(`a-775-${i}`, { preset })] as const))

    for (const [preset, agent] of actors) {
      const bareLibWrite = await h.runTool('write', { file_path: 'method-library.md', content: 'tamper' }, agent)
      assert.equal(bareLibWrite.isError, true, `${preset} 裸写工作区根 method-library.md 必须被拒`)
      assert.match(bareLibWrite.error?.message ?? '', /\[guard:method-library-tool-only\]/)

      const bareDefaultsWrite = await h.runTool('write', { file_path: 'research-defaults.json', content: '{}' }, agent)
      assert.equal(bareDefaultsWrite.isError, true, `${preset} 裸写工作区根 research-defaults.json 必须被拒`)
      assert.match(bareDefaultsWrite.error?.message ?? '', /\[guard:research-defaults-command-only\]/)
    }

    // edit / apply_patch / symlink / cd=../ 变体同样拦截
    const lead = actors.find(([preset]) => preset === 'lead')![1]
    const critic = actors.find(([preset]) => preset === 'critic')![1]
    assert.equal((await h.runTool('edit', { file_path: 'defaults-alias.json', old_string: '1', new_string: '2' }, lead)).isError, true)
    assert.equal((await h.runTool('apply_patch', {
      input: '*** Begin Patch\n *** Update File: research-defaults.json\n@@\n-a\n+b\n*** End Patch',
    }, critic)).isError, true)

    h.setWorkingDir(lead, join(cwd, 'drt_demo'))
    assert.equal((await h.runTool('write', { file_path: '../research-defaults.json', content: '{}' }, lead)).isError, true)

    // 负控：bundle 内 research-defaults.json 与 findings.md 放行；repo scaffold 放行
    assert.equal((await h.runTool('write', { file_path: 'research-defaults.json', content: '{}' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: '../drt_demo/findings.md', content: 'ok' }, lead)).isError, false)
    assert.equal(h.counts.write, 2)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-13：BUG-776——当 cwd 切入 drt_<slug>/（或子目录 review/、archive/drt_<slug>）后，
// Critic 与 Method Editor 写相对路径不带 drt_ 前缀致白名单/只读守卫失效；
// 红配方：删去 policy.ts 对 cwd 的绝对路径拼接解析 → run.md/journal.md/protocol.json 全部 restricted=false 变红。
test('BUG-776 guards：cwd 切入 drt_<slug>/、review/ 或 archive/drt_<slug>/ 后 Critic 与 Method Editor 相对路径仍受严格约束', async () => {
  const cwd = makeWorkspace()
  const bundleCwd = join(cwd, 'drt_demo')
  const reviewCwd = join(bundleCwd, 'review')
  const archivedCwd = join(cwd, 'archive', 'drt_demo')
  mkdirSync(reviewCwd, { recursive: true })
  mkdirSync(archivedCwd, { recursive: true })

  for (const rel of ['run.md', 'journal.md', 'manifest.json', 'audit.md', 'acceptance.md', 'review/verdicts-r1.json']) {
    assert.equal(isCriticRestrictedTarget(rel, bundleCwd), true, `Critic cwd=drt_demo 写 ${rel} 必须受限`)
  }
  assert.equal(isCriticRestrictedTarget('review.md', bundleCwd), false)
  assert.equal(isCriticRestrictedTarget('review/readiness.json', bundleCwd), true, 'M1.1：review/readiness.json 禁止通用写工具裸写')
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', bundleCwd), true)

  assert.equal(isCriticRestrictedTarget('verdicts-r1.json', reviewCwd), true, 'cwd=drt_demo/review 下写 verdicts-r1.json 必须受限')
  assert.equal(isCriticRestrictedTarget('../run.md', reviewCwd), true)
  assert.equal(isCriticRestrictedTarget('readiness.json', reviewCwd), true, 'M1.1：cwd=drt_demo/review 下裸写 readiness.json 必须受限')
  assert.equal(isReadinessDeclarationTarget('readiness.json', reviewCwd), true)
  assert.equal(isCriticRestrictedTarget('final.md', archivedCwd), true)

  for (const rel of ['protocol.json', 'final.md', 'run.md', 'evidence/e1.md', 'review.md']) {
    assert.equal(isMethodEditorRestrictedTarget(rel, bundleCwd), true, `Method Editor cwd=drt_demo 写 ${rel} 必须受限`)
  }
  assert.equal(isMethodEditorRestrictedTarget('notes.md', cwd), false, '普通 workspace 目录非 bundle 文件不应误伤 Method Editor')

  const h = await createRuntimeHarness(cwd)
  try {
    const critic = await h.makeAgent('a-776-critic', { preset: 'critic' })
    const editor = await h.makeAgent('a-776-me', { preset: 'method-editor' })
    h.setWorkingDir(critic, bundleCwd)
    h.setWorkingDir(editor, bundleCwd)

    assert.equal((await h.runTool('write', { file_path: 'run.md', content: 'tamper' }, critic)).isError, true)
    assert.equal((await h.runTool('write', { file_path: 'review.md', content: 'ok' }, critic)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'protocol.json', content: '{}' }, editor)).isError, true)
    assert.equal(h.counts.write, 1)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-13：BUG-791——normalizeGuardPath 不展开 `~/`，DSH fs-local 却会展开，任意角色可写
//   `~/ws/method-library.md` 绕过全部工作区配置守卫；BUG-792——先 posix.normalize 再 realpath，使
//   `symlink/../受保护文件` 在守卫里消失而 OS 仍命中真实目标。红配方：把归一退回 `posix.normalize(resolve(...))`
//   且不做 `~/` 展开 → 下方 tilt/symlink 断言转 false，负控仍绿。
test('BUG-791 BUG-792：~/ 展开与 symlink/.. 逐段物理解析命中受保护目标，合法 alias 仍放行', () => {
  const sb = makeWorkspace()
  const origHome = process.env.HOME
  try {
    const fakeHome = join(sb, 'home')
    const ws = join(fakeHome, 'ws')
    const bundle = join(ws, 'drt_demo')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const workDir = join(bundle, 'work')
    mkdirSync(workDir)
    mkdirSync(join(ws, 'sub'))
    writeFileSync(join(bundle, 'final', 'brief.json'), '{}')
    writeFileSync(join(bundle, 'final.md'), '# final')
    writeFileSync(join(bundle, 'review.md'), '# review')
    writeFileSync(join(ws, 'method-library.md'), '# lib')
    writeFileSync(join(ws, 'research-defaults.json'), '{}')
    symlinkSync(bundle, join(fakeHome, 'cur'))
    symlinkSync(join(bundle, 'evidence'), join(workDir, 'ev-link'))
    symlinkSync(join(ws, 'sub'), join(workDir, 'sub-link'))
    symlinkSync(join(bundle, 'review'), join(ws, 'alias-review'))
    process.env.HOME = fakeHome

    // BUG-791：~/ 前缀必须按 DSH fs-local 展开后再与工作区真实路径对齐。
    assert.equal(isWorkspaceMethodLibraryTarget('~/ws/method-library.md', ws, workDir), true)
    assert.equal(isWorkspaceDefaultsTarget('~/ws/research-defaults.json', ws, workDir), true)
    assert.equal(isCriticRestrictedTarget('~/cur/final/brief.json', ws), true)
    assert.equal(isMethodEditorRestrictedTarget('~/cur/final/brief.json', ws), true)

    // BUG-792：symlink 先解引用，再消费紧随其后的 `..`（不得先词法折叠）。
    assert.equal(isCriticRestrictedTarget('ev-link/../final/brief.json', workDir), true)
    assert.equal(isMethodEditorRestrictedTarget('ev-link/../final/brief.json', workDir), true)
    assert.equal(isWorkspaceMethodLibraryTarget('sub-link/../method-library.md', ws, workDir), true)
    assert.equal(isWorkspaceDefaultsTarget('sub-link/../research-defaults.json', ws, workDir), true)

    // 负控/互补态：工作区外普通草稿不误杀；指向允许产物的 alias 仍放行；指向 readiness.json 的 alias 被禁裸写。
    assert.equal(isWorkspaceMethodLibraryTarget('~/scratch/notes.md', ws, workDir), false)
    assert.equal(isCriticRestrictedTarget('alias-review/readiness.json', ws), true)
    assert.equal(isReadinessDeclarationTarget('alias-review/readiness.json', ws), true)
    assert.equal(isCriticRestrictedTarget('alias-review/../review.md', ws), false)
    assert.equal(isMethodEditorRestrictedTarget('notes.md', ws), false)
    assert.equal(isMethodEditorRestrictedTarget('drt_demo/notes.md', ws), true)
  } finally {
    if (origHome === undefined) delete process.env.HOME
    else process.env.HOME = origHome
  }
})

test('guards：symlink 工作区合法绝对终稿放行、claims.finalRef 失配与损坏阻断、bash/pwsh 沙箱升级阻断、归档/废弃前缀守卫', async () => {
  const base = mkdtempSync(join(tmpdir(), 'present-sym-claims-'))
  try {
    const realWs = join(base, 'real-ws')
    const linkWs = join(base, 'link-ws')
    const outer = join(base, 'outer')
    mkdirSync(realWs, { recursive: true })
    mkdirSync(outer, { recursive: true })
    symlinkSync(realWs, linkWs)

    const bundle = seedValidBundle(realWs, 'drt_demo')
    writeFileSync(join(bundle, 'final', 'v2.md'), '# Final v2\n')
    writeFileSync(join(bundle, 'final', 'readable-v2.md'), '# Readable v2\n')
    seedValidBundle(outer, 'drt_outer', { quickFactual: true })
    symlinkSync(join(outer, 'drt_outer'), join(realWs, 'alias-outer'))

    const hSym = await createRuntimeHarness(linkWs)
    try {
      const lead = await hSym.makeAgent('a-sym-lead', { preset: 'lead' })
      // symlink cwd（类 macOS /var -> /private/var）下的工作区内绝对路径必须放行
      const okAbs = await hSym.runTool('present', {
        files: [
          { path: join(linkWs, 'drt_demo', 'final', 'readable-v1.md') },
          { path: join(linkWs, 'drt_demo', 'final', 'v1.md') },
        ],
      }, lead)
      assert.equal(okAbs.isError, false, `symlink cwd 内合法绝对终稿不得误拒: ${String(okAbs.error?.message)}`)

      // 同 cwd 下指向工作区外的 symlink 逃逸仍须被拦
      const outerEsc = await hSym.runTool('present', { files: [{ path: 'alias-outer/final/v1.md' }] }, lead)
      assert.equal(outerEsc.isError, true, 'symlink cwd 内外部 alias-outer 仍须被拦')
    } finally {
      await hSym.ctx.fiber.dispose()
    }

    const hClaims = await createRuntimeHarness(realWs)
    try {
      const lead = await hClaims.makeAgent('a-claims-lead', { preset: 'lead' })
      const critic = await hClaims.makeAgent('a-claims-critic', { preset: 'critic' })
      const editor = await hClaims.makeAgent('a-claims-editor', { preset: 'method-editor' })

      // review/claims.json finalRef=1 不可放行 final/v2.md
      writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
        version: 2,
        finalRef: 1,
        claims: [{ id: 'C1', text: 'x', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
      }))
      const staleV2 = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(staleV2.isError, true, 'claims.json finalRef=1 时不得放行 v2')
      assert.match(staleV2.error?.message ?? '', /finalRef=v1.*v2/)

      // 损坏的 review/claims.json 同样阻断
      writeFileSync(join(bundle, 'review', 'claims.json'), '{bad json')
      const badClaims = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(badClaims.isError, true, '损坏的 claims.json 须阻断 present')

      // 更新 claims.finalRef=2 并由 Critic 重签 v3 readiness 绑定 v2 内容后放行 v2
      writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
        version: 2,
        finalRef: 2,
        claims: [{ id: 'C1', text: 'x', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
      }))
      const v2Sha = createHash('sha256').update(readFileSync(join(bundle, 'final', 'v2.md'))).digest('hex')
      writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
        version: 3,
        readiness: 'PASS',
        conditional: false,
        round: 2,
        at: '2026-12-26T00:00:00.000Z',
        counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
        finalSha256: v2Sha,
        finalRef: 2,
      }))
      // 未登记 v2 的 HITL2 拍板时，旧版 HITL2 不得放行 v2
      const noV2Hitl2 = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(noV2Hitl2.isError, true, '仅有 v1 HITL2 拍板不得放行 v2')
      assert.match(noV2Hitl2.error?.message ?? '', /缺 v2 的 HITL2/)

      writeFileSync(
        join(bundle, 'question.md'),
        `${readFileSync(join(bundle, 'question.md'), 'utf8').trimEnd()}\n- HITL2: v2 用户拍板通过，允许交付\n`,
      )
      const okV2 = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(okV2.isError, false, String(okV2.error?.message))

      // bash / pwsh sandbox_permissions 单调阻断
      for (const tool of ['bash', 'pwsh'] as const) {
        const esc = await hClaims.runTool(tool, { command: 'ls', sandbox_permissions: 'danger-full-access' }, lead)
        assert.equal(esc.isError, true, `${tool} sandbox_permissions 必须阻断`)
        assert.match(esc.error?.message ?? '', /\[guard:no-sandbox-escalation\]/)
      }

      // archive/ 与 _abandoned/ 前缀下的 Critic 白名单与 Method Editor 只读守卫
      assert.equal(isCriticRestrictedTarget('archive/drt_demo/final.md', realWs), true)
      assert.equal(isCriticRestrictedTarget('_abandoned/drt_demo/notes.md', realWs), true)
      assert.equal(isCriticRestrictedTarget('archive/drt_demo/review.md', realWs), false)
      assert.equal(isCriticRestrictedTarget('_abandoned/drt_demo/review.md', realWs), false)
      assert.equal(isMethodEditorRestrictedTarget('_abandoned/drt_demo/notes.md', realWs), true)
      assert.equal((await hClaims.runTool('write', { file_path: '_abandoned/drt_demo/notes.md', content: 'x' }, critic)).isError, true)
      assert.equal((await hClaims.runTool('write', { file_path: '_abandoned/drt_demo/notes.md', content: 'x' }, editor)).isError, true)
    } finally {
      await hClaims.ctx.fiber.dispose()
    }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-856——修复前 guards 的 WRITE_TOOLS 闭集不含 workflow，任意 script 可
// `log.constructor.constructor("return process")()` 取到 node:fs 绕过全部写护栏；修复后 workflow 只放行
// content/waves 固定配方原文，任意改写脚本在工具体之前被 WORKFLOW_RECIPE_FORBIDDEN 拦下。
test('BUG-856：workflow 任意 script 被拒（VM 逃逸面），随包 lens-fanout 配方原文仍放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const wave = await h.makeAgent('a-856-wave', { preset: 'research-wave' })
    const escape = 'const p = log.constructor.constructor("return process")()\nreturn typeof p.getBuiltinModule("node:fs").writeFileSync'
    const blocked = await h.runTool('workflow', { script: escape }, wave)
    assert.equal(blocked.isError, true, '任意 workflow 脚本必须在 guard 被拒')
    assert.match(blocked.error?.message ?? '', /\[guard:workflow-recipe\]/)
    assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'WORKFLOW_RECIPE_FORBIDDEN' })

    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const allowed = await h.runTool('workflow', { script: recipe }, wave)
    assert.equal(allowed.isError, true)
    assert.match(allowed.error?.message ?? '', /workflow timed out/, '配方原文必须过 guard，进到工具超时')
    assert.notEqual(allowed.error?.info?.code, 'WORKFLOW_RECIPE_FORBIDDEN')
  } finally {
    await h.ctx.fiber.dispose()
  }
})

test('guards：workflow 超时包装 + 连败熔断（warn/block/成功清零）', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const lead = await h.makeAgent('a-workflow-lead', { preset: 'lead' })
    const started = Date.now()
    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const timedOut = await h.runTool('workflow', { script: recipe }, lead)
    assert.equal(timedOut.isError, true, 'workflow 超时必须返回 isError')
    assert.match(timedOut.error?.message ?? '', /workflow timed out after 30ms/)
    assert.deepEqual(timedOut.error?.info, { name: 'WorkflowTimeoutError', code: 'WORKFLOW_TIMEOUT' })
    assert.ok(Date.now() - started < 5000, '超时包装必须有界返回')

    const agent = await h.makeAgent('a-streak', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) {
      const failed = await h.runTool('boom', {}, agent)
      assert.equal(failed.isError, true)
    }
    const blocked = await h.runTool('write', { file_path: 'blocked.md', content: 'x' }, agent)
    assert.equal(blocked.isError, true, '达到连败阈值后必须熔断')
    assert.match(blocked.error?.message ?? '', /\[guard:failure-streak\]/)
    assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'TOOL_FAILURE_CIRCUIT_OPEN' })

    // 人类消息（agent/pre-step 的 user source）必须清零熔断，允许模型恢复。
    await h.ctx.waterfall('agent/pre-step', {
      agent,
      messages: [createMessage({ role: 'user', content: [{ type: 'text', text: 'human reset' }], source: { kind: 'user' } })],
      turn: 1,
      step: 1,
      signal: new AbortController().signal,
      modelSelection: { provider: 'mock', model: 'mock' },
    }, async () => ({ kind: 'enter', messages: [] }))
    const afterHuman = await h.runTool('write', { file_path: 'after-human.md', content: 'x' }, agent)
    assert.equal(afterHuman.isError, false, '人类消息必须清零连败熔断')

    const resetAgent = await h.makeAgent('a-streak-reset', { preset: 'lead' })
    for (let i = 0; i < 7; i += 1) await h.runTool('boom', {}, resetAgent)
    const ok = await h.runTool('write', { file_path: 'ok.md', content: 'x' }, resetAgent)
    assert.equal(ok.isError, false, '未达阈值且成功调用应放行')
    for (let i = 0; i < 7; i += 1) await h.runTool('boom', {}, resetAgent)
    const stillOk = await h.runTool('write', { file_path: 'ok2.md', content: 'x' }, resetAgent)
    assert.equal(stillOk.isError, false, '成功调用必须清零连败计数')
  } finally {
    await h.ctx.fiber.dispose()
  }
})

test('guards HMR dispose：插件 fiber 回收后 guard/post-execute/pre-step/tools/execute 监听全部释放', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    await h.fiber.dispose()
    const agent = await h.makeAgent('a-disposed', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) await h.runTool('boom', {}, agent)
    const after = await h.runTool('write', { file_path: 'after-dispose.md', content: 'x' }, agent)
    assert.equal(after.isError, false, 'dispose 后连败熔断 listener 必须已释放')
  } finally {
    await h.ctx.fiber.dispose()
  }
})

test('V7 M11 + M1.2d guards/policy inspectWrittenArtifact：protocol/readiness/verdicts/readable/topics/plan 单源写后即时纠偏与模板豁免', () => {
  const validProtocolObj = {
    schema: 1,
    version: 1,
    status: 'draft',
    created: '2026-12-26T00:00:00Z',
    approved_at: null,
    approval_basis: null,
    method: {
      id: '方案比较',
      kind: 'preset',
      library_name: null,
      library_fields_sha256: null,
      fields: { source: '官方文档', verify: '交叉核验', report: '对比表', limit: '不作投资建议' },
      adjustments: [],
    },
    source_scope: { families: ['official'], domains: [], exclude_domains: [], recency: null, language: ['zh'], authority: 'primary' },
    effort: { band: 'standard', band_v: 1, nodes_max: 12, cells_max: 8, waves_max: 6, allowed_depths: ['L1', 'L2'] },
    output: { shape: 'full_report', sections: ['结论'], length: null, format: 'md', audience: '研发团队' },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
    deviations: [],
  }
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', '{not json') ?? '', /\[guard:protocol-schema\]/)
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify({ status: 'approved' })) ?? '', /\[guard:protocol-schema\]/)
  // M1.2d：简写残缺 draft 现在被单源 validateProtocol 捕获；合法完整 protocol 放行
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify({ schema: 1, version: 1, status: 'draft' })) ?? '', /\[guard:protocol-schema\]/)
  assert.equal(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify(validProtocolObj)), null)
  // warning（超过 band cap 声明）不触发红项纠偏
  const warnProtocol = { ...validProtocolObj, effort: { ...validProtocolObj.effort, nodes_max: 16 } }
  assert.equal(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify(warnProtocol)), null)

  // readiness.json
  assert.match(inspectWrittenArtifact('drt_demo/review/readiness.json', JSON.stringify({ version: 1, readiness: 'PASS' })) ?? '', /\[guard:readiness-schema\]/)
  assert.equal(inspectWrittenArtifact('drt_demo/review/readiness.json', JSON.stringify({
    version: 2,
    readiness: 'PASS',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  })), null)

  // verdicts-r1.json：轮次失配 / 非 critic / raw↔verdicts 篡改必纠；合法单轮放行
  const rawItem = { claim_id: 'C1', verdict: 'supported', quote: '原文', reason: '一致', rechecked_urls: ['https://a.example/1'], source_tier_ok: true }
  const goodVerdicts = {
    version: 1,
    round: 1,
    batches: [{ session: 'kid-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawItem]) }],
    verdicts: [{ ...rawItem, batch: 0 }],
  }
  assert.equal(inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', JSON.stringify(goodVerdicts)), null)
  assert.match(inspectWrittenArtifact('drt_demo/review/verdicts-r2.json', JSON.stringify(goodVerdicts)) ?? '', /\[guard:verdicts-schema\].*轮次/)
  assert.match(
    inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', JSON.stringify({
      ...goodVerdicts,
      batches: [{ ...goodVerdicts.batches[0], preset: 'lead' }],
    })) ?? '',
    /\[guard:verdicts-schema\].*critic/,
  )
  assert.match(
    inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', JSON.stringify({
      ...goodVerdicts,
      verdicts: [{ ...rawItem, verdict: 'unsupported', batch: 0 }],
    })) ?? '',
    /\[guard:verdicts-schema\].*raw 原文不一致/,
  )

  // readable.md vs readable-v2.md：区分 canonical 指针 + 六节 + 禁 [来源:]
  const makeReadable = (canon: string, extra = '') => [
    '# 读者版',
    `> 对应 canonical: ${canon}；以 canonical 为准。`,
    '## 结论', '要点',
    '## 为什么', '原因',
    '## 这对你意味着什么', '影响',
    '## 什么会改变这个结论', '条件',
    '## 目前不能判断', '未知',
    '## 依据与延伸', `延伸${extra}`,
  ].join('\n')
  assert.equal(inspectWrittenArtifact('drt_demo/final/readable.md', makeReadable('final.md')), null)
  assert.equal(inspectWrittenArtifact('drt_demo/final/readable-v2.md', makeReadable('final/v2.md')), null)
  assert.match(inspectWrittenArtifact('drt_demo/final/readable-v2.md', makeReadable('final.md')) ?? '', /\[guard:readable-format\].*final\/v2\.md/)
  assert.match(inspectWrittenArtifact('drt_demo/final/readable.md', makeReadable('final.md', ' [来源: evidence/e1.md]')) ?? '', /\[guard:readable-format\]/)

  // topics.md：合法放行；环/缺 scope_role/非法 lens 必纠
  const goodTopics = [
    '# Topics',
    '## T1 核心能力',
    '- scope_role: primary',
    '- lenses: [official, quant]',
    '- must_answer: Q1, Q2',
    '- depends_on: 无',
  ].join('\n')
  assert.equal(inspectWrittenArtifact('drt_demo/topics.md', goodTopics), null)
  const cyclicTopics = [
    '## T1 A',
    '- scope_role: primary',
    '- must_answer: Q1, Q2',
    '- depends_on: T2',
    '## T2 B',
    '- scope_role: comparison',
    '- must_answer: Q1, Q2',
    '- depends_on: T1',
  ].join('\n')
  assert.match(inspectWrittenArtifact('drt_demo/topics.md', cyclicTopics) ?? '', /\[guard:topics-format\].*成环/)

  // plan.md：初写 task_id: — 合法放行；环/非法 kind/缺 ## 剩余工作必纠
  const goodPlan = [
    '# Plan',
    '- 图版本：v1',
    '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W1.1 | — | active | broad-scan | 找官方来源 | scout | — | leads.md | ≥5 条线索 | — | L1 | — |',
    '',
    '## 剩余工作',
    '| node | state |',
    '|---|---|',
    '| W1.1 | 待派发 |',
  ].join('\n')
  assert.equal(inspectWrittenArtifact('drt_demo/plan.md', goodPlan), null, '初写 plan.md 带 task_id: — 必须合法放行')
  const badPlan = goodPlan.replace('broad-scan', 'invalid-kind').replace('## 剩余工作', '## 其他')
  assert.match(inspectWrittenArtifact('drt_demo/plan.md', badPlan) ?? '', /\[guard:plan-format\]/)

  // 模板目录豁免负控：content/templates/run/* 不触发写后纠偏
  assert.equal(inspectWrittenArtifact('content/templates/run/protocol.json', '{broken'), null)
  assert.equal(inspectWrittenArtifact('content/templates/run/topics.md', 'bad'), null)
  assert.equal(inspectWrittenArtifact('content/templates/run/plan.md', 'bad'), null)
})

// 负例留证 2026-12-16：BUG-827——把 sessionCwdOf / isWorkspaceConfigTarget 对已删除 cwd 的回退删掉 →
// deleted cwd 下 method-library.md / research-defaults.json 返回 false 且真挂载写入放行（红）；还原 → 绿。
test('BUG-827（P0）：cwd 目录被删后守卫与 0.3.0 ensure() 对齐回退 header.cwd，阻断裸写工作区根受控文件', async () => {
  const ws = makeWorkspace()
  const bundle = join(ws, 'drt_deleted')
  mkdirSync(bundle, { recursive: true })
  writeFileSync(join(ws, 'method-library.md'), '# Lib\n')
  writeFileSync(join(ws, 'research-defaults.json'), '{}\n')

  // 1) 纯函数矩阵：cwd 存活时相对路径指向 bundle 内（放行），../ 指向根（拦截）
  assert.equal(isWorkspaceMethodLibraryTarget('method-library.md', ws, bundle), false)
  assert.equal(isWorkspaceMethodLibraryTarget('../method-library.md', ws, bundle), true)
  // 删除 cwd 目录后，纯函数与 0.3.0 ensure() 一致回退到 workspaceRoot
  rmSync(bundle, { recursive: true, force: true })
  assert.equal(isWorkspaceMethodLibraryTarget('method-library.md', ws, bundle), true, 'BUG-827：deleted cwd 后裸写 method-library.md 必须被判为根文件')
  assert.equal(isWorkspaceDefaultsTarget('research-defaults.json', ws, bundle), true, 'BUG-827：deleted cwd 后裸写 research-defaults.json 必须被判为根文件')
  assert.equal(isCriticRestrictedTarget('final/v1.md', bundle), true, 'BUG-827 负控：critic 白名单在 deleted cwd 下保持 fail-closed')

  // 2) 真 ToolRuntime 挂载：setWorkingDir(drt_deleted) → rmSync(drt_deleted) → write/edit/apply_patch 全拦
  const aliveBundle = join(ws, 'drt_live_then_del')
  mkdirSync(aliveBundle, { recursive: true })
  const h = await createRuntimeHarness(ws)
  try {
    const lead = await h.makeAgent('a-827-lead', { preset: 'lead' })
    h.setWorkingDir(lead, aliveBundle)
    // 存活态负对照：bundle 内同名写放行，../ 根写拦截
    assert.equal((await h.runTool('write', { file_path: 'method-library.md', content: 'in-bundle' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: '../method-library.md', content: 'tamper' }, lead)).isError, true)

    // 删除 cwd 目录：workingDirectory.get() 仍返回陈旧 aliveBundle，但真目录已不存在
    rmSync(aliveBundle, { recursive: true, force: true })
    for (const [tool, args] of [
      ['write', { file_path: 'method-library.md', content: 'tamper' }],
      ['edit', { file_path: 'research-defaults.json', old_string: '{}', new_string: '{"x":1}' }],
      ['apply_patch', { input: '*** Begin Patch\n*** Update File: method-library.md\n@@\n-a\n+b\n*** End Patch' }],
      ['apply_patch', { input: '*** Begin Patch\n*** Update File: research-defaults.json\n@@\n-a\n+b\n*** End Patch' }],
    ] as const) {
      const res = await h.runTool(tool, args, lead)
      assert.equal(res.isError, true, `BUG-827 真挂载：deleted cwd 下 ${tool} 裸写受控根文件必须被拒`)
    }
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-16：BUG-853——把 ToolFailureStreakTracker 的 isAbortToolError 排除删掉 → abort 错误污染连败使后续第 4 次真实失败提前熔断（红）；还原 → 绿。
// 负例留证 2026-12-16：BUG-854——把 tools/pre-execute 的在飞等清与 tools/execute 的 settle 记账摘掉，只留 post-execute → 单步 10 并发调用 blocked=0 全部放行（红）；还原 → 绿。
test('BUG-853 + BUG-854：真并发批派发下当步第 9/10 次触达连败熔断，且 caller abort 绝不计入连败', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    // 并发可读的失败工具（isConcurrencySafe: () => true，模拟 0.3.0 read 缺失文件并发批）
    let parallelExecs = 0
    h.ctx.tools.register(defineTool({
      name: 'parallel_read',
      description: 'concurrency-safe read',
      parameters: { fail: { type: 'boolean', required: true }, slowMs: { type: 'number' } },
      isConcurrencySafe: () => true,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(args, exec) {
        parallelExecs += 1
        if (typeof args.slowMs === 'number' && args.slowMs > 0) {
          await new Promise<void>((resolveDelay) => {
            const t = setTimeout(resolveDelay, args.slowMs)
            exec.signal.addEventListener('abort', () => { clearTimeout(t); resolveDelay() }, { once: true })
          })
        }
        if (args.fail) throw new Error('ENOENT: missing file')
        return 'ok'
      },
    }))

    // 1) BUG-854：单步 10 个并发调用（前 9 个 fail，第 10 个本来会成功）→ 第 9/10 次必须在当步被 [guard:failure-streak] 拒绝
    const batchAgent = await h.makeAgent('a-854-batch', { preset: 'lead' })
    const tenCalls = [
      ...Array.from({ length: 9 }, (_, i) => ({
        type: 'tool-call' as const,
        id: ToolCallId(`c854-${i}`),
        name: 'parallel_read',
        arguments: JSON.stringify({ fail: true, slowMs: 5 }),
      })),
      {
        type: 'tool-call' as const,
        id: ToolCallId('c854-9'),
        name: 'parallel_read',
        arguments: JSON.stringify({ fail: false, slowMs: 0 }),
      },
    ]
    const batchRes = await h.ctx.tools.execute({
      signal: new AbortController().signal,
      calls: tenCalls,
      agent: batchAgent,
    })
    const circuitBlocked = batchRes.results.filter(
      r => r.result.isError && r.result.error?.info?.code === 'TOOL_FAILURE_CIRCUIT_OPEN',
    )
    assert.ok(circuitBlocked.length >= 1, `BUG-854：单步 10 并发调用内第 9/10 次必须当步触达连败熔断（实得 blocked=${circuitBlocked.length}）`)
    assert.equal(batchRes.results[9]?.result.error?.info?.code, 'TOOL_FAILURE_CIRCUIT_OPEN', '第 10 次调用不得绕过熔断成功执行')

    // 2) BUG-853：caller abort 的 tool/result（含 AbortError 与 aborted-before-dispatch）绝不毒化连败计数
    const abortAgent = await h.makeAgent('a-853-abort', { preset: 'lead' })
    const ac = new AbortController()
    let startedCount = 0
    h.ctx.tools.register(defineTool({
      name: 'cancel_probe',
      description: 'aborted batch probe',
      parameters: {},
      isConcurrencySafe: () => true,
      output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      async execute(_args, exec) {
        startedCount += 1
        if (startedCount === 1) {
          throw new Error('real failure 1')
        }
        if (startedCount === 2) {
          ac.abort(new Error('caller cancelled'))
        }
        await new Promise<void>((done) => {
          if (exec.signal.aborted) { done(); return }
          exec.signal.addEventListener('abort', () => { done() }, { once: true })
        })
        throw Object.assign(new Error('aborted'), { name: 'AbortError' })
      },
    }))
    const abortBatch = await h.ctx.tools.execute({
      signal: ac.signal,
      calls: Array.from({ length: 6 }, (_, i) => ({
        type: 'tool-call' as const,
        id: ToolCallId(`c853-${i}`),
        name: 'cancel_probe',
        arguments: '{}',
      })),
      agent: abortAgent,
    })
    assert.equal(abortBatch.results.filter(r => r.result.isError).length, 6)
    // 随后再发生 6 次真实失败（总真实失败仅 1 + 6 = 7 < 8），若 abort 计数污染这里就会提前熔断；必须仍放行第 8 个真实调用！
    for (let i = 0; i < 6; i += 1) {
      const f = await h.runTool('boom', {}, abortAgent)
      assert.equal(f.isError, true)
      assert.notEqual(f.error?.info?.code, 'TOOL_FAILURE_CIRCUIT_OPEN', `BUG-853：第 ${i + 1} 次后续真实失败不应提前触发熔断`)
    }
    const stillAllowed = await h.runTool('write', { file_path: 'after-abort-ok.md', content: 'ok' }, abortAgent)
    assert.equal(stillAllowed.isError, false, 'BUG-853：caller abort 未污染计数，成功调用仍可放行并清零')
    assert.ok(parallelExecs >= 8)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-16：BUG-855——把 guards/policy.ts 的 artifactOwnerRestriction 撤掉 →
// worker/wave/team-descendant 写 review.md / readiness.json / final.md 全放行（红）；还原 → 绿。
test('BUG-855：交付/审查工件按 owner 归属单调守护——worker/wave/team-descendant/非 owner 禁写，各角色合法写全放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-855-lead', { preset: 'lead' })
    const critic = await h.makeAgent('a-855-critic', { preset: 'critic' })
    const worker = await h.makeAgent('a-855-worker', { preset: 'research-worker' })
    const wave = await h.makeAgent('a-855-wave', { preset: 'research-wave' })
    const analyst = await h.makeAgent('a-855-analyst', { preset: 'analyst' })
    const scout = await h.makeAgent('a-855-scout', { preset: 'scout' })
    const subLead = await h.makeAgent('a-855-sub-lead', { preset: 'lead', teamMemberName: 'helper', parentAgent: lead })
    const subAnalyst = await h.makeAgent('a-855-sub-analyst', { preset: 'analyst', teamMemberName: 'analyst-1', parentAgent: lead })

    // 1) 非 critic 禁写 critic 专属工件（review.md / review/readiness.json）
    const nonCritics = [
      lead,
      worker,
      wave,
      analyst,
      scout,
      subLead,
      subAnalyst,
    ]
    for (const actor of nonCritics) {
      const reviewRes = await h.runTool('write', { file_path: 'drt_demo/review.md', content: 'forged' }, actor)
      assert.equal(reviewRes.isError, true, `BUG-855：${actor.id} 写 drt_demo/review.md 必须被拒`)
      assert.match(reviewRes.error?.message ?? '', /\[guard:artifact-owner\].*critic/)
      const readyRes = await h.runTool('write', { file_path: 'drt_demo/review/readiness.json', content: 'forged' }, actor)
      assert.equal(readyRes.isError, true, `M1.1：${actor.id} 裸写 drt_demo/review/readiness.json 必须被拒`)
      assert.match(readyRes.error?.message ?? '', /\[guard:readiness-tool-only\]/)
    }

    // 2) 非顶层 lead 禁写 lead 专属交付族（final.md / final/** / review/claims.json / review/verdicts*.json）
    const nonTopLeads = [
      worker,
      wave,
      analyst,
      scout,
      subLead,
      subAnalyst,
    ]
    for (const actor of nonTopLeads) {
      for (const path of ['drt_demo/final.md', 'drt_demo/final/v1.md', 'drt_demo/review/claims.json', 'drt_demo/review/verdicts-r1.json']) {
        const res = await h.runTool('write', { file_path: path, content: 'forged' }, actor)
        assert.equal(res.isError, true, `BUG-855：${actor.id} 写 ${path} 必须被拒`)
        assert.match(res.error?.message ?? '', /\[guard:artifact-owner\].*lead/)
      }
    }
    // apply_patch 同样拦截
    const patchForge = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Add File: drt_demo/review/readiness.json\n+{"readiness":"PASS"}\n*** End Patch',
    }, worker)
    assert.equal(patchForge.isError, true)
    assert.match(patchForge.error?.message ?? '', /\[guard:readiness-tool-only\]/)

    // 3) 负控放行：critic 写 review.md（readiness.json 必走窄工具）、顶层 lead 写独占工件、
    //    worker 写 evidence/journal、wave 写 wave 产物
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, critic)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{}' }, critic)).isError, true)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/final.md', content: '# Final\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/final/v1.md', content: '# v1\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/review/claims.json', content: '{}' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/review/verdicts-r1.json', content: '[]' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/topics.md', content: '# Topics\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/plan.md', content: '# Plan\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/plan/v1.md', content: '# Plan v1\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/findings.md', content: '## F1: ok\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/journal.md', content: '# J\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, worker)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/wave-notes.md', content: '# Wave\n' }, wave)).isError, false)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-20：BUG-872——present 前置读 review/readiness.json 的原 PASS 计数校验只看
// readiness 字面；PASS 带 critical 4/unverified 5 被 parse 当合法 → present 放行。修复后 same parser
// 判定 invalid → present 前置被拒。
test('BUG-872：present 前置拒绝 readiness PASS 但 counts.critical/unverified 非零', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool, counts } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-872-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_872', { rawReadinessJson: JSON.stringify({ version: 2, readiness: 'PASS', conditional: false, counts: { critical: 4, major: 2, minor: 0, unverified: 5, rechecked_urls: 0 } }) })
    const before = counts.present
    const res = await runTool('present', { files: [{ path: 'drt_872/final/readable-v1.md' }, { path: 'drt_872/final/v1.md' }] }, lead)
    assert.equal(res.isError, true, '带非零 critical/unverified 的 PASS 不得过 present 前置')
    assert.match(res.error?.message ?? '', /PASS|readiness/)
    assert.equal(counts.present, before, '被拒的 present 不得进入工具体')
  } finally { await ctx.fiber.dispose() }
})

// 负例留证 2026-12-20：BUG-873——present 前置把 §Decisions 里的否定句「尚未完成 HITL2 拍板」
// 当 HITL2 记录（isHitl2Mention true）→ present 放行。修复后 isHitl2Mention 拒未完成式。
test('BUG-873：present 拒绝 §Decisions 的否定 HITL2 记录行', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-873-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_873', { hitl2: false })
    const qPath = join(cwd, 'drt_873', 'question.md')
    writeFileSync(qPath, `${readFileSync(qPath, 'utf8')}\n- 尚未完成 HITL2 拍板\n`)
    const res = await runTool('present', { files: [{ path: 'drt_873/final/readable-v1.md' }, { path: 'drt_873/final/v1.md' }] }, lead)
    assert.equal(res.isError, true, '否定句 HITL2 不得满足交付前门')
    assert.match(res.error?.message ?? '', /HITL2/)
  } finally { await ctx.fiber.dispose() }
})

// 负例留证 2026-12-20：BUG-878——workflow 子代理继承 research-wave/tool-workflow，vendor startChild 不传
// maxDepth/agentPreset → 递归 workflow 无界；8 次工具失败后 failureStreak 熔断连 send_message /
// structured_output 也拦，子代理无法回报。
test('BUG-878：delegationDepth>=2 的嵌套 workflow 拒绝；熔断后回话工具仍放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const root = await h.makeAgent('a-878-root', { preset: 'lead' })
    const wave = await h.makeAgent('a-878-wave', { preset: 'research-wave', parentAgent: root, delegationDepth: 1 })
    const nested = await h.makeAgent('a-878-wave-child', { preset: 'research-wave', parentAgent: wave, delegationDepth: 2 })
    const blockedDepth = await h.runTool('workflow', { script: recipe }, nested)
    assert.equal(blockedDepth.isError, true, '深度 2 不能再开 workflow（防无限递归）')
    assert.match(blockedDepth.error?.message ?? '', /workflow-depth|delegationDepth/)
    const depth1 = await h.runTool('workflow', { script: recipe }, wave)
    assert.equal(depth1.isError, true, 'depth1 配方原文仍进工具（此处超时）')
    assert.doesNotMatch(depth1.error?.message ?? '', /workflow-depth/, '顶层 research-wave 的合法 workflow 不得被深度门误杀')

    const streakA = await h.makeAgent('a-878-streak-send', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) await h.runTool('boom', {}, streakA)
    const blocked = await h.runTool('write', { file_path: 'blocked.md', content: 'x' }, streakA)
    assert.equal(blocked.isError, true, '普通工具仍熔断')
    const send = await h.runTool('send_message', {}, streakA)
    assert.equal(send.isError, false, '熔断后 send_message 必须仍可回报')
    assert.equal(h.counts.send_message, 1)

    const streakB = await h.makeAgent('a-878-streak-structured', { preset: 'lead' })
    for (let i = 0; i < 8; i += 1) await h.runTool('boom', {}, streakB)
    const structured = await h.runTool('structured_output', {}, streakB)
    assert.equal(structured.isError, false, '熔断后 structured_output 必须仍可回报')
    assert.equal(h.counts.structured_output, 1)
  } finally { await h.ctx.fiber.dispose() }
})

// 负例留证 2026-12-20：BUG-879——guardAbsoluteRaw 在 replaceAll(\\) 之前调 expandGuardHome，
// Windows `~\ws\method-library.md` 未展开→写护栏绕过；resolvePhysicalAbsolute 硬编码 current='/'，
// 盘符路径 lstat('/C:/...') 永 ENOENT。修复：先转 `/` 再 expand；盘符根逐段解析。
test('BUG-879：Windows 反斜杠 tilde 展开到 HOME 并命中 method-library 守卫；盘符路径逐段解析', () => {
  const sb = makeWorkspace()
  const origHome = process.env.HOME
  try {
    const fakeHome = join(sb, 'home')
    const ws = join(fakeHome, 'ws')
    mkdirSync(ws, { recursive: true })
    writeFileSync(join(ws, 'method-library.md'), '# lib')
    writeFileSync(join(ws, 'research-defaults.json'), '{}\n')
    process.env.HOME = fakeHome
    assert.ok(normalizeGuardPath('~\\ws\\method-library.md')?.replaceAll('\\', '/').endsWith('/ws/method-library.md'), 'Windows ~\\ 必须展开到 HOME')
    assert.equal(isWorkspaceMethodLibraryTarget('~\\ws\\method-library.md', ws, ws), true, 'Windows ~\\ 必须命中工作区根受控文件')
    assert.equal(isWorkspaceDefaultsTarget('~\\ws\\research-defaults.json', ws, ws), true, 'Windows ~\\ 下 research-defaults 同判')
  } finally {
    if (origHome === undefined) delete process.env.HOME
    else process.env.HOME = origHome
  }
  assert.equal(
    normalizeGuardPath('C:\\Users\\me\\ws\\drt_x\\final\\v1.md', 'C:\\Users\\me\\ws'),
    'C:/Users/me/ws/drt_x/final/v1.md',
    'Windows 盘符路径不得被当相对路径拼到本地根',
  )
  assert.equal(
    normalizeGuardPath('C:\\Users\\me\\ws\\x\\..\\drt_x\\final\\v1.md', 'C:\\Users\\me\\ws'),
    'C:/Users/me/ws/drt_x/final/v1.md',
    '盘符下 .. 必须保留 C:/ 根',
  )
})

// 负例留证 2026-12-21：BUG-942——bundleRelativeOf 取最后一个 drt_* 段，嵌套 drt_notes 目录把 owner/critic 作用域重置。
// 红配方：bundleRelativeOf 改回从右往左取最后 drt_* → 下列 nested owner 断言红。
test('BUG-942 guards：嵌套 drt_* 目录不得重置 owner/critic 作用域，祖先 drt_* 正例不回退', () => {
  const ws = makeWorkspace()
  const worker = { isCritic: false, isTopLevelLead: false }
  assert.deepEqual(
    artifactOwnerRestriction('drt_demo/final/drt_notes/v1.md', ws, worker),
    { owner: 'lead', rel: 'final/drt_notes/v1.md' },
    'final/** 内嵌套 drt_* 仍归 lead',
  )
  assert.equal(isCriticRestrictedTarget('drt_demo/evidence/drt_notes/review.md', ws), true, 'evidence/** 内嵌套 drt_* 仍受限')
  assert.deepEqual(artifactOwnerRestriction('drt_demo/final/v1.md', ws, worker), { owner: 'lead', rel: 'final/v1.md' }, 'control')
  assert.equal(isCriticRestrictedTarget('drt_demo/evidence/e1.md', ws), true, 'control')

  const root = '/Users/alice/drt_projects'
  const review = '/Users/alice/drt_projects/drt_demo/review.md'
  const readiness = '/Users/alice/drt_projects/drt_demo/review/readiness.json'
  assert.equal(isCriticRestrictedTarget(review), false, 'BUG-859 祖先 drt_* 正例不回退')
  assert.deepEqual(
    artifactOwnerRestriction(readiness, root, { isCritic: false, isTopLevelLead: true }),
    { owner: 'critic', rel: 'review/readiness.json' },
  )
})

// 负例留证 2026-12-21：BUG-944——validateSingleBundlePresent 只查 reader 版本集合成员，audit-first 的 files 也能过，
// 但 guard 文案与 reader-final SKILL 都承诺「读者版第一、审计源第二」。红配方：去掉 firstPresent 顺序判据 → 本例红。
test('BUG-944：present 前置要求读者版排在该 bundle 首位（audit-first 拒绝，reader-first 放行）', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-944-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_order')
    const auditFirst = await runTool('present', {
      files: [{ path: 'drt_order/final/v1.md' }, { path: 'drt_order/final/readable-v1.md' }],
    }, lead)
    assert.equal(auditFirst.isError, true, 'audit-first 必须被拒')
    assert.match(auditFirst.error?.message ?? '', /首位|读者版/)
    const readerFirst = await runTool('present', {
      files: [{ path: 'drt_order/final/readable-v1.md' }, { path: 'drt_order/final/v1.md' }],
    }, lead)
    assert.equal(readerFirst.isError, false, `reader-first 仍须放行：${String(readerFirst.error?.message)}`)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-22：BUG-997 — isRepoScaffoldPath 用可变 cwd 导致 cd drt_demo 后写 notes/docs 绕过只读守卫。
test('BUG-997 isRepoScaffoldPath：cd drt_demo 后 notes/docs/tests/packages 仍受 Critic 与 Method-Editor 只读守卫', () => {
  assert.equal(isCriticRestrictedTarget('notes/final.md', '/Users/alice/drt_demo', '/Users/alice'), true)
  assert.equal(isCriticRestrictedTarget('docs/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('tests/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('packages/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('content/templates/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isMethodEditorRestrictedTarget('notes/foo.md', '/Users/alice/drt_demo', '/Users/alice'), true)
  assert.equal(isMethodEditorRestrictedTarget('docs/foo.md', '/ws/drt_demo', '/ws'), true)
  // 正控：在工作区根写仓级 docs/notes 脚手架仍豁免
  assert.equal(isCriticRestrictedTarget('docs/foo.md', '/ws', '/ws'), false)
  assert.equal(isMethodEditorRestrictedTarget('notes/foo.md', '/ws', '/ws'), false)
})

// 负例留证 2026-12-22：BUG-998 — drt_demo/final 为目录 symlink 时 validatePresentGuard 丢弃原始词法身份放行未审稿。
test('BUG-998 validatePresentGuard：drt_demo/final 目录 symlink 不得绕过 present-prereq', () => {
  const root = mkdtempSync(join(tmpdir(), 'dr-bug998-'))
  try {
    mkdirSync(join(root, 'drt_demo'), { recursive: true })
    mkdirSync(join(root, 'data-v2'), { recursive: true })
    writeFileSync(join(root, 'data-v2', 'v1.md'), '# unreviewed')
    symlinkSync(join(root, 'data-v2'), join(root, 'drt_demo', 'final'))
    const io = { existsSync: () => true, readTextSync: () => 'FAIL' }
    const denied = validatePresentGuard({
      args: { files: [{ path: 'drt_demo/final/v1.md' }] },
      cwd: root,
      workspaceRoot: root,
      io,
    })
    assert.ok(denied !== null, 'symlinked final/ 必须被 present-prereq 拦截')
    assert.match(denied ?? '', /present-prereq/)
    const fromSub = validatePresentGuard({
      args: { files: [{ path: 'v1.md' }] },
      cwd: join(root, 'drt_demo', 'final'),
      workspaceRoot: root,
      io,
    })
    assert.ok(fromSub !== null, 'cd drt_demo/final 后相对 present 亦须被拒')
    // 负控：普通非 drt_ 路径仍放行
    assert.equal(validatePresentGuard({
      args: { files: [{ path: 'data-v2/v1.md' }] },
      cwd: root,
      workspaceRoot: root,
      io,
    }), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-22：BUG-999 — bundleRelativeOf 在 cd drt_demo/review 击穿 BUG-942，且 drt_projects 工作区误拦非 bundle 文件。
test('BUG-999 bundleRelativeOf：cd bundle 子目录守住嵌套 drt_notes，且 drt_* 命名工作区不误拦非 bundle 文件', () => {
  assert.equal(isCriticRestrictedTarget('../drt_notes/review.md', '/ws/drt_demo/review', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('../drt_notes/review/readiness.json', '/ws/drt_demo/review', '/ws'), true)
  assert.equal(
    artifactOwnerRestriction('../drt_notes/final.md', '/ws/drt_demo/evidence', { isCritic: false, isTopLevelLead: false }, '/ws'),
    null,
    'bundle 内嵌套 drt_notes/final.md 不是根 final.md，不得误判为 lead 交付工件',
  )
  // drt_* 命名工作区根下的普通文件不得被误判为 bundle
  assert.equal(isCriticRestrictedTarget('drafts/x.md', '/Users/alice/drt_projects', '/Users/alice/drt_projects'), false)
  assert.equal(isMethodEditorRestrictedTarget('scratch.md', '/Users/alice/drt_projects', '/Users/alice/drt_projects'), false)
  assert.equal(
    artifactOwnerRestriction('final.md', '/Users/alice/drt_projects', { isCritic: false, isTopLevelLead: false }, '/Users/alice/drt_projects'),
    null,
  )
  // 正控：drt_projects 下的真实 bundle 仍受保护
  assert.equal(
    artifactOwnerRestriction('drt_real/final.md', '/Users/alice/drt_projects', { isCritic: false, isTopLevelLead: false }, '/Users/alice/drt_projects')?.owner,
    'lead',
  )
})

// 负例留证 2026-12-22：BUG-1014 — guards 在 POSIX 上处理 Windows 盘符绝对路径 C:/ws/drt_x/final/v1.md 不得拼接 process.cwd()。
test('BUG-1014 validatePresentGuard：POSIX 宿主下识别 Windows 盘符绝对路径不拼接 process.cwd()', () => {
  const seen: string[] = []
  const msg = validatePresentGuard({
    args: { files: [{ path: 'C:/ws/drt_x/final/v1.md' }] },
    cwd: 'C:/ws',
    workspaceRoot: 'C:/ws',
    io: {
      existsSync: (p) => { seen.push(p); return false },
      readTextSync: () => null,
    },
  })
  assert.ok(msg !== null)
  assert.equal(msg.includes(`${process.cwd()}/C:`), false, `不得拼接 process.cwd()：${msg}`)
  assert.equal(msg.includes('C:/ws/drt_x'), true, `应保留 Windows 盘符路径：${msg}`)
  assert.equal(seen.every(p => !p.includes(`${process.cwd()}/C:`)), true)
})

// 负例留证 2026-12-22：BUG-1009 — tools/post-execute 返回 { kind: 'block' } 时熔断须计失败而非清零。
test('BUG-1009 guards：7 次失败后第 8 次被 post-execute block 时计为第 8 次失败并触发熔断', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    let blockNext = false
    ctx.on('tools/post-execute' as never, (async (_exec: unknown, _res: unknown, next: () => Promise<unknown>) => {
      if (blockNext) return { kind: 'block', result: { content: [{ type: 'text', text: 'blocked' }], isError: true, error: { message: 'post-blocked' } } }
      return next()
    }) as never)
    const lead = await makeAgent('a-1009-lead', { preset: 'lead' })
    for (let i = 0; i < 7; i += 1) {
      const r = await runTool('fail_tool', {}, lead)
      assert.equal(r.isError, true)
    }
    blockNext = true
    const eighth = await runTool('write', { file_path: 'drt_demo/notes.md', content: 'ok' }, lead)
    assert.equal(eighth.isError, true)
    blockNext = false
    const ninth = await runTool('write', { file_path: 'drt_demo/notes.md', content: 'should-block' }, lead)
    assert.equal(ninth.isError, true, '第 8 次被 post-execute block 后第 9 次必须触发熔断')
    assert.match(ninth.error?.message ?? '', /\[guard:failure-streak\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-22：BUG-1010 — workflow-depth 须取 Math.max(header.delegationDepth, options.subagentDepth)。
test('BUG-1010 guards：header.delegationDepth=1 且 options.subagentDepth=2 时拒绝 workflow 调用', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd, { workflowTimeoutMs: 30 })
  try {
    const recipe = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/deep-research-pack/content/waves/lens-fanout.js'), 'utf8')
    const deep = await makeAgent('a-1010-deep', { preset: 'lead', delegationDepth: 1 })
    Reflect.set(deep, 'options', { subagentDepth: 2 })
    const denied = await runTool('workflow', { script: recipe }, deep)
    assert.equal(denied.isError, true)
    assert.match(denied.error?.message ?? '', /workflow-depth|delegationDepth|depth/i)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-22：BUG-1011 — apply_patch 部分失败时忽略 skipped op 写后提示且不清零熔断。
test('BUG-1011 guards：post-execute 忽略 apply_patch skipped op 提示且不把部分失败当成功清零', async () => {
  const cwd = makeWorkspace()
  mkdirSync(join(cwd, 'drt_demo', 'evidence'), { recursive: true })
  writeFileSync(join(cwd, 'drt_demo', 'evidence', 'skipped-bad.md'), '# incomplete evidence\n')
  const ctx = new Context()
  try {
    await mountAgentLoopTestDependencies(ctx)
    ctx.tools.register(defineTool({
      name: 'apply_patch',
      description: 'apply patch partial',
      parameters: { input: { type: 'string', required: true } },
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: () => [{ type: 'text', text: 'partial' }],
      },
      async execute() {
        return {
          phase: 'commit',
          cancelled: false,
          affectedPaths: ['drt_demo/notes.md'],
          operations: [
            { kind: 'update', path: 'drt_demo/notes.md', status: 'failed' },
            { kind: 'update', path: 'drt_demo/evidence/skipped-bad.md', status: 'skipped' },
          ],
        }
      },
    }))
    ctx.tools.register(defineTool({
      name: 'fail_tool',
      description: 'fail',
      parameters: {},
      output: { schema: { type: 'string' }, render: () => [{ type: 'text', text: 'fail' }] },
      async execute() { throw new Error('boom') },
    }))
    apply(ctx)
    await mountAgentLoopTestHarness(ctx)
    const handle = await ctx.agents.create({
      sessionId: SessionId('s-1011'),
      meta: { cwd, isSeeded: false, agentPreset: 'scout' },
    })
    const agent = handle.agent
    for (let i = 0; i < 7; i += 1) {
      await ctx.tools.execute({
        calls: [{ type: 'tool-call', id: ToolCallId(`f-${i}`), name: 'fail_tool', arguments: '{}' }],
        agent,
        signal: new AbortController().signal,
      })
    }
    const batch = await ctx.tools.execute({
      calls: [{
        type: 'tool-call',
        id: ToolCallId('ap-1011'),
        name: 'apply_patch',
        arguments: JSON.stringify({
          input: '*** Begin Patch\n*** Update File: drt_demo/notes.md\n@@\n-a\n+b\n*** Update File: drt_demo/evidence/skipped-bad.md\n@@\n-x\n+y\n*** End Patch',
        }),
      }],
      agent,
      signal: new AbortController().signal,
    })
    const res = batch.results[0]!.result
    assert.equal(res.isError, false, String(res.error?.message))
    const texts = (batch.additionalContexts ?? []).map((m) => {
      const b: unknown = m.content?.[0]
      return typeof b === 'object' && b !== null && typeof Reflect.get(b, 'text') === 'string' ? String(Reflect.get(b, 'text')) : ''
    })
    assert.equal(texts.some(t => t.includes('evidence-format')), false, 'skipped op 不得发出写后纠偏提示')
    // 部分失败不得清零 7 次连败计数：再失败 1 次即到 8，下一次触发熔断
    await ctx.tools.execute({
      calls: [{ type: 'tool-call', id: ToolCallId('f-8'), name: 'fail_tool', arguments: '{}' }],
      agent,
      signal: new AbortController().signal,
    })
    const blockedBatch = await ctx.tools.execute({
      calls: [{ type: 'tool-call', id: ToolCallId('f-9'), name: 'fail_tool', arguments: '{}' }],
      agent,
      signal: new AbortController().signal,
    })
    const blocked = blockedBatch.results[0]!.result
    assert.equal(blocked.isError, true)
    assert.match(blocked.error?.message ?? '', /\[guard:failure-streak\]/, '部分失败不得清零连败计数')
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-22：BUG-1012 — validatePresentGuard 拒空终稿、纯空白读者版与缺失/空白 review.md。
test('BUG-1012 validatePresentGuard：拒绝空 final/v2.md、空白 readable-v2.md 与缺失 review.md', () => {
  const validV2Final = '# Final v2\n正文\n'
  const validV2Sha = createHash('sha256').update(Buffer.from(validV2Final, 'utf8')).digest('hex')
  const files: Record<string, string> = {
    '/ws/drt_x/question.md': '# Q\n- 研究类型: comparison\n## Decisions\n- 2026-12-22 HITL2 v2 定稿\n',
    '/ws/drt_x/final/v2.md': '',
    '/ws/drt_x/final/readable-v2.md': '   \n',
    '/ws/drt_x/review/readiness.json': JSON.stringify({
      version: 3, round: 1, readiness: 'PASS', conditional: false,
      at: '2026-12-26T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      finalSha256: validV2Sha,
      finalRef: 2,
    }),
    '/ws/drt_x/review/claims.json': JSON.stringify({
      version: 2,
      finalRef: 2,
      claims: [{ id: 'C1', text: '正文', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }),
    '/ws/drt_x/review/verdicts-r1.json': JSON.stringify({
      version: 1,
      round: 1,
      batches: [{
        session: 'child-1012',
        preset: 'critic',
        depth: 1,
        raw: JSON.stringify([{ claim_id: 'C1', verdict: 'supported', quote: '正文', reason: 'ok', rechecked_urls: [], source_tier_ok: true }]),
      }],
      verdicts: [{ claim_id: 'C1', verdict: 'supported', quote: '正文', reason: 'ok', rechecked_urls: [], source_tier_ok: true, batch: 0 }],
    }),
  }
  const io = {
    existsSync: (p: string) => p in files || p === '/ws/drt_x' || p === '/ws/drt_x/review',
    readTextSync: (p: string) => files[p] ?? null,
  }
  const msg = validatePresentGuard({
    args: { files: [{ path: 'drt_x/final/readable-v2.md' }, { path: 'drt_x/final/v2.md' }] },
    cwd: '/ws',
    workspaceRoot: '/ws',
    io,
  })
  assert.ok(msg !== null, '空终稿/空白读者版/缺失 review.md 必须被拒')
  assert.match(msg, /空|review\.md/)

  // 正控：补齐非空内容后通过
  files['/ws/drt_x/final/v2.md'] = validV2Final
  files['/ws/drt_x/final/readable-v2.md'] = '# Reader v2\n正文\n'
  files['/ws/drt_x/review.md'] = '# Review\nreadiness: PASS\n'
  assert.equal(validatePresentGuard({
    args: { files: [{ path: 'drt_x/final/readable-v2.md' }, { path: 'drt_x/final/v2.md' }] },
    cwd: '/ws',
    workspaceRoot: '/ws',
    io,
  }), null)
})

// 负例留证 2026-12-22：BUG-1013 — SANDBOX_ESCALATION_TOOLS 覆盖 run_code，WRITE_TOOLS 覆盖 str_replace_editor。
test('BUG-1013 guards：run_code 带 sandbox_permissions 被拒，str_replace_editor 写入受写守卫拦截', async () => {
  assert.ok(validateSandboxEscalationGuard('run_code', { sandbox_permissions: 'danger-full-access' }) !== null)
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  ctx.tools.register(defineTool({
    name: 'str_replace_editor',
    description: 'str_replace_editor',
    parameters: {
      command: { type: 'string', required: true },
      path: { type: 'string', required: true },
      old_str: { type: 'string' },
      new_str: { type: 'string' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean', required: true } } },
      render: () => [{ type: 'text', text: 'ok' }],
    },
    async execute() { return { ok: true } },
  }))
  try {
    const critic = await makeAgent('a-1013-critic', { preset: 'critic' })
    const blocked = await runTool('str_replace_editor', { command: 'str_replace', path: 'drt_demo/final.md', old_str: 'a', new_str: 'b' }, critic)
    assert.equal(blocked.isError, true, 'critic 调 str_replace_editor 写 final.md 必须被拒')
    assert.match(blocked.error?.message ?? '', /\[guard:critic-readonly\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-23：BUG-1080 — 悬垂相对 symlink 含 symlink/.. 不得在 resolvePhysicalAbsolute 被 path.resolve 词法折叠绕过。
test('BUG-1080 guards/policy：悬垂相对 symlink 含 out_link/.. 不得绕过 method-library/defaults 守卫', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-bug1080-'))
  try {
    const wsParent = join(root, 'ws_parent')
    const ws = join(wsParent, 'ws')
    const outside = join(root, 'outside_dir')
    mkdirSync(join(ws, 'sub'), { recursive: true })
    mkdirSync(outside, { recursive: true })
    symlinkSync(outside, join(ws, 'out_link'))
    symlinkSync('../out_link/../ws_parent/ws/method-library.md', join(ws, 'sub', 'sneak'))
    symlinkSync('../out_link/../ws_parent/ws/research-defaults.json', join(ws, 'sub', 'sneak-defaults'))
    assert.equal(isWorkspaceMethodLibraryTarget('sub/sneak', ws), true, '悬垂相对 symlink 指向 method-library.md 必须被拦截')
    assert.equal(isWorkspaceDefaultsTarget('sub/sneak-defaults', ws), true, '悬垂相对 symlink 指向 research-defaults.json 必须被拦截')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1081 — guards/policy 对 claims.json 与 protocol.json 必须拒收重复键与 Unicode 转义重复键。
test('BUG-1081 guards/policy：validatePresentGuard 与 inspectWrittenArtifact 拒收重复键 JSON', () => {
  const dupClaims = '{"version":2,"finalRef":1,"finalRef":2,"claims":[{"id":"C1","text":"x","critical":true,"topics":["t"],"evidence":["evidence/e1.md"],"urls":["https://a.com"]}]}'
  const escDupClaims = '{"version":2,"finalRef":1,"\\u0066inalRef":2,"claims":[{"id":"C1","text":"x","critical":true,"topics":["t"],"evidence":["evidence/e1.md"],"urls":["https://a.com"]}]}'
  const dupProtocol = '{"schema":1,"status":"draft","status":"approved","topics":["t"],"approvedBy":"u"}'
  assert.match(inspectWrittenArtifact('drt_a/review/claims.json', dupClaims, '/ws') ?? '', /重复键|duplicate/i)
  assert.match(inspectWrittenArtifact('drt_a/review/claims.json', escDupClaims, '/ws') ?? '', /重复键|duplicate/i)
  assert.match(inspectWrittenArtifact('drt_a/protocol.json', dupProtocol, '/ws') ?? '', /重复键|duplicate/i)
  const files = new Map<string, string>([
    ['/ws/drt_a/question.md', '## Research Type\nstandard\n## Decisions\n- [HITL2] 定稿（按现稿交付）\n'],
    ['/ws/drt_a/final/v2.md', '# report'],
    ['/ws/drt_a/final/readable-v2.md', '# reader'],
    ['/ws/drt_a/review.md', '# review'],
    ['/ws/drt_a/review/readiness.json', '{"version":2,"readiness":"PASS","counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0}}'],
    ['/ws/drt_a/review/claims.json', dupClaims],
  ])
  const io = {
    existsSync: (p: string) => files.has(p) || p === '/ws/drt_a' || p === '/ws/drt_a/review',
    readTextSync: (p: string) => files.get(p) ?? null,
  }
  const blocked = validatePresentGuard({
    args: { files: ['drt_a/final/readable-v2.md', 'drt_a/final/v2.md'] },
    cwd: '/ws',
    workspaceRoot: '/ws',
    io,
  })
  assert.match(blocked ?? '', /duplicate|重复键|不合法/i, 'present 守卫必须拒收含重复键的 review/claims.json')
})

// 负例留证 2026-12-23：BUG-1109 — ToolFailureStreakTracker 需无条件 restoreAtLeast，防 abort/guard 恢复清零及并发双倍叠加；写后检视覆盖 str_replace_editor/multiedit。
test('BUG-1109 guards/policy & index：ToolFailureStreakTracker 支持 restoreAtLeast，写后检视含 str_replace_editor', async () => {
  const { ToolFailureStreakTracker } = await import('../../../packages/deep-research-pack/src/guards/policy.ts')
  const tracker = new ToolFailureStreakTracker()
  const agent = {}
  tracker.recordFailure(agent, new Error('e1'))
  tracker.recordFailure(agent, new Error('e2'))
  tracker.recordFailure(agent, new Error('e3'))
  tracker.recordSuccess(agent)
  assert.equal(tracker.countOf(agent), 0)
  // 模拟并发下已有 1 次新失败，恢复到 prior=3 必须取 max(1, 3)=3，而非叠加成 4
  tracker.recordFailure(agent, new Error('new-e1'))
  Reflect.apply(Reflect.get(tracker, 'restoreAtLeast') ?? (() => {}), tracker, [agent, 3])
  assert.equal(tracker.countOf(agent), 3, 'BUG-1109：restoreAtLeast 必须取 max(current, prior)=3 且不受 abort/guard 错误类型拦截')

  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const analyst = await makeAgent('a-1109', { preset: 'analyst' })
    for (const toolName of ['str_replace_editor', 'multiedit'] as const) {
      ctx.tools.register(defineTool({
        name: toolName,
        description: toolName,
        parameters: {
          file_path: { type: 'string', required: true },
          content: { type: 'string' },
          edits: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: true,
            },
          },
        },
        output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
        async execute() { return 'ok' },
      }))
      const badRel = `drt_demo/evidence/bad-${toolName}.md`
      mkdirSync(join(cwd, 'drt_demo/evidence'), { recursive: true })
      writeFileSync(join(cwd, badRel), '# incomplete card\n')
      const toolArgs = toolName === 'multiedit'
        ? { file_path: badRel, edits: [{ file_path: badRel, old_string: '', new_string: '# incomplete card\n' }] }
        : { file_path: badRel, content: '# incomplete card\n' }
      const res = await runTool(toolName, toolArgs, analyst)
      const note = (res.additionalContexts ?? [])
        .flatMap(item => item.content)
        .map(block => (block.type === 'text' ? block.text : ''))
        .join('\n')
      assert.match(note, /\[guard:evidence-format\]/, `BUG-1109：${toolName} 写畸形证据卡必须触发 post-execute 检视`)
    }
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-23：BUG-1110 — question.md / protocol.json / delivered.json 必须由顶层 lead 独占写入。
test('BUG-1110 artifactOwnerRestriction：非顶层 lead 写 question.md/protocol.json/delivered.json 被拦截，顶层 lead 放行', () => {
  const worker = { isCritic: false, isTopLevelLead: false }
  const lead = { isCritic: false, isTopLevelLead: true }
  for (const rel of ['question.md', 'protocol.json', 'delivered.json']) {
    assert.deepEqual(artifactOwnerRestriction(`drt_demo/${rel}`, '/ws', worker), { owner: 'lead', rel }, `worker 不得写 ${rel}`)
    assert.equal(artifactOwnerRestriction(`drt_demo/${rel}`, '/ws', lead), null, `顶层 lead 可写 ${rel}`)
  }
})

// 负例留证 2026-12-26：M1.1 路径 β — 审后改 1 字节 / 拷贝篡改 / rerun v2 未重审必拦，polish 重签放行，quick_factual 双态。
test('M1.1 present 守卫内容哈希绑定：审后改 1 字节/拷贝篡改/rerun v2 未重审必拦，polish 重签放行，quick_factual 双态', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-m11-lead', { preset: 'lead' })
    const bundle = seedValidBundle(cwd, 'drt_m11')

    // 1) 正控：v3 绑定完全匹配 → present 放行
    const ok1 = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v1.md' }, { path: 'drt_m11/final/v1.md' }] }, lead)
    assert.equal(ok1.isError, false, `绑定匹配应放行: ${ok1.error?.message ?? ''}`)

    // 2) 拷贝篡改（审后改 final/v1.md 1 字节）→ present 必拦
    const orig = readFileSync(join(bundle, 'final', 'v1.md'), 'utf8')
    writeFileSync(join(bundle, 'final', 'v1.md'), `${orig} `)
    const tamper = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v1.md' }, { path: 'drt_m11/final/v1.md' }] }, lead)
    assert.equal(tamper.isError, true, '审后改 1 字节必须拦截')
    assert.match(tamper.error?.message ?? '', /内容哈希/)

    // 3) polish 改稿后由 Critic 重签 v3（匹配新哈希、round+1）→ present 放行
    const polished = `${orig}\n补充说明。\n`
    writeFileSync(join(bundle, 'final.md'), polished)
    writeFileSync(join(bundle, 'final', 'v1.md'), polished)
    const polishedSha = createHash('sha256').update(Buffer.from(polished, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 2,
      at: '2026-12-26T01:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: polishedSha,
      finalRef: 1,
    }))
    const afterPolish = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v1.md' }, { path: 'drt_m11/final/v1.md' }] }, lead)
    assert.equal(afterPolish.isError, false, `polish 重签后应放行: ${afterPolish.error?.message ?? ''}`)

    // 4) rerun v2 未重审（finalRef=1 且哈希仍指向 v1）→ present v2 必拦
    writeFileSync(join(bundle, 'final', 'v2.md'), '# Final v2\nExpanded content.\n')
    writeFileSync(join(bundle, 'final', 'readable-v2.md'), '# Readable v2\n')
    const rerunBlocked = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v2.md' }, { path: 'drt_m11/final/v2.md' }] }, lead)
    assert.equal(rerunBlocked.isError, true, 'rerun v2 未重审必须拦截')
    assert.match(rerunBlocked.error?.message ?? '', /内容哈希|finalRef/)

    // 5) quick_factual 双态：无 readiness.json 继续豁免；若有 v3 PASS 但哈希失配则必拦
    const qfBundle = seedValidBundle(cwd, 'drt_m11_qf', { quickFactual: true })
    const qfOk = await runTool('present', { files: [{ path: 'drt_m11_qf/final/v1.md' }] }, lead)
    assert.equal(qfOk.isError, false, `quick_factual 无 readiness.json 应豁免: ${qfOk.error?.message ?? ''}`)
    writeFileSync(join(qfBundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-26T01:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      finalSha256: '0'.repeat(64),
      finalRef: 1,
    }))
    const qfTamper = await runTool('present', { files: [{ path: 'drt_m11_qf/final/v1.md' }] }, lead)
    assert.equal(qfTamper.isError, true, 'quick_factual 存在 v3 PASS 但哈希失配必须拦截')
    assert.match(qfTamper.error?.message ?? '', /内容哈希/)
  } finally {
    await ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-26：M1.2d — 5 类工件运行期 inspectWrittenArtifact 与 src/lib/* 纯核、checks/lib/gates/* 离线门禁同源一致。
test('M1.2d 五类工件单源校验核：运行期与离线纯核同源一致', () => {
  // 1) protocol.json：纯核与离线门禁为同一函数引用，且对同一非法样本同判 red
  assert.equal(gateValidateProtocol, validateProtocol, 'protocol-core 必须直接复用 protocol-schema#validateProtocol')
  const badProtocol = {
    schema: 1,
    version: 1,
    status: 'draft',
    created: '2026-12-26T00:00:00Z',
    approved_at: null,
    approval_basis: null,
    method: { id: '事实核查', kind: 'builtin', library_name: null, library_fields_sha256: null, goal: 'g', stop: 's', adjustments: [] },
    source_scope: { families: ['official'], prefer: [], exclude: [], recency: null, language: ['zh'], authority: 'open' },
    effort: { band: 'bogus_band', band_v: 1, topics_max: 2, must_answer_max: 2, waves_max: 1, nodes_max: 2, allowed_depths: ['L0'] },
    output: { shape: '完整报告', sections: ['结论'], length: { min: 100, max: 500, unit: 'words' }, format: 'md', audience: '工程' },
    gates: { hitl1: 'required', hitl2: 'required', review: 'required' },
    deviations: [],
  }
  const protoIssues = validateProtocol(badProtocol, null)
  assert.ok(protoIssues.some(i => i.level === 'red'), '纯核必须检出非法 band')
  assert.match(inspectWrittenArtifact('drt_demo/protocol.json', JSON.stringify(badProtocol), '/ws') ?? '', /\[guard:protocol-schema\]/)

  // 2) review/verdicts-r<N>.json：纯核与运行期同判轮次不匹配
  const badVerdicts = JSON.stringify({ version: 1, round: 2, batches: [{ session: 's1', preset: 'critic', depth: 1, raw: '[]' }], verdicts: [] })
  assert.ok(validateVerdictsFile(badVerdicts, 1).length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/review/verdicts-r1.json', badVerdicts, '/ws') ?? '', /\[guard:verdicts-schema\]/)

  // 3) final/readable-vN.md：纯核与运行期同判缺六节/缺 canonical 头
  const badReadable = '# 摘要\n含 [来源: evidence/e1.md]\n'
  assert.ok(validateReadableDocument(badReadable, { rel: 'final/readable-v1.md', expectedCanonical: 'final/v1.md' }).problems.length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/final/readable-v1.md', badReadable, '/ws') ?? '', /\[guard:readable-format\]/)

  // 4) topics.md：findings-core 直接复用 parseTopicsReport，运行期同判非法 scope_role / 环
  assert.equal(gateParseTopicsReport, parseTopicsReport, 'findings-core 必须直接复用 topics-schema#parseTopicsReport')
  const badTopics = '# Topics\n\n## T1: A\n- scope_role: invalid_role\n- lenses: academic\n- depends_on: T1\n- must_answer: Q1\n'
  assert.ok(parseTopicsReport(badTopics).issues.length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/topics.md', badTopics, '/ws') ?? '', /\[guard:topics-format\]/)

  // 5) plan.md：plan-core + plan-validate 纯核与运行期同判缺图版本/成环，且初写 task_id: — 放行
  const validPlan = [
    '# 执行计划',
    '图版本：v1',
    '',
    '## 节点',
    '| id | kind | owner_role | question | output | acceptance | deps | parent | depth | budget | task_id | lifecycle |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W0.1 | broad-scan | scout | 确认范围 | leads.md | 覆盖三类源 | — | — | L0 | 5 | — | active |',
    '',
    '## 剩余工作',
    '| node | state |',
    '|---|---|',
    '| W0.1 | 待派发 |',
  ].join('\n')
  assert.equal(planIndex(validPlan).nodes.length, 1, 'plan-core 必须解码合法节点表')
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  assert.deepEqual(validatePlanDocument(validPlan, { roles: new Set(presetRoles(repoRoot)) }).issues, [])
  assert.equal(inspectWrittenArtifact('drt_demo/plan.md', validPlan, '/ws'), null)
  const cyclicPlan = validPlan.replace('| — | — | L0 |', '| W0.1 | — | L0 |')
  assert.ok(validatePlanDocument(cyclicPlan).issues.length > 0)
  assert.match(inspectWrittenArtifact('drt_demo/plan.md', cyclicPlan, '/ws') ?? '', /\[guard:plan-format\]/)
})

// 负例留证 2026-12-26：M1.2a+c — ask_user_question 四条零误伤硬守卫与 Lead 独占 4 类工件（5 红 + 6 绿防误伤矩阵）。
test('M1.2a+c：ask_user_question 四条硬守卫与 Lead 独占 topics/plan/findings（5 红 + 6 绿防误伤）', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-m12-lead', { preset: 'lead' })
    const scout = await h.makeAgent('a-m12-scout', { preset: 'scout', parentAgent: lead })
    const analyst = await h.makeAgent('a-m12-analyst', { preset: 'analyst', parentAgent: lead })
    const worker = await h.makeAgent('a-m12-worker', { preset: 'research-worker', parentAgent: lead })

    // 建唯一单 bundle（standard，尚无 review.md 与 review/readiness.json）
    const singleBundle = join(cwd, 'drt_single')
    mkdirSync(singleBundle, { recursive: true })
    writeFileSync(join(singleBundle, 'question.md'), '## Research Type\nstandard\n')

    const hitl2Options = [{ label: '定稿（按现稿交付）(Recommended)' }, { label: '补研究' }, { label: '改说法' }]
    const hitl1PlanOptions = [{ label: '按计划开跑(Recommended)' }, { label: '修订计划' }, { label: '放弃' }]

    // === 5 组红例 ===
    // 红 1：误传废弃/错误键 wait 或 wait_seconds
    const badWait = await h.runTool('ask_user_question', {
      wait: -1,
      questions: [{ id: 'research_type', header: '研究类型', options: [{ label: '深度' }] }],
    }, lead)
    assert.equal(badWait.isError, true, 'wait 错参必须被拒')
    const badWaitInfo: unknown = badWait.error?.info
    assert.equal(typeof badWaitInfo === 'object' && badWaitInfo !== null ? Reflect.get(badWaitInfo, 'code') : undefined, 'ASK_USER_GUARD_DENIED')
    assert.match(badWait.error?.message ?? '', /timeout/)

    const badWaitSec = await h.runTool('ask_user_question', {
      wait_seconds: 600,
      questions: [{ id: 'q1', header: '确认', options: [{ label: '是' }] }],
    }, lead)
    assert.equal(badWaitSec.isError, true, 'wait_seconds 错参必须被拒')

    // 红 2：HITL2 缺 timeout: -1
    const hitl2NoTimeout = await h.runTool('ask_user_question', {
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(hitl2NoTimeout.isError, true, 'HITL2 缺 timeout:-1 必须被拒')
    assert.match(hitl2NoTimeout.error?.message ?? '', /timeout: -1/)

    // 红 3：hitl1_plan / hitl2_delivery 缺结构化 id
    const planNoId = await h.runTool('ask_user_question', {
      questions: [{ id: 'custom_plan', header: '计划确认', options: hitl1PlanOptions }],
    }, lead)
    assert.equal(planNoId.isError, true, '计划确认卡缺 id=hitl1_plan 必须被拒')
    assert.match(planNoId.error?.message ?? '', /hitl1_plan/)

    const hitl2NoId = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'review_confirm', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(hitl2NoId.isError, true, 'HITL2 缺 id=hitl2_delivery 必须被拒')
    assert.match(hitl2NoId.error?.message ?? '', /hitl2_delivery/)

    // 红 4：非 quick_factual 单 bundle 在 review.md 与 review/readiness.json 两者全缺时发 HITL2
    const hitl2NoReview = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(hitl2NoReview.isError, true, '两者全缺时发 HITL2 必须被拒')
    assert.match(hitl2NoReview.error?.message ?? '', /review\.md.*readiness\.json/)

    // 红 5：非顶层 Lead 写 topics.md / plan.md / plan/** / findings.md / journal.md 必须被拒
    for (const actor of [scout, analyst, worker]) {
      for (const rel of ['topics.md', 'plan.md', 'plan/v1.md', 'findings.md', 'journal.md']) {
        const denied = await h.runTool('write', { file_path: `drt_single/${rel}`, content: '# bad\n' }, actor)
        assert.equal(denied.isError, true, `${actor.id} 不得写 ${rel}`)
        assert.match(denied.error?.message ?? '', /\[guard:artifact-owner\].*lead/)
      }
    }
    assert.equal(h.counts.ask_user_question, 0, '以上全部红例不得进入 ask_user_question 执行体')

    // === 6 组防误伤绿例 ===
    // 绿 1：readiness: FAIL 存在（如 3 轮超界升级 / unverifiable 升级）→ HITL2 必须放行！
    mkdirSync(join(singleBundle, 'review'), { recursive: true })
    writeFileSync(join(singleBundle, 'review.md'), '# Review\nreadiness: FAIL\n')
    writeFileSync(join(singleBundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3, readiness: 'FAIL', conditional: false, round: 3, at: '2026-12-26T00:00:00Z',
      counts: { critical: 1, major: 0, minor: 0, unverified: 1, rechecked_urls: 2 },
    }))
    const failEscalation = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(failEscalation.isError, false, `readiness: FAIL 合法升级绝不得被拦: ${failEscalation.error?.message ?? ''}`)

    // 绿 2：clarification 与 hitl1_intake（含超 200 字题干）放行，合法 hitl1_plan 放行
    const clarif = await h.runTool('ask_user_question', {
      questions: [{ id: 'clarify', header: '确认', question: '长'.repeat(300), options: [{ label: '要' }, { label: '不要' }] }],
    }, lead)
    assert.equal(clarif.isError, false, 'clarification 与 200 字以上题干必须放行')

    const intake = await h.runTool('ask_user_question', {
      questions: [{ id: 'research_type', header: '研究类型', options: [{ label: '标准(Recommended)' }] }],
    }, lead)
    assert.equal(intake.isError, false, 'hitl1_intake 必须放行')

    const validPlanCard = await h.runTool('ask_user_question', {
      questions: [{ id: 'hitl1_plan', header: '计划确认', options: hitl1PlanOptions }],
    }, lead)
    assert.equal(validPlanCard.isError, false, '带 id=hitl1_plan 的计划确认卡必须放行')

    // 绿 3：顶层 Lead 写 topics.md / plan.md / plan/** / findings.md 放行
    for (const rel of ['topics.md', 'plan.md', 'plan/v1.md', 'findings.md']) {
      const okLead = await h.runTool('write', { file_path: `drt_single/${rel}`, content: '# ok\n' }, lead)
      assert.equal(okLead.isError, false, `顶层 Lead 写 ${rel} 必须放行`)
    }

    // 绿 4：analyst/scout/worker 写 evidence/*.md 与 leads.md 放行
    assert.equal((await h.runTool('write', { file_path: 'drt_single/leads.md', content: '## L1\n' }, scout)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_single/leads.md', content: '## L1\n' }, worker)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_single/evidence/e1.md', content: VALID_EVIDENCE }, analyst)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_single/evidence/e2.md', content: VALID_EVIDENCE }, worker)).isError, false)

    // 红 6：多 bundle 但当前会话已写绑定 drt_single，且该 bundle 未审查 → 仍须拒，不再 fail-open。
    const secondBundle = join(cwd, 'drt_second')
    mkdirSync(secondBundle, { recursive: true })
    writeFileSync(join(secondBundle, 'question.md'), '## Research Type\nstandard\n')
    const bindingCallId = ToolCallId('call-m12-write-binding')
    lead.session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: bindingCallId,
      name: 'write',
      arguments: JSON.stringify({ file_path: 'drt_single/topics.md', content: '# Topics\n' }),
    })
    lead.session.append('tool/result', {
      turn: 1,
      step: 1,
      message: createToolResultMessage({
        callId: bindingCallId,
        content: [{ type: 'text', text: 'ok' }],
        isError: false,
      }),
    }, { surfaceOp: 'append' })
    rmSync(join(singleBundle, 'review.md'))
    rmSync(join(singleBundle, 'review'), { recursive: true, force: true })
    const multiBundle = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(multiBundle.isError, true, '多 bundle + 当前会话写绑定仍须检查绑定 bundle 的审查工件')
    assert.match(multiBundle.error?.message ?? '', /review\.md.*readiness\.json/)

    // 绿 5：多 bundle 下，当前会话写绑定的 bundle 已有审查工件 → 放行 HITL2。
    writeFileSync(join(singleBundle, 'review.md'), '# Review\nreadiness: FAIL\n')
    const multiBundleBound = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(multiBundleBound.isError, false, '多 bundle 下写绑定 bundle 有审查工件时必须放行')

    // 绿 6：单 bundle quick_factual 无 review.md / readiness.json → 放行 HITL2
    rmSync(secondBundle, { recursive: true, force: true })
    rmSync(join(singleBundle, 'review.md'))
    writeFileSync(join(singleBundle, 'question.md'), '## Research Type\nquick_factual\n')
    const qfHitl2 = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(qfHitl2.isError, false, 'quick_factual 免审必须放行 HITL2')
  } finally {
    await h.ctx.fiber.dispose()
  }
})

test('M1.2a 多 bundle 且无会话写绑定：HITL2 守卫 fail-closed，不静默放行', () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）' }] }],
  }
  const io = {
    existsSync: (p: string): boolean => p === '/ws/drt_a' || p === '/ws/drt_b' || p.endsWith('/question.md'),
    readTextSync: (p: string): string | null => p.endsWith('/question.md') ? '## Research Type\nstandard\n' : null,
    listDrtBundlesSync: (): readonly string[] => ['drt_a', 'drt_b'],
  }
  assert.match(validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }) ?? '', /多个 drt_\* bundle/)
})

// 负例留证 2026-12-23：BUG-1142 / BUG-1167 / BUG-1168 / BUG-1171 / BUG-1172 — guards 策略与归属边界回归。
test('BUG-1142: guards resolveAgentPreset ignores empty string from composedPreset', () => {
  let guardFn: ((exec: unknown) => unknown) | undefined
  apply({
    get: (n: string) => n === 'agentPresets' ? { composedPreset: () => '' } : undefined,
    tools: {
      guard(fn: (exec: unknown) => unknown) { guardFn = fn; return () => {} },
      intercept() { return () => {} },
    },
    on() { return () => {} },
    effect(fn?: () => void) { fn?.(); return () => {} },
  } as never)
  assert.equal(typeof guardFn, 'function')
  const res: unknown = guardFn?.({
    name: 'write',
    arguments: { path: 'drt_demo/evidence/e1.md', content: 'x' },
    agent: { ctx: {}, session: { header: { cwd: '/ws', agentPreset: 'critic' } } },
  })
  const resInfo: unknown = typeof res === 'object' && res !== null ? Reflect.get(res, 'info') : undefined
  assert.equal(typeof resInfo === 'object' && resInfo !== null ? Reflect.get(resInfo, 'code') : undefined, 'CRITIC_READONLY')
})

test('BUG-1167: validateSandboxEscalationGuard blocks multiedit and str_replace_editor', () => {
  assert.notEqual(validateSandboxEscalationGuard('multiedit', { sandbox_permissions: 'danger-full-access' }), null)
  assert.notEqual(validateSandboxEscalationGuard('str_replace_editor', { sandbox_permissions: 'danger-full-access' }), null)
})

test('BUG-1168: validatePresentGuard rejects same-bundle symlink and preserves lexical firstPresent order', () => {
  const ws = mkdtempSync(join(tmpdir(), 'r7-pres-'))
  try {
    mkdirSync(join(ws, 'drt_demo', 'final'), { recursive: true })
    mkdirSync(join(ws, 'drt_demo', 'review'), { recursive: true })
    writeFileSync(join(ws, 'drt_demo', 'question.md'), '# Q\n## Decisions\n- HITL2: 已定稿\n')
    writeFileSync(join(ws, 'drt_demo', 'review.md'), 'readiness: PASS\n')
    writeFileSync(join(ws, 'drt_demo', 'review', 'readiness.json'), JSON.stringify({
      version: 2, readiness: 'PASS', conditional: false,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }))
    writeFileSync(join(ws, 'drt_demo', 'final', 'readable-v1.md'), '# r\n')
    symlinkSync(join(ws, 'drt_demo', 'final', 'readable-v1.md'), join(ws, 'drt_demo', 'final', 'v1.md'))
    const io = {
      existsSync: (p: string) => existsSync(p),
      readTextSync: (p: string) => readFileSync(p, 'utf8'),
      readdirSync: () => [],
    }
    const res = validatePresentGuard({
      args: { files: [{ path: 'drt_demo/final/v1.md' }, { path: 'drt_demo/final/readable-v1.md' }] },
      cwd: ws, workspaceRoot: ws, io,
    })
    assert.ok(res !== null && /symlink|首位/.test(res))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})

test('BUG-1171: isRepoScaffoldPath does not exempt drt_<slug>/ under docs/content/templates or bundle root docs/*', () => {
  assert.equal(isCriticRestrictedTarget('/ws/docs/content/templates/drt_demo/final/v1.md', '/ws', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('/ws/drt_demo/docs/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('/Users/alice/drt_projects/docs/foo.md', '/Users/alice/drt_projects', '/Users/alice/drt_projects'), false)
})

test('BUG-1172: artifactOwnerRestriction protects nested review/verdicts/*.json and review/claims-*.json', () => {
  assert.notEqual(artifactOwnerRestriction('/ws/drt_demo/review/verdicts/r1.json', '/ws', { isCritic: false, isTopLevelLead: false }, '/ws'), null)
  assert.notEqual(artifactOwnerRestriction('/ws/drt_demo/review/claims-r2.json', '/ws', { isCritic: false, isTopLevelLead: false }, '/ws'), null)
  assert.equal(artifactOwnerRestriction('/ws/drt_demo/review/verdicts/r1.json', '/ws', { isCritic: false, isTopLevelLead: true }, '/ws'), null)
})

// 负例留证 2026-12-27：BUG-1240 — cwd 基名像 bundle 但没有 manifest 时必须回落真实 bundle；会话写绑定优先于 cwd。
// 负例留证 2026-12-27：BUG-1242 — workspaceRoot 锚定后祖先 drt_* 不抢 slug；无根旧调用保持原样。
// 负例留证 2026-12-27：BUG-1243 — seeded/fork 继承前缀里的写不得当成本会话写绑定。
// 负例留证 2026-12-27：BUG-1244 — 空 review.md / {} readiness / 只有 readiness 无 review 都不算审查工件。
// 负例留证 2026-12-27：BUG-1245 — 多 bundle 全 quick_factual 的歧义豁免必须可达。
// 负例留证 2026-12-27：BUG-1246 — 非 bundle 的 review/readiness.json 不再命中纯形状兜底。
// 负例留证 2026-12-27：BUG-1247 — 只信 callId 配对的成功 tool/result 写。
test('BUG-1240, BUG-1241, BUG-1242, BUG-1243, BUG-1244, BUG-1245, BUG-1246, BUG-1247: HITL2 守卫 bundle 身份、内容与写绑定矩阵', () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
  }
  const standard = '## Research Type\nstandard\n'
  const quick = '## Research Type\nquick_factual\n'
  const reviewPass = '# Review\nreadiness: PASS\n'
  const reviewFail = '# Review\nreadiness: FAIL\n'
  const memoryIo = (files: Record<string, string>, bundles: readonly string[]) => ({
    existsSync: (p: string): boolean => Object.hasOwn(files, p),
    readTextSync: (p: string): string | null => files[p] ?? null,
    listDrtBundlesSync: (): readonly string[] => bundles,
  })

  // BUG-1240：cwd 的基名像 bundle，但没有 question.md/run.md；真正 bundle 在下面一层。
  {
    const files: Record<string, string> = {
      '/ws/drt_projects': '',
      '/ws/drt_projects/drt_demo': '',
      '/ws/drt_projects/drt_demo/question.md': standard,
      '/ws/drt_projects/drt_demo/review.md': reviewPass,
    }
    const io = memoryIo(files, ['drt_demo'])
    assert.equal(
      validateAskUserGuard({ args, cwd: '/ws/drt_projects', workspaceRoot: '/ws/drt_projects', io }),
      null,
      'drt_projects 不是 bundle，应回落到含 question.md 的 drt_demo',
    )
    delete files['/ws/drt_projects/drt_demo/review.md']
    assert.match(
      validateAskUserGuard({ args, cwd: '/ws/drt_projects', workspaceRoot: '/ws/drt_projects', io }) ?? '',
      /review\.md/,
      '真 bundle 缺审查工件仍须拒',
    )
  }

  // BUG-1240：会话写绑定必须压过 cwd 的形状推断（cwd 真在另一个已审 bundle 里）。
  {
    const files: Record<string, string> = {
      '/ws/drt_a': '',
      '/ws/drt_a/question.md': standard,
      '/ws/drt_a/review.md': reviewPass,
      '/ws/drt_b': '',
      '/ws/drt_b/question.md': standard,
    }
    const io = memoryIo(files, ['drt_a', 'drt_b'])
    assert.match(
      validateAskUserGuard({ args, cwd: '/ws/drt_a', workspaceRoot: '/ws', io, sessionBundleSlug: 'b' }) ?? '',
      /review\.md/,
      '绑定 b（未审）不得被 cwd 的 drt_a（已审）抢占',
    )
  }

  // BUG-1242：workspaceRoot 锚定后祖先 drt_* 不再抢 slug；无根调用保留旧行为作负控。
  const slugRe = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
  assert.equal(
    extractSlugFromToolArgs(
      'write',
      { file_path: '/Users/alice/drt_projects/drt_demo/topics.md' },
      slugRe,
      { workspaceRoot: '/Users/alice/drt_projects' },
    ),
    'demo',
  )
  assert.equal(
    extractSlugFromToolArgs('write', { file_path: 'drt_demo/topics.md' }, slugRe, { workspaceRoot: '/Users/alice/drt_projects' }),
    'demo',
  )
  assert.equal(
    extractSlugFromToolArgs(
      'write',
      { file_path: 'drt_notes/x.md' },
      slugRe,
      { workspaceRoot: '/Users/alice/drt_projects', isBundle: slug => slug === 'demo' },
    ),
    null,
    'drt_notes 不是 bundle，不得产生写绑定',
  )
  assert.equal(
    extractSlugFromToolArgs('write', { file_path: '/Users/alice/drt_projects/drt_demo/topics.md' }, slugRe),
    'projects',
    '负控：无 workspaceRoot 的旧调用保持原样',
  )

  // BUG-1244：存在性 ≠ 内容；空 review / {} readiness / 只有 readiness 无 review 都不得放行。
  const passDecl = JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-12-26T00:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: 'a'.repeat(64),
    finalRef: 1,
  })
  const baseFiles = { '/ws/drt_a': '', '/ws/drt_a/question.md': standard }
  for (const [label, extra] of [
    ['empty review', { '/ws/drt_a/review.md': '' }],
    ['empty readiness object', { '/ws/drt_a/review.md': reviewPass, '/ws/drt_a/review': '', '/ws/drt_a/review/readiness.json': '{}' }],
    ['valid readiness only', { '/ws/drt_a/review.md': '', '/ws/drt_a/review': '', '/ws/drt_a/review/readiness.json': passDecl }],
    ['review without terminal verdict', { '/ws/drt_a/review.md': '# Review\nLooks fine.\n' }],
  ] as const) {
    const files: Record<string, string> = { ...baseFiles, ...extra }
    const io = memoryIo(files, ['drt_a'])
    assert.notEqual(validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }), null, label)
  }
  {
    const files: Record<string, string> = { ...baseFiles, '/ws/drt_a/review.md': reviewFail }
    const io = memoryIo(files, ['drt_a'])
    assert.equal(
      validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }),
      null,
      '合法 FAIL 升级仍放行',
    )
  }

  // BUG-1245：多 bundle 但每个候选都是 quick_factual → 豁免可达；任一 standard → 仍 fail-closed。
  {
    const files: Record<string, string> = {
      '/ws/drt_a': '',
      '/ws/drt_a/question.md': quick,
      '/ws/drt_b': '',
      '/ws/drt_b/question.md': quick,
    }
    const io = memoryIo(files, ['drt_a', 'drt_b'])
    assert.equal(
      validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }),
      null,
      '全部候选 quick_factual 的 ambiguous 必须放行',
    )
    files['/ws/drt_b/question.md'] = standard
    assert.match(
      validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }) ?? '',
      /多个 drt_\* bundle/,
      'standard 的 ambiguous 仍拒',
    )
  }

  // BUG-1246：非 bundle 的裸 review/readiness.json 不再命中；bundle 内仍命中。
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', '/ws', '/ws'), false)
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', '/ws/drt_demo', '/ws'), true)
  assert.equal(isReadinessDeclarationTarget('../review/readiness.json', '/ws/drt_demo/evidence', '/ws'), true)
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', undefined, '/ws'), true, 'cwd 缺席时保持 fail-closed')
  assert.equal(isCriticRestrictedTarget('review/readiness.json', '/ws', '/ws'), false)

  // BUG-1247：只有 callId 配对到成功 tool/result 的写才改绑定；失败/缺失/未知结果都不算。
  const writeCall = (callId: string, slug: string) => toolCall({
    callId,
    name: 'write',
    arguments: { file_path: `drt_${slug}/topics.md` },
  })
  const okResult = (callId: string) => toolResult({ callId, text: 'ok' })
  const failedResult = (callId: string) => toolResult({ callId, text: 'denied', isError: true })
  const writeEvents = [
    writeCall('c1', 'a'),
    okResult('c1'),
    writeCall('c2', 'b'),
    failedResult('c2'),
    writeCall('c3', 'c'),
  ]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(writeEvents, null), RUN_SLUG, { workspaceRoot: '/ws', isBundle: () => true }),
    'a',
    '被拒的写不改变绑定；缺 result 的写也不得提前生效',
  )
  writeEvents.push(okResult('c3'))
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(writeEvents, null), RUN_SLUG, { workspaceRoot: '/ws', isBundle: () => true }),
    'c',
    '成功写仍更新绑定',
  )
  const unknownOutcome = [
    writeCall('c4', 'd'),
    toolResult({
      callId: 'c4',
      text: 'unknown',
      isError: true,
      error: { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' },
    }),
  ]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(unknownOutcome, null), RUN_SLUG, { workspaceRoot: '/ws', isBundle: () => true }),
    undefined,
    'TOOL_OUTCOME_UNKNOWN 不能当成功写（绑定 fail-closed）',
  )

  // BUG-1243：seeded/fork 的继承前缀不是本会话写；自有写仍绑定。
  const inherited = [
    writeCall('i1', 'a'),
    okResult('i1'),
    { type: 'session/end-seed', data: { inherited: true } },
  ]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(inherited, { isSeeded: true }), RUN_SLUG, {
      workspaceRoot: '/ws',
      isBundle: () => true,
    }),
    undefined,
    '继承前缀里的写不得当成本会话写绑定',
  )
  const ownAfterSeed = [...inherited, writeCall('o1', 'b'), okResult('o1')]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(ownAfterSeed, { isSeeded: true }), RUN_SLUG, {
      workspaceRoot: '/ws',
      isBundle: () => true,
    }),
    'b',
    'end-seed 之后的本会话写仍绑定',
  )
})

// 负例留证 2026-12-27：BUG-1239 —— present 守卫对 pre-contract 历史 v2 PASS 必须断代放行，
// 契约日后 v2 仍拒，v3 哈希失配任何日期都不豁免。
// 负例留证 2026-12-27：BUG-1268 —— readiness v2 legacy 只认交付文件 mtime，created 回拨不再豁免。
// 2026-12-27 修复：legacy 只认交付文件 mtime（deliveryDate），run.md 的 created 不再可回拨。
test('BUG-1239, BUG-1268 present 守卫：v2 历史声明按交付日 mtime 断代，created 回拨不再豁免，v3 失配永不豁免', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-1239-lead', { preset: 'lead' })
    const pre = seedValidBundle(cwd, 'drt_pre')
    writeFileSync(join(pre, 'run.md'), '- schema: 2\n- created: 2026-12-20\n- phase: delivery\n')
    seedClaimCoverage(pre)
    const oldDelivery = new Date('2026-12-20T00:00:00Z')
    utimesSync(join(pre, 'final.md'), oldDelivery, oldDelivery)
    writeFileSync(join(pre, 'review', 'readiness.json'), JSON.stringify({
      version: 2,
      readiness: 'PASS',
      conditional: false,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
    }))
    const preFiles = [
      { path: 'drt_pre/final/readable-v1.md' },
      { path: 'drt_pre/final/v1.md' },
    ]
    const preOk = await h.runTool('present', { files: preFiles }, lead)
    assert.equal(preOk.isError, false, `pre-contract v2 PASS 应放行：${String(preOk.error?.message)}`)

    writeFileSync(join(pre, 'run.md'), '- schema: 2\n- created: 2026-12-20\n- phase: delivery\n')
    const now = new Date()
    utimesSync(join(pre, 'final.md'), now, now)
    const late = await h.runTool('present', { files: preFiles }, lead)
    assert.equal(late.isError, true, 'created 仍写旧日期但交付文件 mtime 在契约日后，v2 PASS 仍须拒')
    assert.match(late.error?.message ?? '', /v2|finalSha256|review_submit_readiness/)

    const v3 = seedValidBundle(cwd, 'drt_v3')
    writeFileSync(join(v3, 'run.md'), '- schema: 2\n- created: 2026-12-20\n- phase: delivery\n')
    seedClaimCoverage(v3)
    writeFileSync(join(v3, 'final', 'v1.md'), `${readFileSync(join(v3, 'final', 'v1.md'), 'utf8')} `)
    const mismatch = await h.runTool('present', {
      files: [
        { path: 'drt_v3/final/readable-v1.md' },
        { path: 'drt_v3/final/v1.md' },
      ],
    }, lead)
    assert.equal(mismatch.isError, true, 'v3 内容哈希失配不得被契约日豁免')
    assert.match(mismatch.error?.message ?? '', /哈希|finalSha256|不一致/)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-27：BUG-1267 — present 必须对 schema:2 非 quick 新契约 run 强制
// critical claim 的结论性 verdict 覆盖；缺 claims 或缺 verdicts 均不得放行。
test('BUG-1267 present 守卫：schema:2 非 quick 缺 claim 表或 verdicts 必须拒绝，补齐后放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-1267-lead', { preset: 'lead' })
    const bundle = seedValidBundle(cwd, 'drt_claim_gate', { withClaimCoverage: false })
    writeFileSync(join(bundle, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    const files = [
      { path: 'drt_claim_gate/final/readable-v1.md' },
      { path: 'drt_claim_gate/final/v1.md' },
    ]

    const missingClaims = await h.runTool('present', { files }, lead)
    assert.equal(missingClaims.isError, true)
    assert.match(missingClaims.error?.message ?? '', /claim-verdict|claims\.json/)

    seedClaimTable(bundle)
    const missingVerdicts = await h.runTool('present', { files }, lead)
    assert.equal(missingVerdicts.isError, true)
    assert.match(missingVerdicts.error?.message ?? '', /verdicts-r1|no-verdicts|claim-verdict/)

    // 删除 run.md 的 schema 不得让已有 v3 的 bundle 退回 legacy 豁免。
    rmSync(join(bundle, 'run.md'))
    const schemaGone = await h.runTool('present', { files }, lead)
    assert.equal(schemaGone.isError, true)
    assert.match(schemaGone.error?.message ?? '', /claim-verdict|verdicts-r1|no-verdicts/)

    seedClaimCoverage(bundle)
    const ok = await h.runTool('present', { files }, lead)
    assert.equal(ok.isError, false, `补齐覆盖后应放行：${String(ok.error?.message)}`)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

test('BUG-1267 protocol.gates claim 策略：light 只要求 claims 表，approved claim_verification=off 不要求 claims', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-1267-policy-lead', { preset: 'lead' })
    const light = seedValidBundle(cwd, 'drt_light', { withClaimCoverage: false })
    writeFileSync(join(light, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    writeFileSync(join(light, 'question.md'), approvedProtocolQuestion())
    seedClaimTable(light)
    writeFileSync(join(light, 'protocol.json'), JSON.stringify(approvedProtocol('light', 'on')))
    const lightRes = await h.runTool('present', {
      files: [{ path: 'drt_light/final/readable-v1.md' }, { path: 'drt_light/final/v1.md' }],
    }, lead)
    assert.equal(lightRes.isError, false, `light 策略只要求 claims 表：${String(lightRes.error?.message)}`)

    const off = seedValidBundle(cwd, 'drt_off', { withClaimCoverage: false })
    writeFileSync(join(off, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    writeFileSync(join(off, 'question.md'), approvedProtocolQuestion())
    writeFileSync(join(off, 'protocol.json'), JSON.stringify(approvedProtocol('report', 'off')))
    const offRes = await h.runTool('present', {
      files: [{ path: 'drt_off/final/readable-v1.md' }, { path: 'drt_off/final/v1.md' }],
    }, lead)
    assert.equal(offRes.isError, false, `claim_verification=off 的 approved protocol 不应被 claim 门误伤：${String(offRes.error?.message)}`)

    const unapproved = seedValidBundle(cwd, 'drt_unapproved', { withClaimCoverage: false })
    writeFileSync(join(unapproved, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    writeFileSync(join(unapproved, 'protocol.json'), JSON.stringify(approvedProtocol('report', 'off')))
    const unapprovedRes = await h.runTool('present', {
      files: [{ path: 'drt_unapproved/final/readable-v1.md' }, { path: 'drt_unapproved/final/v1.md' }],
    }, lead)
    assert.equal(unapprovedRes.isError, true, '无 §Decisions protocol 版本与投影的 off 协议不得豁免')
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-27：BUG-1241 —— 工作区内 symlink bundle 被 listDrtBundlesSync 过滤导致
// 放行/查错 bundle；越界 symlink 必须 fail-closed。修复前两个断言都红。
test('BUG-1241: HITL2 守卫跟随工作区内 symlink bundle，越界 symlink fail-closed', async () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
  }
  const ws = makeWorkspace()
  const data = join(ws, 'data-v2')
  mkdirSync(data, { recursive: true })
  writeFileSync(join(data, 'question.md'), '## Research Type\nstandard\n')
  symlinkSync(data, join(ws, 'drt_demo'))
  const h = await createRuntimeHarness(ws)
  try {
    const lead = await h.makeAgent('a-1241-lead', { preset: 'lead' })
    const onlySymlink = await h.runTool('ask_user_question', args, lead)
    assert.equal(onlySymlink.isError, true, '只有未审 symlink bundle 时不得因 list=[] 放行')
    assert.match(onlySymlink.error?.message ?? '', /review\.md|readiness\.json/)

    seedValidBundle(ws, 'drt_other')
    const bindingCallId = ToolCallId('call-1241-symlink-write')
    lead.session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: bindingCallId,
      name: 'write',
      arguments: JSON.stringify({ file_path: 'drt_demo/topics.md', content: '# Topics\n' }),
    })
    lead.session.append('tool/result', {
      turn: 1,
      step: 1,
      message: createToolResultMessage({
        callId: bindingCallId,
        content: [{ type: 'text', text: 'ok' }],
        isError: false,
      }),
    }, { surfaceOp: 'append' })
    const rejected = await h.runTool('ask_user_question', args, lead)
    assert.equal(rejected.isError, true, '绑定到未审 symlink bundle 时不得回落到已审的 drt_other')
    assert.match(rejected.error?.message ?? '', /review\.md|readiness\.json/)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

test('BUG-1241: 越界 symlink bundle 触发 HITL2 守卫 fail-closed', async () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
  }
  const base = makeWorkspace()
  const ws = join(base, 'ws')
  const outside = join(base, 'outside')
  mkdirSync(ws)
  mkdirSync(outside)
  writeFileSync(join(outside, 'question.md'), '## Research Type\nstandard\n')
  writeFileSync(join(outside, 'review.md'), '# Review\nreadiness: PASS\n')
  symlinkSync(outside, join(ws, 'drt_escape'))
  const h = await createRuntimeHarness(ws)
  try {
    const lead = await h.makeAgent('a-1241-escape-lead', { preset: 'lead' })
    const res = await h.runTool('ask_user_question', args, lead)
    assert.equal(res.isError, true, '越界 symlink 不得被当作可放行的 bundle')
    assert.match(res.error?.message ?? '', /symlink|越界|无法安全/)
  } finally {
    await h.ctx.fiber.dispose()
  }
})
