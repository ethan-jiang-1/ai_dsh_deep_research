// schema-scan-core.ts —— 节点 I/O 契约在场级断言的判据核（从 checks/run-gates/schema-scan.ts
// 下沉——2026-10-13 结构重构：lib 不得反向依赖入口层，判据核住 lib、CLI 壳住 run-gates，
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { basename, join, relative } from 'node:path'
import { hasFinalVersion } from '../shared/final-version.ts'
import { localDateStr } from '../shared/local-date.ts'
import {
  contractEpochOf,
  createdDateOf,
  deliveryDate,
  epochDateOf,
  runSchemaOf,
} from '../../../packages/deep-research-pack/src/host/bundle-date.ts'
import { stripEvidenceVerbatimQuotes } from '../shared/path-hygiene.ts'
import { isEvidenceCardName } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { runTypeFromQuestionText, terminalReadiness } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { maskMarkdownText } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
const CONTRACT_DATE = '2026-09-29'
export const SCHEMA_VERSION = 2
export const RUN_PHASES = ['briefing', 'research', 'synthesis', 'review', 'delivery', 'accepted', 'parked']
const read = (p: string): string | null => (existsSync(p) ? readFileSync(p, 'utf8') : null)
/** 本地日期 YYYY-MM-DD——单一正本 = `local-date.mjs`（BUG-017 的本地日口径；此处保留别名给
 * schema-scan / node-gate-session-gates 的既有消费点，不再自写实现）。 */
export const toDateStr = localDateStr
export { contractEpochOf, createdDateOf, deliveryDate, epochDateOf, runSchemaOf }
export function schemaIssueOf(bundleDir: string): string | null {
  const p = join(bundleDir, 'run.md')
  if (!existsSync(p)) return null
  const schema = runSchemaOf(bundleDir)
  if (Number.isNaN(schema)) return 'run.md 的 schema 非法（应为整数契约版本）'
  if (schema !== null) {
    if (schema > SCHEMA_VERSION) return `run.md schema=${schema} 比本工具（${SCHEMA_VERSION}）新——先升门禁工具，不猜`
    if (schema < SCHEMA_VERSION) return `run.md schema=${schema} 低于本工具（${SCHEMA_VERSION}）——旧形态请直接省略 schema，不写更小值`
    return createdDateOf(bundleDir) === null ? 'run.md schema 形态缺 created（人读立项日）' : null
  }
  return contractEpochOf(bundleDir) === '' ? 'run.md 既无 schema 也无合法 contract（D28）' : null
}
export function journalFutureDate(bundleDir: string, today: string): string | null {
  const j = read(join(bundleDir, 'journal.md'))
  if (!j) return null
  const dates = [...j.matchAll(/\d{4}-\d{2}-\d{2}/g)].map(m => m[0]).sort()
  const last = dates.at(-1)
  return last !== undefined && last > today ? last : null
}
export function runType(bundleDir: string): 'quick_factual' | 'other' | null {
  const q = read(join(bundleDir, 'question.md'))
  return runTypeFromQuestionText(q)
}
const COMPENSATION = /无\s*scout|不设\s*scout|不组队|无\s*critic|不配\s*critic|无\s*review|轻量\s*critic/
const CONDITIONAL = [
  { f: 'leads.md', label: 'leads.md 缺席（节点3）' },
  { f: 'review.md', label: 'review.md 缺席（节点6）' },
]
export interface BundleScanRow {
  slug: string
  core: string[]
  exempt: string[]
  warn: string[]
  tail: string[]
}
export interface AllScanRow extends BundleScanRow {
  date: string | null
  era: 'contract' | 'pre-contract' | 'undated'
  future: string | null
  red: boolean
}
export interface ScanAllOptions {
  contractDate?: string
  today?: string | undefined
  dates?: Record<string, string>
}
export interface ScanAllResult {
  rows: AllScanRow[]
  red: boolean
}
const OPS_ARTIFACTS = new Set(['audit.md', 'node-gate.md', 'acceptance.md', 'delivered.json', 'manifest.json'])
/** bundle 内禁止的指令文件（RFC §7：数据区不开第二指令通道；小写归一防 macOS 大小写绕过，BUG-1117）。 */
const INSTRUCTION_FILES = new Set(['agents.md', 'claude.md', 'agents.local.md', 'claude.local.md'])
const SCRIPT_FILE_RE = /\.(?:sh|bash|zsh|py|rb|pl|mjs|cjs|js|ts)(?:~)?$/i
/** 绝对路径族（不只 /Users/：换机/换 home 即断源；`/media/` 仅匹配真实两段挂载 `/media/<user>/<dev>`，不误杀 `/media/1575` 网页相对链接，BUG-483；支持 file:/// 与大小写无关，BUG-1117）。 */
const ABS_PATH_RE = /(?:^|[\s(`"'[]|file:\/\/(?:localhost)?\/?)(?:\/(?:Users|home|tmp|private|var|Volumes|opt|mnt|root|usr|Library|etc|bin|sbin|dev|proc|sys|run|boot|srv|data)\/|\/media\/[A-Z_][A-Z0-9_.-]*\/[^/\s)`"']+|[A-Z]:[\\/]|~\/)/i
export const TOP_LEVEL_ALLOWED = new Set([
  'run.md', 'question.md', 'topics.md', 'plan.md', 'leads.md', 'findings.md', 'review.md', 'final.md', 'journal.md',
  'audit.md', 'node-gate.md', 'acceptance.md', 'delivered.json', 'manifest.json',
  'protocol.json', 'protocol-audit.md',
  'plan', 'leads', 'evidence', 'provenance', 'final', 'journal', 'drafts', 'protocol', 'review', 'waves',
])
export function hygieneOf(bundleDir: string): string[] {
  const core: string[] = []
  if (!existsSync(join(bundleDir, 'run.md'))) return core
  const top = readdirSync(bundleDir, { withFileTypes: true })
  const leadsText = existsSync(join(bundleDir, 'leads.md')) ? readFileSync(join(bundleDir, 'leads.md'), 'utf8') : ''
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue
      const p = join(dir, ent.name)
      const rel = relative(bundleDir, p).replaceAll('\\', '/')
      if (ent.isSymbolicLink()) { core.push(`${rel} 是 symlink（D28 新 run 禁：bundle 是可搬运数据）`); continue }
      if (ent.isDirectory()) { walk(p); continue }
      if (INSTRUCTION_FILES.has(ent.name.toLowerCase())) { core.push(`${rel} 是指令文件（D28 新 run 禁：数据区不开第二指令通道）`); continue }
      if (SCRIPT_FILE_RE.test(ent.name)) { core.push(`${rel} 是脚本（D28 新 run 禁：bundle 只放研究数据）`); continue }
      const lower = ent.name.toLowerCase()
      const isMarkdown = lower.slice(-3) === '.md'
      const isEvidenceText = rel.startsWith('evidence/') && /\.(?:json|txt|ya?ml)$/.test(lower)
      // BUG-868：final/ 的 HTML / brief*.json / .MD 都是正式交付物文本面；OPS_ARTIFACTS 只跳过
      const isFinalText = rel.startsWith('final/') && /\.(?:json|txt|ya?ml|html?)$/.test(lower)
      if ((!isMarkdown && !isEvidenceText && !isFinalText) || OPS_ARTIFACTS.has(rel)) continue
      const text = readFileSync(p, 'utf8')
      const hyText = stripEvidenceVerbatimQuotes(rel, text)
      if (ABS_PATH_RE.test(hyText)) core.push(`${rel} 含绝对路径（D28 新 run 禁）`)
      if (/(?:^|[\\/\s([`"'])\.\.[\\/]drt_/mu.test(text)) core.push(`${rel} 含跨 bundle 路径 ../drt_（D28 新 run 禁）`)
      const cross = text.split('\n').find(l => /\[来源[:：][^\]]*drt_/.test(l))
      if (cross !== undefined) core.push(`${rel} 含跨 bundle [来源:]（D28 新 run 禁）`)
    }
  }
  walk(bundleDir)
  for (const ent of top) {
    if (!TOP_LEVEL_ALLOWED.has(ent.name)) core.push(`未登记顶层条目 ${ent.name}（D28 顶层白名单，RFC §11）`)
  }
  const leadsDir = join(bundleDir, 'leads')
  if (existsSync(leadsDir)) {
    for (const f of readdirSync(leadsDir).filter(x => x.toLowerCase().endsWith('.md'))) {
      if (!leadsText.includes(`leads/${f}`) && !leadsText.includes(f)) core.push(`leads/${f} 未登记分片（RFC §11：分片必须在 leads.md 登记）`)
    }
  }
  return core
}
export function scanBundle(bundleDir: string): BundleScanRow {
  const slug = basename(bundleDir)
  const core: string[] = []
  const exempt: string[] = []
  const warn: string[] = []
  const has = (f: string): boolean => existsSync(join(bundleDir, f))
  const q = read(join(bundleDir, 'question.md'))
  const qMasked = q === null ? null : maskMarkdownText(q)
  if (qMasked === null) core.push('question.md 缺席（节点1）')
  else if (!/(?:^|\n)#+[^\n]*Decisions/i.test(qMasked) && !qMasked.includes('§Decisions')) core.push('question.md 无 §Decisions 节（节点1）')
  if (!has('topics.md')) core.push('topics.md 缺席（节点1）')
  const type = runType(bundleDir)
  for (const c of CONDITIONAL) {
    if (has(c.f)) continue
    if (type === 'quick_factual') {
      exempt.push(`${c.label}——quick_factual 编制豁免（类型见 question.md）`)
      const j = read(join(bundleDir, 'journal.md')) ?? ''
      if (!COMPENSATION.test(j)) warn.push(`${c.f} 缺席（quick_factual）但 journal 未见补偿把关记账——人工核对谁承担了核查`)
    } else {
      core.push(c.label)
    }
  }
  if (!has('findings.md')) core.push('findings.md 缺席（节点5）')
  const rv = read(join(bundleDir, 'review.md'))
  const hasReadinessVerdict = (text: string): boolean => terminalReadiness(text) !== null
  if (rv !== null && !hasReadinessVerdict(rv)) core.push('review.md 无 readiness 判定（节点6）')
  const finalBody = read(join(bundleDir, 'final.md'))
  if (finalBody === null) core.push('final.md 缺席于 run 根（节点5 当前版）')
  else if (finalBody.trim() === '') core.push('final.md 为空（节点5 当前版）')
  if (finalBody === null && has('final/final.md')) core.push('final.md 位置漂移（在 final/ 里——2026-09-26 实测缺陷形态）')
  const run = read(join(bundleDir, 'run.md'))
  if (run !== null) {
    const runMasked = maskMarkdownText(run)
    core.push(...hygieneOf(bundleDir))
    const schemaIssue = schemaIssueOf(bundleDir)
    if (schemaIssue !== null) core.push(schemaIssue)
    const phaseMatch = /^\s*[-*]?\s*phase\s*[:：]\s*([a-z][a-z-]*)\b/m.exec(runMasked)
    const phaseValue = phaseMatch?.[1]
    if (phaseValue === undefined || !RUN_PHASES.includes(phaseValue)) core.push('run.md 的 phase 缺失或不在闭集（D28）')
    if (!/^\s*[-*]?\s*next\s*[:：]\s*\S/m.test(runMasked)) core.push('run.md 缺 next（D28）')
    // phase × next/delivered/parked 矩阵（BUG-269）：状态头字段必须与 phase 一致，
    const phase = phaseMatch?.[1]
    if (phase !== undefined) {
      const nextValue = /^\s*[-*]?\s*next\s*[:：]\s*(.+)$/m.exec(runMasked)?.[1]?.trim() ?? ''
      const delivered = /^\s*[-*]?\s*delivered\s*[:：]\s*(.+)$/m.exec(runMasked)?.[1]?.trim() ?? ''
      const parked = /^\s*[-*]?\s*parked\s*[:：]\s*(.+)$/m.exec(runMasked)?.[1]?.trim() ?? ''
      const clean = (v: string): string => v.replace(/\s+#.*$/, '').trim()
      const isNone = (v: string): boolean => clean(v) === '' || /^none$/i.test(clean(v))
      if (['briefing', 'research', 'synthesis', 'review'].includes(phase)) {
        if (isNone(nextValue)) core.push(`run.md phase=${phase} 但 next 为 none/空——active 段必须有可执行的下一步（D28）`)
        if (!isNone(delivered)) core.push(`run.md phase=${phase} 但 delivered=${delivered}——非交付期必须 none（D28）`)
        if (!isNone(parked)) core.push(`run.md phase=${phase} 但 parked=${parked}——非停放期必须 none（D28）`)
      } else if (phase === 'delivery') {
        if (isNone(delivered)) core.push('run.md phase=delivery 但 delivered 仍为 none——交付段必须有回执指针（D28）')
        if (!isNone(parked)) core.push(`run.md phase=delivery 但 parked=${parked}——非停放期必须 none（D28）`)
      } else if (phase === 'accepted') {
        if (isNone(delivered)) core.push('run.md phase=accepted 但 delivered 仍为 none（D28）')
        if (!isNone(nextValue) && !/^none$/i.test(nextValue)) core.push('run.md phase=accepted 但 next 不是 none（终态）')
        if (!isNone(parked)) core.push(`run.md phase=accepted 但 parked=${parked}——非停放期必须 none（D28）`)
      } else if (phase === 'parked') {
        if (isNone(parked)) core.push('run.md phase=parked 但 parked 为空/none——停放必须有原因与复活条件（D28）')
        if (!isNone(delivered)) core.push('run.md phase=parked 但 delivered 非 none（未交付）')
      }
    }
    if (phase === 'delivery' || phase === 'accepted') {
      const finalDirNow = join(bundleDir, 'final')
      const hasVersion = hasFinalVersion(finalDirNow)
      if (!hasVersion) core.push(`run.md phase=${phase} 但 final/vN 版本账缺席（D28 交付段）`)
      // BUG-807：quick_factual 编制已豁免 review.md 缺席；交付段不得再无条件要求它的 readiness。
      if (type !== 'quick_factual' && (rv === null || !hasReadinessVerdict(rv))) {
        core.push(`run.md phase=${phase} 但 review.md 终局 readiness 不可解析（D28 交付段）`)
      }
      const deliveredValue = /^\s*[-*]?\s*delivered\s*[:：]\s*(.+)$/m.exec(runMasked)?.[1]?.trim() ?? ''
      if (phase === 'accepted' && (deliveredValue === '' || /^none$/i.test(deliveredValue))) core.push('run.md phase=accepted 但 delivered 仍为 none（D28）')
    }
  }
  const evDir = join(bundleDir, 'evidence')
  if (!existsSync(evDir)) core.push('evidence/ 缺席（节点4）')
  else if (!readdirSync(evDir).some(f => isEvidenceCardName(f))) core.push('evidence/ 空（节点4）')
  const tail = ['journal.md', 'final/v1.md', 'audit.md', 'node-gate.md'].filter(f => !has(f))
  return { slug, core, exempt, warn, tail }
}
export function scanAll(bundleDirs: string[], {
  contractDate = CONTRACT_DATE,
  today,
  dates = {},
}: ScanAllOptions = {}): ScanAllResult {
  const now = today ?? toDateStr(new Date())
  const rows = bundleDirs.map((d) => {
    const b = scanBundle(d)
    const schema = runSchemaOf(d)
    const epoch = contractEpochOf(d)
    const date = dates[b.slug] ?? (schema !== null
      ? (createdDateOf(d) ?? deliveryDate(d))
      : (epoch === null ? deliveryDate(d) : epoch === '' ? '9999-12-31' : epoch))
    const era: AllScanRow['era'] = schema !== null
      ? 'contract'
      : (date === null ? 'undated' : date >= contractDate ? 'contract' : 'pre-contract')
    const future = journalFutureDate(d, now)
    return { ...b, date, era, future, red: b.core.length > 0 && era !== 'pre-contract' }
  })
  return { rows, red: rows.some(r => r.red) }
}
