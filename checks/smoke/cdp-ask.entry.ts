#!/usr/bin/env node
// cdp-ask.entry —— cdp-probe `--ask` 的**真模型档**端到端验收（BUG-021 修复的常驻证据）。
// 为什么存在：BUG-021 的生产现场坏在两层——①提交按钮 aria-label 是**状态机**（空闲 Send message／
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { IDLE_SEND_LABELS, INFLIGHT_SEND_LABELS } from '../lib/probes/probe-send-target.ts'
import { requireCredentials, scrubbedEnv } from '../lib/shared/env.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../lib/harness/vendor-artifacts.ts'
import { createE2ESandbox } from '../lib/harness/e2e-sandbox.ts'
import { runStateOf } from '../lib/shared/run-state.ts'
import { resolveSessionLog } from '../lib/shared/session-log.ts'
import { isRecord } from '../lib/shared/unknown-readers.ts'
import { argvValue } from '../lib/shared/cli-entry.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PORT = Number(argvValue('port', '3115'))
const KEEP = process.argv.includes('--keep')
const BASE = `http://127.0.0.1:${PORT}`
const SOURCE_HOME = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
const sleep = (ms: number) => new Promise<void>(done => { setTimeout(done, ms) })
const pathOf = (value: unknown, ...keys: string[]): unknown => {
  let current: unknown = value
  for (const key of keys) {
    if (!isRecord(current)) return undefined
    current = current[key]
  }
  return current
}
const stringAt = (value: unknown, ...keys: string[]): string | undefined => {
  const found = pathOf(value, ...keys)
  return typeof found === 'string' ? found : undefined
}
const isProbeVerdict = (value: unknown): value is ProbeVerdict => isRecord(value)
interface ProbeVerdict {
  sent?: boolean
  sentBy?: string
  landed?: boolean
  answered?: boolean
  reconcile?: { sessionId?: string, logPath?: string, status?: string }
  failed?: unknown
}
interface ProbeRun {
  code: number | null
  verdict: ProbeVerdict | null
  perr: string
}
interface KickoffRun {
  code: number | null
  outText: string
  errText: string
}
if (SOURCE_HOME === null) {
  console.error('cdp-ask.entry: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑（未跑 ≠ 通过）')
  process.exit(2)
}
requireCredentials('cdp-ask.entry', { home: SOURCE_HOME })
const BIN = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
if (!existsSync(BIN)) {
  console.error(`cdp-ask.entry: 机制基线源码不在位（${BIN}）`)
  process.exit(2)
}
{
  const va = assertVendorArtifacts(ROOT)
  if (!va.ok) {
    console.error(`boot 前自检红：vendor 构建产物缺失（${va.missing.join('、')}）`)
    console.error(ARTIFACT_REMEDY)
    process.exit(2)
  }
}
const RUN_TS = Date.now()
const TITLE = `cdp-ask.entry 临时会话 ${RUN_TS}`
const PROBE = join(ROOT, 'probes', 'browser', 'cdp-probe.ts')
if (!existsSync(PROBE)) {
  console.error(`cdp-ask.entry: cdp-probe 探针缺席（PROBE=${PROBE}）——路径搬家未跟；本次未跑（exit 2）`)
  process.exit(2)
}
const sandbox = createE2ESandbox({ root: ROOT, label: 'cdp-ask', sourceHome: SOURCE_HOME })
const HOME = sandbox.home
const WORKSPACE = sandbox.workspace
const PATCH = join(sandbox.dir, 'cdp-ask.overlay.yml')
writeFileSync(PATCH, readFileSync(join(ROOT, 'tools', 'record', 'research.overlay.yml'), 'utf8'), 'utf8')
const checks: Array<[string, boolean]> = []
const check = (name: string, ok: boolean) => { checks.push([name, ok]) }
let phase3NotRun = false // 阶段③前置缺席：整轮记 exit 2（未跑 ≠ 通过）
let child: ChildProcess | undefined
try {
  const spawned = spawn(process.execPath, ['--import', 'tsx/esm', BIN, '--profile', 'web', '--patch', PATCH, '--', '--port', String(PORT), '--no-open'], { cwd: ROOT, env: scrubbedEnv({ DSH_HOME: HOME }), stdio: ['ignore', 'pipe', 'pipe'] })
  child = spawned
  const childOut = spawned.stdout
  const childErr = spawned.stderr
  let out = ''
  const token = await new Promise<string>((res, rej) => {
    const onData = (c: unknown) => {
      out += String(c)
      const m = new RegExp(`http://127\\.0\\.0\\.1:${PORT}/\\?token=(\\S+)`).exec(out)
      if (m !== null && m[1] !== undefined) res(m[1])
    }
    childOut.setEncoding('utf8')
    childErr.setEncoding('utf8')
    childOut.on('data', onData)
    childErr.on('data', onData)
    spawned.on('exit', code => { rej(new Error(`通道提前退出 code=${code}\n${out.slice(-600)}`)) })
    setTimeout(() => { rej(new Error(`等启动横幅超时\n${out.slice(-600)}`)) }, 90_000)
  });
  console.log(`cdp-ask.entry: 一次性通道已起（port ${PORT}）`)
  const auth = await fetch(`${BASE}/?token=${token}`, { redirect: 'manual' })
  const cookie = auth.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
  if (cookie === '') throw new Error('token 交换没拿到 cookie')
  let seq = 0
  const rpc = async (endpoint: string, args: unknown): Promise<unknown> => {
    const res = await fetch(`${BASE}/api/${endpoint}`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ type: 'client-request', rpcId: `cdpask-${++seq}`, method: endpoint, payload: { args } }) })
    const body: unknown = await res.json()
    if (pathOf(body, 'result', 'ok') !== true) {
      throw new Error(`${endpoint} 失败: ${JSON.stringify(pathOf(body, 'result', 'error') ?? body).slice(0, 200)}`)
    }
    return pathOf(body, 'result', 'value')
  };
  const ws = await rpc('workspace/create', { request: { path: WORKSPACE } })
  const workspaceId = stringAt(ws, 'workspace', 'workspaceId') ?? stringAt(ws, 'workspaceId')
  if (workspaceId === undefined) throw new Error('workspace/create 未回 workspaceId（响应形状变了）')
  const created = await rpc('session/create', { request: { workspaceId, agentPreset: 'lead' } })
  const sessionId = stringAt(created, 'id') ?? stringAt(created, 'sessionId')
  if (sessionId === undefined) throw new Error('session/create 未回会话 id（响应形状变了）')
  await rpc('session/rename', { request: { sessionId, title: TITLE } })
  console.log(`cdp-ask.entry: 临时会话 ${sessionId}（标题「${TITLE}」）`)
  const sessionsRoot = join(HOME, 'sessions')
  const runProbe = async (ask: string): Promise<ProbeRun> => {
    const probe = spawn(process.execPath, [PROBE, `${BASE}/?token=${token}`, '--open-session', TITLE, '--ask', ask, '--sessions', sessionsRoot], { cwd: ROOT, env: scrubbedEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
    const probeOut = probe.stdout
    const probeErr = probe.stderr
    let pout = ''
    let perr = ''
    probeOut.setEncoding('utf8')
    probeErr.setEncoding('utf8')
    probeOut.on('data', (c: unknown) => { pout += String(c) });
    probeErr.on('data', (c: unknown) => { perr += String(c) });
    const code = await new Promise<number | null>(res => probe.on('exit', res))
    let verdict: ProbeVerdict | null = null
    try {
      const parsed: unknown = JSON.parse(pout.slice(pout.indexOf('{')))
      verdict = isProbeVerdict(parsed) ? parsed : null
    } catch { /* 按无 verdict 报 */ }
    return { code, verdict, perr }
  };
  const findLog = () => {
    for (const g of readdirSync(sessionsRoot, { withFileTypes: true })) {
      if (!g.isDirectory()) continue
      const d = join(sessionsRoot, g.name, sessionId)
      if (existsSync(d)) return resolveSessionLog(d)
    }
    return null
  };
  const RESUME = '恢复指令测试：请只回复「恢复收到」四个字，不要做任何其他事。'
  const resumeRun = await new Promise<KickoffRun>((res) => {
    const proc = spawn(process.execPath, [join(ROOT, 'tools', 'channel', 'run-kickoff.ts'), '--port', String(PORT), '--token', token, '--session', sessionId, '--prompt', RESUME], { cwd: ROOT, env: scrubbedEnv(), stdio: ['ignore', 'pipe', 'pipe'] })
    const procOut = proc.stdout
    const procErr = proc.stderr
    let outText = ''
    let errText = ''
    procOut.setEncoding('utf8')
    procErr.setEncoding('utf8')
    procOut.on('data', (c: unknown) => { outText += String(c) });
    procErr.on('data', (c: unknown) => { errText += String(c) });
    proc.on('exit', code => { res({ code, outText, errText }) })
  });
  console.log(`cdp-ask.entry: 续跑模式 exit=${resumeRun.code}；stderr: ${resumeRun.errText.trim().split('\n').pop() ?? ''}`)
  check('② 续跑模式 exit 0（= 工具自报"送达已对账"）', resumeRun.code === 0)
  check('② 续跑模式回报的就是既有会话 id（未新建）', resumeRun.outText.trim() === sessionId)
  for (let i = 0; i < 30; i++) {
    const lp = findLog()
    if (lp !== null && runStateOf({ logPath: lp, wsRoot: WORKSPACE }).turnOpen === false) break
    await sleep(1_500)
  }
  const A = await runProbe('探针连通性测试：请只回复「探针收到」四个字，不要做任何其他事，不要读写任何文件。')
  console.log('=== 阶段①（空闲态）verdict 节选 ===')
  console.log(JSON.stringify({ sent: A.verdict?.sent, sentBy: A.verdict?.sentBy, landed: A.verdict?.landed, answered: A.verdict?.answered, reconcile: A.verdict?.reconcile, failed: A.verdict?.failed }, null, 1))
  check('① probe 退出码 0', A.code === 0)
  check('① sentBy ∈ 空闲态 send 家族（Send message / 发送消息）',
    typeof A.verdict?.sentBy === 'string' && IDLE_SEND_LABELS.includes(A.verdict.sentBy))
  check('① landed = true（journal 对账命中）', A.verdict?.landed === true)
  check('① 对账打在本会话日志上（自动探测 id 与建会话一致）', A.verdict?.reconcile?.sessionId === sessionId)
  check('① logPath 指向本会话', typeof A.verdict?.reconcile?.logPath === 'string' && A.verdict.reconcile.logPath.includes(sessionId))
  await rpc('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: '请立刻 spawn 一个名为 cdp-ask-holder 的 teammate，让它写一份 600 字以上的中文《文件命名规范》说明（越详细越好），然后你等它返回并汇报要点。不要问我任何问题。' }] } })
  await sleep(12_000) // 等子代理真起来（turn 保持 running 且非挂起 → primary 按钮 = queue/steer）
  const logPath3 = findLog()
  const pre3 = logPath3 === null ? { readable: false, turnOpen: null } : runStateOf({ logPath: logPath3, wsRoot: WORKSPACE })
  if (pre3.turnOpen !== true) {
    phase3NotRun = true
    console.log(`（未跑）阶段③前置不成立：turn 未保持 open（readable=${String(pre3.readable)}，turnOpen=${String(pre3.turnOpen)}）——`
      + 'Queue 标签的前提不在场，不判探针；按 verdict 契约计「未跑 ≠ 通过」。')
  }
  const B = phase3NotRun ? null : await runProbe('第二条（排队注入）：请只回复「探针收到」四个字，不要做任何其他事。')
  if (B !== null) {
    console.log('=== 阶段③（在飞态）verdict 节选 ===')
    console.log(JSON.stringify({ sent: B.verdict?.sent, sentBy: B.verdict?.sentBy, landed: B.verdict?.landed, answered: B.verdict?.answered, reconcile: B.verdict?.reconcile, failed: B.verdict?.failed }, null, 1))
    check('③ sentBy ∈ 在飞态 send 家族（Queue / Steer × 双语）——旧探针在此构造性零命中',
      typeof B.verdict?.sentBy === 'string' && INFLIGHT_SEND_LABELS.includes(B.verdict.sentBy))
    check('③ 对账目标 = 本会话（自动探测拿到的是本会话 id）', B.verdict?.reconcile?.sessionId === sessionId)
    console.log(`（信息）阶段③ landed=${String(B.verdict?.landed)}（reconcile=${B.verdict?.reconcile?.status ?? 'null'}）——排队落盘时机由服务端定，不作为判据。`)
    if (B.verdict?.answered !== true) console.log('（信息）阶段③ answered=false 与判据无关：本阶段判"标签是否被命中"，不是等模型回复。')
  }
} catch (error) {
  console.error(`cdp-ask.entry: 运行期失败——${error instanceof Error ? error.message : String(error)}`)
  checks.push(['运行期无异常', false])
} finally {
  if (child !== undefined) {
    const proc = child
    proc.kill('SIGTERM')
    await new Promise<void>((res) => { proc.once('exit', () => { res() }); setTimeout(res, 8000) });
    if (proc.exitCode === null) proc.kill('SIGKILL')
    console.log(`cdp-ask.entry: 通道已拆（exitCode=${proc.exitCode}）`)
  }
  await sleep(200)
}
console.log('=== 断言 ===')
let allOk = checks.length > 0
for (const [name, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`)
  if (!ok) allOk = false
}
console.log(!allOk
  ? 'cdp-ask.entry: FAILURE(S)——见上（真 UI 上发出/落盘未全绿）'
  : phase3NotRun
    ? 'cdp-ask.entry: 未跑（阶段③前置缺席：turn 未保持 open）——①② 已绿，③ 未判，未跑 ≠ 通过'
    : 'cdp-ask.entry: ALL PASS（空闲态发出并落盘 + 续跑唤醒落盘 + 在飞态 Queue message 标签命中；在飞态落盘时机不作判据）')
if (allOk && !phase3NotRun && !KEEP) {
  rmSync(WORKSPACE, { recursive: true, force: true })
}
if (allOk && phase3NotRun) process.exit(2)
process.exit(allOk ? 0 : 1)
