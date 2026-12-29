// model.ts — 方法库工作台的纯模型：状态枚举、操作记录形状与无 UI 判据。
//
// 从 MethodLibraryView.tsx 拆出（2026-11-03 审计 P4）。这里只放**无 React**的类型与小函数，
// 组件负责读盘/会话/布局；纯判据可 keyless 单测（operationMetadataMatches / draftOf 等）。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { MethodLibraryAction } from '../../lib/method-library/method-library-operation.ts'
import { META_LABELS, SECTION_LABELS, summaryOfEntry, type LibraryEntry, type LibraryMeta, type LibrarySections } from '../../lib/method-library/library-fold.ts'
import type { MethodLibrarySnapshot } from '../../lib/method-library/method-library-operation-state.ts'
import { BUILTIN_PREFERENCES } from '../../lib/shared/config-tables.ts'
import { builtinWhenToUse } from '../../lib/method-library/method-index.ts'
import type { Draft } from './internal/views.tsx'

import type { MethodLibraryLeaveStatus } from '../contract/hub-types.ts'
export type { MethodLibraryLeaveStatus }

export const LIBRARY_PATH = 'method-library.md'

export type Mode = 'read' | 'edit' | 'new'
export type Segment = 'mine' | 'builtin'
export type LoadState = 'loading' | 'ok' | 'absent' | 'error'

/** 方法库左侧列表拖拽最大宽：受限于容器宽 38%（上限 420px，下限 120px；BUG-482）。 */
export function maxLeftPaneWidth(containerWidth: number | null): number {
  if (containerWidth === null) return 420
  return Math.max(120, Math.min(420, Math.floor(containerWidth * 0.38)))
}

export interface Receipt {
  readonly ok: boolean
  readonly detail: string
}

export interface MethodLibraryOperationRequest {
  readonly action: MethodLibraryAction
  readonly name?: string
  readonly entryText?: string
  readonly confirmOverwrite?: boolean
  readonly instruction: string
}

export interface PendingMethodOperation {
  readonly operationId: string
  readonly sourceSessionId: SessionId
  readonly requestId: string
  turn: number | null
  readonly action: MethodLibraryAction
  readonly name?: string
  readonly entryText?: string
  readonly payloadHash?: string
  readonly expected: MethodLibrarySnapshot
  readonly priorText: string | null
  callId?: string
  timeout: ReturnType<typeof setTimeout>
}

export type OperationOutcome =
  | { readonly kind: 'tool-result'; readonly failed: boolean; readonly result: unknown }
  | { readonly kind: 'turn-end' | 'refresh' }

/** 库条目的名字/摘要筛选（空查询 = 全量）。纯函数，供 hook 与单测共用。 */
export function filterLibraryEntries<
  T extends {
    readonly name: string
    readonly meta?: LibraryMeta
    readonly sections: LibrarySections
    readonly legacyText?: string | null
  },
>(entries: readonly T[], query: string): T[] {
  if (query.trim() === '') return [...entries]
  const q = query.trim().toLowerCase()
  return entries.filter(entry => entry.name.toLowerCase().includes(q)
    || (summaryOfEntry(entry) ?? '').toLowerCase().includes(q))
}

import { isRecord } from '../../lib/shared/text-fold.ts'
export { isRecord }

export function expectedDefaults(operation: PendingMethodOperation): string[] {
  return operation.expected.filter(entry => entry.isDefault).map(entry => entry.name)
}

/** 写后回读的元数据是否对得上本次操作（operationId/默认集合/动作专属字段）。 */
export function operationMetadataMatches(operation: PendingMethodOperation, value: unknown): boolean {
  if (!isRecord(value) || value['operationId'] !== operation.operationId) return false
  const defaults = expectedDefaults(operation)
  if (!Array.isArray(value['defaults']) || JSON.stringify(value['defaults']) !== JSON.stringify(defaults)) return false
  switch (operation.action) {
    case 'save':
    case 'save-and-set-default':
      return value['name'] === operation.name
        && (value['action'] === 'created' || value['action'] === 'updated')
        && value['isDefault'] === (operation.expected.find(entry => entry.name === operation.name)?.isDefault === true)
    case 'set-default':
      return value['action'] === 'set' && value['name'] === operation.name
    case 'clear-default':
      return value['action'] === 'clear'
    case 'remove':
      return value['name'] === operation.name && value['removed'] === true
  }
}

/** 空路由头两字段。 */
export function emptyMeta(): LibraryMeta {
  return { summary: null, whenToUse: null }
}

/** 空四字段草稿。 */
export function emptySections(): LibrarySections {
  return { source: null, verify: null, report: null, limit: null }
}

/** Built-in read-only preference projected as a user-library source. */
export function builtinLibraryEntry(entry: (typeof BUILTIN_PREFERENCES)[number], provenanceLabel: string): LibraryEntry {
  return {
    name: entry.name,
    provenance: provenanceLabel,
    meta: { summary: entry.summary, whenToUse: builtinWhenToUse(entry.name) },
    sections: entry.sections,
    legacyText: null,
    isDefault: false,
  }
}

/** 草稿是否与源条目一致（粗糙但够用的 dirty 判据：用于离开确认，不用于保存）。 */
export function draftOf(entry: LibraryEntry): Draft {
  return {
    name: entry.name,
    meta: {
      summary: entry.meta?.summary ?? null,
      whenToUse: entry.meta?.whenToUse ?? null,
    },
    sections: entry.sections,
    currentName: entry.name,
    provenance: entry.provenance,
    legacyText: entry.legacyText,
  }
}

/** 草稿未填的四字段键（保存前校验；空串与 null 都算缺；标签由 UI 按 locale 取）。 */
export function missingSectionKeys(draft: Draft): (keyof LibrarySections)[] {
  return SECTION_LABELS.filter(({ key }) => {
    const value = draft.sections[key]
    return value === null || value.trim() === ''
  }).map(({ key }) => key)
}

/** 草稿未填的四字段标签（保存前校验；空串与 null 都算缺）。保留给非 UI 面/测试。 */
export function missingSections(draft: Draft): string[] {
  const keys = new Set(missingSectionKeys(draft))
  return SECTION_LABELS.filter(({ key }) => keys.has(key)).map(({ label }) => label)
}

/** 草稿是否有未保存修改（离开确认用；read 模式恒 false）。 */
export function draftDirty(input: {
  readonly draft: Draft | null
  readonly mode: Mode
  readonly selected: LibraryEntry | null
  readonly selectedBuiltinSource: LibraryEntry | null
  readonly selectedRunSource: unknown
}): boolean {
  const { draft, mode, selected, selectedBuiltinSource, selectedRunSource } = input
  if (draft === null || mode === 'read') return false
  if (mode === 'new') {
    return selectedBuiltinSource !== null || selectedRunSource !== null
      || draft.name.trim() !== ''
      || META_LABELS.some(({ key }) => (draft.meta?.[key] ?? null) !== null)
      || SECTION_LABELS.some(({ key }) => draft.sections[key] !== null)
  }
  if (selected === null) return true
  return draft.name !== selected.name
    || META_LABELS.some(({ key }) => (draft.meta?.[key] ?? '') !== (selected.meta?.[key] ?? ''))
    || SECTION_LABELS.some(({ key }) => (draft.sections[key] ?? '') !== (selected.sections[key] ?? ''))
}

/** 为「我的库」生成同一展示序列下重复条目名也唯一稳定的键（同名不互相碰撞）。 */
export function mineEntryKeys<T extends LibraryEntry>(entries: readonly T[]): WeakMap<T, string> {
  const counts = new Map<string, number>()
  const map = new WeakMap<T, string>()
  for (const entry of entries) {
    const nth = counts.get(entry.name) ?? 0
    counts.set(entry.name, nth + 1)
    map.set(entry, `${entry.name}\u0000${String(nth)}`)
  }
  return map
}

/** 当前选中条目：分段内搜索时从 filtered 选，否则从全量 entries 选；有 selectedKey 时精确按实例键命中。 */
export function pickSelectedEntry<T extends LibraryEntry>(input: {
  readonly entries: readonly T[]
  readonly filtered: readonly T[]
  readonly segment: Segment
  readonly query: string
  readonly selectedName: string | null
  readonly selectedKey?: string | null
  readonly entryKeys?: WeakMap<T, string>
}): T | null {
  const { entries, filtered, segment, query, selectedName, selectedKey, entryKeys } = input
  const list = segment === 'mine' && query.trim() !== '' ? filtered : entries
  if (selectedKey !== undefined && selectedKey !== null && entryKeys !== undefined) {
    const byKey = list.find(entry => entryKeys.get(entry) === selectedKey)
    if (byKey !== undefined) return byKey
  }
  return list.find(entry => entry.name === selectedName) ?? null
}
