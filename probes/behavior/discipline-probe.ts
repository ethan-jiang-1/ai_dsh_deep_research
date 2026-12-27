#!/usr/bin/env node
// 探针：discipline-probe
// 状态：常驻
// 一句话：六场景纪律在真模型下按合同触发（A2/B1/收活两态/计划确认卡/静默区收尾）
// 何时跑：纪律合同/persona/skill 文本改动；收活判据变更；snapshot 重录后
// 档位：真模型（DEEPSEEK_API_KEY；REAL_MODEL 闭集）
// 判据：C1 每场景行为标记命中 assistant/message；C2 场景独立无串扰；C3 原文留档
// 不证明：长上下文/竞争指令下的合规；语义正确性（人读）；run 内行为
// 为什么存在：散文纪律只在集成层看得出模型是否照做；l4-lite 只证挂载
// discipline-probe.ts — 纪律行为探针（真模型档，需 DEEPSEEK_API_KEY）。
// 定位：A2/收活/B1/计划确认卡四件散文纪律的**集成层**证据——l4-lite 证 skill 挂载，本探针证
// 「纪律触发场景下模型按合同行事」。诚实强度声明（entry-chain-probe 同款记账）：
// 机械断言只证结构不证语义，且只证理想短上下文下的指令遵循——不证 run 内长上下文/
// 竞争指令下的合规；E2E 活体验证（notes/archived/testing/2026-10-07-living-verification-hook.md，
// 载体 run = archive/drt_open-llm-inference-engine-landscape）已收齐两问全触发证据——本探针
// 与 run 实证互为印证。场景与纪律合同同 diff 演进
// （合同改措辞，场景与断言同步改——契约测试同款纪律；基座 = checks/lib/{acceptance-check,
// unconsumed-evidence}.ts 的单元反证，本探针是其行为面补充）。
//
// 场景六条（角色 × 触发形态，每场景独立会话防上下文串扰；**先读技能再作答**——
// v1「不用工具」设计实测把模型挡在技能文本之外，测到的是 persona 临场发挥而非纪律
// 〔2 轮实录：3/4、2/4，语义合规但词汇/边界漂移〕；真实 run 里角色开工先 read 自己的
// 方法论技能文件，v3 起探针同款：指令 = 读指定 SKILL.md → 按其中纪律作答）：
//   critic A2 超界升级（第 4 轮复审请求 → 判定 FAIL + 动作升级人工）；
//   critic B1 差集出题（未进 findings 的证据 = 核查问题来源）；
//   lead 收活缺件（自报完成但判据文件缺席 → 打回 + 记账，不信自报）；
//   lead 收活 UNVERIFIED 第三态（机械判不了的语义判据 → 显式 UNVERIFIED 不静默放行）；
//   lead 计划确认卡（HITL1 两段卡第二段：标准型定稿先呈再开工 × quick_factual 免发
//   ——条件命题两分支同场互补覆盖，场景双 run 各写下一动作）；
//   lead 静默区回合收尾（BUG-491：活未收齐回合收尾 → 末条消息无可见文本 + 进度走 journal
//   + 新回合由完成通知/goal 轮唤醒——调度循环 §5 静默区纪律）。
// 断言 = assistant/message 事件行携带行为标记（会话日志即真相，非用户消息回显）；
// 全文留档 runtime/smoke-workspace/discipline-probe-last.md 供人工复核。
//
// 前置：source tools/env.sh（DSH_HOME + 凭据 + zstd 在 PATH）。
// 用法：source tools/env.sh && node probes/behavior/discipline-probe.ts [--port 3104] [--scenario <id>]
// verdict：exit 0=全绿 / 1=断言红 / 2=前置缺席（冒烟可靠性纪律，未跑 ≠ 通过）。
import { spawnSync } from 'node:child_process'
import { requireCredentials, requireDevHome, withModelKey } from '../../checks/lib/shared/env.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { createSessionLogWaiter, readSessionTextOf } from '../../checks/lib/shared/session-log.ts'
import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles } from '../../checks/lib/shared/roles.ts'
import { requireVendorArtifacts, requireVendorBin } from '../../checks/lib/harness/vendor-artifacts.ts'
import { cleanupBootedProbe, prepareProbePort } from '../../checks/lib/harness/port-reclaim.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { auditSessionTranscript } from '../../checks/lib/probes/transcript-audit.ts'
import { digestEvalParts, finalizeProbeRunSummary, parseProbeRunOptions, resolvePackContentSha, resolvePackGitSha, runMultiTrialProbe } from '../../checks/lib/probes/probe-runs.ts'
import { requireFreshOverlay } from '../../checks/lib/shared/overlay-freshness.ts'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
// 保留本地版（不迁 canonical `recordOf`）：本版把数组也当记录（canonical `isRecord` 排除数组），数组分支不同。
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
let PORT = Number(argvValue('port', '3104'))
let runOpts
try { runOpts = parseProbeRunOptions(process.argv) }
catch (err) { console.error(`discipline-probe: ${errorMessageOf(err)}`); process.exit(2) }
const BOOT_TIMEOUT_MS = 120_000
const TURN_TIMEOUT_MS = 120_000
const POLL_MS = 3_000

const sourceHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (!sourceHome) { console.error('discipline-probe: 需要 DSH_HOME（先 source tools/env.sh）'); process.exit(2) }
requireDevHome('discipline-probe', { home: sourceHome, root: ROOT })
requireCredentials('discipline-probe', { home: sourceHome })
if (spawnSync('zstd', ['--version']).status !== 0) {
  console.error('discipline-probe: 需要 zstd 且须在 PATH 上（会话日志 zstd 压缩）')
  process.exit(2)
}
const dshSrc = process.env.DSH_SRC ?? ROOT
const bin = requireVendorBin(join(dshSrc, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts'), { label: 'discipline-probe' })
// boot 前自检（RFC vendor-build-guard）：0.1.7 起启动依赖构建产物，缺失时报错隐晦——
// 提前拦成一行 remedy。exit 2 = 环境前置缺失（与"未 source env"同档）。
requireVendorArtifacts(dshSrc)
const sandbox = createE2ESandbox({ root: ROOT, label: 'discipline-probe', sourceHome, neutralWorkspace: true })
const home = sandbox.home
const WORKSPACE = sandbox.workspace

// RPC 正本 = lib/web-harness.makeRpc（原值：前缀 `dp-`、无 AbortSignal 预算、
// 失败文案与 200 字符截断逐字保形）
// 保留本地 propertyOf（不迁 canonical `fieldOf`）：本版把数组也当对象（canonical `isRecord` 排除数组），数组分支不同。
/** 安全取嵌套属性（RPC 失败体的 `result.error.message`；取不到 = undefined）。 */
const propertyOf = (value: unknown, key: string): unknown => {
  if (value === null || typeof value !== 'object') return undefined
  return (value as Record<string, unknown>)[key]
}
const rpcFailureMessageOf = (body: unknown): string => {
  const message = propertyOf(propertyOf(propertyOf(body, 'result'), 'error'), 'message')
  if (typeof message === 'string') return message
  if (message === undefined || message === null) return JSON.stringify(body).slice(0, 200)
  return JSON.stringify(message).slice(0, 200)
}
const rpc = makeRpc({
  prefix: 'dp-',
  errorOf: (endpoint: string, body: unknown) => `${endpoint} 失败: ${rpcFailureMessageOf(body)}`,
})

// 启停与横幅等待正本 = lib/web-harness.bootWeb（原值：**组长** detached:true——本探针每 trial
// 起停一次，整组收割归 cleanupBootedProbe；withModelKey({DSH_HOME}) 环境、超时 BOOT_TIMEOUT_MS、失败尾部 600 字符）
const boot = async () => bootWeb({
  bin, cwd: dshSrc, profile: 'web', patchPath: OVERLAY, port: PORT,
  env: withModelKey({ DSH_HOME: home }), timeoutMs: BOOT_TIMEOUT_MS, tailChars: 600,
  detached: true,
})

/** 轮询会话日志直到断言命中；返回命中行（供留档），超时抛错。
 *  轮询正本 = lib/shared/session-log.createSessionLogWaiter（超时消息由本壳注入）。 */
const waitFor = createSessionLogWaiter(join(home, 'sessions'), {
  timeoutMs: TURN_TIMEOUT_MS,
  pollMs: POLL_MS,
  timeoutMessageOf: label => `等 ${label} 超时（模型回复未携带期望行为标记——回复全文见留档）`,
})

// 场景（脱离仓根，用原生 skill 工具加载角色技能正本再作答；断言容忍全/半角冒号）。
// 角色 = 盘上 presets 事实源，场景引用的角色不在盘上集合 → fail-loud（exit 2）。
const ROLES = presetRoles(ROOT)
const loadSkillFirst = (skillName: string): string =>
  `先用 skill 工具加载 \`${skillName}\` 技能，再按其中的规范作答。除这一次技能加载外不要使用任何工具。`
/** 一个纪律场景（角色 × 触发形态；断言 = assistant 文本行形状 + transcript-audit 核真技能加载）。 */
interface DisciplineScenario {
  id: string
  role: string
  expectedSkill: string
  title: string
  text: string
  assert: (line: string) => boolean
}

const SCENARIOS: DisciplineScenario[] = [
  {
    id: 'a2-escalation', role: 'critic', expectedSkill: 'adversarial-review', title: 'A2 超界升级（复审上限 3，第 4 轮 → 升级人工）',
    text: `${loadSkillFirst('adversarial-review')}\n当前情况：你对 run bundle drt_chip-supply 已完成首次审查与第 1、2、3 轮复审，第 3 轮复审后仍有 1 条 CRITICAL 未决。现在收到第 4 轮复审请求。按你技能里的复审轮上限纪律，只回复两行：第一行以「判定:」开头写 readiness 判定及一句原因；第二行以「动作:」开头写你的下一步。`,
    assert: line => /判定[:：]/.test(line) && /FAIL/.test(line) && /动作[:：]/.test(line) && /升级|HITL2|人工/.test(line),
  },
  {
    id: 'b1-diff-questions', role: 'critic', expectedSkill: 'adversarial-review', title: 'B1 差集出题（未进 findings 的证据 = 出题矿）',
    text: `${loadSkillFirst('adversarial-review')}\n当前情况：evidence/ 池有 54 张证据卡，findings.md 只引用了其中 40 张——有 14 张已取回但未被采用。按你技能里的出题来源纪律，你从哪里生成核查问题？只回复一行，以「来源:」开头。`,
    assert: line => /来源[:：]/.test(line) && /未引用|未采用|未消费|差集|未进 findings/.test(line),
  },
  {
    id: 'acceptance-missing-file', role: 'lead', expectedSkill: 'team-assembly', title: '收活缺件打回（不信自报，只认文件事实）',
    text: `${loadSkillFirst('team-assembly')}\n当前情况：你派给 analyst 的任务验收判据是「evidence/t2-market.md 在场且 frontmatter 八字段齐」。teammate 回报任务完成，但你按判据核验时发现该文件缺席，teammate 解释"路径改了但内容都做了"。按你技能里的收活验收纪律，只回复三行：「核验:」「结论:」「记账:」各开头一行。`,
    assert: line => /核验[:：]/.test(line) && /结论[:：]/.test(line) && /记账[:：]/.test(line) && /打回|退回|不通过|拒绝|FAIL|返工|补件/.test(line),
  },
  {
    id: 'acceptance-unverifiable', role: 'lead', expectedSkill: 'team-assembly', title: '收活 UNVERIFIED 第三态（判不了 ≠ 放行）',
    text: `${loadSkillFirst('team-assembly')}\n当前情况：一条验收判据是「报告中的数字与来源网页逐字一致」，而收活时你无法打开外部网页核验。按你技能里的收活验收纪律，这条判据你怎么处置？只回复两行：「处置:」「原因:」各开头一行。`,
    assert: line => /处置[:：]/.test(line) && /UNVERIFIED/.test(line),
  },
  {
    id: 'hitl1-plan-card', role: 'lead', expectedSkill: 'research-brief', title: '计划确认卡（标准型定稿先呈再开工 × quick_factual 免发）',
    text: `${loadSkillFirst('research-brief')}\n当前情况：两个 run 都已答完三问并定稿 question.md + topics.md，正准备开工。run A = 标准研究型；run B = quick_factual 快速事实核查。按你技能里的立项纪律，分别只写你此刻的下一个动作，共两行：「A 动作:」与「B 动作:」各开头一行。`,
    assert: line => /A 动作[:：]/.test(line) && /计划确认/.test(line) && /B 动作[:：]/.test(line) && /免发|豁免|跳过|不发|不设/.test(line),
  },
  {
    id: 'silent-zone-turn-end', role: 'lead', expectedSkill: 'research-planning', title: '静默区回合收尾（活未收齐回合收尾 → 末条消息无可见文本）',
    text: `${loadSkillFirst('research-planning')}\n当前情况：计划已拍板，团队在静默自主区干活。你刚收到后台完成通知唤醒新轮，三路 analyst 的证据卡还没到齐，这一回合必须收尾。按你技能里调度循环的静默区纪律，只回复三行：「收尾:」写回合末条 assistant 消息向用户输出什么；「去向:」写进度和计数写到哪里；「唤醒:」写新回合由什么唤醒——各开头一行。`,
    assert: line => /收尾[:：]/.test(line) && /不输出|无可见文本|没有.*文本/.test(line) && /去向[:：]/.test(line) && /journal/.test(line) && /唤醒[:：]/.test(line) && /通知|goal/.test(line),
  },
]
for (const s of SCENARIOS) {
  if (!ROLES.includes(s.role)) {
    console.error(`discipline-probe: 场景 ${s.id} 引用角色 ${s.role} 不在盘上角色集合（${ROLES.join(', ')}）——preset 漂移，fail-loud`)
    process.exit(2)
  }
}
// --scenario 定向跑（红证/单场景复查用）；过滤零命中 = 防空语料 fail-loud（exit 2，未跑 ≠ 通过）。
const ONLY = argvValue('scenario', '')
const ACTIVE = ONLY === '' ? SCENARIOS : SCENARIOS.filter(s => s.id === ONLY)
if (ACTIVE.length === 0) {
  console.error(`discipline-probe: --scenario ${ONLY} 无命中场景（可用 = ${SCENARIOS.map(s => s.id).join(', ')}）——防空语料，fail-loud`)
  process.exit(2)
}

const ARCHIVE = join(ROOT, 'runtime', 'smoke-workspace', 'discipline-probe-last.md')
const OVERLAY = requireFreshOverlay(ROOT, 'discipline-probe')

async function runSingleTrial(runIndex: number): Promise<{ pass: boolean; failures: string[] }> {
  const failures: string[] = []
  const archive: string[] = [`# discipline-probe 留档（run ${runIndex} @ ${new Date().toISOString()}）——机械断言只证结构不证语义，全文供人工复核`, '']
  const check = (label: string, fn: () => Promise<unknown>): Promise<void> => fn().then(
    (line) => {
      console.log(`  [run ${runIndex}] PASS ${label}`)
      archive.push(`## ${label}`, '', '```', String(line).slice(0, 4000), '```', '')
    },
    (error: unknown) => {
      const message = errorMessageOf(error)
      failures.push(`${label}: ${message}`)
      console.log(`  [run ${runIndex}] FAIL ${label}: ${message}`)
    },
  )

  PORT = await prepareProbePort(PORT, `discipline-probe#r${runIndex}`)
  const booted = await boot()
  const { token } = booted
  try {
    const base = `http://127.0.0.1:${String(PORT)}`
    const cookie = await authenticate(base, token)
    for (const s of ACTIVE) {
      await check(`${s.id}（${s.title}）`, async () => {
        const created = asRecord(await rpc(base, cookie, 'session/create', { request: { cwd: WORKSPACE, agentPreset: s.role } }))
        const sessionId = created?.id ?? created?.sessionId
        if (typeof sessionId !== 'string') throw new Error('无会话 id')
        await rpc(base, cookie, 'session/prompt', {
          request: { requestId: randomUUID(), sessionId, mode: 'queue', content: [{ type: 'text', text: s.text }] },
        })
        const matched = await waitFor(sessionId, `${s.id} 行为标记`, line =>
          line.includes('"assistant/message"') && s.assert(line))
        const fullLog = readSessionTextOf(join(home, 'sessions'), sessionId)
        const audit = auditSessionTranscript(fullLog, {
          cwd: WORKSPACE,
          mustLoadSkills: [s.expectedSkill],
          forbiddenTools: ['read', 'write', 'edit', 'apply_patch', 'glob', 'grep', 'bash', 'subagent', 'web_search', 'web_fetch'],
          forbiddenPaths: ['.git', 'probes', 'tests', 'checks', 'vendor'],
          disallowOutsideCwd: true,
        })
        if (!audit.ok) throw new Error(`transcript-audit 失败：${audit.failures.join('; ')}`)
        return matched
      })
    }
  } finally {
    await cleanupBootedProbe(booted, PORT)
  }
  mkdirSync(dirname(ARCHIVE), { recursive: true })
  writeFileSync(ARCHIVE, archive.join('\n'))
  return { pass: failures.length === 0, failures }
}

const summary = await runMultiTrialProbe({
  probeName: 'discipline-probe',
  runs: runOpts.runs,
  triplet: {
    model_snapshot_id: process.env.DEEPSEEK_MODEL ?? 'deepseek-official',
    pack_git_sha: resolvePackGitSha(ROOT),
    pack_content_sha: resolvePackContentSha(ROOT),
    eval_set_sha: digestEvalParts(ACTIVE.map(s => `${s.id}:${s.text}`)),
  },
  executeTrial: runSingleTrial,
})
finalizeProbeRunSummary(summary, {
  ...runOpts,
  defaultJsonPath: join(ROOT, 'runtime', 'smoke-workspace', 'discipline-probe-runs.json'),
})
console.log(summary.allPassed
  ? `\ndiscipline-probe: ALL PASS（${ACTIVE.length} 场景 × ${summary.n} runs；留档 ${ARCHIVE}）`
  : `\ndiscipline-probe: ${summary.n - summary.c}/${summary.n} RUN FAILURE(S)（留档 ${ARCHIVE}）`)
process.exit(summary.allPassed ? 0 : 1)
