// method-library-model.spec.ts — 方法库纯模型的判据（2026-11-03 P4 拆分）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  builtinLibraryEntry,
  draftDirty,
  draftOf,
  emptySections,
  expectedDefaults,
  filterLibraryEntries,
  missingSections,
  operationMetadataMatches,
  pickSelectedEntry,
  type PendingMethodOperation,
} from '../../../../packages/deep-research-pack/src/client/method-library/model.ts'
import type { LibraryEntry, LibrarySections } from '../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import type { MethodLibrarySnapshot } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-operation-state.ts'

const NOOP_TIMEOUT: PendingMethodOperation['timeout'] = (() => {
  const id = setTimeout(() => {}, 0)
  clearTimeout(id)
  return id
})()

const snapshot = (entries: readonly { readonly name: string; readonly isDefault: boolean }[]): MethodLibrarySnapshot =>
  entries.map(entry => ({
    name: entry.name,
    provenance: null,
    isDefault: entry.isDefault,
    meta: { summary: null, whenToUse: null },
    sections: emptySections(),
    legacyText: null,
  }))

type OpOverrides = Omit<Partial<PendingMethodOperation>, 'name'> & { readonly name?: string | undefined }

const op = (over: OpOverrides = {}): PendingMethodOperation => {
  const resolvedName = 'name' in over ? over.name : '找来源'
  const { name: _ignored, ...rest } = over
  return {
    operationId: 'op-1',
    sourceSessionId: SessionId('s1'),
    requestId: 'r1',
    turn: null,
    action: 'save',
    expected: snapshot([{ name: '找来源', isDefault: false }, { name: '核实', isDefault: true }]),
    priorText: null,
    timeout: NOOP_TIMEOUT,
    ...rest,
    ...(resolvedName !== undefined ? { name: resolvedName } : {}),
  }
}

const makeEntry = (name: string, sections: Partial<LibrarySections> = {}): LibraryEntry => ({
  name,
  provenance: null,
  isDefault: false,
  sections: { ...emptySections(), ...sections },
  legacyText: null,
})

test('expectedDefaults：只收 isDefault 的名字', () => {
  assert.deepEqual(expectedDefaults(op()), ['核实'])
})

test('operationMetadataMatches：正常 save 通过；operationId/默认集合/字段不符即假', () => {
  const meta = { operationId: 'op-1', defaults: ['核实'], name: '找来源', action: 'updated', isDefault: false }
  assert.equal(operationMetadataMatches(op(), meta), true)
  assert.equal(operationMetadataMatches(op(), { ...meta, operationId: 'other' }), false)
  assert.equal(operationMetadataMatches(op(), { ...meta, defaults: [] }), false)
  assert.equal(operationMetadataMatches(op(), { ...meta, name: '别的' }), false)
  assert.equal(operationMetadataMatches(op(), { ...meta, action: 'removed' }), false)
  assert.equal(operationMetadataMatches(op(), null), false)
})

test('operationMetadataMatches：remove / clear-default / set-default 的专属形状', () => {
  const removed = op({ action: 'remove' })
  assert.equal(operationMetadataMatches(removed, { operationId: 'op-1', defaults: ['核实'], name: '找来源', removed: true }), true)
  assert.equal(operationMetadataMatches(removed, { operationId: 'op-1', defaults: ['核实'], name: '找来源', removed: 'yes' }), false)

  const cleared = op({ action: 'clear-default', name: undefined, expected: snapshot([{ name: '找来源', isDefault: false }, { name: '核实', isDefault: false }]) })
  assert.equal(operationMetadataMatches(cleared, { operationId: 'op-1', defaults: [], action: 'clear' }), true)

  const set = op({ action: 'set-default', name: '核实' })
  assert.equal(operationMetadataMatches(set, { operationId: 'op-1', defaults: ['核实'], action: 'set', name: '核实' }), true)
})

test('draftOf / builtinLibraryEntry / emptySections：形状投影', () => {
  const entry = { name: '找来源', provenance: '我的库', sections: { source: 'a', verify: null, report: null, limit: null }, legacyText: null, isDefault: true }
  const draft = draftOf(entry)
  assert.equal(draft.name, entry.name)
  assert.equal(draft.currentName, entry.name)
  assert.equal(draft.provenance, '我的库')
  assert.equal(draft.legacyText, null)

  const builtin = builtinLibraryEntry({ name: '内置', summary: '', sections: { source: 's', verify: null, report: null, limit: null } }, '内置只读')
  assert.equal(builtin.provenance, '内置只读')
  assert.equal(builtin.isDefault, false)

  assert.deepEqual(emptySections(), { source: null, verify: null, report: null, limit: null })
})

test('filterLibraryEntries：空查询全量；名字与摘要大小写不敏感', () => {
  const entries = [
    { name: '找来源', sections: { source: '官方文档优先', verify: null, report: null, limit: null } },
    { name: 'Fact Check', sections: { source: 'Primary sources', verify: null, report: null, limit: null } },
  ]
  assert.equal(filterLibraryEntries(entries, '').length, 2)
  assert.equal(filterLibraryEntries(entries, '来源')[0]!.name, '找来源')
  assert.equal(filterLibraryEntries(entries, 'fact')[0]!.name, 'Fact Check')
  assert.equal(filterLibraryEntries(entries, 'primary')[0]!.name, 'Fact Check')
  assert.deepEqual(filterLibraryEntries(entries, 'missing'), [])
  // 空分区且省略 legacyText 时不得抛出 TypeError（S2a：去 entry as never 后的空安全回归）。
  const emptyEntry = [{ name: '空条目', sections: { source: null, verify: null, report: null, limit: null } }]
  assert.deepEqual(filterLibraryEntries(emptyEntry, '无匹配'), [])
})

test('missingSections：null / 空串都算缺，完整草稿返回空数组', () => {
  const draft = { name: 'x', sections: { source: 'a', verify: null, report: '  ', limit: null }, currentName: 'x', provenance: '', legacyText: null }
  const missing = missingSections(draft)
  assert.equal(missing.length, 3)
  const full = { ...draft, sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' } }
  assert.deepEqual(missingSections(full), [])
})

test('draftDirty：read 恒 false；new 空草稿 false；改名/改节/带来源 true；edit 对照选中', () => {
  const base = { name: '甲', currentName: '甲', provenance: '', legacyText: null }
  const sections = { source: 'a', verify: 'b', report: 'c', limit: 'd' }
  const draft = { ...base, sections }
  const selected = { name: '甲', provenance: '', sections, legacyText: null, isDefault: false }
  const common = { selectedBuiltinSource: null, selectedRunSource: null, selected }
  assert.equal(draftDirty({ ...common, draft, mode: 'read' }), false)
  assert.equal(draftDirty({ ...common, draft: null, mode: 'new' }), false)
  assert.equal(draftDirty({ ...common, draft: { ...draft, name: '', sections: emptySections() }, mode: 'new' }), false)
  assert.equal(draftDirty({ ...common, draft: { ...draft, name: '新' }, mode: 'new' }), true)
  assert.equal(draftDirty({ ...common, draft, mode: 'new', selectedBuiltinSource: selected }), true)
  assert.equal(draftDirty({ ...common, draft, mode: 'edit' }), false)
  assert.equal(draftDirty({ ...common, draft: { ...draft, sections: { ...sections, source: '变了' } }, mode: 'edit' }), true)
  assert.equal(draftDirty({ ...common, draft, mode: 'edit', selected: null }), true)
})

test('pickSelectedEntry：查询态从 filtered 选，非查询从全量选；未命中 null', () => {
  const a = makeEntry('a')
  const b = makeEntry('b')
  const entries = [a, b]
  assert.equal(pickSelectedEntry({ entries, filtered: [b], segment: 'mine', query: 'q', selectedName: 'b' }), b)
  assert.equal(pickSelectedEntry({ entries, filtered: [b], segment: 'mine', query: 'q', selectedName: 'a' }), null)
  assert.equal(pickSelectedEntry({ entries, filtered: [], segment: 'mine', query: '', selectedName: 'a' }), a)
})

// 负例留证 2026-12-04：BUG-556——我的库按 entry.name 选行导致同名条目总是命中第一条；红配方：移除 mineEntryKeys 或仅按 name 匹配 → BUG-556 用例红。
test('BUG-556 mineEntryKeys & pickSelectedEntry：同名自定义条目生成唯一索引键并精确区分选中引用', async () => {
  const model = await import('../../../../packages/deep-research-pack/src/client/method-library/model.ts')
  assert.equal(typeof model.mineEntryKeys, 'function', 'BUG-556：model.ts 必须导出 mineEntryKeys')
  const first = makeEntry('重复法', { source: 'A' })
  const second = makeEntry('重复法', { source: 'B' })
  const entries = [first, second]
  const keys = model.mineEntryKeys(entries)
  assert.notEqual(keys.get(first), keys.get(second), '同名不同实例条目必须生成不同渲染 key')
  assert.equal(
    pickSelectedEntry({ entries, filtered: entries, segment: 'mine', query: '', selectedName: '重复法', selectedKey: keys.get(second) ?? null, entryKeys: keys }),
    second,
    'BUG-556：选第二条同名条目时 pickSelectedEntry 必须返回第二条而非总是第一条',
  )
})
