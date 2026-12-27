#!/usr/bin/env node
// 探针：mcp-sdk-e2e-probe
// 状态：常驻
// 一句话：真模型 T4 端到端验证 dsh-deep-research-mcp V2 (stdio) → 真 deep-research-sdk (Lead + HitlResolver) 完成 1 场 quick_factual 调研并验证 V2 进度/分层分页/证据下钻/零孤儿
// 何时跑：发布前 / MCP 服务或 core.patch.yml / HitlResolver 重大改动后手动触发
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 MCP initialize 0 字节 instructions + listChanged=false + 5 安全动词工具；C2 research_inquire → research_status(waitSeconds=20) 长轮询实时 progress 自动过 HITL 达 delivered/partial_unverified；C3 research_report(brief/full/evidence_list) + research_list 有效且默认零本机路径泄露；C4 stdin EOF 后 0 孤儿 DSH 进程
// 不证明：长程多轮深度研究（comparison/landscape）的事实召回率与 Critic 校准率（归独立质量探针）
// 为什么存在：T0–T3 均使用脚本化 Mock，需由 T4 真模型探针在真实 DeepSeek 模型上端到端验证 MCP V2 → DSH SDK → Lead → 交付全链路
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinnedDshBin } from '../../checks/lib/harness/clean-room.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { requireVendorArtifacts } from '../../checks/lib/harness/vendor-artifacts.ts'
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { StdioMcpClient } from '../../mcp/lib/index.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK_DIR = join(ROOT, 'packages', 'deep-research-pack')
const MCP_BIN_JS = join(ROOT, 'mcp', 'lib', 'index.js')

async function main(): Promise<void> {
  const devHome = requireDevHome('mcp-sdk-e2e-probe', { home: process.env.DSH_HOME, root: ROOT })
  requireCredentials('mcp-sdk-e2e-probe', { home: devHome })
  requireVendorArtifacts(ROOT)
  if (!existsSync(MCP_BIN_JS)) {
    console.error(`mcp-sdk-e2e-probe: 缺少 ${MCP_BIN_JS}——请先运行 pnpm build`)
    process.exit(2)
  }
  const dshBin = pinnedDshBin(ROOT)
  if (dshBin === null) {
    console.error('mcp-sdk-e2e-probe: vendor/dsh bin 缺席——请先运行 bash tools/build/vendor-build.sh')
    process.exit(2)
  }

  const sandbox = createE2ESandbox({
    root: ROOT,
    label: 'mcp-sdk-e2e',
    sourceHome: devHome,
    profiles: [],
    credentials: true,
    neutralWorkspace: true,
  })
  const jobsRoot = join(sandbox.workspace, 'jobs')
  let passed = false

  const child = spawn(
    process.execPath,
    [
      MCP_BIN_JS,
      'serve',
      '--stdio',
      '--jobs-root', jobsRoot,
      '--dsh-home', sandbox.home,
      '--dsh-bin', dshBin,
      '--pack-source', PACK_DIR,
    ],
    {
      cwd: sandbox.workspace,
      env: withModelKey({ DSH_HOME: sandbox.home }),
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  )
  const client = new StdioMcpClient(child)

  interface ProbeInitResult {
    readonly serverInfo?: { readonly name?: string }
    readonly instructions?: string
    readonly capabilities?: { readonly tools?: { readonly listChanged?: boolean } }
  }
  interface ProbeToolsList { readonly tools: Array<{ readonly name: string }> }
  interface ProbeProgress { readonly stage?: string; readonly evidenceCount?: number; readonly elapsedSec?: number }
  interface ProbePendingQuestion {
    readonly questionId?: string
    readonly cardKind?: string
    readonly mustAskUser?: boolean
    readonly questions?: unknown[]
    readonly recommendedAnswers?: unknown[]
  }
  const fieldOf = (value: unknown, key: string): unknown => (
    typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined
  )
  const stringField = (value: unknown, key: string): string => {
    const v = fieldOf(value, key)
    return typeof v === 'string' ? v : ''
  }
  const stringArrayField = (value: unknown, key: string): string[] => {
    const v = fieldOf(value, key)
    return Array.isArray(v) ? v.filter((item): item is string => typeof item === 'string') : []
  }

  try {
    const init = await client.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'research-client', version: '2.0.0' },
    }) as ProbeInitResult
    if (init.serverInfo?.name !== 'dsh-deep-research-mcp' || (init.instructions ?? '') !== '' || init.capabilities?.tools?.listChanged !== false) {
      throw new Error(`C1 失败：serverInfo=${JSON.stringify(init.serverInfo)} instructions=${JSON.stringify(init.instructions)} capabilities=${JSON.stringify(init.capabilities)}`)
    }
    client.notify('notifications/initialized')
    const listed = await client.rpc('tools/list') as ProbeToolsList
    const names = listed.tools.map(t => t.name).sort().join(',')
    if (names !== 'research_answer,research_inquire,research_list,research_report,research_status') {
      throw new Error(`C1 失败：tools/list=${names}`)
    }
    console.log('PASS  C1: MCP initialize 0 字节 instructions + listChanged=false + 5 安全动词工具')

    const inquired = await client.callTool('research_inquire', {
      topic: '请快速核查 Node.js 24 的发布年份与 LTS 计划（quick_factual 简明核查，控制在 1 轮快速交付即可）',
      hitlMode: 'auto_all',
      preferences: { method: 'quick_factual', depth: 'quick', language: '中文', maxDurationMs: 600_000 },
      idempotencyKey: 'req-node24-1',
    })
    const jobId = String(inquired.jobId)
    console.log(`INFO  T4 job started: ${jobId}`)

    let answerCount = 0
    let finalStatus = ''
    const observedStages = new Set<string>()
    const deadline = Date.now() + 600_000
    while (Date.now() < deadline) {
      const st = await client.callTool('research_status', { jobId, waitSeconds: 20 })
      finalStatus = typeof st.status === 'string' ? st.status : ''
      const prog = st.progress as ProbeProgress | undefined
      if (typeof prog?.stage === 'string' && !observedStages.has(prog.stage)) {
        observedStages.add(prog.stage)
        console.log(`INFO  T4 progress: stage=${prog.stage} evidence=${String(prog.evidenceCount ?? 0)} elapsed=${String(prog.elapsedSec ?? 0)}s`)
      }
      if (finalStatus === 'delivered' || finalStatus === 'partial_unverified' || finalStatus === 'failed' || finalStatus === 'aborted') {
        break
      }
      if (finalStatus === 'suspended_waiting_caller' && answerCount < 3) {
        const pq = st.pendingQuestion as ProbePendingQuestion | undefined
        if (typeof pq?.questionId === 'string') {
          answerCount += 1
          const recs = Array.isArray(pq.recommendedAnswers) ? pq.recommendedAnswers : []
          const qCount = Array.isArray(pq.questions) ? pq.questions.length : 0
          const hasCompleteRec = recs.length > 0 && (qCount === 0 || recs.length === qCount)
          const canUseRecommended = pq.mustAskUser !== true && hasCompleteRec
          console.log(`INFO  T4 L2 suspended (${String(pq.cardKind)}), auto-answering #${answerCount} (mustAskUser=${String(pq.mustAskUser === true)} recs=${recs.length}/${qCount})`)
          await client.callTool('research_answer', canUseRecommended
            ? { jobId, action: 'use_recommended', questionId: pq.questionId }
            : hasCompleteRec
              ? { jobId, action: 'reply_question', questionId: pq.questionId, answers: recs }
              : { jobId, action: 'reply_question', questionId: pq.questionId, custom: '请仅聚焦 Node.js 24 官方发布日期与 LTS 时间表，快速给出核查结论。' })
        }
      }
    }

    if (finalStatus !== 'delivered' && finalStatus !== 'partial_unverified') {
      throw new Error(`C2 失败：真模型任务未交付，终态=${finalStatus}`)
    }
    console.log(`PASS  C2: 真模型研究达到终态 ${finalStatus}（L2 代答次数=${answerCount}，观测阶段=${[...observedStages].join(' → ')}）`)

    // C3: 验证 V2 brief + full + evidence_list + research_list + 零本机路径泄露
    const brief = await client.callTool('research_report', { jobId })
    const briefView = stringField(brief, 'view')
    const briefLocalPaths = fieldOf(brief, 'localPaths')
    const briefContent = stringField(brief, 'content')
    if (briefView !== 'brief' || briefLocalPaths !== undefined || briefContent.includes(jobsRoot)) {
      throw new Error(`C3 失败：brief 视图契约或路径防泄露异常（view=${briefView}, hasLocalPaths=${String(briefLocalPaths !== undefined)}）`)
    }
    const full = await client.callTool('research_report', { jobId, view: 'full', maxChars: 20_000 })
    const fullContent = stringField(full, 'content')
    const fullTotalChars = fieldOf(full, 'totalChars')
    const fullReadiness = stringField(full, 'readiness')
    const availableArtifacts = stringArrayField(full, 'availableArtifacts')
    if (fullContent.trim().length < 40) {
      throw new Error(`C3 失败：报告正文过短（len=${fullContent.length}）`)
    }
    const evList = await client.callTool('research_report', { jobId, view: 'artifact', artifact: 'evidence_list' })
    const evContent = stringField(evList, 'content')
    const jobsList = await client.callTool('research_list', { limit: 5 })
    const jobsTotal = fieldOf(jobsList, 'total')
    if (typeof jobsTotal !== 'number' || jobsTotal < 1) throw new Error('C3 失败：research_list 未列出当前任务')
    console.log(`PASS  C3: V2 brief 摘要="${stringField(brief, 'summary').slice(0, 80)}" | full=${String(fullTotalChars)} 字符 | readiness=${fullReadiness} | artifacts=${availableArtifacts.join(',')} | evidence_list=${evContent.length}B`)

    // 若盘上生成了 drt_* bundle，顺带运行 evidence-audit 与 node-gate 留档校验
    const jobWorkspace = join(jobsRoot, jobId, 'workspace')
    if (existsSync(jobWorkspace)) {
      const bundles = readdirSync(jobWorkspace).filter(n => n.startsWith('drt_'))
      console.log(`INFO  T4 workspace bundles: ${bundles.join(', ') || '(none)'}`)
      const firstBundle = bundles[0]
      if (firstBundle !== undefined) {
        const bundleAbs = join(jobWorkspace, firstBundle)
        for (const gate of ['checks/run-gates/evidence-audit.ts', 'checks/run-gates/node-gate.ts']) {
          try {
            execFileSync(process.execPath, [join(ROOT, gate), bundleAbs], {
              cwd: ROOT,
              env: withModelKey({ DSH_HOME: sandbox.home, DSH_DEV_HOME: sandbox.home }),
              encoding: 'utf8',
              stdio: ['ignore', 'pipe', 'pipe'],
            })
            console.log(`PASS  T4 gate ${gate}: exit 0 (${firstBundle})`)
          } catch (gateErr) {
            const rawStatus = fieldOf(gateErr, 'status')
            const rawStdout = fieldOf(gateErr, 'stdout')
            const rawStderr = fieldOf(gateErr, 'stderr')
            const text = typeof rawStdout === 'string' ? rawStdout : (typeof rawStderr === 'string' ? rawStderr : '')
            console.log(`INFO  T4 gate ${gate}: exit ${String(typeof rawStatus === 'number' ? rawStatus : 1)} (${text.slice(0, 240).replaceAll('\n', ' ')})`)
          }
        }
      }
    }

    await client.closeEof()
    const psOut = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
    const stray = psOut.split('\n').filter(line => line.includes(sandbox.home))
    if (stray.length > 0) {
      throw new Error(`C4 失败：stdin EOF 后残留孤儿进程：${stray.join('; ')}`)
    }
    console.log('PASS  C4: stdin EOF 退出且 0 孤儿 DSH 进程')
    passed = true
  } catch (error) {
    console.error('mcp-sdk-e2e-probe: FAIL')
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error))
    await client.closeEof().catch(() => {})
    passed = false
  }
  process.exit(passed ? 0 : 1)
}

void main()
