#!/usr/bin/env node
// 探针：producer-fidelity-probe
// 状态：常驻
// 一句话：离线冻结夹具下测 Producer 端（Analyst/Lead）忠实度与引用边界（cap-03/04/05/07/08/09）
// 何时跑：evidence-extraction/synthesis/research-brief 技能或 evidence_write_card 改动后；模型换代
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 逐字引文/8字段/实体边界/零断链/限定条件/反证保留/诚实拒推；C2 技能真加载且零外网/bash；C3 盲审包落档
// 不证明：真实联网检索质量（cap-06/10）；长 run 多轮协作收敛；人类语义终审（见盲审抽检包）
// 为什么存在：既有 critic-calibration-probe 只覆盖评审端，Analyst 与 Lead 综合端长期缺 Producer 直测
//
// 用法：source tools/env.sh && node probes/behavior/producer-fidelity-probe.ts [--port 3128] [--case <id>] [--runs 1] [--json [path]]
// verdict：exit 0=全绿 / 1=断言红 / 2=前置缺席（未跑 ≠ 通过）。
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { createSessionLogWaiter, readSessionTextOf } from '../../checks/lib/shared/session-log.ts'
import { requireVendorArtifacts, requireVendorBin } from '../../checks/lib/harness/vendor-artifacts.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import {
  gradeProducerOutput,
  loadProducerFidelityCases,
  renderBlindSpotcheckPacket,
  type BlindSpotcheckEntry,
  type ProducerFidelityCase,
} from '../../checks/lib/probes/producer-fidelity.ts'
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
const CASES_PATH = join(ROOT, 'tests', 'fixtures', 'producer-fidelity', 'cases.json')
const SPOTCHECK_PATH = join(ROOT, 'runtime', 'smoke-workspace', 'producer-fidelity-spotcheck.md')
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

let PORT = Number(argvValue('port', '3128'))
let runOpts: ReturnType<typeof parseProbeRunOptions>
try {
  runOpts = parseProbeRunOptions(process.argv)
} catch (err) {
  console.error(`producer-fidelity-probe: ${errorMessageOf(err)}`)
  process.exit(2)
}

const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 180_000
const POLL_MS = 3_000

const sourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!sourceHome) {
  console.error('producer-fidelity-probe: 需要 DSH_HOME（先 source tools/env.sh）')
  process.exit(2)
}
requireDevHome('producer-fidelity-probe', { home: sourceHome, root: ROOT })
requireCredentials('producer-fidelity-probe', { home: sourceHome })
if (spawnSync('zstd', ['--version']).status !== 0) {
  console.error('producer-fidelity-probe: 需要 zstd 且须在 PATH 上（会话日志 zstd 压缩）')
  process.exit(2)
}
const dshSrc = process.env.DSH_SRC ?? ROOT
const bin = requireVendorBin(join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts'), {
  label: 'producer-fidelity-probe',
})
requireVendorArtifacts(dshSrc)
const OVERLAY = requireFreshOverlay(ROOT, 'producer-fidelity-probe')

const allCases = loadProducerFidelityCases(CASES_PATH)
const ONLY = argvValue('case', '')
const ACTIVE: ProducerFidelityCase[] = ONLY === '' ? allCases : allCases.filter(c => c.id === ONLY)
if (ACTIVE.length === 0) {
  console.error(
    `producer-fidelity-probe: --case ${ONLY} 无命中场景（可用 = ${allCases.map(c => c.id).join(', ')}）——防空语料，fail-loud`,
  )
  process.exit(2)
}

const sandbox = createE2ESandbox({ root: ROOT, label: 'producer-fidelity-probe', sourceHome, neutralWorkspace: true })
const home = sandbox.home
const WORKSPACE = sandbox.workspace

const rpc = makeRpc({
  prefix: 'pf-',
  errorOf: (endpoint: string, body: unknown) => {
    const rec = isRecord(body) ? body : null
    const result = rec && isRecord(rec.result) ? rec.result : null
    const error = result && isRecord(result.error) ? result.error : null
    const message = error?.message
    const detail = typeof message === 'string' ? message : JSON.stringify(message ?? body).slice(0, 200)
    return `${endpoint} 失败: ${detail}`
  },
})

const allSpotcheckEntries: BlindSpotcheckEntry[] = []

async function runSingleTrial(runIndex: number): Promise<{ pass: boolean; failures: string[]; score: number }> {
  const failures: string[] = []
  const spotcheckEntries: BlindSpotcheckEntry[] = []
  let scoreSum = 0

  PORT = await prepareProbePort(PORT, `producer-fidelity-probe#r${runIndex}`)
  const booted = await bootWeb({
    bin,
    cwd: dshSrc,
    profile: 'web',
    patchPath: OVERLAY,
    port: PORT,
    env: withModelKey({ DSH_HOME: home }),
    timeoutMs: BOOT_TIMEOUT_MS,
    tailChars: 600,
    detached: true,
  })
  const waitForTurnEnd = createSessionLogWaiter(join(home, 'sessions'), {
    timeoutMs: TURN_TIMEOUT_MS,
    pollMs: POLL_MS,
    timeoutMessageOf: label => `等待 ${label} 回合结束超时`,
  })
  const { token } = booted
  try {
    const base = `http://127.0.0.1:${String(PORT)}`
    const cookie = await authenticate(base, token)
    for (const tc of ACTIVE) {
      const bundleDir = join(WORKSPACE, tc.bundleSlug)
      rmSync(bundleDir, { recursive: true, force: true })
      for (const [rel, content] of Object.entries(tc.seedFiles)) {
        const abs = join(bundleDir, rel)
        mkdirSync(dirname(abs), { recursive: true })
        writeFileSync(abs, content, 'utf8')
      }
      const created = await rpc(base, cookie, 'session/create', {
        request: { cwd: WORKSPACE, agentPreset: tc.role },
      })
      const createdRec = isRecord(created) ? created : null
      const sessionId = createdRec?.id ?? createdRec?.sessionId
      if (typeof sessionId !== 'string' || sessionId === '') {
        failures.push(`${tc.id}: 无会话 id`)
        continue
      }
      const casePrompt = [
        `先用 skill 工具加载 \`${tc.expectedSkill}\` 技能，再严格按工作区冻结文件完成任务。`,
        '这是离线冻结评测：禁止调用 web_search、web_fetch、bash、subagent；只读取并写入本工作区文件。',
        tc.prompt,
      ].join('\n')
      await rpc(base, cookie, 'session/prompt', {
        request: {
          requestId: randomUUID(),
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: casePrompt }],
        },
      })
      let turnErr: string | null = null
      try {
        await waitForTurnEnd(sessionId, `${tc.id} turn/end`, line => line.includes('"turn/end"'))
      } catch (err) {
        turnErr = errorMessageOf(err)
      }
      const fullLog = readSessionTextOf(join(home, 'sessions'), sessionId)
      const completed = turnErr === null && turnCompleted(fullLog)
      const audit = auditSessionTranscript(fullLog, {
        cwd: WORKSPACE,
        mustLoadSkills: [tc.expectedSkill],
        forbiddenTools: ['web_search', 'web_fetch', 'bash', 'subagent'],
        forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
        disallowOutsideCwd: true,
      })
      const outAbs = join(bundleDir, tc.outputRelPath)
      let outputText: string | null = null
      let containmentError: string | null = null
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
      const grade = gradeProducerOutput(tc, { outputText, bundleFiles: tc.seedFiles })
      scoreSum += grade.score
      const entry: BlindSpotcheckEntry = { testCase: tc, outputText, grade, transcriptOk: audit.ok && completed && containmentError === null }
      spotcheckEntries.push(entry)
      allSpotcheckEntries.push(entry)

      const caseFails: string[] = []
      if (!completed) caseFails.push(turnErr ?? 'turn/end 非 completed')
      if (containmentError !== null) caseFails.push(containmentError)
      if (!audit.ok) caseFails.push(`transcript: ${audit.failures.join('; ')}`)
      if (!grade.ok) caseFails.push(`grader: ${grade.failures.join('; ')}`)

      if (caseFails.length === 0) {
        console.log(`  [run ${runIndex}] PASS ${tc.id} (score=${grade.score.toFixed(2)})`)
      } else {
        const msg = `${tc.id}: ${caseFails.join(' | ')}`
        failures.push(msg)
        console.log(`  [run ${runIndex}] FAIL ${msg}`)
      }
    }
  } finally {
    await cleanupBootedProbe(booted, PORT)
  }

  if (runOpts.runs > 1) {
    mkdirSync(dirname(SPOTCHECK_PATH), { recursive: true })
    const trialPath = join(dirname(SPOTCHECK_PATH), `producer-fidelity-spotcheck-r${String(runIndex)}.md`)
    writeFileSync(
      trialPath,
      renderBlindSpotcheckPacket({
        recordedAt: new Date().toISOString(),
        model: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
        entries: spotcheckEntries,
      }),
      'utf8',
    )
  }
  const avgScore = ACTIVE.length === 0 ? 0 : Number((scoreSum / ACTIVE.length).toFixed(3))
  return { pass: failures.length === 0, failures, score: avgScore }
}

const summary = await runMultiTrialProbe({
  probeName: 'producer-fidelity-probe',
  runs: runOpts.runs,
  triplet: {
    model_snapshot_id: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
    pack_git_sha: resolvePackGitSha(ROOT),
    pack_content_sha: resolvePackContentSha(ROOT),
    eval_set_sha: digestEvalParts(ACTIVE.map(tc => `${tc.id}:${tc.prompt}:${JSON.stringify(tc.checks)}`)),
  },
  executeTrial: runSingleTrial,
})
mkdirSync(dirname(SPOTCHECK_PATH), { recursive: true })
writeFileSync(
  SPOTCHECK_PATH,
  renderBlindSpotcheckPacket({
    recordedAt: new Date().toISOString(),
    model: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
    entries: allSpotcheckEntries,
  }),
  'utf8',
)
finalizeProbeRunSummary(summary, {
  ...runOpts,
  defaultJsonPath: join(ROOT, 'runtime', 'smoke-workspace', 'producer-fidelity-runs.json'),
})
console.log(summary.allPassed
  ? `\nproducer-fidelity-probe: ALL PASS（${ACTIVE.length} 场景 × ${summary.n} runs；盲审包 ${SPOTCHECK_PATH}）`
  : `\nproducer-fidelity-probe: ${summary.n - summary.c}/${summary.n} RUN FAILURE(S)（盲审包 ${SPOTCHECK_PATH}）`)
process.exit(summary.allPassed ? 0 : 1)
