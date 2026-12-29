// note-tree.ts — Agent Note 树的**结构唯一正本**（对齐 vendor/dsh/scripts/agent-note-tree.ts）。
//
import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
export const NOTE_ROOT_REL = 'notes'
export const NOTE_LIFECYCLES = ['proposed', 'implemented', 'rejected']
export const NOTE_ARCHIVE = 'archived'
export const NOTE_CLASSES = ['feature', 'bug-fix', 'simplification', 'architecture', 'process', 'testing']
const ROOT_ALLOWLIST = new Set(['README.md', 'AGENTS.md', 'manifest.json'])
const FILENAME = /^\d{4}-\d{2}-\d{2}-.+\.md$/
export interface NoteEntry {
  lifecycle: string
  cls: string
  rel: string
  date: string
  abs: string
}
const posix = (path: string): string => path.split(sep).join('/')
export function walkNoteTree(notesDir: string): { notes: NoteEntry[], errors: string[] } {
  const notes: NoteEntry[] = []
  const errors: string[] = []
  if (!existsSync(notesDir)) {
    return { notes, errors: [`structure: ${NOTE_ROOT_REL}/ 缺席——树形门禁失去扫描面（fail-loud）`] }
  }
  const lifecycles = [...NOTE_LIFECYCLES, NOTE_ARCHIVE]
  for (const entry of readdirSync(notesDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) {
      errors.push(`structure: ${NOTE_ROOT_REL}/${entry.name} — symlink 不允许（Note 树不得借 symlink 逃逸扫描，BUG-1234）`)
      continue
    }
    if (!entry.isDirectory()) {
      if (entry.name === 'INDEX.md') {
        errors.push('structure: notes/INDEX.md — 禁止集中索引（路径即清单；浏览 lifecycle/class 树或检索）')
        continue;
      }
      if (entry.name.endsWith('.md') && !ROOT_ALLOWLIST.has(entry.name)) {
        errors.push(`structure: ${NOTE_ROOT_REL}/${entry.name} — 根下只允许 README.md / AGENTS.md（Note 必须住 notes/<lifecycle>/<class>/）`)
      }
      continue
    }
    // 隐藏目录会让整批 Note 对下面的 walk 不可见（BUG-166/175 的同款失败形态）。
    if (!lifecycles.includes(entry.name)) {
      errors.push(`structure: ${NOTE_ROOT_REL}/${entry.name}/ — 未知生命周期目录（允许：${NOTE_LIFECYCLES.join(' / ')} + ${NOTE_ARCHIVE}）——目录里的 Note 会被扫描静默跳过`)
      continue;
    }
  }
  for (const lifecycle of lifecycles) {
    const lifecycleDir = join(notesDir, lifecycle)
    if (!existsSync(lifecycleDir)) {
      errors.push(`structure: ${NOTE_ROOT_REL}/${lifecycle}/ — 生命周期目录缺席（四层必须同时在场；空层合法）`)
      continue;
    }
    try {
      if (lstatSync(lifecycleDir).isSymbolicLink()) {
        errors.push(`structure: ${NOTE_ROOT_REL}/${lifecycle}/ — symlink 不允许（Note 树不得借 symlink 逃逸扫描，BUG-1234）`)
        continue
      }
    } catch { /* 下面的 readdir 会按既有错误面处理 */ }
    for (const entry of readdirSync(lifecycleDir, { withFileTypes: true })) {
      const relDir = `${NOTE_ROOT_REL}/${lifecycle}`
      if (entry.isSymbolicLink()) {
        errors.push(`structure: ${relDir}/${entry.name} — symlink 不允许（Note 树不得借 symlink 逃逸扫描，BUG-1234）`)
        continue
      }
      if (!entry.isDirectory()) {
        if (entry.name.endsWith('.md') && !ROOT_ALLOWLIST.has(entry.name)) {
          errors.push(`structure: ${relDir}/${entry.name} — Note 必须住 ${relDir}/<class>/（class 层是显式结构调整，不是可绕过的一层）`)
        }
        continue
      }
      const cls = entry.name
      if (!NOTE_CLASSES.includes(cls)) {
        errors.push(`structure: ${relDir}/${cls}/ — 未知 class 目录（允许：${NOTE_CLASSES.join(' / ')}）`)
        continue;
      }
      const classDir = join(lifecycleDir, cls)
      for (const child of readdirSync(classDir, { withFileTypes: true })) {
        const rel = `${relDir}/${cls}/${child.name}`
        if (child.isSymbolicLink()) {
          errors.push(`structure: ${rel} — symlink 不允许（Note 树不得借 symlink 逃逸扫描，BUG-1234）`)
          continue
        }
        if (child.isDirectory()) {
          errors.push(`structure: ${rel}/ — 禁止第四层（分组名没有闭集、移动成本高；上游明文"不做第四层"）`)
          continue;
        }
        if (!child.name.endsWith('.md')) continue
        if (!FILENAME.test(child.name)) {
          errors.push(`structure: ${rel} — 文件名须为 yyyy-mm-dd-topic.md（日期 = 主题首提日，不是实现/归档日）`)
          continue;
        }
        notes.push({ lifecycle, cls, rel, date: child.name.slice(0, 10), abs: join(classDir, child.name) })
      }
    }
  }
  return { notes, errors }
}
/**
 * 分类闭环：已交付/否决的 Note 需要一个 class；按仓内相对路径反查。
 * @param {ReturnType<typeof walkNoteTree>['notes']} notes
 * @returns {Map<string, string>} rel → class
 */
export function classIndex(notes: readonly NoteEntry[]): Map<string, string> {
  return new Map(notes.map((note): [string, string] => [note.rel, note.cls]))
}
export const noteRel = (notesDir: string, abs: string): string => posix(relative(join(notesDir, '..'), abs))
