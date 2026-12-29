// note-tree.ts — Agent Note 树的**结构唯一正本**（对齐 vendor/dsh/scripts/agent-note-tree.ts）。
//
// 为什么单列一份：上游把生命周期闭集、class 闭集与路径语法收在一个纯模块里，由
// `verify-agent-note-classification` / `verify-agent-note-format` / `verify-archived-agent-notes`
// 三个门禁共同 import——闭集只有一份，改一处即三处同步。本仓 2026-11-30 前把这三件事各自
// 写在 `c-notes.mjs` 的注释与正则里，出现过"README 说两层、门禁没扫嵌套"的静默逃逸。
//
// 路径语法（与上游同构）：`notes/{lifecycle}/{class}/yyyy-mm-dd-topic.md`
//   - lifecycle 闭集 = proposed / implemented / rejected；archived 是**并列的冻结树**，
//     路径同样是 `notes/archived/{class}/…`（"implemented" 故意缺席——只有已交付件能进冻结树）。
//   - class 闭集 = 六类（见 NOTE_CLASSES）；加一类是显式动作，要同时改本常量与 notes/README。
//   - 生命周期根下只允许应聘文件（README/AGENTS 宪章、归档清单 manifest.json）。
// 本模块是纯函数：不读门禁状态、不写盘、不 throw；违规以 errors 字符串数组返回，由门禁判红。

import { existsSync, lstatSync, readdirSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

/** notes/ 相对仓根的路径。 */
export const NOTE_ROOT_REL = 'notes'

/** 活跃生命周期闭集（顶层目录）。 */
export const NOTE_LIFECYCLES = ['proposed', 'implemented', 'rejected']

/** 冻结树目录名（与生命周期并列，不进 NOTE_LIFECYCLES——它不是可停留的生命周期）。 */
export const NOTE_ARCHIVE = 'archived'

/**
 * class 闭集（每个生命周期下的嵌套目录）。
 * 定义与判别条款的正本 = notes/README.md §分类；本数组是门禁唯一副本。
 * `refactor` 故意缺席：它与 `simplification` 重叠，后者的判别词"可观察行为是否改变"已覆盖。
 */
export const NOTE_CLASSES = ['feature', 'bug-fix', 'simplification', 'architecture', 'process', 'testing']

/** 生命周期根下允许的非 Note 文件。 */
const ROOT_ALLOWLIST = new Set(['README.md', 'AGENTS.md', 'manifest.json'])

const FILENAME = /^\d{4}-\d{2}-\d{2}-.+\.md$/

/** Agent Note 的一条可扫描事实（`rel` 仓内相对路径，`abs` 绝对路径）。 */
export interface NoteEntry {
  lifecycle: string
  cls: string
  rel: string
  date: string
  abs: string
}

/** 把一个绝对路径下的条目名按 POSIX 分隔符归一（报告一律用仓内相对路径）。 */
const posix = (path: string): string => path.split(sep).join('/')

/**
 * 遍历并校验 Agent Note 树。
 * @param {string} notesDir notes/ 的绝对路径
 * @returns {{notes: Array<{lifecycle: string, cls: string, rel: string, date: string, abs: string}>, errors: string[]}}
 */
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

/** 报告用：把绝对路径折成仓内相对路径。 */
export const noteRel = (notesDir: string, abs: string): string => posix(relative(join(notesDir, '..'), abs))
