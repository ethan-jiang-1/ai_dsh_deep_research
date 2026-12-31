/**
 * Host 半：研究驾驶舱的双半宿主入口（bundle 行 name = 本包名）。
 *
 * 装配四项正交宿主子系统：
 *   1. `researchRun` 确定性会话投影（`host/projection-codec.ts`）；
 *   2. 离散 `research:run-anchor` 上下文与 Lead 专属 Agent Teams 开关（`host/run-anchor-and-title.ts`）；
 *   3. 启动期冷会话对账与缓存回填（`host/cold-reconcile.ts`）；
 *   4. 活会话 `turn/end` 兜底标题（`host/run-anchor-and-title.ts`）。
 */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type { ResearchRunProjectionState } from './lib/events/research-projection.ts'
import type { DeriveFallbackTitleOptions } from './session-title-fallback.ts'
import { loadPackPresetIds } from './host/research-presets.ts'
import { researchRunProjectionDefinition } from './host/projection-codec.ts'
import { loadPresetDisplayLabels, reconcileColdSessions, waitForAbortable, waitForAppReady, warnHost } from './host/cold-reconcile.ts'
import { registerLeadAgentTeams, registerLiveTitleFallback, registerRunAnchorContext } from './host/run-anchor-and-title.ts'
import { registerDeliveryReceiptRepairCommand } from './host/delivery-receipt-repair.ts'

const PACK_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Host 半顶层无硬依赖（headless/无 sessionProjections 场景通过 ctx.inject 惰性降级）。 */
export const inject: readonly string[] = []

/** Host plugin body：装配 `researchRun` 投影、run-anchor、Lead Agent Teams 与冷/热兜底标题。 */
export function apply(ctx: Context): void {
  registerDeliveryReceiptRepairCommand(ctx)
  const titleOptions: DeriveFallbackTitleOptions = { presetLabels: loadPresetDisplayLabels(PACK_ROOT) }
  const researchPresets = loadPackPresetIds(PACK_ROOT)
  let resolveProjectionReady: () => void = () => {}
  const projectionReady = new Promise<void>((resolve) => { resolveProjectionReady = resolve })

  ctx.inject(['sessionProjections'], (scoped) => {
    scoped.effect(() => {
      let disposed = false
      let handle: ProjectionHandle<ResearchRunProjectionState> | undefined
      void scoped.sessionProjections.register(researchRunProjectionDefinition).then(
        (registered) => {
          resolveProjectionReady()
          if (disposed) {
            void registered.dispose().catch((error: unknown) => {
              warnHost(scoped, 'researchRun late projection dispose failed', { error: String(error) })
            })
            return
          }
          handle = registered
        },
        (error: unknown) => {
          resolveProjectionReady()
          if (!disposed) warnHost(scoped, 'researchRun projection register failed', { error: String(error) })
        },
      )
      return () => {
        disposed = true
        resolveProjectionReady()
        const current = handle
        handle = undefined
        if (current !== undefined) return current.dispose()
        return undefined
      }
    }, 'deep-research-pack: researchRun session projection')
  })

  registerRunAnchorContext(ctx, researchPresets)
  registerLeadAgentTeams(ctx, (scoped, onPresetSelected) => {
    scoped.effect(
      () => scoped.on('agent-preset/selected', (sessionId, selectedPreset) => {
        void onPresetSelected(sessionId, selectedPreset).catch((error: unknown) => {
          warnHost(scoped, 'deep-research-pack: preset selection handler failed', { error: String(error) })
        })
      }),
      'deep-research-pack: clear Agent Teams mode when a blank session leaves lead preset',
    )
  })

  ctx.inject(['sessionQuery', 'sessionProjections', 'sessionData', 'sessionController'], (scoped) => {
    scoped.effect(() => {
      const abort = new AbortController()
      const isAborted = (): boolean => abort.signal.aborted
      void (async () => {
        await waitForAbortable(projectionReady, abort.signal)
        if (isAborted()) return
        await waitForAppReady(scoped, abort.signal)
        if (isAborted()) return
        await reconcileColdSessions(scoped, abort.signal, titleOptions, researchPresets)
      })().catch((error: unknown) => {
        if (isAborted()) return
        warnHost(scoped, 'BUG-514 cold session reconciliation failed', { error: String(error) })
      })
      return () => { abort.abort() }
    }, 'deep-research-pack: cold session title reconciliation')
  })

  registerLiveTitleFallback(ctx, researchPresets, titleOptions)
}
