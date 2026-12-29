// bundle-date-sanity.ts — run bundle 的**未来日期**检查（操作侧验收前哨）。
//
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { splitFrontmatter } from '../shared/frontmatter.ts'
import { stripBom } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
const DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})(?:$|[T\s])/
const DAY_MS = 86400 * 1000
export interface FutureDateFinding {
  file: string
  field: string
  date: string
  detail: string
}
function dateMs(date: string): number | null {
  const m = DATE_PREFIX.exec(date.trim())
  const day = m?.[1]
  if (day === undefined) return null
  const t = Date.parse(`${day}T00:00:00Z`)
  return Number.isFinite(t) ? t : null
}
function walkMd(dir: string, out: string[] = [], symlinks: string[] = []): { files: string[], symlinks: string[] } {
  if (!existsSync(dir)) return { files: out, symlinks }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    // BUG-1201：任何 symlink 子项（文件或目录）都不得被静默跳过；旧实现只认 .md 叶。
    if (entry.isSymbolicLink()) symlinks.push(p)
    else if (entry.isDirectory()) walkMd(p, out, symlinks)
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) out.push(p)
  }
  return { files: out, symlinks }
}
function frontmatterField(fm: unknown, key: string): unknown {
  if (fm === null || typeof fm !== 'object' || !(key in fm)) return undefined
  return Reflect.get(fm, key)
}
export function futureDateFindings(bundleDir: string, { now = Date.now(), toleranceDays = 1 }: { now?: number, toleranceDays?: number } = {}): FutureDateFinding[] {
  const findings: FutureDateFinding[] = []
  const limit = now + toleranceDays * DAY_MS
  const add = (file: string, field: string, date: string, detail: string): void => {
    const t = dateMs(date)
    if (t !== null && t > limit) findings.push({ file, field, date, detail })
  }
  const evDir = join(bundleDir, 'evidence')
  try {
    if (lstatSync(evDir).isSymbolicLink()) {
      findings.push({ file: 'evidence', field: 'symlink', date: '', detail: 'evidence 目录本身是 symlink，拒绝跟随日期校验（BUG-1201）' })
      return findings
    }
  } catch { /* evidence 缺席由下面的空结果承担 */ }
  const { files, symlinks } = walkMd(evDir)
  for (const p of symlinks) {
    findings.push({ file: relative(bundleDir, p), field: 'symlink', date: '', detail: 'evidence 目录存在 symlink 证据卡，拒绝跳过日期校验（BUG-1186）' })
  }
  for (const p of files) {
    let parsed
    try { parsed = splitFrontmatter(stripBom(readFileSync(p, 'utf8'))) } catch { continue }
    const date = frontmatterField(parsed.fm, 'retrieved_at')
    if (typeof date === 'string') add(relative(bundleDir, p), 'retrieved_at', date.trim(), '抓取日期晚于验收时刻（未来日期）')
  }
  for (const name of ['journal.md', 'question.md']) {
    const p = join(bundleDir, name)
    if (!existsSync(p) || !statSync(p).isFile()) continue
    const lines = stripBom(readFileSync(p, 'utf8')).split('\n')
    lines.forEach((line, i) => {
      const m = /^(?:##\s*|[-*]\s+)(\d{4}-\d{2}-\d{2})\b/.exec(line)
      const day = m?.[1]
      if (day !== undefined) add(name, `line ${i + 1}`, day, '记账行日期晚于验收时刻（未来日期）')
    })
  }
  return findings
}
