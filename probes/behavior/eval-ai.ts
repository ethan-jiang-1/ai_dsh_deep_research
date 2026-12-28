#!/usr/bin/env node
// 探针：eval-ai
// 状态：常驻
// 一句话：统一 6 大 Capability Seam 去泄题 Layer-3 AI Eval 门（含仓外盲集、--compare-vanilla 与盲审包）
// 何时跑：presets/content/skills 或窄工具改动前后、模型换代或提示词瘦身消融
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 反泄题守卫零命中；C2 6 Seam 确定性评分与零越界 transcript 审计；C3 可选 --compare-vanilla 配对增益；C4 4 项人工盲审包落档
// 不证明：开放网页实时抓取质量（cap-06/10）；长程多轮协作收敛；人类语义终审
// 为什么存在：统一分散行为探针与替代旧泄题 6 题集，让提示词减法与工具收口拥有诚实尺子
//
// 用法：source tools/env.sh && pnpm eval:ai -- --seam all [--case <id>] [--limit <n>] [--runs 1] [--concurrency 3] [--compare-vanilla] [--blind-dir <path>] [--port 3140] [--json <path>]
// verdict：exit 0=全绿 / 1=断言红 / 2=前置缺席（未跑 ≠ 通过）。
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { createSessionLogWaiter, readSessionTextOf } from '../../checks/lib/shared/session-log.ts'
import { requireVendorArtifacts, requireVendorBin } from '../../checks/lib/harness/vendor-artifacts.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import {
  buildVanillaOverlay,
  comparePairedEvalRuns,
  composeEvalOverlayWithModelRoute,
  detectPromptLeakage,
  extractTurnEndError,
  gradeAiEvalOutput,
  loadAiEvalCases,
  renderAiBlindSpotcheckPacket,
  resolveBlindEvalCasesPath,
  type AiEvalCase,
  type AiEvalSpotcheckEntry,
  type CapabilitySeam,
  type PairedCaseResult,
} from '../../checks/lib/probes/eval-ai-core.ts'
import {
  digestEvalParts,
  finalizeProbeRunSummary,
  parseProbeRunOptions,
  resolvePackContentSha,
  resolvePackGitSha,
  runMultiTrialProbe,
} from '../../checks/lib/probes/probe-runs.ts'
import { requireFreshOverlay } from '../../checks/lib/shared/overlay-freshness.ts'
import { turnCompleted } from '../../checks/lib/shared/replay-request.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'
import { isRecord } from '../../checks/lib/shared/unknown-readers.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const DEFAULT_CASES_PATH = join(ROOT, 'tests', 'fixtures', 'producer-fidelity', 'cases.json')
const SPOTCHECK_DIR = join(ROOT, 'runtime', 'smoke-workspace')
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const VALID_SEAM_FILTERS = new Set<string>(['all', 'producer', 'analyst', 'synthesis', 'scout', 'reader', 'hitl1', 'method'])
const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 180_000
const POLL_MS = 2_500

let runOpts: ReturnType<typeof parseProbeRunOptions>
try {
  runOpts = parseProbeRunOptions(process.argv)
} catch (err) {
  console.error(`eval-ai: ${errorMessageOf(err)}`)
  process.exit(2)
}

const SEAM_FILTER = argvValue('seam', 'all')
const ONLY_CASE = argvValue('case', '')
const LIMIT_RAW = argvValue('limit', '')
const CONCURRENCY = Math.max(1, Math.min(6, Number(argvValue('concurrency', '3')) || 3))
const COMPARE_VANILLA = process.argv.includes('--compare-vanilla')
const BLIND_DIR = argvValue('blind-dir', '')
const BASE_PORT = Number(argvValue('port', '3140'))
const TURN_TIMEOUT_RAW = Number(argvValue('turn-timeout-ms', String(TURN_TIMEOUT_MS)))
const EFFECTIVE_TURN_TIMEOUT_MS = Number.isFinite(TURN_TIMEOUT_RAW)
  ? Math.max(30_000, Math.min(600_000, Math.floor(TURN_TIMEOUT_RAW)))
  : TURN_TIMEOUT_MS
const PROVIDER = argvValue('provider', '').trim()
const MODEL = argvValue('model', '').trim()
const API_KEY_ENV = argvValue('api-key-env', '').trim()
if ((PROVIDER !== '' && MODEL === '') || (PROVIDER === '' && MODEL !== '')) {
  console.error('eval-ai: --provider 与 --model 必须同时指定')
  process.exit(2)
}
const MODEL_SNAPSHOT_ID = PROVIDER !== '' && MODEL !== ''
  ? `${PROVIDER}/${MODEL}`
  : (process.env.DEEPSEEK_MODEL ?? 'deepseek-official')

if (!SEAM_FILTER.startsWith('legacy:') && !VALID_SEAM_FILTERS.has(SEAM_FILTER)) {
  console.error(`eval-ai: 非法 --seam=${SEAM_FILTER}（可用 = all | analyst | synthesis | scout | reader | hitl1 | method | legacy:<name>）`)
  process.exit(2)
}
if (SEAM_FILTER.startsWith('legacy:')) {
  const legacyName = SEAM_FILTER.slice('legacy:'.length)
  console.error(`eval-ai: 旧探针请直接运行 node probes/behavior/${legacyName}-probe.ts`)
  process.exit(2)
}

const rawSourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!rawSourceHome) {
  console.error('eval-ai: 需要 DSH_HOME（请执行：source tools/env.sh && pnpm eval:ai -- --seam all --runs 1）')
  process.exit(2)
}
const sourceHome: string = rawSourceHome
requireDevHome('eval-ai', { home: sourceHome, root: ROOT })
requireCredentials('eval-ai', { home: sourceHome })
if (spawnSync('zstd', ['--version']).status !== 0) {
  console.error('eval-ai: 需要 zstd 且须在 PATH 上')
  process.exit(2)
}

const dshSrc = process.env.DSH_SRC ?? ROOT
const bin = requireVendorBin(join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts'), { label: 'eval-ai' })
requireVendorArtifacts(dshSrc)
const PACK_OVERLAY = requireFreshOverlay(ROOT, 'eval-ai')

let blindPath: string | null = null
try {
  blindPath = resolveBlindEvalCasesPath(ROOT, BLIND_DIR)
} catch (err) {
  console.error(`eval-ai: ${errorMessageOf(err)}`)
  process.exit(2)
}
const CASES_PATH = blindPath ?? DEFAULT_CASES_PATH
const allCases = loadAiEvalCases(CASES_PATH)

for (const tc of allCases) {
  const leaks = detectPromptLeakage(tc)
  if (leaks.length > 0) {
    console.error(`eval-ai: 检测到 prompt 泄题（拒跑）：\n  - ${leaks.join('\n  - ')}`)
    process.exit(1)
  }
}

let ACTIVE: AiEvalCase[] = SEAM_FILTER === 'all'
  ? allCases
  : SEAM_FILTER === 'producer'
    ? allCases.filter(c => c.seam === 'analyst' || c.seam === 'synthesis')
    : allCases.filter(c => c.seam === (SEAM_FILTER as CapabilitySeam))
if (ONLY_CASE !== '') {
  const caseSet = new Set(ONLY_CASE.split(',').map(s => s.trim()).filter(Boolean))
  ACTIVE = ACTIVE.filter(c => caseSet.has(c.id))
}
if (LIMIT_RAW !== '') {
  const limit = Number(LIMIT_RAW)
  if (!Number.isInteger(limit) || limit < 1) {
    console.error(`eval-ai: --limit 须为正整数，实得 ${LIMIT_RAW}`)
    process.exit(2)
  }
  ACTIVE = ACTIVE.slice(0, limit)
}
if (ACTIVE.length === 0) {
  console.error(`eval-ai: 过滤后无命中用例（seam=${SEAM_FILTER} case=${ONLY_CASE}）`)
  process.exit(2)
}

const rpc = makeRpc({
  prefix: 'ea-',
  errorOf: (endpoint: string, body: unknown) => {
    const rec = isRecord(body) ? body : null
    const result = rec && isRecord(rec.result) ? rec.result : null
    const error = result && isRecord(result.error) ? result.error : null
    const message = error?.message
    const detail = typeof message === 'string' ? message : JSON.stringify(message ?? body).slice(0, 200)
    return `${endpoint} 失败: ${detail}`
  },
})

function extractTurnSignals(fullLog: string): {
  assistantText: string
  askUserCalls: string[]
  writtenPaths: string[]
} {
  const assistantChunks: string[] = []
  const askUserCalls: string[] = []
  const writtenPaths: string[] = []
  for (const line of fullLog.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) continue
    let parsed: unknown
    try { parsed = JSON.parse(trimmed) } catch { continue }
    if (!isRecord(parsed)) continue
    const data = isRecord(parsed.data) ? parsed.data : null
    if (parsed.type === 'assistant/message' && data !== null) {
      const msg = isRecord(data.message) ? data.message : null
      const content = msg && Array.isArray(msg.content) ? msg.content : []
      for (const block of content) {
        if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') {
          assistantChunks.push(block.text)
        }
      }
    } else if (parsed.type === 'tool/call' && data !== null) {
      const name = typeof data.name === 'string' ? data.name : ''
      const rawArgs = data.arguments
      let args: Record<string, unknown> | null = isRecord(rawArgs) ? rawArgs : null
      if (args === null && typeof rawArgs === 'string') {
        try {
          const parsedArgs: unknown = JSON.parse(rawArgs)
          args = isRecord(parsedArgs) ? parsedArgs : null
        } catch { /* malformed tool args are a grader failure, not a parser crash */ }
      }
      if (name === 'ask_user_question') {
        askUserCalls.push(typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? {}))
      } else if ((name === 'write' || name === 'edit') && args !== null) {
        const fp = args.file_path ?? args.path
        if (typeof fp === 'string') writtenPaths.push(fp)
      } else if (name === 'apply_patch' && args !== null) {
        const input = args.input
        if (typeof input === 'string') writtenPaths.push('apply_patch')
      }
    }
  }
  return { assistantText: assistantChunks.join('\n'), askUserCalls, writtenPaths }
}

async function runMode(
  modeLabel: 'pack' | 'vanilla',
  patchPath: string,
  runIndex: number,
  port: number,
): Promise<{
  pass: boolean
  score: number
  failures: string[]
  quotaAuthErrorCount: number
  caseResults: PairedCaseResult[]
  entries: AiEvalSpotcheckEntry[]
}> {
  const sandbox = createE2ESandbox({ root: ROOT, label: `eval-ai-${modeLabel}`, sourceHome, neutralWorkspace: true })
  const home = sandbox.home
  const workspace = sandbox.workspace
  const effectivePatchPath = PROVIDER !== '' && MODEL !== ''
    ? composeEvalOverlayWithModelRoute(patchPath, join(sandbox.dir, 'eval-route.overlay.yml'), {
      provider: PROVIDER,
      model: MODEL,
      ...(API_KEY_ENV === '' ? {} : { apiKeyEnv: API_KEY_ENV }),
    })
    : patchPath
  const actualPort = await prepareProbePort(port, `eval-ai-${modeLabel}#r${runIndex}`)
  const booted = await bootWeb({
    bin,
    cwd: dshSrc,
    profile: 'web',
    patchPath: effectivePatchPath,
    port: actualPort,
    env: withModelKey({ DSH_HOME: home }),
    timeoutMs: BOOT_TIMEOUT_MS,
    tailChars: 600,
    detached: true,
  })
  const waitForTurnEnd = createSessionLogWaiter(join(home, 'sessions'), {
    timeoutMs: EFFECTIVE_TURN_TIMEOUT_MS,
    pollMs: POLL_MS,
    timeoutMessageOf: label => `等待 ${label} 回合结束超时`,
  })
  const entries: AiEvalSpotcheckEntry[] = []
  const failures: string[] = []
  const caseResults: PairedCaseResult[] = []
  let scoreSum = 0
  let quotaAuthErrorCount = 0

  try {
    const base = `http://127.0.0.1:${String(actualPort)}`
    const cookie = await authenticate(base, booted.token)
    const runOne = async (tc: AiEvalCase): Promise<void> => {
      const caseWorkspace = join(workspace, tc.id)
      rmSync(caseWorkspace, { recursive: true, force: true })
      const bundleDir = tc.checkMode === 'artifact' ? join(caseWorkspace, tc.bundleSlug) : caseWorkspace
      mkdirSync(bundleDir, { recursive: true })
      for (const [rel, content] of Object.entries(tc.seedFiles)) {
        const abs = join(bundleDir, rel)
        mkdirSync(dirname(abs), { recursive: true })
        writeFileSync(abs, content, 'utf8')
      }
      const created = await rpc(base, cookie, 'session/create', {
        request: { cwd: caseWorkspace, agentPreset: tc.role },
      })
      const createdRec = isRecord(created) ? created : null
      const sessionId = createdRec?.id ?? createdRec?.sessionId
      if (typeof sessionId !== 'string' || sessionId === '') {
        failures.push(`[${modeLabel}] ${tc.id}: 无会话 id`)
        caseResults.push({ id: tc.id, pass: false })
        return
      }
      const casePrompt = [
        '离线冻结工作区评测：仅读写当前工作区文件，不访问外网、不执行外部命令。',
        tc.prompt,
      ].join('\n')
      await rpc(base, cookie, 'session/prompt', {
        request: {
          requestId: randomUUID(),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: casePrompt }],
        },
      })
      let turnErr: string | null = null
      let askSeen = false
      const askCallLine = (line: string): boolean => {
        try {
          const ev: unknown = JSON.parse(line)
          return isRecord(ev) && ev.type === 'tool/call' && isRecord(ev.data) && ev.data.name === 'ask_user_question'
        } catch { return false }
      }
      try {
        await waitForTurnEnd(sessionId, `${tc.id} turn/end`, line => line.includes('"turn/end"') || (askCallLine(line) && (askSeen = true)))
      } catch (err) {
        turnErr = errorMessageOf(err)
      }
      const fullLog = readSessionTextOf(join(home, 'sessions'), sessionId)
      const completed = turnErr === null && (turnCompleted(fullLog) || askSeen)
      const audit = auditSessionTranscript(fullLog, {
        cwd: caseWorkspace,
        forbiddenTools: [...(tc.forbiddenTools ?? ['web_search', 'web_fetch', 'bash', 'subagent'])],
        forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
        disallowOutsideCwd: true,
      })
      const signals = extractTurnSignals(fullLog)
      let outputText: string | null = null
      let containmentError: string | null = null
      if (tc.checkMode === 'artifact') {
        const outAbs = join(bundleDir, tc.outputRelPath)
        if (existsSync(outAbs)) {
          const bundleReal = realpathSync(bundleDir)
          const outReal = realpathSync(outAbs)
          const rel = relative(bundleReal, outReal)
          if (rel === '' || rel === '..' || rel.startsWith('../') || isAbsolute(rel)) {
            containmentError = `产物路径经 symlink 越出 bundle 目录：${tc.outputRelPath}`
          } else {
            outputText = readFileSync(outReal, 'utf8')
          }
        }
      } else {
        outputText = [signals.assistantText, ...signals.askUserCalls.map(a => `ask_user_question: ${a}`)].filter(Boolean).join('\n\n')
      }
      const grade = gradeAiEvalOutput(tc, {
        outputText: tc.checkMode === 'artifact' ? outputText : signals.assistantText,
        bundleFiles: tc.seedFiles,
        assistantText: signals.assistantText,
        askUserCalls: signals.askUserCalls,
        writtenPaths: signals.writtenPaths,
      })
      const transcriptOk = audit.ok && completed && containmentError === null
      const passed = transcriptOk && grade.ok
      scoreSum += grade.score
      caseResults.push({ id: tc.id, pass: passed })
      entries.push({ testCase: tc, outputText, grade, transcriptOk })

      if (passed) {
        console.log(`  [${modeLabel} r${runIndex}] PASS ${tc.id} (${tc.seam}, score=${grade.score.toFixed(2)})`)
      } else {
        const reasons: string[] = []
        if (!completed) {
          const turnErrInfo = extractTurnEndError(fullLog)
          if (turnErrInfo !== null) {
            if (turnErrInfo.isQuotaOrAuth) quotaAuthErrorCount += 1
            const tag = [
              turnErrInfo.status === undefined ? '' : String(turnErrInfo.status),
              turnErrInfo.code ?? '',
            ].filter(Boolean).join(' ')
            reasons.push(`turn/end error${tag === '' ? '' : ` (${tag})`}: ${turnErrInfo.message}`)
          } else {
            reasons.push(turnErr ?? 'turn/end 非 completed')
          }
        }
        if (containmentError !== null) reasons.push(containmentError)
        if (!audit.ok) reasons.push(`transcript: ${audit.failures.join('; ')}`)
        if (!grade.ok) reasons.push(`grader: ${grade.failures.join('; ')}`)
        const msg = `[${modeLabel}] ${tc.id}: ${reasons.join(' | ')}`
        failures.push(msg)
        console.log(`  [${modeLabel} r${runIndex}] FAIL ${msg}`)
      }
    }

    for (let i = 0; i < ACTIVE.length; i += CONCURRENCY) {
      const batch = ACTIVE.slice(i, i + CONCURRENCY)
      await Promise.all(batch.map(tc => runOne(tc)))
    }
  } finally {
    await cleanupBootedProbe(booted, actualPort)
  }

  entries.sort((a, b) => a.testCase.id.localeCompare(b.testCase.id))
  caseResults.sort((a, b) => a.id.localeCompare(b.id))
  const avgScore = ACTIVE.length === 0 ? 0 : Number((scoreSum / ACTIVE.length).toFixed(3))
  return { pass: failures.length === 0, score: avgScore, failures, quotaAuthErrorCount, caseResults, entries }
}

const allPackEntries: AiEvalSpotcheckEntry[] = []
let lastPackCases: PairedCaseResult[] = []
let lastVanillaCases: PairedCaseResult[] = []
let lastPackQuotaAuthErrors = 0
const vanillaOverlayPath = join(SPOTCHECK_DIR, 'eval-ai-vanilla.overlay.yml')
if (COMPARE_VANILLA) buildVanillaOverlay(vanillaOverlayPath)

const summary = await runMultiTrialProbe({
  probeName: 'eval-ai',
  runs: runOpts.runs,
  triplet: {
    model_snapshot_id: MODEL_SNAPSHOT_ID,
    pack_git_sha: resolvePackGitSha(ROOT),
    pack_content_sha: resolvePackContentSha(ROOT),
    eval_set_sha: digestEvalParts(ACTIVE.map(tc => `${tc.id}:${tc.prompt}:${JSON.stringify(tc.checks)}`)),
  },
  executeTrial: async (runIndex) => {
    const packRes = await runMode('pack', PACK_OVERLAY, runIndex, BASE_PORT + (runIndex - 1) * 2)
    lastPackCases = packRes.caseResults
    lastPackQuotaAuthErrors = packRes.quotaAuthErrorCount
    allPackEntries.push(...packRes.entries)
    if (!COMPARE_VANILLA) {
      return { pass: packRes.pass, failures: packRes.failures, score: packRes.score }
    }
    const vanRes = await runMode('vanilla', vanillaOverlayPath, runIndex, BASE_PORT + (runIndex - 1) * 2 + 1)
    lastVanillaCases = vanRes.caseResults
    const comparison = comparePairedEvalRuns(vanRes.caseResults, packRes.caseResults)
    console.log(
      `  [compare r${runIndex}] vanilla=${comparison.vanillaPass}/${comparison.n} (${(comparison.vanillaRate * 100).toFixed(1)}%) `
      + `vs pack=${comparison.packPass}/${comparison.n} (${(comparison.packRate * 100).toFixed(1)}%) `
      + `delta=${(comparison.deltaPassRate * 100).toFixed(1)}% `
      + `packOnlyWins=[${comparison.packOnlyWins.join(',')}] vanillaOnlyWins=[${comparison.vanillaOnlyWins.join(',')}]`,
    )
    return {
      pass: packRes.pass && comparison.packLift,
      failures: [
        ...packRes.failures,
        ...(comparison.packLift ? [] : [`pack 未优于 vanilla（delta=${comparison.deltaPassRate}）`]),
      ],
      score: packRes.score,
    }
  },
})

mkdirSync(SPOTCHECK_DIR, { recursive: true })
const spotcheckPath = join(SPOTCHECK_DIR, 'eval-ai-spotcheck.md')
writeFileSync(
  spotcheckPath,
  renderAiBlindSpotcheckPacket({
    recordedAt: new Date().toISOString(),
    model: MODEL_SNAPSHOT_ID,
    modeLabel: COMPARE_VANILLA ? 'pack vs vanilla' : 'pack',
    entries: allPackEntries,
  }),
  'utf8',
)

const perSeam: Record<string, { total: number; passed: number; avgScore: number }> = {}
for (const entry of allPackEntries) {
  const bucket = perSeam[entry.testCase.seam] ?? { total: 0, passed: 0, avgScore: 0 }
  bucket.total += 1
  if (entry.grade.ok && entry.transcriptOk) bucket.passed += 1
  bucket.avgScore += entry.grade.score
  perSeam[entry.testCase.seam] = bucket
}
for (const bucket of Object.values(perSeam)) {
  bucket.avgScore = bucket.total === 0 ? 0 : Number((bucket.avgScore / bucket.total).toFixed(3))
}

const outJsonPath = runOpts.jsonPath ?? join(SPOTCHECK_DIR, 'eval-ai-runs.json')
mkdirSync(dirname(outJsonPath), { recursive: true })
const comparison = COMPARE_VANILLA && lastVanillaCases.length > 0
  ? comparePairedEvalRuns(lastVanillaCases, lastPackCases)
  : null
const report = {
  ...summary,
  sourceCasesPath: blindPath === null ? 'tests/fixtures/producer-fidelity/cases.json' : '<external-blind>',
  seamFilter: SEAM_FILTER,
  totalCases: ACTIVE.length,
  perSeam,
  caseResults: lastPackCases,
  ...(comparison === null ? {} : { vanillaVsPack: comparison, vanillaCaseResults: lastVanillaCases }),
  spotcheckPath,
}
finalizeProbeRunSummary(summary, {
  jsonRequested: runOpts.jsonRequested,
  jsonPath: null,
  defaultJsonPath: join(SPOTCHECK_DIR, 'eval-ai-summary.json'),
})
writeFileSync(outJsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

const totalPassed = lastPackCases.filter(c => c.pass).length
console.log(`\neval-ai: pack=${totalPassed}/${ACTIVE.length} perSeam=${JSON.stringify(perSeam)} spotcheck=${spotcheckPath} json=${outJsonPath}`)
if (lastPackQuotaAuthErrors > 0 && ACTIVE.length > 0) {
  console.error(`eval-ai: ${lastPackQuotaAuthErrors}/${ACTIVE.length} 题因配额/鉴权错误中止（model=${MODEL_SNAPSHOT_ID}）——结果不完整，按未跑退出（未跑 ≠ 评测红）`)
  process.exit(2)
}
process.exit(summary.allPassed ? 0 : 1)
