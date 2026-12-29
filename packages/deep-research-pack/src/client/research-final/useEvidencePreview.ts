/**
 * useEvidencePreview.ts —— 终稿行内悬停与全屏右栏对照共用的证据卡懒加载与 LRU 缓存 hook。
 * 严格透传 readArtifact 五态 ArtifactState，绝不静默吞错或把读失败折成空态。
 */
import { useCallback, useEffect, useRef } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { readArtifact, openRun, type RunSource } from '../../lib/run/bundle.ts'
import { normalizeEvidenceRelPath } from '../../lib/run/evidence-card.ts'
import {
  createEvidencePreviewCache,
  extractEvidencePreview,
  type EvidencePreviewEntry,
} from '../../lib/run/evidence-preview.ts'

export function useEvidencePreview(args: {
  readonly sessionId: SessionId | undefined
  readonly cacheEpoch?: number
  readonly getBundleDir: () => string | null
  readonly runSource: (sessionId: SessionId) => RunSource
}): {
  readonly getCached: (relPath: string) => EvidencePreviewEntry | undefined
  readonly loadPreview: (relPath: string, forceRetry?: boolean) => Promise<EvidencePreviewEntry>
} {
  const { sessionId, cacheEpoch = 0, getBundleDir, runSource } = args
  const cacheRef = useRef(createEvidencePreviewCache(48))
  const inflightRef = useRef(new Map<string, Promise<EvidencePreviewEntry>>())
  const inflightControllersRef = useRef(new Map<string, AbortController>())
  const sessionEpochRef = useRef(0)
  const runSourceRef = useRef(runSource)
  runSourceRef.current = runSource
  const bundleDirRef = useRef(getBundleDir)
  bundleDirRef.current = getBundleDir

  const abortAllInflight = useCallback((): void => {
    for (const controller of inflightControllersRef.current.values()) {
      controller.abort()
    }
    inflightControllersRef.current.clear()
    inflightRef.current.clear()
  }, [])

  useEffect(() => {
    sessionEpochRef.current += 1
    cacheRef.current.clear()
    abortAllInflight()
    return () => {
      sessionEpochRef.current += 1
      abortAllInflight()
    }
  }, [sessionId, cacheEpoch, abortAllInflight])

  const keyOf = (relPath: string): string => {
    const dir = bundleDirRef.current() ?? ''
    const clean = normalizeEvidenceRelPath(relPath) ?? relPath.trim().replace(/^\.\//, '')
    return `${dir}::${clean}`
  }

  const getCached = useCallback((relPath: string): EvidencePreviewEntry | undefined => {
    return cacheRef.current.get(keyOf(relPath))
  }, [])

  const loadPreview = useCallback((relPath: string, forceRetry = false): Promise<EvidencePreviewEntry> => {
    const clean = normalizeEvidenceRelPath(relPath)
    const dir = bundleDirRef.current()
    if (sessionId === undefined || dir === null || clean === null) {
      return Promise.resolve({ state: 'invalid' })
    }
    const key = `${dir}::${clean}`
    if (forceRetry) {
      cacheRef.current.delete(key)
      inflightControllersRef.current.get(key)?.abort()
      inflightControllersRef.current.delete(key)
      inflightRef.current.delete(key)
    } else {
      const hit = cacheRef.current.get(key)
      if (hit !== undefined && hit.state !== 'loading' && hit.state !== 'unreadable') return Promise.resolve(hit)
      const pending = inflightRef.current.get(key)
      if (pending !== undefined) return pending
    }

    const epoch = sessionEpochRef.current
    const controller = new AbortController()
    inflightControllersRef.current.set(key, controller)
    const isStale = (): boolean => controller.signal.aborted || sessionEpochRef.current !== epoch
    const work = (async (): Promise<EvidencePreviewEntry> => {
      try {
        const opened = await openRun(runSourceRef.current(sessionId), dir, { signal: controller.signal })
        if (isStale()) {
          return { state: 'unreadable' }
        }
        if (!opened.ok) {
          const failed: EvidencePreviewEntry = { state: opened.reason === 'missing' ? 'absent' : 'unreadable' }
          if (failed.state !== 'unreadable' && sessionEpochRef.current === epoch) cacheRef.current.set(key, failed)
          return failed
        }
        const art = await readArtifact(opened.value, clean, { signal: controller.signal })
        if (isStale()) {
          return { state: 'unreadable' }
        }
        if (art.state !== 'ok') {
          const failed: EvidencePreviewEntry = { state: art.state }
          if (failed.state !== 'unreadable' && sessionEpochRef.current === epoch) cacheRef.current.set(key, failed)
          return failed
        }
        if (art.text === null) {
          const failed: EvidencePreviewEntry = { state: 'invalid' }
          if (sessionEpochRef.current === epoch) cacheRef.current.set(key, failed)
          return failed
        }
        const cardName = clean.slice('evidence/'.length)
        const resolved: EvidencePreviewEntry = { state: 'ok', summary: extractEvidencePreview(cardName, art.text) }
        if (sessionEpochRef.current === epoch) cacheRef.current.set(key, resolved)
        return resolved
      } catch {
        // 证据悬停预览失败返回显式 unreadable 状态；瞬态 unreadable 不落缓存，保证下次可重试。
        return { state: 'unreadable' }
      }
    })().finally(() => {
      if (sessionEpochRef.current === epoch && inflightRef.current.get(key) === work) {
        inflightRef.current.delete(key)
      }
      if (inflightControllersRef.current.get(key) === controller) {
        inflightControllersRef.current.delete(key)
      }
    })

    inflightRef.current.set(key, work)
    return work
  }, [sessionId])

  return { getCached, loadPreview }
}
