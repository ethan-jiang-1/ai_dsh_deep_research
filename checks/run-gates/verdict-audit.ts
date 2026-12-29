#!/usr/bin/env node
// verdict-audit —— run bundle 的 claim 级裁决审计（keyless：纯 fs + 会话日志；claim 覆盖 / 原文一致 /
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { finalVersionsIn } from '../lib/shared/final-version.ts'
import { isEvidenceCardName } from '../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { epochDateOf, runSchemaOf, runType } from '../lib/gates/schema-scan-core.ts'
import { bundleBasenameOf } from '../lib/gates/bundle-path.ts'
import { findSessionDir, resolveSessionLog } from '../lib/shared/session-log.ts'
import { auditClaimVerdicts, CLAIMS_CONTRACT_DATE, parseClaims, parseSessionFacts, parseVerdicts, requiresClaimCoverage } from '../lib/gates/verdict-audit-core.ts'
import type { AuditProblem, ClaimVerdictStats, SessionFacts } from '../lib/gates/verdict-audit-core.ts'
import { readinessOfBundle } from '../lib/shared/node-gate-contracts.ts'
import { SafeWriteError, safeWriteFile } from '../lib/shared/safe-write.ts'
import { readZstdText } from '../lib/shared/zstd-read.ts'
import { cliArgsOf, isMain } from '../lib/shared/cli-entry.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
function readLog(path: string): string | null {
  if (!path.endsWith('.zstd')) {
    try { return readFileSync(path, 'utf8') } catch { return null }
  }
  const r = readZstdText(path)
  if (!r.ok) {
    console.error(`verdict-audit: 日志解压失败（跳过该会话，原文一致性未核）：${path}`)
    return null
  }
  return r.text
}
function sessionFacts(sessionsRoot: string, sessionId: string): SessionFacts | undefined {
  const dir = findSessionDir(sessionsRoot, sessionId)
  if (dir === null) return undefined
  const logPath = resolveSessionLog(dir)
  if (logPath === null) return undefined
  const text = readLog(logPath)
  if (text === null) return undefined
  return parseSessionFacts(text)
}
function verdictRounds(bundleDir: string): Array<{ round: number, path: string }> {
  const dir = join(bundleDir, 'review')
  if (!existsSync(dir)) return []
  const rounds: Array<{ round: number, path: string }> = []
  for (const name of readdirSync(dir)) {
    const m = /^verdicts-r(\d+)\.json$/.exec(name)
    if (m === null) continue
    const digits = m[1]
    if (digits === undefined) continue
    rounds.push({ round: Number(digits), path: join(dir, name) })
  }
  return rounds.sort((a, b) => a.round - b.round)
}
const readIf = (path: string): string | null => (existsSync(path) ? readFileSync(path, 'utf8') : null)
interface RenderReportInput {
  bundle: string
  rounds: number[]
  required: boolean
  epoch: ReturnType<typeof epochDateOf>
  type: ReturnType<typeof runType>
  stats: ClaimVerdictStats
  problems: AuditProblem[]
  warnings: AuditProblem[]
}
function renderReport({ bundle, rounds, required, epoch, type, stats, problems, warnings }: RenderReportInput): string {
  const lines: string[] = []
  lines.push(`# Verdict Audit — ${bundleBasenameOf(bundle)}`)
  lines.push('')
  lines.push('> 由 checks/run-gates/verdict-audit.ts 生成（claim 级裁决审计；不是研究内容）。')
  lines.push(`> 契约日 ${CLAIMS_CONTRACT_DATE}；bundle epoch = ${String(epoch)}；研究类型 = ${String(type)}；覆盖强制 = ${required ? '是' : '否（豁免）'}。`)
  lines.push('')
  lines.push('| 检查 | 结果 |')
  lines.push('|---|---|')
  lines.push(`| 覆盖 | claims ${stats.claims} · critical ${stats.critical} · 有结论性裁决 ${stats.covered} · UNVERIFIED ${stats.unverified} · unsupported ${stats.unsupported} |`)
  lines.push(`| 轮次 | ${rounds.length === 0 ? '—' : `r${rounds.join('、r')}`} |`)
  lines.push(`| 裁决条目 | ${stats.verdicts} |`)
  lines.push(`| claims.json sha256 | ${stats.claimsSha256 ?? '—'} |`)
  for (const item of stats.verdictsSha256) lines.push(`| verdicts-r${item.round}.json sha256 | ${item.sha256} |`)
  lines.push('')
  lines.push('## 发现（红）')
  lines.push('')
  if (problems.length === 0) lines.push('（无）')
  else for (const problem of problems) lines.push(`- \`${problem.code}\` ${problem.detail}`)
  lines.push('')
  lines.push('## 提醒（黄）')
  lines.push('')
  if (warnings.length === 0) lines.push('（无）')
  else for (const warning of warnings) lines.push(`- \`${warning.code}\` ${warning.detail}`)
  lines.push('')
  lines.push('## 本工具不核（语义审归 critic 与人）')
  lines.push('')
  lines.push('- quote 是否真的支持 claim；claim 表是否漏了关键句；source tier 配不配；readiness 的整篇判断。')
  lines.push('- 会话日志不可读时只核文件自洽（`session-missing`），不假装核过原文。')
  lines.push('')
  return `${lines.join('\n')}\n`
}
if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const noWrite = !argv.includes('--write') || argv.includes('--no-write')
  const KNOWN = new Set(['--sessions', '--write', '--no-write', '--require'])
  for (const a of argv) if (a.startsWith('--') && !KNOWN.has(a)) {
    console.error(`verdict-audit: 未知参数 ${a}（支持 --sessions <dir> / --write / --no-write / --require）`)
    process.exit(2)
  }
  // 位置参数与带值选项分离（BUG-406）：共享解析，值不漏进 positional、缺值 exit 2。
  const parsed = cliArgsOf(argv, { valueFlags: ['--sessions'] })
  if (parsed.error !== null) {
    console.error(`verdict-audit: ${parsed.error}——用法 node checks/run-gates/verdict-audit.ts <run-bundle-dir> [--sessions <dir>] [--write]`)
    process.exit(2)
  }
  const sessionsValue = parsed.values.get('--sessions')
  const bundleArg = parsed.positionals[0]
  if (bundleArg === undefined) {
    console.error('verdict-audit: 用法 node checks/run-gates/verdict-audit.ts <run-bundle-dir> [--sessions <dir>] [--write]')
    process.exit(2)
  }
  const repoHome = join(ROOT, 'runtime', 'harness-home')
  const envHome = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
  if (sessionsValue === undefined && envHome === null) {
    console.error('verdict-audit: 未 source tools/env.sh（DSH_HOME 缺席）——先 source，或显式 --sessions <dir>')
    process.exit(2)
  }
  if (sessionsValue === undefined && envHome !== null && envHome !== repoHome) {
    console.error(`verdict-audit: DSH_HOME=${envHome} 不是本仓 dev home（${repoHome}）——先 \`source tools/env.sh\`，或显式 --sessions <dir>`)
    process.exit(2)
  }
  const sessionsRoot = sessionsValue !== undefined
    ? resolve(sessionsValue)
    : join(repoHome, 'sessions')
  if (sessionsRoot === '' || !existsSync(sessionsRoot)) {
    console.error(`verdict-audit: 会话根不在场：${sessionsRoot}（原文一致性无法核；先跑过 run 或显式 --sessions）`)
    process.exit(2)
  }
  const bundle = resolve(bundleArg)
  if (!existsSync(bundle)) {
    console.error(`verdict-audit: bundle 不在场：${bundle}`)
    process.exit(2)
  }
  const legacy = !existsSync(join(bundle, 'run.md'))
  const epoch = legacy ? null : epochDateOf(bundle)
  const type = runType(bundle)
  const schemaPresent = !legacy && runSchemaOf(bundle) !== null
  const required = argv.includes('--require')
    || requiresClaimCoverage({ legacy, schemaPresent, type, epoch })
  const claimsPath = join(bundle, 'review', 'claims.json')
  const claimsText = readIf(claimsPath)
  const rounds = verdictRounds(bundle)
  const roundTexts = rounds.map(r => ({ round: r.round, text: readFileSync(r.path, 'utf8') }))
  const claimsParsed = claimsText === null ? null : parseClaims(claimsText)
  const finalRef = claimsParsed?.value?.finalRef ?? null
  const finalText = finalRef === null ? null : readIf(join(bundle, 'final', `v${finalRef}.md`))
  const finalDir = join(bundle, 'final')
  const finalVersion = existsSync(finalDir) ? (finalVersionsIn(finalDir).at(-1) ?? null) : null
  const sessions: Record<string, SessionFacts> = {}
  const parentSessions: Record<string, SessionFacts> = {}
  const parentTried = new Set<string>()
  for (const item of roundTexts) {
    const verdictParsed = parseVerdicts(item.text)
    for (const batch of verdictParsed.value?.batches ?? []) {
      if (sessions[batch.session] !== undefined) continue
      const facts = sessionFacts(sessionsRoot, batch.session)
      if (facts !== undefined) {
        sessions[batch.session] = facts
        // BUG-876：child.parentSession 指向本 run 的 Lead；CLI 按需取 parent 日志，core 用它
        const parentId = facts.parentSession
        if (typeof parentId === 'string' && parentId !== '' && !parentTried.has(parentId)) {
          parentTried.add(parentId)
          const leadFacts = sessionFacts(sessionsRoot, parentId)
          if (leadFacts !== undefined) parentSessions[parentId] = leadFacts
        }
      }
    }
  }
  const { problems, warnings, stats } = auditClaimVerdicts({
    required,
    claimsText,
    rounds: roundTexts,
    finalVersion,
    finalText,
    reviewText: readIf(join(bundle, 'review.md')),
    readinessPass: readinessOfBundle(bundle).pass,
    topicsText: readIf(join(bundle, 'topics.md')),
    bundleFiles: existsSync(join(bundle, 'evidence'))
      ? readdirSync(join(bundle, 'evidence')).filter(name => isEvidenceCardName(name)).map(name => `evidence/${name}`)
      : [],
    sessions,
    parentSessions,
    bundleSlug: basename(bundle).startsWith('drt_') ? basename(bundle).slice(4) : (basename(bundle) || null),
  })
  if (problems.length === 0) {
    if (!stats.applicable) {
      console.log('verdict-audit: 不适用（旧 bundle / quick_factual / 契约日前）——claim 覆盖不判，未写报告')
    } else if (noWrite) {
      console.log(`verdict-audit: PASS（claim ${stats.claims} / critical ${stats.critical} / covered ${stats.covered}）— 报告未写（--write 才落盘）`)
    } else {
      const round = roundTexts.length === 0 ? 1 : Math.max(...roundTexts.map(r => r.round))
      const out = join(bundle, 'review', `verdict-audit-r${round}.md`)
      try {
        safeWriteFile(bundle, out, renderReport({
          bundle, rounds: roundTexts.map(r => r.round), required, epoch, type, stats, problems, warnings,
        }))
      } catch (error) {
        console.error(`verdict-audit: REFUSE 写 ${out}——${error instanceof SafeWriteError ? error.message : String(error)}`)
        process.exit(1)
      }
      console.log(`verdict-audit: PASS（claim ${stats.claims} / critical ${stats.critical} / covered ${stats.covered}）→ ${out}`)
    }
  } else {
    console.log(`verdict-audit: RED（${problems.length} 项）`)
    for (const problem of problems) console.log(`  [${problem.code}] ${problem.detail}`)
  }
  for (const warning of warnings) console.log(`  warn [${warning.code}] ${warning.detail}`)
  process.exit(problems.length === 0 ? 0 : 1)
}
