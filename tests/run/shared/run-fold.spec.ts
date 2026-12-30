// run-fold 回归 — 观察面共享步骤条与回边版本折算 + PBT 状态机单调性质（R4 升级为 canonical）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { hasQuestionBody } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { deriveSteps, latestRunVersion } from '../../../packages/deep-research-pack/src/lib/run/client-run.ts'

test('回边版本投影：稀疏 v1 + v3 文件显示最高真实版本 v3', () => {
  assert.equal(latestRunVersion(['v1.md', 'v3.md', 'notes.md', 'v03.md', 'V4.md']), 3)
})

test('步骤条基本形态与顺序（立项→组队→侦察→挖掘→综合→审查→交付）', () => {
  const empty = deriveSteps({ question: 'absent', team: 'absent', leads: 'absent', evidence: 0, findings: 'absent', review: 'absent', final: 'absent' })
  assert.equal(empty.length, 7)
  assert.ok(empty.every(s => s.state === 'pending'))

  const qOnly = deriveSteps({ question: 'present', team: 'absent', leads: 'absent', evidence: 0, findings: 'absent', review: 'absent', final: 'absent' })
  assert.deepEqual(qOnly.map(s => s.state), ['current', 'pending', 'pending', 'pending', 'pending', 'pending', 'pending'])

  const allDone = deriveSteps({ question: 'present', team: 'present', leads: 'present', evidence: 5, findings: 'present', review: 'present', final: 'present' })
  assert.deepEqual(allDone.map(s => s.label), ['立项', '组队', '侦察', '挖掘', '综合', '审查', '交付'])
  assert.deepEqual(allDone.map(s => s.state), ['done', 'done', 'done', 'done', 'done', 'done', 'current'])

  const teamCursor = deriveSteps({ question: 'present', team: 'present', leads: 'absent', evidence: 0, findings: 'absent', review: 'absent', final: 'absent' })
  assert.deepEqual(teamCursor.map(s => s.state), ['done', 'current', 'pending', 'pending', 'pending', 'pending', 'pending'])

  const gap = deriveSteps({ question: 'present', team: 'present', leads: 'present', evidence: 3, findings: 'absent', review: 'absent', final: 'absent' })
  const [, , gap2, gap3, gap4] = gap
  assert.ok(gap2 !== undefined && gap3 !== undefined && gap4 !== undefined)
  assert.equal(gap3.state, 'current')
  assert.equal(gap2.state, 'done')
  assert.equal(gap4.state, 'pending')
})

// 负例留证 2026-12-03：BUG-512——去掉 run-fold.ts deriveSteps 对 opts?.delivered === true 的终态推进后，末尾 final 步返回 'current' 而非 'done'（exit 1）。
test('BUG-512：delivered=true 且 final=present 时交付步转为 done；未交付/缺席/unknown 不伪造 done', () => {
  const full = { question: 'present', team: 'present', leads: 'present', evidence: 5, findings: 'present', review: 'present', final: 'present' } as const
  const deliveredSteps = deriveSteps(full, undefined, { delivered: true })
  assert.deepEqual(deliveredSteps.map(s => s.state), ['done', 'done', 'done', 'done', 'done', 'done', 'done'])

  const draftOnly = deriveSteps(full, undefined, { delivered: false })
  assert.equal(draftOnly.at(-1)?.state, 'current')

  const absentFinal = deriveSteps({ ...full, final: 'absent' as const }, undefined, { delivered: true })
  assert.equal(absentFinal.at(-1)?.state, 'pending')

  const unknownFinal = deriveSteps({ ...full, final: 'unknown' as const }, undefined, { delivered: true })
  assert.equal(unknownFinal.at(-1)?.state, 'unknown')
  assert.equal(unknownFinal.some(s => s.state === 'current'), false, 'UI-14：已交付态下即使末步 unknown 也不得将前序步标为 current 转圈')
})

// 负例留证 2026-11-22：BUG-359/360；BUG-361/367；BUG-381/382
test('BUG-359/360/361/367/381/382 读失败/空内容步进 unknown，永不被后续 final 补成 done', () => {
  const s1 = deriveSteps({ question: 'present', team: 'present', leads: 'present', evidence: 'unknown', findings: 'present', review: 'unknown', final: 'present' })
  assert.deepEqual(s1.map(s => s.state), ['done', 'done', 'done', 'unknown', 'done', 'unknown', 'current'])

  const s2 = deriveSteps({ question: 'present', team: 'present', leads: 'absent', evidence: 'unknown', findings: 'absent', review: 'absent', final: 'absent' })
  const [, s2_1, , s2_3] = s2
  assert.ok(s2_1 !== undefined && s2_3 !== undefined)
  assert.equal(s2_3.state, 'unknown')
  assert.equal(s2_1.state, 'current')

  const s3 = deriveSteps({ question: 'unknown', team: 'absent', leads: 'present', evidence: 5, findings: 'present', review: 'present', final: 'present' })
  const [s3_0] = s3
  assert.ok(s3_0 !== undefined)
  assert.equal(s3_0.state, 'unknown')

  const s4 = deriveSteps({ question: 'present', team: 'present', leads: 'unknown', evidence: 'unknown', findings: 'unknown', review: 'present', final: 'present' })
  const byKey = Object.fromEntries(s4.map(s => [s.key, s.state]))
  assert.equal(byKey.leads, 'unknown')
  assert.equal(byKey.evidence, 'unknown')
  assert.equal(byKey.findings, 'unknown')
})

test('PBT 状态机性质：任意 (presence/unknown) 组合下 unknown 绝不转 done 且至多一个 current', () => {
  const tri = fc.constantFrom('absent', 'present', 'unknown')
  const evArb = fc.oneof(fc.constant('unknown'), fc.integer({ min: 0, max: 5 }))
  fc.assert(
    fc.property(fc.string(), tri, tri, evArb, tri, tri, tri, (qBody, team, leads, evidence, findings, review, finalState) => {
      const qState = qBody.trim() === '' ? 'unknown' : (hasQuestionBody(qBody) ? 'present' : 'unknown')
      const steps = deriveSteps({ question: qState, team, leads, evidence, findings, review, final: finalState })
      assert.equal(steps.length, 7)
      assert.ok(steps.filter(s => s.state === 'current').length <= 1, '至多只有一个 current 游标')
      const [st0, , , st3, , st5] = steps
      assert.ok(st0 !== undefined && st3 !== undefined && st5 !== undefined)
      if (qState === 'unknown') assert.equal(st0.state, 'unknown')
      if (evidence === 'unknown') assert.equal(st3.state, 'unknown')
      if (review === 'unknown') assert.equal(st5.state, 'unknown')
    }),
    { numRuns: 80 },
  )
})
