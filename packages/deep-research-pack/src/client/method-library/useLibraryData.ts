// useLibraryData.ts — 方法库文本的加载/筛选/选中（无 UI 的读取状态）。
//
// 从 MethodLibraryView.tsx 拆出（2026-11-03 审计 P4）。只负责"库文本 → 条目/筛选/当前选中"；
// 草稿、写操作与会话生命周期另属其他 hook。读失败不抛：absent/error 都落成状态。
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { BUILTIN_PREFERENCES } from '../../lib/shared/config-tables.ts'
import { foldLibrary } from '../../lib/method-library/library-fold.ts'
import { filterLibraryEntries, mineEntryKeys, pickSelectedEntry } from './model.ts'
import type { MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'
import { LIBRARY_PATH, type LoadState, type Segment } from './model.ts'

export interface LibraryDataDeps {
  readonly sessionId: SessionId | undefined
  readonly readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
  /** 新建草稿期间保留空选中，避免 useEffect 立即把左侧抢选回 entries[0]（BUG-481）。 */
  readonly preserveEmptySelection?: boolean
}

export function useLibraryData({ sessionId, readLibrary, preserveEmptySelection = false }: LibraryDataDeps) {
  const [text, setText] = useState<string | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [segment, setSegment] = useState<Segment>('mine')
  const [selectedName, setSelectedNameState] = useState<string | null>(null)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const entries = useMemo(() => foldLibrary(text), [text])
  const entryKeys = useMemo(() => mineEntryKeys(entries), [entries])
  const filtered = useMemo(() => filterLibraryEntries(entries, query), [entries, query])
  const selected = pickSelectedEntry({ entries, filtered, segment, query, selectedName, selectedKey, entryKeys })
  const setSelectedName = useCallback((next: string | null): void => {
    setSelectedNameState(next)
    setSelectedKey((prevKey) => {
      if (next === null) return null
      if (prevKey !== null && prevKey.startsWith(`${next}\u0000`)) return prevKey
      const matched = entries.find((entry) => entry.name === next)
      return matched ? entryKeys.get(matched) ?? null : null
    })
  }, [entries, entryKeys])
  const builtin = segment === 'builtin'
    ? BUILTIN_PREFERENCES.find((entry) => entry.name === selectedName) ?? null
    : null

  const applyLibraryRead = useCallback((result: MethodLibraryReadResult): string | null => {
    if (result.kind === 'absent') {
      setText(null)
      setLoadState('absent')
      setLoadError(null)
      return null
    }
    if (result.kind === 'error') {
      setText(null)
      setLoadState('error')
      setLoadError(result.detail)
      return null
    }
    setText(result.text)
    setLoadState('ok')
    setLoadError(null)
    return result.text
  }, [])

  const load = useCallback(async (signal: AbortSignal): Promise<MethodLibraryReadResult | null> => {
    if (sessionId === undefined) return null
    try {
      const result = await readLibrary(sessionId, LIBRARY_PATH, signal)
      if (signal.aborted) return null
      applyLibraryRead(result)
      return result
    } catch (cause) {
      if (signal.aborted) return null
      const result = { kind: 'error' as const, detail: String(cause) }
      applyLibraryRead(result)
      return result
    }
  }, [sessionId, readLibrary, applyLibraryRead])

  /** 会话切换时把读取面复位（其余状态的复位归组件）。 */
  const reset = useCallback((): void => {
    setText(null)
    setLoadState('loading')
    setLoadError(null)
    setQuery('')
    setSegment('mine')
    setSelectedNameState(null)
    setSelectedKey(null)
  }, [])

  // 文本到位后保证有一个合法选中（仅在「我的库」视图生效，避免切换至「内置参考」或新建草稿时覆盖 selectedName）。
  useEffect(() => {
    if (segment !== 'mine') return
    if (entries.length === 0) {
      setSelectedNameState(null)
      setSelectedKey(null)
      return
    }
    if (selectedName === null) {
      if (!preserveEmptySelection) {
        const first = entries[0]
        setSelectedNameState(first?.name ?? null)
        setSelectedKey(first ? entryKeys.get(first) ?? null : null)
      }
      return
    }
    if (!entries.some((entry) => entry.name === selectedName)) {
      const first = entries[0]
      setSelectedNameState(first?.name ?? null)
      setSelectedKey(first ? entryKeys.get(first) ?? null : null)
    }
  }, [entries, entryKeys, selectedName, segment, preserveEmptySelection])

  return {
    text, setText, loadState, setLoadState, loadError, setLoadError,
    query, setQuery, segment, setSegment, selectedName, setSelectedName,
    selectedKey, setSelectedKey, entryKeys,
    entries, filtered, selected, builtin, applyLibraryRead, load, reset,
  }
}
