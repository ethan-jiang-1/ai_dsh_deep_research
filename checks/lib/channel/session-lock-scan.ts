// session-lock-scan.ts — `<DSH_HOME>/sessions/**/session.lock` 活持锁扫描与撞锁格式化纯核（keyless；零 child_process）。
//
// 为什么只认活进程 FD（不按盘上文件存在判占）：vendor/dsh 的 SessionWriteLease
// 用 POSIX flock(2) 持锁，且释放后故意保留 `session.lock` 以维持稳定 inode（lease.ts）。
// 因此磁盘存在 `session.lock` 是常态，只有 `lsof` 观察到仍有活进程打开该文件才构成撞锁。

const normPath = (p: unknown): string => String(p ?? '').replace(/\\/g, '/').replace(/\/+$/, '')

/** 一条 lsof 字段流记录（`-F pcfnT` 形态）。 */
export interface LsofRecord {
  pid: number
  command: string
  fd: string
  name: string
  tcpState: string | null
}

/** TCP LISTEN 条目（pid/command/port/address 去重排序后）。 */
export interface TcpListener {
  pid: number
  command: string
  port: number
  address: string
}

/** 隔离 home 下的 session.lock 活持锁者（按 pid+path 去重后）。 */
export interface SessionLockHolder {
  pid: number
  command: string
  fd: string
  group: string
  sessionId: string
  lockPath: string
}

/** 持锁者 + 其进程的 TCP LISTEN 端口（纯函数关联，不改原对象）。 */
export interface SessionLockHolderWithPorts extends SessionLockHolder {
  ports: number[]
}

/**
 * 解析 `lsof -nP -F pcfnT` 字段流为扁平记录数组（支持含空格路径）。
 * @param {string} stdout
 * @returns {Array<{ pid: number, command: string, fd: string, name: string, tcpState: string | null }>}
 */
export function parseLsofFieldOutput(stdout: string): LsofRecord[] {
  const records: LsofRecord[] = []
  let pid: number | null = null
  let command = ''
  let fd = ''
  let lastRecord: LsofRecord | null = null

  for (const rawLine of String(stdout ?? '').split('\n')) {
    const line = rawLine.replace(/\r$/, '')
    if (line === '') continue
    const tag = line[0]
    const value = line.slice(1)
    if (tag === 'p') {
      const parsedPid = Number(value)
      pid = Number.isInteger(parsedPid) && parsedPid > 0 ? parsedPid : null
      command = ''
      fd = ''
      lastRecord = null
    } else if (tag === 'c') {
      command = value
    } else if (tag === 'f') {
      fd = value
      lastRecord = null
    } else if (tag === 'n') {
      if (pid !== null && value !== '') {
        lastRecord = { pid, command, fd, name: value, tcpState: null }
        records.push(lastRecord)
      } else {
        lastRecord = null
      }
    } else if (tag === 'T') {
      if (lastRecord !== null && value.startsWith('ST=')) {
        lastRecord.tcpState = value.slice(3)
      }
    }
  }
  return records
}

/**
 * 从 lsof 记录中提取指定隔离 `homeDir/sessions/<group>/<session>/session.lock` 的活持锁者（按 pid+path 去重）。
 * @param {readonly { pid: number, command: string, fd: string, name: string }[]} records
 * @param {string | readonly string[]} homeDirs
 * @param {{ ignorePids?: readonly number[] }} [opts]
 * @returns {Array<{ pid: number, command: string, fd: string, group: string, sessionId: string, lockPath: string }>}
 */
/** `extractSessionLockHolders` 选项：忽略指定 pid（启动锁持有者等）。 */
export interface ExtractSessionLockHoldersOptions {
  ignorePids?: readonly number[]
}

export function extractSessionLockHolders(
  records: readonly LsofRecord[],
  homeDirs: string | readonly string[],
  { ignorePids = [] }: ExtractSessionLockHoldersOptions = {},
): SessionLockHolder[] {
  const roots = (Array.isArray(homeDirs) ? homeDirs : [homeDirs])
    .map(h => `${normPath(h)}/sessions/`)
    .filter(s => s !== '/sessions/')
  if (roots.length === 0) return []
  const ignored = new Set(ignorePids.map(p => Number(p)))
  const seen = new Set<string>()
  const holders: SessionLockHolder[] = []

  for (const rec of records) {
    if (!rec || ignored.has(rec.pid)) continue
    const path = normPath(rec.name)
    if (!path.endsWith('/session.lock')) continue
    const matchedRoot = roots.find(prefix => path.startsWith(prefix))
    if (matchedRoot === undefined) continue
    const rel = path.slice(matchedRoot.length)
    const parts = rel.split('/')
    if (parts.length < 2 || parts[parts.length - 1] !== 'session.lock') continue
    const group = parts[0]
    const rawDir = parts[parts.length - 2]
    if (group === undefined || rawDir === undefined) continue
    const sessionId = rawDir.startsWith('session-') ? rawDir.slice('session-'.length) : rawDir
    const dedupeKey = `${rec.pid}:${path}`
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    holders.push({
      pid: rec.pid,
      command: rec.command || 'unknown',
      fd: rec.fd || '',
      group,
      sessionId,
      lockPath: path,
    })
  }
  return holders.sort((a, b) => (a.pid - b.pid) || a.lockPath.localeCompare(b.lockPath))
}

/**
 * 从 `lsof -nP -iTCP -sTCP:LISTEN -F pcnT` 记录提取 `pid -> sorted ports[]` 映射。
 * @param {readonly { pid: number, name: string, tcpState?: string | null }[]} records
 * @returns {Map<number, number[]>}
 */
export function extractListeningPortsByPid(records: readonly LsofRecord[]): Map<number, number[]> {
  const map = new Map<number, Set<number>>()
  for (const rec of records) {
    if (!rec || !Number.isInteger(rec.pid)) continue
    if (rec.tcpState !== null && rec.tcpState !== undefined && rec.tcpState !== 'LISTEN') continue
    if (rec.name.includes('->')) continue
    const match = /^[^ ]*:(\d+)(?:\s*\(LISTEN\))?$/.exec(rec.name)
    if (match === null) continue
    const port = Number(match[1])
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue
    if (!map.has(rec.pid)) map.set(rec.pid, new Set())
    map.get(rec.pid)?.add(port)
  }
  const out = new Map<number, number[]>()
  for (const [pid, ports] of map.entries()) {
    out.set(pid, [...ports].sort((a, b) => a - b))
  }
  return out
}

/**
 * 从 `lsof -nP -iTCP -sTCP:LISTEN -F pcnT` 记录提取去重排序后的 TCP LISTEN 列表（单一解析正本）。
 * @param {readonly { pid: number, command: string, name: string, tcpState?: string | null }[]} records
 * @returns {Array<{ pid: number, command: string, port: number, address: string }>}
 */
export function extractTcpListeners(records: readonly LsofRecord[]): TcpListener[] {
  const listeners: TcpListener[] = []
  const seen = new Set<string>()
  for (const rec of records) {
    if (!rec || !Number.isInteger(rec.pid)) continue
    if (rec.tcpState !== null && rec.tcpState !== undefined && rec.tcpState !== 'LISTEN') continue
    if (rec.name.includes('->')) continue
    const match = /^([^ ]*):(\d+)(?:\s*\(LISTEN\))?$/.exec(rec.name)
    if (match === null) continue
    const port = Number(match[2])
    if (!Number.isInteger(port) || port < 1 || port > 65535) continue
    const key = `${rec.pid}:${port}`
    if (seen.has(key)) continue
    seen.add(key)
    listeners.push({ pid: rec.pid, command: rec.command || 'unknown', port, address: rec.name })
  }
  return listeners.sort((a, b) => (a.port - b.port) || (a.pid - b.pid))
}

/**
 * 把监听端口信息关联到持锁条目上（纯函数，不改原对象）。
 * @param {readonly { pid: number, command: string, fd: string, group: string, sessionId: string, lockPath: string }[]} holders
 * @param {Map<number, number[]>} portsByPid
 */
export function attachPortsToHolders(
  holders: readonly SessionLockHolder[],
  portsByPid: Map<number, number[]>,
): SessionLockHolderWithPorts[] {
  return holders.map(h => ({
    ...h,
    ports: portsByPid.get(h.pid) ?? [],
  }))
}

/**
 * 综合 `lsof` 两路输出判别当前 `DSH_HOME/sessions` 是否存在活持锁冲突。
 * 注意：macOS 下 `lsof` 权限/stat 失败也会返回 status=1 但写 stderr，故只在 stdout/stderr 均空时才判 `clear`。
 * @param {{
 *   lsofSessionsResult: { status: number | null, stdout?: string, stderr?: string, errorCode?: string | null },
 *   lsofListenResult?: { status: number | null, stdout?: string, stderr?: string, errorCode?: string | null } | null,
 *   portsByPid?: Map<number, number[]> | null,
 *   homeDirs: string | readonly string[],
 *   ignorePids?: readonly number[],
 * }} input
 * @returns {{
 *   status: 'clear' | 'conflict' | 'unverified',
 *   holders: Array<{ pid: number, command: string, fd: string, group: string, sessionId: string, lockPath: string, ports: number[] }>,
 *   reason: string | null,
 * }}
 */
/** lsof 执行结果（spawnSync 投影；`errorCode` = 执行期 errno，如 EPERM/缺席 = null）。 */
export interface LsofRunResult {
  status: number | null
  stdout?: string | undefined
  stderr?: string | undefined
  errorCode?: string | null
}

/** `evaluateSessionLockScan` 入参：两路 lsof 结果 + 隔离 home 名单。 */
export interface EvaluateSessionLockScanInput {
  lsofSessionsResult: LsofRunResult | null | undefined
  lsofListenResult?: LsofRunResult | null
  portsByPid?: Map<number, number[]> | null
  homeDirs: string | readonly string[]
  ignorePids?: readonly number[]
}

/** 扫描三态判据（unverified ≠ clear：lsof 不可用绝不 fail-open）。 */
export interface SessionLockScanVerdict {
  status: 'clear' | 'conflict' | 'unverified'
  holders: SessionLockHolderWithPorts[]
  reason: string | null
}

export function evaluateSessionLockScan({
  lsofSessionsResult,
  lsofListenResult = null,
  portsByPid = null,
  homeDirs,
  ignorePids = [],
}: EvaluateSessionLockScanInput): SessionLockScanVerdict {
  if (!lsofSessionsResult || lsofSessionsResult.errorCode) {
    return {
      status: 'unverified',
      holders: [],
      reason: `lsof 无法执行（${lsofSessionsResult?.errorCode ?? 'unknown'}），跳过 session.lock 活锁扫描`,
    }
  }
  const stdout = String(lsofSessionsResult.stdout ?? '')
  const stderr = String(lsofSessionsResult.stderr ?? '').trim()
  if (lsofSessionsResult.status !== 0 && lsofSessionsResult.status !== 1) {
    return {
      status: 'unverified',
      holders: [],
      reason: `lsof +D 退出码 ${String(lsofSessionsResult.status)}${stderr ? `：${stderr}` : ''}`,
    }
  }
  if (lsofSessionsResult.status === 1 && stdout.trim() === '' && stderr !== '') {
    return {
      status: 'unverified',
      holders: [],
      reason: `lsof +D 退出码 1 且报告错误：${stderr}`,
    }
  }
  const sessionRecords = parseLsofFieldOutput(stdout)
  const rawHolders = extractSessionLockHolders(sessionRecords, homeDirs, { ignorePids })
  if (rawHolders.length === 0) {
    return { status: 'clear', holders: [], reason: null }
  }
  const resolvedPorts = portsByPid ?? extractListeningPortsByPid(
    lsofListenResult && (lsofListenResult.status === 0 || (lsofListenResult.status === 1 && String(lsofListenResult.stderr ?? '').trim() === ''))
      ? parseLsofFieldOutput(lsofListenResult.stdout ?? '')
      : [],
  )
  const holders = attachPortsToHolders(rawHolders, resolvedPorts)
  return {
    status: 'conflict',
    holders,
    reason: `发现 ${holders.length} 个活进程仍持有 session.lock`,
  }
}

/**
 * 格式化 fail-loud 撞锁预警与显式人手停止指引（绝不建议盲杀或删除 session.lock）。
 * @param {readonly { pid: number, command: string, group: string, sessionId: string, lockPath: string, ports?: readonly number[] }[]} holders
 * @param {{ homeDir: string, stateDir?: string }} opts
 */
/** 撞锁格式化入参：隔离 home 与可选 state 目录（指引换实例）。 */
export interface SessionLockConflictFormatOptions {
  homeDir: string
  stateDir?: string
}

export function formatSessionLockConflict(
  holders: readonly (SessionLockHolder & { ports?: readonly number[] })[],
  { homeDir, stateDir = '' }: SessionLockConflictFormatOptions,
): string {
  const lines = [
    `session-lock-check: 检测到脱离启动锁或仍在运行的进程持有 ${homeDir}/sessions/**/session.lock（拒绝盲目启动以免页面报「当前会话已被占用」）：`,
  ]
  for (const h of holders) {
    const portInfo = h.ports && h.ports.length > 0 ? ` ports=[${h.ports.join(',')}]` : ''
    lines.push(`  - pid=${h.pid} (${h.command})${portInfo} session=${h.sessionId} group=${h.group} lock=${h.lockPath}`)
  }
  const pids = [...new Set(holders.map(h => h.pid))]
  lines.push('  处置：先用 `node probes/analyze/live-incident.ts` 确认现场；若确认可停，执行显式停止：')
  lines.push(`    kill -TERM ${pids.join(' ')}`)
  if (stateDir) {
    lines.push(`  若需保留旧通道并另起独立沙箱实例，请换独立 DSH_DEV_HOME / DSH_RUN_STATE_DIR / DSH_RUN_PORT（当前 state=${stateDir}）`)
  }
  lines.push('  注：切勿在线删除 session.lock 文件（POSIX flock 依赖稳定 inode）。')
  return lines.join('\n')
}
