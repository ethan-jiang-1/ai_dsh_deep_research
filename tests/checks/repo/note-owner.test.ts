// note-owner.test.mjs — Agent Note 承接边纯判据回归（implemented 双向承接 + rejected 活 docs/ 入链）。
//
// 负例留证 2026-12-04：ADR SSOT Slice 1——先红后绿扩展 note-owner 对称覆盖 notes/rejected/：
//   红证：① 本文件四态矩阵断言「0 入链 / 仅自身出链 / 仅 _backlog 或 tests 链 / 仅围栏或反引号引用」均红；
//   ② 扩门禁后未补链前在真仓跑 `verify --only=note-owner`，真仓 6 篇零 docs/ 入链否决件全部点名红；
//   ③ `gates.e2e --gate=note-owner` 的 `note-owner-rejected-orphan` 注入案例点名红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { noteOwnerProblems } from '../../../checks/lib/repo/note-owner.mjs'

const IMPL_NOTE = 'notes/implemented/architecture/2026-12-04-sample.md'
const REJ_NOTE = 'notes/rejected/architecture/2026-12-04-sample-reject.md'
const OK_IMPL = { rel: IMPL_NOTE, text: '见 [合同](../../../docs/contracts/roles.md)。\n' }
const BASE_LIVE = [{ rel: 'docs/architecture.md', text: '# arch\n' }]
const ALL_EXIST = () => true

test('implemented：合法出链或现行面入链通过；零承接边或仅围栏/反引号链接判红', () => {
  const okOut = noteOwnerProblems({ implemented: [OK_IMPL], rejected: [], liveDocs: BASE_LIVE, exists: ALL_EXIST })
  assert.deepEqual(okOut.problems, [])

  const okIn = noteOwnerProblems({
    implemented: [{ rel: IMPL_NOTE, text: '无出链正文。\n' }],
    rejected: [],
    liveDocs: [{ rel: 'docs/contracts/roles.md', text: `见 [样例](../../${IMPL_NOTE})。\n` }],
    exists: ALL_EXIST,
  })
  assert.deepEqual(okIn.problems, [])

  const badFenced = noteOwnerProblems({
    implemented: [{ rel: IMPL_NOTE, text: '```md\n[f](../../../docs/architecture.md)\n```\n`[i](../../../docs/architecture.md)`\n' }],
    rejected: [],
    liveDocs: BASE_LIVE,
    exists: ALL_EXIST,
  })
  assert.match(badFenced.problems.join('\n'), /无现行 owner 承接边/)

  // 三审防回归：implemented 的入链同样只认 IMPL_OWNER_TARGET（_backlog/notes/docs README/reference 不算承接边）
  const badImplIn = noteOwnerProblems({
    implemented: [{ rel: IMPL_NOTE, text: '无出链正文。\n' }],
    rejected: [],
    liveDocs: [
      { rel: '_backlog/issues/2026-12-04-x.md', text: `[r](../../${IMPL_NOTE})\n` },
      { rel: 'notes/implemented/process/2026-12-04-other.md', text: `[r](../../../${IMPL_NOTE})\n` },
      { rel: 'docs/README.md', text: `[r](../${IMPL_NOTE})\n` },
      { rel: 'docs/decisions.md', text: `[r](../${IMPL_NOTE})\n` },
      { rel: 'docs/reference/glossary.md', text: `[r](../../${IMPL_NOTE})\n` },
    ],
    exists: ALL_EXIST,
  })
  assert.match(badImplIn.problems.join('\n'), /无现行 owner 承接边/)
})

test('rejected：四态矩阵——0 入链 / 仅自身出链 / 仅非活 docs 链均红；活 docs/ 入链绿', () => {
  // 1) 0 入链 → 红
  const zeroIn = noteOwnerProblems({
    implemented: [OK_IMPL],
    rejected: [{ rel: REJ_NOTE, text: '无链接。\n' }],
    liveDocs: BASE_LIVE,
    exists: ALL_EXIST,
  })
  assert.match(zeroIn.problems.join('\n'), /无活 docs\/ 入链/)

  // 2) 仅自身出链到 docs/ → 仍红（单向出链不能让读者从活合同发现否决件）
  const selfOutOnly = noteOwnerProblems({
    implemented: [OK_IMPL],
    rejected: [{ rel: REJ_NOTE, text: '关联 [架构](../../../docs/architecture.md)。\n' }],
    liveDocs: BASE_LIVE,
    exists: ALL_EXIST,
  })
  assert.match(selfOutOnly.problems.join('\n'), /无活 docs\/ 入链/)

  // 3) 仅被非活 docs（_backlog/AGENTS/Note→Note/tests/checks/docs/README/reference）或围栏/反引号/注释/不存在目标链接 → 仍红
  const nonAnchorLive = noteOwnerProblems({
    implemented: [OK_IMPL],
    rejected: [{ rel: REJ_NOTE, text: '正文。\n' }],
    liveDocs: [
      { rel: '_backlog/issues/2026-12-04-x.md', text: `[r](../../${REJ_NOTE})\n` },
      { rel: 'AGENTS.md', text: `[r](${REJ_NOTE})\n` },
      { rel: 'notes/implemented/architecture/2026-12-04-other.md', text: `[r](../../../${REJ_NOTE})\n` },
      { rel: 'tests/README.md', text: `[r](../${REJ_NOTE})\n` },
      { rel: 'checks/README.md', text: `[r](../${REJ_NOTE})\n` },
      { rel: 'docs/README.md', text: `[r](../${REJ_NOTE})\n` },
      { rel: 'docs/decisions.md', text: `[r](../${REJ_NOTE})\n` },
      { rel: 'docs/reference/glossary.md', text: `[r](../../${REJ_NOTE})\n` },
      {
        rel: 'docs/contracts/roles.md',
        text: '```md\n' + `[fenced](../../${REJ_NOTE})\n` + '```\n'
          + `\`[inline](../../${REJ_NOTE})\`\n`
          + `\`\`[double-tick](../../${REJ_NOTE})\`\`\n`
          + `<!-- [comment](../../${REJ_NOTE}) -->\n`,
      },
    ],
    exists: ALL_EXIST,
  })
  assert.match(nonAnchorLive.problems.join('\n'), /无活 docs\/ 入链/)

  // 3b) 活 docs/ 链接但目标盘上不存在（exists=false）→ 仍红（不接受幽灵入链）
  const ghostIn = noteOwnerProblems({
    implemented: [OK_IMPL],
    rejected: [{ rel: REJ_NOTE, text: '正文。\n' }],
    liveDocs: [{ rel: 'docs/contracts/roles.md', text: `见 [幽灵](../../${REJ_NOTE})。\n` }],
    exists: p => p !== REJ_NOTE,
  })
  assert.match(ghostIn.problems.join('\n'), /无活 docs\/ 入链/)

  // 4) 活 docs/（contracts/guides/architecture/testing/policy）真实入链 → 绿
  const liveDocCases: ReadonlyArray<[string, string]> = [
    ['docs/contracts/roles.md', `../../${REJ_NOTE}`],
    ['docs/guides/run-ops.md', `../../${REJ_NOTE}`],
    ['docs/architecture.md', `../${REJ_NOTE}`],
    ['docs/testing.md', `../${REJ_NOTE}`],
    ['docs/policy.md', `../${REJ_NOTE}`],
  ]
  for (const [docRel, linkTarget] of liveDocCases) {
    const ok = noteOwnerProblems({
      implemented: [OK_IMPL],
      rejected: [{ rel: REJ_NOTE, text: '正文。\n' }],
      liveDocs: [{ rel: docRel, text: `禁区见 [否决](${linkTarget})。\n` }],
      exists: ALL_EXIST,
    })
    assert.deepEqual(ok.problems, [], `${docRel} 入链应放行`)
  }

  // 三审防回归：含单反引号的双反引号代码段不吞真链；带 "title" / <url> / ?query 的合法 CommonMark 链接均放行
  const regCases: ReadonlyArray<[string, string]> = [
    ['双反引号内含单反引号', `用 \`\`foo \` bar\`\` 说明，见 [真链](../../${REJ_NOTE})，另见 \`baz\`。\n`],
    ['带 title 链接', `见 [真链](../../${REJ_NOTE} "否决理由")。\n`],
    ['尖括号 <url>', `见 [真链](<../../${REJ_NOTE}>)。\n`],
    ['带 ?query#hash', `见 [真链](../../${REJ_NOTE}?v=1#problem)。\n`],
  ]
  for (const [label, text] of regCases) {
    const ok = noteOwnerProblems({
      implemented: [OK_IMPL],
      rejected: [{ rel: REJ_NOTE, text: '正文。\n' }],
      liveDocs: [{ rel: 'docs/contracts/roles.md', text }],
      exists: ALL_EXIST,
    })
    assert.deepEqual(ok.problems, [], `${label} 应正常识别为有效入链`)
  }
})

test('防空语料：implemented 为空或 liveDocs 为空必红；rejected 为空合法', () => {
  const noImpl = noteOwnerProblems({ implemented: [], rejected: [], liveDocs: BASE_LIVE, exists: ALL_EXIST })
  assert.match(noImpl.problems.join('\n'), /防空语料/)

  const noLive = noteOwnerProblems({ implemented: [OK_IMPL], rejected: [], liveDocs: [], exists: ALL_EXIST })
  assert.match(noLive.problems.join('\n'), /防空语料/)
})
