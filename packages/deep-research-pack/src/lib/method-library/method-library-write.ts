/**
 * 方法库写入（阶段 3 保存闭环）：把一条库条目 upsert 进 `method-library.md` 文本。
 *
 * 纯函数（keyless）；文本级替换——保留库头（第一个 `## ` 之前）、其它条目（含旧格式正文）与空行；
 * 同名条目整段覆盖。四字段必须都有内容（「（待定）」占位符由 parser 归一为空，不在此放行）。
 */
import { DEFAULT_MARK, SECTION_LABELS, foldLibrary, methodNameIssue, methodProvenanceIssue, parseMethodHeading, renderLibraryEntry, renderMethodHeading, stripFormatChars, type LibraryEntry } from './library-fold.ts'
import { maskMarkdown } from '../shared/markdown-mask.ts'

/** upsert 结果：动作 + 名称 + 写入后的全文。 */
interface UpsertMethodEntryResult {
  readonly action: 'created' | 'updated'
  readonly name: string
  readonly text: string
}

const normalizeLibraryText = (raw: string): string => raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')

/**
 * BUG-880：从 `from` 起找下一条被 parseMethodHeading 认可的方法标题（同源边界）。
 * 不能用 `/^##\s/m`——`## （补充说明）` 这类夹层会被 parse 判 null 却会被旧边界当成下一章，
 * 删除/覆盖时把目标尾部字段嫁接到存活条目上。
 */
function nextMethodHeadingOffset(text: string, from: number): number {
  const rawLines = text.split('\n')
  const maskedLines = maskMarkdown(text)
  let offset = 0
  for (let i = 0; i < rawLines.length; i += 1) {
    if (offset >= from && parseMethodHeading(maskedLines[i] ?? '') !== null) return offset
    offset += (rawLines[i]?.length ?? 0) + 1
  }
  return -1
}

/**
 * 写入/覆盖一条方法库条目。
 * @param text - 当前 `method-library.md` 全文（可空）。
 * @param entry - 完整条目（名称 + 四字段；四字段必须都非空）。
 * @returns 动作（新建/更新）与写入后的全文。
 */
export function upsertMethodEntry(
  rawText: string,
  entry: LibraryEntry,
  options: { readonly defaultAction?: 'preserve' | 'set' } = {},
): UpsertMethodEntryResult {
  const text = normalizeLibraryText(rawText)
  const name = entry.name.trim().normalize('NFC')
  if (name === '') throw new Error('方法条目缺名称')
  const nameIssue = methodNameIssue(name)
  if (nameIssue !== null) throw new Error(`方法条目名不合法：${nameIssue}`)
  if (entry.provenance !== null && entry.provenance !== undefined) {
    const provIssue = methodProvenanceIssue(entry.provenance)
    if (provIssue !== null) throw new Error(`方法条目来源注记不合法：${provIssue}`)
  }
  const missing = SECTION_LABELS.filter(({ key }) => {
    const value = entry.sections[key]
    return value === null || value.trim() === ''
  })
  if (missing.length > 0) {
    throw new Error(`方法条目「${name}」缺字段：${missing.map(({ label }) => label).join('、')}`)
  }
  const target = matchingHeadingLines(text, name)
  const folded = foldedHeadingLines(text, name)
  if (target.length + folded.length > 1) throw new Error(`库里有重名方法「${name}」，拒绝写入`)
  if (target.length === 0 && folded.length > 0) {
    throw new Error(`已存在同名条目但标题格式不可识别（第 ${String((folded[0]?.offset ?? 0) + 1)} 行附近）——先规范化标题再编辑`)
  }
  if (options.defaultAction !== 'set' && defaultCount(text) > 1) throw new Error('库里存在多个默认偏好，拒绝普通保存')
  const makeDefault = options.defaultAction !== 'set' && target[0] !== undefined && parseMethodHeading(target[0].maskedLine)?.isDefault === true
  const legacy = entry.legacyText !== null && entry.legacyText.trim() !== '' ? entry.legacyText.trim() : null
  const block = [
    renderLibraryEntry({
      name,
      ...(entry.meta === undefined ? {} : { meta: entry.meta }),
      sections: entry.sections,
      provenance: entry.provenance,
      isDefault: makeDefault,
    }),
    ...(legacy === null ? [] : [legacy]),
  ].join('\n')
  let next: string
  let action: 'created' | 'updated'
  if (target.length === 1) {
    const start = target[0]?.offset ?? 0
    const afterHeading = start + (target[0]?.line.length ?? 0)
    const nextHeading = nextMethodHeadingOffset(text, afterHeading)
    const end = nextHeading === -1 ? text.length : nextHeading
    const prefix = text.slice(0, start).replace(/\n{3,}$/, '\n\n')
    const tail = text.slice(end).replace(/^\n+/, '')
    next = `${prefix}${block}${tail === '' ? '' : `\n\n${tail}`}`.trimEnd() + '\n'
    action = 'updated'
  } else {
    const trimmed = text.trimEnd()
    next = `${trimmed === '' ? '' : `${trimmed}\n\n`}${block}\n`
    action = 'created'
  }
  return { action, name, text: options.defaultAction === 'set' ? setDefaultText(next, name) : next }
}

/** Set one unique target as default; duplicate or absent names are rejected. */
export function setDefaultMethodEntry(rawText: string, name: string): { readonly text: string } {
  const text = normalizeLibraryText(rawText)
  const target = name.trim().normalize('NFC')
  if (target === '') throw new Error('方法条目缺名称')
  const nameIssue = methodNameIssue(target)
  if (nameIssue !== null) throw new Error(`方法条目名不合法：${nameIssue}`)
  const matches = matchingHeadingLines(text, target)
  const malformed = foldedHeadingLines(text, target)
  if (matches.length + malformed.length > 1) throw new Error(`库里有重名方法「${target}」，拒绝设为默认`)
  if (matches.length === 0) {
    if (malformed.length > 0) {
      throw new Error(`已存在同名条目但标题格式不可识别（第 ${String((malformed[0]?.offset ?? 0) + 1)} 行附近）——先规范化标题再设为默认`)
    }
    throw new Error(`库里没有「${target}」`)
  }
  return { text: setDefaultText(text, target) }
}

/** 从非规范 heading 行仅剥离最外层（provenance 括号外）的 `〔默认偏好〕` 标记，保留其余尾缀/括注（BUG-619 / BUG-1029）。 */
function stripDefaultMarkerFromHeading(line: string): string {
  // 先去掉行内 HTML 注释，防止 `〔默认<!-- -->偏好〕` 残留造成 clearDefault 死锁（BUG-1029）
  const clean = line.replace(/<!--[\s\S]*?-->/g, '')
  const firstSegment = clean.search(/[（(〔]/)
  if (firstSegment === -1) return clean
  const head = clean.slice(0, firstSegment)
  const rest = clean.slice(firstSegment)
  let out = ''
  let parenDepth = 0
  let i = 0
  while (i < rest.length) {
    const ch = rest[i]
    if (ch === '（' || ch === '(') {
      parenDepth += 1
      out += ch
      i += 1
      continue
    }
    if (ch === '）' || ch === ')') {
      if (parenDepth > 0) parenDepth -= 1
      out += ch
      i += 1
      continue
    }
    if (ch === '〔' && parenDepth === 0) {
      const close = rest.indexOf('〕', i + 1)
      if (close !== -1) {
        const seg = rest.slice(i, close + 1)
        if (stripFormatChars(seg).trim() === DEFAULT_MARK) {
          out = out.trimEnd()
          i = close + 1
          continue
        }
        out += seg
        i = close + 1
        continue
      }
    }
    out += ch
    i += 1
  }
  return `${head}${out}`.trimEnd()
}

/** Clear all default markers; zero-default libraries are valid. */
export function clearDefaultMethodEntry(rawText: string): { readonly changed: boolean; readonly text: string } {
  const text = normalizeLibraryText(rawText)
  const rawLines = text.split('\n')
  const maskedLines = maskMarkdown(text)
  let changed = false
  const next = rawLines.map((line, i) => {
    const parsed = parseMethodHeading(maskedLines[i] ?? '')
    if (parsed === null || !parsed.isDefault) return line
    changed = true
    return parsed.wellFormed ? renderMethodHeading({ ...parsed, isDefault: false }) : stripDefaultMarkerFromHeading(line)
  }).join('\n')
  if (defaultCount(next) !== 0) throw new Error('清除默认后仍残留默认标记，拒绝写入')
  return { changed, text: next }
}

function defaultCount(text: string): number {
  let count = 0
  for (const line of maskMarkdown(text)) {
    const parsed = parseMethodHeading(line)
    if (parsed !== null && parsed.isDefault) count += 1
  }
  return count
}

function setDefaultText(text: string, name: string): string {
  const rawLines = text.split('\n')
  const maskedLines = maskMarkdown(text)
  let targetCount = 0
  const lines = rawLines.map((line, i) => {
    const parsed = parseMethodHeading(maskedLines[i] ?? '')
    if (parsed === null) return line
    if (!parsed.wellFormed) {
      return parsed.isDefault ? stripDefaultMarkerFromHeading(line) : line
    }
    if (parsed.name === name) {
      targetCount += 1
      return renderMethodHeading({ ...parsed, isDefault: true })
    }
    return parsed.isDefault ? renderMethodHeading({ ...parsed, isDefault: false }) : line
  })
  if (targetCount !== 1) throw new Error(`库里${targetCount === 0 ? '没有' : '有重名方法'}「${name}」，拒绝设为默认`)
  const out = lines.join('\n')
  if (defaultCount(out) !== 1) throw new Error('设默认后默认偏好不唯一，拒绝写入')
  return out
}

/** 同名标题行（codec 单点解析；`wellFormed` 过滤非法尾缀，BUG-138）。 */
function headingLinesWhere(
  text: string,
  predicate: (parsed: NonNullable<ReturnType<typeof parseMethodHeading>>) => boolean,
): readonly { readonly line: string; readonly maskedLine: string; readonly offset: number }[] {
  const rawLines = text.split('\n')
  const maskedLines = maskMarkdown(text)
  const matches: { line: string; maskedLine: string; offset: number }[] = []
  let offset = 0
  for (let i = 0; i < rawLines.length; i += 1) {
    const line = rawLines[i] ?? ''
    const maskedLine = maskedLines[i] ?? ''
    const parsed = parseMethodHeading(maskedLine)
    if (parsed !== null && predicate(parsed)) matches.push({ line, maskedLine, offset })
    offset += line.length + 1
  }
  return matches
}

/** 写路径可安全改写的同名行（标题无非法尾缀）。 */
const matchingHeadingLines = (text: string, name: string) => headingLinesWhere(text, parsed => parsed.wellFormed && parsed.name === name)
/** 名称可寻址但标题非法的行（删除可用；编辑拒写，BUG-138）。 */
const foldedHeadingLines = (text: string, name: string) => headingLinesWhere(text, parsed => !parsed.wellFormed && parsed.name === name)
/** 任意同名行（删除入口：非法标题也可按名称寻址）。 */
const namedHeadingLines = (text: string, name: string) => headingLinesWhere(text, parsed => parsed.name === name)

/**
 * 从库文本里删除一条同名条目（保留库头与其它条目）。
 * @param text - 当前 `method-library.md` 全文。
 * @param name - 要删除的条目名。
 * @returns 是否命中 + 删除后的全文。
 */
export function removeMethodEntry(rawText: string, name: string): { removed: boolean; text: string } {
  const text = normalizeLibraryText(rawText)
  const target = name.trim().normalize('NFC')
  if (target === '') throw new Error('删除方法需要名称')
  const nameIssue = methodNameIssue(target)
  if (nameIssue !== null) throw new Error(`方法条目名不合法：${nameIssue}`)
  const matches = namedHeadingLines(text, target)
  if (matches.length === 0) return { removed: false, text }
  if (matches.length > 1) throw new Error(`库里有重名方法「${target}」，拒绝删除`)
  const start = matches[0]?.offset ?? 0
  const afterHeading = start + (matches[0]?.line.length ?? 0)
  const nextHeading = nextMethodHeadingOffset(text, afterHeading)
  const end = nextHeading === -1 ? text.length : nextHeading
  const prefix = text.slice(0, start).replace(/\n{3,}$/, '\n\n')
  const tail = text.slice(end).replace(/^\n+/, '')
  const next = `${prefix}${tail}`.trimEnd()
  return { removed: true, text: `${next}${next === '' ? '' : '\n'}` }
}

/**
 * BUG-880：删除回读核对——除被删名外，存活条目折叠结果必须逐字段全等（防边界切错把尾部
 * 字段嫁接到邻项，旧 verify 只看「删掉名不在」会假绿）。
 */
export function removePreservesSurvivors(beforeText: string, afterText: string, removedName: string): boolean {
  const normalizedRemoved = removedName.trim().normalize('NFC')
  const before = foldLibrary(beforeText).filter(entry => entry.name !== normalizedRemoved)
  const after = foldLibrary(afterText)
  return JSON.stringify(before) === JSON.stringify(after)
}
