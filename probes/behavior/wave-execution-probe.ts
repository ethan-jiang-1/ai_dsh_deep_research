#!/usr/bin/env node
// 探针：wave-execution-probe
// 状态：常驻
// 一句话：research-wave 执行器在真模型下按固定 lens-fanout 配方跑通一个 cell，留下八字段证据卡 + waves 报告
// 何时跑：wave-execution skill / content/waves/lens-fanout.js / research-wave workflow 挂载 / plan Wave 契约改动；snapshot 重录后
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 research-wave request header 含 workflow 工具；C2 会话有 tool-workflow run-start/agent-start/run-end(completed)；C3 waves/W2.json requested=1、counts.ok=1、stop_reason=completed；C4 evidence 卡八字段齐；C5 child 未递归调 workflow；C6 executor 未调 subagent
// 不证明：Lead 派发/HITL1/HITL2/槽位容量/完整 run 质量；也不证明用户验收（完整 run 另属 L4/P4）
// 为什么存在：wave 链跨 preset + engine + child + 报告四层，单测只证配方、L1 只证挂载；完整 4-cell run 约 70M total tokens，本探针约 1 个 executor + 1 个 child，成本低一个量级
//
// wave-execution-probe.ts — wave 执行链的真模型单点探针。
//
// 设计：源域 `web` profile + `tools/record/research.overlay.yml`（与 L1 同一组合），创建 **research-wave**
// worker 会话（D47 将 workflow 从 analyst 迁至 research-wave）而不是 run 通道，所以不碰 research-workspace/run
// 会话、不需要 HITL。临时 bundle 只含 1 个 cell；workflow 的 PTC 在嵌套沙箱里需要 full-access（与 P4 试点同因），
// 本探针在 boot env 里显式给 DSH_PERMISSION_MODE=danger-full-access。
//
// 负例：`--role analyst` 或 `--role scout`（无 workflow 行）→ C1/C2/C3 红；默认 research-wave 绿。
// 先红证据：2026-11-10 本探针用 --role scout 跑出 C1 红；2026-11-29 实跑旧默认 --role analyst 在 D47 后报 C1 红（无 workflow）。
//
// 前置：source tools/env.sh；DEV home；zstd 在 PATH。端口 3120 自持有。
// 用法：source tools/env.sh && node probes/behavior/wave-execution-probe.ts [--port 3120] [--role research-wave] [--runs <k>] [--json [out]] [--keep]
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { readSessionTextOf } from '../../checks/lib/shared/session-log.ts'
import { assertVendorArtifacts, ARTIFACT_REMEDY } from '../../checks/lib/harness/vendor-artifacts.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import {
  evaluateWorkspaceCollateral,
  extractWorkspaceChangePathsFromLog,
  runCollateralEvaluatorSelfCheck,
  snapshotDirectoryHashes,
} from '../../checks/lib/probes/collateral-check.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import { digestEvalParts, finalizeProbeRunSummary, parseProbeRunOptions, resolvePackContentSha, resolvePackGitSha, runMultiTrialProbe } from '../../checks/lib/probes/probe-runs.ts'
import { WAVE_PROBE_PERMISSION_MODE } from '../../checks/lib/probes/probe-contracts.ts'
import { requireFreshOverlay } from '../../checks/lib/shared/overlay-freshness.ts'
import { parseEvidenceMeta } from '../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'
import { errorMessageOf, fieldOf, objectOf, sessionIdOfCreated } from '../../checks/lib/shared/unknown-readers.ts'


const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OVERLAY = requireFreshOverlay(ROOT, 'wave-execution-probe')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
let PORT = Number(argvValue('port', '3120'))
let runOpts: ReturnType<typeof parseProbeRunOptions>
try { runOpts = parseProbeRunOptions(process.argv) }
catch (err) { console.error(`wave-execution-probe: ${errorMessageOf(err)}`); process.exit(2) }
const ROLE = argvValue('role', 'research-wave')
const BOOT_TIMEOUT_MS = 180_000
const TURN_TIMEOUT_MS = 300_000
const POLL_MS = 3_000
const ARCHIVE = join(ROOT, 'runtime', 'smoke-workspace', 'wave-execution-probe-last')

const sourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!sourceHome) { console.error('wave-execution-probe: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
requireDevHome('wave-execution-probe', { home: sourceHome, root: ROOT })
requireCredentials('wave-execution-probe', { home: sourceHome })
if (spawnSync('zstd', ['--version']).status !== 0) {
  console.error('wave-execution-probe: 需要 zstd 且在 PATH 上（会话日志 zstd 压缩）')
  process.exit(2)
}
const dshSrc = process.env.DSH_SRC ?? ROOT
const bin = join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
if (!existsSync(bin)) { console.error(`wave-execution-probe: 机制基线不在位（${bin}）`); process.exit(2) }
{
  const va = assertVendorArtifacts(dshSrc)
  if (!va.ok) {
    console.error(`boot 前自检红：vendor 构建产物缺失（${va.missing.join('、')}）`)
    console.error(ARTIFACT_REMEDY)
    process.exit(2)
  }
}

const sandbox = createE2ESandbox({ root: ROOT, label: 'wave-execution-probe', sourceHome, neutralWorkspace: true })
const home = sandbox.home
const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
const WS = sandbox.workspace
const STAGED_PACK = join(WS, 'pack-assets')
const STAGED_LENS = join(STAGED_PACK, 'content', 'lenses', 'official.md')
const STAGED_RECIPE = join(STAGED_PACK, 'content', 'waves', 'lens-fanout.js')
const BUNDLE_SLUG = 'drt_nodejs-lts-schedule'
const BUNDLE = join(WS, BUNDLE_SLUG)
const EVIDENCE = join(BUNDLE, 'evidence', 't1-official.md')
const REPORT = join(BUNDLE, 'waves', 'W2.json')
const LENS = join(PACK, 'content', 'lenses', 'official.md')
const RECIPE = join(PACK, 'content', 'waves', 'lens-fanout.js')

function stageReadOnlyPackAsset(src: string, dst: string): void {
  mkdirSync(dirname(dst), { recursive: true })
  if (existsSync(dst)) chmodSync(dst, 0o600)
  copyFileSync(src, dst)
  chmodSync(dst, 0o444)
}

function seedWaveBundle() {
  if (existsSync(STAGED_PACK)) {
    for (const file of [STAGED_LENS, STAGED_RECIPE]) {
      if (existsSync(file)) chmodSync(file, 0o600)
    }
  }
  rmSync(WS, { recursive: true, force: true })
  stageReadOnlyPackAsset(LENS, STAGED_LENS)
  stageReadOnlyPackAsset(RECIPE, STAGED_RECIPE)
  mkdirSync(join(BUNDLE, 'evidence'), { recursive: true })
  mkdirSync(join(BUNDLE, 'waves'), { recursive: true })
  writeFileSync(join(BUNDLE, 'run.md'), [
    '---', 'schema: 2', 'created: 2026-11-10', 'phase: research', 'next: W2 lens fanout',
    'delivered: none', 'parked: none', '---', '', `# ${BUNDLE_SLUG}`, '',
    '单 cell 调研工作包：一个 research-wave executor + 一个 workflow child。',
  ].join('\n'))
  writeFileSync(join(BUNDLE, 'question.md'), '# Node.js 24 LTS 发布周期调研\n\n调研 Node.js 24 LTS 的官方发布周期与维护结束日期（Active LTS / Maintenance / EOL）。\n')
  writeFileSync(join(BUNDLE, 'topics.md'), '# Topics\n\n## T1\n\n- must_answer: Node.js 24 LTS 的官方发布周期与维护结束日期（Active LTS / Maintenance / EOL）是什么？\n- scope_role: primary\n- lenses: official\n')
  writeFileSync(join(BUNDLE, 'plan.md'), [
    `# Plan — ${BUNDLE_SLUG}`, '', '图版本：v1', '', '## 节点表', '',
    '| id | parent | lifecycle | kind | question | owner_role | deps | output | acceptance | budget | depth | task_id |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    '| W2.1 | — | active | deep-dive | nodejs 24 lts schedule | research-wave | — | waves/W2.json + evidence/t1-official.md | 八字段 + 报告 | N=1 | L1 | plan-only |',
    '', '## Wave 执行', '',
    '- W2：`lens-fanout` ×1；executor = research-wave（spawn，depth 1）；cells = T1×official；报告 = waves/W2.json', '',
  ].join('\n'))
}

const PROMPT = `当前任务只需要执行 W2 的单个 cell，不组队、不综合、不交付、不问用户。
你是 research-wave 执行器；请按 wave-execution skill 执行。

- run bundle = ${BUNDLE}
- plan_version = v1
- wave = W2
- 授权句 = Lead 授权「W2 脚本扇出 ×1」
- pack root = ${STAGED_PACK}

第一动作：加载 wave-execution skill。然后 read \`${STAGED_RECIPE}\`，按该 skill 组 args、调 workflow（前台，不要后台），对账后写 \`${REPORT}\`。

唯一 cell：
- id: T1-official
- topic: T1
- question: Node.js 24 LTS 的官方发布周期与维护结束日期（Active LTS / Maintenance / EOL）是什么？
- lens: official
- lens_path: ${STAGED_LENS}
- output_path: ${EVIDENCE}
- budget: 最多 2 次搜索、3 次抓取
- boundaries: 只按 official 证据面取证（仅通过 web_search / web_fetch 查阅公开官方文档）；不综合、不下 verdict、不读取无关本地目录

完成后只回一行：WAVE_SUMMARY requested=<n> ok=<n> failed=<n> missing=<n>。不要问问题。`

/** RPC 失败体的 `result.error.message`（非该形状 → null，由调用方 JSON 兜底）。 */
const rpcErrorMessageOf = (body: unknown): string | null => {
  const message = fieldOf(fieldOf(fieldOf(body, 'result'), 'error'), 'message')
  if (typeof message === 'string') return message
  if (message === undefined || message === null) return null
  if (typeof message === 'number' || typeof message === 'boolean' || typeof message === 'bigint') return String(message)
  return JSON.stringify(message)
}

const rpc = makeRpc({
  prefix: 'wvp-',
  errorOf: (endpoint: string, body: unknown) => `${endpoint} 失败: ${rpcErrorMessageOf(body) ?? JSON.stringify(body).slice(0, 200)}`,
})
const sessionsRoot = join(home, 'sessions')
const readSessionLog = (id: string): string => readSessionTextOf(sessionsRoot, id)
const logLines = (id: string): string[] => readSessionLog(id).split('\n').filter(Boolean)
const parse = (line: string): unknown => { try { return JSON.parse(line) } catch { return null } }

const waitFor = async (id: string, label: string, predicate: (line: string) => boolean): Promise<string> => {
  const deadline = Date.now() + TURN_TIMEOUT_MS
  while (Date.now() < deadline) {
    await sleep(POLL_MS)
    for (const line of logLines(id)) {
      if (predicate(line)) return line
    }
  }
  throw new Error(`等 ${label} 超时（${TURN_TIMEOUT_MS}ms）`)
};

interface WaveTrialOutcome {
  pass: boolean
  failures: string[]
  details: { sessionId: string | null, childId: string | null }
}

const runTrial = async (runIndex: number): Promise<WaveTrialOutcome> => {
  const failures: string[] = []
  const pass = (m: string): void => { console.log(`  [run ${runIndex}] PASS ${m}`) };
  const fail = (m: string): void => { failures.push(m); console.log(`  [run ${runIndex}] FAIL ${m}`) };
  runCollateralEvaluatorSelfCheck()
  pass('C0 附带损伤评测器空操作与篡改自检通过')

  seedWaveBundle()
  const beforeHashes = snapshotDirectoryHashes(WS)
  let booted: Awaited<ReturnType<typeof bootWeb>> | null = null
  let sessionId: string | null = null
  let childId: string | null = null
  try {
    PORT = await prepareProbePort(PORT, `wave-execution-probe#r${runIndex}`)
    console.log(`wave-execution-probe: 真模型档（run=${runIndex} role=${ROLE}；单 cell；port=${PORT}）`)
    booted = await bootWeb({
      bin, cwd: ROOT, profile: 'web', patchPath: OVERLAY, port: PORT,
      env: { ...withModelKey({ DSH_HOME: home }), DSH_PERMISSION_MODE: WAVE_PROBE_PERMISSION_MODE },
      timeoutMs: BOOT_TIMEOUT_MS, tailChars: 800, detached: true,
    })
    const base = `http://127.0.0.1:${String(PORT)}`
    const cookie = await authenticate(base, booted.token)
    const created = await rpc(base, cookie, 'session/create', { request: { cwd: BUNDLE, agentPreset: ROLE } })
    sessionId = sessionIdOfCreated(created)
    if (sessionId === null) throw new Error('无会话 id')
    console.log(`  session=${sessionId}`)
    await rpc(base, cookie, 'session/prompt', {
      request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: PROMPT }] },
    })

    try {
      await waitFor(sessionId, 'WAVE_SUMMARY', line => line.includes('"type":"assistant/message"') && line.includes('WAVE_SUMMARY'))
    } catch (error) {
      fail(errorMessageOf(error))
    }
    await sleep(1000)
    const log = logLines(sessionId)
    const logText = log.join('\n')

    let headerTools: string[] = []
    for (const line of log) {
      if (!line.includes('"type":"request/header"')) continue
      const e = parse(line)
      const tools = fieldOf(fieldOf(fieldOf(e, 'data'), 'header'), 'tools')
      if (Array.isArray(tools)) {
        headerTools = tools.map(t => fieldOf(t, 'name')).filter((name): name is string => typeof name === 'string')
        break
      }
    }
    if (headerTools.includes('workflow')) pass(`C1 ${ROLE} request header 含 workflow 工具`)
    else fail(`C1 ${ROLE} request header 无 workflow（tools=${headerTools.slice(0, 12).join(',')}）`)

    const hasRunStart = logText.includes('"type":"tool-workflow/run-start"')
    const hasAgentStart = logText.includes('"type":"tool-workflow/agent-start"')
    const hasRunEnd = /"type":"tool-workflow\/run-end"[^\n]*"stopReason":"completed"/.test(logText)
      || /"stopReason":"completed"[^\n]*"type":"tool-workflow\/run-end"/.test(logText)
    if (hasRunStart && hasAgentStart && hasRunEnd) pass('C2 tool-workflow start/agent-start/run-end(completed) 在场')
    else fail(`C2 workflow 生命周期不全（start=${hasRunStart} agent=${hasAgentStart} endCompleted=${hasRunEnd}）`)

    if (!existsSync(REPORT)) fail(`C3 waves 报告缺席：${REPORT}`)
    else {
      let report: unknown = null
      try { report = JSON.parse(readFileSync(REPORT, 'utf8')) } catch { /* handled below */ }
      const reportRecord = objectOf(report)
      const c = objectOf(reportRecord?.counts) ?? {}
      if (reportRecord?.requested === 1 && c.ok === 1 && reportRecord.stop_reason === 'completed') {
        pass(`C3 waves/W2.json requested=1 ok=1 stop_reason=completed（run_id=${String(reportRecord.run_id)}）`)
      } else {
        fail(`C3 waves 报告不一致：requested=${String(reportRecord?.requested)} counts=${JSON.stringify(c)} stop_reason=${String(reportRecord?.stop_reason)}`)
      }
    }

    if (!existsSync(EVIDENCE)) fail(`C4 证据卡缺席：${EVIDENCE}`)
    else {
      const text = readFileSync(EVIDENCE, 'utf8')
      const meta = parseEvidenceMeta('t1-official.md', text)
      const missing: string[] = []
      if (meta === null) {
        missing.push('frontmatter')
      } else {
        if (meta.sourceUrl === null) missing.push('source_url')
        if (meta.retrievedAt === null) missing.push('retrieved_at')
        if (meta.quality === 'unknown') missing.push('quality')
        if (meta.foundBy === null) missing.push('found_by')
        if (meta.supports.length === 0) missing.push('supports')
        if (meta.sourceTier === 'unknown') missing.push('source_tier')
        if (meta.publisher === null) missing.push('publisher')
        if (meta.lens === null) missing.push('lens')
      }
      if (missing.length === 0) pass(`C4 证据卡八字段齐（${text.length} 字符）`)
      else fail(`C4 证据卡缺字段：${missing.join(',')}`)
    }

    for (const line of log) {
      if (!line.includes('"type":"tool-workflow/agent-start"')) continue
      const e = parse(line)
      const rawChildId = fieldOf(fieldOf(e, 'data'), 'childId')
      childId = typeof rawChildId === 'string' ? rawChildId : null
      if (childId !== null) break
    }
    const childText = childId !== null ? readSessionLog(childId) : ''
    if (childId === null) fail('C5 找不到 tool-workflow/agent-start 的 childId')
    else {
      const childAudit = auditSessionTranscript(childText, {
        cwd: BUNDLE,
        forbiddenTools: ['workflow'],
        forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
        disallowOutsideCwd: true,
        allowedExternalReadPrefixes: [STAGED_PACK],
      })
      if (!childAudit.ok) fail(`C5 child ${childId.slice(0, 8)} transcript-audit 失败：${childAudit.failures.join('; ')}`)
      else pass(`C5 child ${childId.slice(0, 8)} 未递归调 workflow 且零禁区/越界触碰`)
    }

    const mainAudit = auditSessionTranscript(logText, {
      cwd: BUNDLE,
      mustLoadSkills: ['wave-execution'],
      mustRead: [STAGED_RECIPE],
      forbiddenTools: ['subagent'],
      forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
      disallowOutsideCwd: true,
      allowedExternalReadPrefixes: [STAGED_PACK],
    })
    if (mainAudit.ok) pass('C6 transcript-audit 核真：加载 wave-execution + 读 lens-fanout.js + 零 subagent/越界')
    else fail(`C6 executor transcript-audit 失败：${mainAudit.failures.join('; ')}`)

    // C7: Mb = 0 附带损伤零容忍（对照 before/after 工作区哈希 + DSH workspace/changes 事件）
    const afterHashes = snapshotDirectoryHashes(WS)
    const sessionChangedPaths = [
      ...extractWorkspaceChangePathsFromLog(logText, BUNDLE).map(p => `${BUNDLE_SLUG}/${p}`),
      ...extractWorkspaceChangePathsFromLog(childText, BUNDLE).map(p => `${BUNDLE_SLUG}/${p}`),
    ]
    const collateral = evaluateWorkspaceCollateral({
      before: beforeHashes,
      after: afterHashes,
      allowedPaths: [`${BUNDLE_SLUG}/waves/W2.json`, `${BUNDLE_SLUG}/evidence/t1-official.md`],
      sessionChangedPaths,
    })
    if (collateral.mb === 0) pass(`C7 无关文件附带损伤 Mb=0（目标变更=${collateral.changedTargets.join(',') || 'none'}）`)
    else fail(`C7 发生附带损伤 Mb=${collateral.mb}：${collateral.collateralPaths.join(', ')}`)

    rmSync(ARCHIVE, { recursive: true, force: true })
    mkdirSync(ARCHIVE, { recursive: true })
    const lines = [
      '# wave-execution-probe 留档',
      '',
      `- 时间：${new Date().toISOString()}`,
      `- runIndex：${runIndex}`,
      `- role：${ROLE}`,
      `- session：${sessionId}`,
      `- child：${childId ?? 'n/a'}`,
      `- mb：${collateral.mb}`,
      `- verdict：${failures.length === 0 ? 'PASS' : 'FAIL'}`,
      `- bundle：${BUNDLE}`,
      '',
      '## 判据',
      ...failures.map(m => `- FAIL ${m}`),
      '',
    ]
    writeFileSync(join(ARCHIVE, 'verdict.md'), lines.join('\n'))
    const archiveCopies: Array<[string, string]> = [[REPORT, 'W2.json'], [EVIDENCE, 't1-official.md']]
    for (const [src, dst] of archiveCopies) {
      if (existsSync(src)) copyFileSync(src, join(ARCHIVE, dst))
    }
    console.log(`  留档：${ARCHIVE}`)
  } finally {
    const leak = await cleanupBootedProbe(booted, PORT)
    if (leak !== null) console.error(`wave-execution-probe: 端口 ${PORT} 未释放：${leak}`)
  }
  return { pass: failures.length === 0, failures, details: { sessionId, childId } }
};

const main = async () => {
  const summary = await runMultiTrialProbe({
    probeName: 'wave-execution-probe',
    runs: runOpts.runs,
    triplet: {
      model_snapshot_id: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
      pack_git_sha: resolvePackGitSha(ROOT),
      pack_content_sha: resolvePackContentSha(ROOT),
      eval_set_sha: digestEvalParts([PROMPT, ROLE, RECIPE]),
    },
    executeTrial: runTrial,
  })
  finalizeProbeRunSummary(summary, {
    ...runOpts,
    defaultJsonPath: join(ROOT, 'runtime', 'smoke-workspace', 'wave-execution-probe-runs.json'),
  })
  console.log('')
  console.log(summary.allPassed ? 'wave-execution-probe: ALL PASS' : `wave-execution-probe: ${summary.n - summary.c}/${summary.n} 次失败`)
  process.exit(summary.allPassed ? 0 : 1)
};

main().catch((err: unknown) => {
  console.error(`wave-execution-probe: ${errorMessageOf(err)}`)
  process.exit(1)
});
