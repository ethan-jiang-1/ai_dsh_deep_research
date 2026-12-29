// port-reclaim-policy.ts — 端口 listener 身份判定与探针端口退避/整组收割纯判据（keyless 直测；无子进程/网络依赖）。
//
// 只认**真正在跑 DSH web** 的命令行（BUG-104/113）：node + vendor/安装副本的 CLI 入口，
// 或 `dsh` 可执行；仓库路径子串、tail、任意 node 脚本都不算（否则仓库里的用户服务会被杀）。
// 当沙箱拦截 `/bin/ps` 报 EPERM 时，回退 `lsof -p <pid> -nP -F pcnT` 句柄 + 监听端口校验。
// 另承载 BUG-136 的纯编排核：预收割被外部进程拒杀时回落临时空闲端口，finally 整组 SIGKILL + 端口复收割。
// 仅匹配 node 可选运行参数后的入口脚本（禁止 [^\n]* 匹配参数正文里的路径文本，BUG-1084）。
const DSH_ENTRY = /(?:^|\s)(?:\S*[\\/])?(?:node|nodejs)(?:\.exe)?(?:\s+(?:--import\s+\S+|-r\s+\S+|--[a-z0-9._-]+(?:=\S+)?))*\s+(\S*(?:vendor[\\/]dsh[\\/]apps[\\/]cli[\\/](?:src[\\/]bin\.ts|lib[\\/]bin\.js)|@deepseek-ai[\\/]dsh[\\/]apps[\\/]cli[\\/](?:src[\\/]bin\.ts|lib[\\/]bin\.js)))(?:\s|$)/i
const DSH_BIN = /(?:^|\s)(?:\S*[\\/])?dsh\s+(?:web\b|--profile\b)/i
const NON_DSH = /^\s*(?:tail|cat|less|more|grep|rg|vim|nano|code|python|python3|ruby|perl)\b/i

export const isOwnListener = (
  command: unknown,
  owner?: { repoRoot?: string; homeDir?: string },
): boolean => {
  if (typeof command !== 'string' || command.trim() === '') return false
  if (NON_DSH.test(command)) return false
  const normCmd = command.replace(/\\/g, '/')
  const normRepo = normSlash(owner?.repoRoot)
  const normHome = normSlash(owner?.homeDir)
  const hasOwner = normRepo !== '' || normHome !== ''
  const entryMatch = DSH_ENTRY.exec(command)
  if (entryMatch !== null) {
    if (!hasOwner) return true
    const entryPath = normSlash(entryMatch[1] ?? '')
    if (normRepo !== '' && entryPath.startsWith(`${normRepo}/vendor/dsh/`)) return true
    if (normHome !== '' && (entryPath.startsWith(`${normHome}/profiles/`) || normCmd.includes(normHome))) return true
    return false
  }
  if (DSH_BIN.test(command)) {
    if (!hasOwner) return true
    return normHome !== '' && normCmd.includes(normHome)
  }
  return false
}

/**
 * 判断 `ps` 失败是否源于沙箱权限拒绝（EPERM / Operation not permitted）。
 * 正常退出进程（status=1 且无权限报错）返回 false，避免误触发回退。
 * @param {{ status?: number | null, errorCode?: string | null, stderr?: string | null } | null | undefined} psResult
 */
export const isPsPermissionError = (psResult: PortListenerPsResult | null | undefined): boolean => {
  if (!psResult || typeof psResult !== 'object') return false
  if (psResult.errorCode === 'EPERM' || psResult.errorCode === 'EACCES') return true
  const stderr = typeof psResult.stderr === 'string' ? psResult.stderr : ''
  return /operation not permitted|permission denied|\bEPERM\b|\bEACCES\b/i.test(stderr)
}

/**
 * 解析 `lsof -p <pid> -nP -F pcnT`（或 `-Fn`）输出为结构化句柄。
 * @param lsofOutput - lsof 的 stdout 原文。
 * @returns 去重后的命令/文件路径与监听端口（端口升序）。
 */
export const parseLsofPidHandles = (lsofOutput: string): { commands: string[]; paths: string[]; listensPorts: number[] } => {
  const commands: string[] = []
  const paths: string[] = []
  const listensPorts = new Set<number>()
  let lastSocketPort: number | null = null

  for (const rawLine of lsofOutput.split('\n')) {
    const line = rawLine.replace(/\r$/, '')
    if (line === '') continue
    const tag = line[0]
    const value = line.slice(1)
    if (tag === 'c') {
      if (value !== '') commands.push(value)
      lastSocketPort = null
    } else if (tag === 'f' || tag === 'p') {
      lastSocketPort = null
    } else if (tag === 'n') {
      if (value.startsWith('/')) {
        paths.push(value.replace(/\\/g, '/'))
        lastSocketPort = null
      } else if (!value.includes('->')) {
        const listenMatch = /^[^ ]*:(\d+)(?:\s*\(LISTEN\))?$/.exec(value)
        if (listenMatch !== null) {
          const port = Number(listenMatch[1])
          if (Number.isInteger(port) && port >= 1 && port <= 65535) {
            if (value.includes('(LISTEN)')) {
              listensPorts.add(port)
              lastSocketPort = null
            } else {
              lastSocketPort = port
            }
          }
        } else {
          lastSocketPort = null
        }
      } else {
        lastSocketPort = null
      }
    } else if (tag === 'T') {
      if (value === 'ST=LISTEN' && lastSocketPort !== null) {
        listensPorts.add(lastSocketPort)
        lastSocketPort = null
      }
    }
  }

  return {
    commands: [...new Set(commands)],
    paths: [...new Set(paths)],
    listensPorts: [...listensPorts].sort((a, b) => a - b),
  }
}

const normSlash = (p: unknown): string => (typeof p === 'string' ? p.replace(/\\/g, '/').replace(/\/+$/, '') : '')

/** `ps -o command= -p <pid>` 的结构化结果（失败面保留 status/errorCode/stderr 供沙箱回退判据）。 */
export interface PortListenerPsResult {
  ok: boolean
  command?: string
  status?: number | null
  errorCode?: string | null
  stderr?: string | null
}

/** `lsof -p <pid>` 句柄读取结果（失败面带 reason 供 fail-loud 文案）。 */
export interface PortListenerLsofResult {
  ok: boolean
  handles?: { commands: string[]; paths: string[]; listensPorts: number[] }
  reason?: string
}

/**
 * `ps` 遇 EPERM 时基于 `lsof` 句柄与监听端口判定是否确为本仓 DSH listener。
 * 必须同时满足：正在监听目标端口 + 命令行非已知无关工具 + 打开句柄含强 DSH 运行时锚点
 * （`vendor/dsh/`、`dsh-native-`、`@deepseek-ai/dsh` 或隔离 `homeDir/profiles/`）。
 * 仅有 repo cwd（如测试进程本身或仓内普通服务）绝不放行。
 * @param handles - `parseLsofPidHandles` 的输出。
 * @param ctx.port - 目标端口。
 * @param ctx.repoRoot - 仓根（锚 `vendor/dsh/` 前缀）。
 * @param ctx.homeDir - 隔离 home（锚 `profiles/` 前缀）。
 */
export interface LsofPidHandles {
  commands?: string[]
  paths?: string[]
  listensPorts?: number[]
}

export const isOwnListenerFromLsof = (
  handles: LsofPidHandles | null | undefined,
  { port, repoRoot = '', homeDir = '' }: { port: number; repoRoot?: string; homeDir?: string },
): boolean => {
  if (!handles || !Array.isArray(handles.listensPorts) || !handles.listensPorts.includes(port)) {
    return false
  }
  const cmds = Array.isArray(handles.commands) ? handles.commands : []
  if (cmds.some(cmd => NON_DSH.test(cmd))) return false

  const normRepo = normSlash(repoRoot)
  const normHome = normSlash(homeDir)
  const hasOwner = normRepo !== '' || normHome !== ''
  const paths = Array.isArray(handles.paths) ? handles.paths : []
  return paths.some((rawPath) => {
    const p = normSlash(rawPath)
    if (normRepo !== '' && p.startsWith(`${normRepo}/vendor/dsh/`)) return true
    if (normHome !== '' && p.startsWith(`${normHome}/profiles/`)) return true
    if (!hasOwner) {
      if (/(?:^|\/)vendor\/dsh\/(?:apps\/cli|packages|native)\//.test(p)) return true
      if (/dsh-native-|@deepseek-ai\/dsh/.test(p)) return true
    }
    return false
  })
}

/** 待收割的已启动进程（`child` 只按结构读 pid/kill；真实子进程类型天然满足）。 */
interface ReapableChild {
  pid?: number | undefined
  kill?: ((signal: NodeJS.Signals | number) => unknown) | undefined
}

/** 端口归属裁决（可收割 / 拒绝并给理由 / 已退出）——判别联合，收窄靠 `action` 字面量。 */
export type PortOwnershipDecision =
  | { action: 'reclaim'; via: 'ps' | 'lsof-fallback' }
  | { action: 'refuse'; reason: string }
  | { action: 'gone' }

/**
 * 纯决策核：综合 `ps` 结果与（仅 EPERM 时的）`lsof` 回退决定端口占用进程能否收割。
 */
export const decidePortListenerOwnership = ({
  pid,
  port,
  psResult,
  readLsofHandles,
  stillListening = () => true,
  repoRoot = '',
  homeDir = '',
}: {
  pid: string | number
  port: number
  psResult: PortListenerPsResult
  readLsofHandles?: (pid: string | number) => PortListenerLsofResult
  stillListening?: (pid: string | number, port: number) => boolean
  repoRoot?: string
  homeDir?: string
}): PortOwnershipDecision => {
  if (psResult.ok) {
    if (isOwnListener(psResult.command, { repoRoot, homeDir })) return { action: 'reclaim', via: 'ps' }
    return {
      action: 'refuse',
      reason: `端口 ${port} 被非本仓进程占用（pid ${pid}：${(psResult.command ?? '').slice(0, 160)}）——换端口或人工处理，拒绝 SIGKILL`,
    }
  }

  if (isPsPermissionError(psResult) && typeof readLsofHandles === 'function') {
    const lsof = readLsofHandles(pid)
    if (lsof.ok && lsof.handles && isOwnListenerFromLsof(lsof.handles, { port, repoRoot, homeDir })) {
      return { action: 'reclaim', via: 'lsof-fallback' }
    }
    if (stillListening(pid, port)) {
      const detail = lsof.ok ? '句柄无本仓 DSH 运行时特征或未监听目标端口' : (lsof.reason ?? 'lsof 不可读')
      return {
        action: 'refuse',
        reason: `端口 ${port} 的 listener pid ${pid} ps 受限且 lsof 校验未通过（${detail}）——拒绝 SIGKILL`,
      }
    }
    return { action: 'gone' }
  }

  if (stillListening(pid, port)) {
    return {
      action: 'refuse',
      reason: `端口 ${port} 的 listener pid ${pid} 身份不可读——拒绝收割（未确认 ≠ 本仓进程）`,
    }
  }
  return { action: 'gone' }
}

/**
 * reclaimPort 三轮收尾后的终局判据：null 监听列表 = lsof 不可读，必须 fail-closed 报未确认；
 * 空列表 = 已释放；非空 = 残留。BUG-1200。
 * @param port - 目标端口。
 * @param listeners - `listenersOn(port)` 的终局读数（null = 不可读）。
 * @returns 残留/未确认描述；null = 确认已释放。
 */
export function reclaimPortFinalProblem(port: number, listeners: readonly string[] | null): string | null {
  if (listeners === null) return `端口 ${port} 收尾 lsof 探测失败，无法确认已释放`
  return listeners.length > 0 ? `端口 ${port} 用后未释放（残留 pid ${listeners.join(',')}）` : null
}

/**
 * 探针启动前端口准备（BUG-136）：先尝试按归属策略回收首选端口；若端口仍被非本仓进程占住或无法清空，
 * 自动分配临时空闲端口，避免探针自锁。
 * @param preferredPort - 首选端口。
 * @param opts.reclaim - 预收割；返回 null = 已释放，非 null = 残留/降级描述。
 * @param opts.allocateFreePort - 临时空闲端口分配器。
 * @param opts.onFallback - 回落观察者（调用点日志）。
 */
export async function resolveProbePort(
  preferredPort: number,
  { reclaim, allocateFreePort, onFallback = () => {} }: {
    reclaim: (port: number) => Promise<string | null>
    allocateFreePort: () => Promise<number>
    onFallback?: (from: number, to: number, reason: string) => void
  },
) {
  const stale = await reclaim(preferredPort)
  if (stale === null) return preferredPort
  const fallback = await allocateFreePort()
  onFallback(preferredPort, fallback, stale)
  return fallback
}

/**
 * 探针收尾整组收割（BUG-136）：先杀进程组 `-pid`（容忍已退出的 ESRCH），再直接杀 `child`，最后按端口三轮回收孙进程。
 */
export async function reapBootedWeb(
  booted: { child?: ReapableChild | null } | null | undefined,
  port: number,
  { killProcess = (pid: number, sig: NodeJS.Signals | number) => { process.kill(pid, sig) }, reclaim }: {
    killProcess?: (pid: number, sig: NodeJS.Signals | number) => void
    reclaim: (port: number) => string | null | Promise<string | null>
  },
): Promise<string | null> {
  const child = booted?.child
  if (child) {
    if (typeof child.pid === 'number' && child.pid > 0) {
      try { killProcess(-child.pid, 'SIGKILL') } catch { /* 进程组已退出或非组长 */ }
    }
    if (typeof child.kill === 'function') { try { child.kill('SIGKILL') } catch { /* 子进程已退出 */ } }
  }
  if (typeof port === 'number' && Number.isInteger(port)) {
    return reclaim(port)
  }
  return null
}
