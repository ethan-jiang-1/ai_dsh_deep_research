// session-lock-scan.mjs — `<DSH_HOME>/sessions/**/session.lock` 活持锁扫描与撞锁格式化纯核（keyless；零 child_process）。
//
// 为什么只认活进程 FD（不按盘上文件存在判占）：vendor/dsh 的 SessionWriteLease
// 用 POSIX flock(2) 持锁，且释放后故意保留 `session.lock` 以维持稳定 inode（lease.ts）。
// 因此磁盘存在 `session.lock` 是常态，只有 `lsof` 观察到仍有活进程打开该文件才构成撞锁。

const normPath = (p) => String(p ?? '').replace(/\\/g, '/').replace(/\/+$/, '')

/**
 * 解析 `lsof -nP -F pcfnT` 字段流为扁平记录数组（支持含空格路径）。
 * @param {string} stdout
 * @returns {Array<{ pid: number, command: string, fd: string, name: string, tcpState: string | null }>}
 */
export function parseLsofFieldOutput(stdout) {
  /** @type {Array<{ pid: number, command: string, fd: string, name: string, tcpState: string | null }>} */
  const records = []
  let pid = /** @type {number | null} */ (null)
  let command = ''
  let fd = ''
  /** @type {{ pid: number, command: string, fd: string, name: string, tcpState: string | null } | null} */
  let lastRecord = null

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
export function extractSessionLockHolders(records, homeDirs, { ignorePids = [] } = {}) {
  const roots = (Array.isArray(homeDirs) ? homeDirs : [homeDirs])
    .map((h) => `${normPath(h)}/sessions/`)
    .filter((s) => s !== '/sessions/')
  if (roots.length === 0) return []
  const ignored = new Set(ignorePids.map((p) => Number(p)))
  const seen = new Set()
  /** @type {Array<{ pid: number, command: string, fd: string, group: string, sessionId: string, lockPath: string }>} */
  const holders = []

  for (const rec of records) {
    if (!rec || ignored.has(rec.pid)) continue
    const path = normPath(rec.name)
    if (!path.endsWith('/session.lock')) continue
    const matchedRoot = roots.find((prefix) => path.startsWith(prefix))
    if (matchedRoot === undefined) continue
    const rel = path.slice(matchedRoot.length)
    const parts = rel.split('/')
    if (parts.length < 2 || parts[parts.length - 1] !== 'session.lock') continue
    const group = parts[0]
    const rawDir = parts[parts.length - 2]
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
export function extractListeningPortsByPid(records) {
  /** @type {Map<number, Set<number>>} */
  const map = new Map()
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
  /** @type {Map<number, number[]>} */
  const out = new Map()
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
export function extractTcpListeners(records) {
  /** @type {Array<{ pid: number, command: string, port: number, address: string }>} */
  const listeners = []
  const seen = new Set()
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
export function attachPortsToHolders(holders, portsByPid) {
  return holders.map((h) => ({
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
export function evaluateSessionLockScan({
  lsofSessionsResult,
  lsofListenResult = null,
  portsByPid = null,
  homeDirs,
  ignorePids = [],
}) {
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
export function formatSessionLockConflict(holders, { homeDir, stateDir = '' }) {
  const lines = [
    `session-lock-check: 检测到脱离启动锁或仍在运行的进程持有 ${homeDir}/sessions/**/session.lock（拒绝盲目启动以免页面报「当前会话已被占用」）：`,
  ]
  for (const h of holders) {
    const portInfo = h.ports && h.ports.length > 0 ? ` ports=[${h.ports.join(',')}]` : ''
    lines.push(`  - pid=${h.pid} (${h.command})${portInfo} session=${h.sessionId} group=${h.group} lock=${h.lockPath}`)
  }
  const pids = [...new Set(holders.map((h) => h.pid))]
  lines.push('  处置：先用 `node probes/analyze/live-incident.mjs` 确认现场；若确认可停，执行显式停止：')
  lines.push(`    kill -TERM ${pids.join(' ')}`)
  if (stateDir) {
    lines.push(`  若需保留旧通道并另起独立沙箱实例，请换独立 DSH_DEV_HOME / DSH_RUN_STATE_DIR / DSH_RUN_PORT（当前 state=${stateDir}）`)
  }
  lines.push('  注：切勿在线删除 session.lock 文件（POSIX flock 依赖稳定 inode）。')
  return lines.join('\n')
}
