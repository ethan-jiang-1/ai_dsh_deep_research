/**
 * json-strict.ts — 全仓唯一的严格 JSON 预检与解析正本（BOM 剥离 + 任意层级重复键 fail-closed）。
 *
 * 为什么存在：JSON.parse 对同一对象内的重复键静默取末值，字面正则又看不见 `"\u0073tatus"` 等
 * Unicode 转义键（BUG-394 / BUG-1003）。所有权威结构化 JSON 解码器共用本模块，杜绝双份实现。
 */

/**
 * 轻量 JSON 成员键扫描器：按解码后的键名检查同一对象内是否出现重复键。
 * 畸形输入不 throw（返回 null），把语法错误交给 `JSON.parse` 统一报告。
 * @param text - 待扫描的 JSON 原文。
 * @returns 首个重复键名（已解码）；无重复 / 无法扫描 → null。
 */
export function duplicateJsonKeyOf(text: string): string | null {
  const decode = (raw: string): string => {
    let out = ''
    for (let i = 0; i < raw.length; i += 1) {
      const ch = raw.charAt(i)
      if (ch !== '\\') { out += ch; continue }
      const next = raw[i + 1]
      if (next === undefined) return out
      if (next === 'u') {
        const hex = raw.slice(i + 2, i + 6)
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) return out
        out += String.fromCharCode(Number.parseInt(hex, 16))
        i += 5
        continue
      }
      const simple: Record<string, string> = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }
      const mapped = simple[next]
      if (mapped === undefined) return out
      out += mapped
      i += 1
    }
    return out
  }
  const readString = (index: number): { readonly value: string; readonly next: number } | null => {
    let i = index + 1
    let raw = ''
    while (i < text.length) {
      const ch = text.charAt(i)
      if (ch === '\\') { raw += ch + text.charAt(i + 1); i += 2; continue }
      if (ch === '"') return { value: decode(raw), next: i + 1 }
      raw += ch
      i += 1
    }
    return null
  }
  const stack: Array<Set<string>> = []
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '{' || ch === '[') { stack.push(new Set()); continue }
    if (ch === '}' || ch === ']') { stack.pop(); continue }
    if (ch !== '"') continue
    const literal = readString(i)
    if (literal === null) return null
    i = literal.next - 1
    let look = literal.next
    while (look < text.length && /\s/.test(text[look] ?? '')) look += 1
    if (text[look] !== ':') continue
    const frame = stack[stack.length - 1]
    if (frame === undefined) continue
    if (frame.has(literal.value)) return literal.value
    frame.add(literal.value)
  }
  return null
}

/**
 * 剥除前导 UTF-8 BOM 并拒绝重复键的严格 JSON 解析。
 * @param text - 待解析的 JSON 原文。
 * @returns 成功返回 `{ ok: true, value, source }`，失败返回 `{ ok: false, reason, detail }`。
 */
export function parseStrictJson(
  text: string,
): { readonly ok: true; readonly value: unknown; readonly source: string } | { readonly ok: false; readonly reason: 'duplicate_key' | 'syntax'; readonly detail: string } {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const duplicate = duplicateJsonKeyOf(source)
  if (duplicate !== null) {
    return { ok: false, reason: 'duplicate_key', detail: `duplicate JSON key: ${duplicate}` }
  }
  try {
    return { ok: true, value: JSON.parse(source) as unknown, source }
  } catch (cause) {
    return { ok: false, reason: 'syntax', detail: cause instanceof Error ? cause.message : String(cause) }
  }
}
