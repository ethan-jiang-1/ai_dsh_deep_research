#!/usr/bin/env node
// tools/channel/run-kickoff.ts — run 通道会话驱动（④ run-mechanics 的操作面，真模型档配套）。
// 对已在跑的 run 通道 web 做 session/create（+ 可选 session/prompt）——会话日志即真相，
// 本脚本不做研究断言。
//
// 两种模式：
//   · 开工（缺省）：session/create 建新会话（+ 可选送 kickoff 指令）；
//   · **续跑**（`--session <id>`）：**不新建**，把指令注入**既有会话**——中断恢复的操
//     作面（guides/run-ops.md §3：挂起/停摆的会话不会因通道重启消失，发恢复指令即唤醒；本模式
//     是该承诺的可复跑工具，等价于人在 GUI 里手打一句）。挂起问询是活等待（`timeout: -1`）时
//     拒绝注入（exit 2，bundle 零改动）——文本对开放回合永不被消费；§Decisions 记账行只在送达
//     对账成立后落（BUG-505；时序正本 = checks/lib/channel/resume-kickoff.ts）。
//
// 用法：
//   node tools/channel/run-kickoff.ts --port 3083 --token <t> [--cwd <dir>] [--preset lead] [--prompt <text> | --prompt-file <f>]
//   node tools/channel/run-kickoff.ts --port 3083 --token <t> --session <id> (--prompt <text> | --prompt-file <f>)
// 输出：session id（stdout，一行）——后续日志核对/仪表盘观察用它定位。
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { resumeKickoff } from '../../checks/lib/channel/resume-kickoff.ts'
import { usageError } from '../../checks/lib/shared/cli-exit.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const args = process.argv.slice(2)
const flag = (name: string, dflt: string | null): string | null => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] ?? null : dflt
};
const port = flag('--port', process.env.DSH_RUN_PORT || '3083')
const token = flag('--token', null)
const defaultWorkspace = process.env.DSH_RUN_WORKSPACE ? resolve(process.env.DSH_RUN_WORKSPACE) : resolve(ROOT, 'research-workspace')
const cwd = flag('--cwd', defaultWorkspace)
const preset = flag('--preset', 'lead')
const promptFile = flag('--prompt-file', null)
const resumeSessionId = flag('--session', null)
let prompt = flag('--prompt', null)
if (promptFile) prompt = readFileSync(resolve(process.cwd(), promptFile), 'utf8')
if (!token) {
  usageError('缺 --token（web 横幅里的 token）——未跑 ≠ 失败')
}

const base = `http://127.0.0.1:${port}`

// token → cookie（同 team-preflight.e2e 的 authenticate 形状）
const authRes = await fetch(`${base}/?token=${token}`, { redirect: 'manual' })
const cookies = [...authRes.headers.getSetCookie()]
if (cookies.length === 0) throw new Error('token 交换没拿到 cookie')
const cookie = cookies.map(c => c.split(';')[0]).join('; ')

/** 松取对象字段（RPC 载荷是 unknown；非对象 → undefined）。 */
const fieldOf = (value: unknown, key: string): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : undefined

let rpcId = 0
const rpc = async (endpoint: string, args_: unknown) => {
  const res = await fetch(`${base}/api/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ type: 'client-request', rpcId: `rk-${++rpcId}`, method: endpoint, payload: { args: args_ } }),
  })
  const body: unknown = await res.json()
  const result = fieldOf(body, 'result')
  const ok = fieldOf(result, 'ok')
  if (!(typeof ok === 'boolean' && ok)) throw new Error(`${endpoint} 失败: ${JSON.stringify(body).slice(0, 300)}`)
  return fieldOf(result, 'value')
};

// 会话创建形态（2026-09-26 实测）：**workspaceId 与 cwd 二选一**（同传报 bad-request）。
// 走 workspaceId 才会把会话关联进该工作区（侧栏可见 + 服务端 reconciliation 认它）；
// cwd 形态建的会话不进侧栏、且 cwd 不在工作区内时手册不注入（agent-instructions 从 cwd
// 向上发现 AGENTS.md）。故：默认路径 = 找/建 research-workspace 的 workspaceId 再建会话；
// --cwd 显式指定时退回 cwd 形态（兼容旧用法，会在 stderr 提示副作用）。
// ── 续跑模式（--session）：不新建会话，只注入指令 ──
// 为什么必须有：文档承诺的恢复动作（向停摆会话发恢复指令）此前没有常驻工具，只能现场写临时脚本
// ——2026-10-11 实测正是这样唤醒了一场停摆的 run。承诺了动作却没有工具 = 动作不可复跑。
if (resumeSessionId !== null) {
  if (!prompt) {
    console.error('run-kickoff: 续跑模式（--session）必须给 --prompt 或 --prompt-file（没有要送的东西）')
    process.exit(2)
  }
  // 送达判据 = 会话日志里出现本条 user/message（同 cdp-probe：凡"向在飞会话注入输入"的工具，
  // 成功判据都对账 journal 落盘，而不是"RPC 返回 ok"——RPC ok 只证明服务端收下了请求）。
  const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
  if (home === null) {
    console.error('run-kickoff: 续跑模式要对账送达，需先 source tools/env.sh（DSH_HOME 缺席 → 无法定位会话日志）')
    process.exit(2)
  }
  // 决策与时序住 checks/lib/channel/resume-kickoff.ts（BUG-505）：活等待（timeout:-1）在发送前
  // 拒绝且 bundle 零改动；§Decisions 记账只在送达对账成立之后落——先记账后核事实 = 伪造拍板记录。
  const result = await resumeKickoff({
    sessionId: resumeSessionId,
    prompt,
    home,
    workspaceRoot: defaultWorkspace,
    rpc,
  })
  for (const notice of result.notices) console.error(notice)
  if (result.code === 2) process.exit(2)
  console.log(resumeSessionId)
  if (result.code === 0) {
    console.error(`run-kickoff: 已唤醒既有会话 ${resumeSessionId.slice(0, 12)}…（续跑模式，未新建会话；送达已对账 = 会话日志出现本条）`)
    process.exit(0)
  }
  console.error(`run-kickoff: 注入已发出但**送达未对账**（会话 ${resumeSessionId.slice(0, 12)}…）——`
    + '要么该会话已终局化（通道重启后的在飞会话回不到输入面），要么日志尾部尚未落盘；'
    + '请按 guides/run-ops.md §5 判断走"重跑通道 + 新会话"路径。')
  process.exit(1)
}

const workspacePath = defaultWorkspace
let created: unknown
if (cwd === workspacePath) {
  const ws = await rpc('workspace/create', { request: { path: workspacePath } })
  const workspaceId = fieldOf(fieldOf(ws, 'workspace'), 'workspaceId') ?? fieldOf(ws, 'workspaceId')
  if (typeof workspaceId !== 'string') throw new Error(`拿不到 workspaceId：${JSON.stringify(ws).slice(0, 300)}`)
  created = await rpc('session/create', { request: { workspaceId, agentPreset: preset } })
  console.error(`run-kickoff: 会话建在 research-workspace（workspaceId=${workspaceId.slice(0, 8)}…，侧栏可见 + 手册注入）`)
} else {
  created = await rpc('session/create', { request: { cwd, agentPreset: preset } })
  console.error(`run-kickoff: --cwd 形态（${cwd}）——注意：该形态的会话不进侧栏；cwd 非研究工作区时手册不注入`)
}
const sessionId = fieldOf(created, 'id') ?? fieldOf(created, 'sessionId')
if (typeof sessionId !== 'string') throw new Error(`无会话 id：${JSON.stringify(created).slice(0, 300)}`)
console.log(sessionId)

if (prompt) {
  // 新建分支只发 kickoff 指令、不写 §Decisions：记账只属于"续跑关闭挂起"那一支
  // （BUG-041；2026-10-18 教训：两个 session/prompt 站点，接线错挂到新建分支 = 恢复路径静默不记账）。
  await rpc('session/prompt', {
    request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] },
  })
  console.error(`run-kickoff: prompt 已送入会话 ${sessionId.slice(0, 8)}…（cwd=${cwd}, preset=${preset}）`)
}
