// staged-change-pairing 回归 — D52 的暂存区成对判据（纯函数；git 由门禁注入）。
// 反证：删掉任一分支（归档卡↔Note / expected↔lastRewrite / 修复卡↔代码），下方对应用例变绿。
// 负例留证 2026-11-14：BUG-189——旧实现用目录前缀 startsWith 对账改动路径，`checks/lib/` 会命中
//   任意同目录暂存文件；现只收精确文件路径（退回目录前缀 → 目录例变绿）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { BACKLOG_LEDGER_REL, type BacklogArchiveEpoch, type BacklogArchiveLedger, emptyBacklogLedger } from '../../../checks/lib/repo/backlog-archive-ledger.ts'
import { parseStagedChanges, stagedChangePairingProblems } from '../../../checks/lib/repo/staged-change-pairing.ts'

const CARD = '_backlog/_archived/settled_issues/2026-11-13-x.md'
const NOTE = 'notes/implemented/2026-11-13-x.md'
const cardText = `---\nstatus: 已结\nopened: 2026-11-13\n---\n\n# X\n> 状态：已结 ｜ 可关闭：是\n> 去向：implemented — [Note](../../../${NOTE})\n`

const harness = (files: Map<string, string>) => {
  // 修复卡的 guard 默认住 tests/checks/fix.test.mjs（含对应 BUG-900/BUG-901 守卫声明）。
  const map = new Map<string, string>([['tests/checks/fix.test.mjs', "test('probe BUG-900 BUG-901', () => {})\n"], ...files])
  return { read: (rel: string): string | null => map.get(rel) ?? null, exists: (rel: string): boolean => map.has(rel) }
}

const changes = (rows: Array<[string, ...string[]]>) => rows.map(([status, ...paths]) => ({ status, paths }))

const firstOf = (items: string[]): string => {
  const first = items[0]
  assert.ok(first !== undefined)
  return first
}

test('解析 name-status：M / A / R（两段路径）', () => {
  const parsed = parseStagedChanges('M\ta.md\nA\tb.md\nR100\told.md\tnew.md\nD\tc.md\n')
  assert.deepEqual(parsed.map(entry => entry.status), ['M', 'A', 'R100', 'D'])
  const renamed = parsed[2]
  assert.ok(renamed !== undefined)
  assert.deepEqual(renamed.paths, ['old.md', 'new.md'])
})

test('归档卡 + 去向 Note 同暂存集 → 绿；只有卡 → 红', () => {
  const files = new Map([[CARD, cardText], [NOTE, '# Note\n']])
  const green = stagedChangePairingProblems({ staged: changes([['R100', 'old/x.md', CARD], ['M', NOTE]]), ...harness(files) })
  assert.deepEqual(green, [])
  const red = stagedChangePairingProblems({ staged: changes([['R100', 'old/x.md', CARD]]), ...harness(files) })
  assert.equal(red.length, 1)
  assert.match(firstOf(red), /同变更/)
})

test('归档卡的去向是 inline code 也认；指向 notes/ 以外的目标不判', () => {
  const codeCard = cardText.replace('[Note](../../../notes/implemented/2026-11-13-x.md)', '`notes/implemented/2026-11-13-x.md`')
  const files = new Map([[CARD, codeCard]])
  const red = stagedChangePairingProblems({ staged: changes([['A', CARD]]), ...harness(files) })
  assert.equal(red.length, 1)
  const other = cardText.replace('notes/implemented/2026-11-13-x.md', 'docs/x.md')
  const files2 = new Map([[CARD.replace('2026-11-13-x', '2026-11-13-y'), other]])
  const green = stagedChangePairingProblems({ staged: changes([['A', CARD.replace('2026-11-13-x', '2026-11-13-y')]]), ...harness(files2) })
  assert.deepEqual(green, [])
})

// 负例留证 2026-12-04：ADR SSOT 独立对抗复核检出类级漏洞——原 dispositionTargetOf 先匹配任意行内代码再看链接，
// 导致「> 去向：rejected — [Note](../../../notes/rejected/...)（已挂入所属活 `docs/`）」或链接文本含反引号时
// 误取 `docs/`，静默放过未暂存的 Note。现按行内最先出现者解析（完整 `[text](url)` 优先于内嵌反引号）。
test('去向行链接后附带反引号注释或链接文本含反引号时仍准确锁住 Note 配对（防 fail-open）', () => {
  const rejNote = 'notes/rejected/architecture/2026-12-04-foo.md'
  const trailingCodeCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Foo\n> 状态：已结 ｜ 可关闭：是\n> 去向：rejected — [否决 Note](../../../${rejNote})（已挂入所属活 \`docs/\`）\n`
  const red1 = stagedChangePairingProblems({
    staged: changes([['A', CARD]]),
    ...harness(new Map([[CARD, trailingCodeCard]])),
  })
  assert.equal(red1.length, 1, '链接后的反引号 `docs/` 不得遮蔽前面真正的 Note 链接')
  assert.match(firstOf(red1), /notes\/rejected\/architecture\/2026-12-04-foo\.md/)

  const green1 = stagedChangePairingProblems({
    staged: changes([['A', CARD], ['A', rejNote]]),
    ...harness(new Map([[CARD, trailingCodeCard], [rejNote, '# Agent Note\n']])),
  })
  assert.deepEqual(green1, [])

  const codeInLinkTextCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Foo\n> 状态：已结 ｜ 可关闭：是\n> 去向：rejected — [\`foo-reject\`](../../../${rejNote})\n`
  const red2 = stagedChangePairingProblems({
    staged: changes([['A', CARD]]),
    ...harness(new Map([[CARD, codeInLinkTextCard]])),
  })
  assert.equal(red2.length, 1, '链接文本内的反引号不得遮蔽该链接的目标路径')
  assert.match(firstOf(red2), /notes\/rejected\/architecture\/2026-12-04-foo\.md/)

  const codeFirstCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Foo\n> 状态：已结 ｜ 可关闭：是\n> 去向：implemented — \`${NOTE}\`（关联 [合同](../../../docs/policy.md)）\n`
  const red3 = stagedChangePairingProblems({
    staged: changes([['A', CARD]]),
    ...harness(new Map([[CARD, codeFirstCard]])),
  })
  assert.equal(red3.length, 1, '行内代码目标在前、说明链接在后时仍锁住行内代码目标')
  assert.match(firstOf(red3), /notes\/implemented\/2026-11-13-x\.md/)

  // 前置非路径反引号（如 `rejected` / `foo`）不得遮蔽后续 Note 链接
  const leadingCodeCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Foo\n> 状态：已结 ｜ 可关闭：是\n> 去向：\`rejected\` — 否决 \`foo\`，见 [否决 Note](../../../${rejNote})\n`
  const red4 = stagedChangePairingProblems({
    staged: changes([['A', CARD]]),
    ...harness(new Map([[CARD, leadingCodeCard]])),
  })
  assert.equal(red4.length, 1, '前置反引号说明词不得遮蔽真正的 Note 链接')
  assert.match(firstOf(red4), /notes\/rejected\/architecture\/2026-12-04-foo\.md/)

  // 链接带 #fragment 时须剥离锚点：已暂存 → 绿，未暂存 → 红
  const fragmentCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Foo\n> 状态：已结 ｜ 可关闭：是\n> 去向：implemented — [Note](../../../${NOTE}#decision)\n`
  assert.deepEqual(
    stagedChangePairingProblems({
      staged: changes([['A', CARD], ['A', NOTE]]),
      ...harness(new Map([[CARD, fragmentCard], [NOTE, '# Note\n']])),
    }),
    [],
    '带 #anchor 的合法链接在 Note 已暂存时不得假红',
  )
  assert.equal(
    stagedChangePairingProblems({
      staged: changes([['A', CARD]]),
      ...harness(new Map([[CARD, fragmentCard]])),
    }).length,
    1,
    '带 #anchor 的链接在 Note 未暂存时必须判红',
  )

  // 同行多目标（主 implemented Note + 伴生 rejected Note）：任一未暂存必红，全部暂存才绿
  const companionCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Foo\n> 状态：已结 ｜ 可关闭：是\n> 去向：implemented — [主 Note](../../../${NOTE}) · [伴生否决](../../../${rejNote})\n`
  const redCompanion = stagedChangePairingProblems({
    staged: changes([['A', CARD], ['A', NOTE]]),
    ...harness(new Map([[CARD, companionCard], [NOTE, '# Note\n']])),
  })
  assert.equal(redCompanion.length, 1, '伴生 rejected Note 未暂存时必须判红')
  assert.match(firstOf(redCompanion), /notes\/rejected\/architecture\/2026-12-04-foo\.md/)
  assert.deepEqual(
    stagedChangePairingProblems({
      staged: changes([['A', CARD], ['A', NOTE], ['A', rejNote]]),
      ...harness(new Map([[CARD, companionCard], [NOTE, '# Note\n'], [rejNote, '# Reject\n']])),
    }),
    [],
  )

  // 三审防回归（A）：none / deferred 引用既有 Note 或 notes/README.md 不假红；但同行的伴生 rejected Note 仍必配对
  const existingNote = 'notes/implemented/process/2026-11-10-existing.md'
  const noneReadmeCard = '---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# N\n> 状态：已结 ｜ 可关闭：是\n> 去向：none — 规则住在 [notes/README](../../../notes/README.md#何时写一篇)\n'
  assert.deepEqual(
    stagedChangePairingProblems({
      staged: changes([['A', CARD]]),
      ...harness(new Map([[CARD, noneReadmeCard], ['notes/README.md', '# R\n']])),
    }),
    [],
    '去向 none 指向 notes/README.md 不得假红',
  )
  const deferredExistingCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# D\n> 状态：已结 ｜ 可关闭：是\n> 去向：deferred — 触发见 [既有 Note](../../../${existingNote})\n`
  assert.deepEqual(
    stagedChangePairingProblems({
      staged: changes([['A', CARD]]),
      ...harness(new Map([[CARD, deferredExistingCard], [existingNote, '# Old\n']])),
    }),
    [],
    '去向 deferred 指向已存在的 owning Note 不得假红',
  )
  const deferredWithCompanionRej = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# D2\n> 状态：已结 ｜ 可关闭：是\n> 去向：deferred — 触发见 [既有 Note](../../../${existingNote}) · 否决见 [伴生否决](../../../${rejNote})\n`
  assert.equal(
    stagedChangePairingProblems({
      staged: changes([['A', CARD]]),
      ...harness(new Map([[CARD, deferredWithCompanionRej], [existingNote, '# Old\n']])),
    }).length,
    1,
    'deferred 卡附带伴生 rejected Note 未暂存时必须判红',
  )

  // 三审防回归（B）：已归档旧卡的 M（维护链接/修错字）不倒查历史 Note；R 搬走目标 Note 不得放行
  assert.deepEqual(
    stagedChangePairingProblems({
      staged: changes([['M', CARD]]),
      ...harness(new Map([[CARD, cardText]])),
    }),
    [],
    '已归档卡 M 维护不得要求重改历史/封印 Note',
  )
  const renameAway = stagedChangePairingProblems({
    staged: changes([['A', CARD], ['R100', NOTE, 'notes/archived/2026-11-13-x.md']]),
    ...harness(new Map([[CARD, cardText], ['notes/archived/2026-11-13-x.md', '# Frozen\n']])),
  })
  assert.equal(renameAway.length, 1, '目标 Note 被 R 搬离原路径时不得误当在场放行')

  // 三审防回归（C）：相对 ../ 行内代码、带 "title" / <url> 链接、反引号内假链接、粗体去向与嵌套方括号
  for (const [label, line] of [
    ['相对 ../ 行内代码', `> 去向：rejected — \`../../../${rejNote}\``],
    ['带 title 链接', `> 去向：rejected — [否决](../../../${rejNote} "标题")`],
    ['尖括号 <url>', `> 去向：rejected — [否决](<../../../${rejNote}>)`],
    ['粗体去向头', `> **去向**：rejected — [否决](../../../${rejNote})`],
    ['嵌套方括号链接文本', `> 去向：rejected — [[ADR] 否决](../../../${rejNote})`],
  ]) {
    const txt = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Edge\n> 状态：已结 ｜ 可关闭：是\n${line}\n`
    assert.equal(
      stagedChangePairingProblems({ staged: changes([['A', CARD]]), ...harness(new Map([[CARD, txt]])) }).length,
      1,
      `${label}：未暂存目标 Note 必红`,
    )
    assert.deepEqual(
      stagedChangePairingProblems({
        staged: changes([['A', CARD], ['A', rejNote]]),
        ...harness(new Map([[CARD, txt], [rejNote, '# R\n']])),
      }),
      [],
      `${label}：同暂存目标 Note 必绿`,
    )
  }
  const codeFakeLinkCard = `---\nstatus: 已结\nopened: 2026-12-04\n---\n\n# Edge2\n> 状态：已结 ｜ 可关闭：是\n> 去向：implemented — 替换 \`[old](../../../notes/implemented/old.md)\` 为 [New](../../../${NOTE})\n`
  assert.deepEqual(
    stagedChangePairingProblems({
      staged: changes([['A', CARD], ['A', NOTE]]),
      ...harness(new Map([[CARD, codeFakeLinkCard], [NOTE, '# N\n']])),
    }),
    [],
    '行内反引号里的假链接不得触发假红',
  )
})

test('ui.expected 变更：snapshot 未暂存 → 红；why 空 → 红；载体不存在 → 红；齐全 → 绿', () => {
  const expected = 'snapshots/replay/face/ui.expected.md'
  const snapshot = 'snapshots/replay/face/snapshot.json'
  const missing = stagedChangePairingProblems({ staged: changes([['M', expected]]), ...harness(new Map()) })
  assert.match(firstOf(missing), /snapshot\.json/)
  const empty = stagedChangePairingProblems({
    staged: changes([['M', expected], ['M', snapshot]]),
    ...harness(new Map([[snapshot, '{"lastRewrite":{"why":""}}']])),
  })
  assert.match(firstOf(empty), /lastRewrite\.why/)
  const ghost = stagedChangePairingProblems({
    staged: changes([['M', expected], ['M', snapshot]]),
    ...harness(new Map([[snapshot, '{"lastRewrite":{"why":"issues/missing.md"}}']])),
  })
  assert.match(firstOf(ghost), /不存在/)
  const ok = stagedChangePairingProblems({
    staged: changes([['M', expected], ['M', snapshot]]),
    ...harness(new Map([[snapshot, '{"lastRewrite":{"why":"notes/implemented/x.md"}}'], ['notes/implemented/x.md', '# N\n']])),
  })
  assert.deepEqual(ok, [])
})

test('新建场景（A）的 expected 不按重录判', () => {
  const expected = 'snapshots/replay/new-face/ui.expected.md'
  assert.deepEqual(stagedChangePairingProblems({ staged: changes([['A', expected]]), ...harness(new Map()) }), [])
})

// 2026-11-30 vendor workspace.final 落地：workspace.expected/** 是独立 oracle（住 case 目录，snapshot.json 在场景根）。
// 增 / 改 / 删都要与 lastRewrite 成对；A = 首份 oracle 随声明落地，放行。
test('workspace.expected 变更：snapshot 未暂存 → 红（含 D）；why 空 → 红；A 首份 → 绿；齐全 → 绿', () => {
  const marker = 'snapshots/replay/face/scout/workspace.expected/.empty'
  const snapshot = 'snapshots/replay/face/snapshot.json'
  assert.match(firstOf(stagedChangePairingProblems({ staged: changes([['M', marker]]), ...harness(new Map()) })), /snapshot\.json/)
  assert.match(firstOf(stagedChangePairingProblems({ staged: changes([['D', 'snapshots/replay/face/scout/workspace.expected/drt_x/final.md']]), ...harness(new Map()) })), /snapshot\.json/)
  const empty = stagedChangePairingProblems({
    staged: changes([['M', marker], ['M', snapshot]]),
    ...harness(new Map([[snapshot, '{"lastRewrite":{"why":""}}']])),
  })
  assert.match(firstOf(empty), /独立 oracle/)
  assert.deepEqual(stagedChangePairingProblems({ staged: changes([['A', marker]]), ...harness(new Map()) }), [])
  const ok = stagedChangePairingProblems({
    staged: changes([['M', marker], ['M', snapshot]]),
    ...harness(new Map([[snapshot, '{"lastRewrite":{"why":"notes/implemented/x.md"}}'], ['notes/implemented/x.md', '# N\n']])),
  })
  assert.deepEqual(ok, [])
  // 侧车（--refresh-sidecars 回写的 persona / 工具表）同纪律：M 无 snapshot.json → 红；A → 绿；
  // 子目录侧车与场景根 snapshot.json 配对 → 绿。
  for (const sidecar of ['system-prompt.expected.txt', 'tool-schemas.expected.json']) {
    const subSidecar = `snapshots/replay/face/scout/${sidecar}`
    const subMiss = stagedChangePairingProblems({
      staged: changes([['M', subSidecar]]),
      ...harness(new Map([[snapshot, '{"lastRewrite":{"why":"notes/implemented/x.md"}}'], ['notes/implemented/x.md', '# N\n']])),
    })
    assert.equal(subMiss.length, 1)
    assert.match(firstOf(subMiss), /snapshots\/replay\/face\/snapshot\.json/)
    assert.deepEqual(stagedChangePairingProblems({
      staged: changes([['M', subSidecar], ['M', snapshot]]),
      ...harness(new Map([[snapshot, '{"lastRewrite":{"why":"notes/implemented/x.md"}}'], ['notes/implemented/x.md', '# N\n']])),
    }), [])
    assert.deepEqual(stagedChangePairingProblems({ staged: changes([['A', subSidecar]]), ...harness(new Map()) }), [])
  }
})

test('空暂存 / 无配对对象 → 绿（防空语料由门禁 note 承担）', () => {
  assert.deepEqual(stagedChangePairingProblems({ staged: [], ...harness(new Map()) }), [])
  assert.deepEqual(stagedChangePairingProblems({ staged: changes([['M', 'README.md']]), ...harness(new Map()) }), [])
})

// ── ③ bug 修复卡：结构化 fix-evidence + 同暂存集改动（2026-11-14 假修事故的机械面）──
const FIX_CARD = '_backlog/_archived/fixed_bugs/BUG-900-fix.md'
const fixCardText = (paths = ['checks/lib/fix.mjs'], {
  opened = '2026-11-15', redExit = 1, redCommand = 'node --test tests/fix.test.mjs', greenExit = 0,
  guard = { path: 'tests/checks/fix.test.mjs' },
} = {}) => `---
status: 已修
severity: P2
opened: ${opened}
---

# BUG-900：probe

> 严重级别：P2｜发现：${opened}｜状态：已修

## 修复落地（${opened}）

\`\`\`json fix-evidence
${JSON.stringify({
  changes: paths,
  red: { command: redCommand, exit: redExit, output: 'not ok 1 - old implementation' },
  green: { command: redCommand, exit: greenExit },
  guard,
}, null, 2)}
\`\`\`

散文只作人读副本，不参与判定。
`

const legacyFixCardText = (paths = ['checks/lib/fix.mjs']) => `---
status: 已修
severity: P2
opened: 2026-11-14
---

# BUG-901：legacy probe

## 修复落地（2026-11-14）

- **改动**：${paths.map(path => `\`${path}\``).join('、')}
- **红证**：\`node --test tests/fix.test.mjs\`
  \`\`\`
  not ok 1 - old
  \`\`\`
- **绿证**：\`node --test tests/fix.test.mjs\`
  \`\`\`
  ok 1 - new
  \`\`\`
`

const fixStaged = (extra: Array<[string, ...string[]]> = []) => changes([
  ['R100', '_backlog/bugs/BUG-900-fix.md', FIX_CARD],
  ...extra,
])

test('修复卡：结构化证据 + 改动在同暂存集 → 绿', () => {
  const files = new Map([[FIX_CARD, fixCardText()], ['checks/lib/fix.mjs', 'export const x = 1\n'], ['tests/fix.test.mjs', 'test()\n']])
  assert.deepEqual(stagedChangePairingProblems({ staged: fixStaged([['M', 'checks/lib/fix.mjs'], ['M', 'tests/fix.test.mjs']]), ...harness(files) }), [])
})

test('假修事故：只翻已修 + 移动卡，repo 无其它变更 → 红', () => {
  const files = new Map([[FIX_CARD, fixCardText()]])
  const red = stagedChangePairingProblems({ staged: fixStaged(), ...harness(files) })
  assert.equal(red.length, 1)
  assert.match(firstOf(red), /同一暂存集|假修/)
})

test('修复卡缺 ## 修复落地 → 红；声明的文件未暂存 → 红', () => {
  const noEvidence = new Map([[FIX_CARD, fixCardText().replace(/## 修复落地[\s\S]*$/, '')]])
  const missing = stagedChangePairingProblems({ staged: fixStaged([['M', 'checks/lib/fix.mjs']]), ...harness(noEvidence) })
  assert.match(firstOf(missing), /不是可复核的修复/)

  const files = new Map([[FIX_CARD, fixCardText(['checks/lib/other.mjs'])], ['checks/lib/fix.mjs', 'x\n']])
  const wrong = stagedChangePairingProblems({ staged: fixStaged([['M', 'checks/lib/fix.mjs']]), ...harness(files) })
  assert.match(firstOf(wrong), /同一暂存集/)
})

test('修复卡声明的精确文件 / 文档变更 → 同暂存集绿（修复不限于代码）', () => {
  const fileFiles = new Map([[FIX_CARD, fixCardText(['checks/lib/fix.mjs'])], ['checks/lib/fix.mjs', 'x\n']])
  assert.deepEqual(stagedChangePairingProblems({ staged: fixStaged([['M', 'checks/lib/fix.mjs']]), ...harness(fileFiles) }), [])
  const docsFiles = new Map([[FIX_CARD, fixCardText(['docs/guide.md'])], ['docs/guide.md', '# G\n']])
  assert.deepEqual(stagedChangePairingProblems({ staged: fixStaged([['M', 'docs/guide.md']]), ...harness(docsFiles) }), [])
})

test('新归档卡即使 opened < 2026-11-15 无结构化块也必须红（禁止借旧 opened 日期绕过）', () => {
  const legacy = '_backlog/_archived/fixed_bugs/BUG-901-legacy.md'
  const files = new Map([[legacy, legacyFixCardText()], ['checks/lib/fix.mjs', 'x\n']])
  const red = stagedChangePairingProblems({ staged: changes([['A', legacy], ['M', 'checks/lib/fix.mjs']]), ...harness(files) })
  assert.ok(red.length > 0 && /fix-evidence/.test(red.join('；')), `新归档旧日期卡必须要求 fix-evidence：${red.join('；')}`)
})

test('活跃 修复落地 卡也拦：只改卡/无代码 → 红；带证据 + 同暂存集 → 绿', () => {
  const active = '_backlog/bugs/BUG-901-active.md'
  const activeCard = fixCardText().replace('status: 已修', 'status: 修复落地')
  const files = new Map([[active, activeCard], ['checks/lib/fix.mjs', 'x\n'], ['tests/fix.test.mjs', 't\n']])
  const onlyCard = stagedChangePairingProblems({
    staged: changes([['M', active]]),
    ...harness(files),
  })
  assert.match(firstOf(onlyCard), /同一暂存集/)
  const green = stagedChangePairingProblems({
    staged: changes([['M', active], ['M', 'checks/lib/fix.mjs'], ['M', 'tests/fix.test.mjs']]),
    ...harness(files),
  })
  assert.deepEqual(green, [])
})

test('红证不可重放且改动无测试/门禁资产 → 红', () => {
  const card = fixCardText(['checks/lib/fix.mjs'], { redCommand: 'node -e "throw 1"' })
  const files = new Map([[FIX_CARD, card], ['checks/lib/fix.mjs', 'x\n']])
  const red = stagedChangePairingProblems({ staged: fixStaged([['M', 'checks/lib/fix.mjs']]), ...harness(files) })
  assert.match(firstOf(red), /不可重放|测试\/门禁资产/)
})

test('改动目录前缀不能命中任意同目录 staged 文件（BUG-189）', () => {
  const card = fixCardText(['checks/lib/'])
  const files = new Map([[FIX_CARD, card], ['checks/lib/unrelated.mjs', 'x\n']])
  const red = stagedChangePairingProblems({
    staged: fixStaged([['M', 'checks/lib/unrelated.mjs']]),
    ...harness(files),
  })
  assert.match(firstOf(red), /不是可复核|文件路径|目录/)
  const exact = fixCardText(['checks/lib/fix.mjs'])
  const files2 = new Map([[FIX_CARD, exact], ['checks/lib/fix.mjs', 'x\n']])
  assert.deepEqual(stagedChangePairingProblems({
    staged: fixStaged([['M', 'checks/lib/fix.mjs']]),
    ...harness(files2),
  }), [])
})

test('修复卡 guard 路径不存在 → 红；挂靠未暂存且不含本 BUG 声明的无关旧测试 → 红', () => {
  const card = fixCardText(['checks/lib/fix.mjs'], { guard: { path: 'tests/checks/missing.test.mjs' } })
  const files = new Map([[FIX_CARD, card], ['checks/lib/fix.mjs', 'x\n']])
  const red = stagedChangePairingProblems({ staged: fixStaged([['M', 'checks/lib/fix.mjs']]), ...harness(files) })
  assert.match(firstOf(red), /guard 路径不存在/)

  const fakeGuardCard = fixCardText(['checks/lib/fix.mjs'], { guard: { path: 'tests/checks/unrelated.test.mjs' } })
  const files2 = new Map([
    [FIX_CARD, fakeGuardCard],
    ['checks/lib/fix.mjs', 'x\n'],
    ['tests/checks/unrelated.test.mjs', "test('unrelated check', () => {})\n"],
  ])
  const fakeRed = stagedChangePairingProblems({ staged: fixStaged([['M', 'checks/lib/fix.mjs']]), ...harness(files2) })
  assert.ok(fakeRed.length > 0 && /未在同一暂存集|BUG-900/.test(fakeRed.join('；')), `挂靠无关旧测试必须红：${fakeRed.join('；')}`)
})

// 负例留证 2026-11-27：修复已随前序 commit 落地（HEAD 中 bug 卡已为 status: 修复落地 且证据齐全），
// 后续单独 git mv 归档为 已修 时不应因代码已在前一次提交而误判假修；HEAD 仍为 等人拍板/排查中 的假归档继续拦截。
test('二段归档：HEAD 已为 修复落地 且实证文件在盘 → R100 单独归档绿；HEAD 未落地或文件缺失 → 仍红', () => {
  const active = '_backlog/bugs/BUG-900-fix.md'
  const archived = '_backlog/_archived/fixed_bugs/BUG-900-fix.md'
  const landedHead = fixCardText(['checks/lib/fix.mjs']).replace('status: 已修', 'status: 修复落地')
  const archivedText = fixCardText(['checks/lib/fix.mjs'])
  const files = new Map([[archived, archivedText], ['checks/lib/fix.mjs', 'x\n']])
  const renameOnly = changes([['R100', active, archived]])

  const ok = stagedChangePairingProblems({
    staged: renameOnly,
    ...harness(files),
    readHead: rel => (rel === active ? landedHead : null),
  })
  assert.deepEqual(ok, [])

  const pendingHead = landedHead.replace('status: 修复落地', 'status: 等人拍板')
  const rejectPending = stagedChangePairingProblems({
    staged: renameOnly,
    ...harness(files),
    readHead: rel => (rel === active ? pendingHead : null),
  })
  assert.match(firstOf(rejectPending), /同一暂存集/)

  const missingCodeFiles = new Map([[archived, archivedText]])
  const rejectMissingFile = stagedChangePairingProblems({
    staged: renameOnly,
    ...harness(missingCodeFiles),
    readHead: rel => (rel === active ? landedHead : null),
  })
  assert.match(firstOf(rejectMissingFile), /同一暂存集/)
})

test('规则 ④ ledger.json 单调棘轮：删/移走/降水位/删守卫/篡改或原地扩张 epochs 必红；重定向迁移与带哈希新增 epoch 绿', () => {
  const headLedger: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 10 },
    permanentGuards: ['tests/legacy/g1.test.mjs'],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 10]],
      fixed_bug_hashes: { '1': '11111111', '2': '22222222', '3': '33333333', '4': '44444444', '5': '55555555', '6': '66666666', '7': '77777777', '8': '88888888', '9': '99999999', '10': 'aaaaaaaa' },
      settled_issues: ['2026-10-01-a'],
      research: ['res-a'],
    }],
  }
  const redirects = new Map([['tests/legacy/g1.test.mjs', 'tests/checks/g1.test.ts']])
  const runWith = (
    nextLedger: BacklogArchiveLedger | string | null,
    stagedRows: Array<[string, ...string[]]> = [['M', BACKLOG_LEDGER_REL]],
    headRaw: string | null = JSON.stringify(headLedger),
  ) => {
    const files = nextLedger === null
      ? new Map<string, string>()
      : new Map([[BACKLOG_LEDGER_REL, typeof nextLedger === 'string' ? nextLedger : JSON.stringify(nextLedger)]])
    return stagedChangePairingProblems({
      staged: changes(stagedRows),
      ...harness(files),
      readHead: rel => (rel === BACKLOG_LEDGER_REL ? headRaw : null),
      redirectMap: redirects,
    })
  }

  const baseEpoch = headLedger.epochs[0]
  assert.ok(baseEpoch !== undefined)
  assert.match(firstOf(runWith(null, [['D', BACKLOG_LEDGER_REL]])), /禁止删除或移走/)
  assert.match(firstOf(runWith(null, [['R100', BACKLOG_LEDGER_REL, '_backlog/_archived/moved.json']])), /禁止删除或移走/)
  assert.match(firstOf(runWith('{broken')), /暂存版结构非法/)
  assert.match(firstOf(runWith({ ...emptyBacklogLedger(), watermark: { nextBugIdFloor: 9 } })), /回退/)
  assert.match(firstOf(runWith({
    ...headLedger,
    epochs: [{
      ...baseEpoch,
      fixed_bugs: [[2, 10]],
      fixed_bug_hashes: Object.fromEntries(Object.entries(baseEpoch.fixed_bug_hashes ?? {}).filter(([k]) => k !== '1')),
    }],
  })), /BUG-1/)
  assert.match(firstOf(runWith({
    ...headLedger,
    epochs: [{ ...baseEpoch, settled_issues: [] }],
  })), /2026-10-01-a/)
  assert.match(firstOf(runWith({
    ...headLedger,
    epochs: [{ ...baseEpoch, research: [] }],
  })), /res-a/)
  assert.match(firstOf(runWith({
    ...headLedger,
    permanentGuards: [],
  })), /permanentGuards/)
  assert.match(firstOf(runWith({
    ...headLedger,
    epochs: [{ ...baseEpoch, fixed_bug_hashes: { ...baseEpoch.fixed_bug_hashes, '1': 'deadbeef' } }],
  })), /fixed_bug_hashes/)
  assert.match(firstOf(runWith({
    ...headLedger,
    epochs: [{ ...baseEpoch, parentSha: 'b'.repeat(40) }],
  })), /元数据/)
  const withoutHashes = (epoch: BacklogArchiveEpoch): BacklogArchiveEpoch => ({
    id: epoch.id,
    date: epoch.date,
    parentSha: epoch.parentSha,
    fixed_bugs: epoch.fixed_bugs,
    settled_issues: epoch.settled_issues,
    research: epoch.research,
  })
  assert.match(firstOf(runWith({
    ...headLedger,
    watermark: { nextBugIdFloor: 11 },
    epochs: [{ ...withoutHashes(baseEpoch), fixed_bugs: [[1, 11]] }],
  })), /历史冻结集/)
  assert.match(firstOf(runWith({
    ...headLedger,
    epochs: [{ ...baseEpoch, settled_issues: [...baseEpoch.settled_issues, '2026-10-03-c'] }],
  })), /历史冻结集/)
  assert.match(firstOf(runWith({
    ...headLedger,
    epochs: [{ ...baseEpoch, research: [...baseEpoch.research, 'res-c'] }],
  })), /历史冻结集/)
  assert.match(firstOf(runWith({
    ...headLedger,
    watermark: { nextBugIdFloor: 20 },
    epochs: [...headLedger.epochs, {
      id: 'epoch-002-2026-12-14',
      date: '2026-12-14',
      parentSha: 'b'.repeat(40),
      fixed_bugs: [[11, 12]],
      settled_issues: [],
      research: [],
    }],
  })), /fixed_bug_hashes/)
  assert.ok(runWith({
    ...headLedger,
    epochs: [],
  }).some(p => p.includes('epochs 不得删减历史批次')))

  // 初次建账本（HEAD 无账本）→ 绿
  assert.deepEqual(runWith(headLedger, [['A', BACKLOG_LEDGER_REL]], null), [])

  // 旧守卫经 redirectMap 合法迁移到新 .ts 路径 + 新增 epoch-002 → 绿
  const monotonic: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 20 },
    permanentGuards: ['tests/checks/g1.test.ts', 'tests/checks/g2.test.ts'],
    epochs: [
      ...headLedger.epochs,
      {
        id: 'epoch-002-2026-12-14',
        date: '2026-12-14',
        parentSha: 'b'.repeat(40),
        fixed_bugs: [[11, 20]],
        fixed_bug_hashes: {
          '11': '11111111', '12': '12121212', '13': '13131313', '14': '14141414', '15': '15151515',
          '16': '16161616', '17': '17171717', '18': '18181818', '19': '19191919', '20': '20202020',
        },
        settled_issues: ['2026-10-02-b'],
        research: ['res-b'],
      },
    ],
  }
  assert.deepEqual(runWith(monotonic), [])
})

// 负例留证 2026-12-13：BUG-812——旧棘轮只防删减，允许把旧 epoch 的 [[1,5]] 扩成 [[1,6]] 且
// 跳过缺失的 fixed_bug_hashes，等于无哈希伪造已出树编号。红配方：恢复「只比较 lostBug」的旧比较 → 本例前三断言绿。
test('BUG-812：历史 epoch 整组冻结；新增 epoch 的 fixed_bugs 必须带完整 fixed_bug_hashes', () => {
  const head: BacklogArchiveLedger = {
    schema: 1,
    watermark: { nextBugIdFloor: 10 },
    permanentGuards: [],
    epochs: [{
      id: 'epoch-001-2026-12-13',
      date: '2026-12-13',
      parentSha: 'a'.repeat(40),
      fixed_bugs: [[1, 5]],
      settled_issues: ['2026-10-01-a'],
      research: ['res-a'],
    }],
  }
  const base = head.epochs[0]
  assert.ok(base !== undefined)
  const run = (ledger: BacklogArchiveLedger): string[] => stagedChangePairingProblems({
    staged: changes([['M', BACKLOG_LEDGER_REL]]),
    ...harness(new Map([[BACKLOG_LEDGER_REL, JSON.stringify(ledger)]])),
    readHead: rel => (rel === BACKLOG_LEDGER_REL ? JSON.stringify(head) : null),
  })
  assert.match(firstOf(run({ ...head, epochs: [{ ...base, fixed_bugs: [[1, 6]] }] })), /历史冻结集/)
  assert.match(firstOf(run({ ...head, epochs: [{ ...base, settled_issues: [...base.settled_issues, '2026-10-02-b'] }] })), /历史冻结集/)
  assert.match(firstOf(run({ ...head, epochs: [{ ...base, research: [...base.research, 'res-b'] }] })), /历史冻结集/)

  const append = (fixedBugHashes?: Record<string, string>): BacklogArchiveLedger => ({
    ...head,
    watermark: { nextBugIdFloor: 20 },
    epochs: [...head.epochs, {
      id: 'epoch-002-2026-12-14',
      date: '2026-12-14',
      parentSha: 'b'.repeat(40),
      fixed_bugs: [[11, 12]],
      ...(fixedBugHashes === undefined ? {} : { fixed_bug_hashes: fixedBugHashes }),
      settled_issues: [],
      research: [],
    }],
  })
  assert.match(firstOf(run(append())), /fixed_bug_hashes/)
  assert.deepEqual(run(append({ '11': 'bbbbbbbb', '12': 'cccccccc' })), [])
})

// 负例留证 2026-12-13：BUG-777——staged-change-pairing 硬编码三位 BUG-\d{3} 致 BUG-1000+ 空卡假绿放行、
// 截断为 BUG-100 碰撞旧测试。红配方：将 BUG_ID_WORD_RE / STAGED_*_BUG_RE 退回三位 BUG-\d{3} → 本例红。
test('BUG-777：四位数/五位数 1000+ 号无证据与截断碰撞 100 号必须拦截；完整证据放行', () => {
  const active1000 = '_backlog/bugs/BUG-1000-example.md'
  const archived1000 = '_backlog/_archived/fixed_bugs/BUG-1000-example.md'
  const emptyCard = '---\nstatus: 已修\nseverity: P1\nopened: 2026-12-13\n---\n\n# BUG-1000\n'
  const emptyArchived = stagedChangePairingProblems({
    staged: changes([['R100', active1000, archived1000]]),
    ...harness(new Map([[archived1000, emptyCard]])),
  })
  assert.ok(emptyArchived.length > 0 && /fix-evidence|不是可复核/.test(emptyArchived.join('；')),
    `BUG-1000 空卡归档必须红：${emptyArchived.join('；')}`)

  const emptyActive = stagedChangePairingProblems({
    staged: changes([['M', active1000]]),
    ...harness(new Map([[active1000, emptyCard.replace('status: 已修', 'status: 修复落地')]])),
  })
  assert.ok(emptyActive.length > 0, 'BUG-1000 活跃 修复落地 无证据必须红')

  // 截断碰撞防线：BUG-1000 仅挂靠声明 BUG-100 的未暂存旧守卫必须拒绝
  const hijackCard = fixCardText(['checks/lib/fix.mjs'], { guard: { path: 'tests/checks/bug100.test.mjs' } })
    .replace('# BUG-900：probe', '# BUG-1000：probe')
  const hijackFiles = new Map([
    [archived1000, hijackCard],
    ['checks/lib/fix.mjs', 'x\n'],
    ['tests/checks/bug100.test.mjs', "test('旧 BUG-100 守卫', () => {})\n"],
  ])
  const hijackRed = stagedChangePairingProblems({
    staged: changes([['R100', active1000, archived1000], ['M', 'checks/lib/fix.mjs']]),
    ...harness(hijackFiles),
  })
  assert.ok(hijackRed.length > 0 && /BUG-1000/.test(hijackRed.join('；')),
    `BUG-1000 不得借 BUG-100 守卫截断放行：${hijackRed.join('；')}`)

  // 负控：携带完整 fix-evidence + 同暂存改动 + BUG-1000 守卫 → 绿
  const validFiles = new Map([
    [archived1000, hijackCard],
    ['checks/lib/fix.mjs', 'x\n'],
    ['tests/checks/bug100.test.mjs', "test('守卫 BUG-1000：边界', () => {})\n"],
  ])
  assert.deepEqual(stagedChangePairingProblems({
    staged: changes([['R100', active1000, archived1000], ['M', 'checks/lib/fix.mjs']]),
    ...harness(validFiles),
  }), [])
})

// 负例留证 2026-12-20：BUG-877——staged 状态过滤只认 /^[AM]/，R100/C100 改名/复制翻「修复落地」
// 直接绕过 fix-evidence 配对审查。修复后 R/C 与 A/M 同判（新路径为卡）。
test('BUG-877：R100/C100 活跃卡翻修复落地也必须过 fix-evidence 配对', () => {
  const text = '---\nstatus: 修复落地\n---\n\n# BUG-999 改名假修\n\n## 修复落地\nNo fix-evidence block!\n'
  for (const status of ['R100', 'C100']) {
    const out = stagedChangePairingProblems({
      staged: changes([[status, '_backlog/bugs/BUG-999.md', '_backlog/bugs/BUG-999-renamed.md']]),
      read: () => text,
      exists: () => true,
    })
    assert.ok(out.length > 0, `${status} 改名的修复落地卡不得绕过 fix-evidence 配对`)
  }
})
