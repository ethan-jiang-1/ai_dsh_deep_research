// run-receipt.ts — 交付回执（delivered / manifest / acceptance）的纯生成与校验（C-lite，D28）。
//
import { createHash } from 'node:crypto'
import { stripBom } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import { bareBundleSlugOf, decodeDeliveredReceipt } from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
import { existsSync, readdirSync, readFileSync, unlinkSync } from 'node:fs'
import { basename, join, resolve, sep } from 'node:path'
import { portableBundlePath } from './path-hygiene.ts'
import { finalVersionsIn, readableVersionsIn } from './final-version.ts'
import { isRecord } from './unknown-readers.ts'
import { SafeWriteError, safeReadText, safeWriteFile } from './safe-write.ts'
export interface PresentedEvent {
  path: string
  callId?: string | null | undefined
  version?: number | null | undefined
  time?: number | null | undefined
}
export interface PresentedSelection {
  path: string
  callId: string | null
  version: number | null
  time: number | null
}
export interface DeliveredPresent {
  path: string | null
  callId: string | null | undefined
  version: number | null | undefined
  unportable?: true | undefined
}
export interface BuildDeliveredInput {
  slug: string
  bundleDir: string
  corpusRoot: string
  acceptedAt: string
  presented: readonly PresentedEvent[]
  witness?: readonly string[] | undefined
}
export interface DeliveredReceipt {
  version: number
  slug: string
  acceptedAt: string
  sessions: string
  gate: { status: string, exit: number }
  audit: { critical: number | null, sha256: string | null }
  final: { version: number | null, sha256: string | null }
  readable: { path: string, sha256: string | null } | null
  present: DeliveredPresent | null
  witness?: { sessions: readonly string[] } | undefined
}
export interface ManifestFile {
  path: string
  role: string
  sha256: string | null
}
export interface BuildManifestInput {
  slug: string
  bundleDir: string
  contract?: string | null | undefined
  schema?: number | null | undefined
  generatedAt: string
  extra?: readonly ManifestFile[] | undefined
}
export interface RunManifest {
  version: number
  slug: string
  contract: string | null
  schema: number | null
  generatedAt: string
  readOrder: readonly string[]
  files: ManifestFile[]
  counts: { evidence: number, provenance: number }
}
export interface RenderAcceptanceInput {
  slug: string
  stamp: string
  critical: number | null
  finalVersion: number | null
  readableVersion?: number | null | undefined
  present?: { path: string | null } | null | undefined
  corpusRoot: string
  legacy?: boolean | undefined
}
export interface RepairReceiptOutcome {
  ok: boolean
  actions: string[]
  reason?: string | undefined
}
export interface ReceiptProblems {
  problems: string[]
  receipt: unknown
}
export const READ_ORDER = [
  'run.md', 'question.md', 'topics.md', 'plan.md', 'journal.md（尾部 3–5 条）',
  'findings.md', 'final.md', 'review.md', 'evidence/ + provenance/（按需）', 'delivered.json', 'manifest.json',
]
export const READ_INTENTS = [
  { label: '继续', files: ['run.md', 'question.md', 'journal.md', 'plan.md'], stop: '五问答齐', avoid: ['全部 evidence'] },
  { label: '交付', files: ['run.md', 'final/', 'final.md', 'question.md', 'review.md', 'delivered.json', 'acceptance.md'], stop: '版本副本 + 拍板 + readiness + 回执齐', avoid: ['研究过程', 'evidence'] },
  { label: '查证', files: ['final.md', 'findings.md', 'evidence/<id>.md', 'provenance/<id>.json'], stop: '来源与口径', avoid: ['question', 'plan', 'journal'] },
  { label: '旧场', files: ['旧表', 'question.md', 'journal.md', 'final.md', 'review.md', 'acceptance.md'], stop: '五问答齐 + 回执', avoid: ['run.md', 'evidence'] },
]
const FILE_ROLES: Readonly<Record<string, string>> = {
  'run.md': 'state-head',
  'question.md': 'direction-contract',
  'topics.md': 'topics',
  'plan.md': 'execution-graph',
  'leads.md': 'leads-index',
  'findings.md': 'findings',
  'review.md': 'review',
  'final.md': 'current-final',
  'journal.md': 'journal',
  'audit.md': 'audit-snapshot',
  'node-gate.md': 'gate-snapshot',
  'acceptance.md': 'acceptance-receipt',
  'delivered.json': 'delivery-receipt',
  'protocol.json': 'protocol',
  'protocol-audit.md': 'protocol-audit',
}
const FINAL_ROLES = {
  ledger: 'version-ledger',
  reader: 'reader-final',
}
export function sha256Of(path: string): string | null {
  try { return createHash('sha256').update(readFileSync(path)).digest('hex') } catch { return null }
}
export function sha256Text(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}
export function corpusRootLabel(sessions: string, { home = null }: { home?: string | null | undefined } = {}): string {
  const raw = sessions
  if (raw === '') return '—'
  const norm = resolve(raw)
  if (home) {
    const h = resolve(home)
    if (norm === h) return '$DSH_HOME'
    if (norm.startsWith(h + sep)) return `$DSH_HOME/${norm.slice(h.length + 1).split(sep).join('/')}`
  }
  return basename(norm)
}
export function pickPresented(events: readonly PresentedEvent[]): PresentedSelection | null {
  const list: readonly PresentedEvent[] = Array.isArray(events) ? events : []
  if (list.length === 0) return null
  const versioned = list.filter(e => e.version !== null && e.version !== undefined)
  const pool = versioned.length > 0 ? versioned : list
  const key = (e: PresentedEvent): [number, number] =>
    [typeof e.time === 'number' ? e.time : -Infinity, typeof e.version === 'number' ? e.version : -1]
  const latest = pool.reduce((a, b) => {
    const [at, av] = key(a)
    const [bt, bv] = key(b)
    return bt > at || (bt === at && bv > av) ? b : a
  })
  return {
    path: latest.path,
    callId: latest.callId ?? null,
    version: latest.version ?? null,
    time: typeof latest.time === 'number' ? latest.time : null,
  }
}
export const shouldWriteReceipts = (bundleDir: string): boolean => existsSync(join(bundleDir, 'run.md'))
export function receiptProblems(bundleDir: string): ReceiptProblems {
  const path = join(bundleDir, 'delivered.json')
  if (!existsSync(path)) return { problems: [], receipt: null }
  let rawReceiptText: string
  try { rawReceiptText = safeReadText(bundleDir, path) } catch (error) {
    return { problems: [`delivered.json 不可读（${error instanceof SafeWriteError ? error.message : String(error)}）`], receipt: null }
  }
  let receipt: unknown
  try { receipt = JSON.parse(stripBom(rawReceiptText)) } catch {
    return { problems: ['delivered.json 不可解析（JSON）——回执损坏，不能作为交付见证'], receipt: null }
  }
  const problems: string[] = []
  // 判据单一正本（BUG-425）：身份/自述裁决字段（version / slug / acceptedAt / gate.status）由
  const decoded = decodeDeliveredReceipt(receipt)
  if (!decoded.ok) return { problems: [`delivered.json 不是合法回执：${decoded.detail}`], receipt }
  const bundleSlug = bareBundleSlugOf(basename(bundleDir))
  const receiptSlug = bareBundleSlugOf(decoded.value.slug)
  if (receiptSlug === null || (bundleSlug !== null && receiptSlug !== bundleSlug)) {
    problems.push(`delivered.json 的 slug「${decoded.value.slug}」与 bundle 目录「${basename(bundleDir)}」不符（回执不属于本 bundle）`)
  }
  const receiptRecord: Record<string, unknown> = isRecord(receipt) ? receipt : {}
  const finalSection = isRecord(receiptRecord.final) ? receiptRecord.final : null
  const finalVersion = finalSection?.version
  if (finalSection === null) {
    problems.push('delivered.json 缺 final 回执段——不能不对账终稿哈希就当作交付完好')
  } else if (typeof finalVersion !== 'number' || !Number.isSafeInteger(finalVersion) || finalVersion <= 0) {
    problems.push('delivered.json 的 final.version 非法或缺失——终稿哈希校验没有可对照的版本')
  } else {
    const finalPath = join(bundleDir, 'final', `v${finalVersion}.md`)
    if (!existsSync(finalPath)) {
      problems.push(`delivered.json 指向 final/v${finalVersion}.md，但该版本账不在场（回执与盘上不符）`)
    } else if (typeof finalSection.sha256 !== 'string' || finalSection.sha256.trim() === '') {
      problems.push(`final/v${finalVersion}.md 的回执缺 sha256——无哈希不能当作交付未被篡改`)
    } else if (sha256Of(finalPath) !== finalSection.sha256) {
      problems.push(`final/v${finalVersion}.md 的 sha256 与回执不符——present 后当前版被改（回执哈希不匹配）`)
    }
  }
  const readableSection = isRecord(receiptRecord.readable) ? receiptRecord.readable : null
  if (readableSection !== null) {
    const rel = typeof readableSection.path === 'string' ? readableSection.path : ''
    if (!/^final\/readable-v[1-9]\d*\.md$/.test(rel)) {
      problems.push('delivered.json 的 readable.path 形态非法（应为 final/readable-vN.md）')
    } else {
      const readerPath = join(bundleDir, rel)
      if (!existsSync(readerPath)) problems.push(`delivered.json 记录 ${rel}，但该读者版不在场`)
      else if (typeof readableSection.sha256 !== 'string' || readableSection.sha256.trim() === '') {
        problems.push(`${rel} 的回执缺 sha256——读者版哈希必填，不能留空跳过防篡改对账`)
      } else if (sha256Of(readerPath) !== readableSection.sha256) {
        problems.push(`${rel} 的 sha256 与回执不符——交付后读者版被改（回执哈希不匹配）`)
      }
    }
  }
  const auditSection = isRecord(receiptRecord.audit) ? receiptRecord.audit : null
  if (auditSection === null) {
    problems.push('delivered.json 缺 audit 回执段——不能凭空审计回执跳过验收快照哈希对账')
  } else {
    const auditPath = join(bundleDir, 'audit.md')
    if (!existsSync(auditPath)) {
      problems.push('delivered.json 缺 audit 快照（audit.md 不在场）')
    } else if (typeof auditSection.sha256 !== 'string' || auditSection.sha256.trim() === '') {
      problems.push('audit.md 的回执缺 sha256——验收快照哈希必填，不能留空跳过对账')
    } else if (sha256Of(auditPath) !== auditSection.sha256) {
      problems.push('audit.md 的 sha256 与回执不符——验收后审计快照被改（回执哈希不匹配）')
    }
  }
  return { problems, receipt }
}
export function buildDelivered({
  slug,
  bundleDir,
  corpusRoot,
  acceptedAt,
  presented,
  witness = [],
}: BuildDeliveredInput): DeliveredReceipt {
  const finalDir = join(bundleDir, 'final')
  const versions = finalVersionsIn(finalDir)
  const finalVersion = versions.at(-1) ?? null
  const finalPath = finalVersion === null ? null : join(finalDir, `v${finalVersion}.md`)
  const readerPath = finalVersion === null ? null : join(finalDir, `readable-v${finalVersion}.md`)
  const auditPath = join(bundleDir, 'audit.md')
  let auditText = ''
  if (existsSync(auditPath)) {
    try { auditText = safeReadText(bundleDir, auditPath) } catch { auditText = '' }
  }
  const critical = /^\s*\|\s*发现\s*\|\s*CRITICAL\s+(\d+)\b/m.exec(auditText)?.[1]
    ?? /CRITICAL\s+(\d+)/.exec(auditText)?.[1]
    ?? null
  const present = pickPresented(presented)
  const presentLabel = present === null ? null : portableBundlePath(present.path, bundleDir)
  return {
    version: 1,
    slug,
    acceptedAt,
    sessions: corpusRoot,
    gate: { status: 'PASS', exit: 0 },
    audit: { critical: critical === null ? null : Number(critical), sha256: sha256Of(auditPath) },
    final: { version: finalVersion, sha256: finalPath === null ? null : sha256Of(finalPath) },
    readable: readerPath === null || !existsSync(readerPath)
      ? null
      : { path: `final/readable-v${finalVersion}.md`, sha256: sha256Of(readerPath) },
    present: present === null
      ? null
      : {
        path: presentLabel,
        callId: present.callId,
        version: present.version,
        ...(presentLabel === null ? { unportable: true } : {}),
      },
    ...(witness.length === 0 ? {} : { witness: { sessions: witness } }),
  }
}
/**
 * 取 acceptance.md 的「## 人工走查」节（含标题；无内容 → null）。人工走查是 L4 ③④ 的唯一载体，
 * 不可再生（BUG-062）：重跑验收 / --repair 必须保留它，不能按「可再生产物」删掉。
 */
const MANUAL_TITLE = /^##\s*人工走查\s*$/
const MANUAL_START = '<!-- manual-walkthrough:start -->'
const MANUAL_END = '<!-- manual-walkthrough:end -->'
const MANUAL_START_LINE = /^<!--\s*manual-walkthrough:start\s*-->\s*$/
const MANUAL_END_LINE = /^<!--\s*manual-walkthrough:end\s*-->\s*$/
export function manualEvidenceOf(text: string): string | null {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex(line => MANUAL_START_LINE.test(line))
  if (start !== -1) {
    const end = lines.findIndex((line, index) => index > start && MANUAL_END_LINE.test(line))
    if (end === -1) return null
    const body = lines.slice(start + 1, end)
    return body.join('').trim() === '' ? null : [MANUAL_START, ...body, MANUAL_END].join('\n')
  }
  const at = lines.findIndex(line => MANUAL_TITLE.test(line))
  if (at === -1) return null
  const section = lines.slice(at + 1).join('\n').trim()
  if (section === '') return null
  return `${MANUAL_START}\n## 人工走查\n\n${section}\n${MANUAL_END}`
}
export function withManualEvidence(generated: string, existing: string): string {
  const manual = manualEvidenceOf(existing)
  if (manual === null) return generated
  const lines = generated.split('\n')
  const start = lines.findIndex(line => MANUAL_START_LINE.test(line))
  const end = start === -1 ? -1 : lines.findIndex((line, index) => index > start && MANUAL_END_LINE.test(line))
  if (start !== -1 && end !== -1) {
    return [...lines.slice(0, start), ...manual.split('\n'), ...lines.slice(end + 1)].join('\n')
  }
  const text = generated
  if (text.includes(manual)) return text
  return `${text.trimEnd()}\n\n${manual}\n`
}
/**
 * 修复历史回执的本机路径（BUG-044 之前写出的 bundle）。
 * 只动**可再生产物**：`delivered.json` 的 present 归一化为可移植标签；`acceptance.md` 若含
 * 「## 人工走查」节则只保留该节（旧机械回执丢弃），否则删除；`node-gate.md` 删除
 * （run-accept 绿后会重新生成）。不动研究内容、不动 audit.md。
 * @param {string} bundleDir run bundle 根。
 * @returns {{ok:boolean, actions:string[], reason?:string}} ok=false 时未做任何修改。
 */
export function repairReceiptPaths(bundleDir: string): RepairReceiptOutcome {
  const path = join(bundleDir, 'delivered.json')
  let original: string | null = null
  if (existsSync(path)) {
    try { original = safeReadText(bundleDir, path) } catch (error) {
      return { ok: false, actions: [], reason: `delivered.json 不可读：${error instanceof SafeWriteError ? error.message : String(error)}` }
    }
  }
  let next = original
  if (original !== null) {
    let receipt: unknown
    try { receipt = JSON.parse(stripBom(original)) } catch {
      return { ok: false, actions: [], reason: 'delivered.json 不可解析（JSON）——先人工确认，不自动改' }
    }
    const presentSection = isRecord(receipt) && isRecord(receipt.present) ? receipt.present : null
    if (presentSection !== null) {
      const raw = presentSection.path
      const label = typeof raw === 'string' ? portableBundlePath(raw, bundleDir) : raw
      const nextPresent = label === null
        ? { ...presentSection, path: null, unportable: true }
        : { ...presentSection, path: label }
      const presentUnportable = presentSection.unportable
      if (nextPresent.path !== raw || (label === null && presentUnportable !== true)) {
        const receiptRecord: Record<string, unknown> = isRecord(receipt) ? receipt : {}
        receiptRecord.present = nextPresent
        next = `${JSON.stringify(receiptRecord, null, 2)}\n`
      }
    }
  }
  const actions: string[] = []
  if (next !== null && next !== original) {
    try {
      safeWriteFile(bundleDir, path, next)
      actions.push('delivered.json: present 路径归一化')
    } catch (error) {
      return { ok: false, actions: [], reason: `delivered.json 写入失败：${error instanceof SafeWriteError ? error.message : String(error)}` }
    }
  }
  for (const name of ['acceptance.md', 'node-gate.md']) {
    const target = join(bundleDir, name)
    if (!existsSync(target)) continue
    try {
      if (name === 'acceptance.md') {
        let current: string
        try { current = safeReadText(bundleDir, target) } catch (error) {
          return { ok: false, actions, reason: `${name} 读取失败：${error instanceof SafeWriteError ? error.message : String(error)}` }
        }
        const manual = manualEvidenceOf(current)
        if (manual !== null) {
          safeWriteFile(bundleDir, target, `# Acceptance\n\n${manual}\n`)
          actions.push('acceptance.md: 保留人工走查节（旧机械回执删除）')
          continue
        }
      }
      unlinkSync(target)
      actions.push(`${name}: 删除（可再生产物，验收时重建）`)
    } catch (error) {
      return { ok: false, actions, reason: `${name} 删除失败：${String(error)}` }
    }
  }
  return { ok: true, actions }
}
export function buildManifest({
  slug,
  bundleDir,
  contract,
  schema = null,
  generatedAt,
  extra = [],
}: BuildManifestInput): RunManifest {
  const files: ManifestFile[] = []
  for (const ent of readdirSync(bundleDir, { withFileTypes: true })) {
    if (!ent.isFile() || ent.name === 'manifest.json' || ent.name === 'acceptance.md') continue
    files.push({ path: ent.name, role: FILE_ROLES[ent.name] ?? 'unknown', sha256: sha256Of(join(bundleDir, ent.name)) })
  }
  files.push(...extra)
  const dirRole = (dir: string, name: string): string => {
    if (dir === 'review') {
      if (name === 'claims.json') return 'review-claims'
      if (name === 'readiness.json') return 'review-readiness'
      if (/^verdicts-r\d+\.json$/.test(name)) return 'review-verdicts'
      if (/^verdict-audit-r\d+\.md$/.test(name)) return 'review-verdict-audit'
      return 'review-evidence'
    }
    if (dir === 'waves') return 'wave-report'
    if (dir === 'protocol' && name.startsWith('v') && name.endsWith('.json')) {
      const version = name.slice(1, -5)
      if (/^[1-9]\d*$/.test(version)) return 'protocol-snapshot'
    }
    return 'unknown'
  }
  for (const dir of ['review', 'waves', 'protocol']) {
    const full = join(bundleDir, dir)
    if (!existsSync(full)) continue
    for (const ent of readdirSync(full, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!ent.isFile() || ent.name.startsWith('.')) continue
      const rel = `${dir}/${ent.name}`
      files.push({ path: rel, role: dirRole(dir, ent.name), sha256: sha256Of(join(full, ent.name)) })
    }
  }
  const finalDir = join(bundleDir, 'final')
  if (existsSync(finalDir)) {
    for (const version of finalVersionsIn(finalDir)) {
      const name = `v${version}.md`
      files.push({ path: `final/${name}`, role: FINAL_ROLES.ledger, sha256: sha256Of(join(finalDir, name)) })
    }
    for (const version of readableVersionsIn(finalDir)) {
      const name = `readable-v${version}.md`
      files.push({ path: `final/${name}`, role: FINAL_ROLES.reader, sha256: sha256Of(join(finalDir, name)) })
    }
  }
  return {
    version: 1,
    slug,
    contract: contract ?? null,
    schema: Number.isSafeInteger(schema) ? schema : null,
    generatedAt,
    readOrder: READ_ORDER,
    files,
    counts: {
      evidence: existsSync(join(bundleDir, 'evidence')) ? readdirSync(join(bundleDir, 'evidence')).filter(f => f.endsWith('.md')).length : 0,
      provenance: existsSync(join(bundleDir, 'provenance')) ? readdirSync(join(bundleDir, 'provenance')).filter(f => f.endsWith('.json')).length : 0,
    },
  }
}
export function renderAcceptance({
  slug,
  stamp,
  critical,
  finalVersion,
  readableVersion = null,
  present,
  corpusRoot,
  legacy = false,
}: RenderAcceptanceInput): string {
  const presentLabel = present === null || present === undefined || present.path === null
    ? '—'
    : present.path
  return `# Acceptance — ${slug}（${stamp}）

> 由 checks/run-gates/run-accept.ts 生成（操作侧验收回执；不是研究内容）。
> 预检（--no-write）先过，才落盘 node-gate/audit${legacy ? '' : ' 并写 delivered.json/manifest.json'}；红跑不写 bundle。
> 人工走查写在 \`<!-- manual-walkthrough:start -->\` 与 \`<!-- manual-walkthrough:end -->\` 之间（重跑验收原样保留；无标记的旧回执按 \`## 人工走查\` 迁移一次）。
${legacy ? '> 旧契约 bundle（无 run.md）：只留本回执，不补新契约回执（D28 epoch 豁免）。\n' : ''}
| 检查 | 结果 |
|---|---|
| node-gate | PASS（exit 0） |
| evidence-audit | PASS（exit 0；audit.md 在场，CRITICAL ${critical ?? '—'}） |
| 日期 sanity | PASS（零未来日期） |
${legacy ? '' : `| 回执 | delivered.json（final ${finalVersion === null ? '—' : `v${finalVersion}`} / present ${presentLabel}） |\n| 清单 | manifest.json（文件角色/读序/契约/哈希） |\n| 读者版 | ${readableVersion === null ? '—（无 / quick_factual）' : `final/readable-v${readableVersion}.md`} |\n`}| 会话语料根 | \`${corpusRoot}\`（$DSH_HOME 相对形式；绝对根只在控制台） |
`
}
