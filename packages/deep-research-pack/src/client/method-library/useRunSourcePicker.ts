// useRunSourcePicker.ts — Thin React wrapper over `createRunSourcePickerController` (zero `useRef`).
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SourcePreview } from '../../lib/method-library/method-library-source.ts'
import type { MethodLibraryReadResult } from '../../lib/method-library/method-library-read.ts'
import { createMutableCell, createRunSourcePickerController, type RunListState } from './store.ts'

export type { RunListState }

export interface RunSourcePickerDeps {
  readonly sessionId: SessionId | undefined
  readonly t: TranslateNS<'deepResearchPack'>
  readonly listDir: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<readonly { type: string; name: string }[] | null>
  readonly readPreview: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<SourcePreview>
  readonly readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
}

export function useRunSourcePicker(deps: RunSourcePickerDeps) {
  const [box] = useState(() => {
    const depsCell = createMutableCell(deps)
    const listeners = new Set<() => void>()
    const ctrl = createRunSourcePickerController({
      getSessionId: () => depsCell.current.sessionId,
      getT: () => depsCell.current.t,
      listDir: (sessionId, path, signal) => depsCell.current.listDir(sessionId, path, signal),
      readPreview: (sessionId, path, signal) => depsCell.current.readPreview(sessionId, path, signal),
      readLibrary: (sessionId, path, signal) => depsCell.current.readLibrary(sessionId, path, signal),
      onChange: () => { for (const listener of [...listeners]) listener() },
    })
    return {
      updateDeps: (next: RunSourcePickerDeps) => { depsCell.current = next },
      ctrl,
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    }
  })
  box.updateDeps(deps)
  const snap = useSyncExternalStore(box.subscribe, box.ctrl.getSnapshot, box.ctrl.getSnapshot)

  useEffect(() => () => { box.ctrl.abort() }, [box])

  return {
    runNames: snap.runNames,
    runState: snap.runState,
    selectedRunSource: snap.selectedRunSource,
    selectedRunLoading: snap.selectedRunLoading,
    loadRunNames: box.ctrl.loadRunNames,
    selectRunSource: box.ctrl.selectRunSource,
    abort: box.ctrl.abort,
    cancelRunRead: box.ctrl.cancelRunRead,
    reset: box.ctrl.reset,
    setSelectedRunSource: box.ctrl.setSelectedRunSource,
    setSelectedRunLoading: box.ctrl.setSelectedRunLoading,
  }
}
