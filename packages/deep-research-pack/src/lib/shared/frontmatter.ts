// frontmatter.ts — `---` frontmatter 拆分的唯一正本（keyless 纯逻辑，零依赖）。
//
// 契约：按首个 `---` 块拆分；块内认 `key: value` 单行标量与紧随其后的缩进 `- item` 块列表
// （折叠为逗号分隔标量）；重复键后者覆盖；无 frontmatter 时返回 `{ fm: null, body: text }`。
// 调用方按 null 走各自的“契约不符”分支，本件不判语义。

import { stripBom, stripYamlScalarComment } from './text-fold.ts'
import { parseStrictJson } from './json-strict.ts'

/** frontmatter 拆分结果：`fm` 缺席 = 没有 `---` 块（`body` 原样返回）。 */
export interface FrontmatterSplit {
  fm: Record<string, string> | null
  body: string
}

/** 剥除 UTF-8 BOM 并拒绝重复键后解析 JSON（RFC 8259 §8.1）。形状由调用方按各自契约判。 */
export function parseJsonNoBom(text: unknown): unknown {
  if (typeof text !== 'string') throw new TypeError('parseJsonNoBom: input must be a string (callers read text first)')
  const strict = parseStrictJson(text)
  if (!strict.ok) throw new SyntaxError(strict.detail)
  return strict.value
}

/** 拆 frontmatter → `{ fm: Record<string,string> | null, body: string }`。 */
export function splitFrontmatter(text: string): FrontmatterSplit {
  // BOM 不是内容：带 BOM 的文件必须与不带同判。
  const source = typeof text === 'string' ? stripBom(text) : text
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source)
  if (!m) return { fm: null, body: text }
  const fm: Record<string, string> = {}
  let lastKey: string | null = null
  for (const line of (m[1] ?? '').split(/\r?\n/)) {
    // 缩进块列表：`  - T1` 归属最近一个标量键，折叠为 `T1, T2`。
    const listItem = /^(\s+)-\s+(.*)$/.exec(line)
    if (listItem !== null && lastKey !== null) {
      const item = stripYamlScalarComment(listItem[2] ?? '').trim()
      if (item !== '') fm[lastKey] = fm[lastKey] === '' ? item : `${fm[lastKey]}, ${item}`
      continue
    }
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line)
    if (kv) {
      lastKey = kv[1] ?? ''
      fm[lastKey] = stripYamlScalarComment(kv[2] ?? '')
      continue
    }
    // 空行/注释/无法识别的行结束当前列表归属。
    lastKey = null
  }
  return { fm, body: m[2] ?? '' }
}
