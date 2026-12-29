// method-library-test-helpers.ts — Shared test fixtures and real DSH LocaleRuntime translators for Method Library specs.
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { Context } from '../../../../vendor/dsh/vendor/cordis/src/index.ts'
import { LocaleRuntime } from '../../../../vendor/dsh/packages/client/locale/src/client/index.ts'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { MethodLibraryView, type MethodLibraryInjected } from '../../../../packages/deep-research-pack/src/client/method-library/MethodLibraryView.tsx'
import { loadRtl, makeTranslator } from '../../client-dom-helpers.ts'

export const LIBRARY = '## Alpha（2026-11-23，用户）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'

export function makeDshTranslator(lang = 'zh') {
  const ctx = new Context()
  const runtime = new LocaleRuntime(ctx)
  runtime.register('deepResearchPack', { zh, en })
  runtime.setLocale(lang)
  return { t: runtime.bind('deepResearchPack'), dispose: () => ctx.fiber.dispose() }
}

export function wrapTranslator(table: Readonly<Record<string, string>>): (key: string, params?: Record<string, unknown>) => string {
  const base = makeTranslator({ ...table })
  return (key: string, params?: Record<string, unknown>): string => {
    if (params === undefined) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

export type MountViewDeps = Pick<MethodLibraryInjected, 'readLibrary' | 'watchCoach' | 'sendCoach' | 'ensureCoach'>

type RtlModule = Awaited<ReturnType<typeof loadRtl>>

export interface MountedMethodLibraryView {
  readonly container: HTMLElement
  readonly fireEvent: RtlModule['fireEvent']
  readonly cleanup: RtlModule['cleanup']
  readonly act: RtlModule['act']
  readonly waitFor: RtlModule['waitFor']
  readonly t: (key: string, params?: Record<string, unknown>) => string
}

/** 渲染一个只有 Alpha 一条方法的库，并返回 testing-library 句柄与容器。 */
export async function mountView({ readLibrary, watchCoach, sendCoach, ensureCoach }: MountViewDeps): Promise<MountedMethodLibraryView> {
  const rtl = await loadRtl()
  const t = wrapTranslator(zh)
  const utils = rtl.render(createElement(MethodLibraryView, {
    sessionId: SessionId('s1'),
    t,
    readLibrary,
    readPreview: async () => ({ kind: 'absent' as const }),
    listDir: async () => [],
    ensureCoach,
    watchCoach,
    sendCoach,
  }))
  return {
    container: utils.container,
    fireEvent: rtl.fireEvent,
    cleanup: rtl.cleanup,
    act: rtl.act,
    waitFor: rtl.waitFor,
    t,
  }
}

export const buttonWithText = (container: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find(b => (b.textContent ?? '').trim() === text)

export function parseOperationIdFromSentText(sentText: string): string {
  const headerLine = sentText.split('\n')[0]
  assert.ok(typeof headerLine === 'string' && headerLine.startsWith('【方法库操作】'), `sentText 缺少操作头：${sentText}`)
  const parsed: unknown = JSON.parse(headerLine.slice('【方法库操作】'.length))
  assert.ok(parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed), '操作头必须是 JSON 对象')
  const operationId: unknown = Reflect.get(parsed, 'operationId')
  if (typeof operationId !== 'string') throw new Error('操作头必须包含字符串 operationId')
  return operationId
}
