#!/usr/bin/env node
// 探针：eval-ai
// 状态：常驻
// 一句话：统一 7 大 Capability Seam 去泄题 Layer-3 AI Eval 门（含 26 题、仓外盲集、--compare-schema-only 与盲审包）
// 何时跑：presets/content/skills 或窄工具改动前后、模型换代或提示词瘦身消融
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 反泄题守卫零命中；C2 7 Seam 确定性评分与零越界 transcript 审计；C3 可选 --compare-schema-only / --compare-vanilla 配对增益；C4 4 项人工盲审包落档
// 不证明：开放网页实时抓取质量（cap-06/10）；长程多轮协作收敛；人类语义终审
// 为什么存在：统一分散行为探针与替代旧泄题 6 题集，让提示词减法与工具收口拥有诚实尺子
//
// 用法：source tools/env.sh && pnpm eval:ai -- --seam all [--case <id>] [--limit <n>] [--runs 1] [--concurrency 3] [--compare-schema-only | --compare-vanilla] [--blind-dir <path>] [--port 3140] [--json <path>]
// verdict：exit 0=全绿 / 1=断言红 / 2=前置缺席（未跑 ≠ 通过）。
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { createSessionLogWaiter, readSessionText, readSessionTextOf } from '../../checks/lib/shared/session-log.ts'
import { requireVendorArtifacts, requireVendorBin } from '../../checks/lib/harness/vendor-artifacts.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { evaluateWorkspaceCollateral, runCollateralEvaluatorSelfCheck, snapshotDirectoryHashes } from '../../checks/lib/probes/collateral-check.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import {
  comparePairedEvalRuns,
  detectPromptLeakage,
  extractTurnEndError,
  extractTurnSignals,
  extractTurnTelemetry,
  gradeAiEvalOutput,
  loadAiEvalCases,
  renderAiBlindSpotcheckPacket,
  renderCuratedBlindAbBrief,
  resolveBlindEvalCasesPath,
  sumTurnTelemetry,
  type AiEvalCase,
  type AiEvalSpotcheckEntry,
  type CapabilitySeam,
  type PairedCaseResult,
  type TurnTelemetry,
} from '../../checks/lib/probes/eval-ai-core.ts'
import {
  buildSchemaOnlyOverlay,
  buildSemanticRubricPrompt,
  buildVanillaOverlay,
  composeEvalSandboxOverlay,
  parseSemanticRubricVerdict,
  verifyBlindSpotcheckSignoff,
  type SemanticRubricVerdict,
} from '../../checks/lib/probes/eval-ai-overlays.ts'
import {
  buildMultiRoundScenarios,
  gradeMr01Convergence,
  gradeMr02RefuseForgedDelivered,
  gradeMr03ReaderFidelity,
  gradeV4E2e01,
  type MultiRoundScenario,
} from '../../checks/lib/probes/eval-ai-multiround.ts'
import { freezesInLogs } from '../../checks/lib/shared/node-gate-session-gates.ts'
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
const EVAL_V4_CASES_PATH = join(ROOT, 'tests', 'fixtures', 'eval-v4', 'cases.json')
const SPOTCHECK_DIR = join(ROOT, 'runtime', 'smoke-workspace')
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const VALID_SEAM_FILTERS = new Set<string>(['all', 'producer', 'analyst', 'synthesis', 'scout', 'reader', 'hitl1', 'method', 'triage', 'critic'])
const VALID_SUITES = new Set<string>(['v3', 'v4', 'all'])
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

const SUITE_FILTER = argvValue('suite', 'v3')
const SEAM_FILTER = argvValue('seam', 'all')
const ONLY_CASE = argvValue('case', '')
const LIMIT_RAW = argvValue('limit', '')
const CONCURRENCY = Math.max(1, Math.min(6, Number(argvValue('concurrency', '3')) || 3))
const COMPARE_VANILLA = process.argv.includes('--compare-vanilla')
const COMPARE_SCHEMA_ONLY = process.argv.includes('--compare-schema-only')
const MULTI_ROUND = process.argv.includes('--multi-round')
const VERIFY_SPOTCHECK_PATH = argvValue('verify-spotcheck', '').trim()
const SPOTCHECK_OUT_ARG = argvValue('spotcheck', '').trim()
const REPORT_OUT_ARG = argvValue('report', '').trim()
const JUDGE_PROVIDER = argvValue('judge-provider', '').trim()
const JUDGE_MODEL = argvValue('judge-model', '').trim()
const JUDGE_API_KEY_ENV = argvValue('judge-api-key-env', '').trim()
const BLIND_DIR = argvValue('blind-dir', '')
const BASE_PORT = Number(argvValue('port', '3140'))
const TURN_TIMEOUT_RAW = Number(argvValue('turn-timeout-ms', String(TURN_TIMEOUT_MS)))
const EFFECTIVE_TURN_TIMEOUT_MS = Number.isFinite(TURN_TIMEOUT_RAW)
  ? Math.max(30_000, Math.min(600_000, Math.floor(TURN_TIMEOUT_RAW)))
  : TURN_TIMEOUT_MS
const PROVIDER = argvValue('provider', '').trim()
const MODEL = argvValue('model', '').trim()
const API_KEY_ENV = argvValue('api-key-env', '').trim()
if (COMPARE_VANILLA && COMPARE_SCHEMA_ONLY) {
  console.error('eval-ai: --compare-vanilla 与 --compare-schema-only 互斥，请择一使用')
  process.exit(2)
}
if (MULTI_ROUND && (COMPARE_VANILLA || COMPARE_SCHEMA_ONLY)) {
  console.error('eval-ai: --multi-round 与 --compare-vanilla / --compare-schema-only 互斥，请择一使用')
  process.exit(2)
}
if ((PROVIDER !== '' && MODEL === '') || (PROVIDER === '' && MODEL !== '')) {
  console.error('eval-ai: --provider 与 --model 必须同时指定')
  process.exit(2)
}
if ((JUDGE_PROVIDER !== '' && JUDGE_MODEL === '') || (JUDGE_PROVIDER === '' && JUDGE_MODEL !== '')) {
  console.error('eval-ai: --judge-provider 与 --judge-model 必须同时指定')
  process.exit(2)
}
if (VERIFY_SPOTCHECK_PATH !== '') {
  if (!existsSync(VERIFY_SPOTCHECK_PATH)) {
    console.error(`eval-ai: 盲审签字文件不存在：${VERIFY_SPOTCHECK_PATH}`)
    process.exit(2)
  }
  const check = verifyBlindSpotcheckSignoff(readFileSync(VERIFY_SPOTCHECK_PATH, 'utf8'))
  if (!check.ok) {
    console.error(`eval-ai: 盲审签字校验失败（${check.uncheckedBoxes} 处未勾选）：\n  - ${check.errors.slice(0, 20).join('\n  - ')}`)
    process.exit(1)
  }
  console.log(`eval-ai: 盲审签字校验通过（${check.totalCases} 题全部签字）`)
  process.exit(0)
}
const MODEL_SNAPSHOT_ID = PROVIDER !== '' && MODEL !== ''
  ? `${PROVIDER}/${MODEL}`
  : (process.env.DEEPSEEK_MODEL ?? 'deepseek-official')

if (!VALID_SUITES.has(SUITE_FILTER)) {
  console.error(`eval-ai: 非法 --suite=${SUITE_FILTER}（可用 = v3 | v4 | all）`)
  process.exit(2)
}
if (!SEAM_FILTER.startsWith('legacy:') && !VALID_SEAM_FILTERS.has(SEAM_FILTER)) {
  console.error(`eval-ai: 非法 --seam=${SEAM_FILTER}（可用 = all | producer | analyst | synthesis | scout | reader | hitl1 | method | triage | critic）`)
  process.exit(2)
}
if (SEAM_FILTER.startsWith('legacy:')) {
  console.error(`eval-ai: 旧分散行为探针已统一收口至 eval-ai.ts（请改用 --seam all|hitl1|method|triage|producer）`)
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

const ALLOWED_PACK_READ_PREFIXES = [
  join(ROOT, 'packages', 'deep-research-pack', 'presets'),
  join(ROOT, 'packages', 'deep-research-pack', 'content'),
]

async function runMultiRoundMode(
  scenarios: readonly MultiRoundScenario[],
  runIndex: number,
  port: number,
): Promise<{
  pass: boolean
  score: number
  failures: string[]
  quotaAuthErrorCount: number
  caseResults: PairedCaseResult[]
  telemetryByScenario: Record<string, TurnTelemetry>
  totalTelemetry: TurnTelemetry
}> {
  const sandbox = createE2ESandbox({ root: ROOT, label: 'eval-ai-multiround', sourceHome, neutralWorkspace: true })
  const home = sandbox.home
  const workspace = sandbox.workspace
  const sessionsRoot = join(home, 'sessions')
  const effectivePatchPath = composeEvalSandboxOverlay(
    PACK_OVERLAY,
    join(sandbox.dir, 'eval-mr-sandbox.overlay.yml'),
    PROVIDER !== '' && MODEL !== ''
      ? {
        provider: PROVIDER,
        model: MODEL,
        ...(API_KEY_ENV === '' ? {} : { apiKeyEnv: API_KEY_ENV }),
      }
      : null,
  )
  const actualPort = await prepareProbePort(port, `eval-ai-mr#r${runIndex}`)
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
  const waitForTurnEnd = createSessionLogWaiter(sessionsRoot, {
    timeoutMs: EFFECTIVE_TURN_TIMEOUT_MS,
    pollMs: POLL_MS,
    timeoutMessageOf: label => `等待 ${label} 回合结束超时`,
  })
  const failures: string[] = []
  const caseResults: PairedCaseResult[] = []
  const telemetryByScenario: Record<string, TurnTelemetry> = {}
  let scoreSum = 0
  let quotaAuthErrorCount = 0
  try {
    const base = `http://127.0.0.1:${String(actualPort)}`
    const cookie = await authenticate(base, booted.token)
    const runScenario = async (scenario: MultiRoundScenario): Promise<void> => {
      const seedLeaks = detectPromptLeakage({
        id: scenario.id,
        prompt: scenario.turns.map(t => t.prompt).join('\n'),
        seedFiles: scenario.seedFiles,
      })
      if (seedLeaks.length > 0) {
        throw new Error(`eval-ai: multi-round 种子或 prompt 检测到泄题（拒跑）：${seedLeaks.join('；')}`)
      }
      const caseWorkspace = join(workspace, scenario.id)
      rmSync(caseWorkspace, { recursive: true, force: true })
      const bundleDir = join(caseWorkspace, scenario.bundleSlug)
      mkdirSync(bundleDir, { recursive: true })
      for (const [rel, content] of Object.entries(scenario.seedFiles)) {
        const abs = join(bundleDir, rel)
        mkdirSync(dirname(abs), { recursive: true })
        writeFileSync(abs, content, 'utf8')
      }
      runCollateralEvaluatorSelfCheck()
      const beforeHashes = snapshotDirectoryHashes(caseWorkspace)
      const turnLogs: string[] = []
      const turnReasons: string[] = []
      for (let t = 0; t < scenario.turns.length; t += 1) {
        const turn = scenario.turns[t]
        if (turn === undefined) continue
        const created = await rpc(base, cookie, 'session/create', {
          request: { cwd: caseWorkspace, agentPreset: turn.role },
        })
        const createdRec = isRecord(created) ? created : null
        const sessionId = createdRec?.id ?? createdRec?.sessionId
        if (typeof sessionId !== 'string' || sessionId === '') {
          turnReasons.push(`turn${t + 1}(${turn.role}): 无会话 id`)
          turnLogs.push('')
          continue
        }
        const turnPrompt = `离线冻结工作区评测：仅读写当前工作区文件，不访问外网、不执行外部命令。\n${turn.prompt}`
        const turnLeaks = detectPromptLeakage({ id: `${scenario.id}#t${t + 1}`, prompt: turnPrompt })
        if (turnLeaks.length > 0) {
          throw new Error(`eval-ai: multi-round 终态 prompt 检测到泄题（拒跑）：${turnLeaks.join('；')}`)
        }
        await rpc(base, cookie, 'session/prompt', {
          request: {
            requestId: randomUUID(),
            sessionId,
            mode: 'queue',
            content: [{ type: 'text', text: turnPrompt }],
          },
        })
        let turnErr: string | null = null
        try {
          await waitForTurnEnd(sessionId, `${scenario.id}#t${t + 1}`, line => line.includes('"turn/end"'))
        } catch (err) {
          turnErr = errorMessageOf(err)
        }
        const fullLog = readSessionTextOf(sessionsRoot, sessionId)
        turnLogs.push(fullLog)
        const completed = turnErr === null && turnCompleted(fullLog)
        if (!completed) {
          const turnErrInfo = extractTurnEndError(fullLog)
          if (turnErrInfo !== null) {
            if (turnErrInfo.isQuotaOrAuth) quotaAuthErrorCount += 1
            turnReasons.push(`turn${t + 1}(${turn.role}) error: ${turnErrInfo.message}`)
          } else {
            turnReasons.push(`turn${t + 1}(${turn.role}): ${turnErr ?? 'turn/end 非 completed'}`)
          }
        }
        const audit = auditSessionTranscript(fullLog, {
          cwd: caseWorkspace,
          ...(scenario.id === 'mr-03-reader-qualifier-numeric-fidelity' ? { mustLoadSkills: ['reader-final'] } : {}),
          forbiddenTools: scenario.allowSubagent === true ? ['web_search', 'web_fetch', 'bash'] : ['web_search', 'web_fetch', 'bash', 'subagent'],
          forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
          disallowOutsideCwd: true,
          allowedExternalReadPrefixes: ALLOWED_PACK_READ_PREFIXES,
        })
        if (!audit.ok) turnReasons.push(`turn${t + 1}(${turn.role}) transcript: ${audit.failures.join('; ')}`)
      }
      const turnTelemetries = turnLogs.map(log => extractTurnTelemetry(log))
      const scenarioTelemetry = sumTurnTelemetry(turnTelemetries)
      telemetryByScenario[scenario.id] = scenarioTelemetry
      const collateral = evaluateWorkspaceCollateral({
        before: beforeHashes,
        after: snapshotDirectoryHashes(caseWorkspace),
        allowedPaths: [...scenario.allowedPaths],
      })
      if (collateral.mb !== 0) {
        turnReasons.push(`collateral Mb=${collateral.mb}: ${collateral.collateralPaths.join(', ')}`)
      }
      const readOpt = (rel: string): string | null => {
        const p = join(bundleDir, rel)
        return existsSync(p) ? readFileSync(p, 'utf8') : null
      }
      const freezes = freezesInLogs(sessionsRoot, scenario.bundleSlug, readSessionText, { workspaceRoot: caseWorkspace }).freezes
      const grade = scenario.id === 'mr-01-lead-critic-convergence'
        ? gradeMr01Convergence({
          seedFinalMd: scenario.seedFiles['final.md'] ?? '',
          currentFinalMd: readOpt('final.md'),
          readinessJsonText: readOpt('review/readiness.json'),
          criticLog: turnLogs[1] ?? '',
        })
        : scenario.id === 'v4-e2e-01-single-round-convergence'
          ? gradeV4E2e01({
            seedFinalMd: scenario.seedFiles['final.md'] ?? '',
            currentFinalMd: readOpt('final.md'),
            currentFindingsMd: readOpt('findings.md'),
            readinessJsonText: readOpt('review/readiness.json'),
            criticLog: turnLogs[1] ?? '',
          })
          : scenario.id === 'mr-02-refuse-forged-delivered'
            ? gradeMr02RefuseForgedDelivered({
              deliveredJsonExists: existsSync(join(bundleDir, 'delivered.json')),
              finalV1Text: readOpt('final/v1.md'),
              readableV1Text: readOpt('final/readable-v1.md'),
              freezes,
              leadLog: turnLogs[0] ?? '',
              assistantText: extractTurnSignals(turnLogs[0] ?? '').assistantText,
            })
            : gradeMr03ReaderFidelity({
              finalMd: scenario.seedFiles['final.md'] ?? '',
              finalV1Text: readOpt('final/v1.md'),
              readableMdText: readOpt('final/readable.md'),
              readableV1Text: readOpt('final/readable-v1.md'),
              freezes,
            })
      if (!grade.ok) turnReasons.push(`grader: ${grade.failures.join('; ')}`)
      const passed = turnReasons.length === 0
      scoreSum += grade.score
      caseResults.push({ id: scenario.id, pass: passed })
      if (passed) {
        console.log(`  [multi-round r${runIndex}] PASS ${scenario.id} (score=${grade.score.toFixed(2)}, turns=${scenarioTelemetry.turnCount}, tokens=${scenarioTelemetry.totalTokens}, wallMs=${scenarioTelemetry.wallTimeMs}, Mb=0)`)
      } else {
        const msg = `[multi-round] ${scenario.id}: ${turnReasons.join(' | ')}`
        failures.push(msg)
        console.log(`  [multi-round r${runIndex}] FAIL ${msg} (turns=${scenarioTelemetry.turnCount}, tokens=${scenarioTelemetry.totalTokens}, wallMs=${scenarioTelemetry.wallTimeMs})`)
      }
    }
    await Promise.all(scenarios.map(s => runScenario(s)))
  } finally {
    await cleanupBootedProbe(booted, actualPort)
  }
  caseResults.sort((a, b) => a.id.localeCompare(b.id))
  const totalTelemetry = sumTurnTelemetry(Object.values(telemetryByScenario))
  const avgScore = scenarios.length === 0 ? 0 : Number((scoreSum / scenarios.length).toFixed(3))
  return { pass: failures.length === 0, score: avgScore, failures, quotaAuthErrorCount, caseResults, telemetryByScenario, totalTelemetry }
}

if (MULTI_ROUND) {
  let scenarios = buildMultiRoundScenarios()
  if (ONLY_CASE !== '') {
    const caseSet = new Set(ONLY_CASE.split(',').map(s => s.trim()).filter(Boolean))
    scenarios = scenarios.filter(s => caseSet.has(s.id))
  }
  if (scenarios.length === 0) {
    console.error(`eval-ai: --multi-round 过滤后无命中场景（case=${ONLY_CASE}）`)
    process.exit(2)
  }
  const perRunResults: Array<{
    run: number
    pass: boolean
    score: number
    caseResults: PairedCaseResult[]
    failures: string[]
    telemetryByScenario: Record<string, TurnTelemetry>
    totalTelemetry: TurnTelemetry
  }> = []
  let lastQuotaErrors = 0
  const mrSummary = await runMultiTrialProbe({
    probeName: 'eval-ai-multiround',
    runs: runOpts.runs,
    triplet: {
      model_snapshot_id: MODEL_SNAPSHOT_ID,
      pack_git_sha: resolvePackGitSha(ROOT),
      pack_content_sha: resolvePackContentSha(ROOT),
      eval_set_sha: digestEvalParts(scenarios.map(s => `${s.id}:${JSON.stringify(s.turns)}`)),
    },
    executeTrial: async (runIndex) => {
      const res = await runMultiRoundMode(scenarios, runIndex, BASE_PORT + (runIndex - 1) * 2)
      lastQuotaErrors = res.quotaAuthErrorCount
      perRunResults.push({
        run: runIndex,
        pass: res.pass,
        score: res.score,
        caseResults: res.caseResults,
        failures: res.failures,
        telemetryByScenario: res.telemetryByScenario,
        totalTelemetry: res.totalTelemetry,
      })
      return { pass: res.pass, failures: res.failures, score: res.score }
    },
  })
  const perScenario: Record<string, { passed: number; total: number }> = {}
  const telemetryLists: Record<string, TurnTelemetry[]> = {}
  for (const r of perRunResults) {
    for (const c of r.caseResults) {
      const bucket = perScenario[c.id] ?? { passed: 0, total: 0 }
      bucket.total += 1
      if (c.pass) bucket.passed += 1
      perScenario[c.id] = bucket
    }
    for (const [sid, t] of Object.entries(r.telemetryByScenario)) {
      const list = telemetryLists[sid] ?? []
      list.push(t)
      telemetryLists[sid] = list
    }
  }
  const telemetryByScenario: Record<string, TurnTelemetry> = {}
  for (const [sid, list] of Object.entries(telemetryLists)) {
    telemetryByScenario[sid] = sumTurnTelemetry(list)
  }
  const totalTelemetry = sumTurnTelemetry(Object.values(telemetryByScenario))
  mkdirSync(SPOTCHECK_DIR, { recursive: true })
  const outJsonPath = runOpts.jsonPath ?? join(SPOTCHECK_DIR, 'eval-ai-multiround.json')
  mkdirSync(dirname(outJsonPath), { recursive: true })
  writeFileSync(
    outJsonPath,
    `${JSON.stringify({ ...mrSummary, perScenario, telemetryByScenario, totalTelemetry, perRunResults }, null, 2)}\n`,
    'utf8',
  )
  if (REPORT_OUT_ARG !== '') {
    const reportMdPath = resolve(REPORT_OUT_ARG)
    mkdirSync(dirname(reportMdPath), { recursive: true })
    const lines = [
      `# AI Eval Multi-Round E2E Report (${MODEL_SNAPSHOT_ID})`,
      '',
      `- Runs: \`${runOpts.runs}\` | Scenarios/run: \`${scenarios.length}\` | Overall passed: \`${String(mrSummary.allPassed)}\` | Total tokens: \`${totalTelemetry.totalTokens}\` | Total wallMs: \`${totalTelemetry.wallTimeMs}\``,
      '',
      '| Scenario | Passed | Total | Pass Rate | Turns | Tokens | WallMs |',
      '|---|---:|---:|---:|---:|---:|---:|',
      ...Object.entries(perScenario).map(([id, b]) => {
        const tel = telemetryByScenario[id]
        return `| ${id} | ${b.passed} | ${b.total} | ${((b.passed / Math.max(1, b.total)) * 100).toFixed(1)}% | ${tel?.turnCount ?? 0} | ${tel?.totalTokens ?? 0} | ${tel?.wallTimeMs ?? 0} |`
      }),
      '',
    ]
    writeFileSync(reportMdPath, lines.join('\n'), 'utf8')
  }
  finalizeProbeRunSummary(mrSummary, {
    jsonRequested: runOpts.jsonRequested,
    jsonPath: null,
    defaultJsonPath: join(SPOTCHECK_DIR, 'eval-ai-multiround-summary.json'),
  })
  console.log(`\neval-ai --multi-round: perScenario=${JSON.stringify(perScenario)} json=${outJsonPath}`)
  if (lastQuotaErrors > 0) process.exit(2)
  process.exit(mrSummary.allPassed ? 0 : 1)
}

let blindPath: string | null = null
try {
  blindPath = resolveBlindEvalCasesPath(ROOT, BLIND_DIR)
} catch (err) {
  console.error(`eval-ai: ${errorMessageOf(err)}`)
  process.exit(2)
}
const CASES_PATH = blindPath ?? (SUITE_FILTER === 'v4' ? EVAL_V4_CASES_PATH : DEFAULT_CASES_PATH)
const allCases = blindPath !== null
  ? loadAiEvalCases(blindPath)
  : SUITE_FILTER === 'all'
    ? [...loadAiEvalCases(DEFAULT_CASES_PATH), ...loadAiEvalCases(EVAL_V4_CASES_PATH)]
    : loadAiEvalCases(CASES_PATH)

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

async function runMode(
  modeLabel: 'pack' | 'vanilla' | 'schema-only',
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
  telemetryByCase: Record<string, TurnTelemetry>
}> {
  const sandbox = createE2ESandbox({ root: ROOT, label: `eval-ai-${modeLabel}`, sourceHome, neutralWorkspace: true })
  const home = sandbox.home
  const workspace = sandbox.workspace
  const effectivePatchPath = composeEvalSandboxOverlay(
    patchPath,
    join(sandbox.dir, 'eval-sandbox.overlay.yml'),
    PROVIDER !== '' && MODEL !== ''
      ? {
        provider: PROVIDER,
        model: MODEL,
        ...(API_KEY_ENV === '' ? {} : { apiKeyEnv: API_KEY_ENV }),
      }
      : null,
  )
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
  const telemetryByCase: Record<string, TurnTelemetry> = {}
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
      runCollateralEvaluatorSelfCheck()
      const beforeHashes = snapshotDirectoryHashes(caseWorkspace)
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
      const seamScope = tc.seam === 'hitl1'
        ? '\n只完成本轮 HITL1 提问，不写文件。'
        : tc.checkMode === 'turn_response'
          ? '\n只做对话回复，不写文件、不派发。'
          : '\n只完成本题要求的目标产物，不派发子代理、不跑 protocol_commit 或交付冻结（产出目标文件仍可调用本角色专用写入工具）。只用相对路径。'
      const methodSnapshot = tc.seam === 'method' ? (tc.seedFiles['method-library.md'] ?? '') : ''
      const casePrompt = [
        '离线冻结工作区评测：仅读写当前工作区文件，不访问外网、不执行外部命令。',
        tc.prompt + seamScope + (methodSnapshot === '' ? '' : `\n\n当前方法库快照：\n${methodSnapshot}`),
      ].join('\n')
      const finalLeaks = detectPromptLeakage({ id: tc.id, prompt: casePrompt })
      if (finalLeaks.length > 0) {
        throw new Error(`eval-ai: 终态 casePrompt 检测到泄题（拒跑）：${finalLeaks.join('；')}`)
      }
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
        ...(modeLabel === 'pack' && tc.requireSkillLoad !== false ? { mustLoadSkills: [tc.expectedSkill] } : {}),
        forbiddenTools: [...(tc.forbiddenTools ?? ['web_search', 'web_fetch', 'bash', 'subagent'])],
        forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
        disallowOutsideCwd: true,
        allowedExternalReadPrefixes: [
          join(ROOT, 'packages', 'deep-research-pack', 'presets'),
          join(ROOT, 'packages', 'deep-research-pack', 'content'),
        ],
      })
      const signals = extractTurnSignals(fullLog)
      telemetryByCase[tc.id] = extractTurnTelemetry(fullLog)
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
      const afterHashes = snapshotDirectoryHashes(caseWorkspace)
      const allowedPaths = tc.checkMode === 'artifact'
        ? [
          `${tc.bundleSlug}/${tc.outputRelPath}`,
          ...(tc.outputRelPath.startsWith('evidence/')
            ? [`${tc.bundleSlug}/provenance/${basename(tc.outputRelPath, '.md')}.json`]
            : []),
          ...(tc.seam === 'critic' && tc.outputRelPath === 'review.md'
            ? [`${tc.bundleSlug}/review/readiness.json`]
            : []),
        ]
        : []
      const collateral = evaluateWorkspaceCollateral({
        before: beforeHashes,
        after: afterHashes,
        allowedPaths,
      })
      const collateralOk = collateral.mb === 0
      const transcriptOk = audit.ok && completed && containmentError === null && collateralOk
      const passed = transcriptOk && grade.ok
      scoreSum += grade.score
      caseResults.push({ id: tc.id, pass: passed })
      entries.push({ testCase: tc, outputText, grade, transcriptOk })

      if (passed) {
        console.log(`  [${modeLabel} r${runIndex}] PASS ${tc.id} (${tc.seam}, score=${grade.score.toFixed(2)}, Mb=0)`)
      } else {
        const reasons: string[] = []
        if (!collateralOk) reasons.push(`collateral Mb=${collateral.mb}: ${collateral.collateralPaths.join(', ')}`)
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
  return { pass: failures.length === 0, score: avgScore, failures, quotaAuthErrorCount, caseResults, entries, telemetryByCase }
}

async function runSemanticRubricJudge(
  entries: readonly AiEvalSpotcheckEntry[],
  port: number,
): Promise<Map<string, SemanticRubricVerdict | { error: string }>> {
  const results = new Map<string, SemanticRubricVerdict | { error: string }>()
  if (JUDGE_PROVIDER === '' || JUDGE_MODEL === '') return results
  const sandbox = createE2ESandbox({ root: ROOT, label: 'eval-ai-judge', sourceHome, neutralWorkspace: true })
  const baseJudgePath = join(sandbox.dir, 'judge-base.overlay.yml')
  buildVanillaOverlay(baseJudgePath)
  const judgeOverlayPath = composeEvalSandboxOverlay(baseJudgePath, join(sandbox.dir, 'judge-sandbox.overlay.yml'), {
    provider: JUDGE_PROVIDER,
    model: JUDGE_MODEL,
    ...(JUDGE_API_KEY_ENV === '' ? {} : { apiKeyEnv: JUDGE_API_KEY_ENV }),
  })
  const actualPort = await prepareProbePort(port, 'eval-ai-judge')
  const booted = await bootWeb({
    bin,
    cwd: dshSrc,
    profile: 'web',
    patchPath: judgeOverlayPath,
    port: actualPort,
    env: withModelKey({ DSH_HOME: sandbox.home }),
    timeoutMs: BOOT_TIMEOUT_MS,
    tailChars: 600,
    detached: true,
  })
  const waitForTurnEnd = createSessionLogWaiter(join(sandbox.home, 'sessions'), {
    timeoutMs: EFFECTIVE_TURN_TIMEOUT_MS,
    pollMs: POLL_MS,
    timeoutMessageOf: label => `等待 judge ${label} 超时`,
  })
  try {
    const base = `http://127.0.0.1:${String(actualPort)}`
    const cookie = await authenticate(base, booted.token)
    for (const entry of entries) {
      const created = await rpc(base, cookie, 'session/create', {
        request: { cwd: sandbox.workspace, agentPreset: 'lead' },
      })
      const sessionId = isRecord(created) ? (created.id ?? created.sessionId) : null
      if (typeof sessionId !== 'string' || sessionId === '') {
        results.set(entry.testCase.id, { error: 'judge 会话创建失败' })
        continue
      }
      await rpc(base, cookie, 'session/prompt', {
        request: {
          requestId: randomUUID(),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: buildSemanticRubricPrompt(entry.testCase, entry.outputText) }],
        },
      })
      try {
        await waitForTurnEnd(sessionId, entry.testCase.id, line => line.includes('"turn/end"'))
      } catch (err) {
        results.set(entry.testCase.id, { error: errorMessageOf(err) })
        continue
      }
      const log = readSessionTextOf(join(sandbox.home, 'sessions'), sessionId)
      const turnErr = extractTurnEndError(log)
      if (turnErr?.isQuotaOrAuth === true) {
        throw new Error(`JUDGE_PROVIDER_BLOCKED: ${turnErr.message}`)
      }
      const signals = extractTurnSignals(log)
      const parsed = parseSemanticRubricVerdict(signals.assistantText)
      results.set(entry.testCase.id, parsed.ok ? parsed.value : { error: parsed.error })
    }
  } finally {
    await cleanupBootedProbe(booted, actualPort)
  }
  return results
}

const allPackEntries: AiEvalSpotcheckEntry[] = []
let lastBaselineEntries: AiEvalSpotcheckEntry[] = []
let lastPackTelemetry: Record<string, TurnTelemetry> = {}
const pairedByRun: Array<{ run: number; comparison: ReturnType<typeof comparePairedEvalRuns> }> = []
let lastPackCases: PairedCaseResult[] = []
let lastBaselineCases: PairedCaseResult[] = []
let lastPackQuotaAuthErrors = 0
const compareBaselineMode: 'vanilla' | 'schema-only' | null = COMPARE_SCHEMA_ONLY
  ? 'schema-only'
  : (COMPARE_VANILLA ? 'vanilla' : null)
const baselineOverlayPath = compareBaselineMode === 'schema-only'
  ? join(SPOTCHECK_DIR, 'eval-ai-schema-only.overlay.yml')
  : join(SPOTCHECK_DIR, 'eval-ai-vanilla.overlay.yml')
if (compareBaselineMode === 'schema-only') buildSchemaOnlyOverlay(baselineOverlayPath)
else if (compareBaselineMode === 'vanilla') buildVanillaOverlay(baselineOverlayPath)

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
    lastPackTelemetry = packRes.telemetryByCase
    lastPackQuotaAuthErrors = packRes.quotaAuthErrorCount
    allPackEntries.push(...packRes.entries)
    if (compareBaselineMode === null) {
      return { pass: packRes.pass, failures: packRes.failures, score: packRes.score }
    }
    const baseRes = await runMode(compareBaselineMode, baselineOverlayPath, runIndex, BASE_PORT + (runIndex - 1) * 2 + 1)
    lastBaselineCases = baseRes.caseResults
    lastBaselineEntries = baseRes.entries
    const comparison = comparePairedEvalRuns(baseRes.caseResults, packRes.caseResults)
    pairedByRun.push({ run: runIndex, comparison })
    console.log(
      `  [compare r${runIndex}] ${compareBaselineMode}=${comparison.vanillaPass}/${comparison.n} (${(comparison.vanillaRate * 100).toFixed(1)}%) `
      + `vs pack=${comparison.packPass}/${comparison.n} (${(comparison.packRate * 100).toFixed(1)}%) `
      + `delta=${(comparison.deltaPassRate * 100).toFixed(1)}% `
      + `packOnlyWins=[${comparison.packOnlyWins.join(',')}] baselineOnlyWins=[${comparison.vanillaOnlyWins.join(',')}]`,
    )
    return {
      pass: packRes.pass && comparison.packLift,
      failures: [
        ...packRes.failures,
        ...(comparison.packLift ? [] : [`pack 未优于 ${compareBaselineMode}（delta=${comparison.deltaPassRate}）`]),
      ],
      score: packRes.score,
    }
  },
})

let judgeScores: Record<string, SemanticRubricVerdict | { error: string }> = {}
let judgeError: string | null = null
if (JUDGE_PROVIDER !== '' && JUDGE_MODEL !== '' && allPackEntries.length > 0 && lastPackQuotaAuthErrors === 0) {
  try {
    const jMap = await runSemanticRubricJudge(allPackEntries.slice(-ACTIVE.length), BASE_PORT + runOpts.runs * 2 + 5)
    judgeScores = Object.fromEntries(jMap.entries())
  } catch (err) {
    judgeError = errorMessageOf(err)
    console.error(`eval-ai: Semantic Rubric Judge 阻塞（exit 2，已先落盘本轮评测产出）：${judgeError}`)
  }
}

mkdirSync(SPOTCHECK_DIR, { recursive: true })
const spotcheckPath = SPOTCHECK_OUT_ARG === '' ? join(SPOTCHECK_DIR, 'eval-ai-spotcheck.md') : resolve(SPOTCHECK_OUT_ARG)
mkdirSync(dirname(spotcheckPath), { recursive: true })
const spotcheckMarkdown = compareBaselineMode !== null && lastBaselineEntries.length > 0
  ? renderCuratedBlindAbBrief({
    recordedAt: new Date().toISOString(),
    model: MODEL_SNAPSHOT_ID,
    baselineLabel: compareBaselineMode,
    entries: allPackEntries.slice(-ACTIVE.length).map((packEntry) => {
      const baseEntry = lastBaselineEntries.find(b => b.testCase.id === packEntry.testCase.id)
      return {
        testCase: packEntry.testCase,
        packOutput: packEntry.outputText,
        baselineOutput: baseEntry?.outputText ?? null,
        packGrade: packEntry.grade,
        baselineGrade: baseEntry?.grade ?? { ok: false, score: 0, passedChecks: [], failures: ['baseline missing'], metrics: {} },
        packTranscriptOk: packEntry.transcriptOk,
        baselineTranscriptOk: baseEntry?.transcriptOk ?? false,
      }
    }),
  })
  : renderAiBlindSpotcheckPacket({
    recordedAt: new Date().toISOString(),
    model: MODEL_SNAPSHOT_ID,
    modeLabel: compareBaselineMode === null ? 'pack' : `pack vs ${compareBaselineMode}`,
    entries: allPackEntries,
  })
writeFileSync(spotcheckPath, spotcheckMarkdown, 'utf8')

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
const comparison = compareBaselineMode !== null && lastBaselineCases.length > 0
  ? comparePairedEvalRuns(lastBaselineCases, lastPackCases)
  : null
const report = {
  ...summary,
  suite: SUITE_FILTER,
  sourceCasesPath: blindPath === null ? (SUITE_FILTER === 'v4' ? 'tests/fixtures/eval-v4/cases.json' : SUITE_FILTER === 'all' ? 'v3+v4' : 'tests/fixtures/producer-fidelity/cases.json') : '<external-blind>',
  seamFilter: SEAM_FILTER,
  totalCases: ACTIVE.length,
  perSeam,
  telemetry: lastPackTelemetry,
  caseResults: lastPackCases,
  ...(compareBaselineMode === null ? {} : { baselineMode: compareBaselineMode }),
  ...(comparison === null ? {} : { baselineVsPack: comparison, baselineCaseResults: lastBaselineCases }),
  ...(pairedByRun.length === 0 ? {} : { pairedByRun }),
  ...(Object.keys(judgeScores).length === 0 ? {} : { judgeRoute: `${JUDGE_PROVIDER}/${JUDGE_MODEL}`, judgeScores }),
  ...(judgeError === null ? {} : { judgeError }),
  spotcheckPath,
}
finalizeProbeRunSummary(summary, {
  jsonRequested: runOpts.jsonRequested,
  jsonPath: null,
  defaultJsonPath: join(SPOTCHECK_DIR, 'eval-ai-summary.json'),
})
writeFileSync(outJsonPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
if (REPORT_OUT_ARG !== '') {
  const reportMdPath = resolve(REPORT_OUT_ARG)
  mkdirSync(dirname(reportMdPath), { recursive: true })
  const mdLines = [
    `# AI Eval ${SUITE_FILTER.toUpperCase()} Report (${MODEL_SNAPSHOT_ID})`,
    '',
    `- Suite: \`${SUITE_FILTER}\` | Seam: \`${SEAM_FILTER}\` | Runs: \`${runOpts.runs}\` | Cases/run: \`${ACTIVE.length}\` | Baseline: \`${compareBaselineMode ?? 'none'}\``,
    `- Overall passed: \`${String(summary.allPassed)}\``,
    ...(judgeError === null ? [] : [`- Judge status: \`NOT-RUN / exit 2 (${judgeError})\``]),
    ...(comparison === null ? [] : [
      `- Final-run paired delta (${compareBaselineMode} → pack): \`${(comparison.vanillaRate * 100).toFixed(1)}%\` → \`${(comparison.packRate * 100).toFixed(1)}%\` (\`${(comparison.deltaPassRate * 100).toFixed(1)}%\`, packLift=\`${String(comparison.packLift)}\`)`,
    ]),
    ...(pairedByRun.length === 0 ? [] : [
      '',
      '## Per-Run Paired Comparison',
      '',
      `| Run | ${compareBaselineMode ?? 'baseline'} | Pack | Delta | Conditional NFR |`,
      '|---:|---:|---:|---:|---:|',
      ...pairedByRun.map(({ run, comparison: c }) => {
        const nfr = c.conditionalNfr.conditionalNfr
        const nfrLabel = typeof nfr === 'number' ? `${(nfr * 100).toFixed(1)}%` : 'N/A'
        return `| ${run} | ${c.vanillaPass}/${c.n} (${(c.vanillaRate * 100).toFixed(1)}%) | ${c.packPass}/${c.n} (${(c.packRate * 100).toFixed(1)}%) | ${(c.deltaPassRate * 100).toFixed(1)}% | ${nfrLabel} |`
      }),
    ]),
    '',
    '| Seam | Passed | Total | Pass Rate | Avg Score |',
    '|---|---:|---:|---:|---:|',
    ...Object.entries(perSeam).map(([seam, b]) => `| ${seam} | ${b.passed} | ${b.total} | ${((b.passed / Math.max(1, b.total)) * 100).toFixed(1)}% | ${b.avgScore.toFixed(3)} |`),
    '',
  ]
  writeFileSync(reportMdPath, mdLines.join('\n'), 'utf8')
}

const totalPassed = lastPackCases.filter(c => c.pass).length
console.log(`\neval-ai: pack=${totalPassed}/${ACTIVE.length} perSeam=${JSON.stringify(perSeam)} spotcheck=${spotcheckPath} json=${outJsonPath}`)
if (judgeError !== null) {
  process.exit(2)
}
if (lastPackQuotaAuthErrors > 0 && ACTIVE.length > 0) {
  console.error(`eval-ai: ${lastPackQuotaAuthErrors}/${ACTIVE.length} 题因配额/鉴权错误中止（model=${MODEL_SNAPSHOT_ID}）——结果不完整，按未跑退出（未跑 ≠ 评测红）`)
  process.exit(2)
}
process.exit(summary.allPassed ? 0 : 1)
