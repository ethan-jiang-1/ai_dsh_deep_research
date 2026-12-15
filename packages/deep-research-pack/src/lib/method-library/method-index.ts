/**
 * method-index.ts — 统一 Tier 1 开题轻索引（内置 5 条 + 工作区 method-library.md 自建方法）。
 *
 * 面向 10–30 条研究方法规模：协议锁定前向 Lead 注入紧凑单行索引（30 条 < 1,000 tokens），
 * 供 Lead 结合 question-patterns 判型动态召回 Top-3 放入 HITL1 Q1；拍板后再按需精读四字段正文。
 * 注意：〔默认偏好〕在此收紧为「同题默认偏好」排序加权，题型不匹配时绝不跨题强推。
 */
import { BUILTIN_PREFERENCES, PATTERN_METHOD_RULES } from '../shared/config-tables.ts'
import { flattenMarkdownInline, truncateWithEllipsis } from '../shared/text-fold.ts'
import { foldLibrary, summaryOfEntry } from './library-fold.ts'

export interface UnifiedMethodIndexEntry {
  readonly name: string
  readonly kind: 'builtin' | 'custom'
  readonly summary: string
  readonly whenToUse: string | null
  readonly isDefault: boolean
}

const INDEX_SUMMARY_MAX = 36
const INDEX_WHEN_MAX = 48
const COMPACT_THRESHOLD = 16
const COMPACT_SUMMARY_MAX = 18
const COMPACT_WHEN_MAX = 20

export function builtinWhenToUse(methodName: string): string | null {
  const matched = PATTERN_METHOD_RULES
    .filter(rule => rule.method === methodName)
    .map(rule => rule.patterns)
    .join(' · ')
  return matched === '' ? null : truncateWithEllipsis(flattenMarkdownInline(matched), INDEX_WHEN_MAX)
}

/**
 * 合并包内 5 条内置方法与工作区 `method-library.md` 自建条目为统一 Tier 1 轻索引。
 * @param libraryText - 工作区 `method-library.md` 全文（缺席传 null）。
 * @returns 紧凑索引条目列表。
 */
export function buildUnifiedMethodIndex(libraryText: string | null): readonly UnifiedMethodIndexEntry[] {
  const builtinEntries: UnifiedMethodIndexEntry[] = BUILTIN_PREFERENCES.map(pref => ({
    name: pref.name,
    kind: 'builtin',
    summary: truncateWithEllipsis(flattenMarkdownInline(pref.summary), INDEX_SUMMARY_MAX),
    whenToUse: builtinWhenToUse(pref.name),
    isDefault: false,
  }))
  const customEntries: UnifiedMethodIndexEntry[] = foldLibrary(libraryText).map((entry) => {
    const rawSummary = entry.meta?.summary ?? summaryOfEntry(entry, INDEX_SUMMARY_MAX) ?? entry.name
    const rawWhen = entry.meta?.whenToUse ?? null
    return {
      name: entry.name,
      kind: 'custom',
      summary: truncateWithEllipsis(flattenMarkdownInline(rawSummary), INDEX_SUMMARY_MAX),
      whenToUse: rawWhen !== null && rawWhen.trim() !== ''
        ? truncateWithEllipsis(flattenMarkdownInline(rawWhen), INDEX_WHEN_MAX)
        : null,
      isDefault: entry.isDefault,
    }
  })
  return [...builtinEntries, ...customEntries]
}

/**
 * 渲染注入给 Lead `research:method-index` 上下文的紧凑 Tier 1 索引文本。
 * @param entries - 统一索引列表。
 * @returns 紧凑 Markdown 文本（30 条 < 1,000 tokens）。
 */
export function formatUnifiedMethodIndex(entries: readonly UnifiedMethodIndexEntry[]): string {
  if (entries.length === 0) return ''
  const compact = entries.length >= COMPACT_THRESHOLD
  const summaryMax = compact ? COMPACT_SUMMARY_MAX : INDEX_SUMMARY_MAX
  const whenMax = compact ? COMPACT_WHEN_MAX : INDEX_WHEN_MAX
  const lines = [
    `## 统一方法索引（Tier 1，共 ${String(entries.length)} 条；HITL1 Q1 按题面挑 Top-3，〔同题默认偏好〕仅同题优先）`,
  ]
  for (const entry of entries) {
    const tag = entry.kind === 'builtin'
      ? '内置'
      : entry.isDefault
        ? '工作区 · 同题默认偏好'
        : '工作区'
    const summary = truncateWithEllipsis(entry.summary, summaryMax)
    const whenText = entry.whenToUse !== null ? truncateWithEllipsis(entry.whenToUse, whenMax) : null
    const whenPart = whenText !== null
      ? `${compact ? '｜' : '｜何时用: '}${whenText}`
      : (compact ? '' : '｜（缺何时用路由头）')
    lines.push(`- ${entry.name}[${tag}]: ${summary}${whenPart}`)
  }
  return lines.join('\n')
}
