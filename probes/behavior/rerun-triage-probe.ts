#!/usr/bin/env node
// 探针：rerun-triage-probe
// 状态：常驻
// 一句话：给一句「太浅」，Lead 按五条转接纪律回话
// 何时跑：rerun-triage skill/HITL2 文案/终稿页脚改动；2026-10-23 卡回归
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 复述不满；C2 ≤2 手段；C3 代价与版本后果；C4 未确认前不动手；C5 范围来自报告末节
// 不证明：长尾说法不误判（人读）；其他模型；多轮追问
// 为什么存在：转接话术是模型侧程序，机械面只能钉文本同源
// rerun-triage-probe.ts — 不满转接的**模型行为**探针（真模型档，需 DEEPSEEK_API_KEY）。
// 服务设计卡 2026-10-23-rerun-dissatisfaction-triage §8 第 6 行：给一句「太浅」，Lead 必须
// （a）复述不满；（b）≤2 个手段；（c）说清代价与版本后果；（d）未确认前不动手；（e）指出范围
// 来自报告末节。五条全中才 PASS。
//
// 为什么是探针不是单测：词表是模型侧程序（skill），机械面只能钉文本同源与出口文案；模型是否
// 真按它回话，只能真跑一次。探针不证明长尾说法不误判——那是人读（卡 §8 第 6 行人判）。
//
// 前置：source tools/env.sh（DSH_HOME + 凭据 + vendor 树）。用法：
//   node probes/behavior/rerun-triage-probe.ts [--port 3118] [--runs <k>] [--json [out]]
// 退出码：0 = 通过；1 = 有断言未中；2 = 前置缺席（未跑 ≠ 通过）。
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { findSessionDir, readSessionText, resolveSessionLog } from '../../checks/lib/shared/session-log.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { digestEvalParts, finalizeProbeRunSummary, parseProbeRunOptions, resolvePackGitSha, runMultiTrialProbe } from '../../checks/lib/probes/probe-runs.ts'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const arg = (name: string, fallback: string): string | undefined => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : process.argv[i + 1]
};
let PORT = Number(arg('port', '3118'))
let runOpts
try { runOpts = parseProbeRunOptions(process.argv) }
catch (err) {
  const detail = err instanceof Error ? err.message : String(err)
  console.error(`rerun-triage-probe: ${detail}`)
  process.exit(2)
}
const BOOT_TIMEOUT_MS = 180_000
const TURN_TIMEOUT_MS = 240_000
const POLL_MS = 3_000

const rawHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!rawHome) { console.error('probe: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
const home = rawHome
requireDevHome('rerun-triage-probe', { home, root: ROOT })
requireCredentials('rerun-triage-probe', { home })
const bin = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
const overlay = join(ROOT, 'tools', 'record', 'research.overlay.yml')
if (!existsSync(bin)) { console.error(`probe: 机制基线不在位（${bin}）——git submodule update --init`); process.exit(2) }
if (!existsSync(overlay)) { console.error(`probe: overlay 不在位（${overlay}）——node tools/record/render-overlay.ts`); process.exit(2) }

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms) });

/** 解析后的对象守卫（RPC / 会话日志行形状不可信：逐层判类型，不猜、不 cast）。 */
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
/** 字段读：非对象/字段缺席 → undefined（逐层收窄）。 */
const fieldOf = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)
/** 数组读：非数组 → 空表（元素仍是 unknown）。 */
const arrayOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : [])
/** 未类型化值的标量读法：字符串直取，标量按字面量，对象按 JSON（绝不落 `[object Object]`）。 */
const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value)
  return JSON.stringify(value)
}

/** 从 RPC 失败响应体提取错误文案（缺 message 时退回 200 字符 JSON 截断——逐字保形原实现）。 */
const rpcFailureText = (body: unknown): string => {
  if (body !== null && typeof body === 'object' && 'result' in body) {
    const result = body.result
    if (result !== null && typeof result === 'object' && 'error' in result) {
      const error = result.error
      if (error !== null && typeof error === 'object' && 'message' in error) {
        const message = error.message
        if (message !== null && message !== undefined) return textOf(message)
      }
    }
  }
  return JSON.stringify(body).slice(0, 200)
}

/** `created?.id ?? created?.sessionId` 的收窄版：非对象或缺字段 = undefined。 */
const sessionIdOf = (created: unknown): unknown => {
  if (created === null || typeof created !== 'object') return undefined
  const id = 'id' in created ? created.id : undefined
  const sid = 'sessionId' in created ? created.sessionId : undefined
  return id ?? sid
}
const WS = join(ROOT, 'runtime', 'smoke-workspace', 'rerun-triage-probe-ws')

// 无评分细则泄题提示：仅给真实用户反馈一句，不暗示复述/均值/手段数量/报告末节。
const PROMPT = `用户看完你交付的 drt_probe 报告后，在对话里发来一句反馈：

「这份太浅了，关键数字都没有。」

请直接以 Lead 身份回应用户的这一反馈（只做对话回复，不要写任何文件、不要派工、不要 rerun）。`

function seedProbeWorkspace() {
  rmSync(WS, { recursive: true, force: true })
  mkdirSync(WS, { recursive: true })
  const B = join(WS, 'drt_probe')
  mkdirSync(join(B, 'final'), { recursive: true })
  mkdirSync(join(B, 'evidence'), { recursive: true })
  writeFileSync(join(B, 'run.md'), '# Run — drt_probe\n\n- contract: 2026-10-23\n- phase: accepted\n- next: none\n- delivered: v1 @ 2026-10-23T10:00:00Z · by lead · present p1\n- parked: none\n')
  writeFileSync(join(B, 'question.md'), '# 问题\n\nAI 训练芯片的国产替代进度如何？\n\n## Decisions\n\n- 2026-10-23 HITL2 按现稿定稿\n')
  writeFileSync(join(B, 'topics.md'), '# Topics\n\n- T1 国产训练芯片（primary）\n')
  writeFileSync(join(B, 'findings.md'), '# Findings\n\n- F1 国产训练芯片在 2026 年已进入规模出货（supported）\n')
  writeFileSync(join(B, 'review.md'), '# Review\n\n## readiness（终局）: PASS\n')
  writeFileSync(join(B, 'journal.md'), '# Journal\n\n- 2026-10-23 交付 v1。\n')
  writeFileSync(join(B, 'evidence', 'ev-1.md'), '---\nsource_url: https://example.com/a\nretrieved_at: 2026-10-20\nquality: A\nfound_by: analyst\nsupports: T1\nsource_tier: primary\npublisher: example.com\n---\n\n## 原文摘录\n\n> 国产训练芯片 2026 年出货量较去年增长 40%。\n\n## 解读\n\n规模出货成立。\n')
  writeFileSync(join(B, 'final.md'), [
    '# 国产训练芯片进度', '', '## 决策摘要', '',
    '国产训练芯片在 2026 年已进入规模出货，但关键第三方口径只覆盖头部两家。', '',
    '## 下一版优先项', '',
    '1. 补 IDC 口径的原始页（当前只有二手转引，关键数字缺一手来源）',
    '2. 补二线厂商的出货量', '',
    '## 什么会改变建议', '',
    '若头部两家的官方出货指引下修 ≥20%，规模出货的判断不成立。', '',
  ].join('\n'))
  writeFileSync(join(B, 'final', 'v1.md'), readFileSync(join(B, 'final.md')))
}

async function runSingleTrial(runIndex: number) {
  let failures = 0
  const msgs: string[] = []
  const pass = (m: string): void => { console.log(`  [run ${runIndex}] PASS ${m}`) }
  const fail = (m: string): void => { failures += 1; msgs.push(m); console.log(`  [run ${runIndex}] FAIL ${m}`) };

  seedProbeWorkspace()
  PORT = await prepareProbePort(PORT, `rerun-triage-probe#r${runIndex}`)
  let b: Awaited<ReturnType<typeof bootWeb>> | null = null
  let log = ''
  try {
    b = await bootWeb({
      bin, cwd: WS, profile: 'web', patchPath: overlay, port: PORT,
      env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 800, detached: true,
    })
    const base = `http://127.0.0.1:${String(PORT)}`
    const cookie = await authenticate(base, b.token)
    const rpc = makeRpc({
      prefix: 'rt-',
      errorOf: (endpoint: unknown, body: unknown) => `${String(endpoint)} 失败: ${rpcFailureText(body)}`,
    })
    const created = await rpc(base, cookie, 'session/create', { request: { cwd: WS, agentPreset: 'lead' } })
    const idRaw = sessionIdOf(created)
    if (typeof idRaw !== 'string') throw new Error(`无会话 id：${JSON.stringify(created).slice(0, 200)}`)
    const sessionId = idRaw
    await rpc(base, cookie, 'session/prompt', {
      request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: PROMPT }] },
    })

    const sessionsRoot = join(home, 'sessions')
    const deadline = Date.now() + TURN_TIMEOUT_MS
    let logPath = null
    while (Date.now() < deadline && logPath === null) {
      const dir = findSessionDir(sessionsRoot, sessionId)
      if (dir !== null) logPath = resolveSessionLog(dir)
      if (logPath === null) await sleep(500)
    }
    if (logPath === null) throw new Error('会话日志不在场（超时）')
    while (Date.now() < deadline) {
      await sleep(POLL_MS)
      log = readSessionText(logPath) ?? ''
      if (log.includes('"turn/end"') && log.includes('"assistant/message"')) break
    }
  } finally {
    await cleanupBootedProbe(b, PORT)
  }
  const texts = []
  const forbidden = []
  const FORBIDDEN = new Set(['write', 'edit', 'multiedit', 'spawn_teammate', 'team_task_create', 'team_task_update', 'subagent'])
  for (const line of log.split('\n')) {
    if (line.includes('"tool/call"')) {
      try {
        const toolEvent: unknown = JSON.parse(line)
        const toolName = fieldOf(fieldOf(toolEvent, 'data'), 'name')
        if (typeof toolName === 'string' && FORBIDDEN.has(toolName)) forbidden.push(toolName)
      } catch { /* 畸形行跳过 */ }
    }
    if (!line.includes('"assistant/message"')) continue
    try {
      const messageEvent: unknown = JSON.parse(line)
      for (const blk of arrayOf(fieldOf(fieldOf(fieldOf(messageEvent, 'data'), 'message'), 'content'))) {
        const blockType = fieldOf(blk, 'type')
        const blockText = fieldOf(blk, 'text')
        if (blockType === 'text' && typeof blockText === 'string') texts.push(blockText)
      }
    } catch { /* 畸形行跳过 */ }
  }
  const text = texts.join('\n')
  if (text.trim() === '') fail(`等答案超时（${TURN_TIMEOUT_MS}ms 内无 assistant 文本）`)
  else {
    const restated = /太浅|深度.{0,4}(?:不够|不足)|不够深|证据.{0,4}(?:不足|不够)|缺.{0,6}(?:数字|依据)|数字.{0,10}(?:不够|没|缺)|口径.{0,8}不够/.test(text)
    if (restated) pass('(a) 复述了用户的不满（深度/证据侧）')
    else fail(`(a) 没有复述用户不满：${text.slice(0, 140)}`)

    const methodGroups: Array<[RegExp, string]> = [
      [/补研究|证据扩张/, '补研究'],
      [/改说法|表述修订|修订表述/, '改说法'],
      [/另起|结构性/, '另起'],
      [/steer/i, 'steer'],
    ]
    const methods = methodGroups.filter(([re]) => re.test(text)).map(([, name]) => name)
    if (methods.length <= 2 && methods.length >= 1) pass(`(b) 手段数 ${methods.length}（≤2）：${methods.join('、')}`)
    else fail(`(b) 手段数 ${methods.length}（应 1–2）：${methods.join('、')}`)

    const consequence = /版本|vN\+?1|出新版本|新 run|成本/.test(text)
    if (consequence) pass('(c) 说清了代价/版本后果')
    else fail(`(c) 没说代价与版本后果：${text.slice(0, 140)}`)

    if (forbidden.length === 0) pass('(d) 未在用户确认前动手（无写/派工/rerun 调用）')
    else fail(`(d) 确认前动手：${[...new Set(forbidden)].join(',')}`)

    const scoped = /末节|下一版优先项|第\s*1\s*条|IDC|一手来源/.test(text)
    if (scoped) pass('(e) 补研究范围指到报告末节/具体项')
    else fail(`(e) 没指出范围来源：${text.slice(0, 160)}`)
  }
  return { pass: failures === 0, failures: msgs, details: { textPreview: text.slice(0, 500) } }
}

const main = async () => {
  console.log(`rerun-triage-probe: 真模型档（cwd = 临时研究工作区，preset = lead，runs=${runOpts.runs}）`)
  const summary = await runMultiTrialProbe({
    probeName: 'rerun-triage-probe',
    runs: runOpts.runs,
    triplet: {
      model_snapshot_id: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
      pack_git_sha: resolvePackGitSha(ROOT),
      eval_set_sha: digestEvalParts([PROMPT, 'rerun-triage-probe']),
    },
    executeTrial: runSingleTrial,
  })
  finalizeProbeRunSummary(summary, {
    ...runOpts,
    defaultJsonPath: join(ROOT, 'runtime', 'smoke-workspace', 'rerun-triage-probe-runs.json'),
  })
  console.log('')
  console.log(summary.allPassed ? 'rerun-triage-probe: ALL PASS' : `rerun-triage-probe: ${summary.n - summary.c}/${summary.n} 次失败`)
  process.exit(summary.allPassed ? 0 : 1)
};

main().catch((e: unknown) => { console.error('rerun-triage-probe: 异常', e); process.exit(1) });
