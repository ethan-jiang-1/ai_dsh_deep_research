import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { afterEach, describe, expect, it } from 'vitest'
import { FakeResearchRunner } from '../../src/fake-runner.ts'
import { ResearchService, sanitizeHostPaths } from '../../src/service.ts'
import { createResearchMcpServer } from '../../src/tools.ts'
import { resolveHitlQuestion, type ReadinessSnapshot } from '../../src/hitl-resolver.ts'
import { inspectBundleState } from '../../src/artifacts.ts'
import { runDoctor } from '../../src/doctor.ts'
import { credentialStatus } from '../../../packages/deep-research-pack/src/doctor/credentials-status.ts'

const dirs: string[] = []
function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  while (dirs.length > 0) {
    const dir = dirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

interface ToolResult {
  readonly isError?: boolean
  readonly content?: ReadonlyArray<{ readonly text?: string }>
  readonly structuredContent?: Readonly<Record<string, unknown>>
}

interface McpHarness {
  readonly callTool: (name: string, args: Record<string, unknown>) => Promise<ToolResult>
  readonly readResource: (uri: string) => Promise<string>
  readonly close: () => Promise<void>
}

async function createHarness(service: ResearchService): Promise<McpHarness> {
  const server = createResearchMcpServer(service)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  let seq = 0
  clientTransport.onmessage = (msg) => {
    const frame = msg as { id?: number; result?: unknown; error?: { code?: number; message?: string } }
    if (frame.id === undefined) return
    const entry = pending.get(frame.id)
    if (entry === undefined) return
    pending.delete(frame.id)
    if (frame.error !== undefined) entry.reject(new Error(`RPC error ${String(frame.error.code)}: ${frame.error.message}`))
    else entry.resolve(frame.result)
  }
  await server.connect(serverTransport)
  await clientTransport.start()
  const rpc = (method: string, params?: Record<string, unknown>): Promise<unknown> => {
    const id = ++seq
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      void clientTransport.send({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) } as never)
    })
  }
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'round8-wave4', version: '1.0.0' } })
  await clientTransport.send({ jsonrpc: '2.0', method: 'notifications/initialized' } as never)
  return {
    callTool: async (name, args) => await rpc('tools/call', { name, arguments: args }) as ToolResult,
    readResource: async (uri) => {
      const res = await rpc('resources/read', { uri }) as { contents?: Array<{ text?: string }> }
      return res.contents?.[0]?.text ?? ''
    },
    close: async () => { await clientTransport.close(); await server.close() },
  }
}

const PASS_READINESS: ReadinessSnapshot = {
  status: 'PASS', verdict: 'pass', runType: 'other', path: null,
  critical: 0, major: 0, minor: 0, unverified: 0, recheckedUrls: 1, summary: 'pass',
  details: { status: 'PASS', verdict: 'pass', conditional: false, counts: null, summary: 'pass' },
}

describe('round8 Wave 4 MCP P1 guards', () => {
  // 负例留证 2026-12-25：BUG-1220 修复前红；回退工具层透传 extras → 本用例红。
  it('BUG-1220: research_answer passes conflicting extras to the service INVALID_ARGUMENT guard', async () => {
    const jobsRoot = tempDir('r8w4-ans-')
    const runner = new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] })
    const service = new ResearchService({ jobsRoot, runner })
    const h = await createHarness(service)
    try {
      const inq = await h.callTool('research_inquire', { topic: 'round8 abort extras' })
      const jobId = typeof inq.structuredContent?.jobId === 'string' ? inq.structuredContent.jobId : ''
      expect(jobId).not.toBe('')
      await service.waitForQuiescent(jobId, 10_000)
      const abort = await h.callTool('research_answer', {
        jobId, action: 'abort', reason: 'probe',
        answers: [{ id: 'scope_region', selected: ['国内市场'] }],
        selected: ['国内市场'], custom: 'ignored constraint',
      })
      expect(abort.isError).toBe(true)
      expect(service.getStatus(jobId).status).toBe('suspended_waiting_caller')

      const inq2 = await h.callTool('research_inquire', { topic: 'round8 use_recommended extras', hitlMode: 'interactive_bridge' })
      const jobId2 = typeof inq2.structuredContent?.jobId === 'string' ? inq2.structuredContent.jobId : ''
      await service.waitForQuiescent(jobId2, 10_000)
      const pending = service.getStatus(jobId2).pendingQuestion
      const rec = await h.callTool('research_answer', {
        jobId: jobId2, action: 'use_recommended', questionId: pending?.questionId,
        selected: ['CRITICAL EXCLUSION'], custom: 'do not ignore me',
      })
      expect(rec.isError).toBe(true)
    } finally {
      await h.close()
      await service.dispose()
    }
  })

  // 负例留证 2026-12-25：BUG-1221 修复前红；回退大空白 final 过滤 → 本用例红。
  it('BUG-1221: a whitespace-only final/v2.md larger than 4096 bytes does not mask final/v1.md', () => {
    const ws = tempDir('r8w4-wsf-')
    mkdirSync(join(ws, 'drt_x', 'final'), { recursive: true })
    writeFileSync(join(ws, 'drt_x', 'question.md'), '# Q\n')
    writeFileSync(join(ws, 'drt_x', 'final', 'v1.md'), '# Valid report\n')
    writeFileSync(join(ws, 'drt_x', 'final', 'v2.md'), ' '.repeat(5000))
    const state = inspectBundleState(ws)
    expect(state.finalFiles.preferred).toBe('final/v1.md')
  })

  // 负例留证 2026-12-25：BUG-1222 修复前红；回退锚点唯一性要求 → 本用例红。
  it('BUG-1222: two anchor-matching finalize/plan options suspend instead of picking the first', () => {
    const hitl2 = resolveHitlQuestion({
      questions: [{ id: 'hitl2_delivery', question: 'Deliver?', options: [
        { label: '定稿（按现稿交付）' },
        { label: '定稿（按现稿交付）并附保留意见' },
      ] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1, readiness: PASS_READINESS,
    })
    expect(hitl2.action).toBe('suspend')
    const plan = resolveHitlQuestion({
      questions: [{ id: 'hitl1_plan', question: 'Plan?', options: [
        { label: '按计划开跑（推荐）' },
        { label: '按计划开跑（保守版）' },
      ] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    })
    expect(plan.action).toBe('suspend')
  })

  // 负例留证 2026-12-25：BUG-1223 修复前红；回退可逆 evidenceId/精确回读 → 本用例红。
  it('BUG-1223: evidence_list ids (double suffix, leading space) read back via both service and resource', async () => {
    const jobsRoot = tempDir('r8w4-evid-')
    const runner = new FakeResearchRunner({ readinessSequence: ['PASS'] })
    const service = new ResearchService({ jobsRoot, runner })
    const h = await createHarness(service)
    try {
      const inq = await h.callTool('research_inquire', { topic: 'round8 evidence id roundtrip' })
      const jobId = typeof inq.structuredContent?.jobId === 'string' ? inq.structuredContent.jobId : ''
      const done = await service.waitForQuiescent(jobId, 10_000)
      const bundleDir = done.report?.bundleDir
      expect(typeof bundleDir).toBe('string')
      if (typeof bundleDir !== 'string') return
      mkdirSync(join(bundleDir, 'evidence'), { recursive: true })
      writeFileSync(join(bundleDir, 'evidence', 'api.md.md'), '# doc about api.md\n')
      writeFileSync(join(bundleDir, 'evidence', ' report space.md'), '# leading space card\n')
      const raw = service.readJobArtifactRaw(jobId, 'evidence_list')
      const parsed = JSON.parse(raw.text) as { items: Array<{ evidenceId: string; resourceUri: string }> }
      expect(parsed.items.map(item => item.evidenceId)).toEqual(expect.arrayContaining(['api.md.md', ' report space.md']))
      for (const item of parsed.items) {
        const card = service.readJobArtifactRaw(jobId, 'evidence', item.evidenceId)
        expect(card.text.length).toBeGreaterThan(0)
        expect(await h.readResource(item.resourceUri)).toBe(card.text)
      }
    } finally {
      await h.close()
      await service.dispose()
    }
  })

  // 负例留证 2026-12-25：BUG-1224 修复前红；回退整段标签否定 → 本用例红。
  it('BUG-1224: negated recommendation labels are never recommended (including mixed default/推荐 tokens)', () => {
    for (const label of ['不推荐（默认项）', 'Not recommended (default)', '默认关闭（不推荐）', 'un-recommended option', 'un recommended option']) {
      const r = resolveHitlQuestion({
        questions: [{ id: 'scope_region', question: 'scope?', options: [{ label }, { label: '其他方案' }] }],
        hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
      })
      const rec = r.action === 'suspend' ? r.recommendedAnswers.flatMap(a => a.selected) : []
      expect(rec, label).not.toContain(label)
    }
    const positive = resolveHitlQuestion({
      questions: [{ id: 'scope_region', question: 'scope?', options: [{ label: '深度调研（推荐）' }, { label: '其他方案' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    })
    expect(positive.action === 'suspend' ? positive.recommendedAnswers.flatMap(a => a.selected) : []).toContain('深度调研（推荐）')
  })

  // 负例留证 2026-12-25：BUG-1225 修复前红；回退冲突词公共过滤 → 本用例红。
  it('BUG-1225: a function-matcher recommendation containing 暂缓/稍后 is not auto-selected', () => {
    const r = resolveHitlQuestion({
      questions: [{
        id: 'research_type', question: 'Research type?',
        options: [{ label: 'comparison（推荐，暂缓确认）' }, { label: 'quick_factual' }],
      }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    })
    const picked = r.action === 'reply' ? r.answers.flatMap(a => a.selected) : []
    expect(picked).not.toContain('comparison（推荐，暂缓确认）')
  })

  // 负例留证 2026-12-25：BUG-1226 修复前红；回退 canonical credentialStatus → 本用例红。
  it('BUG-1226: mcp doctor credentials agrees with canonical credentialStatus (.env layer and invalid files)', async () => {
    const env = { PATH: process.env.PATH ?? '', DSH_BIN: '/nonexistent/dsh-r8-1226' }
    const homeEnv = tempDir('r8w4-cred-env-')
    writeFileSync(join(homeEnv, '.env'), 'DEEPSEEK_API_KEY=sk-test-env-only-1234567890\n')
    const envReport = await runDoctor({ dshHome: homeEnv, env })
    expect(envReport.checks.find(c => c.id === 'credentials')?.ok).toBe(true)
    expect(credentialStatus({ env: { PATH: process.env.PATH ?? '' }, dshHome: homeEnv, cwd: homeEnv }).ok).toBe(true)

    for (const [name, text] of [
      ['version2', 'version: 2\nrefs:\n  DEEPSEEK_API_KEY: sk-test-1234567890\n'],
      ['dup', 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-a\n  DEEPSEEK_API_KEY: sk-b\n'],
      ['records-only', 'version: 1\nrefs:\n  OTHER: x\nrecords:\n  DEEPSEEK_API_KEY: sk-test-1234567890\n'],
    ] as const) {
      const home = tempDir(`r8w4-cred-${name}-`)
      writeFileSync(join(home, '.credentials.yaml'), text)
      chmodSync(join(home, '.credentials.yaml'), 0o600)
      const report = await runDoctor({ dshHome: home, env })
      expect(report.checks.find(c => c.id === 'credentials')?.ok, name).toBe(false)
      expect(credentialStatus({ env: { PATH: process.env.PATH ?? '' }, dshHome: home, cwd: home }).ok, name).toBe(false)
    }
  })

  // 负例留证 2026-12-25：BUG-1227 修复前红；回退 Unicode 边界 → 本用例红。
  it('BUG-1227: sanitizeHostPaths redacts host paths after CJK punctuation/text', () => {
    const hostPath = ['', 'Users', 'alice', 'secret', 'file.txt'].join('/')
    expect(sanitizeHostPaths(`无法读取：${hostPath}`)).toBe('无法读取：<path>')
    expect(sanitizeHostPaths(`错误（${hostPath}）`)).toBe('错误（<path>）')
    expect(sanitizeHostPaths(`失败在${hostPath}中`)).toBe('失败在<path>')
    expect(sanitizeHostPaths('see https://example.com/a/b')).toBe('see https://example.com/a/b')
  })
})
