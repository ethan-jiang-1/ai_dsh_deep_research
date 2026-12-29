/**
 * leads-schema.ts — `leads.md` 方向单元解析与结构校验纯核（零 `node:*`，shared 面）。
 *
 * 唯一事实源：供 `artifact-codec`（运行期写后纠偏 / `leads_commit_index`）与
 * `checks/lib/gates/node-gate-run-gates.ts#leadsGate`（离线门 L）同源复用。
 */
import { maskMarkdownLines } from '../shared/markdown-mask.ts'
import { stripBom } from '../shared/text-fold.ts'

/** 解析出的 `leads.md` 单个章节。 */
export interface LeadSection {
  readonly heading: string
  readonly body: readonly string[]
}

/** 逐节结构校验结果（供离线门 L 追加断代与 `topics.md` 覆盖校验）。 */
export interface LeadsStructureReport {
  readonly attemptCount: number
  readonly digCount: number
  readonly excludedCount: number
  readonly coveredTopics: ReadonlySet<string>
  readonly problems: readonly string[]
}

const LEAD_GRADE_RE = /[(（,，、]\s*[ABCD](?![A-Za-z0-9])/

/** 经 markdown 遮罩解析 `#{2,4}` 方向单元（围栏内示例标题不构成单元）。 */
export function parseLeadSections(text: string): LeadSection[] {
  const sections: LeadSection[] = []
  let cur: { heading: string; body: string[] } | null = null
  for (const line of maskMarkdownLines(stripBom(text))) {
    if (/^#{2,4}\s+/.test(line)) {
      if (cur !== null) sections.push(cur)
      cur = { heading: line.replace(/^#{2,4}\s+/, ''), body: [] }
    } else if (cur !== null) {
      cur.body.push(line)
    }
  }
  if (cur !== null) sections.push(cur)
  return sections
}

function isLeadAttempt(section: LeadSection): boolean {
  const joined = section.body.join('\n')
  return /^\s*-\s*建议\s*owner[:：]/mi.test(joined) || /^\s*-\s*状态[:：]/mi.test(joined)
}

/**
 * 逐节校验 `leads.md` 结构、状态词白名单、A–D 分级、关键线索、owner 与排除原因。
 * 返回空集/计数与 `coveredTopics`，由调用方决定是否叠断代与 `topics.md` 覆盖判据。
 */
export function validateLeadsSectionStructure(text: string): LeadsStructureReport {
  const dirs = parseLeadSections(text).filter(isLeadAttempt)
  const problems: string[] = []
  const coveredTopics = new Set<string>()
  let digCount = 0
  let excludedCount = 0

  for (const s of dirs) {
    const title = s.heading.slice(0, 40)
    const body = s.body.join('\n')
    const ownerM = body.match(/^\s*-\s*建议\s*owner[:：].*$/mi)
    const statusM = body.match(/^\s*-\s*状态[:：]\s*(.+)$/m)
    // 剥 markdown 强调后再匹配（browser 第六场实物：`- 状态: **建议挖深**（T2 主…）`）。
    const sv = statusM === null ? null : (statusM[1] ?? '').trim().replace(/\*\*/g, '')
    if (ownerM !== null && /^\s*-\s*建议\s*owner/i.test(ownerM[0])) {
      if (sv !== null && sv.startsWith('建议挖深')) {
        for (const m of `${s.heading} ${ownerM[0]}`.matchAll(/T\d+/g)) {
          coveredTopics.add(m[0])
        }
      }
    }
    if (sv === null) {
      problems.push(`「${title}」缺「- 状态:」行（修正 = 按 templates/run/leads.md 补状态行）`)
      continue
    }
    if (sv.startsWith('建议深挖')) {
      problems.push(`「${title}」状态词漂移为「建议深挖」（白名单词必须是「建议挖深」或「已排除（原因）」）`)
      continue
    }
    if (sv.startsWith('建议挖深')) {
      digCount += 1
      const srcIdx = s.body.findIndex(line => /^\s*-\s*支持来源[:：]/.test(line))
      let srcBlock = ''
      if (srcIdx !== -1) {
        const firstLine = s.body[srcIdx] ?? ''
        const baseIndent = (/^(\s*)/.exec(firstLine)?.[1] ?? '').length
        const collected = [firstLine]
        for (let i = srcIdx + 1; i < s.body.length; i += 1) {
          const next = s.body[i]
          if (next === undefined || next.trim() === '') break
          const indent = (/^(\s*)/.exec(next)?.[1] ?? '').length
          if (indent <= baseIndent) break
          collected.push(next)
        }
        srcBlock = collected.join('\n')
      }
      // 分级判据（BUG-038 / BUG-467）：支持单行与缩进多行子列表 `- 支持来源:`；剥强调后需见独立 A–D。
      const srcFlat = srcBlock.replace(/\*\*|__|`/g, '')
      if (srcIdx === -1 || !LEAD_GRADE_RE.test(srcFlat)) {
        problems.push(`「${title}」建议挖深但支持来源缺席或无 A–D 分级（收集而不分级反模式；修正 = 补支持来源行并带分级）`)
      }
      if (!/^\s*-\s*关键线索/m.test(body)) {
        problems.push(`「${title}」建议挖深但缺「- 关键线索:」行（修正 = 补来自哪个来源的哪句话）`)
      }
      if (ownerM === null) {
        problems.push(`「${title}」建议挖深但缺「- 建议 owner:」行（修正 = 补 owner 与对应 topic）`)
      }
    } else if (sv.startsWith('已排除')) {
      excludedCount += 1
      const reason = sv.replace(/^已排除/, '').replace(/^\s*[：:（(]\s*/, '').trim()
      if (reason.length === 0) {
        problems.push(`「${title}」已排除但无原因（静默放弃反模式；修正 = 已排除（<一句话原因>））`)
      }
    } else {
      problems.push(`「${title}」状态值非法："${sv.slice(0, 20)}"（合法 = 建议挖深｜已排除；修正 = 改状态行）`)
    }
  }

  return {
    attemptCount: dirs.length,
    digCount,
    excludedCount,
    coveredTopics,
    problems,
  }
}

/** 校验 `leads.md` 方向单元结构与状态词白名单（供 `artifact-codec` 与 `leads_commit_index` 共用）。 */
export function validateLeadsDocument(content: string): readonly string[] {
  const report = validateLeadsSectionStructure(content)
  if (report.attemptCount === 0) {
    const masked = maskMarkdownLines(stripBom(content)).join('\n')
    const problems = ['缺包含 `- 状态:` 或 `- 建议 owner:` 的 ## / ### 方向单元（白名单状态 = 建议挖深｜已排除（原因））']
    if (/^\s*-\s*状态[:：]\s*\*{0,2}建议深挖/m.test(masked)) {
      problems.push('状态词漂移为「建议深挖」（白名单词必须是「建议挖深」或「已排除（原因）」）')
    }
    return problems
  }
  return report.problems
}
