/**
 * client-vocab.ts — V7 客户端中文词典禁止词词法扫描核（零第三方依赖，可在无 node_modules 隔离副本执行）。
 *
 * 门禁主体 = `checks/verify/gates/b-pack-vocab.ts`；单测 = `tests/checks/repo/client-vocab.test.ts`。
 * 规则：用户可见客户端词典（`src/client/locales/*.ts`）与客户端组件模板中严禁出现 V7 已退役禁用词；
 * 源码注释（`//` 与 block comments）中的说明文字不计入。
 */

/** V7 永久禁用中文 UI 词汇闭集（用户可见词典中出现即阻断）。 */
export const BANNED_CLIENT_ZH_VOCAB = [
  '自动托管',
  '研究偏好',
  '打法',
  '透镜',
  '智库',
  '研究工作台',
  '研究资料',
  '研究库',
  '方法与归档',
  '项目默认',
  '研究默认',
] as const

/** 英文词典禁用旧术语（英文 UI 词条出现即阻断，与 zh 词表对称）。 */
export const BANNED_CLIENT_EN_VOCAB = [
  'method-playbook',
  'research library',
  'methods & preferences',
  'auto pilot',
  'research preference',
] as const

/** 单条命中记录。 */
export interface ClientVocabViolation {
  readonly line: number
  readonly column: number
  readonly term: string
  readonly snippet: string
}

interface ExtractedLiteral {
  readonly line: number
  readonly column: number
  readonly text: string
}

/** 从 TypeScript/JS 源码提取全部字符串及模板文本段（跳过 `//` 与块注释，处理转义与 `${...}` 嵌套）。 */
function extractStringLiterals(source: string): ExtractedLiteral[] {
  const literals: ExtractedLiteral[] = []
  const n = source.length
  let i = 0
  let line = 1
  let lineStart = 0
  const templateBraceDepths: number[] = []

  const posOf = (index: number): { readonly line: number; readonly column: number } => ({
    line,
    column: index - lineStart + 1,
  })

  const advance = (count = 1): void => {
    for (let k = 0; k < count && i < n; k++) {
      if (source[i] === '\n') {
        line += 1
        lineStart = i + 1
      }
      i += 1
    }
  }

  const scanTemplateChunk = (startLine: number, startColumn: number): void => {
    let buf = ''
    while (i < n) {
      const ch = source[i]
      if (ch === '`') {
        literals.push({ line: startLine, column: startColumn, text: buf })
        advance()
        return
      }
      if (ch === '$' && source[i + 1] === '{') {
        literals.push({ line: startLine, column: startColumn, text: buf })
        templateBraceDepths.push(1)
        advance(2)
        return
      }
      if (ch === '\\' && i + 1 < n) {
        buf += source.charAt(i + 1)
        advance(2)
        continue
      }
      buf += source.charAt(i)
      advance()
    }
    literals.push({ line: startLine, column: startColumn, text: buf })
  }

  while (i < n) {
    const ch = source[i]
    const next = source[i + 1]

    if (ch === '/' && next === '/') {
      advance(2)
      while (i < n && source[i] !== '\n') advance()
      continue
    }
    if (ch === '/' && next === '*') {
      advance(2)
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) advance()
      if (i < n) advance(2)
      continue
    }
    if (ch === '\'' || ch === '"') {
      const quote = ch
      const start = posOf(i)
      advance()
      let buf = ''
      while (i < n && source[i] !== quote) {
        if (source[i] === '\\' && i + 1 < n) {
          buf += source.charAt(i + 1)
          advance(2)
          continue
        }
        if (source[i] === '\n') break
        buf += source.charAt(i)
        advance()
      }
      if (source[i] === quote) advance()
      literals.push({ line: start.line, column: start.column, text: buf })
      continue
    }
    if (ch === '`') {
      const start = posOf(i)
      advance()
      scanTemplateChunk(start.line, start.column)
      continue
    }
    if (templateBraceDepths.length > 0) {
      if (ch === '{') {
        const top = templateBraceDepths.length - 1
        templateBraceDepths[top] = (templateBraceDepths[top] ?? 0) + 1
        advance()
        continue
      }
      if (ch === '}') {
        const top = templateBraceDepths.length - 1
        const remaining = (templateBraceDepths[top] ?? 1) - 1
        if (remaining <= 0) {
          templateBraceDepths.pop()
          const resumePos = posOf(i)
          advance()
          scanTemplateChunk(resumePos.line, resumePos.column)
          continue
        }
        templateBraceDepths[top] = remaining
        advance()
        continue
      }
    }
    advance()
  }

  return literals
}

/**
 * 扫描源码中的字符串与模板字面量，检测是否包含 V7 已退役禁用中文词汇。
 *
 * @param source - 待检 TypeScript 源码文本。
 * @param _filePath - 保留调用签名兼容性。
 * @param banned - 可选禁用词表，默认使用 `BANNED_CLIENT_ZH_VOCAB`。
 */
export function findBannedClientVocab(
  source: string,
  filePath = 'locale.ts',
  banned?: readonly string[],
): readonly ClientVocabViolation[] {
  const terms = banned ?? (/(?:^|\/)en[\w-]*\.ts$/.test(filePath) ? BANNED_CLIENT_EN_VOCAB : BANNED_CLIENT_ZH_VOCAB)
  const violations: ClientVocabViolation[] = []
  for (const lit of extractStringLiterals(source)) {
    const normalized = lit.text.replace(/\s+/g, ' ').trim().toLowerCase()
    for (const term of terms) {
      const matched = (term.codePointAt(0) ?? 0) <= 0x7F
        ? normalized.includes(term.toLowerCase())
        : lit.text.includes(term)
      if (matched) {
        violations.push({
          line: lit.line,
          column: lit.column,
          term,
          snippet: lit.text.replace(/\s+/g, ' ').trim().slice(0, 60),
        })
      }
    }
  }
  return violations
}
