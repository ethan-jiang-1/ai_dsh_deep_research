// skill-golden.ts — 随包运行态 skill 正文金标准（BUG-258；keyless 纯 fs）。
//
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
export interface SkillGoldenEntry {
  path: string
  sha256: string
}
export type ReadUtf8 = (path: string, encoding: 'utf8') => string
export function skillBodyManifest(root: string, { read = readFileSync }: { read?: ReadUtf8 } = {}): SkillGoldenEntry[] {
  const presets = join(root, 'packages', 'deep-research-pack', 'presets')
  const out: SkillGoldenEntry[] = []
  for (const role of readdirSync(presets, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort()) {
    const skills = join(presets, role, 'skills')
    let names: string[]
    try { names = readdirSync(skills, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name).sort() } catch { continue }
    for (const name of names) {
      const rel = `packages/deep-research-pack/presets/${role}/skills/${name}/SKILL.md`
      let text: string
      try { text = read(join(root, rel), 'utf8') } catch { continue }
      out.push({ path: rel, sha256: createHash('sha256').update(text).digest('hex') })
    }
  }
  return out.sort((a, b) => a.path.localeCompare(b.path))
}
export function skillGoldenIssues(actual: SkillGoldenEntry[], golden: unknown): string[] {
  if (!Array.isArray(golden) || golden.length === 0) return ['skill 金标准为空——防空语料（先跑 record-skill-golden.mjs --update）']
  const entries: SkillGoldenEntry[] = golden.filter(isSkillGoldenEntry)
  if (entries.length !== golden.length) return ['skill 金标准格式无效（条目须含字符串 path / sha256）——请重跑 record-skill-golden.ts --update']
  const byPath = new Map(actual.map((e): [string, string] => [e.path, e.sha256]))
  const issues: string[] = []
  for (const entry of entries) {
    if (!byPath.has(entry.path)) issues.push(`金标准条目在盘上不存在：${entry.path}`)
    else if (byPath.get(entry.path) !== entry.sha256) issues.push(`skill 正文变更：${entry.path}（重录 = node tools/record/record-skill-golden.ts --update）`)
    byPath.delete(entry.path)
  }
  for (const path of byPath.keys()) issues.push(`新增 skill 未入金标准：${path}`)
  return issues
}
function isSkillGoldenEntry(value: unknown): value is SkillGoldenEntry {
  if (value === null || typeof value !== 'object') return false
  const { path, sha256 } = value as Partial<SkillGoldenEntry>
  return typeof path === 'string' && typeof sha256 === 'string'
}
