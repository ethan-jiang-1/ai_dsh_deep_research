/**
 * path-hygiene — run bundle 的本机 home 绝对路径检测与可移植路径归一（纯文本/纯路径，不读盘）。
 * 为什么：run bundle 会被移交/归档；`/Users/<name>`、`/home/<name>`、`C:\Users\<name>`
 * 会把作者机器路径带出去，或在另一台机器断链。旧 bundle 按 epoch 豁免，新 bundle 由
 * checks/run-gates/path-hygiene.ts 显式检查。
 */
import { realpathSync } from 'node:fs'
import { basename, isAbsolute, resolve, sep } from 'node:path'

const HOME_PATH = /(?:^|[\s"'(（:：=`]|file:\/\/\/?)(?:\/Users\/|\/home\/|[A-Za-z]:\\Users\\)/
const EVIDENCE_FILE_RE = /(?:^|\/)evidence\/[^/]+\.md$/

/** unknown → 文本：字符串原样，其余走 JSON 序列化（不做 Object 默认 `[object Object]` 隐式转换）。
 *  非 shared textOf：null → `'null'`（shared 版给空串），保持既有输出。 */
const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) || '')

/** 一条本机 home 路径命中（`line` 1-based；`text` 已 trim）。 */
export interface HomePathFinding {
  line: number
  text: string
}

/** 带文件路径的命中（scanHomePaths 的投影）。 */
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
  let inQuoteSec = false
  return raw.split('\n').map((line) => {
    if (/^##\s/.test(line)) { inQuoteSec = /^##\s*原文摘录/.test(line); return line }
    return inQuoteSec && /^\s*>/.test(line) ? '' : line
  }).join('\n')
}

/** 返回 [{ line, text }]；行号 1-based。 */
export function findHomePaths(text: unknown): HomePathFinding[] {
  return textOf(text).split('\n').flatMap((line, index) => (
    HOME_PATH.test(line) ? [{ line: index + 1, text: line.trim() }] : []
  ))
}

/** 扫描 { path, text } 列表，返回带路径的 findings（豁免 evidence/*.md `## 原文摘录` 外部引文行）。 */
export function scanHomePaths(entries: ReadonlyArray<{ path: string, text: string }>): HomePathHit[] {
  return entries.flatMap(({ path, text }) => findHomePaths(stripEvidenceVerbatimQuotes(path, text)).map(finding => ({ path, ...finding })))
}

/**
 * 把 present/回执里的路径归一成「bundle 内可移植标签」。
 * - 已是 `drt_<slug>/…` 标签：原样返回（幂等）。
 * - 其它相对路径：resolve 到 bundleDir 后做包含性检查；含 `..` 段一律 null（逃逸不猜）。
 * - bundle 内绝对路径：`drt_<slug>/<相对路径>`（vendor `present` 记录的是绝对路径）。
 * - bundle 外绝对路径 / 相对逃逸：null——调用方必须拒收（门② / repair 同源）。
 * @param {string} path 原始路径。
 * @param {string} bundleDir bundle 根（绝对或可解析）。
 * @returns {string|null} 可移植标签或 null。
 */
export function portableBundlePath(path: unknown, bundleDir: string): string | null {
  const raw = textOf(path)
  if (raw === '') return ''
  // 同一目录可能经 symlink 访问：present 记的是 realpath，bundleDir 可能不是——两侧都先
  // realpath（不存在的目标回落 resolve），否则会把自己的交付判成「bundle 外」。
  const realOrResolve = (value: string) => { try { return realpathSync(value) } catch { return resolve(value) } }
  const normalized = raw.replace(/\\/g, '/')
  if (!isAbsolute(normalized)) {
    if (normalized.split('/').includes('..')) return null
    const base = basename(resolve(bundleDir))
    if (normalized === base || normalized.startsWith(`${base}/`)) return normalized
    const bundle = realOrResolve(bundleDir)
    const target = realOrResolve(resolve(bundleDir, normalized))
    const prefix = bundle.endsWith(sep) ? bundle : `${bundle}${sep}`
    if (!target.startsWith(prefix)) return null
    const rel = target.slice(prefix.length).split(sep).join('/')
    return `${base}/${rel}`
  }
  const bundle = realOrResolve(bundleDir)
  const target = realOrResolve(normalized)
  const prefix = bundle.endsWith(sep) ? bundle : `${bundle}${sep}`
  if (!target.startsWith(prefix)) return null
  const rel = target.slice(prefix.length).split(sep).join('/')
  return `${basename(bundle)}/${rel}`
}
