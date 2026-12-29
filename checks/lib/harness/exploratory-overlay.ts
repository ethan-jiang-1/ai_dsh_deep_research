// exploratory-overlay.ts — 探索测试专用 overlay 组装器与资源释放生命周期纯核（keyless，零浏览器/子进程依赖）。
//
import { bootOnFreePort, type PortRetryInfo } from '../shared/boot-port.ts'
export interface InspectorOverlayEntry {
  readonly id: string
  readonly name: string
  readonly disabled?: boolean
  readonly config?: Readonly<Record<string, string | number | boolean>>
}
export const INSPECTOR_OVERLAY_ENTRIES: readonly InspectorOverlayEntry[] = Object.freeze([
  Object.freeze({
    id: 'experimental-inspector',
    name: '@deepseek-ai/dsh-experimental-inspector',
    disabled: false,
    config: Object.freeze({ captureFetch: true }),
  }),
  Object.freeze({
    id: 'session-inspector',
    name: '@deepseek-ai/dsh-experimental-session-inspector',
  }),
  Object.freeze({
    id: 'client-ui-stats',
    name: '@deepseek-ai/dsh-experimental-client-ui-stats',
  }),
])
export const INSPECTOR_OVERLAY_PACKAGES = Object.freeze(
  INSPECTOR_OVERLAY_ENTRIES.map(entry => entry.name),
)
const TOP_LEVEL_LOCALE_BLOCK_RE = /^-[ \t]+id:[ \t]+locale[ \t]*\r?\n(?:[ \t]+[^\n]*\r?\n?)*/m
function renderInspectorInsertBlock() {
  const lines = [
    '',
    '- insert:',
    '    # BEGIN exploratory-inspector-block',
  ]
  for (const entry of INSPECTOR_OVERLAY_ENTRIES) {
    lines.push(`    - id: ${entry.id}`)
    lines.push(`      name: '${entry.name}'`)
    if (entry.disabled !== undefined) {
      lines.push(`      disabled: ${String(entry.disabled)}`)
    }
    if (entry.config !== undefined) {
      lines.push('      config:')
      for (const [k, v] of Object.entries(entry.config)) {
        lines.push(`        ${k}: ${typeof v === 'string' ? `'${v}'` : String(v)}`)
      }
    }
  }
  lines.push('    # END exploratory-inspector-block')
  lines.push('')
  lines.push('- id: session-log-download')
  lines.push('  disabled: false')
  lines.push('')
  return lines.join('\n')
}
export function buildExploratoryOverlay(
  rawYaml: string,
  options: { allowMutableLocale?: boolean; inspector?: boolean } = {},
): string {
  if (typeof rawYaml !== 'string') {
    throw new TypeError('exploratory-overlay: rawYaml 必须是字符串')
  }
  const { allowMutableLocale = false, inspector = false } = options
  let out = rawYaml
  if (allowMutableLocale) {
    if (!TOP_LEVEL_LOCALE_BLOCK_RE.test(out)) {
      throw new Error('exploratory-overlay: allowMutableLocale 未在基础 overlay 中找到顶层 "- id: locale" 块（请检查 research.overlay.yml）')
    }
    out = out.replace(TOP_LEVEL_LOCALE_BLOCK_RE, '')
  }
  if (inspector) {
    const missing = INSPECTOR_OVERLAY_PACKAGES.filter(pkg => !out.includes(pkg))
    if (missing.length > 0) {
      const normalized = out.endsWith('\n') ? out : `${out}\n`
      out = normalized + renderInspectorInsertBlock()
    }
  }
  return out
}
export interface ExploratoryLifecycleDeps<TServer, TBrowser, TCtx> {
  pickPort: () => Promise<number>
  bootServer: (port: number) => Promise<TServer>
  launchBrowser: (server: TServer) => Promise<{ browser: TBrowser; ctx: TCtx }>
  closeBrowser: (browser: TBrowser) => Promise<void>
  stopServer: (server: TServer) => Promise<void>
  reclaimPort: (port: number) => Promise<void>
  portAttempts?: number | undefined
  onPortRetry?: ((info: PortRetryInfo) => void) | undefined
}
export async function runExploratoryLifecycle<TServer, TBrowser, TCtx, TResult>(
  deps: ExploratoryLifecycleDeps<TServer, TBrowser, TCtx>,
  fn: (ctx: TCtx) => Promise<TResult>,
): Promise<TResult> {
  let port: number | null = null
  let server: TServer | null = null
  let browser: TBrowser | null = null
  let primaryError: unknown = null
  let hasPrimaryError = false
  let result: { value: TResult } | null = null
  const cleanupErrors: unknown[] = []
  try {
    const attempts = deps.portAttempts ?? 1
    if (attempts > 1) {
      const booted = await bootOnFreePort({
        pick: deps.pickPort,
        attempts,
        boot: async (candidate) => {
          port = candidate
          try {
            return await deps.bootServer(candidate)
          } catch (error) {
            const reason = error instanceof Error ? error.message : String(error)
            if (/EADDRINUSE|address already in use/i.test(reason)) port = null
            throw error
          }
        },
        ...(deps.onPortRetry === undefined ? {} : { onRetry: deps.onPortRetry }),
      })
      port = booted.port
      server = booted.value
    } else {
      port = await deps.pickPort()
      server = await deps.bootServer(port)
    }
    const launched = await deps.launchBrowser(server)
    browser = launched.browser
    result = { value: await fn(launched.ctx) }
  } catch (error) {
    primaryError = error
    hasPrimaryError = true
  } finally {
    if (browser !== null) {
      try { await deps.closeBrowser(browser) } catch (err) { cleanupErrors.push(err) }
    }
    if (server !== null) {
      try { await deps.stopServer(server) } catch (err) { cleanupErrors.push(err) }
    }
    if (port !== null) {
      try { await deps.reclaimPort(port) } catch (err) { cleanupErrors.push(err) }
    }
  }
  if (hasPrimaryError) {
    throw primaryError
  }
  if (cleanupErrors.length > 0) {
    throw cleanupErrors[0]
  }
  if (result === null) {
    throw new Error('exploratory-overlay: 生命周期未产出结果（内部不变量被破坏）')
  }
  return result.value
}
