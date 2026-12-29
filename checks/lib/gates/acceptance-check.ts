// acceptance-check —— 收活验收判据的机械求值器（oss-dr 借鉴：DeerFlow acceptance_criteria
// 父侧纯函数核查的 keyless 移植，出处 = notes/archived/architecture/2026-10-06-acceptance-criteria.md）。
import { existsSync, readFileSync, statSync } from 'node:fs'
import { splitFrontmatter } from '../shared/frontmatter.ts'
import { resolveContainedPath } from './bundle-path.ts'
type AcceptanceStatus = 'PASS' | 'FAIL' | 'UNVERIFIED'
export interface AcceptanceVerdict {
  criterion: string
  status: AcceptanceStatus
  detail: string
}
export interface AcceptanceSummary {
  total: number
  pass: number
  fail: number
  unverified: number
  noCriteria: boolean
}
function criterionField(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object' || !(key in value)) return undefined
  return Reflect.get(value, key)
}
function scalarLabel(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  return Array.isArray(value) ? 'array' : typeof value
}
export function acceptanceCheck(bundleDir: string, criteria: readonly unknown[]): { verdicts: AcceptanceVerdict[], summary: AcceptanceSummary } {
  const list: readonly unknown[] = Array.isArray(criteria) ? criteria : []
  const verdicts: AcceptanceVerdict[] = list.map((c, i) => {
    const rawType = criterionField(c, 'type')
    const label = `#${i + 1} ${rawType === undefined || rawType === null ? '(无 type)' : scalarLabel(rawType)}`
    try {
      if (typeof rawType !== 'string') {
        return { criterion: label, status: 'UNVERIFIED', detail: '判据形态不可机械判（非对象/无 type）——需人工或 critic 判，永不静默放行' }
      }
      if (rawType === 'file_exists') {
        const relPath = criterionField(c, 'path')
        if (typeof relPath !== 'string' || relPath.length === 0) {
          return { criterion: label, status: 'UNVERIFIED', detail: '判据缺参（path）——判据本身残缺，需委派方补判据；判不了永不静默放行' }
        }
        const p = resolveContainedPath(bundleDir, relPath)
        if (p === null) return { criterion: label, status: 'FAIL', detail: `路径越界（必须留在 run bundle 内）：${relPath}` }
        if (!existsSync(p)) return { criterion: label, status: 'FAIL', detail: `文件缺席：${relPath}` }
        const stat = statSync(p)
        if (!stat.isFile()) return { criterion: label, status: 'FAIL', detail: `不是普通文件：${relPath}` }
        return stat.size > 0
          ? { criterion: label, status: 'PASS', detail: `在场且非空：${relPath}` }
          : { criterion: label, status: 'FAIL', detail: `文件在场但为空：${relPath}` }
      }
      if (rawType === 'file_contains') {
        const relPath = criterionField(c, 'path')
        const needle = criterionField(c, 'needle')
        if (typeof relPath !== 'string' || relPath.length === 0 || typeof needle !== 'string' || needle.length === 0) {
          return { criterion: label, status: 'UNVERIFIED', detail: '判据缺参（path/needle）——判据本身残缺，需委派方补判据；判不了永不静默放行' }
        }
        const p = resolveContainedPath(bundleDir, relPath)
        if (p === null) return { criterion: label, status: 'FAIL', detail: `路径越界（必须留在 run bundle 内）：${relPath}` }
        if (!existsSync(p)) return { criterion: label, status: 'FAIL', detail: `文件缺席：${relPath}` }
        const hit = readFileSync(p, 'utf8').includes(needle)
        return hit
          ? { criterion: label, status: 'PASS', detail: `含标记：${relPath} ∋ ${needle}` }
          : { criterion: label, status: 'FAIL', detail: `不含标记：${relPath} ∌ ${needle}` }
      }
      if (rawType === 'frontmatter_fields') {
        const relFile = criterionField(c, 'file')
        const rawFields = criterionField(c, 'fields')
        if (typeof relFile !== 'string' || relFile.length === 0 || !Array.isArray(rawFields) || rawFields.length === 0) {
          return { criterion: label, status: 'UNVERIFIED', detail: '判据缺参（file/fields）——判据本身残缺，需委派方补判据；判不了永不静默放行' }
        }
        const p = resolveContainedPath(bundleDir, relFile)
        if (p === null) return { criterion: label, status: 'FAIL', detail: `路径越界（必须留在 run bundle 内）：${relFile}` }
        if (!existsSync(p)) return { criterion: label, status: 'FAIL', detail: `文件缺席：${relFile}` }
        // frontmatter 解析唯一正本 = splitFrontmatter（兼容 CRLF；影子正则曾只认 LF —— BUG-407）。
        const { fm } = splitFrontmatter(readFileSync(p, 'utf8'))
        const missing = rawFields.map(String).filter((field) => {
          const value = criterionField(fm, field)
          return typeof value !== 'string' || value.trim() === ''
        })
        return missing.length === 0
          ? { criterion: label, status: 'PASS', detail: `字段齐：${relFile}` }
          : { criterion: label, status: 'FAIL', detail: `缺字段：${relFile} 缺 ${missing.join(', ')}` }
      }
      return { criterion: label, status: 'UNVERIFIED', detail: `未知判据形态 ${rawType}——需人工或 critic 判，永不静默放行` }
    } catch (err) {
      return { criterion: label, status: 'UNVERIFIED', detail: `求值异常（${err instanceof Error ? err.message : String(err)}）——判不了要说明，不静默` }
    }
  })
  const summary: AcceptanceSummary = {
    total: verdicts.length,
    pass: verdicts.filter(v => v.status === 'PASS').length,
    fail: verdicts.filter(v => v.status === 'FAIL').length,
    unverified: verdicts.filter(v => v.status === 'UNVERIFIED').length,
    noCriteria: list.length === 0,
  }
  return { verdicts, summary }
}
export function acceptanceExitCode(summary: AcceptanceSummary): 0 | 1 {
  if (summary.noCriteria || summary.pass === 0) return 1
  return summary.fail > 0 || summary.unverified > 0 ? 1 : 0
}
