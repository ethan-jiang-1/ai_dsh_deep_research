#!/usr/bin/env node
// tools/channel/run-e2e.ts — 无人值守跑完一次研究 run（agent 驱动版 run 编排）。
//
// 为什么存在（2026-12-01 用户直派）：端到端环（起通道 → 建会话 → 盯场 → HITL 代答 → 收口取证）
// 此前只有散文与四支互不认识的脚本；代理每次都要现场拼 env、读 web.log、手写循环。本入口把
// 这条环收成一条命令，判据住 checks/lib/channel/run-e2e.ts（纯函数、keyless 直测）。
// 借鉴 vendor/dsh 的三条做法：单一 owner 启停（scripts/dev-web.ts）、结论只认盘侧事实
// （docs/testing.md verify the world）、未跑与红分开（exit 2）。
//
// 用法：
//   node tools/channel/run-e2e.ts --prompt "研究：…" [--instance agent] [--max-minutes 40]
//   node tools/channel/run-e2e.ts --attach <session-id> [--auto-hitl2]
//   node tools/channel/run-e2e.ts --prompt-file q.md --json /tmp/summary.json
// 实例：默认 runtime/instances/<instance>/{home,state,workspace,runs}（与日用 dev home 隔离，
// 可并发）；端口 = 名字哈希起点，占用则递增。
// 退出码：0 = RUN-SETTLED 且 run 门全绿；1 = 跑了但未收口/门红/需人拍板；2 = 前置缺席（未跑）。
// 边界：不判报告质量（node-gate / evidence-audit 判）；不代签交付卡（除非显式 --auto-hitl2）。
import { spawnSync } from 'node:child_process'
import { copyFileSync, chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../../checks/lib/shared/env.ts'
import { fieldOf } from '../../checks/lib/shared/unknown-readers.ts'
import { hasCliFlag, readCliFlag } from '../../checks/lib/shared/cli-entry.ts'
import { listenersOn } from '../../checks/lib/harness/port-reclaim.ts'
import { runStateOf } from '../../checks/lib/shared/run-state.ts'
import { readSessionEvents, researchWorkspaceGroup, resolveSessionLog } from '../../checks/lib/shared/session-log.ts'
import { isDeliveryReviewCard, parseAskQuestions } from '../../checks/lib/channel/ask-drive.ts'
import { answerDeliveryAfterPreGates, credentialSourceOf, exitCodeOf, gatesGreenOf, INSTANCE_RE, instancePaths, parseWatchState, planAfterWatch, preHitl2GateBlockers, preHitl2GateSpecsOf, runGateSpecsOf, selectRunE2ePort, shouldProvisionCredentials } from '../../checks/lib/channel/run-e2e.ts'
import { gateBundle } from '../../checks/lib/gates/node-gate-core.ts'
import { createSessionLogReader } from '../../checks/lib/gates/run-gate-cli.ts'
import { reviewContractIssues } from '../../checks/lib/gates/review-contract.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const argv = process.argv.slice(2)
/** 取 `--name <value>`；缺省 → fallback（null = 未给）。 */
const flag = (name: string, fallback: string | null = null): string | null => {
  const value = readCliFlag(argv, name)
  return typeof value === 'string' ? value : fallback
}
const has = (name: string): boolean => hasCliFlag(argv, name)

const INSTANCE = flag('instance', 'agent') ?? 'agent'
if (!INSTANCE_RE.test(INSTANCE)) {
  console.error(`run-e2e: --instance 非法名称 ${JSON.stringify(INSTANCE)}（需匹配 ${INSTANCE_RE}）`)
  process.exit(2)
}
const MAX_MINUTES = Number(flag('max-minutes', '40'))
const CHUNK_MINUTES = Number(flag('chunk-minutes', '5'))
const WAKE_BUDGET = Number(flag('wake-budget', '2'))
const AUTO_HITL2 = has('auto-hitl2')
const NO_GATES = has('no-gates')
const PROMPT_FILE = flag('prompt-file')
let PROMPT = flag('prompt')
if (PROMPT_FILE !== null) {
  try {
    PROMPT = readFileSync(resolve(process.cwd(), PROMPT_FILE), 'utf8')
  } catch (error) {
    console.error(`run-e2e: 无法读取 --prompt-file ${PROMPT_FILE}（${error instanceof Error ? error.message : String(error)}）`)
    process.exit(2)
  }
}
const PROMPT_TEXT: string = PROMPT ?? ''
const ATTACH = flag('attach')
const JSON_OUT = flag('json')

if (ATTACH === null && PROMPT === null) {
  console.error('run-e2e: 缺 --prompt / --prompt-file / --attach（未跑 ≠ 失败）')
  process.exit(2)
}

const derived = instancePaths({ root: ROOT, name: INSTANCE })
// 显式覆写：接既有实例（多代理共享的 runtime/agent-b-* 等）时不必搬家；缺省仍是隔离实例。
const pick = (name: string, fallback: string): string => {
  const value = flag(name)
  return value === null ? fallback : resolve(process.cwd(), value)
}
const paths = {
  home: pick('home', derived.home),
  state: pick('state', derived.state),
  workspace: pick('workspace', derived.workspace),
  runs: pick('runs', derived.runs),
}
for (const dir of [paths.home, paths.state, paths.workspace, paths.runs]) mkdirSync(dir, { recursive: true })
// 端口解析顺序：显式 --port > 该实例 web.log 里**正在监听**的通道 > 名字哈希起点（占用则递增）。
// 复用既有通道时端口必须跟着它走，否则同 home/state 会撞启动锁（起第二条通道 = 未跑）。
const webLogOf = (stateDir: string): string => join(stateDir, 'web.log')
const lastUrlOf = (stateDir: string): string | null => {
  const file = webLogOf(stateDir)
  if (!existsSync(file)) return null
  const urls = [...readFileSync(file, 'utf8').matchAll(/dsh web:\s*(http:\/\/[^\s]+)/g)]
  const last = urls[urls.length - 1]
  return last === undefined ? null : last[1] ?? null
}
const explicitPort = flag('port')
if (explicitPort !== null) {
  const p = Number(explicitPort)
  if (!Number.isInteger(p) || p < 1 || p > 65535) {
    console.error(`run-e2e: --port 非法端口值 ${JSON.stringify(explicitPort)}（需 1–65535 整数）`)
    process.exit(2)
  }
}
const liveUrl = lastUrlOf(paths.state)
let livePort: number | null = null
if (liveUrl !== null) {
  try {
    const u = new URL(liveUrl)
    livePort = u.port !== '' ? Number(u.port) : (u.protocol === 'https:' ? 443 : 80)
  } catch { livePort = null }
}
const portSelection = selectRunE2ePort({
  explicitPort: explicitPort === null ? null : Number(explicitPort),
  livePort,
  instance: INSTANCE,
  listenersOn,
})
if (!portSelection.ok) {
  console.error(`run-e2e: ${portSelection.reason}`)
  process.exit(2)
}
const PORT = portSelection.port
const ENV = scrubbedEnv({
  DSH_HOME: paths.home,
  DSH_DEV_HOME: paths.home,
  DSH_RUN_STATE_DIR: paths.state,
  DSH_RUN_WORKSPACE: paths.workspace,
  DSH_RUN_PORT: String(PORT),
})
const startedAt = new Date().toISOString()
const stamp = startedAt.replace(/[:.]/g, '-')
const runDir = join(paths.runs, stamp)
mkdirSync(runDir, { recursive: true })

// 凭据预置（BUG-510）：新实例 home 没有 .credentials.yaml 时，从既有 dev home 复制一份；
// 没有来源 = 前置缺席（exit 2），不要等到第一轮模型调用才炸出 "no API key"。
const credTarget = join(paths.home, '.credentials.yaml')
const credText = existsSync(credTarget) ? readFileSync(credTarget, 'utf8') : null
if (shouldProvisionCredentials(credText)) {
  const source = credentialSourceOf({ env: process.env, root: ROOT })
  if (source === null) {
    console.error('run-e2e: 无凭据（实例 home 无 .credentials.yaml，且 DSH_DEV_HOME / DSH_HOME / runtime/harness-home 都没有）——先配置 DEEPSEEK_API_KEY；未跑 ≠ 失败')
    process.exit(2)
  }
  copyFileSync(source, credTarget)
  chmodSync(credTarget, 0o600)
  console.log(`[run-e2e] 凭据已从既有 dev home 预置（${source.replace(ROOT + '/', '')}）`)
}

/** 一轮 HITL 代答的记账（note 只在代答未落地时补）。 */
interface RunE2EHitlRecord {
  round: number
  exit: number | null
  delivery: boolean
  note?: string
}

/** run-e2e 的收口账（summary.json 正本；`exit` = 进程退出码，`error` 只在失败路径写入）。 */
interface RunE2ESummary {
  instance: string
  port: number
  workspace: unknown
  startedAt: string
  sessionId: string | null
  bundle: unknown
  rounds: unknown[]
  hitl: RunE2EHitlRecord[]
  settled: boolean
  needsHuman: boolean
  gates: Record<string, number | null>
  exit: number
  runDir: string
  error?: string
  turnOpen?: unknown
  finalWritten?: unknown
  hitlPending?: unknown
  gatesAllUnrun?: boolean
}

const summary: RunE2ESummary = {
  instance: INSTANCE, port: PORT, workspace: paths.workspace, startedAt,
  sessionId: null, bundle: null, rounds: [], hitl: [], settled: false, needsHuman: false,
  gates: {}, exit: 1, runDir,
}
const log = (...a: unknown[]): void => { console.log('[run-e2e]', ...a) }
const run = (args: string[], timeout = 15 * 60_000) => spawnSync(process.execPath, args, { cwd: ROOT, env: ENV, encoding: 'utf8', timeout })
const channelUrl = (): string | null => lastUrlOf(paths.state)
/** 收口失败（写 summary 后 exit；以 function 声明让调用点是 never 收窄点）。 */
function fail(reason: string, code = 2): never {
  summary.error = reason
  summary.exit = code
  finish()
  throw new Error('unreachable')
}

/** @returns {never} */
function finish(): never {
  const text = JSON.stringify(summary, null, 2)
  writeFileSync(join(runDir, 'summary.json'), text)
  if (JSON_OUT !== null) writeFileSync(isAbsolute(JSON_OUT) ? JSON_OUT : resolve(process.cwd(), JSON_OUT), text)
  log(`证据 ${runDir} · exit=${summary.exit} · settled=${summary.settled} · hitl=${summary.hitl.length}`)
  process.exit(summary.exit)
  throw new Error('unreachable')
}

function ensureChannel(): string {
  const current = channelUrl()
  // web.log 是**最后一次**启动横幅，不代表通道还活着（进程被停后日志仍在）。复用前必须验监听，
  // 否则会把死通道当活通道，下一个 RPC 才 ECONNREFUSED（2026-12-01 实测）。
  const portListeners = listenersOn(PORT)
  if (portListeners === null) {
    fail(`lsof 不可用，无法确认端口 ${PORT} 状态（fail-closed）`)
  }
  const alive = current !== null && Number(new URL(current).port) === PORT && portListeners.length > 0
  if (alive) {
    log(`复用已起通道 :${PORT}`)
    return current
  }
  log(`起通道 :${PORT}（隔离实例 ${INSTANCE}）…`)
  const up = run(['tools/channel/run-driver.ts', 'up'], 20 * 60_000)
  writeFileSync(join(runDir, 'run-driver-up.log'), `${up.stdout}\n${up.stderr}`)
  const url = channelUrl()
  if (up.status !== 0 || url === null) fail(`run-driver up 未绿（exit ${up.status}）`)
  if (Number(new URL(url).port) !== PORT) fail(`通道端口漂移（期望 ${PORT}，web.log=${url}）`)
  log('通道就绪')
  return url
}

function sessionState(): { readable: boolean; events: readonly unknown[] } {
  if (summary.sessionId === null) throw new Error('sessionState: sessionId 尚未建立')
  const root = join(paths.home, 'sessions')
  const group = researchWorkspaceGroup(root, paths.workspace)
  if (group === undefined) return { readable: false, events: [] }
  const logPath = resolveSessionLog(join(root, group, summary.sessionId))
  if (logPath === null) return { readable: false, events: [] }
  return readSessionEvents(logPath)
}

function lastAskIsDelivery(events: readonly unknown[]): boolean {
  const ask = [...events].reverse().find(e => fieldOf(e, 'type') === 'tool/call' && fieldOf(fieldOf(e, 'data'), 'name') === 'ask_user_question')
  if (ask === undefined) return false
  try { return isDeliveryReviewCard(parseAskQuestions(fieldOf(fieldOf(ask, 'data'), 'arguments'))) } catch { return false }
}

function runGates(bundle: string | null): boolean {
  if (NO_GATES || bundle === null) return false
  const dir = join(paths.workspace, bundle)
  if (!existsSync(dir)) return false
  // run 门锚定「会话根」而不是 DSH_HOME：隔离实例的 home 不是仓 dev home 时，门会按设计
  // exit 2（不自作主张换 home）。把实例的 sessions 目录显式交给门，结论才可比（三条都收 --sessions）。
  const sessionsArg = join(paths.home, 'sessions')
  for (const spec of runGateSpecsOf(dir, sessionsArg)) {
    const r = run([spec.script, ...spec.args], 15 * 60_000)
    const out = `${r.stdout}\n${r.stderr}`.trim()
    writeFileSync(join(runDir, `${spec.name}.log`), out)
    summary.gates[spec.name] = r.status
    log(`门 ${spec.name} → exit ${r.status}`)
  }
  return gatesGreenOf({ gates: summary.gates, noGates: NO_GATES })
}

/**
 * HITL2 拍板前只判可判定的门：evidence-audit --write / silent-zone 的实际退出码，
 * node-gate 的拍板前子集（①/L/F/T/P/R），以及 review 覆盖表合同。present/版本/读者版等
 * 拍板后门在这里必然未到段，不能要求全绿；完整 node-gate 仍在交付后跑。
 */
function runPreHitl2Gates(bundle: string | null): boolean {
  if (NO_GATES || bundle === null) return false
  const dir = join(paths.workspace, bundle)
  if (!existsSync(dir)) return false
  const sessionsArg = join(paths.home, 'sessions')
  let ok = true
  for (const spec of preHitl2GateSpecsOf(dir, sessionsArg)) {
    const r = run([spec.script, ...spec.args], 15 * 60_000)
    const out = `${r.stdout}\n${r.stderr}`.trim()
    writeFileSync(join(runDir, `pre-hitl2-${spec.name}.log`), out)
    log(`HITL2 拍板前门 ${spec.name} → exit ${r.status}`)
    if (r.status !== 0) ok = false
  }
  const gate = gateBundle(dir, sessionsArg, {
    readLog: createSessionLogReader({ gate: 'node-gate', onDecompressFailure: 'empty' }),
  })
  const blockers = preHitl2GateBlockers(gate.gates)
  const reviewIssues = reviewContractIssues(dir, { readinessPass: true })
  const problems = [
    ...blockers.map(key => `node-gate 拍板前门 ${key}=${gate.gates[key].status}`),
    ...reviewIssues.map(issue => `review 合同：${issue}`),
  ]
  writeFileSync(join(runDir, 'pre-hitl2-gates.log'), `${problems.join('\n') || 'pre-HITL2 gates green'}\n`)
  if (problems.length > 0) {
    log(`HITL2 拍板前检查红：${problems.join(' | ')}`)
    ok = false
  }
  return ok
}

try {
  const url = ensureChannel()
  const token = new URL(url).searchParams.get('token')
  if (token === null || token === '') fail('通道 URL 缺 token')

  let sessionId: string | null = ATTACH
  if (sessionId === null) {
    const args = ['tools/channel/run-kickoff.ts', '--port', String(PORT), '--token', token, '--prompt', PROMPT_TEXT]
    const kick = run(args, 5 * 60_000)
    const out = kick.stdout.trim().split('\n')
    sessionId = out[out.length - 1]?.trim() ?? null
    const created = sessionId
    if (kick.status !== 0 || created === null || !/^session-[\w-]+$/.test(created)) fail(`run-kickoff 失败：${kick.stdout + kick.stderr}`.slice(0, 400))
  }
  if (sessionId === null) fail('run-kickoff 未产出会话 id')
  const target = sessionId
  summary.sessionId = target
  log(`会话 ${target}`)

  const deadline = Date.now() + MAX_MINUTES * 60_000
  let wakeBudget = WAKE_BUDGET
  while (Date.now() < deadline) {
    const chunk = Math.max(1, Math.min(CHUNK_MINUTES, Math.ceil((deadline - Date.now()) / 60_000)))
    const watch = run(['--import', 'tsx/esm', 'probes/analyze/watch-run.ts', target, '--interval', '5', '--timeout-min', String(chunk)], (chunk * 60 + 90) * 1000)
    const out = `${watch.stdout}\n${watch.stderr}`
    const state = parseWatchState(out)
    const events = sessionState().events
    const deliveryCard = lastAskIsDelivery(events)
    const plan = planAfterWatch({ state, wakeBudget, deliveryCard, autoHitl2: AUTO_HITL2 })
    summary.rounds.push({ state, action: plan.action, deliveryCard })
    log(`第 ${summary.rounds.length} 轮 → ${state ?? 'NO-STATE'} · ${plan.action}（${plan.reason}）`)
    if (plan.action === 'settle') { summary.settled = true; break }
    if (plan.action === 'stop-human') { summary.needsHuman = true; break }
    if (plan.action === 'stop-timeout' || plan.action === 'stop-regression') break
    if (plan.action === 'wake') {
      wakeBudget -= 1
      run(['tools/channel/run-kickoff.ts', '--port', String(PORT), '--token', token, '--session', target, '--prompt', '继续'], 3 * 60_000)
      continue
    }
    if (plan.action === 'answer') {
      const groupOfSession = researchWorkspaceGroup(join(paths.home, 'sessions'), paths.workspace)
      const activeLog = groupOfSession === undefined ? null : resolveSessionLog(join(paths.home, 'sessions', groupOfSession, target))
      const active = activeLog === null
        ? { activeBundle: null }
        : runStateOf({ logPath: activeLog, wsRoot: paths.workspace, includeSessionIdentity: true })
      let answerResult: ReturnType<typeof run> | null = null
      const answerArgs = ['--import', 'tsx/esm', 'tools/channel/hitl-answer.ts', '--port', String(PORT), '--token', token]
      if (deliveryCard) {
        const activeBundle = typeof active.activeBundle === 'string' ? active.activeBundle : null
        const preGatesOk = activeBundle === null ? false : runPreHitl2Gates(activeBundle)
        const decision = answerDeliveryAfterPreGates({
          preGatesOk,
          noGates: NO_GATES,
          bundlePresent: activeBundle !== null,
          answer: () => { answerResult = run(answerArgs, 10 * 60_000) },
        })
        if (decision === 'stopped') {
          summary.needsHuman = true
          log(`HITL2 拍板前检查未全绿/无 bundle/--no-gates——不自动代答（preGatesOk=${String(preGatesOk)}，noGates=${String(NO_GATES)}）`)
          break
        }
      } else {
        answerResult = run(answerArgs, 10 * 60_000)
      }
      if (answerResult === null) {
        summary.needsHuman = true
        log('HITL 代答未执行（内部决策未产生结果）——停为 needsHuman')
        break
      }
      const answer = answerResult
      const answerOut = `${answer.stdout}\n${answer.stderr}`
      writeFileSync(join(runDir, `hitl-${summary.hitl.length + 1}.log`), answerOut)
      summary.hitl.push({ round: summary.rounds.length, exit: answer.status, delivery: deliveryCard })
      log(`HITL 代答 → exit ${answer.status}`)
      if (answer.status === 4) { summary.needsHuman = true; break }
      if (answer.status !== 0) {
        const lastHitl = summary.hitl[summary.hitl.length - 1]
        if (lastHitl !== undefined) lastHitl.note = '代答未落地'
        break
      }
    }
  }

  const sessionsRoot = join(paths.home, 'sessions')
  const group = researchWorkspaceGroup(sessionsRoot, paths.workspace)
  if (group !== undefined) {
    const logPath = resolveSessionLog(join(sessionsRoot, group, target))
    if (logPath !== null) {
      const state = runStateOf({ logPath, wsRoot: paths.workspace, includeSessionIdentity: true })
      summary.bundle = state.activeBundle
      summary.turnOpen = state.turnOpen
      summary.finalWritten = state.finalWritten
      summary.hitlPending = state.hitlPending
    }
  }
  const gatesOk = summary.settled ? runGates(typeof summary.bundle === 'string' ? summary.bundle : null) : false
  // 门三态：全 0 = 绿；任一 1 = 红；全 2 = 未跑（实例 home 未被门接受等前置缺席）——
  // 未跑 ≠ 红 ≠ 通过，按 prereq 收口，不把「没审」写成「过了」。
  const gateCodes = Object.values(summary.gates)
  const gatesAllUnrun = gateCodes.length > 0 && gateCodes.every(code => code === 2)
  summary.gatesAllUnrun = gatesAllUnrun
  summary.exit = gatesAllUnrun && summary.settled
    ? 2
    : exitCodeOf({ prereq: false, settled: summary.settled, gatesOk, needsHuman: summary.needsHuman })
  finish()
} catch (error) {
  fail(`run-e2e 异常：${error instanceof Error ? error.message : String(error)}`, 1)
}
