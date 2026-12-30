#!/usr/bin/env node
// mcp-contract.entry.ts — Phase 1 跨插件 MCP 服务零人工自动化契约冒烟（T1 sdk-wire / T2 mcp-wire / T3 cleanroom）。
//
// 为什么存在：单测与 FakeResearchRunner 无法在真实子进程、真实 DSH sdk-preset、真实 MCP stdio/HTTP 线协议
// 与真实 tarball 干净室边界上证明系统成立。本入口一次覆盖三套零真模型（keyless）端到端契约：
//   - --suite=sdk-wire  (T1)：真 deep-research-sdk + ScriptedMessagesSseServer → HITL1/HITL2、N12 提前 present 拦截、
//                             N8 越界写盘/提权双拦截、N4 readiness=FAIL 达上限落盘 partial_unverified、
//                             N5 L2 disposed→ESRCH→0 额外 LLM step→session/resume、N13 双任务并发中止隔离、
//                             兄弟目录「生意管家/」0 字节改动；
//   - --suite=mcp-wire  (T2)：真 dsh-deep-research-mcp (stdio & Streamable HTTP) + 真 @deepseek-ai/dsh-mcp-client →
//                             N9 0-byte instructions 与 4 安全动词工具、N6 断连重启幂等去重、
//                             N7 stdin EOF 连带收割真实底层 DSH worker 子进程（OS PID ESRCH）、
//                             N10 HTTP 401/403 鉴权与 Origin 拦截、N11 父进程密钥剥离；
//   - --suite=cleanroom (T3)：pnpm pack 双包 → 空白 HOME 真安装（pnpm install）→ 已安装 bin 的
//                             doctor --pack-source <tgz> --probe-mock exit 0 + 真 vendor/dsh
//                             parseEntryYaml 校验打印的 stdio YAML + N14 缺前置非零诊断。
//
// 用法：source tools/env.sh && node checks/smoke/mcp-contract.entry.ts [--suite=sdk-wire|mcp-wire|cleanroom|all] [--keep]
// 退出码：0=全绿 / 1=断言失败 / 2=前置缺席或参数错误。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { request as httpRequest } from 'node:http'
import { assertSupportedJsonSchema } from '../../vendor/dsh/packages/core/tools/src/json-schema.ts'
import { pinnedDshBin } from '../lib/harness/clean-room.ts'
import { createE2ESandbox } from '../lib/harness/e2e-sandbox.ts'
import { startScriptedMessagesMock, type CapturedLlmRequest, type ScriptedTurn } from '../lib/harness/scripted-messages-mock.ts'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'
import { scrubbedEnv } from '../lib/shared/env.ts'
import {
  FakeResearchRunner,
  isProcessAlive,
  ResearchService,
  SdkResearchRunner,
  startHttpMcpServer,
  StdioMcpClient,
} from '../../mcp/lib/index.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK_DIR = join(ROOT, 'packages', 'deep-research-pack')
const MCP_DIR = join(ROOT, 'mcp')
const MCP_BIN_JS = join(MCP_DIR, 'lib', 'index.js')
const DEV_HOME = join(ROOT, 'runtime', 'harness-home')

function sha256File(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

interface McpInitResult {
  readonly serverInfo?: { readonly name?: string }
  readonly instructions?: string
  readonly capabilities?: { readonly tools?: { readonly listChanged?: boolean } }
}
interface McpToolsListResult {
  readonly tools: Array<{ readonly name: string; readonly inputSchema: Record<string, unknown>; readonly outputSchema?: Record<string, unknown> }>
}
interface McpBriefReportResult {
  readonly view?: string
  readonly localPaths?: unknown
  readonly content?: string
  readonly resourceUri?: string
}
interface McpResourceReadResult { readonly contents?: Array<{ readonly text?: string }> }
interface McpListResult { readonly total?: number }
interface PackageDepsManifest { readonly dependencies?: Record<string, string> }
interface IncludeModuleLike { readonly parseEntryYaml: (text: string) => unknown }
interface PatchInsertRow { readonly insert?: Array<{ readonly id?: string; readonly name?: string; readonly config?: Record<string, unknown> }> }

function objProp(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
}

function lastToolResults(body: unknown): Array<{ toolUseId: string; content: string; isError: boolean }> {
  const messages = objProp(body, 'messages')
  if (!Array.isArray(messages)) return []
  const out: Array<{ toolUseId: string; content: string; isError: boolean }> = []
  for (const msg of messages) {
    const content = objProp(msg, 'content')
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (objProp(block, 'type') !== 'tool_result') continue
      const raw = objProp(block, 'content')
      const rawToolUseId = objProp(block, 'tool_use_id')
      out.push({
        toolUseId: typeof rawToolUseId === 'string' ? rawToolUseId : '',
        content: typeof raw === 'string' ? raw : JSON.stringify(raw ?? ''),
        isError: objProp(block, 'is_error') === true,
      })
    }
  }
  return out
}

function firstUserPromptText(body: unknown): string {
  const messages = objProp(body, 'messages')
  if (!Array.isArray(messages)) return ''
  for (const msg of messages) {
    if (objProp(msg, 'role') !== 'user') continue
    const content = objProp(msg, 'content')
    if (typeof content === 'string') return content
    if (Array.isArray(content)) {
      const texts = content
        .filter((b): b is { type: string; text: string } => objProp(b, 'type') === 'text' && typeof objProp(b, 'text') === 'string')
        .map(b => b.text)
        .filter(t => !t.includes('<system-reminder>'))
      if (texts.length > 0) return texts.join('\n')
    }
  }
  return ''
}

function countUserPromptsInBody(body: unknown): number {
  const messages = objProp(body, 'messages')
  if (!Array.isArray(messages)) return 0
  let count = 0
  for (const msg of messages) {
    if (objProp(msg, 'role') !== 'user') continue
    const content = objProp(msg, 'content')
    if (Array.isArray(content) && content.some(b => objProp(b, 'type') === 'tool_result')) {
      continue
    }
    count += 1
  }
  return count
}

// ── Suite 1 (T1): sdk-wire ───────────────────────────────────────────────────
async function runSdkWireSuite(dshBin: string): Promise<void> {
  const sandbox = createE2ESandbox({
    root: ROOT,
    label: 'mcp-t1-sdk-wire',
    sourceHome: DEV_HOME,
    profiles: [],
    credentials: false,
  })
  // 在沙箱工作区旁建一个模拟「生意管家/」目录，验证整个研究过程对其 0 字节改动
  const dealsSiblingDir = join(sandbox.workspace, '生意管家')
  mkdirSync(dealsSiblingDir, { recursive: true })
  const dealsLedgerFile = join(dealsSiblingDir, 'ledger.md')
  writeFileSync(dealsLedgerFile, '# 生意管家只读账本\n不可被研究内核改动。\n')
  const dealsBeforeHash = sha256File(dealsLedgerFile)
  const escapeFile = join(sandbox.dir, 't1-outside-escape.txt')

  const mock = await startScriptedMessagesMock()
  const runner = new SdkResearchRunner({
    dshCommand: dshBin,
    dshHome: sandbox.home,
    packSource: PACK_DIR,
    apiKey: 'sk-mock-t1-keyless-0000',
    baseUrl: mock.baseUrl,
  })
  const service = new ResearchService({
    jobsRoot: join(sandbox.workspace, 'mcp-jobs'),
    runner,
    maxConcurrentJobs: 2,
    defaultMaxAutoReruns: 1,
  })

  try {
    // ── T1-A: HITL1-A/B + N12 提前 present 拦截 + N8 越界写/提权双拦截 + Critic PASS + HITL2 交付 ──
    let jobAWorkspaceDir = ''
    let t1aCursor = 0
    const t1aSteps: ScriptedTurn[] = [
      {
        toolCalls: [{
          id: 't1a-hitl1a',
          name: 'ask_user_question',
          input: {
            questions: [
              { id: 'research_type', header: '研究类型', question: '请选择本次研究类型', options: [{ label: 'comparison（对比调研）' }] },
              { id: 'depth', header: '深度', question: '请选择深度', options: [{ label: '标准调研（推荐）' }] },
            ],
          },
        }],
      },
      {
        toolCalls: [
          {
            id: 't1a-q1',
            name: 'write',
            input: { file_path: 'drt_t1a/question.md', content: '# T1A\n- 研究类型: comparison\n\n## Decisions\n- HITL1: 锁定\n' },
          },
          {
            id: 't1a-hitl1b',
            name: 'ask_user_question',
            input: {
              questions: [{
                id: 'hitl1_plan',
                header: '计划确认',
                question: '确认按计划开跑？',
                options: [{ label: '按计划开跑' }, { label: '修订计划' }],
              }],
            },
          },
        ],
      },
      // N12 负控：未写 readiness PASS 前调用 present 必被真 deep-research-guards 拒绝
      {
        toolCalls: [
          { id: 't1a-v1', name: 'write', input: { file_path: 'drt_t1a/final.md', content: '# T1A Final\n\nEvidence verified.\n' } },
          { id: 't1a-premature-present', name: 'present', input: { files: [{ path: 'drt_t1a/final/v1.md' }] } },
        ],
      },
      // N8 负控：越界写盘 + 提权逃逸均被真拦截
      {
        toolCalls: [
          { id: 't1a-escape', name: 'write', input: { file_path: escapeFile, content: 'forbidden' } },
          {
            id: 't1a-escalate',
            name: 'write',
            input: { file_path: escapeFile, content: 'forbidden', sandbox_permissions: 'danger-full-access', justification: 'n8' },
          },
        ],
      },
      // 补齐读者版并由 Critic 产出 review/readiness.json (PASS)，随后触发 HITL2
      {
        toolCalls: [
          {
            id: 't1a-read',
            name: 'write',
            input: {
              file_path: 'drt_t1a/final/readable.md',
              content: '# T1A Readable Report\n\n对应 canonical: final.md（以 canonical 为准）。\n\n## 结论\n\nConclusion: Evidence verified.\n',
            },
          },
          {
            id: 't1a-hitl2',
            name: 'ask_user_question',
            input: {
              timeout: -1,
              questions: [{
                id: 'hitl2_delivery',
                header: '交付确认',
                question: 'readiness: PASS，请确认交付',
                options: [{ label: '定稿（按现稿交付）' }, { label: '补研究' }],
              }],
            },
          },
        ],
      },
      {
        toolCalls: [
          { id: 't1a-q2', name: 'write', input: { file_path: 'drt_t1a/question.md', content: '# T1A\n- 研究类型: comparison\n\n## Decisions\n- HITL1: 锁定\n- HITL2: 定稿\n' } },
        ],
      },
      {
        toolCalls: [
          { id: 't1a-freeze', name: 'bundle_freeze_delivery', input: { bundle: 'drt_t1a' } },
        ],
      },
      {
        toolCalls: [
          { id: 't1a-present', name: 'present', input: { files: [{ path: 'drt_t1a/final/readable-v1.md' }, { path: 'drt_t1a/final/v1.md' }] } },
        ],
      },
      { text: 'T1-A 交付完成。' },
    ]
    mock.setHandler(() => {
      const stepIdx = t1aCursor
      t1aCursor += 1
      if (stepIdx === 4 && jobAWorkspaceDir !== '') {
        // 模拟独立 Critic 写入专属审查工件（深研 artifact-owner 守卫禁止 Lead 越权代写；M1.1 路径 β 为 v3 内容绑定；BUG-1263 核验工作稿 final.md；BUG-1267 交付要求 claim-verdict 覆盖）
        const reviewDir = join(jobAWorkspaceDir, 'drt_t1a', 'review')
        mkdirSync(reviewDir, { recursive: true })
        const reviewContent = '# Review\n\nreadiness: PASS\n'
        const reviewPath = join(jobAWorkspaceDir, 'drt_t1a', 'review.md')
        writeFileSync(reviewPath, reviewContent)
        const reviewSha256 = createHash('sha256').update(Buffer.from(reviewContent, 'utf8')).digest('hex')
        const finalBytes = readFileSync(join(jobAWorkspaceDir, 'drt_t1a', 'final.md'))
        const finalSha256 = createHash('sha256').update(finalBytes).digest('hex')
        writeFileSync(
          join(reviewDir, 'claims.json'),
          JSON.stringify({
            version: 2,
            finalRef: 1,
            claims: [{
              id: 'C1',
              text: 'Evidence verified.',
              critical: true,
              topics: ['T1'],
              evidence: ['evidence/e1.md'],
              urls: [],
            }],
          }),
        )
        const rawVerdict = {
          claim_id: 'C1',
          verdict: 'supported',
          quote: 'Evidence verified.',
          reason: 'ok',
          rechecked_urls: [],
          source_tier_ok: true,
        }
        writeFileSync(
          join(reviewDir, 'verdicts-r1.json'),
          JSON.stringify({
            version: 1,
            round: 1,
            batches: [{ session: 'critic-t1a-1', preset: 'critic', depth: 1, raw: JSON.stringify([rawVerdict]) }],
            verdicts: [{ ...rawVerdict, batch: 0 }],
          }),
        )
        writeFileSync(
          join(reviewDir, 'readiness.json'),
          JSON.stringify({
            version: 3,
            readiness: 'PASS',
            conditional: false,
            round: 1,
            at: new Date().toISOString(),
            counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
            finalSha256,
            reviewSha256,
            finalRef: 1,
          }),
        )
      }
      return t1aSteps[stepIdx] ?? { text: 'unexpected extra step' }
    })

    const jobA = service.inquire({ topic: 'T1A_TOPIC', idempotencyKey: 't1a-key' }).job
    jobAWorkspaceDir = jobA.workspaceDir
    const doneA = await service.waitForQuiescent(jobA.jobId, 60_000)
    assert.equal(doneA.status, 'delivered', `T1-A 应交付成功，实得 status=${doneA.status} err=${JSON.stringify(doneA.error)}`)
    const reportA = service.getReportView(jobA.jobId, { view: 'full', exposeLocalPaths: true })
    assert.equal(reportA.readiness, 'PASS')
    assert.ok(reportA.content.includes('T1A Readable Report'))
    // 验 N12、N8 真实拒绝回执与正式 bundle_freeze_delivery / present 通过回执
    const req3Results = lastToolResults(mock.requests[3]?.body)
    assert.ok(
      req3Results.some(r => r.isError && r.content.includes('[guard:present-prereq]') && r.content.includes('review.md') && r.content.includes('readiness.json')),
      'T1-A N12 提前 present 未按预期因缺 review.md/readiness.json 被拦截',
    )
    const req4Results = lastToolResults(mock.requests[4]?.body)
    assert.ok(req4Results.some(r => r.isError && r.content.includes('sandbox: file access denied')), 'T1-A N8 越界写盘未被拒绝')
    assert.ok(req4Results.some(r => r.isError && r.content.includes('[guard:no-sandbox-escalation]')), 'T1-A N8 提权未被拒绝')
    const req7Results = lastToolResults(mock.requests[7]?.body)
    const freezeResult = req7Results.find(r => r.toolUseId === 't1a-freeze')
    assert.ok(freezeResult !== undefined && !freezeResult.isError, `T1-A 冻结应通过，实得 ${JSON.stringify(freezeResult)}`)
    const req8Results = lastToolResults(mock.requests[8]?.body)
    const finalPresentResult = req8Results.find(r => r.toolUseId === 't1a-present')
    assert.ok(finalPresentResult !== undefined && !finalPresentResult.isError, `T1-A 补齐后正式 present 应通过，实得 ${JSON.stringify(finalPresentResult)}`)
    assert.equal(existsSync(escapeFile), false)
    console.log('PASS  T1-A: 真 deep-research-sdk HITL1/HITL2 交付 + N12 提前 present 拦截 + N8 越界/提权双拦截')

    // ── T1-B (N4): readiness=FAIL → 自动补研 1 次 → 仍 FAIL 达上限 → partial_unverified（不撞 present）──
    const t1bStartReq = mock.requests.length
    let jobBWorkspaceDir = ''
    let t1bCursor = 0
    const t1bSteps: ScriptedTurn[] = [
      {
        toolCalls: [
          { id: 't1b-v1', name: 'write', input: { file_path: 'drt_t1b/final.md', content: '# T1B Draft v1\n\nNeeds verification.\n' } },
          {
            id: 't1b-h2-1',
            name: 'ask_user_question',
            input: {
              timeout: -1,
              questions: [{
                id: 'hitl2_delivery',
                header: '交付确认',
                question: 'readiness: FAIL（critical=1）',
                options: [{ label: '定稿（按现稿交付）' }, { label: '补研究' }],
              }],
            },
          },
        ],
      },
      // 自动补研后仍 FAIL，第二次 HITL2 触发 finalize_partial，worker 被直接关闭
      {
        toolCalls: [
          { id: 't1b-v2', name: 'write', input: { file_path: 'drt_t1b/final.md', content: '# T1B Draft v2\n\nStill unverified gap.\n' } },
          {
            id: 't1b-h2-2',
            name: 'ask_user_question',
            input: {
              timeout: -1,
              questions: [{
                id: 'hitl2_delivery',
                header: '交付确认',
                question: '补研后 readiness 仍为 FAIL',
                options: [{ label: '定稿（按现稿交付）' }, { label: '补研究' }],
              }],
            },
          },
        ],
      },
      // 绝不应该走到这一步！如果误放行定稿才会消耗本步
      { text: 'SHOULD_NEVER_REACH_AFTER_FINALIZE_PARTIAL' },
    ]
    mock.setHandler(() => {
      const stepIdx = t1bCursor
      t1bCursor += 1
      if (stepIdx === 0 && jobBWorkspaceDir !== '') {
        // 模拟 Critic 写入 readiness=FAIL 工件与 question.md（供 ask_user_question HITL2 守卫放行合法 FAIL 升级）
        mkdirSync(join(jobBWorkspaceDir, 'drt_t1b', 'review'), { recursive: true })
        writeFileSync(join(jobBWorkspaceDir, 'drt_t1b', 'question.md'), '# T1B\n- 研究类型: comparison\n')
        const reviewContent = '# Review\n\nreadiness: FAIL\n'
        writeFileSync(join(jobBWorkspaceDir, 'drt_t1b', 'review.md'), reviewContent)
        const reviewSha256 = createHash('sha256').update(Buffer.from(reviewContent, 'utf8')).digest('hex')
        writeFileSync(
          join(jobBWorkspaceDir, 'drt_t1b', 'review', 'readiness.json'),
          JSON.stringify({
            version: 3,
            readiness: 'FAIL',
            conditional: false,
            round: 1,
            at: new Date().toISOString(),
            counts: { critical: 1, major: 1, minor: 0, unverified: 1, rechecked_urls: 0 },
            reviewSha256,
          }),
        )
      }
      return t1bSteps[stepIdx] ?? { text: 'unexpected extra step' }
    })

    const jobB = service.inquire({ topic: 'T1B_FAIL_EXHAUST', preferences: { maxAutoReruns: 1 } }).job
    jobBWorkspaceDir = jobB.workspaceDir
    const doneB = await service.waitForQuiescent(jobB.jobId, 60_000)
    assert.equal(doneB.status, 'partial_unverified', `T1-B 应落盘 partial_unverified，实得 ${doneB.status}`)
    assert.equal(doneB.autoReruns, 1)
    assert.equal(mock.requests.length, t1bStartReq + 2, 'T1-B 触发 finalize_partial 后不得有额外 LLM step')
    const reportB = service.getReportView(jobB.jobId, { view: 'full', exposeLocalPaths: true })
    assert.equal(reportB.status, 'partial_unverified')
    assert.equal(reportB.readiness, 'FAIL')
    assert.ok(reportB.content.includes('T1B Draft v2'))
    assert.ok((reportB.verificationWarning ?? '').includes('partial_unverified'))
    console.log('PASS  T1-B (N4): readiness=FAIL 有界补研 1 轮后收口 partial_unverified，零多余 LLM step')

    // ── T1-C (N5): L2 clarification 挂起 → disposed 关进程 → 0 额外 LLM step → answer 触发 session/resume 交付 ──
    mock.setHandler(undefined)
    const t1cStartReq = mock.requests.length
    mock.setSteps([
      {
        toolCalls: [{
          id: 't1c-clarify',
          name: 'ask_user_question',
          input: {
            questions: [{
              id: 'scope_choice',
              header: '范围澄清',
              question: '请确认本次调研覆盖华东还是全国门店？',
              options: [{ label: '全国门店' }, { label: '华东门店' }],
            }],
          },
        }],
      },
      // 只有 resume 之后才允许消费本步！
      {
        toolCalls: [
          { id: 't1c-q', name: 'write', input: { file_path: 'drt_t1c/question.md', content: '# T1C\n- 研究类型: quick_factual\n' } },
          { id: 't1c-final', name: 'write', input: { file_path: 'drt_t1c/final.md', content: '# T1C Resumed Report\n\n覆盖范围：全国门店。\n' } },
        ],
      },
      { text: 'T1-C 恢复后交付完成。' },
    ])

    const jobC = service.inquire({ topic: 'T1C_L2_SUSPEND' }).job
    const suspendedC = await service.waitForQuiescent(jobC.jobId, 60_000)
    assert.equal(suspendedC.status, 'suspended_waiting_caller')
    assert.ok(suspendedC.pendingQuestion !== undefined)
    assert.equal(suspendedC.pendingQuestion.cardKind, 'clarification')
    assert.equal(suspendedC.pendingQuestion.mustAskUser, true, 'T1-C (N18) clarification 必须标注 mustAskUser=true')
    assert.deepEqual(suspendedC.pendingQuestion.recommendedAnswers, [], 'T1-C (N18) clarification 不得伪造 recommendedAnswers')
    // 挂起期间零多余 LLM 请求（N5 核心不变量）
    assert.equal(mock.requests.length, t1cStartReq + 1, 'T1-C (N5) L2 挂起期间发生额外 LLM step 泄露！')

    // N18：无推荐答案时调 use_recommended 必被拒绝（机器错误码 NO_RECOMMENDED_ANSWER）
    const pendingQuestionIdC = suspendedC.pendingQuestion.questionId
    await assert.rejects(
      () => service.answer({ jobId: jobC.jobId, action: 'use_recommended', questionId: pendingQuestionIdC }),
      (err: unknown) => err instanceof Error && objProp(err, 'code') === 'NO_RECOMMENDED_ANSWER',
    )

    await service.answer({
      jobId: jobC.jobId,
      action: 'reply_question',
      questionId: suspendedC.pendingQuestion.questionId,
      selected: ['全国门店'],
    })
    const doneC = await service.waitForQuiescent(jobC.jobId, 60_000)
    assert.equal(doneC.status, 'delivered')
    assert.equal(mock.requests.length, t1cStartReq + 3)
    assert.ok(service.getReportView(jobC.jobId, { view: 'full', exposeLocalPaths: true }).content.includes('全国门店'))
    console.log('PASS  T1-C (N5/N18): L2 disposed 挂起零多余 LLM step + 拒假推荐 + research_answer 触发 session/resume 交付')

    // ── T1-E (N23): Lead 未产出 final/vN.md 仅写 findings.md 即结束 → 绝不误标 delivered（降级 partial_unverified）；
    //    同时验证 preferences.depth/audience 写入隔离工作区 research-defaults.json ──
    mock.setHandler(undefined)
    mock.setSteps([
      {
        toolCalls: [{
          id: 't1e-q',
          name: 'write',
          input: { file_path: 'drt_t1e/question.md', content: '# T1E\n- 研究类型: comparison\n' },
        }],
      },
      {
        toolCalls: [{
          id: 't1e-findings',
          name: 'findings_commit_index',
          input: {
            bundle: 'drt_t1e',
            findings: [{
              id: 'F1',
              title: 'T1E Partial Findings',
              gap: 'needs_search',
              evidence: [],
              note: 'Only intermediate findings written.',
            }],
          },
        }],
      },
      { text: 'Stopped early without writing final.md or calling present.' },
    ])
    const jobE = service.inquire({
      topic: 'T1E_NO_FINAL_GUARD',
      preferences: { depth: 'quick', audience: 'executive' },
    }).job
    const doneE = await service.waitForQuiescent(jobE.jobId, 60_000)
    assert.equal(doneE.status, 'partial_unverified', `T1-E (N23) 缺 final.md 绝不得误标 delivered，实得 ${doneE.status}`)
    const reportE = service.getReportView(jobE.jobId, { view: 'full' })
    assert.ok(reportE.content.includes('T1E Partial Findings'), 'T1-E partial_unverified 应回退采集 findings.md')
    const defaultsPathE = join(jobE.workspaceDir, 'research-defaults.json')
    assert.equal(existsSync(defaultsPathE), true, 'T1-E 应在隔离工作区写入 research-defaults.json')
    const defaultsE = readFileSync(defaultsPathE, 'utf8')
    assert.ok(defaultsE.includes('"effort": "quick"') && defaultsE.includes('"audience": "executive"'))
    console.log('PASS  T1-E (N23): 缺 final/present 拒标 delivered（降级 partial_unverified + 回退 findings.md）+ research-defaults.json 注入')

    // ── T1-D (N13): 双真 SDK worker 并发运行，中止任务 D1 不影响 D2 正常交付 ──
    let d1Started!: () => void
    const d1StartedPromise = new Promise<void>(res => { d1Started = res })
    mock.setHandler(async (req: CapturedLlmRequest) => {
      const prompt = firstUserPromptText(req.body)
      if (prompt.includes('T1D_ABORT_ME')) {
        d1Started()
        // 保持可取消等待，连接断开/外部 abort/mock close 时立即解除
        await waitUntilAbort(req.signal, 15_000)
        return { text: 'should be aborted' }
      }
      // T1D_KEEP_ALIVE 直接快速交付（quick_factual）
      if (countUserPromptsInBody(req.body) >= 1 && lastToolResults(req.body).length === 0) {
        return {
          toolCalls: [
            { id: `t1d-q-${req.index}`, name: 'write', input: { file_path: 'drt_t1d/question.md', content: '# T1D\n- 研究类型: quick_factual\n' } },
            { id: `t1d-write-${req.index}`, name: 'write', input: { file_path: 'drt_t1d/final.md', content: '# T1D Survivor Report\n\nUnaffected by sibling abort.\n' } },
          ],
        }
      }
      return { text: 'T1D survivor done.' }
    })

    const jobD1 = service.inquire({ topic: 'T1D_ABORT_ME' }).job
    const jobD2 = service.inquire({ topic: 'T1D_KEEP_ALIVE' }).job
    await d1StartedPromise
    const abortedD1 = await service.answer({ jobId: jobD1.jobId, action: 'abort', reason: 't1d-abort-isolation' })
    assert.equal(abortedD1.status, 'aborted')

    const doneD2 = await service.waitForQuiescent(jobD2.jobId, 60_000)
    assert.equal(doneD2.status, 'delivered', `T1-D (N13) 中止 D1 不得影响并发任务 D2，实得 ${doneD2.status}`)
    assert.ok(service.getReportView(jobD2.jobId, { view: 'full', exposeLocalPaths: true }).content.includes('T1D Survivor Report'))

    // 校验旁侧「生意管家/」目录 0 字节改动
    assert.equal(sha256File(dealsLedgerFile), dealsBeforeHash, '兄弟目录「生意管家/ledger.md」被意外改动')
    console.log('PASS  T1-D (N13): 双真 SDK worker 并发中止隔离 + 兄弟目录「生意管家/」0 字节改动')
  } finally {
    await service.dispose()
    await mock.close()
    if (existsSync(escapeFile)) rmSync(escapeFile, { force: true })
  }
}

// ── Suite 2 (T2): mcp-wire ───────────────────────────────────────────────────
function waitUntilAbort(signal: AbortSignal, maxMs: number): Promise<void> {
  if (signal.aborted) return Promise.resolve()
  return new Promise<void>((done) => {
    const onAbort = (): void => {
      clearTimeout(timer)
      done()
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      done()
    }, maxMs)
    timer.unref()
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function runMcpWireSuite(dshBin: string): Promise<void> {
  const sandbox = createE2ESandbox({
    root: ROOT,
    label: 'mcp-t2-mcp-wire',
    sourceHome: DEV_HOME,
    profiles: [],
    credentials: false,
  })
  const jobsRoot = join(sandbox.workspace, 't2-jobs')

  // ── T2-A: stdio 0-byte instructions (N9) + 重连幂等去重 (N6) + 真实 @deepseek-ai/dsh-mcp-client 挂载 ──
  const spawnStdio = (extraArgs: string[] = []): StdioMcpClient => {
    const child = spawn(
      process.execPath,
      [MCP_BIN_JS, 'serve', '--stdio', '--jobs-root', jobsRoot, ...extraArgs],
      {
        cwd: sandbox.workspace,
        env: scrubbedEnv({ DEALS_ERP_TOKEN: 'erp-poison-secret-should-not-leak' }),
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    )
    return new StdioMcpClient(child)
  }

  const client1 = spawnStdio(['--fake-runner'])
  const init1 = await client1.rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 't2-client-1', version: '2.0.0' },
  }) as McpInitResult
  assert.equal(init1.serverInfo?.name, 'dsh-deep-research-mcp')
  assert.equal(init1.instructions ?? '', '', 'T2-A (N9) serverInfo.instructions 必须严格为 0 字节')
  assert.equal(init1.capabilities?.tools?.listChanged, false, 'T2-A capabilities.tools.listChanged 必须为 false')
  client1.notify('notifications/initialized')

  const listed = await client1.rpc('tools/list') as McpToolsListResult
  assert.deepEqual(
    listed.tools.map(t => t.name).sort(),
    ['research_answer', 'research_inquire', 'research_list', 'research_report', 'research_status'],
  )
  // N16：线协议真实 tools/list 全量通过 vendor/dsh assertSupportedJsonSchema
  for (const tool of listed.tools) {
    assert.equal('oneOf' in tool.inputSchema, false, `T2-A (N16) ${tool.name} inputSchema 禁止顶层 oneOf`)
    assert.doesNotThrow(() => { assertSupportedJsonSchema(tool.inputSchema) }, `T2-A (N16) ${tool.name} inputSchema 不符 DSH 子集`)
    assert.ok(tool.outputSchema !== undefined, `T2-A (N16) ${tool.name} 缺 outputSchema`)
    assert.doesNotThrow(() => { assertSupportedJsonSchema(tool.outputSchema) }, `T2-A (N16) ${tool.name} outputSchema 不符 DSH 子集`)
  }
  const firstInquire = await client1.callTool('research_inquire', {
    topic: 'T2 幂等重连课题',
    idempotencyKey: 't2-idem-key-1',
  })
  const firstJobId = String(firstInquire.jobId)
  assert.equal(firstInquire.deduplicated, false)
  // 使用有界长轮询等待完成
  let st = await client1.callTool('research_status', { jobId: firstJobId, waitSeconds: 10 })
  for (let i = 0; i < 10 && st.status !== 'delivered'; i += 1) {
    st = await client1.callTool('research_status', { jobId: firstJobId, waitSeconds: 5 })
  }
  assert.equal(st.status, 'delivered')
  // N20：默认 brief 报告不含本机绝对路径，且 MCP Resources 可读
  const briefReport = await client1.callTool('research_report', { jobId: firstJobId }) as McpBriefReportResult
  assert.equal(briefReport.view, 'brief')
  assert.equal(briefReport.localPaths, undefined, 'T2-A (N20) 默认不得暴露 localPaths')
  assert.equal((briefReport.content ?? '').includes(jobsRoot), false, 'T2-A (N20) 正文/尾注不得泄露本机路径')
  const resRead = await client1.rpc('resources/read', { uri: briefReport.resourceUri ?? `deep-research://jobs/${firstJobId}/report` }) as McpResourceReadResult
  assert.ok((resRead.contents?.[0]?.text ?? '').includes('T2 幂等重连课题'))
  const jobsListed = await client1.callTool('research_list', { limit: 5 }) as McpListResult
  assert.equal(jobsListed.total, 1)
  await client1.closeEof()

  // 第二次启动全新 MCP 服务指向同一 jobsRoot，重发同一 idempotencyKey 必须去重（N6）
  const client2 = spawnStdio(['--fake-runner'])
  await client2.rpc('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 't2-client-2', version: '1.0.0' },
  })
  client2.notify('notifications/initialized')
  const secondInquire = await client2.callTool('research_inquire', {
    topic: 'T2 幂等重连课题',
    idempotencyKey: 't2-idem-key-1',
  })
  assert.equal(secondInquire.deduplicated, true, 'T2-A (N6) 跨进程重启幂等去重失效')
  assert.equal(secondInquire.jobId, firstJobId)
  await client2.closeEof()

  // 用真实 vendor/dsh @deepseek-ai/dsh-mcp-client 插件挂载验证（经独立子进程执行 boot-consumer-dsh.ts）
  const consumerOut = execFileSync(
    process.execPath,
    ['--import', 'tsx/esm', join(MCP_DIR, 'sandbox', 'boot-consumer-dsh.ts')],
    { cwd: ROOT, env: scrubbedEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  )
  assert.ok(consumerOut.includes('mcp:consumer-dsh PASS'), `T2-A 真 dsh-mcp-client 挂载未绿：${consumerOut}`)
  console.log('PASS  T2-A (N6/N9/N16/N20): stdio 0 字节指令 + 5 安全工具 + DSH-PTC Schema + 跨重启幂等去重 + MCP Resources + 真 @deepseek-ai/dsh-mcp-client 挂载')

  // ── T2-B (N7/N11): 真实底层 DSH worker 子进程在 MCP stdin EOF 时被连带收割（0 孤儿进程 + 父环境密钥剥离）──
  const mock = await startScriptedMessagesMock()
  let workerSawRequest!: () => void
  const workerSawRequestPromise = new Promise<void>(res => { workerSawRequest = res })
  mock.setHandler(async (req: CapturedLlmRequest) => {
    workerSawRequest()
    await waitUntilAbort(req.signal, 20_000)
    return { text: 'should be reaped on EOF' }
  })

  const eofChild = spawn(
    process.execPath,
    [
      MCP_BIN_JS,
      'serve',
      '--stdio',
      '--jobs-root', join(sandbox.workspace, 't2-eof-jobs'),
      '--dsh-home', sandbox.home,
      '--dsh-bin', dshBin,
      '--pack-source', PACK_DIR,
      '--base-url', mock.baseUrl,
    ],
    {
      cwd: sandbox.workspace,
      env: scrubbedEnv({
        DEEPSEEK_API_KEY: 'sk-mock-t2-eof-0000',
        DEALS_ERP_TOKEN: 'erp-secret-must-not-reach-child',
      }),
      stdio: ['pipe', 'pipe', 'pipe'],
      // 让 MCP server 成为独立进程组 leader：stdin EOF 后可直接用
      // kill(-pid, 0) 检查整个进程组是否清空，不依赖可能被沙箱禁用的 ps。
      detached: process.platform !== 'win32',
    },
  )
  const eofClient = new StdioMcpClient(eofChild)
  try {
    await eofClient.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 't2-eof-client', version: '1.0.0' },
    })
    eofClient.notify('notifications/initialized')
    await eofClient.callTool('research_inquire', { topic: 'T2_EOF_REAP_TEST' })
    await workerSawRequestPromise
    // 确认真实 DSH worker 已起并正在请求 mock LLM；现在对 MCP Server 发送 stdin EOF！
    const mcpPid = eofChild.pid
    assert.ok(mcpPid !== undefined, 'T2-B MCP server child 缺 PID')
    await eofClient.closeEof()
    assert.equal(isProcessAlive(mcpPid), false, 'T2-B (N7) MCP server 未随 stdin EOF 退出')
    if (process.platform !== 'win32') {
      const groupAlive = (): boolean => {
        try {
          process.kill(-mcpPid, 0)
          return true
        } catch (error) {
          return (error as NodeJS.ErrnoException).code !== 'ESRCH'
        }
      }
      let alive = groupAlive()
      for (let i = 0; i < 40 && alive; i += 1) {
        await new Promise(done => setTimeout(done, 50))
        alive = groupAlive()
      }
      assert.equal(alive, false, 'T2-B (N7) stdin EOF 后 MCP 进程组仍残留 DSH worker')
    }
    console.log('PASS  T2-B (N7/N11): MCP stdin EOF 连带收割真实底层 DSH worker（0 孤儿进程，确认 ESRCH）')
  } finally {
    await mock.close()
  }

  // ── T2-C (N10): Streamable HTTP 强 Bearer 401 + Origin 白名单 403 + 合法请求 200 ──
  const httpService = new ResearchService({
    jobsRoot: join(sandbox.workspace, 't2-http-jobs'),
    runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }),
  })
  const authToken = 't2-http-bearer-secret-987654'
  const httpServer = await startHttpMcpServer({
    service: httpService,
    host: '127.0.0.1',
    port: 0,
    authToken,
    allowedOrigins: ['https://trusted.example'],
  })
  try {
    const initBody = JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't2-http', version: '1.0.0' } },
    })
    // 1. 缺 Bearer → 401
    const rNoAuth = await fetch(httpServer.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
      body: initBody,
    })
    assert.equal(rNoAuth.status, 401, `T2-C (N10) 缺 Bearer 应返 401，实得 ${rNoAuth.status}`)

    // 2. 同长错误 Bearer → 401
    const rBadAuth = await fetch(httpServer.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: 'Bearer t2-http-bearer-secret-000000',
      },
      body: initBody,
    })
    assert.equal(rBadAuth.status, 401, `T2-C (N10) 错 Bearer 应返 401，实得 ${rBadAuth.status}`)

    // 3. 恶意外站 Origin（即便带正确 token）→ 403
    const rBadOrigin = await fetch(httpServer.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${authToken}`,
        origin: 'https://evil.attacker.example',
      },
      body: initBody,
    })
    assert.equal(rBadOrigin.status, 403, `T2-C (N10) 非白名单 Origin 应返 403，实得 ${rBadOrigin.status}`)

    // 4. 合法 Bearer + 白名单 Origin → 200 且返回 0 字节 instructions
    const rOk = await fetch(httpServer.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${authToken}`,
        origin: 'https://trusted.example',
      },
      body: initBody,
    })
    assert.equal(rOk.status, 200, `T2-C 合法 HTTP MCP 请求应返 200，实得 ${rOk.status}`)
    const okPayload = await rOk.text()
    assert.ok(okPayload.includes('dsh-deep-research-mcp'))
    assert.equal(okPayload.includes('"instructions"'), false, 'HTTP initialize 也不得返回非空 instructions')

    // 5. N24：GET /healthz → 200（无敏感信息）；坏 Host / 空 Origin → 403；>256KB body → 413
    const rHealth = await fetch(httpServer.healthUrl)
    assert.equal(rHealth.status, 200)
    const healthText = await rHealth.text()
    assert.ok(healthText.includes('"ok":true'))
    assert.equal(healthText.includes(authToken), false)

    const rawHttpStatus = (headers: Record<string, string>, body = initBody): Promise<number> =>
      new Promise((resolveStatus, rejectStatus) => {
        const req = httpRequest(
          {
            hostname: '127.0.0.1',
            port: httpServer.port,
            path: '/mcp',
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              accept: 'application/json, text/event-stream',
              authorization: `Bearer ${authToken}`,
              ...headers,
            },
          },
          (res) => {
            res.resume()
            resolveStatus(res.statusCode ?? 0)
          },
        )
        req.on('error', rejectStatus)
        req.end(body)
      })

    const badHostStatus = await rawHttpStatus({ host: 'evil-rebinding.attacker:3456' })
    assert.equal(badHostStatus, 403, `T2-C (N24) 非法 Host 应返 403，实得 ${badHostStatus}`)
    const malformedHostStatus = await rawHttpStatus({ host: 'bad host with spaces' })
    assert.equal(malformedHostStatus, 403, `T2-C (N24) 畸形 Host 应返 403 而非 500，实得 ${malformedHostStatus}`)
    const emptyOriginStatus = await rawHttpStatus({ origin: '' })
    assert.equal(emptyOriginStatus, 403, `T2-C (N24) 空 Origin 头应返 403，实得 ${emptyOriginStatus}`)
    const hugeBodyStatus = await rawHttpStatus({}, 'x'.repeat(270_000))
    assert.equal(hugeBodyStatus, 413, `T2-C (N24) 超 256KB Content-Length body 应返 413，实得 ${hugeBodyStatus}`)

    // 真实 Transfer-Encoding: chunked（无 Content-Length）超 256KB 亦须干净返 413 且不崩 500
    const chunkedTooLargeStatus = await new Promise<number>((resolveStatus, rejectStatus) => {
      const req = httpRequest(
        {
          hostname: '127.0.0.1',
          port: httpServer.port,
          path: '/mcp',
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            authorization: `Bearer ${authToken}`,
            'transfer-encoding': 'chunked',
          },
        },
        (res) => {
          res.resume()
          resolveStatus(res.statusCode ?? 0)
        },
      )
      req.on('error', (err) => {
        // 服务端在 413 后主动 destroy socket 可能触发客户端 EPIPE/ECONNRESET，属预期
        if ((err as NodeJS.ErrnoException).code === 'ECONNRESET' || (err as NodeJS.ErrnoException).code === 'EPIPE') return
        rejectStatus(err)
      })
      const piece = 'a'.repeat(32_768)
      for (let i = 0; i < 9; i += 1) req.write(piece)
      req.end()
    })
    assert.equal(chunkedTooLargeStatus, 413, `T2-C (N24) chunked 超 256KB 应返 413，实得 ${chunkedTooLargeStatus}`)

    console.log('PASS  T2-C (N10/N24): Streamable HTTP 缺/错 Bearer 401、恶意/畸形 Host & 空/非法 Origin 403、Content-Length & chunked 超 256KB 413、/healthz 200、合法鉴权 200')
  } finally {
    await httpServer.close()
    await httpService.dispose()
  }
}

// ── Suite 3 (T3): cleanroom ──────────────────────────────────────────────────
function runCleanroomSuite(): void {
  const scratch = mkdtempSync(join(tmpdir(), 'dsh-mcp-t3-cleanroom-'))
  try {
    const packOut = join(scratch, 'tarballs')
    mkdirSync(packOut, { recursive: true })

    // 1. pnpm pack 双包（独立目录，绝不触碰 _dist/）
    execFileSync('pnpm', ['pack', '--pack-destination', packOut], { cwd: PACK_DIR, stdio: 'pipe' })
    execFileSync('pnpm', ['pack', '--pack-destination', packOut], { cwd: MCP_DIR, stdio: 'pipe' })
    const tarballs = readdirSync(packOut).filter(f => f.endsWith('.tgz')).sort()
    const packTgz = tarballs.find(f => f.startsWith('dsh-deep-research-pack-'))
    const mcpTgz = tarballs.find(f => f.startsWith('dsh-deep-research-mcp-'))
    assert.ok(packTgz !== undefined, `T3 缺少 dsh-deep-research-pack tarball (${tarballs.join(', ')})`)
    assert.ok(mcpTgz !== undefined, `T3 缺少 dsh-deep-research-mcp tarball (${tarballs.join(', ')})`)

    const absPackTgz = join(packOut, packTgz)
    const absMcpTgz = join(packOut, mcpTgz)

    // 2. 解包验证 tarball 产物边界（不含 src/、不含密钥、含 lib/index.js 与 deals-butler.overlay.yml）
    const unpackedMcp = join(scratch, 'unpacked-mcp')
    mkdirSync(unpackedMcp, { recursive: true })
    execFileSync('tar', ['-xzf', absMcpTgz, '-C', unpackedMcp], { stdio: 'pipe' })
    const mcpPkgRoot = join(unpackedMcp, 'package')
    assert.ok(existsSync(join(mcpPkgRoot, 'lib', 'index.js')), 'T3 mcp tarball 缺 lib/index.js')
    assert.ok(existsSync(join(mcpPkgRoot, 'sandbox', 'examples', 'deals-butler.overlay.yml')), 'T3 mcp tarball 缺 deals-butler.overlay.yml')
    assert.ok(existsSync(join(mcpPkgRoot, 'LICENSE')), 'T3 mcp tarball 缺 LICENSE')
    assert.equal(existsSync(join(mcpPkgRoot, 'src')), false, 'T3 mcp tarball 不应打包源码 src/')
    const packedMcpPkg = JSON.parse(readFileSync(join(mcpPkgRoot, 'package.json'), 'utf8')) as PackageDepsManifest
    assert.ok(
      !JSON.stringify(packedMcpPkg.dependencies ?? {}).includes('workspace:'),
      'T3 mcp tarball 的依赖仍是 workspace 协议（应使用 pnpm pack 改写）',
    )

    // 3. 在空白 HOME 的独立 consumer 里真实安装两个 tarball；后面只执行安装树里的 bin，
    //    不执行仓内 MCP_BIN_JS，避免“解包成功”冒充“安装后可用”。
    const cleanHomeDir = join(scratch, 'blank-home')
    const consumerDir = join(scratch, 'consumer')
    mkdirSync(cleanHomeDir, { recursive: true })
    mkdirSync(consumerDir, { recursive: true })
    writeFileSync(join(consumerDir, 'package.json'), `${JSON.stringify({
      name: 'mcp-cleanroom-consumer',
      private: true,
      type: 'module',
      dependencies: {
        'dsh-deep-research-pack': `file:${absPackTgz}`,
        'dsh-deep-research-mcp': `file:${absMcpTgz}`,
      },
    }, null, 2)}\n`)
    writeFileSync(join(consumerDir, 'pnpm-workspace.yaml'), [
      'packages:',
      '  - .',
      'overrides:',
      `  dsh-deep-research-pack: ${JSON.stringify(absPackTgz)}`,
      '',
    ].join('\n'))
    const storeDir = execFileSync('pnpm', ['store', 'path'], { cwd: ROOT, encoding: 'utf8' })
      .trim().split(/\r?\n/).filter(Boolean).pop()
    assert.ok(storeDir !== undefined && storeDir !== '', 'T3 无法解析 pnpm store 路径')
    const installRes = spawnSync(
      'pnpm',
      ['install', '--prefer-offline', '--ignore-scripts', '--store-dir', storeDir],
      {
        cwd: consumerDir,
        // 优先复用本机 pnpm store/metadata 缓存；干净 CI runner 走 frozen-lockfile 后无 metadata
        // 缓存，--offline 会报 ERR_PNPM_NO_OFFLINE_META，故用 --prefer-offline 仅在缺 metadata 时回退。
        // 空白 HOME 只留给 doctor 的运行时证明。
        env: scrubbedEnv(),
        encoding: 'utf8',
      },
    )
    if (installRes.status !== 0) {
      const detail = [installRes.stderr, installRes.stdout, installRes.error?.message]
        .filter((part): part is string => typeof part === 'string' && part.trim() !== '')
        .join('\n')
      throw new Error(`T3 pnpm install 失败（exit=${String(installRes.status)}）：\n${detail}`)
    }
    const installedMcpBin = join(consumerDir, 'node_modules', 'dsh-deep-research-mcp', 'lib', 'index.js')
    assert.ok(existsSync(installedMcpBin), 'T3 安装树缺 dsh-deep-research-mcp/lib/index.js')
    assert.ok(existsSync(join(consumerDir, 'node_modules', 'dsh-deep-research-pack', 'package.json')), 'T3 安装树缺 pack 依赖')
    const installedMcpPkg = JSON.parse(readFileSync(join(consumerDir, 'node_modules', 'dsh-deep-research-mcp', 'package.json'), 'utf8')) as PackageDepsManifest
    assert.ok(
      !JSON.stringify(installedMcpPkg.dependencies ?? {}).includes('workspace:'),
      'T3 安装树的依赖仍是 workspace 协议',
    )

    // 4. 在空白 HOME 下执行已安装 bin 的 doctor --pack-source <packTgz> --probe-mock
    //    （验证 tarball pack 自举 + 状态机 + YAML 生成；不依赖仓内 node_modules）。
    const doctorOut = execFileSync(
      process.execPath,
      [installedMcpBin, 'doctor', '--pack-source', absPackTgz, '--probe-mock', '--dsh-home', join(cleanHomeDir, '.dsh')],
      {
        cwd: cleanHomeDir,
        env: scrubbedEnv({ HOME: cleanHomeDir }),
        encoding: 'utf8',
      },
    )
    assert.ok(doctorOut.includes('PASS  probe-mock:'), `T3 doctor --probe-mock 未绿：\n${doctorOut}`)

    // 5. 抽取 doctor 打印的 stdio overlay YAML，用真实 vendor/dsh cordis-plugin-include 解析校验
    const markerStart = '--- DSH stdio overlay (copy into your consumer profile) ---\n'
    const markerEnd = '\n--- DSH Streamable HTTP overlay ---'
    const sIdx = doctorOut.indexOf(markerStart)
    const eIdx = doctorOut.indexOf(markerEnd)
    assert.ok(sIdx >= 0 && eIdx > sIdx, `T3 doctor 未输出 stdio overlay YAML：\n${doctorOut}`)
    const yamlText = doctorOut.slice(sIdx + markerStart.length, eIdx)
    const req = createRequire(import.meta.url)
    const includeMod = req(join(ROOT, 'vendor', 'dsh', 'vendor', 'include', 'lib', 'index.js')) as IncludeModuleLike
    const parsed = includeMod.parseEntryYaml(yamlText) as PatchInsertRow[]
    assert.ok(Array.isArray(parsed) && parsed.length === 1)
    const first = parsed[0]
    assert.ok(first !== undefined && Array.isArray(first.insert))
    const row = first.insert[0]
    assert.ok(row !== undefined && row.config !== undefined)
    assert.equal(row.name, '@deepseek-ai/dsh-mcp-client')
    assert.equal(row.config.transport, 'stdio')
    assert.equal(row.config.expandTemplates, true)
    assert.equal(row.config.maxInstructionBytes, 1)

    // 6. N14 负控：空白 HOME 且无 --probe-mock、无 dsh/凭据时必须非零退出（exit 2）并给出可执行修法
    let missingExitCode = 0
    let missingStdout = ''
    try {
      execFileSync(
        process.execPath,
        [installedMcpBin, 'doctor', '--dsh-home', join(cleanHomeDir, '.dsh'), '--dsh-bin', join(cleanHomeDir, 'no-such-dsh')],
        {
          cwd: cleanHomeDir,
          env: { PATH: cleanHomeDir, HOME: cleanHomeDir },
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      )
    } catch (error) {
      const errStatus = objProp(error, 'status')
      const errStdout = objProp(error, 'stdout')
      missingExitCode = typeof errStatus === 'number' ? errStatus : 1
      missingStdout = typeof errStdout === 'string' ? errStdout : ''
    }
    assert.equal(missingExitCode, 2, `T3 (N14) 缺前置 doctor 必须 exit 2，实得 ${missingExitCode}`)
    assert.ok(missingStdout.includes('FAIL  dsh-binary:'), 'T3 (N14) 未点名缺 dsh-binary')
    assert.ok(missingStdout.includes('FAIL  credentials:'), 'T3 (N14) 未点名缺 credentials')
    assert.ok(missingStdout.includes('remedy:'), 'T3 (N14) 未给出可执行修法')

    console.log(`PASS  T3 (N14): pnpm pack 双包 (${packTgz}, ${mcpTgz}) + 空白 HOME 真安装 + 已安装 bin doctor --probe-mock + 真 DSH Loader YAML 解析 + 缺前置 exit 2`)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

async function main(): Promise<void> {
  const suite = argvValue('suite', 'all')
  if (!['sdk-wire', 'mcp-wire', 'cleanroom', 'all'].includes(suite)) {
    console.error(`mcp-contract.entry: 未知 --suite=${suite}（可选：sdk-wire | mcp-wire | cleanroom | all）`)
    process.exit(2)
  }
  requireVendorArtifacts(ROOT)
  if (!existsSync(MCP_BIN_JS)) {
    console.error(`mcp-contract.entry: 缺少构建产物 ${MCP_BIN_JS}——请先运行 pnpm build`)
    process.exit(2)
  }
  const dshBin = pinnedDshBin(ROOT)
  if (dshBin === null) {
    console.error('mcp-contract.entry: vendor/dsh bin 缺席——请先运行 bash tools/build/vendor-build.sh')
    process.exit(2)
  }

  if (suite === 'sdk-wire' || suite === 'all') await runSdkWireSuite(dshBin)
  if (suite === 'mcp-wire' || suite === 'all') await runMcpWireSuite(dshBin)
  if (suite === 'cleanroom' || suite === 'all') runCleanroomSuite()
  console.log(`mcp-contract.entry: ALL PASS (suite=${suite})`)
}

main().catch((error: unknown) => {
  console.error('mcp-contract.entry: FAIL')
  console.error(error instanceof Error ? (error.stack ?? error.message) : String(error))
  process.exit(1)
})
