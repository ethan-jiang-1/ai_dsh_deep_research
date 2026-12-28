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

  // ── dev-skill-format（.agents/skills/ 开发技能的 frontmatter name/description 以 "Use " 开头携带触发条件）──
  if (isGateActive('dev-skill-format')) {
    const gate = 'dev-skill-format'
    const dir = join(ROOT, '.agents', 'skills')
    if (!existsSync(dir)) fail(gate, '.agents/skills/ 缺席——开发技能层是入口链的一部分')
    else {
      const skills = readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory())
      if (skills.length === 0) fail(gate, '.agents/skills/ 下没有任何技能')
      for (const s of skills) {
        const file = join(dir, s.name, 'SKILL.md')
        if (!existsSync(file)) { fail(gate, `.agents/skills/${s.name}: 缺 SKILL.md`); continue }
        const text = readFileSync(file, 'utf8')
        const fm = /^---\n([\s\S]*?)\n---\n/.exec(text)
        if (fm === null) { fail(gate, `.agents/skills/${s.name}: 缺 frontmatter`); continue }
        const header = fm[1]
        const name = header === undefined ? undefined : /^name:\s*(\S+)\s*$/m.exec(header)?.[1]
        const desc = header === undefined ? undefined : /^description:\s*(.+)$/m.exec(header)?.[1]
        if (name !== s.name) fail(gate, `.agents/skills/${s.name}: frontmatter name=${String(name)} ≠ 目录名`)
        if (desc === undefined || !desc.startsWith('Use ')) {
          fail(gate, `.agents/skills/${s.name}: description 须以 "Use " 开头（携带触发分支；摘要不携带指令）`)
        }
      }
    }
  }
}
