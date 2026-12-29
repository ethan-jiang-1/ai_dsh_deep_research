// web-banner.ts — DSH web 子进程启动横幅等待与结算纯状态机（BUG-095；零 child_process/net 依赖）。
//
import { startupFailureHint } from './startup-hint.ts'
export const bannerRe = (port: number): RegExp => new RegExp(`http://127\\.0\\.0\\.1:${port}/\\?token=(\\S+)`)
export interface BannerStream {
  setEncoding(encoding: BufferEncoding): unknown
  on(event: 'data', listener: (chunk: unknown) => void): unknown
  off?(event: 'data', listener: (chunk: unknown) => void): unknown
}
export interface BannerChild {
  stdout: BannerStream
  stderr: BannerStream
  on(event: 'exit', listener: (code: number | null) => void): unknown
  on(event: 'error', listener: (error: unknown) => void): unknown
  off?(event: 'exit', listener: (code: number | null) => void): unknown
  off?(event: 'error', listener: (error: unknown) => void): unknown
}
export interface WebBannerOptions {
  port: number
  profile: string
  timeoutMs: number
  tailChars?: number | undefined
}
export interface WebBannerResult {
  token: string
  output: () => string
}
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
