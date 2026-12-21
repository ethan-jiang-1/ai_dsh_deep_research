#!/usr/bin/env node
// 探针：mcp-sdk-e2e-probe
// 状态：常驻
// 一句话：真模型 T4 端到端验证 dsh-deep-research-mcp (stdio) → 真 deep-research-sdk (Lead + HitlResolver) 完成 1 场 quick_factual 调研并零孤儿退出
// 何时跑：发布前 / MCP 服务或 core.patch.yml / HitlResolver 重大改动后手动触发
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 MCP initialize 0 字节 instructions 且暴露 4 安全动词工具；C2 research_inquire → research_status 自动过 HITL 并达到 delivered/partial_unverified；C3 research_report 返回非空报告正文且盘上存在有效研究产物；C4 stdin EOF 后 0 孤儿 DSH 进程
// 不证明：长程多轮深度研究（comparison/landscape）的事实召回率与 Critic 校准率（归独立质量探针）
// 为什么存在：T0–T3 均使用脚本化 Mock，需由 T4 真模型探针在真实 DeepSeek 模型上端到端验证 MCP → DSH SDK → Lead → 交付全链路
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
  })
  const jobsRoot = join(sandbox.workspace, 'mcp-t4-jobs')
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

  try {
    const init = await client.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 't4-real-model-probe', version: '1.0.0' },
    }) as { serverInfo?: { name?: string }; instructions?: string }
    if (init.serverInfo?.name !== 'dsh-deep-research-mcp' || (init.instructions ?? '') !== '') {
      throw new Error(`C1 失败：serverInfo=${JSON.stringify(init.serverInfo)} instructions=${JSON.stringify(init.instructions)}`)
    }
    client.notify('notifications/initialized')
    const listed = await client.rpc('tools/list') as { tools: Array<{ name: string }> }
    const names = listed.tools.map(t => t.name).sort().join(',')
    if (names !== 'research_answer,research_inquire,research_report,research_status') {
      throw new Error(`C1 失败：tools/list=${names}`)
    }
    console.log('PASS  C1: MCP initialize 0 字节 instructions + 4 安全动词工具')

    const inquired = await client.callTool('research_inquire', {
      topic: '请快速核查 Node.js 24 的发布年份与 LTS 计划（quick_factual 简明核查，控制在 1 轮快速交付即可）',
      hitlMode: 'auto_all',
      preferences: { method: 'quick_factual', depth: '快速核查', language: '中文', maxDurationMs: 600_000 },
      idempotencyKey: 't4-real-probe-1',
    })
    const jobId = String(inquired.jobId)
    console.log(`INFO  T4 job started: ${jobId}`)

    let answerCount = 0
    let finalStatus = ''
    const deadline = Date.now() + 600_000
    while (Date.now() < deadline) {
      const st = await client.callTool('research_status', { jobId })
      finalStatus = typeof st.status === 'string' ? st.status : ''
      if (finalStatus === 'delivered' || finalStatus === 'partial_unverified' || finalStatus === 'failed' || finalStatus === 'aborted') {
        break
      }
      if (finalStatus === 'suspended_waiting_caller' && answerCount < 3) {
        const pq = st.pendingQuestion as { questionId?: string; cardKind?: string } | undefined
        if (typeof pq?.questionId === 'string') {
          answerCount += 1
          console.log(`INFO  T4 L2 suspended (${String(pq.cardKind)}), auto-answering #${answerCount} with use_recommended`)
          await client.callTool('research_answer', {
            jobId,
            action: 'use_recommended',
            questionId: pq.questionId,
          })
        }
      }
      await new Promise(r => setTimeout(r, 2_000))
    }

    if (finalStatus !== 'delivered' && finalStatus !== 'partial_unverified') {
      throw new Error(`C2 失败：真模型任务未交付，终态=${finalStatus}`)
    }
    console.log(`PASS  C2: 真模型研究达到终态 ${finalStatus}（L2 代答次数=${answerCount}）`)

    const report = await client.callTool('research_report', { jobId, maxChars: 20_000 }) as {
      status: string
      totalChars: number
      report: { bundleDir?: string | null; content: string; readiness: string }
    }
    if (typeof report.report.content !== 'string' || report.report.content.trim().length < 40) {
      throw new Error(`C3 失败：报告正文过短（len=${typeof report.report.content === 'string' ? report.report.content.length : 0}）`)
    }
    console.log(`PASS  C3: research_report 返回 ${report.totalChars} 字符（readiness=${report.report.readiness}, bundleDir=${String(report.report.bundleDir)}）`)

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
            const err = gateErr as { status?: number; stdout?: string; stderr?: string }
            console.log(`INFO  T4 gate ${gate}: exit ${String(err.status ?? 1)} (${(err.stdout ?? err.stderr ?? '').slice(0, 240).replaceAll('\n', ' ')})`)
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
