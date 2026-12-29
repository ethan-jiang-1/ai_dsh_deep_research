// browser-tripwire.ts — DSH 0.2.2 浏览器四重控制台绊线与确定性日历时钟纯核（keyless；零 playwright/IO 依赖）。
//
export const BROWSER_CONSOLE_TRIPWIRE_RE = /connection lost|gap repair|discontinuous|web boot: warning/i
export const RELOAD_CONNECTION_LOSS_RE = /connection lost/i
export const DEFAULT_BROWSER_CLOCK_EPOCH_MS = Date.UTC(2026, 6, 15, 4, 0, 0)
export interface ConsoleLocationLike {
  url?: string
}
export interface ConsoleMessageLike {
  type: (() => string) | string
  text: (() => string) | string
  location?: (() => ConsoleLocationLike) | ConsoleLocationLike
}
function readMember(holder: object, key: string): unknown {
  const raw: unknown = Reflect.get(holder, key)
  return typeof raw === 'function' ? Reflect.apply(raw, holder, []) : raw
}
function textOfMember(value: unknown): string {
  return typeof value === 'string' ? value : ''
}
function locationOfMember(value: unknown): { url?: string } | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const url: unknown = Reflect.get(value, 'url')
  return typeof url === 'string' ? { url } : undefined
}
export interface IgnoredConsoleError {
  text: string
  url: string
}
export function isConsoleTripwireWarning(text: string): boolean {
  return BROWSER_CONSOLE_TRIPWIRE_RE.test(text)
}
export function isExpectedNonGitChanges404(entry: { text: string; url: string }): boolean {
  const text = entry.text
  const url = entry.url
  return /status of 404\b/i.test(text) && url.includes('/api/changes.summary?')
}
export function createConsoleTripwire(
  options: { ignoreConsoleError?: (entry: IgnoredConsoleError) => boolean } = {},
) {
  const ignoreConsoleError = typeof options.ignoreConsoleError === 'function' ? options.ignoreConsoleError : null
  const warnings: string[] = []
  const pageErrors: string[] = []
  const consoleErrors: string[] = []
  const ignoredConsoleErrors: IgnoredConsoleError[] = []
  return {
    warnings,
    pageErrors,
    consoleErrors,
    ignoredConsoleErrors,
    recordConsole(message: ConsoleMessageLike): void {
      const kind = textOfMember(readMember(message, 'type'))
      const text = textOfMember(readMember(message, 'text'))
      const loc = locationOfMember(readMember(message, 'location'))
      const url = typeof loc?.url === 'string' ? loc.url : ''
      if (kind === 'error') {
        if (ignoreConsoleError !== null && ignoreConsoleError({ text, url })) {
          ignoredConsoleErrors.push({ text, url })
        } else {
          consoleErrors.push(text)
        }
      }
      if (isConsoleTripwireWarning(text)) warnings.push(text)
    },
    recordPageError(error: unknown): void {
      pageErrors.push(String(error))
    },
    acknowledgeReloadConnectionLoss(warningStart: number): void {
      const start = Math.max(0, Math.min(warnings.length, warningStart || 0))
      const reloadWarnings = warnings.splice(start)
      warnings.push(...reloadWarnings.filter(text => !RELOAD_CONNECTION_LOSS_RE.test(text)))
    },
  }
}
/**
 * 浏览器注入脚本的**字符串正本**：tsx/esbuild 的 `keepNames` 会给函数体注入 `__name(...)`，
 * 而 Playwright 只序列化函数源码——页面里没有该 helper，真浏览器入口会 `ReferenceError: __name is not defined`。
 * 字符串不经过转译，直接注入页面（BUG-757）。
 * @param offsetMs - 相对真实时钟的平移量（毫秒）。
 * @returns 可传给 `addInitScript` / `evaluate` 的脚本字符串。
 */
export function pinnedDateProxyScript(offsetMs: number): string {
  return `(() => {
  const offsetMs = ${JSON.stringify(offsetMs)}
  const NativeDate = globalThis.Date
  const now = () => NativeDate.now() + offsetMs
  const handler = {
    construct(target, args, newTarget) {
      const instance = Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget)
      if (typeof instance !== 'object' || instance === null) throw new Error('installPinnedDateProxy: Reflect.construct 未返回对象')
      return instance
    },
    apply() { return new NativeDate(now()).toString() },
    get(target, property, receiver) {
      if (property === 'now') return now
      return Reflect.get(target, property, receiver)
    },
  }
  globalThis.Date = new Proxy(NativeDate, handler)
})()`
}
export function installPinnedDateProxy(offsetMs: number): void {
  const NativeDate = globalThis.Date
  const now = (): number => NativeDate.now() + offsetMs
  const handler: ProxyHandler<DateConstructor> = {
    construct(target, args, newTarget) {
      const instance: unknown = Reflect.construct(target, args.length === 0 ? [now()] : args, newTarget)
      if (typeof instance !== 'object' || instance === null) throw new Error('installPinnedDateProxy: Reflect.construct 未返回对象')
      return instance
    },
    apply() {
      return new NativeDate(now()).toString()
    },
    get(target, property, receiver) {
      if (property === 'now') return now
      const value: unknown = Reflect.get(target, property, receiver)
      return value
    },
  }
  globalThis.Date = new Proxy(NativeDate, handler)
}
export interface HttpFailure {
  readonly status: number | 'failed'
  readonly url: string
  readonly error?: string
}
export interface HttpResponseLike {
  url(): string
  status(): number
}
export interface HttpRequestFailedLike {
  url(): string
  failure(): { errorText?: string } | null
}
export interface HttpFailureWatchOptions {
  readonly ignore?: (failure: HttpFailure) => boolean
}
export function createHttpFailureWatch(options: HttpFailureWatchOptions = {}) {
  const failures: HttpFailure[] = []
  const ignored: HttpFailure[] = []
  const record = (failure: HttpFailure): void => {
    if (options.ignore !== undefined && options.ignore(failure)) ignored.push(failure)
    else failures.push(failure)
  }
  return {
    failures,
    ignored,
    recordResponse(response: HttpResponseLike): void {
      const status = response.status()
      if (status < 400) return
      record({ status, url: response.url() })
    },
    recordRequestFailed(request: HttpRequestFailedLike): void {
      const errorText = request.failure()?.errorText
      record({
        status: 'failed',
        url: request.url(),
        ...(typeof errorText === 'string' && errorText !== '' ? { error: errorText } : {}),
      })
    },
  }
}
export function isBenignBrowserHttpNoise(failure: HttpFailure): boolean {
  if (failure.status === 404 && failure.url.includes('/api/changes.summary?')) return true
  if (failure.status !== 'failed' || failure.error !== 'net::ERR_ABORTED') return false
  return /\/api\/(?:workspaceFiles\/(?:list|read)|deviceHub\/(?:reportRecognition|reportBrowserDetails))/.test(failure.url)
}
