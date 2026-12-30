// browser-tripwire.ts — DSH 0.2.2 浏览器四重控制台绊线与确定性日历时钟纯核（keyless；零 playwright/IO 依赖）。
//
// 权威来源：
//   - 四重绊线：`vendor/dsh/apps/web/tests/scaffold.ts` (`watchConsole` + `acknowledgeReloadConnectionLoss`)
//   - 确定性时钟：`vendor/dsh/apps/web/tests/support.ts` (`pinBrowserClock`；用 Proxy(NativeDate) 固定日历，
//     保留原生 setTimeout/rAF，规避 Playwright page.clock 与宿主机时钟混用时的 32 位负延迟死锁)

/** DSH Web 控制台四重绊线：重连/断层/序号不连续/可选插件启动失败均判红。 */
export const BROWSER_CONSOLE_TRIPWIRE_RE = /connection lost|gap repair|discontinuous|web boot: warning/i

/** 仅用于有意 `page.reload()` 窗口豁免的断连提示。 */
export const RELOAD_CONNECTION_LOSS_RE = /connection lost/i

/** 共享默认固定日历基准（2026-07-15T04:00:00Z = Asia/Shanghai 12:00，远离午夜翻转）。 */
export const DEFAULT_BROWSER_CLOCK_EPOCH_MS = Date.UTC(2026, 6, 15, 4, 0, 0)

/** console 条目里用到的位置信息（真实 Playwright `MessageLocation` 满足超集）。 */
export interface ConsoleLocationLike {
  url?: string
}

/** 一条 console 消息的最小结构（真实 Playwright `ConsoleMessage` 满足；也接受纯对象形态）。 */
export interface ConsoleMessageLike {
  type: (() => string) | string
  text: (() => string) | string
  location?: (() => ConsoleLocationLike) | ConsoleLocationLike
}


/** 读取「方法或纯值」形态的成员：方法以原对象为 this 调用，纯值原样返回（调用方自行收窄）。 */
function readMember(holder: object, key: string): unknown {
  const raw: unknown = Reflect.get(holder, key)
  return typeof raw === 'function' ? Reflect.apply(raw, holder, []) : raw
}

/** console 文本成员 → 字符串（缺省空串，绝不产出 `[object Object]`）。 */
function textOfMember(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/** console 位置成员 → `{ url }` 视图（缺席/形状不符一律当无 url）。 */
function locationOfMember(value: unknown): { url?: string } | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const url: unknown = Reflect.get(value, 'url')
  return typeof url === 'string' ? { url } : undefined
}

/** 一条被豁免的 console.error（具名可审计记账）。 */
export interface IgnoredConsoleError {
  text: string
  url: string
}

/**
 * 判断一条浏览器 console 文本是否命中四重绊线。
 */
export function isConsoleTripwireWarning(text: string): boolean {
  return BROWSER_CONSOLE_TRIPWIRE_RE.test(text)
}

/**
 * 具名可审计过滤器：非 git 工作区（如 seed 夹具）启动后，DSH 0.2.2 宿主会发
 * `GET /api/changes.summary?... -> 404`；仅在显式 opt-in 时把该条 404 归入 `ignoredConsoleErrors`。
 */
export function isExpectedNonGitChanges404(entry: { text: string; url: string }): boolean {
  const text = entry.text
  const url = entry.url
  return /status of 404\b/i.test(text) && url.includes('/api/changes.summary?')
}

/**
 * 创建可观测的控制台绊线状态机（与真实 Playwright `page` 解耦，可毫秒级单测）。
 */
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
    /**
     * 记录一条 console 消息（支持 Playwright ConsoleMessage 或纯 `{ type, text, location }` 对象）。
     */
    recordConsole(message: ConsoleMessageLike): void {
      // Playwright 的 ConsoleMessage 成员是**依赖 this 的 getter/method**：先取到方法再 `.call(message)`
      // 才能既支持方法形态（真实 Playwright）也支持纯数据形态（测试夹具）。直接读 `message.type`
      // 会丢 this 绑定（Proxy 包装后 `this._event` 为 undefined）。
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
    /**
     * 仅豁免有意 `page.reload()` 之后产生的 `connection lost`；早先告警以及全部
     * `gap repair` / `discontinuous` / `web boot: warning` 仍保持致命。
     * @param warningStart - reload 前记录的 `warnings.length`。
     */
    acknowledgeReloadConnectionLoss(warningStart: number): void {
      const start = Math.max(0, Math.min(warnings.length, warningStart || 0))
      const reloadWarnings = warnings.splice(start)
      warnings.push(...reloadWarnings.filter(text => !RELOAD_CONNECTION_LOSS_RE.test(text)))
    },
  }
}

/**
 * 在浏览器上下文内安装 `Date` 代理：仅平移日历时间，原生 `setTimeout` 与 `requestAnimationFrame`
 * 保持真实推进（与 `vendor/dsh/apps/web/tests/support.ts` `pinBrowserClock` 同构）。
 */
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
  // `Reflect.construct`/`Reflect.get` 的返回值是 `any`；在 trap 边界收窄成声明形状，不把 `any` 返回出去。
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

/** 一条 HTTP 层失败：响应 status >= 400，或请求失败（无响应）。 */
export interface HttpFailure {
  readonly status: number | 'failed'
  readonly url: string
  readonly error?: string
}

/** 响应 / 请求失败事件的最小结构（真实 Playwright Response / Request 满足超集）。 */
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

/**
 * 浏览器 HTTP 层失败账：响应 >=400 与 requestfailed 都记；ignore 命中只进 ignored（可审计）。
 * 纯状态机、零 IO —— entry 直挂，也可被进程内测试直测（与 createConsoleTripwire 同形）。
 */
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

/**
 * 浏览器取消/预期噪声的可审计豁免：workspaceFiles 读面（list/read/stat 只读版本探针）与 deviceHub 上报的 net::ERR_ABORTED
 * （页面切换/关闭时在飞请求被 AbortController 取消）以及非 git 工作区的 changes.summary 404。
 * 只用于 `attachConsoleTripwire` 的 ignoreHttpFailure，不吞真实 4xx/5xx 或写请求取消。
 */
export function isBenignBrowserHttpNoise(failure: HttpFailure): boolean {
  if (failure.status === 404 && failure.url.includes('/api/changes.summary?')) return true
  if (failure.status !== 'failed' || failure.error !== 'net::ERR_ABORTED') return false
  return /\/api\/(?:workspaceFiles\/(?:list|read|stat)|deviceHub\/(?:reportRecognition|reportBrowserDetails))/.test(failure.url)
}
