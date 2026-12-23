// findings-core.ts — findings/topics 结构化字段的解析与契约（BUG-252…266 / 277 / 279；keyless 纯逻辑）。
//
// 模板声明的字段此前只有形状/非空检查；本模块把两族判据收成同一份：
//   findings：gap 四态；lens_gaps 按块（不是全文正则）；支撑证据存在性（与 lens 无关）；
//             重复 F#；lens/lens_gaps 必须是真实 lens id；supports 必须指向存在的 T#。
//   topics：  重复 T#；must_answer 2–5；depends_on 图（未知/自依赖/环）；lenses 真实 id。
// scope_role 的四值闭集（SCOPE_ROLES）也在此，供 node-gate 的覆盖门使用。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { splitFrontmatter } from '../shared/frontmatter.ts'
import { stripBom } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { isEvidenceCardName } from '../../../packages/deep-research-pack/src/lib/run/artifact-content.ts'
import { isGapCardText } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'

export const GAP_STATES = Object.freeze(['supported', 'needs_search', 'contradicted', 'insufficient'])
export const SCOPE_ROLES = Object.freeze(['primary', 'synthesis', 'comparison', 'supporting'])
/** 真实 lens id（正本 = content/lenses/*.md 的 `id:`；template-contract 对账）。 */
export const LENS_IDS = Object.freeze(['academic', 'adversarial', 'historical', 'official', 'practitioner', 'quant', 'regulatory', 'structural'])
export const MUST_ANSWER_MIN = 2
export const MUST_ANSWER_MAX = 5

interface TopicState {
  id: string
  role: string
  lenses: string[]
  dependsOn: string[]
  mustAnswer: string[]
}

interface FindingsBlock {
  id: string
  evidence: string[]
  lenses: string[]
  lensGaps: string[]
  lensGapsRaw: string
  hasLensGapsLine: boolean
  gap: string
}

/** `lenses` 行读取结果：matched = 看起来是 lens 行；ok = 可解析。 */
export interface LensDeclaration {
  matched: boolean
  ok: boolean
  ids: string[]
}

/** 未知标量 → 文本：字符串原样，数字/布尔显式转换，其余 JSON 序列化（不用 Object 默认字符串化）。 */
const scalarTextOf = (value: unknown): string => {
  if (typeof value === 'string') return value
  if (value === undefined || value === null) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

const scalarOf = (value: unknown) => scalarTextOf(value).trim().replace(/^['"]|['"]$/g, '')

/** `[a, b]` / `a, b` / `无` / `[]` → 字符串数组（`无` 与空列表都归一为空数组；剥反引号与加粗与 splitListItems 同口径）。 */
export function listOf(raw: unknown): string[] {
  const value = scalarOf(raw)
  if (value === '' || value === '无' || value === '[]') return []
  return splitListItems(value.replace(/^\[|\]$/g, '')).map(x => scalarOf(x)).filter(Boolean)
}

const isTopField = (line: string) => /^\s*-\s*[A-Za-z_\u4e00-\u9fff]+\s*[:：]/.test(line)

/** 列表值切分（lens / 内联 must_answer 共用）：半角/全角逗号与顿号；去反引号/强调与空项。 */
const splitListItems = (raw: unknown): string[] => scalarTextOf(raw)
  .split(/[,，、]/)
  .map(item => item.replace(/`/g, '').replace(/\*\*/g, '').trim())
  .filter(Boolean)

/**
 * `lenses` 行文法（**唯一正本**，BUG-428）：
 *   - bullet 等价书写 `-` / `*` / `+`（CommonMark 同一语义）；
 *   - 键大小写不敏感（`LENSES`）；
 *   - 括号形态必须成对：`[a, b` 读不出（不猜），`[]` 是合法的零 lens；
 *   - 无括号的 `- lenses:` 空值 = 读不出（旧 `lensScanOf` 语义）。
 * `lensScanOf`（文件级扫描）与 `parseTopicsReport`（topic 级归属）都只调本函数。
 * @returns {{ matched: boolean, ok: boolean, ids: string[] }} matched = 看起来是 lens 行；ok = 可解析。
 */
export function lensDeclarationOf(line: unknown): LensDeclaration {
  const match = /^\s*[-*+]\s*lenses\s*[:：]\s*(.*)$/i.exec(scalarTextOf(line))
  if (match === null) return { matched: false, ok: false, ids: [] }
  const raw = (match[1] ?? '').trim()
  if (raw.startsWith('[') || raw.endsWith(']')) {
    const inner = /^\[(.*)\]$/.exec(raw)
    if (inner === null) return { matched: true, ok: false, ids: [] }
    return { matched: true, ok: true, ids: [...new Set(splitListItems(inner[1] ?? ''))] }
  }
  const ids = [...new Set(splitListItems(raw))]
  return { matched: true, ok: ids.length > 0, ids }
}

/**
 * `depends_on` 值文法（BUG-429）：剥括注/强调后按逗号与空白切；`无`/`none`/`—` = 空依赖。
 * 真实 run 里括注很常见（`T1（实体集合）`、`无（下游以此为准）`）——把注记当 id 会造出
 * 「topic 不存在」的假悬空，诊断指向错误方向。
 * @param {unknown} raw - `- depends_on:` 之后的值。
 * @returns {string[]} topic id 列表（已去重）。
 */
export function dependsOnValueOf(raw: unknown): string[] {
  const stripped = scalarTextOf(raw)
    .replace(/[（(][^）)]*[）)]/g, ' ')
    .replace(/[`*]/g, ' ')
  const items = stripped.split(/[,，、;；\s]+/).map(item => item.trim()).filter(Boolean)
  const ids = items.filter(item => !/^(无|none|n\/a|—|–|-)$/i.test(item))
  return [...new Set(ids)]
}

/** topics.md → { topics: Map<T#, {role,lenses,dependsOn,mustAnswer}>, duplicates, issues }。 */
export function parseTopicsReport(text: string) {
  const topics = new Map<string, TopicState>()
  const duplicates: string[] = []
  let cur: TopicState | null = null
  let inMustAnswer = false
  /** lenses 行读不出（坏括号/空值）的原文行——与 lensScanOf.unparsable 同一判据。 */
  const lensUnparsable: string[] = []
  // BUG-892：围栏里的 `## T1` 不是 topic 节。
  for (const line of maskMarkdownLines(stripBom(text))) {
    const h = /^##\s+(T\d+)\b/.exec(line)
    if (h !== null) {
      const topicId = h[1] ?? ''
      cur = { id: topicId, role: '', lenses: [], dependsOn: [], mustAnswer: [] }
      if (topics.has(topicId)) duplicates.push(topicId)
      else topics.set(topicId, cur)
      inMustAnswer = false
      continue
    }
    if (/^##\s+/.test(line)) { cur = null; continue }
    if (cur === null) continue
    const must = /^\s*[-*+]\s*must_answer\s*[:：]\s*(.*)$/i.exec(line)
    if (must !== null) {
      inMustAnswer = true
      cur.mustAnswer = listOf(must[1] ?? '')
      continue
    }
    if (inMustAnswer && isTopField(line)) inMustAnswer = false
    if (inMustAnswer && /^\s{2,}-\s+(.+)$/.test(line)) {
      cur.mustAnswer.push(scalarOf(line.replace(/^\s{2,}-\s+/, '')))
      continue
    }
    const role = /^\s*[-*+]\s*scope_role\s*[:：]\s*(\S+)/i.exec(line)
    if (role !== null) cur.role = scalarOf(role[1] ?? '')
    // lenses 行文法与 lensScanOf 同源（BUG-428）：坏括号行交出来，不静默当合法。
    const lens = lensDeclarationOf(line)
    if (lens.matched) {
      if (lens.ok) cur.lenses = lens.ids
      else lensUnparsable.push(line.trim())
    }
    const deps = /^\s*[-*+]\s*depends_on\s*[:：]\s*(.*)$/i.exec(line)
    if (deps !== null) cur.dependsOn = dependsOnValueOf(deps[1] ?? '')
  }
  const issues: string[] = []
  for (const dup of duplicates) issues.push(`topics.md 重复 T#：${dup}（后出现的节覆盖了前一个）`)
  const ids = new Set(topics.keys())
  for (const [id, topic] of topics) {
    if (topic.mustAnswer.length < MUST_ANSWER_MIN || topic.mustAnswer.length > MUST_ANSWER_MAX) {
      issues.push(`${id} 的 must_answer 数量 ${topic.mustAnswer.length} ∉ [${MUST_ANSWER_MIN}, ${MUST_ANSWER_MAX}]`)
    }
    // 覆盖门的前提是 role ∈ {primary, comparison}；缺 role 会让 requiredCount 变 0（空门）。
    // 防空语料：没声明 ≠ 无需覆盖（BUG-421）。
    if (topic.role === '') {
      issues.push(`${id} 缺 scope_role（合法 = ${SCOPE_ROLES.join('/')}；缺省不得当成「无需覆盖」）`)
    } else if (!SCOPE_ROLES.includes(topic.role)) {
      issues.push(`${id} 的 scope_role「${topic.role}」不在闭集（合法 = ${SCOPE_ROLES.join('/')}）`)
    }
    for (const lens of topic.lenses) {
      if (!LENS_IDS.includes(lens)) issues.push(`${id} 的 lenses「${lens}」不是真实 lens id（${LENS_IDS.join('/')}）`)
    }
    for (const dep of topic.dependsOn) {
      if (dep === id) issues.push(`${id} 的 depends_on 指向自身`)
      else if (!ids.has(dep)) issues.push(`${id} 的 depends_on「${dep}」不存在`)
    }
  }
  // 环检测（三色 DFS；未知依赖已在上面报，不参与递归）
  const color = new Map<string, number>()
  const visit = (id: string, stack: string[]) => {
    color.set(id, 1)
    for (const dep of topics.get(id)?.dependsOn ?? []) {
      if (!topics.has(dep)) continue
      if (color.get(dep) === 1) issues.push(`topics depends_on 成环：${[...stack, dep].join(' → ')}`)
      else if (!color.has(dep)) visit(dep, [...stack, dep])
    }
    color.set(id, 2)
  }
  for (const rawLine of lensUnparsable) issues.push(`topics.md 无法解析 lenses 行：${rawLine}`)
  for (const id of ids) if (!color.has(id)) visit(id, [id])
  return { topics, duplicates, issues, lensUnparsable }
}

/** 兼容包装：topics.md → Map<T#, {role,lenses,dependsOn,mustAnswer}>。 */
export function parseTopicsOf(text: string): Map<string, TopicState> {
  return parseTopicsReport(text).topics
}

/** findings.md → 每个 F# 的块对象（保留 lens_gaps 行是否存在/原文）。 */
export function parseFindingsOf(text: string): FindingsBlock[] {
  const findings: FindingsBlock[] = []
  let cur: FindingsBlock | null = null
  // BUG-892：围栏里的 `## F1` 不是 finding 块。
  for (const line of maskMarkdownLines(stripBom(text))) {
    const h = /^##\s*F(\d+)\s*[:：]/.exec(line)
    if (h !== null) {
      cur = { id: `F${String(Number(h[1] ?? '0'))}`, evidence: [], lenses: [], lensGaps: [], lensGapsRaw: '', hasLensGapsLine: false, gap: '' }
      findings.push(cur)
      continue
    }
    if (/^##\s+/.test(line)) { cur = null; continue }
    if (cur === null) continue
    const ev = /^\s*-\s*支撑证据\s*[:：]\s*(.+)$/m.exec(line)
    if (ev !== null) {
      // BUG-1064：支持 Unicode 与大小写 .MD 证据卡引用；BUG-1188：多行支撑证据累加去重。
      const refs = [...(ev[1] ?? '').matchAll(/evidence\/[^\s,，;；)）\]】"'`]+\.md/gi)]
        .map(m => m[0])
        .filter(ref => isEvidenceCardName(ref.slice('evidence/'.length)))
      for (const ref of refs) {
        if (!cur.evidence.includes(ref)) cur.evidence.push(ref)
      }
    }
    const lenses = /^\s*-\s*lenses\s*[:：]\s*(.*)$/m.exec(line)
    if (lenses !== null) cur.lenses = listOf(lenses[1] ?? '')
    const gaps = /^\s*-\s*lens_gaps\s*[:：]\s*(.*)$/m.exec(line)
    if (gaps !== null) { cur.hasLensGapsLine = true; cur.lensGapsRaw = scalarOf(gaps[1]); cur.lensGaps = listOf(gaps[1] ?? '') }
    const gap = /^\s*-\s*gap\s*[:：]\s*(\S+)/m.exec(line)
    if (gap !== null) cur.gap = scalarOf(gap[1] ?? '')
  }
  return findings
}

const setOf = (arr: string[]) => new Set(arr)
const sameSet = (a: Set<string>, b: Set<string>) => a.size === b.size && [...a].every(x => b.has(x))

/**
 * findings 契约问题（空数组 = 绿）；findings.md 缺席返回 null（N/A，由调用方标注）。
 * @returns {string[]|null}
 */
export function findingsContractIssues(bundleDir: string): string[] | null {
  const findingsPath = join(bundleDir, 'findings.md')
  if (!existsSync(findingsPath)) return null
  const text = readFileSync(findingsPath, 'utf8')
  const topicsPath = join(bundleDir, 'topics.md')
  const topics = existsSync(topicsPath) ? parseTopicsReport(readFileSync(topicsPath, 'utf8')).topics : new Map<string, TopicState>()
  const allLenses = new Set([...topics.values()].flatMap(t => t.lenses))
  const issues: string[] = []
  const blocks = parseFindingsOf(text)
  if (blocks.length === 0) {
    if (/^##\s*F\d+\b/m.test(text) && !/^##\s*F\d+\s*[:：]/m.test(text)) {
      issues.push('findings.md 的 F# 标题缺冒号——用 `## F1：结论`（模板形态；无冒号的标题不构成块）')
    } else if (/^-\s*F\d+\s*[｜|]/m.test(text)) {
      issues.push('findings.md 用了一行式 F#——每个 finding 必须是一个 `## F1：结论` 块，字段逐行')
    } else {
      issues.push('findings.md 无 F# 块——防空语料（不得静默 0 条）')
    }
  }
  const seen = new Map<string, number>()
  for (const block of blocks) seen.set(block.id, (seen.get(block.id) ?? 0) + 1)
  for (const [id, count] of seen) if (count > 1) issues.push(`findings.md 重复 F#：${id} × ${count}（引用歧义）`)
  for (const block of blocks) {
    if (!GAP_STATES.includes(block.gap)) {
      issues.push(`${block.id} 的 gap「${block.gap || '（缺）'}」∉ {${GAP_STATES.join('/')}}（未知状态不得静默当 supported）`)
    }
    // supported 的定义就是「有证据支持」：零指针不得判 supported（BUG-422——旧实现只查
    // 「写了指针但文件不存在」，于是「结论无任何证据」与「有证据」同判）。
    if (block.gap === 'supported' && block.evidence.length === 0) {
      issues.push(`${block.id} 判 gap: supported 但没有任何支撑证据（supported 必须有 ≥1 条 \`- 支撑证据：\` 指针）`)
    }
    // 支撑证据存在性：与 lens 无关，所有 findings 都查（BUG-260）；BUG-1188：gap 卡不得支撑 supported。
    for (const rel of block.evidence) {
      const p = join(bundleDir, rel)
      if (!existsSync(p)) {
        issues.push(`${block.id} 的支撑证据 ${rel} 不存在`)
      } else if (block.gap === 'supported' && isGapCardText(readFileSync(p, 'utf8'))) {
        issues.push(`${block.id} 判 gap: supported 但支撑证据 ${rel} 是 gap 卡，不能充当有效支撑（BUG-1188）`)
      }
    }
    if (block.lenses.length > 0 && !block.hasLensGapsLine) {
      issues.push(`${block.id} 有 lenses 但缺 lens_gaps 行（必须显式写差集或「无」）`)
    }
    if (block.hasLensGapsLine && block.lensGapsRaw === '[]') {
      issues.push(`${block.id} 的 lens_gaps 是空列表——无缺口写「无」，有缺口写 id（空列表不可判）`)
    }
    for (const lens of [...block.lenses, ...block.lensGaps]) {
      if (!LENS_IDS.includes(lens)) issues.push(`${block.id} 的 lens「${lens}」不是真实 lens id`)
    }
    for (const lens of block.lensGaps) {
      if (allLenses.size > 0 && !allLenses.has(lens)) issues.push(`${block.id} 的 lens_gaps「${lens}」不在 topics.lenses 集合`)
    }
    // 差集对账：topics.lenses − 支撑证据的 lens（有 topics/evidence 才判）
    if (allLenses.size > 0 && block.evidence.length > 0) {
      const topicIds = new Set<string>()
      const evidenceLenses = new Set<string>()
      for (const rel of block.evidence) {
        const p = join(bundleDir, rel)
        if (!existsSync(p)) continue
        const { fm } = splitFrontmatter(readFileSync(p, 'utf8'))
        if (fm === null) continue
        for (const m of (fm.supports ?? '').matchAll(/T\d+/g)) {
          const topicId = m[0]
          topicIds.add(topicId)
          if (topics.size > 0 && !topics.has(topicId)) issues.push(`${block.id} 的支撑证据 ${rel} supports ${topicId} 不在 topics.md`)
        }
        const lens = scalarOf(fm.lens)
        if (lens !== '') evidenceLenses.add(lens)
      }
      const topicLenses = new Set([...topicIds].flatMap(id => topics.get(id)?.lenses ?? []))
      if (topicLenses.size > 0) {
        const expected = new Set([...topicLenses].filter(lens => !evidenceLenses.has(lens)))
        if (!sameSet(expected, setOf(block.lensGaps))) {
          issues.push(`${block.id} 的 lens_gaps 与 topics−evidence 差集不一致（期望 {${[...expected].sort().join('/') || '无'}}，实写 {${[...block.lensGaps].sort().join('/') || '无'}}）`)
        }
      }
    }
  }
  return issues
}

/** topics 结构契约（空数组 = 绿）；topics.md 缺席返回 null。 */
export function topicsContractIssues(bundleDir: string): string[] | null {
  const p = join(bundleDir, 'topics.md')
  if (!existsSync(p)) return null
  return parseTopicsReport(readFileSync(p, 'utf8')).issues
}
