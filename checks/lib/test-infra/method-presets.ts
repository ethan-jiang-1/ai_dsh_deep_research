// method-presets.ts —— research-brief skill「方法预设」表的**唯一解析入口**（2026-10-18 立）。
//
import { readFileSync } from 'node:fs'
export const METHOD_PRESET_HEADERS = ['方法', '给用户的一句话', '信息源策略', '检验策略', '综合与呈现', '明确不承诺']
export const METHOD_PRESETS_SKILL_PATH = 'packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md'
export interface MethodPreset {
  name: string
  summary: string
  sections: { source: string, verify: string, report: string, limit: string }
}
export function markdownTableCells(line: string): string[] {
  const cells: string[] = []
  let cell = ''
  let codeTicks = 0
  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === undefined) break
    if (char === '`') {
      let count = 1
      while (line[i + count] === '`') count++
      codeTicks = codeTicks === 0 ? count : codeTicks === count ? 0 : codeTicks
      cell += '`'.repeat(count)
      i += count - 1
    } else if (char === '\\' && line[i + 1] === '|') {
      cell += '|'
      i++
    } else if (char === '|' && codeTicks === 0) {
      cells.push(cell.trim())
      cell = ''
    } else {
      cell += char
    }
  }
  cells.push(cell.trim())
  if (cells[0] === '') cells.shift()
  if (cells.at(-1) === '') cells.pop()
  return cells
}
export function methodPresetsFromSkill(text: string): MethodPreset[] {
  const lines = text.split(/\r?\n/)
  const headerIndex = lines.findIndex((line) => {
    const cells = markdownTableCells(line)
    return cells.length === METHOD_PRESET_HEADERS.length && cells.every((cell, i) => cell === METHOD_PRESET_HEADERS[i])
  })
  if (headerIndex === -1) throw new Error('research-brief skill 方法预设表头缺席或发生变化（合同 = checks/lib/test-infra/method-presets.ts）')
  const separator = markdownTableCells(lines[headerIndex + 1] ?? '')
  if (separator.length !== METHOD_PRESET_HEADERS.length || !separator.every(cell => /^:?-{3,}:?$/.test(cell))) {
    throw new Error('research-brief skill 方法预设表分隔行格式变化')
  }
  const rows: MethodPreset[] = []
  for (const line of lines.slice(headerIndex + 2)) {
    if (line.trim() === '' || !line.includes('|')) break
    const cells = markdownTableCells(line)
    if (cells.length !== METHOD_PRESET_HEADERS.length) throw new Error(`方法预设表行列数变化：${line}`)
    const [name = '', summary = '', source = '', verify = '', report = '', limit = ''] = cells
    rows.push({
      name,
      summary,
      sections: { source, verify, report, limit },
    })
  }
  if (rows.length === 0) throw new Error('方法预设表解析到 0 行（表头在场但无数据行——防空语料）')
  return rows
}
export function methodPresetsFromSkillFile(skillPath: string): MethodPreset[] {
  return methodPresetsFromSkill(readFileSync(skillPath, 'utf8'))
}
export const MAPPING_HEADERS = ['判型模式', '推荐打法']
export interface PatternMethodMapping {
  patterns: string
  method: string
}
export function patternMethodMappingFromSkill(text: string): PatternMethodMapping[] {
  const lines = text.split(/\r?\n/)
  const headerIndex = lines.findIndex((line) => {
    const cells = markdownTableCells(line)
    return cells.length === MAPPING_HEADERS.length && cells.every((cell, i) => cell === MAPPING_HEADERS[i])
  })
  if (headerIndex === -1) throw new Error('research-brief skill 判型→打法映射表头缺席或发生变化（合同 = checks/lib/test-infra/method-presets.ts）')
  const rows: PatternMethodMapping[] = []
  for (const line of lines.slice(headerIndex + 2)) {
    if (line.trim() === '' || !line.includes('|')) break
    const cells = markdownTableCells(line)
    if (cells.length !== MAPPING_HEADERS.length) throw new Error(`判型→打法映射表列数变化：${line}`)
    const [patterns = '', method = ''] = cells
    rows.push({ patterns, method })
  }
  if (rows.length === 0) throw new Error('判型→打法映射表解析到 0 行（防空语料）')
  return rows
}
export function baselineDisciplinesFromSkill(text: string): string[] {
  const match = /共同底线（([^）]+)）/.exec(text)
  if (match === null) throw new Error('research-brief skill 的「共同底线（…）」句缺席或形态变化')
  const body = match[1]
  if (body === undefined) throw new Error('research-brief skill 的「共同底线（…）」句为空')
  const items = body.split('、').map(s => s.trim()).filter(s => s !== '')
  if (items.length === 0) throw new Error('共同底线解析到 0 条（防空语料）')
  return items
}
