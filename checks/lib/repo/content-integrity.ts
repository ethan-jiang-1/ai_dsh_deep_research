/**
 * content-integrity.ts — 随包内容、模板与技能完整性守卫纯核（RS7 反 Goodhart，零子进程）。
 *
 * 专抓 Round 2 体积压缩期间漏过 45 道门禁的五类静默损坏：
 *   1. 逻辑段落末尾悬挂截断符（`、` / `——` / `=` / `（` / `「` / `【` / `《`）；
 *   2. 同一逻辑段落内中文成对标点失衡（`「」` / `（）` / `【】` / `《》`）；
 *   3. 有序步骤编号跳号（如 `1. -> 2. -> 3. -> 5.`）；
 *   4. 单行压缩的 `.json` 模板或 `.js` wave 脚本（缺换行尾 / 过少行数 / 超长单行）；
 *   5. `content/templates/run/delivered.json` 同时写 `"critical": 0` 与 `no machine audit` / `install-only` 自相矛盾。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'

export interface ContentIntegrityIssue {
  readonly rel: string
  readonly rule:
    | 'dangling-truncation'
    | 'unbalanced-cjk-brackets'
    | 'skipped-step-number'
    | 'minified-template'
    | 'contradictory-delivered-template'
  readonly detail: string
}

export interface ContentIntegrityReport {
  readonly scanned: number
  readonly issues: readonly ContentIntegrityIssue[]
}

const DANGLING_END_RE = /(?:——|[、，=+（/「【《])$/
const BRACKET_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['「', '」'],
  ['（', '）'],
  ['【', '】'],
  ['《', '》'],
]
const ORDERED_ITEM_RE = /^(\s*)(\d+)\.\s+/
const UNORDERED_ITEM_RE = /^(\s*)[-*+]\s+/

function stripYamlFrontmatter(text: string): { readonly body: string; readonly lineOffset: number } {
  const normalized = text.replace(/\r\n?/g, '\n')
  if (!normalized.startsWith('---\n')) return { body: normalized, lineOffset: 0 }
  const end = normalized.indexOf('\n---\n', 4)
  if (end === -1) return { body: normalized, lineOffset: 0 }
  const headLines = normalized.slice(0, end + 5).split('\n').length - 1
  return { body: normalized.slice(end + 5), lineOffset: headLines }
}

function stripInlineCodeAndUrls(text: string): string {
  return text
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/https?:\/\/[^\s）)」』】》]+/gi, ' ')
}

function countChar(text: string, ch: string): number {
  let n = 0
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === ch) n += 1
  }
  return n
}

/**
 * 校验单份随包 Markdown（lens / generic / template / SKILL.md）的完整性。
 * 将多行缩进续行与普通换行合并为逻辑段落后再判末尾截断与括号闭合，避免正常换行误报。
 */
export function checkMarkdownIntegrity(rel: string, rawText: string): ContentIntegrityIssue[] {
  const issues: ContentIntegrityIssue[] = []
  const { body, lineOffset } = stripYamlFrontmatter(rawText)
  const masked = maskMarkdownLines(body)

  // 1) 逻辑段落：拦截悬挂截断符与未闭合中文括号/引号
  const flushParagraph = (lines: readonly string[], startLine: number): void => {
    if (lines.length === 0) return
    const joined = lines.map(l => l.trim()).join('')
    if (joined === '' || joined.startsWith('|') || joined.startsWith('#') || joined === '---') return
    const cleaned = stripInlineCodeAndUrls(joined).trim()
    if (cleaned === '') return
    if (DANGLING_END_RE.test(cleaned)) {
      const tail = cleaned.slice(-16)
      issues.push({
        rel,
        rule: 'dangling-truncation',
        detail: `${rel}:${startLine} 逻辑段落疑似截断（结尾「${tail}」）`,
      })
    }
    for (const [open, close] of BRACKET_PAIRS) {
      const opens = countChar(cleaned, open)
      const closes = countChar(cleaned, close)
      if (opens !== closes) {
        issues.push({
          rel,
          rule: 'unbalanced-cjk-brackets',
          detail: `${rel}:${startLine} 中文成对标点「${open}${close}」不平衡（${opens} vs ${closes}）`,
        })
      }
    }
  }

  let currentLines: string[] = []
  let currentStartLine = 1
  let currentInQuote = false
  for (let i = 0; i < masked.length; i += 1) {
    const rawLine = masked[i] ?? ''
    const lineNo = lineOffset + i + 1
    const rawTrimmed = rawLine.trim()
    const isQuote = rawTrimmed.startsWith('>')
    const line = isQuote ? rawTrimmed.replace(/^(?:>\s*)+/, '') : rawLine
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('|') || trimmed === '---') {
      flushParagraph(currentLines, currentStartLine)
      currentLines = []
      currentInQuote = false
      continue
    }
    if (isQuote !== currentInQuote) {
      flushParagraph(currentLines, currentStartLine)
      currentLines = []
      currentInQuote = isQuote
    }
    if (UNORDERED_ITEM_RE.test(line) || ORDERED_ITEM_RE.test(line)) {
      flushParagraph(currentLines, currentStartLine)
      currentLines = [line]
      currentStartLine = lineNo
      continue
    }
    if (currentLines.length === 0) currentStartLine = lineNo
    currentLines.push(line)
  }
  flushParagraph(currentLines, currentStartLine)

  // 2) 有序步骤列表：检测同缩进层级跳号（如 1→2→3→5）
  const activeByIndent = new Map<number, number>()
  for (let i = 0; i < masked.length; i += 1) {
    const line = masked[i] ?? ''
    const lineNo = lineOffset + i + 1
    const trimmed = line.trim()
    if (trimmed === '') continue
    if (trimmed.startsWith('#')) {
      activeByIndent.clear()
      continue
    }
    const om = ORDERED_ITEM_RE.exec(line)
    if (om !== null) {
      const indent = (om[1] ?? '').length
      const num = Number(om[2])
      for (const key of [...activeByIndent.keys()]) {
        if (key > indent) activeByIndent.delete(key)
      }
      const prev = activeByIndent.get(indent)
      if (prev !== undefined && num > prev + 1) {
        issues.push({
          rel,
          rule: 'skipped-step-number',
          detail: `${rel}:${lineNo} 有序列表跳号（${prev}. → ${num}.）`,
        })
      }
      activeByIndent.set(indent, num)
      continue
    }
    const leadingSpaces = /^(\s*)/.exec(line)?.[1]?.length ?? 0
    if (leadingSpaces === 0 && !UNORDERED_ITEM_RE.test(line)) {
      activeByIndent.clear()
    }
  }

  return issues
}

const PURE_JS_STATIC_STRING_RE = /^\s*(?:'[^']*'|"(?:\\.|[^"\\])*"),?\s*$/
const PURE_JS_TEMPLATE_LINE_RE = /^\s*`([^`]*)`,?\s*$/

function isSafeLongJsStringLine(line: string): boolean {
  if (PURE_JS_STATIC_STRING_RE.test(line)) return true
  const m = PURE_JS_TEMPLATE_LINE_RE.exec(line)
  if (m === null || m[1] === undefined) return false
  const inner = m[1]
  // Reject template interpolations that pack statements (`;`) outside quoted strings or oversized expressions (>220 chars).
  for (const expr of inner.matchAll(/\$\{([^}]*)\}/g)) {
    const body = expr[1] ?? ''
    const codeOnly = body.replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "''")
    if (codeOnly.includes(';') || body.length > 220) return false
  }
  return true
}

/**
 * 校验单份 `.json` 模板或 `.js` wave 脚本的可读性（防单行 minify 过体积门禁）与 `delivered.json` 一致性。
 */
export function checkTemplateIntegrity(rel: string, rawText: string): ContentIntegrityIssue[] {
  const issues: ContentIntegrityIssue[] = []
  const normalized = rawText.replace(/\r\n?/g, '\n')
  const lines = normalized.endsWith('\n') ? normalized.slice(0, -1).split('\n') : normalized.split('\n')

  if (rel.endsWith('.json')) {
    let parsed: unknown = null
    try {
      parsed = JSON.parse(rawText)
    } catch (error) {
      issues.push({
        rel,
        rule: 'minified-template',
        detail: `${rel} 非法 JSON（${error instanceof Error ? error.message : String(error)}）`,
      })
      return issues
    }
    if (!normalized.endsWith('\n')) {
      issues.push({ rel, rule: 'minified-template', detail: `${rel} 缺少结尾换行符` })
    }
    if (lines.length < 2) {
      issues.push({ rel, rule: 'minified-template', detail: `${rel} 被压成单行（仅 ${lines.length} 行）——模板必须保持多行可读` })
    }
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      const withoutUrls = line.replace(/"https?:\/\/[^"]*"/gi, '""')
      if (withoutUrls.length > 400) {
        issues.push({
          rel,
          rule: 'minified-template',
          detail: `${rel}:${i + 1} 单行 ${line.length} 字符（>400，疑被 minify）`,
        })
      }
    }
    if (rel.endsWith('templates/run/delivered.json') && typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      const audit = 'audit' in parsed ? parsed.audit : undefined
      const critical = typeof audit === 'object' && audit !== null && !Array.isArray(audit) && 'critical' in audit
        ? audit.critical
        : undefined
      if (critical === 0 && /no machine audit|install-only/i.test(rawText)) {
        issues.push({
          rel,
          rule: 'contradictory-delivered-template',
          detail: `${rel} 同时写 audit.critical=0 与 no machine audit/install-only 自相矛盾`,
        })
      }
    }
    return issues
  }

  if (rel.endsWith('.js')) {
    if (lines.length < 10) {
      issues.push({
        rel,
        rule: 'minified-template',
        detail: `${rel} 仅 ${lines.length} 行（<10，疑被 minify 压行）`,
      })
    }
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i] ?? ''
      if (isSafeLongJsStringLine(line)) continue
      if (line.length > 240) {
        issues.push({
          rel,
          rule: 'minified-template',
          detail: `${rel}:${i + 1} 单行 ${line.length} 字符（>240，疑被 minify 压行）`,
        })
      }
    }
  }

  return issues
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === '.DS_Store') continue
    const abs = join(dir, ent.name)
    if (ent.isDirectory()) walkFiles(abs, out)
    else out.push(abs)
  }
  return out
}

/**
 * 扫描 `packages/deep-research-pack/{content,presets}` 下的全部随包内容与技能文件。
 */
export function checkContentIntegrity(packRoot: string): ContentIntegrityReport {
  const issues: ContentIntegrityIssue[] = []
  let scanned = 0

  for (const abs of walkFiles(join(packRoot, 'content')).sort()) {
    const rel = relative(packRoot, abs).replaceAll('\\', '/')
    if (rel.endsWith('.md')) {
      scanned += 1
      issues.push(...checkMarkdownIntegrity(rel, readFileSync(abs, 'utf8')))
    } else if (
      (rel.endsWith('.json') && rel.startsWith('content/templates/'))
      || (rel.endsWith('.js') && rel.startsWith('content/waves/'))
    ) {
      scanned += 1
      issues.push(...checkTemplateIntegrity(rel, readFileSync(abs, 'utf8')))
    }
  }

  for (const abs of walkFiles(join(packRoot, 'presets')).sort()) {
    const rel = relative(packRoot, abs).replaceAll('\\', '/')
    if (rel.endsWith('.md')) {
      scanned += 1
      issues.push(...checkMarkdownIntegrity(rel, readFileSync(abs, 'utf8')))
    }
  }

  return { scanned, issues }
}
