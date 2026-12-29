// web-banner.ts — DSH web 子进程启动横幅等待与结算纯状态机（BUG-095；零 child_process/net 依赖）。
//
// 为什么抽离：web-harness.bootWeb 的 spawn 壳在 SMOKE_ONLY，而「成功/提前退出/超时三条结算路径必须清除
// banner timer 并摘除监听器（不留 120–240s 悬挂句柄）」是纯 EventEmitter 状态机契约，应在 keyless 单测中
// 真跑验证句柄归零，而非靠正则搜源码字符串。
/** 从 boot 输出里识别「profile 未随 pin 重钉」（BUG-066）；命中 → 可执行的归因句，否则 ''。 */
export function startupFailureHint(output: string | null | undefined, profile = 'unknown'): string {
  const text = output ?? ''
  if (!/incompatible|Exact-version exemption: not active/i.test(text)) return ''
  const line = text.split(/\r?\n/).reverse().find(item => /incompatible|Exact-version exemption/i.test(item)) ?? ''
  return `profile ${profile} 未随 pin 重钉：插件版本不兼容——先重建该 profile（tools/channel/boot-run.sh / guides/dev-loop.md §2），不是主机慢。`
    + (line.trim() === '' ? '' : `\n证据：${line.trim().slice(0, 240)}`)
}

/** 启动横幅里的 token URL——各站点同一形态（boot 输出一行 `http://127.0.0.1:<port>/?token=…`）。 */
export const bannerRe = (port: number): RegExp => new RegExp(`http://127\\.0\\.0\\.1:${port}/\\?token=(\\S+)`)

/** web 子进程的一条输出流事件面（真 ChildProcess 的 stdout/stderr 与测试 mock 都满足）。 */
export interface BannerStream {
  setEncoding(encoding: BufferEncoding): unknown
  on(event: 'data', listener: (chunk: unknown) => void): unknown
  off?(event: 'data', listener: (chunk: unknown) => void): unknown
}

/** 被等待的 web 子进程：两条输出流 + exit/error 事件面。 */
export interface BannerChild {
  stdout: BannerStream
  stderr: BannerStream
  on(event: 'exit', listener: (code: number | null) => void): unknown
  on(event: 'error', listener: (error: unknown) => void): unknown
  off?(event: 'exit', listener: (code: number | null) => void): unknown
  off?(event: 'error', listener: (error: unknown) => void): unknown
}

/** 等待选项（`port` owner = 调用站点；`tailChars` = 失败信息里保留的输出尾长）。 */
export interface WebBannerOptions {
  port: number
  profile: string
  timeoutMs: number
  tailChars?: number | undefined
}

/** 横幅命中结果：token + 累积输出读取器（`output()` 返回截至当前的完整启动输出）。 */
export interface WebBannerResult {
  token: string
  output: () => string
}

/**
 * 监听已派生的 web 子进程流直到打出启动横幅、提前退出或超时；任一路径落定即清理 timer 与流/退出监听。
 */
export function waitForWebBanner(
  child: BannerChild,
  { port, profile, timeoutMs, tailChars = 600 }: WebBannerOptions,
): Promise<WebBannerResult> {
  let output = ''
  const targetRe = bannerRe(port)
  return new Promise((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined = undefined
    const settle = <T>(fn: (value: T) => void, value: T): void => {
      if (settled) return
      settled = true
      if (timer !== undefined) {
        clearTimeout(timer)
        timer = undefined
      }
      child.stdout.off?.('data', onData)
      child.stderr.off?.('data', onData)
      child.off?.('exit', onExit)
      child.off?.('error', onError)
      fn(value)
    }
    const onData = (chunk: unknown): void => {
      output += String(chunk)
      const match = targetRe.exec(output)
      if (match !== null) {
        const token = match[1]
        if (token !== undefined) settle(resolve, { token, output: () => output })
      }
    }
    const hintSuffix = (): string => {
      const hint = startupFailureHint(output, profile)
      return hint === '' ? '' : `\n${hint}`
    }
    const onExit = (code: number | null): void => {
      settle(
        reject,
        new Error(`web 进程提前退出（code ${String(code)}）${hintSuffix()}\n${output.slice(-tailChars)}`),
      )
    }
    const onError = (error: unknown): void => {
      settle(
        reject,
        new Error(`web 进程启动失败（${error instanceof Error ? error.message : String(error)}）${hintSuffix()}`),
      )
    }
    // setEncoding：管道 chunk 可落在多字节字符中间，不先解码会撕成 U+FFFD（判据匹配假红）。
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('exit', onExit)
    child.on('error', onError)
    timer = setTimeout(
      () => {
        settle(reject, new Error(`等待启动横幅超时${hintSuffix()}\n${output.slice(-tailChars)}`))
      },
      timeoutMs,
    )
  })
}
