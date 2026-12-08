// boot-port.ts — 自动端口的有界重选（BUG-338），纯逻辑：无 child_process / net 依赖，
// pick 与 boot 都由调用方注入（tests 可直接驱动；入口传 pickFreePort + 真实 boot）。
/** 自动端口重选的重试观察者（调用方注入日志/计数）。 */
export interface PortRetryInfo {
  port: number
  attempt: number
  attempts: number
}

/** 有界重选的入参；`TBooted` 由调用点的 boot 返回值推出（不改变调用方看到的类型）。 */
export interface BootOnFreePortOptions<TBooted> {
  explicitPort?: number | null
  attempts?: number
  boot: (port: number) => Promise<TBooted>
  pick?: () => Promise<number | null>
  onRetry?: (info: PortRetryInfo) => void
}

/**
 * 自动选端口后的有界重选（BUG-338）：检查与 bind 之间的窗口不可能靠预留消除，只能兜住。
 * 显式端口只试一次（用户指定，冲突即报）；自动端口遇 EADDRINUSE 重选，最多 attempts 次，
 * 仍失败抛最后一次错误——不无限重试，也不声称 TOCTOU 已消除。
 */
export async function bootOnFreePort<TBooted>({
  explicitPort = null,
  attempts = 3,
  boot,
  pick,
  onRetry = () => {},
}: BootOnFreePortOptions<TBooted>): Promise<{ port: number; value: TBooted }> {
  if (explicitPort !== null) return { port: explicitPort, value: await boot(explicitPort) }
  let lastError: unknown = null
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (typeof pick !== 'function') throw new TypeError('bootOnFreePort: pick 必须是函数')
    const port = await pick()
    if (port === null) { lastError = new Error('找不到空闲端口'); break }
    try {
      return { port, value: await boot(port) }
    } catch (error) {
      lastError = error
      const reason = error instanceof Error ? error.message : String(error)
      if (!/EADDRINUSE|address already in use/i.test(reason)) throw error
      onRetry({ port, attempt, attempts })
    }
  }
  if (lastError === null) throw new Error('找不到空闲端口')
  if (lastError instanceof Error) throw lastError
  throw new Error(`找不到空闲端口（最后一次启动错误：${JSON.stringify(lastError)}）`)
}
