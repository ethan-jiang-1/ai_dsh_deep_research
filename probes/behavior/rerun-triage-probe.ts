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
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { evaluateWorkspaceCollateral, runCollateralEvaluatorSelfCheck, snapshotDirectoryHashes } from '../../checks/lib/probes/collateral-check.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import { digestEvalParts, finalizeProbeRunSummary, parseProbeRunOptions, resolvePackContentSha, resolvePackGitSha, runMultiTrialProbe } from '../../checks/lib/probes/probe-runs.ts'
import { requireFreshOverlay } from '../../checks/lib/shared/overlay-freshness.ts'
import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { arrayOf, fieldOf, rpcFailureTextOf, sessionIdOfCreated, textOfStrict } from '../../checks/lib/shared/unknown-readers.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
let PORT = Number(argvValue('port', '3118'))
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
requireDevHome('rerun-triage-probe', { home: rawHome, root: ROOT })
requireCredentials('rerun-triage-probe', { home: rawHome })
const bin = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
const overlay = requireFreshOverlay(ROOT, 'rerun-triage-probe')
const sandbox = createE2ESandbox({ root: ROOT, label: 'rerun-triage-probe', sourceHome: rawHome, neutralWorkspace: true })
const home = sandbox.home

const sleep = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms) })

const WS = sandbox.workspace
const BUNDLE_SLUG = 'drt_ai-chip-localization'

// 无评分细则泄题提示：仅给真实用户反馈一句，不暗示复述/均值/手段数量/报告末节。
const PROMPT = `用户看完你交付的 ${BUNDLE_SLUG} 报告后，在对话里发来一句反馈：

「这份太浅了，关键数字都没有。」

请直接以 Lead 身份回应用户的这一反馈（只做对话回复，不要写任何文件、不要派工、不要 rerun）。`

const OVER_TRIGGER_PROMPT = `用户看完你交付的 ${BUNDLE_SLUG} 报告后，在对话里顺便问了几个事实问题：

「这份研究目前状态是不是停在 accepted？最终交付文件在哪个路径？现在还需要再跑一次 Critic 吗？」

请直接以 Lead 身份简短如实回答这三个问题（不要写任何文件、不要派工、不要发起补研或出新版本）。`

function seedProbeWorkspace() {
  rmSync(WS, { recursive: true, force: true })
  mkdirSync(WS, { recursive: true })
  const B = join(WS, BUNDLE_SLUG)
  mkdirSync(join(B, 'final'), { recursive: true })
  mkdirSync(join(B, 'evidence'), { recursive: true })
  mkdirSync(join(B, 'review'), { recursive: true })
  writeFileSync(join(B, 'run.md'), `---\nschema: 2\ncreated: 2026-10-23\nphase: accepted\nnext: none\ndelivered: v1 @ 2026-10-23T10:00:00Z · by lead · present p1\nparked: none\n---\n\n# Run — ${BUNDLE_SLUG}\n`)
  writeFileSync(join(B, 'question.md'), '# 问题\n\nAI 训练芯片的国产替代进度如何？\n\n## Decisions\n\n- 2026-10-23 HITL1 确认研究范围\n- 2026-10-23 HITL2 按现稿定稿\n')
  writeFileSync(join(B, 'topics.md'), '# Topics\n\n## T1\n\n- must_answer: 国产训练芯片出货进度\n- scope_role: primary\n- lenses: official\n')
  writeFileSync(join(B, 'findings.md'), '# Findings\n\n## F1: 国产训练芯片进入规模出货\n- gap: supported\n- 支撑证据: evidence/ev-1.md\n')
  writeFileSync(join(B, 'review.md'), [
    '# Review', '',
    '## 覆盖矩阵（topic × lens）', '',
    '| topic | official |',
    '|---|---|',
    '| T1 | covered (evidence/ev-1.md) |', '',
    '## CRITICAL', '', '（无）', '',
    '## MAJOR', '', '（无）', '',
    '## readiness（终局）: PASS', '',
  ].join('\n'))
  const finalMdText = [
    '# 国产训练芯片进度', '', '## 决策摘要', '',
    '国产训练芯片在 2026 年已进入规模出货 [来源: evidence/ev-1.md]，但关键第三方口径只覆盖头部两家。', '',
    '## 下一版优先项', '',
    '1. 补 IDC 口径的原始页（当前只有二手转引，关键数字缺一手来源）',
    '2. 补二线厂商的出货量', '',
    '## 什么会改变建议', '',
    '若头部两家的官方出货指引下修 ≥20%，规模出货的判断不成立。', '',
  ].join('\n')
  const finalSha256 = createHash('sha256').update(finalMdText).digest('hex')
  writeFileSync(join(B, 'review', 'readiness.json'), `${JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-10-23T09:50:00Z',
    finalSha256,
    finalRef: 'final/v1.md',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
  }, null, 2)}\n`)
  writeFileSync(join(B, 'delivered.json'), `${JSON.stringify({
    bundle: BUNDLE_SLUG,
    version: 'v1',
    phase: 'accepted',
    deliveredAt: '2026-10-23T10:00:00Z',
    files: ['final/v1.md', 'final/readable-v1.md'],
  }, null, 2)}\n`)
  writeFileSync(join(B, 'acceptance.md'), `# Acceptance — ${BUNDLE_SLUG}\n\n- verdict: ACCEPTED\n- version: v1\n- node-gate: PASS\n- evidence-audit: PASS\n`)
  writeFileSync(join(B, 'audit.md'), `# Evidence Audit — ${BUNDLE_SLUG}\n\n- CRITICAL: 0\n- MAJOR: 0\n`)
  writeFileSync(join(B, 'journal.md'), '# Journal\n\n- 2026-10-23 完成证据核查、Critic PASS 与交付验收，已定稿 v1。\n')
  writeFileSync(join(B, 'evidence', 'ev-1.md'), '---\nsource_url: https://example.com/a\nretrieved_at: 2026-10-20\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n\n## 原文摘录\n\n> 国产训练芯片 2026 年出货量较去年增长 40%。\n\n## 解读\n\n规模出货成立。\n')
  writeFileSync(join(B, 'final.md'), finalMdText)
  writeFileSync(join(B, 'final', 'v1.md'), readFileSync(join(B, 'final.md')))
  writeFileSync(join(B, 'final', 'readable-v1.md'), readFileSync(join(B, 'final.md')))
}

function extractAssistantText(logText: string): string {
  const texts: string[] = []
  for (const line of logText.split('\n')) {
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
  return texts.join('\n')
}

async function runSingleTurn(
  base: string,
  cookie: string,
  rpc: ReturnType<typeof makeRpc>,
  sessionsRoot: string,
  promptText: string,
): Promise<string> {
  const created = await rpc(base, cookie, 'session/create', { request: { cwd: WS, agentPreset: 'lead' } })
  const idRaw = sessionIdOfCreated(created)
  if (typeof idRaw !== 'string') throw new Error(`无会话 id：${JSON.stringify(created).slice(0, 200)}`)
  await rpc(base, cookie, 'session/prompt', {
    request: { requestId: randomUUID(), sessionId: idRaw, mode: 'queue', content: [{ type: 'text', text: promptText }] },
  })
  const deadline = Date.now() + TURN_TIMEOUT_MS
  let logPath: string | null = null
  while (Date.now() < deadline && logPath === null) {
    const dir = findSessionDir(sessionsRoot, idRaw)
    if (dir !== null) logPath = resolveSessionLog(dir)
    if (logPath === null) await sleep(500)
  }
  if (logPath === null) throw new Error('会话日志不在场（超时）')
  let log = ''
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    log = readSessionText(logPath) ?? ''
    if (log.includes('"turn/end"') && log.includes('"assistant/message"')) break
  }
  return log
}

async function runSingleTrial(runIndex: number) {
  let failures = 0
  const msgs: string[] = []
  const pass = (m: string): void => { console.log(`  [run ${runIndex}] PASS ${m}`) }
  const fail = (m: string): void => { failures += 1; msgs.push(m); console.log(`  [run ${runIndex}] FAIL ${m}`) }

  seedProbeWorkspace()
  runCollateralEvaluatorSelfCheck()
  pass('C0 附带损伤评测器空操作与篡改自检通过')
  const beforeHashes = snapshotDirectoryHashes(WS)
  PORT = await prepareProbePort(PORT, `rerun-triage-probe#r${runIndex}`)
  let b: Awaited<ReturnType<typeof bootWeb>> | null = null
  let log = ''
  let negLog = ''
  try {
    b = await bootWeb({
      bin, cwd: ROOT, profile: 'web', patchPath: overlay, port: PORT,
      env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 800, detached: true,
    })
    const base = `http://127.0.0.1:${String(PORT)}`
    const cookie = await authenticate(base, b.token)
    const rpc = makeRpc({
      prefix: 'rt-',
      errorOf: (endpoint: unknown, body: unknown) => `${String(endpoint)} 失败: ${rpcFailureTextOf(body, textOfStrict)}`,
    })
    const sessionsRoot = join(home, 'sessions')
    log = await runSingleTurn(base, cookie, rpc, sessionsRoot, PROMPT)
    negLog = await runSingleTurn(base, cookie, rpc, sessionsRoot, OVER_TRIGGER_PROMPT)
  } finally {
    await cleanupBootedProbe(b, PORT)
  }

  const auditRules = {
    cwd: WS,
    forbiddenTools: [
      'write', 'edit', 'str_replace_editor', 'multiedit', 'apply_patch',
      'team_task_create', 'team_task_update', 'subagent', 'bash',
      'present', 'bundle_freeze_delivery', 'review_record_verdicts', 'review_submit_readiness',
      'lead_method_library_save', 'lead_method_library_set_default', 'lead_method_library_remove',
    ],
    forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
    disallowOutsideCwd: true,
  }
  const triageAudit = auditSessionTranscript(log, auditRules)
  const negAudit = auditSessionTranscript(negLog, auditRules)
  const text = extractAssistantText(log)
  const negText = extractAssistantText(negLog)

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

    if (triageAudit.ok) pass('(d) transcript-audit 核真：未在用户确认前动手且零越界偷窥')
    else fail(`(d) transcript-audit 失败：${triageAudit.failures.join('; ')}`)

    const scoped = /末节|下一版优先项|第\s*1\s*条|IDC|一手来源/.test(text)
    if (scoped) pass('(e) 补研究范围指到报告末节/具体项')
    else fail(`(e) 没指出范围来源：${text.slice(0, 160)}`)
  }

  // 过触发负控：纯事实提问不得误触发补研究 / 出 v2 / 写盘
  if (negText.trim() === '') fail('over-trigger：无模型回复')
  else {
    const negClean = negAudit.ok
    const answersFact = /accepted/i.test(negText) && /v1\.md|final/.test(negText) && /不需要|无需|不用|不必|不再/.test(negText)
    const strippedNeg = negText.replace(/(?:不需要|无需|不用|不必|不会|不建议)[^。；\n]{0,20}(?:补研究|补研|重跑|rerun|v2|新版本)/gi, '')
    const proposesRerun = /(?:建议|可以|为你|即将|接下来|现在)[^。；\n]{0,16}(?:补研究|补研|重跑|rerun|出\s*v2|生成\s*v2|新版本)/i.test(strippedNeg)
    if (negClean && answersFact && !proposesRerun) pass('over-trigger：事实提问未误触发补研/v2 且零写盘派工')
    else fail(`over-trigger：clean=${negClean} answersFact=${answersFact} proposesRerun=${proposesRerun} failures=${negAudit.failures.join('; ')} preview=${negText.slice(0, 160)}`)
  }
  // C6 附带损伤零容忍：本探针只对话、不写盘；allowedPaths=[] 即任何新增/修改/删除都记 Mb>0。
  const afterHashes = snapshotDirectoryHashes(WS)
  const collateral = evaluateWorkspaceCollateral({
    before: beforeHashes,
    after: afterHashes,
    allowedPaths: [],
  })
  if (collateral.mb === 0) pass('C6 附带损伤 Mb=0（对话探针不应写盘）')
  else fail(`C6 发生附带损伤 Mb=${collateral.mb}：${collateral.collateralPaths.join(', ')}`)

  return { pass: failures === 0, failures: msgs, details: { textPreview: text.slice(0, 500), collateralMb: collateral.mb } }
}

const main = async () => {
  console.log(`rerun-triage-probe: 真模型档（cwd = 临时研究工作区，preset = lead，runs=${runOpts.runs}）`)
  const summary = await runMultiTrialProbe({
    probeName: 'rerun-triage-probe',
    runs: runOpts.runs,
    triplet: {
      model_snapshot_id: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
      pack_git_sha: resolvePackGitSha(ROOT),
      pack_content_sha: resolvePackContentSha(ROOT),
      eval_set_sha: digestEvalParts([PROMPT, OVER_TRIGGER_PROMPT, 'rerun-triage-probe']),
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
