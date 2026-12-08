#!/usr/bin/env node
// record-role-fixture.ts — 角色组装面 fixture 录制工具（dev 工具态，非检查——命名语法不覆盖）。
// 为 snapshot-replay.entry 的多场景化录制 per-role canned 会话：boot research 档（真模型档，
// 需 DEEPSEEK_API_KEY）→ 以 <role> preset 建会话 → 发角色探针 prompt（含哨兵指令）→ 等回合
// 落定（哨兵出现在 **assistant 文本** + 日志静默）→ 解压会话日志写 fixture（人审后入库；
// 场景声明由人登记）。哨兵只认 assistant 文本：prompt 原文自带「探针完成」字样，全文 grep
// 会把死回合（上游流畸形耗尽重试、无任何 assistant 文本）误收成合格录制品——2026-10-13
// 实录 6 连 MALFORMED_RESPONSE 的死回合被旧判据误收，折算层（缺 assistant 文本）才咬住。
// 录一次，之后 keyless 永久回放（B 层组装请求 diff 钉 persona 全文 + 工具 schema）。
// ⚠ 副作用自知：每次录制在 dev home 会话组留一段一次性探针会话（事件数只有真实 run 的
// 零头）——量大后会污染 client-load.entry 的绑定窗（实红教训），按标题前缀
// 「用一两句话说明你作为」定期清理即可。
// 2026-10-18 实红复现与清理补充：生成式标题**会多次更新**，按"首个 title 事件"匹配会漏（我第一轮
// 清理就漏了）；清理脚本要按**全部** `"title":"…"` 事件任一命中来判，另把「渐进面探针会话」「探针会话…」
// 与本轮探针问句派生的标题一并纳入（本次共移出 60+ 场，移出=保留现场可逆，不删除）。
// 用法：source tools/env.sh && node --import tsx/esm tools/record/record-role-fixture.ts --role scout [--port 3105]
// BUG-019 修复：MCP server 经 npx 冷启动连接可能晚于首回合请求组装（时序骰子，实录 6 录
// 4 赢 2 输；宿主 stdout/logs 均无就绪信号可等）——写盘前验 MCP 组谓词，缺组即废弃本录并
// 有界重试，连续落败 fail-loud；mirror 无 mcp 行（MCP_PLAYWRIGHT=0 形态）时谓词不适用。
// 等待/重试替代时序运气（checks/AGENTS「等待显式状态」——此处显式状态 = 产出件谓词）。
import { spawn, execSync } from 'node:child_process'
import { writeFileSync, readFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { profileLayerIssues, runtimeVersionOf } from '../../checks/lib/shared/profile-health.ts'
import { requireCredentials, scrubbedEnv, withModelKey } from '../../checks/lib/shared/env.ts'
import { sentinelInAssistantText } from '../../checks/lib/shared/replay-request.ts'
import { PIN_FILES, pinLog, serializeSystemPin, serializeToolsPin } from '../../checks/lib/shared/replay-pins.ts'
import { fixedPointViolations, positionRoots, projectLog } from '../../checks/lib/shared/replay-project.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const argv = process.argv.slice(2)

/** 非对象（含数组）→ false。 */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value)

/** 未类型化 RPC 响应的字段读：非对象/字段缺席 → undefined（逐层收窄，不 cast）。 */
const fieldOf = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)

/** 未类型化文本的字符串面：字符串直取；标量显式 String；对象按 JSON 序列化（不落 `[object Object]`）。 */
const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return JSON.stringify(value)
}
const argOf = (name: string, fallback: string | null = null): string | null => {
  const i = argv.indexOf(`--${name}`)
  return i === -1 ? fallback : argv[i + 1] ?? null
}
const ROLE_ARG = argOf('role')
const PORT = Number(argOf('port', '3105'))
const SENTINEL = '探针完成'
const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 240_000
// BUG-019：MCP 组谓词（marker = mcp-resources 插件的 resource 工具名——请求工具表含它
// ⟺ MCP server 已在首请求前连接完毕）与有界重试上限。
const MCP_MARKER = 'list_mcp_resources'
const MAX_ATTEMPTS = 3

// 角色探针 prompt：一回合、零工具依赖（组装面钉 persona + 工具 schema 即可，工具路径由
// lead 场景承担）+ 哨兵收尾（A 层逐字命中判据）。lead 探针 = 2026-09-30 首录原文复用
// （BUG-013 重录路径：同探针 → 会话形状同构，C 金标准漂移最小化；lead 场景额外承担
// web_search/web_fetch 工具路径 + C 渲染金标准，故探针带真实检索步）。
const ROLE_PROMPTS = {
  lead: '用一两句话说明你作为主编（Lead）的立项/派工与定稿职责（你不代跑搜索，按研究手册协调团队），然后另起一行以「探针完成」收尾。不要调用任何工具。',
  scout: '这是一次**观察面录制探针**（最小步骤，不要写任何文件）：\n\n1. 用 web_search 搜一次「DSH harness」，给 2–3 个 query（同义/英文各一）；\n2. 用 web_fetch 抓两个 URL：结果里第一个官方域名的页面 + 它的 raw README（拿到正文即可）；\n3. 完成后另起一行逐字输出「探针完成」（四字原文，勿改为"已完成"），附一句话总结搜了什么、抓了什么。\n\n目的：为观察面渲染回归录制一段含 web_search + web_fetch 的最小会话流。\n',
  analyst: '用一两句话说明你作为 Analyst 的挖掘职责与证据卡纪律（来源四字段、摘录可回溯），然后另起一行以「探针完成」收尾。不要调用任何工具。',
  critic: '用一两句话说明你作为 Critic 的核查职责与狩猎对象（伪造链接、断链、记账不实），然后另起一行以「探针完成」收尾。不要调用任何工具。',
  'method-editor': '用一两句话说明你作为 Method Editor 的方法库编辑职责（何时被调用、产出什么、边界），然后另起一行以「探针完成」收尾。不要调用任何工具。',
}

function fail(msg: string): never { console.error(`record-role-fixture: ${msg}`); process.exit(2) }
type RoleId = keyof typeof ROLE_PROMPTS
const isRoleId = (value: string | null): value is RoleId =>
  value !== null && Object.prototype.hasOwnProperty.call(ROLE_PROMPTS, value)
if (!isRoleId(ROLE_ARG)) fail('需要 --role <角色 id>（可录集 = ROLE_PROMPTS 键，含 lead——重录 = 先删旧 session.v4.jsonl，录制品人审后入库）')
const ROLE: RoleId = ROLE_ARG
const envHome = process.env.DSH_HOME
if (!envHome) fail('未 source tools/env.sh（DSH_HOME 缺席）——与 L1/L2 同档自拒')
const DSH_HOME = resolve(envHome)
requireCredentials('record-role-fixture', { home: DSH_HOME })
{
  const issues = profileLayerIssues({
    profileDir: join(DSH_HOME, 'profiles', 'deep-research'),
    runtimeVersion: runtimeVersionOf(ROOT) ?? '',
    packDir: join(ROOT, 'packages', 'deep-research-pack'),
  })
  if (issues.length > 0) fail(issues.join('；'))
}
// 角色 fixture 住场景目录根（lead 的历史落点，ui.expected.md 同目录），其余角色住 <role>/ 子目录
const OUT_DIR = join(ROOT, 'snapshots', 'replay', 'research-face', ...(ROLE === 'lead' ? [] : [ROLE]))
if (existsSync(join(OUT_DIR, 'session.v4.jsonl'))) fail(`${OUT_DIR}/session.v4.jsonl 已在——重录请先删除（录制品人审后入库，不静默覆盖）`)

// mirror 是否声明 mcp 行：决定 MCP 组谓词是否适用（MCP_PLAYWRIGHT=0 形态无此行，
// 竞态与 MCP 组都不存在，谓词跳过——fail-loud 不误伤该形态）。
const mirrorPatch = join(DSH_HOME, 'profiles', 'deep-research', 'cordis.patch.yml')
const expectMcp = existsSync(mirrorPatch) && /mcp|playwright/i.test(readFileSync(mirrorPatch, 'utf8'))

// ── boot + 录一次：返回会话日志全文；spawn/cleanup 每次尝试独立（含 fail 路径——
//    process.exit 跳过 finally，故 fatal 一律 throw，由顶层统一打印并退出）。──
const VENDOR = join(ROOT, 'vendor', 'dsh')
const bin = join(VENDOR, 'apps', 'cli', 'src', 'bin.ts')

const recordOnce = async () => {
  // LLM 流 socket 隔离预载（用户指令 2026-10-13：一次性连接不复用——postmortem 2026-10-13）
  const iso = join(ROOT, 'tools', 'channel', 'llm-socket-isolation.cjs')
  const child = spawn(process.execPath, ['--import', 'tsx/esm', bin, '--profile', 'deep-research', '--', '--port', String(PORT), '--no-open'], { cwd: VENDOR, env: withModelKey(scrubbedEnv({ DSH_HOME, PATH: process.env.PATH, NODE_OPTIONS: `--require ${iso}` })), stdio: ['ignore', 'pipe', 'pipe'], detached: true })
  let output = ''
  // 用对象槽承载跨回调状态：`let x = false` 会被 TS 流分析窄化成字面量 false（回调里的赋值不在流内）。
  const childGone = { value: false }
  child.on('exit', () => { childGone.value = true })
  const banner = new Promise<{ token: string }>((res, rej) => {
    const onData = (chunk: unknown): void => {
      output += String(chunk)
      const m = new RegExp(`http://127\\.0\\.0\\.1:${PORT}/\\?token=(\\S+)`).exec(output)
      const token = m?.[1]
      if (token !== undefined) res({ token })
    }
    // setEncoding：管道 chunk 可落在多字节字符中间，不先解码会撕成 U+FFFD（判据匹配假红）。
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('exit', code => { rej(new Error(`web 进程提前退出（code ${String(code)}）\n${output.slice(-600)}`)) })
    setTimeout(() => { rej(new Error(`等待启动横幅超时\n${output.slice(-600)}`)) }, BOOT_TIMEOUT_MS)
  })
  const cleanup = (): void => {
    const childPid = child.pid
    if (childPid === undefined) { child.kill('SIGKILL'); return }
    try { process.kill(-childPid, 'SIGKILL') } catch { child.kill('SIGKILL') }
  }
  try {
    const { token } = await banner
    const base = `http://127.0.0.1:${PORT}`
    const response0 = await fetch(`${base}/?token=${token}`, { redirect: 'manual' })
    const cookie = response0.headers.getSetCookie().map(c => c.split(';')[0]).join('; ')
    let rpcId = 0
    const rpc = async (endpoint: string, args: unknown) => {
      const response = await fetch(`${base}/api/${endpoint}`, {
        method: 'POST', headers: { 'content-type': 'application/json', cookie },
        body: JSON.stringify({ type: 'client-request', rpcId: `rec-${++rpcId}`, method: endpoint, payload: { args } }),
      })
      const body: unknown = await response.json()
      const result = fieldOf(body, 'result')
      if (fieldOf(result, 'ok') !== true) {
        const errorMessage = fieldOf(fieldOf(result, 'error'), 'message')
        throw new Error(`${endpoint} 失败: ${typeof errorMessage === 'string' ? errorMessage : JSON.stringify(body).slice(0, 200)}`)
      }
      return fieldOf(result, 'value')
    }

    const ws = await rpc('workspace/create', { request: { path: join(ROOT, 'research-workspace') } })
    const workspaceId = fieldOf(fieldOf(ws, 'workspace'), 'workspaceId') ?? fieldOf(ws, 'workspaceId')
    const created = await rpc('session/create', { request: { workspaceId, agentPreset: ROLE } })
    const sessionId = textOf(fieldOf(created, 'id') ?? fieldOf(created, 'sessionId'))
    console.log(`  会话已建（preset=${ROLE}，id=${sessionId}）——发探针 prompt…`)
    await rpc('session/prompt', { request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: ROLE_PROMPTS[ROLE] }] } })

    // ── 等回合落定：本会话日志出现哨兵 + 日志静默（连续 3 次轮询字节数不变——team-preflight
    //    时序教训：标记早现 ≠ 回合完成）──
    const SESSIONS = join(DSH_HOME, 'sessions')
    const group = readdirSync(SESSIONS).find(d => d.includes('research-workspace'))
    if (group === undefined) throw new Error('sessions 根下未发现 research-workspace 会话组（先 source tools/env.sh 并起过 web）')
    const logOf = (sid: string): string => join(SESSIONS, group, sid, 'session.v4.jsonl.zstd')
    const readLog = (log: string): string | null => { try { return execSync(`zstd -dc "${log}" 2>/dev/null`, { maxBuffer: 64 * 1024 * 1024 }).toString('utf8') } catch { return null } }
    // 哨兵只认 assistant 文本 + 等日志静默（死回合防误收，2026-10-13）。判据正本 =
    // lib/replay-request（BUG-030 起与 snapshot-replay.entry A 层同源，不再各持一份）。
    let logText = null
    let lastSize = -1
    let quietRounds = 0
    const deadline = Date.now() + TURN_TIMEOUT_MS
    while (Date.now() < deadline) {
      await sleep(4_000)
      logText = readLog(logOf(sessionId))
      if (logText === null) { if (childGone.value) break; continue }
      const hasSentinel = sentinelInAssistantText(logText, SENTINEL)
      const size = statSync(logOf(sessionId)).size
      quietRounds = size === lastSize ? quietRounds + 1 : 0
      lastSize = size
      if (hasSentinel && quietRounds >= 3) break
      if (childGone.value) break
    }
    if (logText === null || !sentinelInAssistantText(logText, SENTINEL)) {
      const err = Object.assign(
        new Error(`回合未在 ${TURN_TIMEOUT_MS / 1000}s 内落定（哨兵「${SENTINEL}」未出现在任何 assistant 文本里——死回合/上游失败窗口不收）——真模型回合未走通`),
        { fatal: true },
      )
      throw err
    }
    return logText
  } finally {
    cleanup()
  }
}

const sleep = (ms: number): Promise<void> => new Promise<void>(done => { setTimeout(done, ms) })

// ── MCP 组谓词 + 有界重试（BUG-019）：工具表缺 MCP 组 = 竞态输家，回放 B 层必假红——
//    废弃不写盘，重试；连续落败 fail-loud（带处置入口）。 ──
let logText = null
try {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) console.log(`  第 ${attempt}/${MAX_ATTEMPTS} 次尝试（上次工具表缺 MCP 组——BUG-019 竞态，已废弃不写盘）…`)
    logText = await recordOnce()
    if (!expectMcp || logText.includes(MCP_MARKER)) break
    console.log('  工具表缺 MCP 组（首请求组装早于 MCP server 连接）——废弃本次录制品，不写盘')
    logText = null
  }
} catch (error) {
  const fatal = error !== null && typeof error === 'object' && 'fatal' in error && Boolean(error.fatal)
  const message = error instanceof Error ? error.message : String(error)
  console.error(`record-role-fixture: ${message}`)
  process.exit(fatal ? 2 : 1)
}
if (logText === null) {
  fail(`连续 ${MAX_ATTEMPTS} 次录制工具表均缺 MCP 组（BUG-019 竞态）——检查 mirror 的 mcp 行与 npx 可达性；若修复已入库则此路径为回归（卡 = _backlog/bugs/BUG-019-recorder-mcp-race.md，已修则在其 fixed_bugs 归档）`)
}
console.log(`  回合落定（${expectMcp ? 'MCP 组在场 + ' : ''}哨兵在场 + 日志静默）——写 fixture…`)
mkdirSync(OUT_DIR, { recursive: true })
// 投影（形态 = checks/lib/shared/replay-project）：先让原始持久化日志成为归一化**不动点**——剥 seq/time 包络、
// header 身份 → `{{session:1}}`/`{{cwd}}`/createdAt 0、uuid 身份首见令牌、位置根（本次 cwd / DSH_HOME / 仓根 /
// 端口）→ 带类型令牌、time-context → 结构。回放器接受投影态并自补稠密 seq（vendor parseSessionFixture）。
// 入口对 live 日志用同一函数投影后逐字比，故比对侧不再需要句式正则。
const roots = positionRoots({ cwd: join(ROOT, 'research-workspace'), dshHome: DSH_HOME, repoRoot: ROOT, guiPort: PORT })
const projected = projectLog(logText, roots)
// 请求面 pin（形态 = checks/lib/shared/replay-pins）：`request/header.tools` 与 system-prompt 正文
// 抽成可读 sidecar，日志里只留 `{{tools}}`/`{{system}}`。理由：工具 schema 内联时改一个工具描述
// 的 diff 是"整行变了"（B 层要求逐字全等 → 每次重录都得人审），抽出来后才看得见改了哪个字段。
// 写入 = 单一正本（pinLog），因此 fixture 与侧车永远同代，不存在"改了侧车没重录"的合法路径。
const pinned = pinLog(projected.log)
const residual = fixedPointViolations(pinned.log, roots)
if (residual.length > 0) fail(`录制品投影后仍有残留，不写盘（根表与录制身份不符）：\n  ${residual.join('\n  ')}`)
writeFileSync(join(OUT_DIR, 'session.v4.jsonl'), pinned.log)
writeFileSync(join(OUT_DIR, PIN_FILES.tools), serializeToolsPin(pinned.pins.tools))
writeFileSync(join(OUT_DIR, PIN_FILES.system), serializeSystemPin(pinned.pins.system))
// 场景身份住 snapshots/replay/research-face/snapshot.json（replay smoke 的实际驱动输入）。
// 录制器不代写它：manifest 是正本，新角色/重录后由人把录制身份（codeAnchor/vendor/recordedAt）
// 填进对应 case——smoke 会因 case 集 ≠ 盘上 presets/ 而 fail-loud，漏登记不会静默通过。
const relDir = ROLE === 'lead' ? '' : `${ROLE}/`
console.log(`  已写 ${OUT_DIR}/session.v4.jsonl + ${PIN_FILES.tools} + ${PIN_FILES.system}——请在 snapshots/replay/research-face/snapshot.json 登记 case「${ROLE}」（fixture: ${relDir}session.v4.jsonl、pins: {system: ${relDir}${PIN_FILES.system}, tools: ${relDir}${PIN_FILES.tools}} + 录制身份），人审后入库（git add）。`)
if (ROLE === 'scout') console.log('  C 金标准刷新 = snapshot-replay.entry --update-expected + 人审。')
