// host-health.ts — 真浏览器冒烟的主机健康判据（失败归因的纯函数）。
//
/** 默认阈值：**可用内存** < 512MB 或 load1 / CPU > 1.5 视为不健康。
 *  `freeMB` 字段名保留（调用方与测试契约），语义 = 平台可回收的可用内存：
 *  macOS = vm_stat 的 free + inactive + speculative + purgeable；Linux = /proc/meminfo 的
 *  MemAvailable（回退 MemFree+Buffers+Cached）。直接拿 `os.freemem()` 会只算 free pages，
 *  在 macOS 上系统性偏严（BUG-060）。 */
export const HOST_HEALTH_THRESHOLDS = Object.freeze({
  minFreeMB: 512,
  maxLoadPerCpu: 1.5,
})
export interface HostHealthMetrics {
  freeMB?: number | null | undefined
  load1?: number | null | undefined
  cpuCount?: number | null | undefined
}
export interface HostHealthThresholds {
  minFreeMB?: number
  maxLoadPerCpu?: number
}
export interface HostHealthVerdict {
  unhealthy: boolean
  reasons: string[]
  freeMB: number | null
  loadPerCpu: number | null
  cpuCount: number
}
export function availableMemoryMBFromVmStat(text: unknown): number | null {
  const pageSize = Number(/page size of (\d+) bytes/.exec(String(text))?.[1] ?? 4096)
  let pages = 0
  for (const match of String(text).matchAll(/^Pages (?:free|inactive|speculative|purgeable):\s+(\d+)\./gm)) {
    pages += Number(match[1])
  }
  if (!Number.isFinite(pages) || pages <= 0) return null
  return Math.round((pages * pageSize) / 1048576)
}
export function availableMemoryMBFromMeminfo(text: unknown): number | null {
  const kb = (name: string) => {
    const value = new RegExp(`^${name}:\\s+(\\d+)\\s*kB`, 'm').exec(String(text))?.[1]
    return value === undefined ? Number.NaN : Number(value)
  }
  const available = kb('MemAvailable')
  const fallback = (Number.isFinite(kb('MemFree')) ? kb('MemFree') : 0)
    + (Number.isFinite(kb('Buffers')) ? kb('Buffers') : 0)
    + (Number.isFinite(kb('Cached')) ? kb('Cached') : 0)
  const total = Number.isFinite(available) ? available : fallback
  if (!Number.isFinite(total) || total <= 0) return null
  return Math.round(total / 1024)
}
const finiteMetric = (value: unknown) => (
  typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')
    ? Number(value)
    : Number.NaN
)
export function classifyHostHealth(metrics: HostHealthMetrics | null | undefined, thresholds: HostHealthThresholds = {}): HostHealthVerdict {
  const limits = { ...HOST_HEALTH_THRESHOLDS, ...thresholds }
  const freeMB = finiteMetric(metrics?.freeMB)
  const load1 = finiteMetric(metrics?.load1)
  const cpuCount = Math.max(1, Math.floor(Number(metrics?.cpuCount) || 1))
  const reasons: string[] = []
  if (!Number.isFinite(freeMB) || freeMB < limits.minFreeMB) {
    reasons.push(`free ${Number.isFinite(freeMB) ? `${Math.round(freeMB)}MB` : 'unknown'} < ${limits.minFreeMB}MB`)
  }
  const loadPerCpu = Number.isFinite(load1) ? load1 / cpuCount : Number.NaN
  if (!Number.isFinite(loadPerCpu) || loadPerCpu > limits.maxLoadPerCpu) {
    reasons.push(`load/cpu ${Number.isFinite(loadPerCpu) ? loadPerCpu.toFixed(2) : 'unknown'} > ${limits.maxLoadPerCpu}`)
  }
  return {
    unhealthy: reasons.length > 0,
    reasons,
    freeMB: Number.isFinite(freeMB) ? Math.round(freeMB) : null,
    loadPerCpu: Number.isFinite(loadPerCpu) ? Number(loadPerCpu.toFixed(2)) : null,
    cpuCount,
  }
}
export function shouldSkipClientLoadStartup(hostHealth: { freeMB?: number | null } | null | undefined, thresholds: HostHealthThresholds = {}): boolean {
  const limits = { ...HOST_HEALTH_THRESHOLDS, ...thresholds }
  const freeMB = hostHealth?.freeMB
  return freeMB === null || freeMB === undefined || !Number.isFinite(freeMB) || freeMB < limits.minFreeMB
}
/**
 * 冒烟收口判据：有失败 + 主机不健康，且满足以下至少一条时才归因主机 NOT-RUN：
 *   - 出现连接死亡或页面丢失（`connectionDeath || pageLost`）；或
 *   - 主机可用内存缺失或低于 `minFreeMB`（真实 OOM / 渲染超时，BUG-152）。
 * 内存充足且无连接死亡时，单纯高 CPU 负载下的逻辑断言失败仍判产品红（exit 1），不得静默吞红。
 * @param {{ hasFailures: boolean, hostHealth: { unhealthy?: boolean, freeMB?: number | null } | null, connectionDeath?: boolean, pageLost?: boolean }} input
 * @param {Partial<typeof HOST_HEALTH_THRESHOLDS>} [thresholds]
 */
export function isHostUnhealthyVerdict(
  { hasFailures, hostHealth, connectionDeath = false, pageLost = false }: {
    hasFailures: boolean
    hostHealth: { unhealthy?: boolean | null, freeMB?: number | null } | null | undefined
    connectionDeath?: boolean
    pageLost?: boolean
  },
  thresholds: HostHealthThresholds = {},
): boolean {
  if (!hasFailures) return false
  if (!hostHealth?.unhealthy) return false
  const limits = { ...HOST_HEALTH_THRESHOLDS, ...thresholds }
  const freeMB = hostHealth.freeMB
  const memoryExhausted = typeof freeMB !== 'number' || !Number.isFinite(freeMB) || freeMB < limits.minFreeMB
  return connectionDeath || pageLost || memoryExhausted
}
export const HOST_HEALTH_HINT = [
  '清理 stale repo dev web（保留当前 GUI，默认 52887）：',
  '  pgrep -fl "vendor/dsh/apps/cli/src/bin.ts"',
  '  lsof -nP -iTCP -sTCP:LISTEN | grep node',
  '只 kill pid/port 指向本仓 dev server 的进程；不要 kill 当前 GUI。',
  '非 repo 负载：top -l 1 -o cpu -n 10（macOS）/ ps -Ao pid,pcpu,comm -r | head -10（Linux）',
].join('\n')
