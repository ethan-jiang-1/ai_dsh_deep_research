// shipped-surface.ts — 发布面自足判据的唯一正本（BUG-219…239 类级）。
//
//      反斜杠）再判根——前缀不能成为绕过（BUG-230）；裸根按开发根闭集判。`docs/` `notes/`
//      （入口本身带相对 import；只带入口会让消费者 TS2307，BUG-239）；tarball 顶层 = 允许集。
//   ③ 源侧覆盖：keyless 扫描集由 `files` 允许集派生（不再手工挑目录，BUG-231），并由 pack.e2e
import { posix } from 'node:path'
import { textOfStrict } from '../shared/unknown-readers.ts'
export const FREE_DEV_ROOTS = Object.freeze(['checks', 'tests', 'tools', 'probes', '_backlog', '_dist', '.agents', 'src', 'packages'])
export const AMBIGUOUS_DEV_ROOTS = Object.freeze({
  docs: /^(?:contracts|guides|reference|assets|README|AGENTS|architecture|decisions|testing|policy|design|postmortem|terms|evaluation|project-map|00-index|external-materials|discipline-map)(?:[/.]|$)/,
  notes: /^(?:implemented|archived|proposed|rejected|README)(?:[/.]|$)/,
  runtime: /^(?:harness-home|smoke-workspace|instances|scenes|ci-home|ci-state|build)(?:[/.]|$)/,
  vendor: /^dsh(?:[/.]|$)/,
  snapshots: /^(?:replay|README)(?:[/.]|$)/,
  drafts: /^[A-Za-z0-9._-]+\.(?:md|json|mjs|ts|sh)$/,
})
const ALL_ROOTS = [...FREE_DEV_ROOTS, ...Object.keys(AMBIGUOUS_DEV_ROOTS)]
const AMBIGUOUS_ROOTS_BY_KEY: Readonly<Record<string, RegExp>> = AMBIGUOUS_DEV_ROOTS
const TOKEN_ROOTS = [...ALL_ROOTS, 'research-workspace']
const PATH_TOKEN = new RegExp(
  `(?<![A-Za-z0-9_-])((?:\\.{1,2}\\/)*\\/?(?:${TOKEN_ROOTS.join('|')})\\/[A-Za-z0-9_.\\/-]*)`,
  'g',
)
const DEV_INSTANCE = /(?<![A-Za-z0-9_./-])research-workspace(?![A-Za-z0-9_])/g
export interface PackManifest {
  files?: readonly string[]
  exports?: Readonly<Record<string, unknown>>
}
export interface ShippedTextFile {
  path: string
  text: string
}
export function normalizeRef(raw: unknown): string {
  return String(raw).replace(/\\/g, '/').replace(/^(?:\.{1,2}\/)+/, '').replace(/^\/+/, '')
}
const DSH_TOOL_EVENT_TOKENS = new Set(['tools/pre-execute', 'tools/execute', 'tools/post-execute', 'tools/result'])
const tokenIsDevRef = (token: string): boolean => {
  if (DSH_TOOL_EVENT_TOKENS.has(token)) return false
  const [root = '', ...restParts] = token.split('/')
  const rest = restParts.join('/')
  if (root === 'research-workspace') return true
  if (FREE_DEV_ROOTS.includes(root)) return true
  if (rest === '') return false // 歧义根的裸目录名是讨论，不是引用
  if (root === 'drafts' && rest === 'final.md') return false // run bundle 合法过程中的 drafts/final.md
  const ambiguous = AMBIGUOUS_ROOTS_BY_KEY[root]
  return (ambiguous !== undefined && ambiguous.test(rest)) || /^[A-Za-z0-9_-]+\.(?:md|json|mjs|ts|sh)$/.test(rest)
}
export function devRefsOf(text: unknown): Array<{ line: number, ref: string }> {
  const out: Array<{ line: number, ref: string }> = []
  for (const [index, line0] of textOfStrict(text).split('\n').entries()) {
    const line = line0.replace(/https?:\/\/\S+/g, ' ').replace(/\\/g, '/')
    const seen = new Set<string>()
    for (const m of line.matchAll(PATH_TOKEN)) {
      const ref = normalizeRef(m[1])
      if (!tokenIsDevRef(ref) || seen.has(ref)) continue
      seen.add(ref)
      out.push({ line: index + 1, ref })
    }
    for (const m of line.matchAll(DEV_INSTANCE)) {
      const ref = m[0]
      if (seen.has(ref)) continue
      seen.add(ref)
      out.push({ line: index + 1, ref })
    }
  }
  return out
}
export function shippedTextIssues(files: readonly ShippedTextFile[]): string[] {
  const issues: string[] = []
  for (const { path, text } of files) {
    for (const { line, ref } of devRefsOf(text)) issues.push(`${path}:${line} 随包文本引用开发面 ${ref}`)
  }
  return issues
}
export function readmeUserSectionIssues(text: unknown): string[] {
  const withoutFolds = textOfStrict(text).replace(/<details>[\s\S]*?<\/details>/g, block => block.replace(/[^\n]/g, ' '))
  const issues: string[] = []
  for (const { line, ref } of devRefsOf(withoutFolds)) issues.push(`README 用户段引用开发面 ${ref}（第 ${line} 行）`)
  const COMMAND = /(?:^|[\s`(（])(?:pnpm\s+(?:install|add|remove|exec|dlx|run|test|verify|build|pack|publish|link|unlink|update|why|list|outdated|store|env|config|setup)\b|npm\s+pack\b|node\s+(?:checks|tests|tools)\/|source\s+tools\/)/
  for (const [index, line] of withoutFolds.split('\n').entries()) {
    const m = COMMAND.exec(line)
    if (m) issues.push(`README 用户段出现开发命令「${m[0].trim()}」（第 ${index + 1} 行）——维护者动作放 <details> 折叠段`)
  }
  return issues
}
export const SHIPPED_TEXT_EXT = /\.(?:md|mjs|cjs|js|ts|tsx|json|ya?ml)$/
export function matchesFilesPattern(rel: string, pattern: string): boolean {
  const p = pattern.replace(/^!/, '')
  if (p.endsWith('/**')) {
    const base = p.slice(0, -3)
    return rel === base || rel.startsWith(`${base}/`)
  }
  if (p.includes('*')) {
    const re = new RegExp(`^${p.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')}$`)
    return re.test(rel)
  }
  return rel === p
}
export function isShippedFile(rel: string, pkg: PackManifest | null | undefined): boolean {
  const entries: readonly string[] = Array.isArray(pkg?.files) ? pkg.files : []
  const positive = entries.filter(entry => !entry.startsWith('!'))
  const negative = entries.filter(entry => entry.startsWith('!'))
  return positive.some(p => matchesFilesPattern(rel, p)) && !negative.some(p => matchesFilesPattern(rel, p))
}
export function shippedSourceFilesOf(pkg: PackManifest | null | undefined, allFiles: readonly string[]): string[] {
  return allFiles
    .filter(rel => rel !== 'package.json')
    .filter(rel => !rel.startsWith('lib/') && SHIPPED_TEXT_EXT.test(rel) && isShippedFile(rel, pkg))
    .sort()
}
type ExportTargetSpec = {
  default?: unknown
  types?: unknown
}
function isExportTargetSpec(value: unknown): value is ExportTargetSpec {
  return value !== null && typeof value === 'object'
}
export function typeEntryPathsOf(pkg: PackManifest | null | undefined): string[] {
  const entries: string[] = []
  for (const value of Object.values(pkg?.exports ?? {})) {
    if (!isExportTargetSpec(value) || typeof value.types !== 'string') continue
    entries.push(value.types.replace(/^\.\//, ''))
  }
  return [...new Set(entries)].sort()
}
const resolveTypeSpecifier = (fromRel: string, spec: string, exists: (rel: string) => boolean): string | undefined => {
  const base = posix.normalize(posix.join(posix.dirname(fromRel), spec))
  const candidates = [base]
  if (/\.tsx?$/.test(base)) candidates.push(base.replace(/\.tsx?$/, '.d.ts'))
  if (base.endsWith('.js')) candidates.push(base.replace(/\.js$/, '.d.ts'))
  candidates.push(`${base}.d.ts`, `${base}/index.d.ts`)
  return candidates.find(candidate => exists(candidate))
}
export function typeClosureOf(
  pkg: PackManifest | null | undefined,
  { read, exists }: { read: (rel: string) => string, exists: (rel: string) => boolean },
): { entries: string[], files: string[], unresolved: string[] } {
  const entries = typeEntryPathsOf(pkg)
  const seen = new Set<string>()
  const unresolved: string[] = []
  const queue = [...entries]
  while (queue.length > 0) {
    const rel = queue.pop()
    if (rel === undefined) continue
    if (seen.has(rel)) continue
    if (!exists(rel)) { unresolved.push(rel); continue }
    seen.add(rel)
    for (const m of read(rel).matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      const spec = m[1] ?? ''
      const target = resolveTypeSpecifier(rel, spec, exists)
      if (target === undefined) unresolved.push(`${rel} → ${spec}`)
      else queue.push(target)
    }
  }
  return { entries, files: [...seen].sort(), unresolved }
}
export function filesAllowlistIssues(
  pkg: PackManifest | null | undefined,
  { typeClosure }: { typeClosure?: readonly string[] | undefined } = {},
): string[] {
  const files: readonly string[] = Array.isArray(pkg?.files) ? pkg.files : []
  const positives = files.filter(entry => typeof entry === 'string' && !entry.startsWith('!'))
  const issues: string[] = []
  for (const entry of positives) {
    if (entry === 'lib/**' || entry.startsWith('lib/types/**') || entry.startsWith('lib/types/*')) {
      issues.push(`files 的「${entry}」是广模式——公开类型面必须逐文件列出（发布清单 = exports.types 可达闭包的反投影）`)
    }
  }
  const typeEntries = typeEntryPathsOf(pkg)
  if (typeEntries.length === 0) issues.push('exports 没有任何 *.types 入口——类型面合同缺席')
  const expectedTypes = typeClosure ?? typeEntries
  for (const entry of expectedTypes) {
    if (!positives.includes(entry)) issues.push(`files 缺公开类型文件 ${entry}（exports.types 可达闭包成员）`)
  }
  if (typeClosure === undefined) {
    issues.push('类型闭包未提供——入口带相对 import 时会漏发依赖（BUG-239）；调用方须传 typeClosureOf(...).files')
  }
  const allowedLib = new Set(['lib/*.js', ...expectedTypes])
  for (const entry of positives) {
    if (entry.startsWith('lib/') && !allowedLib.has(entry)) {
      issues.push(`files 的 lib 允许项「${entry}」不是入口/闭包成员（允许 = lib/*.js + ${expectedTypes.length} 个类型文件）`)
    }
  }
  return issues
}
export function typeSetIssues(actualPaths: readonly string[], expectedPaths: readonly string[]): string[] {
  const expected = new Set(expectedPaths)
  const actual = new Set(actualPaths.filter(p => p.endsWith('.d.ts')))
  const issues = []
  for (const path of [...actual].sort()) if (!expected.has(path)) issues.push(`tarball 多出非公开类型文件 ${path}`)
  for (const path of [...expected].sort()) if (!actual.has(path)) issues.push(`tarball 缺公开类型文件 ${path}`)
  return issues
}
export const ALLOWED_TOP_LEVEL = Object.freeze([
  'LICENSE', 'README.md', 'README.zh.md', 'package.json', 'icon.svg', 'cordis.patch.yml', 'core.patch.yml',
  'content', 'presets', 'workers', 'scripts', 'lib',
  'locale', 'locale-content', 'locale-startup', 'locale-fetch-fallback', 'locale-method-library', 'locale-review-readiness', 'locale-research-tools', 'locale-evidence-tool', 'locale-defaults', 'locale-guards',
])
export function topLevelIssues(entries: readonly string[]): string[] {
  const top = new Set(entries.map(entry => entry.split('/')[0] ?? ''))
  return [...top].filter(name => !ALLOWED_TOP_LEVEL.includes(name)).sort()
    .map(name => `tarball 顶层出现未登记条目 ${name}（允许集 = ${ALLOWED_TOP_LEVEL.join(' / ')}）`)
}
export function runtimeJsPathsOf(pkg: PackManifest | null | undefined): string[] {
  const out = new Set<string>()
  for (const spec of Object.values(pkg?.exports ?? {})) {
    const target = typeof spec === 'string' ? spec : isExportTargetSpec(spec) ? spec.default : undefined
    if (typeof target === 'string' && /^\.\/lib\/[^/]+\.js$/.test(target)) {
      out.add(target.slice(2))
    }
  }
  return [...out].sort()
}
export function packSpecifiersOf(yamlTexts: readonly string[], packName = 'dsh-deep-research-pack'): string[] {
  const escaped = packName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const re = new RegExp(`^\\s*name:\\s*['"]?(${escaped}(?:\\/[a-z0-9-]+)?)['"]?\\s*$`, 'gm')
  const specs = new Set<string>()
  for (const text of yamlTexts) {
    for (const m of text.matchAll(re)) {
      if (m[1] !== undefined) specs.add(m[1])
    }
  }
  return [...specs].sort()
}
export function insertedRowIdsOf(yamlTexts: readonly string[]): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const text of yamlTexts) {
    const lines = text.split('\n')
    let inInsert = false
    for (const line of lines) {
      if (/^- insert:\s*$/.test(line)) { inInsert = true; continue }
      if (line.startsWith('- ')) { inInsert = false; continue }
      if (!inInsert) continue
      const m = /^ {4}- id:\s*([a-z0-9-]+)\s*$/.exec(line)
      const id = m?.[1]
      if (id !== undefined && !seen.has(id)) {
        seen.add(id)
        ids.push(id)
      }
    }
  }
  return ids
}
export function displayMetaTargetsOf(
  specifiers: readonly string[],
  pkg: PackManifest | null | undefined,
  packName = 'dsh-deep-research-pack',
): Array<{ spec: string, localeKey: string, iconKey: string, localeDir: string, filesGlob: string }> {
  const exportsMap = pkg?.exports ?? {}
  return specifiers.map((spec) => {
    const sub = spec === packName ? '' : spec.slice(packName.length)
    const localeKey = `.${sub}/locale/*.json`
    const iconKey = `.${sub}/icon`
    const rawTarget = typeof exportsMap[localeKey] === 'string' ? exportsMap[localeKey] : null
    const dirMatch = rawTarget === null ? null : /^\.\/([^/]+)\/\*\.json$/.exec(rawTarget)
    const localeDir = dirMatch?.[1] ?? (sub === '' ? 'locale' : `locale-${sub.slice(1)}`)
    return { spec, localeKey, iconKey, localeDir, filesGlob: `${localeDir}/**` }
  })
}
