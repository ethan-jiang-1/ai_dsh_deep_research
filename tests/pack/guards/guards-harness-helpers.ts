// guards-harness-helpers.ts — Shared ToolRuntime harness and bundle seeders for tests/pack/guards/*.spec.ts.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { Session, SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import type { Agent } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { createMessage, ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply, inject, name as guardsPluginName } from '../../../packages/deep-research-pack/src/guards/index.ts'

const dirs: string[] = []

export function cleanupWorkspaces(): void {
  while (dirs.length > 0) {
    const dir = dirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
}

export function makeWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dr-guards-effect-'))
  dirs.push(dir)
  return dir
}

export const VALID_EVIDENCE = [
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

export function seedValidBundle(cwd: string, slug = 'drt_demo', {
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

export function seedClaimTable(bundle: string, finalRef = 1): void {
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

export function seedClaimCoverage(bundle: string, finalRef = 1): void {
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

export function approvedProtocol(critic: 'light' | 'report', claimVerification: 'on' | 'off'): Record<string, unknown> {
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

export function approvedProtocolQuestion(version = 1): string {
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

export async function createRuntimeHarness(cwd: string, options: { workflowTimeoutMs?: number } = {}) {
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
    composedPresetOverride,
    omitSessionPreset = false,
    teamMemberName,
    parentAgent,
    loadedSkill,
    delegationDepth,
  }: {
    preset?: string
    composedPresetOverride?: string
    omitSessionPreset?: boolean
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
    if (composedPresetOverride !== undefined) {
      presetMap.set(agent.ctx, composedPresetOverride)
    } else if (preset !== undefined) {
      presetMap.set(agent.ctx, preset)
    }
    if (!omitSessionPreset && preset !== undefined) {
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
