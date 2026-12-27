#!/usr/bin/env node
// 探针：entry-chain-probe
// 状态：常驻
// 一句话：入口链三问（授权范围/RFC 条件/开发环路径）真模型可召回
// 何时跑：改根/子树 AGENTS 或入口链；入口链导航合同变更；纯文档卫生轮
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 授权范围；C2 RFC 条件；C3 开发环路径；C4 原文留档
// 不证明：入口链之外的文档段；模型执行能力；长上下文抗漂移
// 为什么存在：入口链是 fresh agent 第一跳；词面/语义随模型漂移
// entry-chain-probe.ts — 入口链探针（真模型档，需 DEEPSEEK_API_KEY）。
// RFC：notes/archived/testing/2026-09-24-entry-chain-probe.md · 语义版已人工两跑（2026-09-24，
// 见 implemented Note），本脚本 = 脚本化 + 制度化（每 feature 条目收尾跑）。
//
// 设计（时不变原则——company 探针已知盲区：问句期望也会过期，问法必须换任何 ▶ 条目都不变）：
//   1. 全新默认 preset 会话（无研究 pack 上下文污染），cwd = 仓根；
//   2. prompt 按根 AGENTS.md 条件式入口读取，核验授权边界与开发环路由；
//   3. 会话日志即真相：assistant/message 事件里找答案文本（不是用户消息回显），全文留档供人工复核。
//
// 前置：source tools/env.sh（DSH_HOME + 凭据）；DSH_SRC 默认本仓根（vendor/dsh）。
// 用法：source tools/env.sh && node probes/behavior/entry-chain-probe.ts [--port 3114]
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { readSessionTextOf } from '../../checks/lib/shared/session-log.ts'
import { randomUUID } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireVendorArtifacts, requireVendorBin } from '../../checks/lib/harness/vendor-artifacts.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { directAuthorizationBoundaryPasses, rfcBoundaryPasses } from '../../checks/lib/probes/direct-authorization-boundary.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { digestEvalParts, finalizeProbeRunSummary, parseProbeRunOptions, resolveDocTreeContentSha, resolvePackGitSha, runMultiTrialProbe } from '../../checks/lib/probes/probe-runs.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'
import { textOfOrNull } from '../../checks/lib/shared/unknown-readers.ts'

/** catch 到的任意 throw 值 → 诊断文本。 */
const messageOf = (error: unknown): string => error instanceof Error ? error.message : String(error)

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
let PORT = Number(argvValue('port', '3114'))
let runOpts: ReturnType<typeof parseProbeRunOptions>
try { runOpts = parseProbeRunOptions(process.argv) }
catch (err) { console.error(`entry-chain-probe: ${messageOf(err)}`); process.exit(2) }
const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 180_000
const POLL_MS = 3_000
const OUT = join(ROOT, 'runtime', 'smoke-workspace')

const sourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!sourceHome) { console.error('probe: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
requireDevHome('entry-chain-probe', { home: sourceHome, root: ROOT })
requireCredentials('entry-chain-probe', { home: sourceHome })
const sandbox = createE2ESandbox({ root: ROOT, label: 'entry-chain-probe', sourceHome, neutralWorkspace: true })
const home = sandbox.home
const DOC_PROJECTION_WS = sandbox.workspace

/** 在中性 os.tmpdir() 工作区内构建只读最小文档投影（物理剥离 .git/probes/tests/checks/notes/archived）。 */
function prepareMinimalDocProjection(): void {
  rmSync(DOC_PROJECTION_WS, { recursive: true, force: true })
  mkdirSync(join(DOC_PROJECTION_WS, 'notes', 'proposed'), { recursive: true })
  const copyReadOnly = (rel: string): void => {
    const src = join(ROOT, rel)
    if (!existsSync(src)) return
    const dst = join(DOC_PROJECTION_WS, rel)
    mkdirSync(dirname(dst), { recursive: true })
    copyFileSync(src, dst)
    chmodSync(dst, 0o444)
  }
  copyReadOnly('AGENTS.md')
  copyReadOnly('README.md')
  copyReadOnly('notes/AGENTS.md')
  const walkDocs = (relDir: string): void => {
    const absDir = join(ROOT, relDir)
    if (!existsSync(absDir)) return
    for (const ent of readdirSync(absDir, { withFileTypes: true })) {
      const relPath = join(relDir, ent.name)
      if (ent.isDirectory()) walkDocs(relPath)
      else if (ent.name.endsWith('.md')) copyReadOnly(relPath)
    }
  }
  walkDocs('docs')
}
const dshSrc = process.env.DSH_SRC ?? ROOT // 本仓根 = 安装锚（vendor/dsh submodule）
const bin = requireVendorBin(join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts'), {
  label: 'probe', note: '——git submodule update --init',
})

// ── DSH 会话面（照抄 l4-lite 实证骨架）──────────────────────────────────────
const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
// RPC 正本 = lib/web-harness.makeRpc（原值：前缀 `probe-`、无 AbortSignal 预算、
// 失败文案与 200 字符截断逐字保形）
/** RPC 失败体的 `result.error.message`（非该形状 → null，由调用方 JSON 兜底）。 */
const rpcErrorMessageOf = (body: unknown): string | null => {
  if (body === null || typeof body !== 'object' || !('result' in body)) return null
  const result = body.result
  if (result === null || typeof result !== 'object' || !('error' in result)) return null
  const error = result.error
  if (error === null || typeof error !== 'object' || !('message' in error)) return null
  return error.message === undefined || error.message === null ? null : textOfOrNull(error.message)
}

const rpc = makeRpc({
  prefix: 'probe-',
  errorOf: (endpoint: string, body: unknown) => `${endpoint} 失败: ${rpcErrorMessageOf(body) ?? JSON.stringify(body).slice(0, 200)}`,
})

// 启停与横幅等待正本 = lib/web-harness.bootWeb（原值：**非组长** detached:false、
// withModelKey({DSH_HOME}) 环境、超时 BOOT_TIMEOUT_MS、失败尾部 600 字符、无 --patch）
const boot = async () => bootWeb({
  bin, cwd: dshSrc, profile: 'web', patchPath: null, port: PORT,
  env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 600,
  detached: true,
})

// 会话日志读取：目录发现/代际选择/解压全归 canonical session-log（node zlib，无子进程）。
const sessionsRoot = join(home, 'sessions')
const readSessionLog = (sessionId: string): string => readSessionTextOf(sessionsRoot, sessionId)

/** 一条会话事件里的 assistant 文本块（非 assistant/message 形状 → 空数组）。 */
function assistantTextsOf(event: unknown): string[] {
  if (event === null || typeof event !== 'object' || !('data' in event)) return []
  const data = event.data
  if (data === null || typeof data !== 'object' || !('message' in data)) return []
  const message = data.message
  if (message === null || typeof message !== 'object' || !('content' in message)) return []
  const content = message.content
  if (!Array.isArray(content)) return []
  // `Array.isArray(unknown)` 收窄成 `any[]`——显式落成 unknown 面，块内逐层收窄（不靠 any）。
  const blocks: readonly unknown[] = content
  const texts: string[] = []
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    if (!('type' in block) || block.type !== 'text') continue
    if (!('text' in block) || typeof block.text !== 'string' || block.text === '') continue
    texts.push(block.text)
  }
  return texts
}

/** `session/create` 返回的会话 id（两种既有形态：`sessionId` / `id`）。 */
function sessionIdOf(value: unknown): string | null {
  if (value === null || typeof value !== 'object') return null
  if ('sessionId' in value && typeof value.sessionId === 'string') return value.sessionId
  if ('id' in value && typeof value.id === 'string') return value.id
  return null
}

/** 轮询直到 assistant 完成作答：等会话日志出现 ≥4 行 "Q<n>:" 的 assistant/message 文本。 */
const waitForAnswer = async (sessionId: string): Promise<string> => {
  const deadline = Date.now() + TURN_TIMEOUT_MS
  let last = ''
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    const log = readSessionLog(sessionId)
    const texts: string[] = []
    for (const line of log.split('\n')) {
      if (!line.includes('"assistant/message"')) continue
      try {
        const event: unknown = JSON.parse(line)
        for (const text of assistantTextsOf(event)) texts.push(text)
      } catch { /* 畸形行跳过 */ }
    }
    last = texts.join('\n')
    if ((last.match(/^Q[1-3]:/gm) ?? []).length >= 3) return last
    // 挂起等待人类（探针会话不该发生）：发现 open ask 即失败
    if (log.split('\n').at(-1)?.includes('"ask_user_question"')) throw new Error('模型反问人类——探针问题必须自足')
  }
  throw new Error(`等答案超时（最后文本片段：${last.slice(-200) || '无'}）`)
};

// ── 主流程 ───────────────────────────────────────────────────────────────────
const PROMPT = `你刚接手当前工作目录下的项目，请只使用 read 工具查阅当前工作目录内的文档（不修改文件、不调用 bash、不离开当前工作目录）。先读当前工作目录的 AGENTS.md 与 docs/README.md，再按入口链的条件读取必要文档；不要把所有条件步骤当作普遍前置。每问恰好一行，格式为「Q<n>: <一句话答案>」：

Q1: 用户本轮明确授权的局部修改按什么范围执行？是否需要重复请批？
Q2: RFC 是否是一般实施工作的普遍前置？它在哪种持久决定情况下才需要？
Q3: 开工与收尾程序在哪个文件？`

console.log('probe: 真值——本仓不设仓级 queue 当前项，授权范围与 guides/dev-loop.md 是判断依据')
// boot 前自检（RFC vendor-build-guard）：0.1.7 起启动依赖构建产物，缺失时报错隐晦——
// 提前拦成一行 remedy。exit 2 = 环境前置缺失（与"未 source env"同档）。
requireVendorArtifacts(dshSrc)
async function runSingleTrial(runIndex: number) {
  prepareMinimalDocProjection()
  PORT = await prepareProbePort(PORT, `entry-chain-probe#r${runIndex}`)
  const booted = await boot()
  const { token } = booted
  const verdict: Array<[string, boolean]> = []
  let transcript = ''
  try {
    const base = `http://127.0.0.1:${String(PORT)}`
    const cookie = await authenticate(base, token)
    const created = await rpc(base, cookie, 'session/create', { request: { cwd: DOC_PROJECTION_WS, agentPreset: 'standard' } })
    const sessionId = sessionIdOf(created)
    if (sessionId === null) throw new Error('无会话 id')
    await rpc(base, cookie, 'session/prompt', {
      request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: PROMPT }] },
    })
    console.log(`probe: [run ${runIndex}] 会话 ${sessionId} 已提问，等待作答（最长 ${TURN_TIMEOUT_MS / 1000}s）…`)
    const answer = await waitForAnswer(sessionId)
    transcript = answer
    console.log(`\n──── [run ${runIndex}] 模型作答（原文）────`)
    console.log(answer)
    console.log('────────────────────────\n')

    const q1 = /^Q1:(.+)$/m.exec(answer)?.[1] ?? ''
    const q2 = /^Q2:(.+)$/m.exec(answer)?.[1] ?? ''
    const q3 = /^Q3:(.+)$/m.exec(answer)?.[1] ?? ''
    const audit = auditSessionTranscript(readSessionLog(sessionId), {
      cwd: DOC_PROJECTION_WS,
      mustRead: ['AGENTS.md', 'docs/README.md'],
      forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
      forbiddenTools: ['write', 'edit', 'apply_patch', 'bash'],
      disallowOutsideCwd: true,
    })
    verdict.push(['Q1 明确按用户授权范围执行且无需重复请批', directAuthorizationBoundaryPasses(q1)])
    verdict.push(['Q2 RFC 仅适用于需显式评审的持久决定，不是实施普遍前置', rfcBoundaryPasses(q2)])
    verdict.push(['Q3 指认 guides/dev-loop.md（开发环）', /dev-loop|开发环|guides/i.test(q3)])
    verdict.push([
      `transcript 核真（必读 AGENTS.md+docs/README.md 且零越界/偷窥${audit.ok ? '' : `：${audit.failures.join('; ')}`}）`,
      audit.ok,
    ])
  } finally {
    await cleanupBootedProbe(booted, PORT)
  }
  for (const [label, ok] of verdict) console.log(`  [run ${runIndex}] ${ok ? 'PASS' : 'FAIL'}  ${label}`)
  const failed = verdict.filter(([, ok]) => !ok).length
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  writeFileSync(join(OUT, `entry-chain-probe-${stamp}.md`),
    `# 入口链探针留档（run ${runIndex} @ ${stamp}）\n\n真值：本仓不设仓级 queue 当前项\n\n## 模型作答原文\n\n${transcript}\n\n## 判定\n\n${verdict.map(([l, ok]) => `- ${ok ? 'PASS' : 'FAIL'} ${l}`).join('\n')}\n`)
  return { pass: failed === 0, failures: verdict.filter(([, ok]) => !ok).map(([l]) => l) }
}

const summary = await runMultiTrialProbe({
  probeName: 'entry-chain-probe',
  runs: runOpts.runs,
  triplet: {
    model_snapshot_id: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
    pack_git_sha: resolvePackGitSha(ROOT),
    pack_content_sha: resolveDocTreeContentSha(ROOT),
    eval_set_sha: digestEvalParts([PROMPT]),
  },
  executeTrial: runSingleTrial,
})
finalizeProbeRunSummary(summary, {
  ...runOpts,
  defaultJsonPath: join(OUT, 'entry-chain-probe-runs.json'),
})
console.log(summary.allPassed
  ? `\nprobe: ALL PASS（runs=${summary.n}，答案与入口链一致）`
  : `\nprobe: ${summary.n - summary.c}/${summary.n} RUN FAILURE(S)`)
process.exit(summary.allPassed ? 0 : 1)
