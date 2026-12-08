// skill-golden.ts — skill 正文金标准（BUG-258；keyless 纯 fs）。
//
// 快照 B 比的是 skill-catalog（名称/描述/路径），on-demand 加载的 SKILL.md 正文不在初始请求里，
// 因此正文回归不会被任何回放抓到。本模块给每个 SKILL.md 记 sha256：正文一变就红，更新必须显式
// 跑 tools/record/record-skill-golden.ts（--update）并把 diff 带进评审。
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { join } from 'node:path'

/** 金标准一行：SKILL.md 相对仓根的路径 + 正文 sha256。 */
export interface SkillGoldenEntry {
  path: string
  sha256: string
}

/** 读取 utf8 文本的可注入面（默认 `readFileSync`；测试与录制器共用同一份清单生成逻辑）。 */
export type ReadUtf8 = (path: string, encoding: 'utf8') => string

/** presets/<role>/skills/<n>/SKILL.md 的 sha256 清单（按路径排序）。 */
export function skillBodyManifest(root: string, { read = readFileSync }: { read?: ReadUtf8 } = {}): SkillGoldenEntry[] {
  const presets = join(root, 'packages', 'deep-research-pack', 'presets')
  const agentsSkills = join(root, '.agents', 'skills')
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
  const walkAgents = (dir: string, rel = ''): void => {
    let entries: Dirent[]
    try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const child = join(dir, entry.name)
      const childRel = rel === '' ? entry.name : rel + '/' + entry.name
      if (entry.isDirectory()) walkAgents(child, childRel)
      else if (entry.name === 'SKILL.md') {
        const path = '.agents/skills/' + childRel
        try { out.push({ path, sha256: createHash('sha256').update(read(child, 'utf8')).digest('hex') }) } catch { /* 缺席跳过 */ }
      }
    }
  }
  walkAgents(agentsSkills)
  return out.sort((a, b) => a.path.localeCompare(b.path))
}

/** 盘上 manifest vs 金标准：缺文件/多文件/哈希变都点名（空金标准 = 红，防空语料）。 */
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

/** 金标准条目形状守卫（`JSON.parse` 出来的 `unknown` 收窄用）。 */
function isSkillGoldenEntry(value: unknown): value is SkillGoldenEntry {
  if (value === null || typeof value !== 'object') return false
  const { path, sha256 } = value as Partial<SkillGoldenEntry>
  return typeof path === 'string' && typeof sha256 === 'string'
}
