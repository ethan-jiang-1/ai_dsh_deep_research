// Method Library workspace reads are complete only when the final page reaches EOF.
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { joinMethodLibraryPages } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-read.ts'
import { methodLibraryEntryHash } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-hash.ts'
import { isCompletedMethodSourceRun, latestFinalVersion } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-source.ts'

test('joins paged Workspace reads without losing line separators', () => {
  assert.equal(joinMethodLibraryPages([
    { text: '## 方法一\n- 找来源: 页面一', lines: 2, eof: false },
    { text: '- 怎么核实: 页面二\n- 不承诺: 页面三', lines: 2, eof: true },
  ]), '## 方法一\n- 找来源: 页面一\n- 怎么核实: 页面二\n- 不承诺: 页面三')
})

test('incomplete or malformed pages cannot be mistaken for a full library', () => {
  assert.equal(joinMethodLibraryPages([{ text: 'partial', lines: 1, eof: false }]), null)
  assert.equal(joinMethodLibraryPages([{ text: '', lines: 0, eof: false }]), null)
  assert.equal(joinMethodLibraryPages([{ text: '', lines: 0, eof: true }]), '')
})

test('source version selection uses the highest numeric immutable final', () => {
  assert.equal(latestFinalVersion([{ name: 'v2.md' }, { name: 'v10.md' }, { name: 'final.md' }, { name: 'v0.md' }]), 'v10.md')
  assert.equal(latestFinalVersion([{ name: 'final.md' }]), null)
})

test('completed run source requires a readable question, final version, and accepted receipt', () => {
  const base: Parameters<typeof isCompletedMethodSourceRun>[0] = {
    hasFinalVersion: true,
    hasDeliverableContent: true,
    runHeader: { kind: 'ok', text: 'phase: accepted', eof: true },
    hasDeliveredRecord: true,
    hasLegacyAcceptance: false,
    question: { kind: 'ok', text: '# Research\nHITL2: approve' },
  }
  assert.equal(isCompletedMethodSourceRun(base), true)
  assert.equal(isCompletedMethodSourceRun({ ...base, hasFinalVersion: false }), false)
  assert.equal(isCompletedMethodSourceRun({ ...base, hasDeliverableContent: false }), false)
  assert.equal(isCompletedMethodSourceRun({ ...base, question: { kind: 'error', detail: 'read failed' } }), false)
  assert.equal(isCompletedMethodSourceRun({ ...base, question: { kind: 'ok', text: '   ' } }), false)
  assert.equal(isCompletedMethodSourceRun({ ...base, hasDeliveredRecord: false }), false)
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'absent' }, hasLegacyAcceptance: true }), true)
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'absent' }, hasLegacyAcceptance: false }), false)
})

test('entry hashes match the standard SHA-256 digest and change with content', async () => {
  assert.equal(await methodLibraryEntryHash('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  assert.notEqual(await methodLibraryEntryHash('abc'), await methodLibraryEntryHash('abd'))
})

// 负例留证 2026-11-12：BUG-084——run 模板写 `- phase: accepted`，旧正则只认行首裸 `phase:`。
// 还原法 = 恢复 /^phase:\s*accepted\s*$/m 且不切头部。
test('BUG-084 完成判据：模板 `- phase:` 与裸 phase 都认，正文假 phase 不认', () => {
  const base: Omit<Parameters<typeof isCompletedMethodSourceRun>[0], 'runHeader'> = {
    hasFinalVersion: true, hasDeliverableContent: true, hasDeliveredRecord: true, hasLegacyAcceptance: false,
    question: { kind: 'ok', text: '# Q\n' },
  }
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '- phase: accepted\n', eof: true } }), true)
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: 'phase: accepted\n', eof: true } }), true)
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '- phase: review\n', eof: true } }), false)
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '- phase: review\n\n## 备注\n\nphase: accepted\n', eof: true } }), false)
})

// 负例留证 2026-11-13：BUG-121——phase 行尾 # 注释被当值的一部分。还原法 = 恢复 \s*$。
test('BUG-121 phase 行接受行尾注释，review 注释仍 false', () => {
  const base: Omit<Parameters<typeof isCompletedMethodSourceRun>[0], 'runHeader'> = { hasFinalVersion: true, hasDeliverableContent: true, hasDeliveredRecord: true, hasLegacyAcceptance: false, question: { kind: 'ok', text: '# Q\n' } }
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '- phase: accepted   # done\n', eof: true } }), true)
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '- phase: accepted # briefing | research | accepted\n', eof: true } }), true)
  assert.equal(isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '- phase: review # x\n', eof: true } }), false)
})

// 负例留证 2026-12-22：BUG-1032 — isCompletedMethodSourceRun 未遮罩围栏，代码块内 phase: accepted 冒充验收。
test('BUG-1032 isCompletedMethodSourceRun：代码围栏内的 phase: accepted 不得算已验收', () => {
  const base: Omit<Parameters<typeof isCompletedMethodSourceRun>[0], 'runHeader'> = {
    hasFinalVersion: true, hasDeliverableContent: true, hasDeliveredRecord: true, hasLegacyAcceptance: false,
    question: { kind: 'ok', text: '# Q\n' },
  }
  assert.equal(
    isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '# Run\n```yaml\nphase: accepted\n```\n## Body\n', eof: true } }),
    false,
    '围栏内 phase: accepted 不得冒充验收',
  )
  assert.equal(
    isCompletedMethodSourceRun({ ...base, runHeader: { kind: 'ok', text: '\uFEFF- phase: accepted\n## Body\n', eof: true } }),
    true,
    '正控：BOM + 正文头部 - phase: accepted 仍有效',
  )
})
