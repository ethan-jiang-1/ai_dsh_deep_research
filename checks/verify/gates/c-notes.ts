// c-notes.ts — 域 C · notes 与开发技能：决定记录的骨架/状态/毕业纪律与 .agents/skills 形状。
//
// 从 2026-10-27 卫生轮前的单文件 verify.ts 原样切出（判据与文案逐字未改）；共享助手住
// ../context.ts。改本域门禁只需读本文件——域切分 = docs/testing.md §L0 表的 A–F 分组。

import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, fail, isGateActive, note, trackedFiles } from '../context.ts'
import { maskFencedCode } from '../../lib/repo/note-scan.ts'
import { noteOwnerProblems } from '../../lib/repo/note-owner.ts'
import { NOTE_ARCHIVE, NOTE_CLASSES, NOTE_LIFECYCLES, walkNoteTree } from '../../lib/repo/note-tree.ts'
import { sealProblems } from '../../../tools/record/record-archive-seal.ts'
import { scanMarkdownFences } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'

export function runC() {
// ── note-tree（Agent Note 树形闭集 / class / 深度 / 文件名——对齐 vendor scripts/agent-note-tree.ts，2026-11-30）──
// 结构正本 = checks/lib/repo/note-tree.ts（生命周期闭集、class 六类闭集、路径语法只存这一份；
// 归档面与格式面共用同一 walker——上游把这三处收在一个纯模块里，正是为了避免"README 说三层、
// 门禁只扫两层"的静默分歧）。
// 为什么 2026-11-30 变：本仓此前"深度固定两层、不引入 class 层"是有意偏离（2026-10-10 阈值重估、
// 2026-11-13 复核维持）。用户同日裁定不再走独立路径、与上游完全对齐：class 轴是上游"路径即元数据"
// 的第二维，browse 与按类审阅都靠它；闭集由门禁咬住，加层才是显式结构调整。
  if (isGateActive('note-tree')) {
    const gate = 'note-tree'
  const { notes, errors } = walkNoteTree(join(ROOT, 'notes'))
  for (const error of errors) fail(gate, error)
  if (notes.length === 0 && errors.length === 0) {
      fail(gate, 'notes/ 下零篇 Note——扫描范围失效（防空语料）')
  } else if (errors.length === 0) {
      note(gate, `${notes.length} 篇 Note 结构一致（${NOTE_LIFECYCLES.join(' / ')} + ${NOTE_ARCHIVE}；class 闭集 = ${NOTE_CLASSES.length} 类）`)
    for (const lifecycle of NOTE_LIFECYCLES) {
        const lDir = join(ROOT, 'notes', lifecycle)
      if (!existsSync(lDir)) continue
      for (const ent of readdirSync(lDir, { withFileTypes: true })) {
          if (!ent.isDirectory()) continue
        if (readdirSync(join(lDir, ent.name)).length === 0) {
            note(gate, `notes/${lifecycle}/${ent.name}/ 为空类目目录——若无待办提案可 rmdir 清理避免空壳堆积`)
        }
        }
      }
    }
  }

  // ── note-format（Agent Note 文件格式——对齐 vendor scripts/verify-agent-note-format.ts，2026-11-30）──
  // 合同正本 = notes/README.md §文件格式；本门禁逐条照抄上游判据：
  //   ① 头部四行精确：`# Agent Note: <标题>` / 空 / `Status: <状态>` / 空，状态与生命周期互验且全文件唯一；
  //   ② 首节必须是 `## Problem`（动机写到自己能独立成立）；
  //   ③ 生命周期必需节：proposed = Proposal/Acceptance criteria/Risks；implemented = Decision/Consequences；
  //      rejected = Proposal；
  //   ④ implemented 禁提案期标题（Proposal/Plan/Migration plan/Acceptance criteria 及其中文等价）；
  //   ⑤ 每篇必带 `## Alternatives considered`——**没记击败了什么的决定会重开讼**；格式改造前（本仓 =
  //      2026-11-30）且确实无法重建替代方案的历史件，用上游同一行精确注释替代，且该注释只对前格式件有效。
  //   ⑥ 第三态退场：活跃层行首 `> 历史注记` banner 判红（冻结层保留原形状）；反引号/围栏内的引文放行。
  // 退役形态：`> 状态：` banner 是 2026-11-30 前的私有 token，活跃层出现即红（冻结层保留原形状）。
  if (isGateActive('note-format')) {
    const gate = 'note-format'
  const FORMAT_ADOPTED = '2026-11-30'
  const GRANDFATHER = '<!-- agent-note-format: alternatives-not-recorded (pre-format Agent Note) -->'
  const STATUS: Record<string, RegExp> = {
      proposed: /^Status: proposed$/,
      implemented: /^Status: implemented$/,
      rejected: /^Status: rejected — .+$/,
    };
    const REQUIRED: Record<string, string[]> = {
      proposed: ['## Proposal', '## Acceptance criteria', '## Risks'],
      implemented: ['## Decision', '## Consequences'],
      rejected: ['## Proposal'],
    };
    const BANNED_IMPLEMENTED = /^## (?:Proposal\b|Plan\b|Migration plan\b|Acceptance criteria\b|方案\s*$|计划\s*$|迁移计划\s*$|验收标准\s*$)/i
  const { notes } = walkNoteTree(join(ROOT, 'notes'))
  for (const item of notes) {
      if (item.lifecycle === NOTE_ARCHIVE) continue // 冻结层保留封印时形状，不追改
    const rel = item.rel
    const text = readFileSync(item.abs, 'utf8').replace(/\r\n?/g, '\n')
    const lines = text.split('\n')
    // 只剥围栏，不剥 HTML 注释：豁免注释本身就是一条注释，maskFencedCode 会把整行置空，
    // 用它判 `prose.includes(GRANDFATHER)` 会恒不命中（实测 BUG：豁免面成了死代码）。
    const fences = scanMarkdownFences(text)
    const prose = lines.map((line, i) => (fences[i]?.inFence || fences[i]?.isFenceBoundary ? '' : line))
    if (!/^# Agent Note: \S/.test(lines[0] ?? '')) fail(gate, `${rel}: 第 1 行须为 \`# Agent Note: <标题>\``)
    if ((lines[1] ?? '') !== '') fail(gate, `${rel}: 第 2 行须为空行`)
    const grammar = STATUS[item.lifecycle]
    if (grammar !== undefined && !grammar.test(lines[2] ?? '')) {
        fail(gate, `${rel}: 第 3 行须匹配 ${item.lifecycle} 的状态语法（${String(grammar)}）`)
    }
      if ((lines[3] ?? '') !== '') fail(gate, `${rel}: 第 4 行须为空行`)
    const statusIdx = prose.flatMap((line, i) => (line.startsWith('Status:') ? [i] : []))
    if (statusIdx.length !== 1 || statusIdx[0] !== 2) {
        fail(gate, `${rel}: \`Status:\` 行必须是文件里唯一一条且恰在第 3 行（发现 ${statusIdx.length} 条，行 ${statusIdx.map(i => i + 1).join('/') || '无'}）`)
    }
      if (prose.some(line => /^>\s*状态[：:]/.test(line))) {
        fail(gate, `${rel}: 退役的 \`> 状态：\` banner——活跃层状态只住第 3 行 \`Status:\`（冻结层不追改）`)
    }
      if (prose.some(line => /^>\s*历史注记/.test(line))) {
        fail(gate, `${rel}: 退役的 \`> 历史注记\` banner——第三态已退场：现在时结论为假就原地改写，完整被取代就吸收后归档（冻结层不追改）`)
    }
      const h2s = prose.filter(line => line.startsWith('## ')).map(line => line.trimEnd())
    if (h2s[0] !== '## Problem') {
        fail(gate, `${rel}: 首节必须是 \`## Problem\`（当前 ${JSON.stringify(h2s[0] ?? '<无>')}）`)
    }
      for (const required of REQUIRED[item.lifecycle] ?? []) {
        if (!h2s.includes(required)) fail(gate, `${rel}: 缺必需节 \`${required}\``)
    }
      if (item.lifecycle === 'implemented') {
        for (const h2 of h2s.filter(h => BANNED_IMPLEMENTED.test(h))) {
          fail(gate, `${rel}: \`${h2}\` 是提案期标题——implemented 只陈述现在是什么（折进 Decision/Consequences/Testing）`)
      }
      }
      const hasSection = h2s.includes('## Alternatives considered')
    const hasGrandfather = prose.includes(GRANDFATHER)
    if (hasSection && hasGrandfather) fail(gate, `${rel}: 同时有 \`## Alternatives considered\` 与豁免注释——删掉注释`)
    if (!hasSection && !hasGrandfather) {
        fail(gate, `${rel}: 缺 \`## Alternatives considered\`（确实无法从记录重建的历史件，用精确注释 ${GRANDFATHER} 替代）`)
    }
      if (hasGrandfather && item.date >= FORMAT_ADOPTED) {
        fail(gate, `${rel}: 豁免注释只对 ${FORMAT_ADOPTED} 之前的 Note 有效（本篇 ${item.date}）`)
    }
    }
  }

  // ── note-owner（implemented 承接边 + rejected 活 docs/ 入链——2026-11-30 C3/C6；2026-12-04 扩至 rejected/）──
  // 判据正本 = checks/lib/repo/note-owner.ts：
  //   ① implemented：出链指向现行面（docs/AGENTS/tests/checks）或现行面入链任一（Note→Note 与卡-only 不计）；
  //   ② rejected：必须被活 docs/（architecture/testing/policy 或 contracts/guides）入链（单向出链或
  //      _backlog/Note 互链不计），杜绝活跃否决件成为隐身孤岛。
  // 只证「有边且可解析」，不证「语义承接得对」——后者归 reviewing-a-delivery 自审。
  if (isGateActive('note-owner')) {
    const gate = 'note-owner'
  const { notes: noteItems } = walkNoteTree(join(ROOT, 'notes'))
  const implemented = noteItems
      .filter(item => item.lifecycle === 'implemented')
      .map(item => ({ rel: item.rel, text: readFileSync(item.abs, 'utf8') }))
  const rejected = noteItems
      .filter(item => item.lifecycle === 'rejected')
      .map(item => ({ rel: item.rel, text: readFileSync(item.abs, 'utf8') }))
  const live = trackedFiles({
      gate,
      glob: '*.md',
      exclude: f => f.startsWith('tests/fixtures/')
      || !(f === 'AGENTS.md' || f.startsWith('docs/') || f.startsWith('tests/') || f.startsWith('checks/')),
      emptyMsg: '防空语料：未扫到任何现行面 .md',
    })
  if (live) {
      const { problems, implementedCount, rejectedCount } = noteOwnerProblems({
        implemented,
        rejected,
        liveDocs: live,
        exists: rel => existsSync(join(ROOT, rel)),
      })
    for (const problem of problems) fail(gate, problem)
    if (problems.length === 0) {
        const ACTIVE_NOTE_WARN = 145
      if (implementedCount > ACTIVE_NOTE_WARN) {
          note(gate, `${implementedCount} 篇 implemented + ${rejectedCount} 篇 rejected 均已承接/入链（> ${ACTIVE_NOTE_WARN} 预警线——建议按 archiving-a-note 做一轮代谢筛选）`)
      } else {
          note(gate, `${implementedCount} 篇 implemented（出/入链）与 ${rejectedCount} 篇 rejected（活 docs/ 入链）全部就位`)
      }
      }
    }
  }

  // ── note-seal（冻结层封印——对齐 vendor scripts/verify-archived-agent-notes.ts，2026-11-30）──
  // 判据 = `notes/archived/manifest.json` 的 sha256 清单：逐篇复算，**任何字节改动**、缺清单、
  // 清单条目失存（删除/改名）一律红。封印的唯一写入面 = `tools/record/record-archive-seal.ts --write`
  // （归档动作 = 搬文件 + 插 `Archived:` 行 + 重录一次，之后冻结）。
  // 另查归档元数据：第 3 行 `Status: implemented`、第 4 行 `Archived: YYYY-MM-DD`、合法日历、
  // 不早于文件名日期——这是"何时入层"的唯一记录，也是封印的身份锚。
  if (isGateActive('note-seal')) {
    const gate = 'note-seal'
  const problems = sealProblems(ROOT)
  if (problems.length === 0) {
      const { notes } = walkNoteTree(join(ROOT, 'notes'))
    for (const item of notes) {
        if (item.lifecycle !== NOTE_ARCHIVE) continue
      const lines = readFileSync(item.abs, 'utf8').split('\n')
      if ((lines[2] ?? '') !== 'Status: implemented') { problems.push(`${item.rel}: 第 3 行须为 \`Status: implemented\``); continue }
        const m = /^Archived:\s*(\d{4})-(\d{2})-(\d{2})/.exec(lines[3] ?? '')
      if (!m) { problems.push(`${item.rel}: 第 4 行须为 \`Archived: YYYY-MM-DD\``); continue }
        const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
      const dt = new Date(Date.UTC(y, mo - 1, d))
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
          problems.push(`${item.rel}: 归档日期不是合法日历日（${m[1]}-${m[2]}-${m[3]}）`); continue
      }
        if (item.date > `${m[1]}-${m[2]}-${m[3]}`) {
          problems.push(`${item.rel}: 归档日期 ${m[1]}-${m[2]}-${m[3]} 早于文件名日期 ${item.date}——归档不能早于主题首提`)
      }
      }
    }
    for (const problem of problems) fail(gate, problem)
  if (problems.length === 0) note(gate, '冻结层封印一致（sha256 清单 + 归档元数据）')
}

  // ── note-status（notes/ 的时态与状态面——2026-09-25 用户诉求落地：
  //    人一眼看懂、Agent 一眼分辨当前/将来/过去。三条断言：
  //    ① notes/ 每个生命周期目录有 AGENTS.md（宪章 = 自动加载的常驻指令，对齐上游）；
  //    ②③ research/ 断言（状态行 + README 索引对账）条件化保留——research/ 已清并
  //       （2026-09-27：目录名=状态，现读作"待研究课题"会误读；五篇报告并入 implemented/），
  //       目录重现则断言复活。）──
  if (isGateActive('note-status')) {
    const gate = 'note-status'
  const notesDir = join(ROOT, 'notes')
  for (const ent of readdirSync(notesDir, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue
    // 生命周期宪章文件名 = AGENTS.md（对齐上游 implemented/AGENTS.md + archived/AGENTS.md）：
    // AGENTS.md 是"进入该子树即自动加载的常驻指令"，README.md 只在人主动打开时被读到——
    // 宪章落成自动加载件，才不必靠"记得去读"。
    if (!existsSync(join(notesDir, ent.name, 'AGENTS.md'))) {
        fail(gate, `notes/${ent.name}/: 缺 AGENTS.md（生命周期宪章须自述时态、收件门与状态标记）`)
    }
    }
    const research = join(notesDir, 'research')
  if (existsSync(research)) {
      const files = readdirSync(research).filter(f => f.endsWith('.md') && f !== 'README.md')
    const index = existsSync(join(research, 'README.md')) ? readFileSync(join(research, 'README.md'), 'utf8') : ''
    for (const f of files) {
        const text = readFileSync(join(research, f), 'utf8')
      if (!/^> 状态：\*{0,2}(已完成|进行中)/m.test(text)) {
          fail(gate, `notes/research/${f}: 缺状态行（> 状态：已完成 | 进行中 · 日期）`)
      }
        if (!index.includes(f)) fail(gate, `notes/research/README.md: 未登记 ${f}（索引新鲜度）`)
    }
    }
  }

  // ── note-graduation-rewrite（implemented 活跃 Note 零计划体残留——"毕业 = 正文改写"
  //    的机器面，2026-09-27 立项。此前只有 skill 散文约束无机械守卫；roadmap-graduation-drift
  //    事故（postmortem 在案）是毕业时序纪律失守的近亲。判据窄带（2026-09-27 探针：候选词表对
  //    活跃区 31 篇全量零命中零误报——宁窄勿宽，语义边界由 delivered Note 与自审确认）：
  //    ① RFC 专有**裸**节名 `## 验收`（implemented 骨架 = 决定/输掉的方案/实际跑过的验证/环境
  //       状态；带后缀的历史变体 `## 验收判据`/`## 验收怎么闭的` 是既有事实体形态，不追改）；
  //    ② 行内计划体标记：TODO/TBD/待办/待实施/下一步将/接下来将/将迁移/将新增。
  //    **引文边界**（实测自指教训：记录本门禁红证的 Note 必然内嵌标记原文——不豁免则门禁咬
  //    自己的毕业 Note）：fenced 代码块与反引号内联代码 = 引文非正文语态，剥离后再匹配；
  //    裸文本中的标记才红。grandfather 注释件豁免（遗留形态允许骨架不齐）；archived/ 冻结层
  //    不扫（快照不追改）；README.md 非毕业件不扫；扫描范围空集即红（防空语料）。──
  if (isGateActive('note-graduation-rewrite')) {
    const gate = 'note-graduation-rewrite'
  const items = walkNoteTree(join(ROOT, 'notes')).notes.filter(item => item.lifecycle === 'implemented')
  if (items.length === 0) {
      fail(gate, 'notes/implemented/ 扫描范围为空——门禁失去保护面（防空语料），检查目录是否被误清')
  } else {
      const markers: Array<[string, RegExp]> = [
        ['RFC 裸节名 ## 验收', /^##\s*验收\s*$/],
        ['计划体标记 TODO', /TODO/],
        ['计划体标记 TBD', /TBD/],
        ['计划体标记 待办', /待办/],
        ['计划体标记 待实施', /待实施/],
        ['计划体标记 下一步将', /下一步将/],
        ['计划体标记 接下来将', /接下来将/],
        ['计划体标记 将迁移', /将迁移/],
        ['计划体标记 将新增', /将新增/],
      ];
      for (const item of items) {
        const text = readFileSync(item.abs, 'utf8')
      if (/<!--\s*(?:grandfather:|agent-note-format:)/.test(text)) continue
      // 围栏统一由 note-scan 剥（```/~~~、长度与未闭合都覆盖）；行号保持原文。
      const lines = maskFencedCode(text)
      for (let i = 0; i < lines.length; i++) {
        // 剥离反引号内联代码（引文非正文）后再匹配；行号 = 原文真实行号。
          const bare = (lines[i] ?? '').replace(/`[^`]*`/g, '')
        for (const [label, re] of markers) {
            if (re.test(bare)) {
              fail(gate, `${item.rel}:${i + 1} 命中${label}——计划体残留。毕业 = 正文改写（计划体 → 已交付事实体，删未来时态/待办清单；见 notes/AGENTS.md），只改路径不改正文 = 未来计划伪装成当前事实`)
          }
          }
        }
      }
    }
  }

  // ── dev-skill-format（.agents/skills/ 开发技能的形状——vendor .agents/skills/
  //    吸纳：repository development Skills 的 frontmatter 用 name/description，
  //    description 以 "Use " 开头携带触发条件（匹配即加载；摘要不携带指令）；
  //    形状坏了 = 技能静默不触发，比写错正文更难发现。）──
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

  // ── proposed-pointer-live（live 文件里指向 notes/proposed/<x>.md 的具体指针必须存在）──
  // 为什么：md-links/md-anchors 只扫 tracked .md 的 Markdown 链接语法，**非 .md 文件里的指针逃检**
  // ——2026-09-26 清扫实测 13 处已 404 的 notes/proposed/ 指针（presets 头注 ×4、dev ×3、scripts ×3、
  // tests ×1、alignment-ledger ×1）全部从这条缝漏过；preset 头注还随包分发。
  // 范围：tracked 且**排除 notes/ 历史层**（历史层保留过去时指针是合法的，如"原 RFC：…（已离场）"）、
  // `_backlog/` 卡片/调研/归档区（与 doc-paths 同口径，仍保留 `_backlog/methods/` 与 `_backlog/triggers.md` 活指令面；
  // `待落地` 卡片允许预先规划 `notes/proposed/<class>/...` 路径）与 vendor/；`notes/proposed/{AGENTS,README}.md` 是目录指南而非 RFC 指针。
  // 扫描集合空即红；当前没有 proposed 指针是合法的，若有指针则每个必须解析。
  // 反证形态：把任一头注里的 notes/implemented/ 改回 notes/proposed/ → 本门禁红 → 还原绿。
  if (isGateActive('proposed-pointer-live')) {
    const gate = 'proposed-pointer-live'
  // 枚举四件套收口（形态正本 = trackedFiles 助手头注）；范围与防空语料措辞是本门禁自己的。
  const files = trackedFiles({
      gate,
      exclude: f => f.startsWith('vendor/') || f.startsWith('notes/') || f === 'pnpm-lock.yaml'
      || (f.startsWith('_backlog/') && !f.startsWith('_backlog/methods/') && f !== '_backlog/triggers.md'),
      emptyMsg: '防空语料：未扫到任何 live 文件——范围被收窄或 git ls-files 失效',
    })
  if (files) {
      let checked = 0
    for (const { rel, text } of files) {
        for (const m of text.matchAll(/notes\/proposed\/(?:[a-z-]+\/)?[A-Za-z0-9._-]+\.md/g)) {
          if (/^notes\/proposed\/(?:AGENTS|README)\.md$/.test(m[0])) continue
        checked++;
          if (!existsSync(join(ROOT, m[0]))) {
            const line = text.slice(0, m.index).split('\n').length
          fail(gate, `${rel}:${line} 指向 ${m[0]}——该文件不在 notes/proposed/（已毕业？毕业须同 diff 改指 notes/implemented/）`)
        }
        }
      }
      if (checked === 0) note(gate, '零个 live proposed 指针（合法：RFC 仅在持久决定需要显式评审时使用）')
    else note(gate, `${checked} 个 live 指针全部可解析`)
  }
  }

// ══ 域 D · vendor 对齐（钉身份/对齐台账/仓规约定/vendored 解析） ══
}
