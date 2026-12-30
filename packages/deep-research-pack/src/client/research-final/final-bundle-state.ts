/**
 * final-bundle-state.ts —— 终稿页签加载状态机的判别联合纯 reducer（零 React / 零 IO）。
 *
 * 把原 ResearchFinalTab 中 24 个耦合加载态收敛为三态判别联合（loading | failed | ready），
 * 编译期消除「loading/failed 同时残留旧文档正文或 stale 横幅」等非法组合态，并内置单调 epoch 防迟到覆盖。
 */
import type { BriefDocument } from '../../lib/run/brief-schema.ts'
import type { ArtifactState } from '../../lib/run/bundle.ts'
import type { ReviewVerdict } from '../../lib/review/review-readiness.ts'
import type { ClaimsAuditSummary } from '../../lib/run/claims-verdicts.ts'
import type { EvidencePreviewEntry } from '../../lib/run/evidence-preview.ts'
import type { LoadedFinalBundleResult } from './brief-status.ts'

export type FinalBundleFailureKey = 'finalUnreadable' | 'finalReadFailed' | 'finalEmpty' | 'finalDirUnreadable'

export interface FinalHtmlView {
  readonly name: string
  readonly text: string
}

export interface StudioInspectionState {
  readonly relPath: string
  readonly entry: EvidencePreviewEntry
}

export interface FinalBundleData {
  readonly dir: string
  readonly resolvedPath: string
  readonly availableVersions: readonly number[]
  readonly bodyState: ArtifactState
  readonly readerState: ArtifactState
  readonly briefState: ArtifactState
  readonly text: string | null
  readonly draftText: string | null
  readonly readerText: string | null
  readonly briefDoc: BriefDocument | null
  readonly htmlViews: readonly string[]
  readonly htmlView: FinalHtmlView | null
  readonly claimsSummary: ClaimsAuditSummary
  readonly readerName: string | null
  readonly briefName: string | null
  readonly shownVersion: number | null
  readonly fallback: boolean
  readonly versions: number
  readonly reviewVerdict: ReviewVerdict
  readonly reviewDetail: string | null
}

export type FinalBundleState =
  | {
    readonly kind: 'loading'
    readonly loadEpoch: number
  }
  | {
    readonly kind: 'failed'
    readonly failure: FinalBundleFailureKey
    readonly availableVersions: readonly number[]
    readonly loadEpoch: number
  }
  | {
    readonly kind: 'ready'
    readonly data: FinalBundleData
    readonly stale: boolean
    readonly staleFiles: readonly string[]
    readonly loadEpoch: number
  }

export type FinalBundleAction =
  | { readonly kind: 'doc-reset' }
  | { readonly kind: 'load-start'; readonly epoch: number }
  | { readonly kind: 'load-succeeded'; readonly epoch: number; readonly data: FinalBundleData }
  | { readonly kind: 'load-failed'; readonly epoch: number; readonly failure: FinalBundleFailureKey; readonly availableVersions?: readonly number[] }
  | { readonly kind: 'mark-stale'; readonly staleFiles: readonly string[] }
  | { readonly kind: 'html-switched'; readonly htmlView: FinalHtmlView | null }

export const INITIAL_FINAL_BUNDLE_STATE: FinalBundleState = {
  kind: 'loading',
  loadEpoch: 0,
}

export function finalBundleDataFromLoaded(
  result: Extract<LoadedFinalBundleResult, { readonly ok: true }>,
): FinalBundleData {
  return {
    dir: result.dir,
    resolvedPath: result.resolvedPath,
    availableVersions: result.availableVersions,
    bodyState: result.bodyState,
    readerState: result.readerState,
    briefState: result.briefState,
    text: result.text,
    draftText: result.draftText,
    readerText: result.readerText,
    briefDoc: result.briefDoc,
    htmlViews: result.htmlViews,
    htmlView: result.htmlName !== null && result.htmlText !== null
      ? { name: result.htmlName, text: result.htmlText }
      : null,
    claimsSummary: result.claimsSummary,
    readerName: result.readerName,
    briefName: result.briefName,
    shownVersion: result.shownVersion,
    fallback: result.fallback,
    versions: result.latest,
    reviewVerdict: result.reviewVerdict,
    reviewDetail: result.reviewDetail,
  }
}

export function finalBundleReducer(
  state: FinalBundleState,
  action: FinalBundleAction,
): FinalBundleState {
  switch (action.kind) {
    case 'doc-reset':
      return {
        kind: 'loading',
        loadEpoch: state.loadEpoch + 1,
      }
    case 'load-start':
      if (action.epoch < state.loadEpoch) return state
      if (state.kind === 'ready') {
        return {
          ...state,
          loadEpoch: action.epoch,
        }
      }
      return {
        kind: 'loading',
        loadEpoch: action.epoch,
      }
    case 'load-succeeded':
      if (action.epoch < state.loadEpoch) return state
      return {
        kind: 'ready',
        data: action.data,
        stale: false,
        staleFiles: [],
        loadEpoch: action.epoch,
      }
    case 'load-failed':
      if (action.epoch < state.loadEpoch) return state
      // BUG-387：重读失败也必须原子清旧正文与降级条，切回带重试按钮的失败界面。
      return {
        kind: 'failed',
        failure: action.failure,
        availableVersions: action.availableVersions ?? [],
        loadEpoch: action.epoch,
      }
    case 'mark-stale':
      if (state.kind !== 'ready') return state
      return {
        ...state,
        stale: true,
        staleFiles: action.staleFiles,
      }
    case 'html-switched':
      if (state.kind !== 'ready') return state
      return {
        ...state,
        data: {
          ...state.data,
          htmlView: action.htmlView,
        },
      }
  }
}
