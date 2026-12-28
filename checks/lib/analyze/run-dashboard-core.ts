// run-dashboard-core.ts — M2 run 只读观察面的解析/场景/模型管线（全 fail-soft；tests 消费的
// 纯函数面；HTML 渲染 = run-dashboard-html.ts，2026-10-28 拆出）。从 probes/analyze/run-dashboard.ts 下沉（2026-10-13 结构重构——
// 同 node-gate-core / schema-scan-core 形态：CLI 壳（参数/watch 循环/写盘）住 probes/analyze/run-dashboard.ts。
//
// 原则（RFC 定死，勿破）：
//   1. 投影不是真相——只读解析 run 文件，不写 run 目录，不缓存派生状态；
//   2. 被动观察——不构成第三个交互点，不从观察面向角色发指令；
//   3. keyless——纯 fs + node:zlib（zstd 会话日志解压，HITL 等待检测用），无模型/网络/子进程；
//   4. fail-soft——缺失/畸形文件显示"未开始 / 无法解析"并继续渲染其余部分。
// 出处：RFC notes/archived/feature/2026-09-24-m2-run-dashboard.md + debug-dashboard-plus（同目录）。
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, basename } from 'node:path'
import { resolveSessionLog, readSessionEvents } from '../shared/session-log.ts'
import { hasFinalVersion } from '../shared/final-version.ts'
import { deriveSteps, latestRunVersion } from '../../../packages/deep-research-pack/src/lib/run/run-client.ts'
import { decodeDeliveredReceipt } from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
import { isGapCardText, parseEvidenceMeta } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { foldHitlPending } from '../../../packages/deep-research-pack/src/lib/events/hitl-fold.ts'
import { terminalReadiness } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'

/** 多 run 场根（debug-dashboard-plus）：drt 正规场 + ad-hoc 场（无契约，标注呈现不隐藏） */
const WORKSPACE = process.env.DSH_RUN_WORKSPACE || process.env.DEEP_RESEARCH_WORKSPACE || 'research-workspace'
const SCENE_ROOTS: readonly SceneRoot[] = [
  { dir: WORKSPACE, kind: 'drt', label: 'drt' },
  // 归档/停放场（D28：位置=操作桶，不是状态）：仍进多 run 总表（历史不丢）；
  // label 区分桶，避免与根场混淆。
  { dir: `${WORKSPACE}/archive`, kind: 'drt', label: 'drt·归档' },
  { dir: `${WORKSPACE}/_abandoned`, kind: 'drt', label: 'drt·停放' },
  { dir: 'runtime/harness-home/runs', kind: 'ad-hoc', label: 'ad-hoc·无契约' },
]
/** lead 会话日志根（HITL 等待检测；选择器按 v4/v3 canonical 代际挑选一个物理日志）。 */
const SESSIONS_ROOT = 'runtime/harness-home/sessions'
/** web 日志（boot-run tee 的横幅，含 token URL——deep-link 用；缺席即不链） */
const WEB_LOG = 'runtime/smoke-workspace/web.log'

// ── 纯解析函数（测试面；全部对畸形输入 fail-soft，永不 throw）──────────────────

/** question.md 的解析结果（缺节 = null）。 */
export interface ParsedQuestion {
  question: string | null
  purpose: string | null
  profile: string | null
  depth: string | null
  decisions: number
}

/** topics.md 的一条（`must_answer` 列表条数）。 */
export interface ParsedTopic {
  id: string
  name: string
  questions: number
}

/** leads.md 的一条（status = dig/excluded；未判定 = null）。 */
export interface ParsedLead {
  direction: string
  status: 'dig' | 'excluded' | null
  excludedReason: string | null
  grades: string[]
}

/** findings.md 的一条（gap = 四态之一或 null；evidence = evidence/xx.md 引用）。 */
export interface ParsedFinding {
  id: string
  conclusion: string
  gap: string | null
  evidence: string[]
}

/** evidence/*.md 的一条（ok = 硬五字段齐且非缺口卡；ungraded = 软二字段缺；supportsList 承载多 topic）。 */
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

/** evidence/ 目录投影（missing = 目录缺席/不可读，files = 空数组）。 */
export interface EvidenceDirProjection {
  missing: boolean
  files: ParsedEvidenceFile[]
}

/** review.md 的终局判定投影（readiness 取终局判定）。 */
export interface ParsedReview {
  readiness: string
  critical: number
  major: number
  minor: number
}

/** 多 run 场根（drt / ad-hoc）。 */
export interface SceneRoot {
  dir: string
  kind: 'drt' | 'ad-hoc'
  label: string
}

/** 扫描出的一个 run 场（slug = 目录名；mtimeMs = 目录 mtime）。 */
export interface Scene {
  dir: string
  slug: string
  kind: string
  label: string
  mtimeMs: number
}

/** 场内进度速览（stat-only）。 */
export interface SceneState {
  lastStep: string | null
  done: number
}

/** HITL 等待中的一个会话。 */
export interface WaitingHitl {
  session: string
  group: string
  since: string
}

/** 驾驶舱汇总模型（run 目录 → 一个可渲染对象；fail-soft）。 */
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

// frontmatter 拆分正本 = lib/frontmatter.mjs（2026-10-16 收敛，两 core 曾各持逐字副本）

/** 取 `## <title>` 节正文（到下一个 ## 为止）；不存在返回 null */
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

/** question.md → { question, purpose, profile, depth, decisions }（缺节为 null）。
 *  双形态容纳（debug-dashboard-plus）：模板契约节名 + ad-hoc 场的变体节名/表格行。 */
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

/** topics.md → [{ id, name, questions }]（must_answer 问题列表条数） */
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

/** evidence/ 目录 → [{ file, ok, ungraded, quality, supports, sourceUrl, retrievedAt, sourceTier, publisher }]
 * （无 frontmatter 不算证据）*/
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
          // 有效证据谓词（单源复用 pack evidence-matrix.ts）：
          // 硬五字段全齐且非缺口卡才有效；软二字段（source_tier/publisher）缺失不否决——标 ungraded。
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
        /* 畸形文件 → ok: false，继续 */
      }
      return rec
    }),
  }
}

/** leads.md → [{ direction, status: 'dig'|'excluded', excludedReason, grades }] */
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

/** findings.md → [{ id, conclusion, gap, evidence: [evidence/xx.md] }] */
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

/** review.md → { readiness, critical, major, minor }；无判定行返回 null。
 *  readiness 取**终局判定**：规则收在 pack lib `review-readiness.terminalReadiness`（只认**行首**
 *  判定行、取最后一条）。2026-10-11 实测修正：旧的未锚行首末位匹配会把 review.md 文末附录按
 *  critic skill 契约保留的首轮 `readiness: FAIL`（轮次血统）读成终局，把已交付 run 报成 FAIL。 */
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

/** journal.md 尾部 n 条（非空行） */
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

/** topic × evidence 矩阵：每 topic 证据数与 A–D 分布（支持单 topic 与 `[T1, T2]` 多 topic 卡）。 */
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

/** gap 四态统计 */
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

// ── debug-dashboard-plus 新增纯函数（测试面）──────────────────────────────────

/** 多 run 场扫描：全部场按 mtime 降序。drt 场只认 drt_*（桥接 symlink 经 statSync 跟随亦算）；
 *  ad-hoc 场全收（标注"无契约"呈现，不隐藏）。根缺席 → 该场为空（fail-soft）。 */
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
          /* 单条目 stat 失败跳过 */
        }
      }
    } catch {
      /* 根不存在/不可读 → 该场空 */
    }
  }
  return scenes.sort((a, b) => b.mtimeMs - a.mtimeMs)
}

/** 场是否归档场（--latest stdout 归档标注的判据正本：哪个 label 算归档住 core，CLI 壳
 *  只问本函数不重复持知识）。label 缺席/无场 → false（不标注，不猜）。 */
export function isArchivedScene(scene: { label?: unknown } | null | undefined): boolean {
  const label = scene?.label
  return typeof label === 'string' && label.includes('归档')
}

/** 场是否停放场（D28：_abandoned = 操作桶，不是“未交付”状态证明）。 */
export function isParkedScene(scene: { label?: unknown } | null | undefined): boolean {
  const label = scene?.label
  return typeof label === 'string' && label.includes('停放')
}

/** 场内进度速览（stat-only，不解析内容）：走到哪一步 / 完成几件。
 *  final 双命名容纳：final/v*.md（契约）或 final.md（ad-hoc 化石命名）；review 同理。 */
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
    /* evidence/ 缺席 */
  }
  let fin = has('final.md')
  if (!fin) {
    try {
      fin = hasFinalVersion(join(dir, 'final'))
    } catch {
      /* final/ 缺席 */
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

/** 流程步骤条（纯文件事实，零发明）：done ✓ / 当前 ● / 待办 ○。当前步 = 最后一个有内容的步。
 *  步序正本 = m2-run-mechanics「运行流程总览」：立项（question+topics 一体）→ 组队 → 侦察 →
 *  挖掘 → 综合 → 审查 → 交付；组队无独立文件，在场性随立项（cursor 停靠语义，与 run-fold 同）。 */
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

/** HITL 等待检测：会话日志选择与状态折算分别复用 shared modules；扫描范围（**只扫 run 工作区组**，
 * 见循环内注释）与最近时间策略由 dashboard owner 保持。损坏的 canonical 日志不降级到旧代。
 * @param {string} [sessionsRoot]
 * @param {{ maxAgeMs?: number, groupMarker?: string | null }} [opts] 组名必须含该子串；传 `null` 表示不筛（测试与特殊场景用）。 */
export function detectHitlWait(
  sessionsRoot: string = SESSIONS_ROOT,
  { maxAgeMs = 12 * 3600 * 1000, groupMarker = 'research-workspace' }: { maxAgeMs?: number, groupMarker?: string | null } = {},
): WaitingHitl[] {
  const waiting: WaitingHitl[] = []
  const cutoff = Date.now() - maxAgeMs
  let groups: string[] = []
  try { groups = readdirSync(sessionsRoot) } catch { return waiting }
  for (const g of groups) {
    // 只扫 **run 工作区** 的会话组：dashboard 是 run 投影，冒烟/开发工作区的会话不是 run。
    // 2026-10-11 实测：冒烟会话里遗留的挂起问被报成「⏳ 等你拍板（HITL）」，与盘侧 run-state
    // 谓词（RUN-SETTLED）不一致——两处观察面就同一问题给出相反答案，正是本仓要避免的形态。
    // 组名 = cwd 的 slug，故 run 工作区的判据与 watch-run 同款（`includes('research-workspace')`）。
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
        /* 无日志/解压失败/畸形 → 跳过 */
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

// ── 汇总模型 ─────────────────────────────────────────────────────────────────

/** 汇总模型：run 目录 → 一个可渲染对象（fail-soft，永不 throw）。
 *  final：final/v*.md（契约，取最大版号）或 final.md（ad-hoc 化石命名）→ { file, versioned }；
 *  review：review.md 或 review-critic.md（ad-hoc 化石命名）双命名容纳。 */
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
      /* 下一个命名 */
    }
  }
  if (rText === null) model.missing.push('review.md')
  model.review = rText ? parseReview(rText) : null
  try {
    const versions = readdirSync(join(runDir, 'final'))
    const latest = latestRunVersion(versions)
    if (latest > 0) model.final = { file: `final/v${latest}.md`, versioned: true }
  } catch {
    /* final/ 缺席 → 试 final.md */
  }
  if (!model.final) {
    try {
      statSync(join(runDir, 'final.md'))
      model.final = { file: 'final.md', versioned: false }
    } catch {
      /* 未交付 */
    }
  }
  const receiptRaw = read('delivered.json')
  if (receiptRaw !== null) {
    try {
      if (decodeDeliveredReceipt(JSON.parse(receiptRaw)).ok) model.delivered = true
    } catch {
      /* 畸形回执不算已交付 */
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
    /* drafts/ 可缺席 */
  }
  let last = 0
  try {
    for (const name of readdirSync(runDir)) {
      try {
        const st = statSync(join(runDir, name))
        if (st.isFile()) last = Math.max(last, st.mtimeMs)
      } catch {
        /* 单文件 stat 失败忽略 */
      }
    }
  } catch {
    /* 目录本身不可读：留 null */
  }
  if (last) model.stats.lastModified = new Date(last).toISOString()
  return model
}
