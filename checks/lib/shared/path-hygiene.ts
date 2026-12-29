/**
 * path-hygiene — run bundle 的本机 home 绝对路径检测与可移植路径归一（纯文本/纯路径，不读盘）。
 * 为什么：run bundle 会被移交/归档；`/Users/<name>`、`/home/<name>`、`C:\Users\<name>`
 * 会把作者机器路径带出去，或在另一台机器断链。旧 bundle 按 epoch 豁免，新 bundle 由
 * checks/run-gates/path-hygiene.ts 显式检查。
 */
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
const HOME_PATH = /(?:^|[\s"'(（:：=`<[|,>]|file:\/\/(?:localhost)?\/?)(?:\/Users\/|\/home\/|[A-Z]:[\\/]{1,2}Users[\\/]{1,2})/i
const EVIDENCE_FILE_RE = /(?:^|\/)evidence\/[^/]+\.md$/
const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) || '')
export interface HomePathFinding {
  line: number
  text: string
}
export interface HomePathHit extends HomePathFinding {
  path: string
}
/**
 * 对 `evidence/*.md` 屏蔽 `## 原文摘录` 节内的 `>` 外部引文行（保留行号，不改变非引文行），
 * 解除与 evidence-audit 逐字摘录契约的 Catch-22（BUG-483）；frontmatter / 解读节 / 其它文件全量保留。
 */
export function stripEvidenceVerbatimQuotes(filePath: unknown, text: unknown): string {
  const raw = textOf(text)
  if (!EVIDENCE_FILE_RE.test(textOf(filePath).replace(/\\/g, '/'))) return raw
  // BUG-941：围栏里的 `## 其他` 不是节界——按掩码后的行判节，但仍返回原文行。
  const lines = raw.split(/\r\n?|\n/)
  const masked = maskMarkdownLines(raw)
  let inQuoteSec = false
  return lines.map((line, index) => {
    const visible = masked[index] ?? ''
    if (/^##\s/.test(visible)) { inQuoteSec = /^##\s*原文摘录/.test(visible); return line }
    return inQuoteSec && /^\s*>/.test(line) ? '' : line
  }).join('\n')
}
export function findHomePaths(text: unknown): HomePathFinding[] {
  return textOf(text).split('\n').flatMap((line, index) => (
    HOME_PATH.test(line) ? [{ line: index + 1, text: line.trim() }] : []
  ))
}
export function scanHomePaths(entries: ReadonlyArray<{ path: string, text: string }>): HomePathHit[] {
  return entries.flatMap(({ path, text }) => findHomePaths(stripEvidenceVerbatimQuotes(path, text)).map(finding => ({ path, ...finding })))
}
export function canonicalPathBestEffort(targetPath: string): string {
  const abs = resolve(targetPath)
  const pending: string[] = []
  let cur = abs
  while (!existsSync(cur)) {
    const parent = dirname(cur)
    if (parent === cur) return abs
    pending.unshift(basename(cur))
    cur = parent
  }
  try {
    return resolve(realpathSync(cur), ...pending)
  } catch {
    return abs
  }
}
export function portableBundlePath(path: unknown, bundleDir: string): string | null {
  const raw = textOf(path)
  if (raw === '') return ''
  const bundle = canonicalPathBestEffort(bundleDir)
  const realBase = basename(bundle)
  const lexicalBase = basename(resolve(bundleDir))
  // BUG-894：bundle 目录自身是 symlink（drt_x -> data-v2）时，身份标签取词法 drt_ 名，
  const labelBase = /^drt_/i.test(lexicalBase) ? lexicalBase : realBase
  const prefix = bundle.endsWith(sep) ? bundle : `${bundle}${sep}`
  const normalized = raw.replace(/\\/g, '/')
  const isWinAbs = /^[A-Za-z]:\//.test(normalized)
  if (!isAbsolute(normalized) && !isWinAbs) {
    if (normalized.split('/').includes('..')) return null
    let inner = normalized
    if (normalized === realBase || normalized === lexicalBase) inner = ''
    else if (normalized.startsWith(`${realBase}/`)) inner = normalized.slice(realBase.length + 1)
    else if (normalized.startsWith(`${lexicalBase}/`)) inner = normalized.slice(lexicalBase.length + 1)
    if (inner === '') return labelBase
    const target = canonicalPathBestEffort(resolve(bundleDir, inner))
    if (!target.startsWith(prefix)) return null
    const rel = target.slice(prefix.length).split(sep).join('/')
    return `${labelBase}/${rel}`
  }
  if (isWinAbs && !/^[A-Za-z]:[\\/]/.test(bundleDir)) return null
  const target = canonicalPathBestEffort(normalized)
  if (!target.startsWith(prefix)) return null
  const rel = target.slice(prefix.length).split(sep).join('/')
  return `${labelBase}/${rel}`
}
/** BUG-868：交付物文本扩展面——含 HTML 与大小写不敏感后缀；递归入口 CLI 与测试共用。 */
export const PATH_HYGIENE_TEXT_EXT = /\.(?:md|json|txt|ya?ml|html?)$/i
export function collectPathHygieneFiles(root: string): string[] {
  const files: string[] = []
  const walk = (dir: string, prefix = ''): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      if (ent.name === '.git' || ent.name === 'node_modules') continue
      const rel = prefix === '' ? ent.name : `${prefix}/${ent.name}`
      if (ent.isSymbolicLink()) continue
      if (ent.isDirectory()) { walk(join(dir, ent.name), rel); continue }
      if (PATH_HYGIENE_TEXT_EXT.test(ent.name)) files.push(rel)
    }
  }
  walk(root)
  return files
}
