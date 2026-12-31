/**
 * 主界面「方法库」tab（2026-10-21 方法库管理计划 Phase 1/2）。
 *
 * 为什么在这里：方法库管理是 workspace 级用户任务，不是 run 观察、也不该塞在右栏窄页签。
 * DSH 的 `conversation.view` 是 list slot（Chat/Trajectory 同款），第三 tab 全宽、就在对话旁。
 *
 * 交互边界：两列工作台。右侧详情、摘要+访谈、表单检查共享同一活动草稿；新建先选来源。
 * 写操作交给独立 Method Editor Session 的 Host tools，Client 只读 workspace 文件并核对整库结果；
 * 本页签不直写文件、不新增写权限。所有动作显式（保存/设默认/删除二次确认）。
 *
 * 全部可变状态与动作收口至 Layer-0 `createMethodLibraryStore`（零 `useRef` 镜像），
 * 本组件仅通过 `useSyncExternalStore` 订阅不可变快照并渲染视图。
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { MethodLibraryCoachEvent } from '../../../lib/method-library/method-library-events.ts'
import type { SourcePreview } from '../../../lib/method-library/method-library-source.ts'
import type { MethodLibraryReadResult } from '../../../lib/method-library/method-library-read.ts'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
import {
  SECTION_LABELS,
  methodNameIssue,
  summaryOfEntry,
} from '../../../lib/method-library/library-fold.ts'
import { BUILTIN_PREFERENCES } from '../../../lib/shared/config-tables.ts'
import { errorDetailOf } from '../../../lib/shared/error-detail.ts'
import { displayNameOf, displaySummaryOf } from '../../contract/builtin-display.ts'
import { useContainerWidth } from '../../contract/useContainerWidth.ts'
import { BuiltinView, EditorView, LibraryRow, MethodSummaryView, ReadMineView, SourceSelectionView } from './views.tsx'
import { MethodCoachPanel } from './coach.tsx'
import { manualEditPrompt } from '../coach-prompts.ts'
import { ColumnHandle } from './ColumnHandle.tsx'
import { LIBRARY_PATH, builtinLibraryEntry, maxLeftPaneWidth, type MethodLibraryLeaveStatus } from '../model.ts'
import { createMethodLibraryStore } from '../store.ts'
import css from '../library.module.css'

export interface MethodLibraryInjected {
  readonly readLibrary: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<MethodLibraryReadResult>
  /** 方法编辑会话的建/保留（每个活动草稿独立 root session；页内 portal）。 */
  readonly ensureCoach: (sessionId: SessionId, draftKey: string) => Promise<{
    readonly id: SessionId
    readonly reference: {
      release(): void
      readonly ready?: Promise<unknown>
      readonly binding?: { readonly session: { getSnapshot(): { readonly openState: string } } }
    }
  }>
  /** 给方法编辑发一条 prompt（访谈首问、用户手改与显式写操作）。 */
  readonly sendCoach: (
    sessionId: SessionId,
    text: string,
    requestId?: string,
  ) => Promise<{ readonly ok: boolean; readonly detail?: string; readonly uncertain?: boolean }>
  /** 跟随方法编辑会话的 assistant 消息（草稿回填；live only）。 */
  readonly watchCoach: (
    sessionId: SessionId,
    signal: AbortSignal,
    onEvent: (event: MethodLibraryCoachEvent) => void,
    onReady: () => void,
  ) => Promise<void>
  /** 列工作区目录（根用 `.`；空路径被 workspaceFiles 判为 bad request）。 */
  readonly listDir: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<readonly { type: string; name: string }[] | null>
  readonly readPreview: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<SourcePreview>
}

export type MethodLibraryViewProps = { readonly sessionId: SessionId } & PropsLocale<'deepResearchPack'> & MethodLibraryInjected & {
  /** 可选宿主离场守卫注册（Hub 切 tab / 返回对话前检查保存锁与未保存草稿；BUG-480）。 */
  readonly registerLeaveGuard?: (guard: (() => MethodLibraryLeaveStatus) | null) => void
  /** 方法库写操作 verified 落盘后通知同工作区缓存刷新（如 defaultsStore，BUG-781）。 */
  readonly onLibraryMutated?: (sessionId: SessionId) => void
  /** 打开只读「8 种内置分析视角参考」弹窗（V7 Slice 4）。 */
  readonly onOpenLensesReference?: (() => void) | undefined
  /** 点击详情页「用此方法起题」：在新会话输入框预填该方法指令（不自动发送，严守 D18）。 */
  readonly onStartWithMethod?: ((methodName: string) => void) | undefined
  /** 外层 Hub 顶栏已展示「方法库」标题时，隐藏内层重复标题。 */
  readonly hideTitle?: boolean | undefined
}

/**
 * 主界面「方法库」tab。
 * @param props - 会话 ID、locale 词典、方法库读取/Method Editor 注入面。
 */
export function MethodLibraryView(props: MethodLibraryViewProps): ReactNode {
  const { sessionId, t, readLibrary, listDir, readPreview, sendCoach, watchCoach, registerLeaveGuard } = props
  const [rootEl, setRootEl] = useState<HTMLDivElement | null>(null)
  const [store] = useState(() => createMethodLibraryStore({
    sessionId,
    t,
    readLibrary,
    sendCoach,
    listDir,
    readPreview,
    onLibraryMutated: props.onLibraryMutated,
  }))
  store.configure({
    sessionId,
    t,
    readLibrary,
    sendCoach,
    listDir,
    readPreview,
    onLibraryMutated: props.onLibraryMutated,
  })
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const {
    loadState, loadError, query, segment, selectedName,
    entries, entryKeys, filtered, selected, builtin,
    runNames, runState, selectedRunSource, selectedRunLoading, selectedBuiltinSource,
    mode, workbenchStage, draft, draftRevision, activeDraftKey,
    manual, coachFields, sourceFields, activeField, coachBase,
    operationUnknown, receipt, sending, pendingDelete,
    coachId, coachVisible, coachEpoch, interviewStarted, libraryOpen, leftWidth,
  } = state

  const canSaveDraft = draft !== null
    && draft.name.trim() !== ''
    && methodNameIssue(draft.name) === null
    && SECTION_LABELS.every(({ key }) => (draft.sections[key] ?? '').trim() !== '')

  const rootWidth = useContainerWidth(rootEl)
  const narrowPane = rootWidth !== null && rootWidth < 640
  const maxLeftWidth = maxLeftPaneWidth(rootWidth)
  const effectiveLeftWidth = Math.max(120, Math.min(maxLeftWidth, leftWidth))
  useEffect(() => { if (!narrowPane) store.setLibraryOpen(false) }, [narrowPane, store])
  useEffect(() => { store.setInterviewStarted(false) }, [sessionId, activeDraftKey, coachEpoch, store])
  useEffect(() => {
    if (mode === 'read' || workbenchStage === 'source' || coachId === null) store.setInterviewStarted(false)
  }, [mode, workbenchStage, coachId, store])

  useEffect(() => {
    if (registerLeaveGuard === undefined) return undefined
    registerLeaveGuard(() => store.leaveStatus())
    return () => { registerLeaveGuard(null) }
  }, [registerLeaveGuard, store])

  // BUG-742：宿主 Escape 会直接关掉方法编辑 portal，绕过脏草稿守卫；capture 阶段先过守卫，
  // 输入焦点内仍让路（BUG-481 的 IME/文本编辑契约）。
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable === true) return
      if (store.leaveStatus() === 'allow') return
      event.preventDefault()
      event.stopPropagation()
      store.cancel()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => { window.removeEventListener('keydown', onKeyDown, true) }
  }, [store])

  useEffect(() => {
    const controller = new AbortController()
    store.resetSession(controller.signal)
    return () => {
      controller.abort()
      store.abortRunRead()
      store.cleanupTimers()
    }
  }, [sessionId, store])

  useEffect(() => {
    if (mode === 'new' && runState === 'idle') store.loadRunNames()
  }, [mode, runState, store])

  useEffect(() => {
    if (coachId === null) return undefined
    const controller = new AbortController()
    store.onWatchInit()
    void watchCoach(
      coachId,
      controller.signal,
      (event) => { store.onCoachEvent(event) },
      () => { store.onWatchReady() },
    ).then(
      () => { if (!controller.signal.aborted) store.onWatchReset(null) },
      (cause: unknown) => { if (!controller.signal.aborted) store.onWatchReset(errorDetailOf(cause)) },
    )
    return () => { controller.abort() }
  }, [coachId, watchCoach, store])

  // 手改 diff 回传：仅访谈已启动且无在途写盘时，停下 900ms 后同步改动字段给方法编辑（BUG-480）。
  useEffect(() => {
    if (!interviewStarted || sending || store.hasPendingOperation()
      || coachId === null || manual.size === 0 || draft === null) return undefined
    const handle = setTimeout(() => {
      if (store.hasPendingOperation()) return
      void sendCoach(coachId, manualEditPrompt(draft, manual)).catch(() => { /* @silent-catch: manual edit telemetry is fail-soft */ })
    }, 900)
    return () => { clearTimeout(handle) }
  }, [interviewStarted, sending, coachId, draft, manual, sendCoach, store])

  const handleListKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (mode !== 'read' || event.altKey || event.ctrlKey || event.metaKey) return
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const step = event.key === 'ArrowDown' ? 1 : -1
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-method-library-row]')]
    const focusedBtn = event.target instanceof HTMLElement
      ? event.target.closest<HTMLButtonElement>('[data-method-library-row]')
      : null
    const focusedIdx = focusedBtn !== null ? buttons.indexOf(focusedBtn) : -1
    const nextIndexOf = (count: number, fallbackIdx: number): number => {
      const base = focusedIdx >= 0 ? focusedIdx : fallbackIdx
      if (base < 0) return step > 0 ? 0 : count - 1
      return (base + step + count) % count
    }
    if (segment === 'mine') {
      if (filtered.length === 0) return
      event.preventDefault()
      const nextIdx = nextIndexOf(filtered.length, filtered.findIndex(item => item === selected))
      const next = filtered[nextIdx]
      if (next === undefined) return
      if (store.selectMine(next)) {
        store.setSelectedKey(entryKeys.get(next) ?? null)
        if (!narrowPane) buttons[nextIdx]?.focus()
      }
      return
    }
    if (BUILTIN_PREFERENCES.length === 0) return
    event.preventDefault()
    const nextIdx = nextIndexOf(BUILTIN_PREFERENCES.length, BUILTIN_PREFERENCES.findIndex(item => item.name === selectedName))
    const next = BUILTIN_PREFERENCES[nextIdx]
    if (next === undefined) return
    if (store.selectBuiltin(next.name) && !narrowPane) {
      buttons[nextIdx]?.focus()
    }
  }

  return (
    <div ref={setRootEl} data-method-library="" data-method-draft-revision={draftRevision} className={css.root}>
      <div className={css.header}>
        {props.hideTitle !== true && <strong className={css.headerTitle}>{props.t('methodLibrary')}</strong>}
        <span className={css.muted}>{props.t('librarySharedHint')}</span>
        <span className={css.spacer} />
        {narrowPane && (
          <button type="button" data-method-library-toggle="" aria-expanded={libraryOpen} aria-controls="method-library-library-pane" className={css.button} onClick={() => { store.setLibraryOpen(!libraryOpen) }}>
            {libraryOpen ? props.t('workbenchPane') : props.t('libraryPane')}
          </button>
        )}
        {props.onOpenLensesReference !== undefined && (
          <button
            type="button"
            data-testid="methods-open-lenses-ref"
            className={css.button}
            onClick={props.onOpenLensesReference}
          >
            {props.t('methodsOpenLensesRef')}
          </button>
        )}
        <button type="button" className={css.button} onClick={store.refresh}>{props.t('refresh')}</button>
        <button
          type="button"
          data-method-new=""
          className={mode === 'read' ? css.primaryButton : css.button}
          disabled={sending || operationUnknown || mode === 'new'}
          onClick={() => {
            store.beginNew()
          }}
        >
          {props.t('newAction')}
        </button>
      </div>
      {receipt !== null && (
        <div role="status" aria-live="polite" className={receipt.ok ? css.receiptOk : css.receiptError}>
          <span>{receipt.ok ? '✓' : '✕'} {receipt.detail}</span>
          {operationUnknown && (
            <button type="button" data-method-unlock-unknown="" className={css.button} onClick={store.acknowledgeUnknown}>{props.t('operationUnknownUnlock')}</button>
          )}
        </div>
      )}
      <div className={css.body}>
        <aside
          id="method-library-library-pane"
          data-method-library-pane="library"
          className={css.libraryAside}
          style={{
            display: !narrowPane || libraryOpen ? 'block' : 'none',
            flex: narrowPane ? '1 1 auto' : (rootWidth !== null ? `0 0 ${effectiveLeftWidth}px` : `0 0 min(${effectiveLeftWidth}px, 38%)`),
            width: narrowPane ? '100%' : undefined,
            minWidth: narrowPane ? 0 : 120,
            borderRight: narrowPane ? 'none' : '1px solid var(--dsw-alias-border-l1)',
          }}
        >
          <div className={css.segmentBar}>
            <SegmentedControl
              id="method-library-segment"
              value={segment}
              label={props.t('methodsSegmentAria')}
              className={css.segmentControl}
              options={[
                { value: 'mine', label: `${props.t('segmentMine')} (${String(entries.length)})` },
                { value: 'builtin', label: `${props.t('segmentBuiltin')} (${String(BUILTIN_PREFERENCES.length)})` },
              ]}
              onChange={(next) => { store.switchSegment(next) }}
            />
          </div>
          <div className={css.asideTopSlot}>
            {segment === 'mine' ? (
              <div className={css.searchWrap}>
                <input
                  className={css.searchInput}
                  aria-label={props.t('searchMethods')}
                  placeholder={props.t('searchMethods')}
                  value={query}
                  onChange={(event) => { store.setQuery(event.target.value) }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape' && query !== '') {
                      event.stopPropagation()
                      store.setQuery('')
                    }
                  }}
                />
                {query !== '' && (
                  <button
                    type="button"
                    data-testid="method-search-clear"
                    aria-label={props.t('methodsSearchClearAria')}
                    className={css.searchClearBtn}
                    onClick={() => { store.setQuery('') }}
                  >
                    ×
                  </button>
                )}
              </div>
            ) : (
              <div className={css.builtinSlotHint}>
                {props.t('methodsBuiltinCountHint', { count: String(BUILTIN_PREFERENCES.length) })}
              </div>
            )}
          </div>
          <div
            role="region"
            aria-label={props.t('methodsListAria')}
            className={css.listWrap}
            onKeyDown={handleListKeyDown}
          >
            {segment === 'mine' && (
              <>
                {loadState === 'loading' && <div className={css.muted}>{props.t('reading')}</div>}
                {loadState === 'error' && <div className={css.mutedError}>{props.t('loadError', { path: LIBRARY_PATH, detail: loadError })}</div>}
                {loadState === 'absent' && <div className={css.muted}>{props.t('libraryAbsent', { path: LIBRARY_PATH })}</div>}
                {loadState === 'ok' && filtered.length === 0 && <div className={css.muted}>{entries.length === 0 ? props.t('emptyLibrary') : props.t('noMatchingMethods')}</div>}
                {filtered.map(entry => (
                  <LibraryRow
                    key={entryKeys.get(entry) ?? entry.name} name={entry.name}
                    summary={summaryOfEntry(entry) ?? props.t('noSummary')}
                    isDefault={entry.isDefault}
                    missingSummary={(entry.meta?.summary ?? null) === null || (entry.meta?.whenToUse ?? null) === null}
                    selected={selected === entry} t={props.t}
                    onSelect={() => { if (store.selectMine(entry)) store.setSelectedKey(entryKeys.get(entry) ?? null) }}
                  />
                ))}
              </>
            )}
            {segment === 'builtin' && (
              <>
                {BUILTIN_PREFERENCES.map(entry => (
                  <LibraryRow
                    key={entry.name}
                    name={displayNameOf(entry.name, props.t)}
                    summary={displaySummaryOf(entry.name, props.t)}
                    selected={selectedName === entry.name}
                    t={props.t}
                    onSelect={() => { store.selectBuiltin(entry.name) }}
                  />
                ))}
              </>
            )}
          </div>
        </aside>
        {!narrowPane && <ColumnHandle onDrag={(delta) => { store.setLeftWidth(width => Math.max(120, Math.min(maxLeftWidth, width + delta))) }} value={effectiveLeftWidth} min={120} max={maxLeftWidth} label={props.t('columnResize')} />}
        <main
          id="method-library-workbench-pane"
          data-method-library-pane="workbench"
          className={css.workbenchMain}
          style={{ display: narrowPane && libraryOpen ? 'none' : 'flex', paddingRight: narrowPane ? 0 : 12 }}
        >
          {(mode === 'edit' || mode === 'new') && workbenchStage !== 'source' && draft !== null && (
            <MethodSummaryView
              draft={draft} mode={mode} existingNames={entries.map(entry => entry.name)} stage={workbenchStage}
              manualFields={manual} coachFields={coachFields} sourceFields={sourceFields}
              onStageChange={store.setWorkbenchStage}
              onFocusField={(field) => { store.setActiveField(field); store.setWorkbenchStage('form-check') }}
              onRestartSource={store.restartSource} onCancel={store.cancel} canSave={canSaveDraft} sending={sending || operationUnknown}
              onSave={(asDefault) => { void store.save(asDefault) }} t={props.t}
            />
          )}
          <div
            className={`${css.workbenchInner}${mode !== 'read' && workbenchStage === 'interview' ? ` ${css.workbenchInnerInterview}` : ''}`}
            style={{ overflowY: mode === 'read' || workbenchStage !== 'interview' ? 'auto' : 'hidden' }}
          >
            {mode === 'read' && segment === 'builtin' && builtin !== null && <BuiltinView entry={builtin} onUse={() => { store.applyBuiltinReference(builtin) }} onStartWithMethod={props.onStartWithMethod} useLabel={props.t('useBuiltin')} t={props.t} />}
            {mode === 'read' && segment === 'mine' && selected !== null && <ReadMineView entry={selected} pendingDelete={pendingDelete} sending={sending || operationUnknown} onEdit={store.beginEdit} onStartWithMethod={props.onStartWithMethod} onPendingDelete={store.setPendingDelete} onRemove={(entry) => { void store.remove(entry) }} onSetDefault={(entry) => { void store.setDefault(entry) }} onClearDefault={() => { void store.clearDefault() }} t={props.t} />}
            {mode === 'read' && segment === 'mine' && selected === null && (
              <div className={css.mutedPadTop}>
                {loadState === 'absent' ? props.t('noMethodsHint') : query.trim() !== '' ? props.t('noMatchingMethods') : props.t('pickMethodFromLeft')}
              </div>
            )}
            {mode === 'new' && workbenchStage === 'source' && (
              <SourceSelectionView
                builtinChoices={BUILTIN_PREFERENCES.map(entry => builtinLibraryEntry(entry, props.t('builtinReadOnly')))}
                runNames={runNames} runState={runState} selectedRunLoading={selectedRunLoading} onCancelRunRead={store.cancelRunRead}
                selectedBuiltin={selectedBuiltinSource} selectedRun={selectedRunSource}
                onSelectBuiltin={store.setSelectedBuiltinSource} onSelectRun={store.selectRunSource} onLoadRuns={store.loadRunNames}
                onStartBlank={store.startBlank} onStartBuiltin={store.startBuiltinSource}
                onStartRun={store.startRunSource} onCancel={store.cancel} t={props.t}
              />
            )}
            {(mode === 'edit' || mode === 'new') && workbenchStage === 'form-check' && (
              <EditorView
                draft={draft} mode={mode} existingNames={entries.map(entry => entry.name)}
                sending={sending || operationUnknown} t={props.t}
                onNameChange={store.onNameChange} onMetaChange={store.updateMeta} onSectionChange={store.updateSection}
                onSave={(asDefault) => { void store.save(asDefault) }} onCancel={store.cancel}
                coachFields={coachFields} manualFields={manual} sourceFields={sourceFields} activeField={activeField}
                coachUpdated={coachBase !== null} onUndoCoach={store.undoCoach}
              />
            )}
            {(coachVisible || (mode !== 'read' && workbenchStage !== 'source')) && (
              <MethodCoachPanel key={`${sessionId}:${coachEpoch}:${activeDraftKey}`} sessionId={sessionId} draftKey={activeDraftKey ?? 'pending'} visible={(mode === 'edit' || mode === 'new') && workbenchStage === 'interview'} ensure={props.ensureCoach} onCoach={store.onCoachReady} onError={store.onCoachError} onStartInterview={store.startInterview} onInterviewStarted={store.setInterviewStarted} title={props.t('methodEditorTitle')} startLabel={props.t('startInterview')} readyLabel={props.t('interviewReady')} pendingLabel={props.t('startingInterview')} startedLabel={props.t('interviewStarted')} t={props.t} />
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
