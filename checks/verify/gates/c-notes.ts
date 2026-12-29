// c-notes.ts — 域 C · notes 与开发技能：合并后的 note-integrity 封印/树形门禁与 .agents/skills 形状。
// 共享助手住 ../context.ts；门禁登记表 = docs/reference/gates-ledger.generated.md。

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, fail, isGateActive, note } from '../context.ts'
import { NOTE_ARCHIVE, NOTE_CLASSES, NOTE_LIFECYCLES, walkNoteTree } from '../../lib/repo/note-tree.ts'
import { sealProblems } from '../../../tools/record/record-archive-seal.ts'

export function runC() {
  // ── note-integrity（Agent Note 目录树闭集 + 隐藏目录拦截 + 生命周期 AGENTS.md 在场 + 冻结层 sha256 封印与归档日期合法性）──
  if (isGateActive('note-integrity')) {
    const gate = 'note-integrity'
    const { notes: noteItems, errors } = walkNoteTree(join(ROOT, 'notes'))
    for (const error of errors) fail(gate, error)
    if (noteItems.length === 0 && errors.length === 0) {
      fail(gate, 'notes/ 下零篇 Note——扫描范围失效（防空语料）')
    } else if (errors.length === 0) {
      note(gate, `${noteItems.length} 篇 Note 结构一致（${NOTE_LIFECYCLES.join(' / ')} + ${NOTE_ARCHIVE}；class 闭集 = ${NOTE_CLASSES.length} 类）`)
    }

    const notesDir = join(ROOT, 'notes')
    if (existsSync(notesDir)) {
      for (const ent of readdirSync(notesDir, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue
        if (!existsSync(join(notesDir, ent.name, 'AGENTS.md'))) {
          fail(gate, `notes/${ent.name}/: 缺 AGENTS.md（生命周期宪章须自述时态、收件门与状态标记）`)
        }
      }
    }

    const problems = sealProblems(ROOT)
    if (problems.length === 0) {
      for (const item of noteItems) {
        if (item.lifecycle !== NOTE_ARCHIVE) continue
        const lines = readFileSync(item.abs, 'utf8').split('\n')
        if ((lines[2] ?? '') !== 'Status: implemented') {
          problems.push(`${item.rel}: 第 3 行须为 \`Status: implemented\``)
          continue
        }
        const m = /^Archived:\s*(\d{4})-(\d{2})-(\d{2})/.exec(lines[3] ?? '')
        if (!m) {
          problems.push(`${item.rel}: 第 4 行须为 \`Archived: YYYY-MM-DD\``)
          continue
        }
        const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
        const dt = new Date(Date.UTC(y, mo - 1, d))
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
          problems.push(`${item.rel}: 归档日期不是合法日历日（${m[1]}-${m[2]}-${m[3]}）`)
          continue
        }
        if (item.date > `${m[1]}-${m[2]}-${m[3]}`) {
          problems.push(`${item.rel}: 归档日期 ${m[1]}-${m[2]}-${m[3]} 早于文件名日期 ${item.date}——归档不能早于主题首提`)
        }
      }
    }
    for (const problem of problems) fail(gate, problem)
    if (problems.length === 0) note(gate, '冻结层封印一致（sha256 清单 + 归档元数据）')
  }
}
