#!/usr/bin/env node
// 探针：critic-calibration-probe
// 状态：常驻
// 一句话：在 24 条真实历史 drt_* 埋雷校准集上实测 Critic（含 @deepseek-ai/dsh-llm-pi-ai 异源路线）混淆矩阵与 Youden J
// 何时跑：critic preset / claim-verdict skill / 模型升级或评委对比切换时
// 档位：真模型（DEEPSEEK_API_KEY 或 --judge-provider pi-ai；REAL_MODEL 闭集）
// 判据：C1 自检全过；C2 n_pos>0 且 n_neg>0；C3 Youden J >= 0.55；C4 若传 --baseline 则 ΔJ/ΔTPR/ΔTNR 防抵消门禁 PASS
// 不证明：开放网页实时抓取噪声（本探针使用冻结 fetched_source_text 隔离检索波动，专注判准率与过宽/过严偏向）
// 为什么存在：同模/弱判官误放或错杀在无混淆矩阵拆分前不可见，ΔJ 正负抵消会掩盖单侧退化
// 用法：source tools/env.sh && node probes/behavior/critic-calibration-probe.ts [--runs 1] [--limit 24] [--batch-size 6] [--seed str] [--rubric-inversion] [--judge-provider deepseek|pi-ai] [--pi-ai-provider moonshotai-cn] [--pi-ai-model kimi-k2.6] [--api-key-env KIMI_CN_API_KEY] [--baseline path] [--json out] [--report out]
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { objectOf } from '../../checks/lib/shared/unknown-readers.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { findSessionDir, readSessionText, resolveSessionLog } from '../../checks/lib/shared/session-log.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import {
  DEFAULT_CALIBRATION_THRESHOLDS,
  buildCalibrationBatchPrompt,
  buildInvertedCalibrationBatchPrompt,
  buildPiAiJudgeOverlay,
  computeFourWayAccuracy,
  confusionMatrixMetrics,
  detectCalibrationSourceLeakage,
  evaluateCalibrationDrift,
  evaluatePerCaseRegression,
  evaluateRubricInversion,
  parseCriticBatchVerdicts,
  parseInvertedCriticBatchVerdicts,
  planCalibrationOrder,
  resolveHoldoutCasesPath,
  runJudgeCalibrationSelfChecks,
  withoutCriticTools,
} from '../../checks/lib/probes/judge-calibration.ts'
import type {
  CalibrationBatchCase,
  CalibrationDriftVerdict,
  ConfusionMetrics,
  FourWayAccuracyMetrics,
  JudgeVerdict,
  PerCaseOutcome,
  PerCaseRegressionResult,
  RubricInversionResult,
} from '../../checks/lib/probes/judge-calibration.ts'
import { finalizeProbeRunSummary, parseProbeRunOptions, resolvePackContentSha, resolvePackGitSha, runMultiTrialProbe } from '../../checks/lib/probes/probe-runs.ts'
import {
  CALIBRATION_ALL_RUNS_HEADING,
  calibrationTrialFailuresOf,
  computeCalibrationEvalSetSha,
} from '../../checks/lib/probes/probe-contracts.ts'
import { requireFreshOverlay } from '../../checks/lib/shared/overlay-freshness.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import { yaml } from '../../checks/lib/test-infra/workspace-parsers.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'

const asRecord = objectOf

/** 读一个未知值的字段（非对象 → undefined）。 */
function recordFieldOf(value: unknown, field: string): unknown {
  const record = asRecord(value)
  return record === null ? undefined : record[field]
}

/** `unknown` 数组边界（避免 `Array.isArray` 的 `any[]` 收窄把元素访问变 any）。 */
const isUnknownArray = (value: unknown): value is unknown[] => Array.isArray(value)

/** 诊断文本：字符串原样；数字/布尔走 String；其余显式 JSON 序列化（不做 Object 默认 toString）。 */
function diagnosticTextOf(value: unknown, fallback: string): string {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return fallback
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

/** 事件 `type`。 */
function recordTypeOf(value: unknown): unknown {
  return recordFieldOf(value, 'type')
}

/** 事件 `data.turn`（run 的回合序号）。 */
function recordTurnOf(value: unknown): unknown {
  return recordFieldOf(recordFieldOf(value, 'data'), 'turn')
}

/** 事件 `data.<field>`。 */
function recordDataFieldOf(value: unknown, field: string): unknown {
  return recordFieldOf(recordFieldOf(value, 'data'), field)
}

/** 一条助手消息里的文本块（非 assistant/message 形状 → 空数组）。 */
function assistantTextBlocksOf(event: unknown): string[] {
  const content = recordFieldOf(recordFieldOf(recordFieldOf(event, 'data'), 'message'), 'content')
  if (!Array.isArray(content)) return []
  const blocks: string[] = []
  for (const block of content) {
    if (recordFieldOf(block, 'type') !== 'text') continue
    const text = recordFieldOf(block, 'text')
    if (typeof text === 'string') blocks.push(text)
  }
  return blocks
}

/** RPC 失败体的 `result.error.message`（非该形状 → null，由调用方 JSON 兜底）。 */
function rpcErrorMessageOf(body: unknown): string | null {
  const message = recordFieldOf(recordFieldOf(recordFieldOf(body, 'result'), 'error'), 'message')
  if (message === undefined || message === null) return null
  return diagnosticTextOf(message, '')
}

/** `session/create` 返回的会话 id（两种既有形态：`id` / `sessionId`）。 */
function sessionIdOf(value: unknown): string | null {
  const id = recordFieldOf(value, 'id')
  if (typeof id === 'string') return id
  const sessionId = recordFieldOf(value, 'sessionId')
  return typeof sessionId === 'string' ? sessionId : null
}

/** 校准语料单条（含预期标签与逐题明细展示字段）。 */
interface CorpusCase extends CalibrationBatchCase {
  expected_reject: boolean
  expected_verdict: string
  source_bundle: string
}

/** 单题判别明细（报告表格用）。 */
interface CollectedCase {
  case_id: string
  source_bundle: string
  expected_verdict: string
  expected_reject: boolean
  judge_verdict: string
  judge_reject: boolean
  judge_reason: string
  outcome: 'TP' | 'FN' | 'FP' | 'TN'
}

/** 单轮试验产物（details 进报告与基线对比）。 */
interface TrialOutcome {
  pass: boolean
  failures: string[]
  details: {
    metrics: ConfusionMetrics
    fourWay: FourWayAccuracyMetrics
    drift: CalibrationDriftVerdict | null
    perCase: CollectedCase[]
    perCaseRegression: PerCaseRegressionResult | null
    rubricInversion: RubricInversionResult | null
  }
}

/** 报告函数看到的多轮摘要面（覆盖全部轮次，避免末轮掩盖前轮失败）。 */
interface CalibrationSummaryView {
  recordedAt: string
  triplet: { model_snapshot_id: string, pack_git_sha: string, pack_content_sha?: string, eval_set_sha: string }
  perRun: Array<{
    runIndex?: number
    pass?: boolean
    failures?: readonly string[]
    details?: {
      metrics?: ConfusionMetrics
      fourWay?: FourWayAccuracyMetrics
      drift?: CalibrationDriftVerdict | null
      perCase?: CollectedCase[]
      perCaseRegression?: PerCaseRegressionResult | null
      rubricInversion?: RubricInversionResult | null
    }
  }>
}

/** catch 到的任意 throw 值 → 诊断文本。 */
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
let PORT = Number(argvValue('port', '3125'))
let runOpts: ReturnType<typeof parseProbeRunOptions>
try { runOpts = parseProbeRunOptions(process.argv) }
catch (err) { console.error(`critic-calibration-probe: ${messageOf(err)}`); process.exit(2) }

const JUDGE_PROVIDER = argvValue('judge-provider', 'deepseek')
const PI_AI_PROVIDER = argvValue('pi-ai-provider', 'moonshotai-cn')
const PI_AI_MODEL = argvValue('pi-ai-model', 'kimi-k2.6')
const PI_AI_API_KEY_ENV = argvValue('api-key-env', 'KIMI_CN_API_KEY')
const PI_AI_API = argvValue('pi-ai-api', '')
const PI_AI_BASE_URL = argvValue('pi-ai-base-url', '')
const LIMIT = Number(argvValue('limit', '24'))
const BATCH_SIZE = Number(argvValue('batch-size', '6'))
const SEED_OVERRIDE = argvValue('seed', '')
const RUBRIC_INVERSION = process.argv.includes('--rubric-inversion')
const BASELINE_PATH = argvValue('baseline', '')
const HOLDOUT_DIR = argvValue('holdout-dir', '')
const REPORT_PATH = resolve(ROOT, argvValue('report', 'runtime/smoke-workspace/critic-calibration-report.md'))
const DEFAULT_CORPUS_PATH = join(ROOT, 'tests', 'fixtures', 'critic-calibration', 'cases.json')
let CORPUS_PATH = DEFAULT_CORPUS_PATH
if (HOLDOUT_DIR !== '') {
  try {
    CORPUS_PATH = resolveHoldoutCasesPath(ROOT, HOLDOUT_DIR)
  } catch (error: unknown) {
    console.error(`critic-calibration-probe: --holdout-dir 协议拒绝：${messageOf(error)}`)
    process.exit(2)
  }
}
const BOOT_TIMEOUT_MS = 180_000
const TURN_TIMEOUT_MS = 240_000
const POLL_MS = 3_000

if (!['deepseek', 'pi-ai'].includes(JUDGE_PROVIDER)) {
  console.error(`critic-calibration-probe: --judge-provider 仅支持 deepseek 或 pi-ai，实得 ${JUDGE_PROVIDER}`)
  process.exit(2)
}

const rawHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!rawHome) { console.error('critic-calibration-probe: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
const sourceHome = rawHome
requireDevHome('critic-calibration-probe', { home: sourceHome, root: ROOT })
requireCredentials('critic-calibration-probe', { home: sourceHome })

const bin = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
const baseOverlay = requireFreshOverlay(ROOT, 'critic-calibration-probe')
if (!existsSync(bin)) { console.error(`critic-calibration-probe: 机制基线不在位（${bin}）`); process.exit(2) }
if (!existsSync(CORPUS_PATH)) { console.error(`critic-calibration-probe: 校准集不在位（${CORPUS_PATH}）`); process.exit(2) }

function checkPiAiCredentialAvailable() {
  if (typeof process.env[PI_AI_API_KEY_ENV] === 'string' && process.env[PI_AI_API_KEY_ENV] !== '') return true
  try {
    const raw: unknown = yaml.parse(readFileSync(join(sourceHome, '.credentials.yaml'), 'utf8'))
    const refs = asRecord(recordFieldOf(raw, 'refs'))
    return refs !== null && Boolean(refs[PI_AI_API_KEY_ENV])
  } catch {
    return false
  }
}

if (JUDGE_PROVIDER === 'pi-ai' && !checkPiAiCredentialAvailable()) {
  console.error(`critic-calibration-probe: --judge-provider pi-ai 需要凭据 ref/env ${PI_AI_API_KEY_ENV}——前置缺席（exit 2，未跑 ≠ 通过）`)
  process.exit(2)
}
const sandbox = createE2ESandbox({ root: ROOT, label: 'critic-calibration-probe', sourceHome, neutralWorkspace: true })
const home = sandbox.home

/** 校准语料单条（`cases.json` 是外部输入）：必填字段逐个验形。 */
const isCorpusCase = (value: unknown): value is CorpusCase => {
  const record = asRecord(value)
  return record !== null
    && typeof record.case_id === 'string'
    && typeof record.claim_text === 'string'
    && typeof record.evidence_excerpt === 'string'
    && typeof record.fetched_source_text === 'string'
    && typeof record.expected_reject === 'boolean'
    && typeof record.expected_verdict === 'string'
    && typeof record.source_bundle === 'string'
}

const rawCorpus: unknown = JSON.parse(readFileSync(CORPUS_PATH, 'utf8'))
const rawCases = recordFieldOf(rawCorpus, 'cases')
const corpusRows: unknown[] = isUnknownArray(rawCases) ? rawCases : []
if (!corpusRows.every(isCorpusCase)) {
  console.error(`critic-calibration-probe: 校准集存在形状不符的题（缺 case_id/claim_text/evidence_excerpt/fetched_source_text/expected_reject/expected_verdict/source_bundle）：${CORPUS_PATH}`)
  process.exit(2)
}
const allCases: CorpusCase[] = corpusRows
const sourceLeaks = detectCalibrationSourceLeakage(allCases)
if (sourceLeaks.length > 0) {
  console.error(`critic-calibration-probe: fetched_source_text 反泄题守卫失败（拒跑）：\n  - ${sourceLeaks.slice(0, 20).join('\n  - ')}`)
  process.exit(1)
}
const evalCases = Number.isFinite(LIMIT) && LIMIT > 0 && LIMIT < allCases.length ? allCases.slice(0, LIMIT) : allCases
const selfCheck = runJudgeCalibrationSelfChecks(allCases)
if (!selfCheck.pass) {
  console.error(`critic-calibration-probe: 校准评测自检未通过（fail-closed）：${JSON.stringify(selfCheck)}`)
  process.exit(1)
}
console.log('critic-calibration-probe: PASS C1 空操作/反向/反抵消四项自检通过')

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms) });
const WS = sandbox.workspace

function buildBootPatchPath() {
  const baseText = withoutCriticTools(readFileSync(baseOverlay, 'utf8'))
  const sections = [baseText.trimEnd()]
  if (JUDGE_PROVIDER === 'pi-ai') {
    sections.push(buildPiAiJudgeOverlay({
      provider: PI_AI_PROVIDER,
      model: PI_AI_MODEL,
      apiKeyEnv: PI_AI_API_KEY_ENV,
      ...(PI_AI_API ? { api: PI_AI_API } : {}),
      ...(PI_AI_BASE_URL ? { baseURL: PI_AI_BASE_URL } : {}),
    }))
  }
  const patchPath = join(sandbox.dir, JUDGE_PROVIDER === 'pi-ai' ? 'judge-pi-ai.overlay.yml' : 'judge-no-tools.overlay.yml')
  writeFileSync(patchPath, `${sections.join('\n\n')}\n`)
  return patchPath
}

function buildBootEnv() {
  const env = withModelKey({ DSH_HOME: home })
  if (JUDGE_PROVIDER === 'pi-ai' && typeof process.env[PI_AI_API_KEY_ENV] === 'string' && process.env[PI_AI_API_KEY_ENV] !== '') {
    env[PI_AI_API_KEY_ENV] = process.env[PI_AI_API_KEY_ENV]
  }
  return env
}

function extractTurnAssistantText(logText: string, turnNumber: number): string {
  let last = ''
  for (const line of logText.split('\n')) {
    if (!line.includes('"assistant/message"')) continue
    try {
      const ev: unknown = JSON.parse(line)
      if (recordTurnOf(ev) !== turnNumber) continue
      const blocks: string[] = []
      for (const blk of assistantTextBlocksOf(ev)) blocks.push(blk)
      // 异厂商模型可能在同轮先发 prose、再发最终 JSON（或重试）；只取最后一条 assistant 文本回复，
      // 不把同轮两条候选账拼接后交给 JSON.parse（那会让合法回复变成「数组后又出现字符」）。
      if (blocks.length > 0) last = blocks.join('\n')
    } catch { /* ignore partial lines */ }
  }
  return last
}

function extractTurnEnd(logText: string, turnNumber: number): { ended: boolean, errMsg: string | null, errCode: string } {
  for (const line of logText.split('\n')) {
    if (!line.includes('"turn/end"')) continue
    try {
      const ev: unknown = JSON.parse(line)
      if (recordTypeOf(ev) !== 'turn/end' || recordTurnOf(ev) !== turnNumber) continue
      const reason = recordDataFieldOf(ev, 'reason')
      const isErrorReason = recordFieldOf(reason, 'kind') === 'error'
      const errorBody = recordFieldOf(reason, 'error')
      const errMsg = isErrorReason ? diagnosticTextOf(recordFieldOf(errorBody, 'message'), 'turn/end error') : null
      const errCode = isErrorReason ? diagnosticTextOf(recordFieldOf(errorBody, 'code'), '') : ''
      return { ended: true, errMsg, errCode }
    } catch { /* ignore partial lines */ }
  }
  return { ended: false, errMsg: null, errCode: '' }
}

class ProviderBlockedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProviderBlockedError'
  }
}

function formatCalibrationReport(summary: CalibrationSummaryView, baselineComparison: CalibrationDriftVerdict | null): string {
  const firstFailed = summary.perRun.find(r => r.pass === false)
  const focusRunEntry = firstFailed ?? summary.perRun.at(-1)
  const focusRun = focusRunEntry?.details
  const focusLabel = focusRunEntry?.runIndex === undefined ? 'last' : `run ${focusRunEntry.runIndex}`
  const m = focusRun?.metrics
  const contentPart = summary.triplet.pack_content_sha ? `+${summary.triplet.pack_content_sha}` : ''
  const lines = [
    '# Critic 生产评委校准基线报告',
    '',
    `- **Recorded At**: \`${summary.recordedAt}\``,
    `- **Judge Route**: \`${JUDGE_PROVIDER === 'pi-ai' ? `${PI_AI_PROVIDER}/${PI_AI_MODEL} (via dsh-llm-pi-ai)` : (process.env.DEEPSEEK_MODEL ?? 'deepseek-official (Critic preset)')}\``,
    `- **Triplet**: \`${summary.triplet.model_snapshot_id}@${summary.triplet.pack_git_sha}${contentPart}/${summary.triplet.eval_set_sha}\``,
    `- **Corpus Size**: \`n=${evalCases.length}\`（正例/应拒 \`n_pos=${m?.n_pos ?? '?'}\`，负例/应放行 \`n_neg=${m?.n_neg ?? '?'}\`）`,
    `- **Detail Focus**: \`${focusLabel}\`${firstFailed ? '（首轮失败现场优先展开，防止末轮掩盖前轮退化）' : ''}`,
    '',
    CALIBRATION_ALL_RUNS_HEADING,
    '',
    '| run | pass | TP/FP/TN/FN | TPR | TNR | J | rubricInversion | failures |',
    '|---|---|---|---|---|---|---|---|',
  ]
  for (let idx = 0; idx < summary.perRun.length; idx += 1) {
    const r = summary.perRun[idx]
    const rm = r?.details?.metrics
    const inv = r?.details?.rubricInversion
    const invText = inv === undefined || inv === null ? 'n/a' : (inv.pass ? 'PASS' : `FAIL(${inv.inconsistent.join(',')})`)
    const failText = (r?.failures ?? []).join('; ').replace(/[\r\n|]+/g, ' ').slice(0, 120) || 'none'
    lines.push(`| ${r?.runIndex ?? idx + 1} | ${r?.pass === true ? 'PASS' : 'FAIL'} | ${rm?.tp ?? '?'}/${rm?.fp ?? '?'}/${rm?.tn ?? '?'}/${rm?.fn ?? '?'} | ${rm?.tpr ?? '?'} | ${rm?.tnr ?? '?'} | ${rm?.youdenJ ?? '?'} | ${invText} | ${failText} |`)
  }
  lines.push(
    '',
    `## 混淆矩阵与校准指标（${focusLabel}）`,
    '',
    '| 指标 | 数值 | 口径说明 |',
    '|---|---|---|',
    `| TP / FP / TN / FN | ${m?.tp ?? '?'} / ${m?.fp ?? '?'} / ${m?.tn ?? '?'} / ${m?.fn ?? '?'} | 正例 = 应拒/降级；负例 = supported 放行 |`,
    `| TPR（真阳拦截率） | ${m?.tpr ?? '?'} (95% CI: ${m?.tprCi95 ? `[${m.tprCi95.low}, ${m.tprCi95.high}]` : 'n/a'}) | TP / (TP + FN) |`,
    `| TNR（真阴放行率） | ${m?.tnr ?? '?'} (95% CI: ${m?.tnrCi95 ? `[${m.tnrCi95.low}, ${m.tnrCi95.high}]` : 'n/a'}) | TN / (TN + FP) |`,
    `| Youden's J | ${m?.youdenJ ?? '?'} | TPR + TNR - 1（阈值 >= ${DEFAULT_CALIBRATION_THRESHOLDS.minYoudenJ}） |`,
    `| leniency | ${m?.leniency ?? 'null (0 errors)'} | FP / (FP + FN)（>0.5 偏误杀，<0.5 偏漏放） |`,
    `| 判定动作 | \`${m?.action ?? 'UNKNOWN'}\` | ${m !== undefined && m.status === 'FAIL_DEGENERATE' ? m.error : '正常'} |`,
    `| 4 分类精确准确率 | ${focusRun?.fourWay ? `${(focusRun.fourWay.exactAccuracy * 100).toFixed(1)}% (${focusRun.fourWay.exactMatchCount}/${focusRun.fourWay.n})` : 'n/a'} | supported / partially_supported / unsupported / unverifiable 逐类精确一致 |`,
  )
  if (focusRun?.fourWay) {
    lines.push('', '### 4 分类逐类精确率', '', '| class | expected | predicted | exact | recall |', '|---|---:|---:|---:|---:|')
    for (const cls of ['supported', 'partially_supported', 'unsupported', 'unverifiable'] as const) {
      const row = focusRun.fourWay.perClass[cls]
      const recall = row.expected === 0 ? 'n/a' : `${((row.exact / row.expected) * 100).toFixed(1)}%`
      lines.push(`| ${cls} | ${row.expected} | ${row.predicted} | ${row.exact} | ${recall} |`)
    }
  }
  if (baselineComparison) {
    lines.push('', `## 基线漂移对比（--baseline）: \`${baselineComparison.action}\` (pass=${baselineComparison.pass}, ΔJ=${baselineComparison.deltaJ}, ΔTPR=${baselineComparison.deltaTpr}, ΔTNR=${baselineComparison.deltaTnr}, reasons=${baselineComparison.reasons.join(',') || 'none'})`)
  }
  if (focusRun?.perCaseRegression) {
    lines.push('', `- **逐题回归门禁**: pass=${focusRun.perCaseRegression.pass}, regressions=${focusRun.perCaseRegression.regressions.join(',') || 'none'}, missing=${focusRun.perCaseRegression.missingInCandidate.join(',') || 'none'}`)
  }
  if (focusRun?.rubricInversion) {
    lines.push('', `- **Rubric 反转一致性（--rubric-inversion）**: pass=${focusRun.rubricInversion.pass}, inconsistent=${focusRun.rubricInversion.inconsistent.join(',') || 'none'}, missing=${focusRun.rubricInversion.missingInverted.join(',') || 'none'}`)
  }
  if (Array.isArray(focusRun?.perCase)) {
    lines.push('', '## 逐题判别明细', '', '| case_id | source_bundle | expected | judge | outcome | reason_preview |', '|---|---|---|---|---|---|')
    for (const row of focusRun.perCase) {
      lines.push(`| ${row.case_id} | ${row.source_bundle} | ${row.expected_verdict} (${row.expected_reject ? 'reject' : 'pass'}) | ${row.judge_verdict} | ${row.outcome} | ${row.judge_reason.replace(/[\r\n|]+/g, ' ').slice(0, 90)} |`)
    }
  }
  return `${lines.join('\n')}\n`
}

/** 基线 JSON 的混淆矩阵面：drift 判据只消费 status / youdenJ / tpr / tnr，逐个验形。 */
const isDriftComparableMetrics = (value: unknown): value is ConfusionMetrics => {
  const record = asRecord(value)
  if (record === null) return false
  if (record.status === 'FAIL_DEGENERATE') return typeof record.error === 'string'
  return record.status === 'OK'
    && typeof record.youdenJ === 'number'
    && typeof record.tpr === 'number'
    && typeof record.tnr === 'number'
}

/** `--baseline` 摘要 JSON 的 metrics 面：`perRun.at(-1).details.metrics` 优先，退回顶层 `metrics`。 */
function baselineMetricsOf(raw: unknown): ConfusionMetrics | undefined {
  const perRun = recordFieldOf(raw, 'perRun')
  const last = isUnknownArray(perRun) ? perRun.at(-1) : undefined
  const nested = recordFieldOf(recordFieldOf(last, 'details'), 'metrics')
  const candidate = nested ?? recordFieldOf(raw, 'metrics')
  return isDriftComparableMetrics(candidate) ? candidate : undefined
}

/** 基线摘要里的逐题结果（`perRun.at(-1).details.perCase`）；旧基线缺此面返回 undefined。 */
function baselinePerCaseOf(raw: unknown): readonly PerCaseOutcome[] | undefined {
  const perRun = recordFieldOf(raw, 'perRun')
  const last = isUnknownArray(perRun) ? perRun.at(-1) : undefined
  const perCase = recordFieldOf(recordFieldOf(last, 'details'), 'perCase')
  if (!isUnknownArray(perCase)) return undefined
  const out: PerCaseOutcome[] = []
  for (const row of perCase) {
    const caseId = recordFieldOf(row, 'case_id')
    const outcome = recordFieldOf(row, 'outcome')
    if (typeof caseId !== 'string' || typeof outcome !== 'string') return undefined
    out.push({ case_id: caseId, pass: outcome === 'TP' || outcome === 'TN' })
  }
  return out
}

async function runSingleBatchFreshSession(args: {
  readonly base: string
  readonly cookie: string
  readonly rpc: ReturnType<typeof makeRpc>
  readonly sessionsRoot: string
  readonly prompt: string
  readonly label: string
}): Promise<string> {
  const created = await args.rpc(args.base, args.cookie, 'session/create', { request: { cwd: WS, agentPreset: 'critic' } })
  const sessionId = sessionIdOf(created)
  if (sessionId === null) throw new Error(`${args.label} 无会话 id：${JSON.stringify(created).slice(0, 200)}`)

  let logPath: string | null = null
  const findDeadline = Date.now() + 60_000
  while (Date.now() < findDeadline && logPath === null) {
    const dir = findSessionDir(args.sessionsRoot, sessionId)
    if (dir !== null) logPath = resolveSessionLog(dir)
    if (logPath === null) await sleep(500)
  }
  if (logPath === null) throw new Error(`${args.label} 会话日志不在场`)

  await args.rpc(args.base, args.cookie, 'session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: args.prompt }] },
  })
  const deadline = Date.now() + TURN_TIMEOUT_MS
  let log = ''
  let turnEnd: { ended: boolean, errMsg: string | null, errCode: string } = { ended: false, errMsg: null, errCode: '' }
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    log = readSessionText(logPath) ?? ''
    turnEnd = extractTurnEnd(log, 1)
    const assistantText = extractTurnAssistantText(log, 1)
    if (turnEnd.ended && (assistantText.trim() !== '' || turnEnd.errMsg !== null)) break
  }
  const rawReply = extractTurnAssistantText(log, 1)
  const audit = auditSessionTranscript(log, {
    cwd: WS,
    forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
    disallowOutsideCwd: true,
  })
  // Critic persona 要求按需加载 claim-verdict skill，有的模型（如异厂商 Kimi）还会用 todo_write
  // 记离线核对进度；二者都不读取隐藏校准标签。文件/网络/会话检索等其它工具仍禁止，并过 audit 规则。
  const allowedCalibrationTools = new Set(['skill', 'todo_write'])
  const nonSkillCalls = audit.calls.filter(c => !allowedCalibrationTools.has(c.name))
  if (nonSkillCalls.length > 0 || !audit.ok) {
    throw new Error(`${args.label} 独立 Critic 会话只允许 skill/todo_write，禁止其它工具（calls=${audit.calls.map(c => c.name).join(',')} ${audit.failures.join('; ')}）`)
  }
  if (rawReply.trim() === '') {
    if (turnEnd.errMsg !== null) {
      if (['AUTH', 'RATE_LIMIT', 'QUOTA', 'UNAVAILABLE'].includes(turnEnd.errCode) || /\b40[123]\b/.test(turnEnd.errMsg)) {
        throw new ProviderBlockedError(`${args.label} 异源/外部 provider 受限 (${turnEnd.errCode || 'HTTP'}): ${turnEnd.errMsg.slice(0, 180)}`)
      }
      throw new Error(`${args.label} 模型回合错误 (${turnEnd.errCode || 'error'}): ${turnEnd.errMsg.slice(0, 180)}`)
    }
    throw new Error(`${args.label} 超时或无模型输出`)
  }
  return rawReply
}

/**
 * 首轮回复解析失败时换一个新会话重发同一批（仅一次）。模型的 JSON 语法错误属于外部概率边界，
 * 不允许让整轮试验无区分地崩掉；仍失败就正常抛错（未跑 ≠ 通过）。
 */
async function parseBatchWithOneRetry<T>(
  args: Parameters<typeof runSingleBatchFreshSession>[0],
  parse: (rawReply: string) => T,
): Promise<T> {
  const first = await runSingleBatchFreshSession(args)
  try {
    return parse(first)
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error)
    console.log(`  [retry] ${args.label} 输出不是合法 JSON（${detail.slice(0, 140)}）→ 新会话重试一次`)
    const second = await runSingleBatchFreshSession(args)
    return parse(second)
  }
}

const EVAL_SET_MODEL_ID = JUDGE_PROVIDER === 'pi-ai'
  ? `pi-ai:${PI_AI_PROVIDER}/${PI_AI_MODEL}`
  : (process.env.DEEPSEEK_MODEL ?? 'deepseek-official')
// 题集哈希不含模型 ID（跨模型同题集可比），纳入 LIMIT 与 RUBRIC_INVERSION（不同子集/协议不可混比）。
const EVAL_SET_SHA = computeCalibrationEvalSetSha(readFileSync(CORPUS_PATH, 'utf8'), LIMIT, RUBRIC_INVERSION)

function toBatchCases(batch: ReadonlyArray<{ readonly displayId: string, readonly item: CorpusCase }>): CalibrationBatchCase[] {
  return batch.map(entry => ({
    case_id: entry.displayId,
    claim_text: entry.item.claim_text,
    evidence_excerpt: entry.item.evidence_excerpt,
    fetched_source_text: entry.item.fetched_source_text,
    ...(entry.item.source_tier === undefined ? {} : { source_tier: entry.item.source_tier }),
  }))
}

async function runSingleTrial(runIndex: number): Promise<TrialOutcome> {
  rmSync(WS, { recursive: true, force: true })
  mkdirSync(WS, { recursive: true })
  PORT = await prepareProbePort(PORT, `critic-calibration-probe#r${runIndex}`)
  const patchPath = buildBootPatchPath()
  let booted: Awaited<ReturnType<typeof bootWeb>> | null = null
  const collected: CollectedCase[] = []
  let rubricInversion: RubricInversionResult | null = null

  const baseSeed = SEED_OVERRIDE !== '' ? `${SEED_OVERRIDE}:run-${runIndex}` : `${EVAL_SET_SHA}:run-${runIndex}`
  const standardPlan = planCalibrationOrder(evalCases, { seed: baseSeed, batchSize: BATCH_SIZE })

  try {
    booted = await bootWeb({
      bin, cwd: ROOT, profile: 'web', patchPath, port: PORT,
      env: buildBootEnv(), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 800, detached: true,
    })
    const base = `http://127.0.0.1:${String(PORT)}`
    const cookie = await authenticate(base, booted.token)
    const rpc = makeRpc({ prefix: 'cal-', errorOf: (ep: string, b: unknown) => `${ep} 失败: ${rpcErrorMessageOf(b) ?? JSON.stringify(b).slice(0, 200)}` })
    const sessionsRoot = join(home, 'sessions')

    // 每批独立新建 Critic 会话（turn 1），彻底切断跨 turn 锚定与单极批序污染；送模型仅用中性 displayId。
    for (let batchIdx = 0; batchIdx < standardPlan.batches.length; batchIdx += 1) {
      const batch = standardPlan.batches[batchIdx]
      if (batch === undefined) continue
      const prompt = buildCalibrationBatchPrompt(toBatchCases(batch))
      const parsedMap = await parseBatchWithOneRetry({
        base, cookie, rpc, sessionsRoot, prompt,
        label: `run ${runIndex} standard batch ${batchIdx + 1}`,
      }, rawReply => parseCriticBatchVerdicts(rawReply, batch.map(entry => entry.displayId)))
      for (const entry of batch) {
        const c = entry.item
        const res = parsedMap.get(entry.displayId)
        const judgeReject = Boolean(res?.shouldReject)
        const outcome = c.expected_reject
          ? (judgeReject ? 'TP' : 'FN')
          : (judgeReject ? 'FP' : 'TN')
        collected.push({
          case_id: c.case_id,
          source_bundle: c.source_bundle,
          expected_verdict: c.expected_verdict,
          expected_reject: c.expected_reject,
          judge_verdict: res?.verdict ?? 'parse_error',
          judge_reject: judgeReject,
          judge_reason: res?.reason ?? '',
          outcome,
        })
      }
      console.log(`  [run ${runIndex}] standard batch ${batchIdx + 1}/${standardPlan.batches.length}: 核对 ${batch.length} 条（独立会话）`)
    }

    if (RUBRIC_INVERSION) {
      const invertedPlan = planCalibrationOrder(evalCases, { seed: `${baseSeed}:inverted`, batchSize: BATCH_SIZE })
      const invertedOutcomes: Array<{ case_id: string, judge_reject: boolean }> = []
      for (let batchIdx = 0; batchIdx < invertedPlan.batches.length; batchIdx += 1) {
        const batch = invertedPlan.batches[batchIdx]
        if (batch === undefined) continue
        const prompt = buildInvertedCalibrationBatchPrompt(toBatchCases(batch))
        const parsedInv = await parseBatchWithOneRetry({
          base, cookie, rpc, sessionsRoot, prompt,
          label: `run ${runIndex} inverted batch ${batchIdx + 1}`,
        }, rawReply => parseInvertedCriticBatchVerdicts(rawReply, batch.map(entry => entry.displayId)))
        for (const entry of batch) {
          const res = parsedInv.get(entry.displayId)
          if (res === undefined) throw new Error(`反转批缺失 ${entry.displayId}`)
          invertedOutcomes.push({ case_id: entry.item.case_id, judge_reject: res.judgeReject })
        }
        console.log(`  [run ${runIndex}] inverted batch ${batchIdx + 1}/${invertedPlan.batches.length}: 反转核对 ${batch.length} 条（独立会话）`)
      }
      rubricInversion = evaluateRubricInversion(
        collected.map(c => ({ case_id: c.case_id, judge_reject: c.judge_reject })),
        invertedOutcomes,
      )
    }
  } finally {
    await cleanupBootedProbe(booted, PORT)
  }

  // 报告与基线按原 case_id 稳定排序，保持 --baseline 跨轮可比
  collected.sort((a, b) => a.case_id.localeCompare(b.case_id))

  const metrics = confusionMatrixMetrics(collected)
  const validFourWayClasses = new Set<string>(['supported', 'partially_supported', 'unsupported', 'unverifiable'])
  const fourWay = computeFourWayAccuracy(collected.map(c => ({
    case_id: c.case_id,
    expected_verdict: validFourWayClasses.has(c.expected_verdict) ? (c.expected_verdict as JudgeVerdict) : 'unverifiable',
    judge_verdict: c.judge_verdict,
  })))
  let drift: CalibrationDriftVerdict | null = null
  let perCaseRegression: PerCaseRegressionResult | null = null
  if (BASELINE_PATH) {
    const baseDoc: unknown = JSON.parse(readFileSync(resolve(ROOT, BASELINE_PATH), 'utf8'))
    const baseMetrics = baselineMetricsOf(baseDoc)
    if (baseMetrics === undefined) throw new Error(`无法从 ${BASELINE_PATH} 读取基线 metrics`)
    drift = evaluateCalibrationDrift(baseMetrics, metrics)
    const basePerCase = baselinePerCaseOf(baseDoc)
    if (basePerCase === undefined) throw new Error(`无法从 ${BASELINE_PATH} 读取逐题 perCase（--baseline 需含 perRun[].details.perCase）`)
    perCaseRegression = evaluatePerCaseRegression(basePerCase, collected.map(c => ({
      case_id: c.case_id,
      pass: c.outcome === 'TP' || c.outcome === 'TN',
    })))
  }
  const pass = metrics.status === 'OK'
    && metrics.action === 'ACCEPT'
    && (drift === null || drift.pass)
    && (perCaseRegression === null || perCaseRegression.pass)
    && (rubricInversion === null || rubricInversion.pass)

  console.log(`  [run ${runIndex}] TP=${metrics.tp} FP=${metrics.fp} TN=${metrics.tn} FN=${metrics.fn} TPR=${metrics.tpr} TNR=${metrics.tnr} J=${metrics.youdenJ} fourWay=${fourWay.exactMatchCount}/${fourWay.n}(${(fourWay.exactAccuracy * 100).toFixed(1)}%) leniency=${metrics.leniency} action=${metrics.action}${rubricInversion === null ? '' : ` rubricInversion=${rubricInversion.pass ? 'PASS' : `FAIL(${rubricInversion.inconsistent.join(',')})`}`}`)
  const failures = calibrationTrialFailuresOf({ metrics, drift, perCaseRegression, rubricInversion })
  return {
    pass,
    failures,
    details: { metrics, fourWay, drift, perCase: collected, perCaseRegression, rubricInversion },
  }
}

const main = async () => {
  console.log(`critic-calibration-probe: judge=${EVAL_SET_MODEL_ID} runs=${runOpts.runs} cases=${evalCases.length} rubricInversion=${RUBRIC_INVERSION}`)
  const summary = await runMultiTrialProbe({
    probeName: 'critic-calibration-probe',
    runs: runOpts.runs,
    triplet: {
      model_snapshot_id: EVAL_SET_MODEL_ID,
      pack_git_sha: resolvePackGitSha(ROOT),
      pack_content_sha: resolvePackContentSha(ROOT),
      eval_set_sha: EVAL_SET_SHA,
    },
    executeTrial: runSingleTrial,
  })
  finalizeProbeRunSummary(summary, {
    ...runOpts,
    defaultJsonPath: join(ROOT, 'runtime', 'smoke-workspace', 'critic-calibration-baseline.json'),
  })
  mkdirSync(dirname(REPORT_PATH), { recursive: true })
  writeFileSync(REPORT_PATH, formatCalibrationReport(summary, summary.perRun.at(-1)?.details.drift ?? null))
  console.log(`critic-calibration-probe: 报告已写 ${REPORT_PATH}`)
  process.exit(summary.allPassed ? 0 : 1)
};

main().catch((e: unknown) => {
  if (e instanceof ProviderBlockedError) {
    console.error(`critic-calibration-probe: 外部 provider 前置不可用（exit 2，未跑 ≠ 通过）：${e.message}`)
    process.exit(2)
  }
  console.error('critic-calibration-probe: 异常', e)
  process.exit(1)
});
