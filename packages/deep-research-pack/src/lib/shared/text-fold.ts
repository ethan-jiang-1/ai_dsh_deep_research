/**
 * text-fold.ts —— 文本呈现口径的共享纯函数（2026-10-18 收敛）。
 *
 * 为什么要有它：run bundle 与库文件都是 markdown，而面板要往**纯文本节点**里渲染——
 * 源文件标记（`**` 强调、反引号）不是内容。此前这段剥标记 + 截断的逻辑散在状态页签
 * （ResearchStatusTab 的 G3 注释处）与配置页签（summaryOfEntry）两处各写一遍，措辞相同、
 * 口径可能漂移；本件是唯一正本（同款口径：剥 `**` 与反引号 → 压空白 → 截断补省略号）。
 *
 * 边界（如实投影，不解析）：只剥行内强调与代码标记，不解析链接/表格/列表——调用方喂进来
 * 的应当是单行值，而不是整篇 markdown。
 */

/** 行内 markdown 源标记剥离 + 空白压平（不做结构解析）。 */
export function flattenMarkdownInline(text: string): string {
  return text.replace(/\*\*/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim()
}

/**
 * 行内 markdown 源标记剥离（保留换行/空白，供多行预览与引文使用）。
 *
 * 与 {@link flattenMarkdownInline} 的差别：这里只去标记，不压空白——方法库预览、claim
 * 引文是块级文本，压平会吃掉段落。链接只保留可见文字。
 * @param text - 可能含 `**`、反引号、`[文字](url)` 或 `*强调*` 的文本。
 * @returns 去标记后的文本。
 */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]\n]+)\]\([^)\n]*\)/g, '$1')
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/`([^`\n]*)`/g, '$1')
}

/**
 * 截断补省略号（不在字中间装作完整句）。
 * @param text - 已压平的文本。
 * @param maxLength - 上限；超出才截断。
 * @returns 截断后的文本（未超出则原样）。
 */
export function truncateWithEllipsis(text: string, maxLength: number): string {
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text
}

/** UTF-8 BOM（U+FEFF）剥离：RFC 8259 §8.1 允许 JSON 消费者忽略它；文本工件同理。
 *  BOM 不是内容，带不带必须同判——否则「同一份文件换个编辑器」就换结论（BUG-414/415 类）。 */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

/** 剥除单行 YAML 标量末尾的 `# comment`（保留引号 `"..."`/`'...'` 内的 `#`，如 URL `#fragment`）。 */
export function stripYamlScalarComment(raw: string): string {
  const trimmed = raw.trim()
  if (trimmed === '') return ''
  const quote = trimmed[0]
  if (quote === '"' || quote === "'") {
    let i = 1
    while (i < trimmed.length) {
      if (quote === '"' && trimmed[i] === '\\' && i + 1 < trimmed.length) {
        i += 2
        continue
      }
      if (quote === "'" && trimmed[i] === "'" && trimmed[i + 1] === "'") {
        i += 2
        continue
      }
      if (trimmed[i] === quote) {
        return trimmed.slice(1, i).trim()
      }
      i += 1
    }
  }
  if (trimmed.startsWith('#')) return ''
  const withoutComment = trimmed.replace(/\s+#.*$/, '').trim()
  return withoutComment.replace(/^["'](.*)["']$/, '$1').trim()
}

/**
 * 契约文本 → 行数组（**唯一正本**）：先剥 BOM，再按 `\r\n` / `\r` / `\n` 切，行内不留 `\r`。
 *
 * 为什么必须有它（BUG-412/413/414/417/420）：各解析器曾各自 `split('\n')`——CRLF 文件的每行
 * 尾部留一个 `\r`，任何以 `$` 收尾的逐行正则（`^>\s*(.+)$`、`^\s{2,}-\s+(.+)$` 等）都不再匹配，
 * 于是「同一份内容换个换行符」就让门禁换结论；首行的 BOM 还会让 `^##`/`^---` 整条失配。
 * 新解析器一律用它，不要再写第三份切行逻辑。
 * @param text - 原文（可为 null/undefined）。
 * @returns 行数组；空/非字符串 → `[]`。
 */
export function linesOf(text: string | null | undefined): string[] {
  if (typeof text !== 'string' || text === '') return []
  return stripBom(text).split(/\r\n|\r|\n/)
}

/** 唯一非空对象记录谓词（排除数组与 null，供 pack 内各模块共用）。 */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 唯一非空对象记录守卫：把未知外部载荷收窄为 `Record<string, unknown>`，替代散落各处的匿名 `as { ... }` 强转。 */
export function asRecord(value: unknown): Record<string, unknown> | null {
  return isRecord(value) ? value : null
}

/** 非空字符串解码辅助（boundary JSON 解码共享）。 */
export function strOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null
}

/** 有限数字解码辅助（boundary JSON 解码共享）。 */
export function numOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** 非空字符串数组解码辅助（boundary JSON 解码共享）。 */
export function strArray(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map(item => item.trim())
}

/** 大小写无关 `.md` 后缀唯一原语（防 macOS 大写 `.MD` 漏判，BUG-586/606/611）。 */
export function hasMdExtension(name: string): boolean {
  return typeof name === 'string' && name.toLowerCase().endsWith('.md')
}

const CLAUSE_OPEN_BRACKETS = new Set(['（', '(', '「', '《', '【', '['])
const CLAUSE_CLOSE_BRACKETS = new Set(['）', ')', '」', '》', '】', ']'])

/**
 * 括号感知的只读展示条款折分：仅在括号外的顶层中文分号 `；` 或英文分号 `; ` 处折条，
 * 跳过 `（…）`/`(…)`/`「…」`/`《…》`/`【…】`/`[…]` 内部的分号，避免把法规或口径括号拦腰斩断。
 * 纯视图折算，永不修改磁盘原文。
 */
export function splitDisplayClauses(text: string): readonly string[] {
  const trimmed = text.trim()
  if (trimmed === '') return []
  const clauses: string[] = []
  let buf = ''
  let depth = 0
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed.charAt(i)
    if (CLAUSE_OPEN_BRACKETS.has(ch)) {
      depth += 1
      buf += ch
      continue
    }
    if (CLAUSE_CLOSE_BRACKETS.has(ch)) {
      depth = Math.max(0, depth - 1)
      buf += ch
      continue
    }
    if (depth === 0 && (ch === '；' || (ch === ';' && (i + 1 === trimmed.length || /\s/.test(trimmed.charAt(i + 1)))))) {
      const piece = buf.trim().replace(/。$/, '')
      if (piece !== '') clauses.push(piece)
      buf = ''
      continue
    }
    buf += ch
  }
  const tail = buf.trim().replace(/。$/, '')
  if (tail !== '') clauses.push(tail)
  return clauses
}
