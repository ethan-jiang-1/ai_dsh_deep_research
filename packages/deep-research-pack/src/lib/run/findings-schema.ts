/**
 * findings-schema.ts — `findings.md` 结构化 F# 块解析与校验纯核（零 `node:*`，shared 面）。
 *
 * 唯一事实源：供 `artifact-codec`（运行期写后纠偏 / `findings_commit_index`）与
 * `checks/lib/gates/findings-core.ts`（离线门禁）同源复用，消灭双解析器分叉。
 */
import { maskMarkdownLines } from '../shared/markdown-mask.ts'
import { stripBom } from '../shared/text-fold.ts'
import { isEvidenceCardName } from './run-bundle.ts'
import { GAP_STATES, LENS_IDS, listOf, scalarOf } from './topics-schema.ts'

/** 单个 `## F<n>:` 结论块的结构化字段。 */
export interface FindingsBlock {
  id: string
  evidence: string[]
  lenses: string[]
  lensGaps: string[]
  lensGapsRaw: string
  hasLensGapsLine: boolean
  gap: string
  /** 是否出现 `- 支撑证据:` 行且含非空、非显式空词（「无」/none/—/-）却未匹配有效证据卡路径的文本。 */
  hasInvalidEvidenceRef?: boolean
}

const EXPLICIT_EMPTY_EVIDENCE_RE = /^(?:无|none|—|-)$/i

/** `findings.md` → 每个 `## F<n>:` 块对象（经 markdown 遮罩，保留 `lens_gaps` 原文与存在性）。 */
export function parseFindingsOf(text: string): FindingsBlock[] {
  const findings: FindingsBlock[] = []
  let cur: FindingsBlock | null = null
  // BUG-892：围栏里的 `## F1` 不是 finding 块。
  for (const line of maskMarkdownLines(stripBom(text))) {
    const h = /^##\s*F(\d+)\s*[:：]/.exec(line)
    if (h !== null) {
      cur = {
        id: `F${String(Number(h[1] ?? '0'))}`,
        evidence: [],
        lenses: [],
        lensGaps: [],
        lensGapsRaw: '',
        hasLensGapsLine: false,
        gap: '',
      }
      findings.push(cur)
      continue
    }
    if (/^##\s+/.test(line)) { cur = null; continue }
    if (cur === null) continue
    const ev = /^\s*-\s*支撑证据\s*[:：]\s*(.+)$/m.exec(line)
    if (ev !== null) {
      const evRaw = (ev[1] ?? '').trim()
      // BUG-1064：支持 Unicode 与大小写 .MD 证据卡引用；BUG-1188：多行支撑证据累加去重。
      const refs = [...evRaw.matchAll(/evidence\/[^\s,，;；)）\]】"'`]+\.md/gi)]
        .map(m => m[0])
        .filter(ref => isEvidenceCardName(ref.slice('evidence/'.length)))
      for (const ref of refs) {
        if (!cur.evidence.includes(ref)) cur.evidence.push(ref)
      }
      if (refs.length === 0 && evRaw !== '' && !EXPLICIT_EMPTY_EVIDENCE_RE.test(evRaw)) {
        cur.hasInvalidEvidenceRef = true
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

/**
 * 校验 `findings.md` 文本结构（无 I/O；供 `artifact-codec` 与 `findings_commit_index` 共用）。
 * 严禁 `### F<n>:`、一行式 `- F1 |`、重复 `F#`、非法 `gap`、`supported` 无有效证据、`lens_gaps: []` 与重叠视角。
 */
export function validateFindingsDocument(content: string): readonly string[] {
  const masked = maskMarkdownLines(stripBom(content)).join('\n')
  const blocks = parseFindingsOf(content)
  if (blocks.length === 0) {
    if (/^###\s*F\d+\s*[:：]/m.test(masked)) {
      return ['缺 `## F<n>:` 结论小节头（禁止用 `### F<n>:` 代替二级标题）']
    }
    if (/^##\s*F\d+\b/m.test(masked)) {
      return ['findings.md 的 F# 标题缺冒号——用 `## F1：结论`']
    }
    if (/^-\s*F\d+\s*[｜|]/m.test(masked)) {
      return ['findings.md 用了一行式 F#——每个 finding 必须是一个 `## F1：结论` 块，字段逐行']
    }
    const problems = ['缺 `## F<n>:` 结论小节头']
    const topGapMatches = [...masked.matchAll(/^\s*-\s*gap\s*[:：]\s*(\S+)/gm)]
      .map(m => scalarOf(m[1] ?? ''))
      .filter(Boolean)
    if (topGapMatches.length === 0) problems.push('缺 `- gap:` 字段')
    else if (topGapMatches.some(g => !GAP_STATES.includes(g))) {
      problems.push(`\`- gap:\` 仅允许 ${GAP_STATES.join(' | ')}`)
    }
    return problems
  }

  const problems: string[] = []
  const seen = new Map<string, number>()
  for (const block of blocks) seen.set(block.id, (seen.get(block.id) ?? 0) + 1)
  for (const [id, count] of seen) {
    if (count > 1) problems.push(`findings.md 重复 F#：${id} × ${count}`)
  }

  for (const block of blocks) {
    if (block.gap === '') {
      problems.push(`${block.id} 缺 \`- gap:\` 字段`)
    } else if (!GAP_STATES.includes(block.gap)) {
      problems.push(`${block.id} 的 \`- gap:\` 仅允许 ${GAP_STATES.join(' | ')}（实际「${block.gap}」）`)
    }
    if (block.gap === 'supported') {
      if (block.evidence.length === 0) {
        problems.push(`${block.id} 判 \`gap: supported\` 时 \`- 支撑证据:\` 必须写完整 \`evidence/<id>.md\` 路径（禁止 bare shorthand）`)
      }
    } else if (block.hasInvalidEvidenceRef === true) {
      problems.push(`${block.id} 的 \`- 支撑证据:\` 必须写完整 \`evidence/<id>.md\` 路径或「无」（禁止 bare shorthand）`)
    }
    if (block.lenses.length > 0 && !block.hasLensGapsLine) {
      problems.push(`${block.id} 有 lenses 但缺 lens_gaps 行（必须显式写差集或「无」）`)
    }
    if (block.hasLensGapsLine && block.lensGapsRaw === '[]') {
      problems.push(`${block.id} 的 lens_gaps 是空列表——无缺口写「无」，有缺口写 id`)
    }
    for (const lens of [...block.lenses, ...block.lensGaps]) {
      if (!LENS_IDS.includes(lens)) {
        problems.push(`${block.id} 的 lens「${lens}」不是真实 lens id`)
      }
    }
    const overlap = block.lenses.filter(lens => block.lensGaps.includes(lens))
    if (overlap.length > 0) {
      problems.push(`${block.id} 的 lenses 与 lens_gaps 重叠：${overlap.join(', ')}`)
    }
  }
  return problems
}
