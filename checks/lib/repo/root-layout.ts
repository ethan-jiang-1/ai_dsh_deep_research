// root-layout.ts — 根目录 tracked 顶层白名单判据（消费者 = verify 门禁 `root-layout`）。
//
import { isRecord } from '../shared/unknown-readers.ts'
export interface RootLayoutSource {
  tracked: readonly string[]
  registry: unknown
  readNote: (rel: string) => string | null
  minTrackedTopLevel?: number
  minEntries?: number
}
export interface RootLayoutEntry {
  path: string
  kind: 'dir' | 'file' | null
  role: string
  approved: string
  note: string
}
const TOP_LEVEL_KEYS = new Set(['_note', 'freeze', 'note', 'entries'])
const ENTRY_KEYS = new Set(['path', 'kind', 'role', 'approved', 'note'])
const NOTE_PREFIX = 'notes/implemented/'
const DEFAULT_MIN = 10
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const typeNameOf = (value: unknown): string =>
  value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const m = ISO_DATE.exec(value)
  if (m === null) return false
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}
export interface TopLevelShape {
  top: string[]
  dirs: Set<string>
  files: Set<string>
}
export function topLevelShape(tracked: readonly string[]): TopLevelShape {
  const dirs = new Set<string>()
  const files = new Set<string>()
  for (const raw of tracked) {
    const norm = raw.split('\\').join('/')
    if (norm === '') continue
    const slash = norm.indexOf('/')
    if (slash === -1) files.add(norm)
    else dirs.add(norm.slice(0, slash))
  }
  return { top: [...new Set([...dirs, ...files])].sort(), dirs, files }
}
const noteMentions = (text: string, path: string): boolean =>
  text.includes(`\`${path}\``) || text.includes(`\`${path}/\``)
export function rootLayoutProblems(source: RootLayoutSource): string[] {
  const problems: string[] = []
  const shape = topLevelShape(source.tracked)
  const minTop = source.minTrackedTopLevel ?? DEFAULT_MIN
  const minEntries = source.minEntries ?? DEFAULT_MIN
  if (shape.top.length < minTop) {
    problems.push(`防空语料：git ls-files 只解析到 ${shape.top.length} 个顶层条目（下限 ${minTop}）——扫描面被收窄，fail-loud`)
  }
  if (!isRecord(source.registry)) {
    return [...problems, `checks/root-layout.json 顶层必须是对象（当前 ${typeNameOf(source.registry)}）——登记簿不可判即红`]
  }
  const registry = source.registry
  for (const key of Object.keys(registry)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      problems.push(`checks/root-layout.json 出现未知键「${key}」——允许 = ${[...TOP_LEVEL_KEYS].join(' / ')}（拼错会被静默忽略，故 fail-loud）`)
    }
  }
  const freeze = registry.freeze
  if (!isCalendarDate(freeze)) {
    problems.push(`checks/root-layout.json: freeze 必须是合法日历日 YYYY-MM-DD（当前 ${JSON.stringify(freeze)}）`)
  }
  const fallbackNote = typeof registry.note === 'string' ? registry.note : ''
  if (!fallbackNote.startsWith(NOTE_PREFIX) || !fallbackNote.endsWith('.md')) {
    problems.push(`checks/root-layout.json: note 必须是冻结基线的决策 Note（${NOTE_PREFIX}….md）——缺省 Note 是无批准证据条目的兜底`)
  }
  const rawEntries = registry.entries
  if (!Array.isArray(rawEntries)) {
    return [...problems, 'checks/root-layout.json: 缺 entries 数组——白名单为空等于根目录全开']
  }
  if (rawEntries.length < minEntries) {
    problems.push(`防空语料：根目录白名单只有 ${rawEntries.length} 条（下限 ${minEntries}）——范围被收窄，fail-loud`)
  }
  const declared: RootLayoutEntry[] = []
  const seen = new Map<string, number>()
  rawEntries.forEach((raw, index) => {
    const where = `checks/root-layout.json: entries[${index}]`
    if (!isRecord(raw)) {
      problems.push(`${where} 必须是对象（当前 ${typeNameOf(raw)}）`)
      return
    }
    for (const key of Object.keys(raw)) {
      if (!ENTRY_KEYS.has(key)) {
        problems.push(`${where} 出现未知键「${key}」——允许 = ${[...ENTRY_KEYS].join(' / ')}`)
      }
    }
    const path = raw.path
    if (typeof path !== 'string' || path === '' || path === '.' || path === '..' || path.includes('/')) {
      problems.push(`${where} 的 path 必须是单个顶层名（不含 "/"，当前 ${JSON.stringify(path)}）`)
      return
    }
    const prior = seen.get(path)
    if (prior !== undefined) {
      problems.push(`${where} 重复登记「${path}」（首次出现在 entries[${prior}]）`)
      return
    }
    seen.set(path, index)
    const kind = raw.kind === 'dir' ? 'dir' : raw.kind === 'file' ? 'file' : null
    if (kind === null) {
      problems.push(`${where} 的 kind 必须是 "dir" | "file"（当前 ${JSON.stringify(raw.kind)}）`)
    }
    const role = raw.role
    if (typeof role !== 'string' || role.trim().length < 2) {
      problems.push(`${where} 缺 role——用一句话说清这一条目在根目录里担什么职责（后续读者靠它判断该不该动）`)
    }
    const approved = raw.approved ?? freeze
    if (!isCalendarDate(approved)) {
      problems.push(`${where} 的 approved 必须是合法日历日 YYYY-MM-DD（当前 ${JSON.stringify(raw.approved)}）`)
    } else if (isCalendarDate(freeze) && approved < freeze) {
      problems.push(`${where} 的 approved（${approved}）早于 freeze（${freeze}）——冻结基线之前不存在待登记的根条目`)
    }
    const note = typeof raw.note === 'string' ? raw.note : fallbackNote
    const noteValid = note.startsWith(NOTE_PREFIX) && note.endsWith('.md') && !note.includes('..') && !note.includes('\\')
    if (!noteValid) {
      problems.push(`${where} 的 note 必须是 ${NOTE_PREFIX} 下一篇不含 .. 的 .md 决策 Note（当前 ${JSON.stringify(raw.note)}）——新增条目不得沿用冻结 Note`)
    }
    declared.push({
      path,
      kind,
      role: typeof role === 'string' ? role : '',
      approved: typeof approved === 'string' ? approved : '',
      note: noteValid ? note : '',
    })
  })
  for (const entry of declared) {
    const isDir = shape.dirs.has(entry.path)
    const isFile = shape.files.has(entry.path)
    if (!isDir && !isFile) {
      problems.push(`checks/root-layout.json 登记了「${entry.path}」但 tracked 面不存在——幽灵条目：删掉登记，或把它补回 tracked 面（新增须先与人类商量）`)
      continue
    }
    if (entry.kind === 'dir' && !isDir) {
      problems.push(`「${entry.path}」登记为 dir，但 tracked 面只有同名根文件——kind 与盘上形态不一致`)
    }
    if (entry.kind === 'file' && !isFile) {
      problems.push(`「${entry.path}」登记为 file，但 tracked 面是目录——kind 与盘上形态不一致`)
    }
    if (entry.note === '') continue
    const noteText = source.readNote(entry.note)
    if (noteText === null) {
      problems.push(`「${entry.path}」的批准 Note 不在暂存面或不可读：${entry.note}——先与人类商量，再写一篇用反引号点名该路径的 implemented Note，并与条目同变更 git add（本门禁只判将被提交的快照）`)
      continue
    }
    if (!noteMentions(noteText, entry.path)) {
      problems.push(`「${entry.path}」的批准 Note 未用反引号点名该路径：${entry.note}——须出现 \`${entry.path}\` 或 \`${entry.path}/\`，并写明它为什么进根目录（"已批准"不能靠借别的 Note 的批文）`)
    }
  }
  const registered = new Set(declared.map(entry => entry.path))
  for (const top of shape.top) {
    if (registered.has(top)) continue
    const isDir = shape.dirs.has(top)
    problems.push(`根目录出现未登记 tracked ${isDir ? '目录' : '文件'}「${top}${isDir ? '/' : ''}」——根目录是冻结面：新增 / 改名 / 删除必须先与人类商量，同意后在 checks/root-layout.json 登记（path / kind / role / approved + 点名该路径的决策 Note）再同变更落盘（正本 = docs/contracts/git-boundary.md）`)
  }
  return problems
}
export function rootUntrackedProblems(source: {
  readonly untracked: readonly string[]
  readonly registry: unknown
}): string[] {
  const registered = new Set<string>()
  if (isRecord(source.registry) && Array.isArray(source.registry.entries)) {
    for (const entry of source.registry.entries) {
      if (isRecord(entry) && typeof entry.path === 'string') registered.add(entry.path)
    }
  }
  const shape = topLevelShape(source.untracked)
  const problems: string[] = []
  for (const top of shape.top) {
    if (registered.has(top)) continue
    const isDir = shape.dirs.has(top)
    problems.push(
      `根目录出现未登记 untracked ${isDir ? '目录' : '文件'}「${top}${isDir ? '/' : ''}」——根目录是冻结面：`
      + '未批准的临时/输出目录不得落根，请移到 runtime/（gitignored）或 $TMPDIR；确需根条目先与人类商量并登记 checks/root-layout.json',
    )
  }
  return problems
}
