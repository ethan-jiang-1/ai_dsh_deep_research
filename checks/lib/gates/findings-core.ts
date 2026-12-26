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
import {
  GAP_STATES,
  LENS_IDS,
  MUST_ANSWER_MAX,
  MUST_ANSWER_MIN,
  SCOPE_ROLES,
  dependsOnValueOf,
  lensDeclarationOf,
  listOf,
  parseTopicsOf,
  parseTopicsReport,
  scalarOf,
  type LensDeclaration,
  type TopicState,
} from '../../../packages/deep-research-pack/src/lib/run/topics-schema.ts'

export {
  GAP_STATES,
  LENS_IDS,
  MUST_ANSWER_MAX,
  MUST_ANSWER_MIN,
  SCOPE_ROLES,
  dependsOnValueOf,
  lensDeclarationOf,
  listOf,
  parseTopicsOf,
  parseTopicsReport,
  type LensDeclaration,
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
