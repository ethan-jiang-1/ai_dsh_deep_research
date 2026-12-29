// run-dashboard-core.ts — M2 run 只读观察面的解析/场景/模型管线（全 fail-soft；tests 消费的
// 纯函数面；HTML 渲染 = run-dashboard-html.ts，2026-10-28 拆出）。从 probes/analyze/run-dashboard.ts 下沉（2026-10-13 结构重构——
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { resolveSessionLog, readSessionEvents } from '../shared/session-log.ts'
import { hasFinalVersion } from '../shared/final-version.ts'
import { deriveSteps, latestRunVersion } from '../../../packages/deep-research-pack/src/lib/run/run-client.ts'
import { decodeDeliveredReceipt } from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
import { isGapCardText, parseEvidenceMeta } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { foldHitlPending } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { terminalReadiness } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
const WORKSPACE = process.env.DSH_RUN_WORKSPACE || process.env.DEEP_RESEARCH_WORKSPACE || 'research-workspace'
const SCENE_ROOTS: readonly SceneRoot[] = [
  { dir: WORKSPACE, kind: 'drt', label: 'drt' },
  { dir: `${WORKSPACE}/archive`, kind: 'drt', label: 'drt·归档' },
  { dir: `${WORKSPACE}/_abandoned`, kind: 'drt', label: 'drt·停放' },
  { dir: 'runtime/harness-home/runs', kind: 'ad-hoc', label: 'ad-hoc·无契约' },
]
const SESSIONS_ROOT = 'runtime/harness-home/sessions'
const WEB_LOG = 'runtime/smoke-workspace/web.log'
export interface ParsedQuestion {
  question: string | null
  purpose: string | null
  profile: string | null
  depth: string | null
  decisions: number
}
export interface ParsedTopic {
  id: string
  name: string
  questions: number
}
export interface ParsedLead {
  direction: string
  status: 'dig' | 'excluded' | null
  excludedReason: string | null
  grades: string[]
}
export interface ParsedFinding {
  id: string
  conclusion: string
  gap: string | null
  evidence: string[]
}
export interface ParsedEvidenceFile {
  file: string
  ok: boolean
  ungraded: boolean
  quality: string | null
  supports: string | null
  supportsList?: readonly string[]
  sourceUrl: string | null
  retrievedAt: string | null
  sourceTier: string | null
  publisher: string | null
}
export interface EvidenceDirProjection {
  missing: boolean
  files: ParsedEvidenceFile[]
}
export interface ParsedReview {
  readiness: string
  critical: number
  major: number
  minor: number
}
export interface SceneRoot {
  dir: string
  kind: 'drt' | 'ad-hoc'
  label: string
}
export interface Scene {
  dir: string
  slug: string
  kind: string
  label: string
  mtimeMs: number
}
export interface SceneState {
  lastStep: string | null
  done: number
}
export interface WaitingHitl {
  session: string
  group: string
  since: string
}
export interface RunModel {
  runDir: string
  slug: string
  generatedAt: string
  missing: string[]
  question: ParsedQuestion | null
  topics: ParsedTopic[]
  evidence: ParsedEvidenceFile[]
  leads: ParsedLead[]
  findings: ParsedFinding[]
  review: ParsedReview | null
  final: { file: string, versioned: boolean } | null
  delivered: boolean
  journal: string[]
  stats: { evidence: number, drafts: number, lastModified: string | null }
}
function sectionBody(text: string, title: string): string | null {
  const lines = text.split(/\r?\n/)
  const head = new RegExp(`^##\\s+${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`)
  const start = lines.findIndex(l => head.test(l))
  if (start < 0) return null
  const rest: string[] = []
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i]
    if (line === undefined || /^##\s+/.test(line)) break
    rest.push(line)
  }
  return rest.join('\n')
}
function parseQuestion(text: string): ParsedQuestion {
  const out: ParsedQuestion = { question: null, purpose: null, profile: null, depth: null, decisions: 0 }
  let qSec = sectionBody(text, '研究问题（定稿）')
  if (!qSec) qSec = sectionBody(text, '一句话问题') // ad-hoc 变体
  if (qSec) {
    const line = qSec.split(/\r?\n/).find(l => l.trim() && !l.trim().startsWith('<!--') && !l.trim().startsWith('<'))
    if (line) out.question = line.trim().replace(/^ <|> $/g, '').trim()
  }
  const pSec = sectionBody(text, 'Purpose——为谁决策什么')
  if (pSec) {
    const line = pSec.split(/\r?\n/).find(l => l.trim() && !l.trim().startsWith('<!--'))
    if (line) out.purpose = line.trim()
  }
  const hSec = sectionBody(text, 'HITL1 Alignment Snapshot')
  if (hSec) {
    let p = /^-\s+研究类型\s*[:：]\s*(.+)$/m.exec(hSec)
    let d = /^-\s+深度与篇幅\s*[:：]\s*(.+)$/m.exec(hSec)
    if (!p) p = /^\|\s*研究类型\s*\|\s*([^|]+)\|/m.exec(hSec) // ad-hoc 表格行
    if (!d) d = /^\|\s*深度与篇幅\s*\|\s*([^|]+)\|/m.exec(hSec)
    if (p) out.profile = (p[1] ?? '').trim()
    if (d) out.depth = (d[1] ?? '').trim()
  }
  const dSec = sectionBody(text, 'Decisions（append-only，最新在上）')
  if (dSec) out.decisions = (dSec.match(/^- (?:19|20)\d{2}-/gm) || []).length
  return out
}
function parseTopics(text: string): ParsedTopic[] {
  const topics: ParsedTopic[] = []
  let cur: ParsedTopic | null = null
  let inMust = false
  for (const raw of text.split(/\r?\n/)) {
    const h = /^##\s+T(\d+)\s*[:：]\s*(.+?)\s*$/.exec(raw)
    if (h) {
      cur = { id: `T${h[1] ?? ''}`, name: h[2] ?? '', questions: 0 }
      topics.push(cur)
      inMust = false
      continue;
    }
    if (!cur) continue
    if (/^-\s+must_answer\s*[:：]\s*$/.test(raw)) {
      inMust = true
      continue;
    }
    if (inMust) {
      if (/^\s{2,}-\s+/.test(raw)) {
        cur.questions++
        continue;
      }
      inMust = false
    }
  }
  return topics
}
export function parseEvidenceDir(dir: string): EvidenceDirProjection {
  if (!existsSync(dir)) return { missing: true, files: [] }
  let names: string[] = []
  try {
    names = readdirSync(dir).filter(f => f.endsWith('.md')).sort()
  } catch {
    return { missing: true, files: [] }
  }
  return {
    missing: false,
    files: names.map((f): ParsedEvidenceFile => {
      const rec: ParsedEvidenceFile = { file: f, ok: false, ungraded: false, quality: null, supports: null, supportsList: [], sourceUrl: null, retrievedAt: null, sourceTier: null, publisher: null }
      try {
        const raw = readFileSync(join(dir, f), 'utf8')
        if (!isGapCardText(raw)) {
          const meta = parseEvidenceMeta(f, raw)
          if (meta && meta.sourceUrl && meta.retrievedAt && meta.quality !== 'unknown' && meta.foundBy && meta.supports.length > 0) {
            Object.assign(rec, {
              ok: true,
              quality: meta.quality,
              supports: meta.supports.join(', '),
              supportsList: meta.supports,
              sourceUrl: meta.sourceUrl,
              retrievedAt: meta.retrievedAt,
              sourceTier: meta.sourceTier === 'unknown' ? null : meta.sourceTier,
              publisher: meta.publisher,
            })
            rec.ungraded = meta.sourceTier === 'unknown' || meta.publisher === null
          }
        }
      } catch {
      }
      return rec
    }),
  }
}
function parseLeads(text: string): ParsedLead[] {
  const leads: ParsedLead[] = []
  let cur: ParsedLead | null = null
  for (const raw of text.split(/\r?\n/)) {
    const h = /^##\s+方向\s*[:：]\s*(.+?)\s*$/.exec(raw)
    if (h) {
      cur = { direction: h[1] ?? '', status: null, excludedReason: null, grades: [] }
      leads.push(cur)
      continue;
    }
    if (!cur) continue
    const st = /^-\s+状态\s*[:：]\s*(.+)$/.exec(raw)
    if (st) {
      const v = (st[1] ?? '').trim()
      if (v.startsWith('建议挖深')) cur.status = 'dig'
      else if (v.startsWith('已排除')) {
        cur.status = 'excluded'
        const r = /已排除（(.+?)）/.exec(v)
        cur.excludedReason = r ? (r[1] ?? '') : v
      }
      continue
    }
    if (/^-\s+支持来源\s*[:：]/.test(raw)) {
      for (const g of raw.matchAll(/（([ABCD])）/g)) { if (g[1] !== undefined) cur.grades.push(g[1]) }
    }
  }
  return leads
}
function parseFindings(text: string): ParsedFinding[] {
  const findings: ParsedFinding[] = []
  let cur: ParsedFinding | null = null
  for (const raw of text.split(/\r?\n/)) {
    const h = /^##\s+F(\d+)\s*[:：]\s*(.+?)\s*$/.exec(raw)
    if (h) {
      cur = { id: `F${h[1] ?? ''}`, conclusion: h[2] ?? '', gap: null, evidence: [] }
      findings.push(cur)
      continue;
    }
    if (!cur) continue
    const g = /^-\s+gap\s*[:：]\s*(\w+)\s*$/.exec(raw)
    if (g) {
      cur.gap = g[1] ?? null
      continue;
    }
    if (/^-\s+支撑证据\s*[:：]/.test(raw)) {
      cur.evidence = [...raw.matchAll(/evidence\/[\w.-]+\.md/g)].map(m => m[0])
    }
  }
  return findings
}
export function parseReview(text: string): ParsedReview | null {
  const readiness = terminalReadiness(text)
  if (readiness === null) return null
  const count = (re: RegExp) => (text.match(re) || []).length
  return {
    readiness,
    critical: count(/^- C\d+:/gm),
    major: count(/^- M\d+:/gm),
    minor: count(/^- m\d+:/gm),
  }
}
function tailJournal(text: string, n = 15): string[] {
  return text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .slice(-n)
}
function supportsTopicsOf(e: ParsedEvidenceFile): readonly string[] {
  if (e.supportsList !== undefined && e.supportsList.length > 0) return e.supportsList
  if (e.supports === null || e.supports.trim() === '') return []
  const inner = e.supports.trim().replace(/^\[|\]$/g, '')
  return inner.split(/[,，]/).map(item => item.trim()).filter(Boolean)
}
export function topicEvidenceMatrix(topics: readonly ParsedTopic[], evidence: readonly ParsedEvidenceFile[]) {
  const valid = evidence.filter(e => e.ok)
  return topics.map((t) => {
    const ev = valid.filter(e => supportsTopicsOf(e).includes(t.id))
    const dist = { A: 0, B: 0, C: 0, D: 0 }
    for (const e of ev) {
      if (e.quality === null) continue
      if (isQualityGrade(e.quality)) dist[e.quality]++
    }
    return { topic: t.id, name: t.name, questions: t.questions, count: ev.length, dist }
  })
}
/** 证据质量等级键（A–D；仅认自有键，防原型键污染，BUG-1131）。 */
function isQualityGrade(value: string): value is 'A' | 'B' | 'C' | 'D' {
  const dist = { A: 0, B: 0, C: 0, D: 0 }
  return Object.hasOwn(dist, value)
}
export function gapStats(findings: readonly ParsedFinding[]) {
  const s = { supported: 0, needs_search: 0, contradicted: 0, insufficient: 0 }
  for (const f of findings) {
    if (f.gap === null) continue
    if (isGapKey(f.gap)) s[f.gap]++
  }
  return s
}
/** gap 四态键（仅认自有键，防原型键污染，BUG-1131）。 */
function isGapKey(value: string): value is 'supported' | 'needs_search' | 'contradicted' | 'insufficient' {
  const s = { supported: 0, needs_search: 0, contradicted: 0, insufficient: 0 }
  return Object.hasOwn(s, value)
}
export function listScenes(roots: readonly SceneRoot[] = SCENE_ROOTS): Scene[] {
  const scenes: Scene[] = []
  for (const root of roots) {
    try {
      for (const d of readdirSync(root.dir)) {
        try {
          if (root.kind === 'drt' && !d.startsWith('drt_')) continue
          const p = join(root.dir, d)
          if (!statSync(p).isDirectory()) continue
          scenes.push({ dir: p, slug: d, kind: root.kind, label: root.label, mtimeMs: statSync(p).mtimeMs })
        } catch {
        }
      }
    } catch {
    }
  }
  return scenes.sort((a, b) => b.mtimeMs - a.mtimeMs)
}
export function isArchivedScene(scene: { label?: unknown } | null | undefined): boolean {
  const label = scene?.label
  return typeof label === 'string' && label.includes('归档')
}
export function isParkedScene(scene: { label?: unknown } | null | undefined): boolean {
  const label = scene?.label
  return typeof label === 'string' && label.includes('停放')
}
export function sceneState(dir: string): SceneState {
  const has = (f: string): boolean => {
    try {
      statSync(join(dir, f))
      return true
    } catch {
      return false
    }
  }
  let ev = false
  try {
    ev = readdirSync(join(dir, 'evidence')).some(f => f.endsWith('.md'))
  } catch {
  }
  let fin = has('final.md')
  if (!fin) {
    try {
      fin = hasFinalVersion(join(dir, 'final'))
    } catch {
    }
  }
  const steps: Array<[string, boolean]> = [
    ['question', has('question.md')],
    ['team', has('question.md')],
    ['leads', has('leads.md')],
    ['evidence', ev],
    ['findings', has('findings.md')],
    ['review', has('review.md') || has('review-critic.md')],
    ['final', fin],
  ]
  let last = -1
  steps.forEach(([, v], i) => {
    if (v) last = i
  });
  const lastStep = last >= 0 ? steps[last] : undefined
  return { lastStep: lastStep === undefined ? null : lastStep[0], done: steps.filter(([, v]) => v).length }
}
export function deriveStep(model: RunModel) {
  return deriveSteps({
    question: model.question ? 'present' : 'absent',
    team: model.question ? 'present' : 'absent',
    leads: model.leads.length > 0 ? 'present' : 'absent',
    evidence: model.stats.evidence,
    findings: model.findings.length > 0 ? 'present' : 'absent',
    review: model.review ? 'present' : 'absent',
    final: model.final ? 'present' : 'absent',
  }, undefined, { delivered: model.delivered })
}
export function detectHitlWait(
  sessionsRoot: string = SESSIONS_ROOT,
  { maxAgeMs = 12 * 3600 * 1000, groupMarker = 'research-workspace' }: { maxAgeMs?: number, groupMarker?: string | null } = {},
): WaitingHitl[] {
  const waiting: WaitingHitl[] = []
  const cutoff = Date.now() - maxAgeMs
  let groups: string[] = []
  try { groups = readdirSync(sessionsRoot) } catch { return waiting }
  for (const g of groups) {
    if (groupMarker !== null && !g.includes(groupMarker)) continue
    const gdir = join(sessionsRoot, g)
    let sessions: string[] = []
    try { sessions = readdirSync(gdir) } catch { continue }
    for (const s of sessions) {
      const logFile = resolveSessionLog(join(gdir, s))
      if (!logFile) continue
      try {
        if (statSync(logFile).mtimeMs < cutoff) continue
        const { readable, events } = readSessionEvents(logFile)
        if (!readable) continue
        const state = foldHitlPending(events)
        if (!state.pending) continue
        const since = normalizeEventTime(state.since)
        waiting.push({ session: s.replace(/^session-/, '').slice(0, 8), group: g, since })
      } catch {
      }
    }
  }
  return waiting.sort((a, b) => b.since.localeCompare(a.since))
}
function normalizeEventTime(time: unknown): string {
  if (typeof time === 'number' && Number.isFinite(time)) return new Date(time).toISOString()
  if (typeof time === 'string') {
    const date = new Date(time)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return '未知时间'
}
/** web GUI 基址（deep-link）：从 boot-run tee 的 web 日志抓**最后一条**横幅 URL（避免旧 token，BUG-1131）；缺席返回 null */
export function readGuiBase(webLog: string = WEB_LOG): string | null {
  try {
    const matches = [...readFileSync(webLog, 'utf8').matchAll(/dsh web: (https?:\/\/\S+)/g)]
    return matches.at(-1)?.[1] ?? null
  } catch {
    return null
  }
}
export function buildModel(runDir: string): RunModel {
  const model: RunModel = {
    runDir,
    slug: basename(runDir),
    generatedAt: new Date().toISOString(),
    missing: [],
    question: null,
    topics: [],
    evidence: [],
    leads: [],
    findings: [],
    review: null,
    final: null,
    delivered: false,
    journal: [],
    stats: { evidence: 0, drafts: 0, lastModified: null },
  }
  const read = (f: string): string | null => {
    try {
      return readFileSync(join(runDir, f), 'utf8')
    } catch {
      model.missing.push(f)
      return null
    }
  }
  const q = read('question.md')
  model.question = q ? parseQuestion(q) : null
  const t = read('topics.md')
  model.topics = t ? parseTopics(t) : []
  const ev = parseEvidenceDir(join(runDir, 'evidence'))
  if (ev.missing) model.missing.push('evidence/')
  model.evidence = ev.files
  const l = read('leads.md')
  model.leads = l ? parseLeads(l) : []
  const f = read('findings.md')
  model.findings = f ? parseFindings(f) : []
  let rText: string | null = null
  for (const rf of ['review.md', 'review-critic.md']) {
    try {
      rText = readFileSync(join(runDir, rf), 'utf8')
      break;
    } catch {
    }
  }
  if (rText === null) model.missing.push('review.md')
  model.review = rText ? parseReview(rText) : null
  try {
    const versions = readdirSync(join(runDir, 'final'))
    const latest = latestRunVersion(versions)
    if (latest > 0) model.final = { file: `final/v${latest}.md`, versioned: true }
  } catch {
  }
  if (!model.final) {
    try {
      statSync(join(runDir, 'final.md'))
      model.final = { file: 'final.md', versioned: false }
    } catch {
    }
  }
  const receiptRaw = read('delivered.json')
  if (receiptRaw !== null) {
    try {
      if (decodeDeliveredReceipt(JSON.parse(receiptRaw)).ok) model.delivered = true
    } catch {
    }
  } else {
    const acc = read('acceptance.md')
    if (acc !== null && acc.trim() !== '') model.delivered = true
  }
  const j = read('journal.md')
  model.journal = j ? tailJournal(j) : []
  model.stats.evidence = model.evidence.filter(e => e.ok).length
  try {
    model.stats.drafts = readdirSync(join(runDir, 'drafts')).length
  } catch {
  }
  let last = 0
  try {
    for (const name of readdirSync(runDir)) {
      try {
        const st = statSync(join(runDir, name))
        if (st.isFile()) last = Math.max(last, st.mtimeMs)
      } catch {
      }
    }
  } catch {
  }
  if (last) model.stats.lastModified = new Date(last).toISOString()
  return model
}
