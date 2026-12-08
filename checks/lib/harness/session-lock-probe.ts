// session-lock-probe.ts — 隔离 DSH_HOME 的 `session.lock` 活持锁与 TCP LISTEN 扫描执行器（薄 I/O 壳；纯解析归 session-lock-scan.ts）。
import { spawnSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  evaluateSessionLockScan,
  extractListeningPortsByPid,
  extractTcpListeners,
  parseLsofFieldOutput,
} from '../channel/session-lock-scan.ts'

/** 取 spawn 失败的 errno code（lsof 缺席 = null；沙箱 EPERM 需保留以便上层判"未确认"）。 */
const errnoCodeOf = (error: Error | undefined): string | null =>
  error === undefined ? null : (error as NodeJS.ErrnoException).code ?? null

/**
 * 列出本机当前所有 TCP LISTEN 进程与端口（给 live-incident / 诊断使用）。
 */
export function listTcpListeners() {
  const r = spawnSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pcnT'], {
    encoding: 'utf8',
    timeout: 5000,
  })
  const errorCode = errnoCodeOf(r.error)
  const stdout = String(r.stdout ?? '')
  const stderr = String(r.stderr ?? '').trim()
  if (errorCode || (r.status !== 0 && r.status !== 1) || (r.status === 1 && stdout.trim() === '' && stderr !== '')) {
    return {
      ok: false,
      listeners: [],
      byPid: new Map(),
      reason: errorCode
        ? `lsof 失败（${errorCode}）`
        : `lsof 退出码 ${String(r.status)}${stderr ? `：${stderr}` : ''}`,
    }
  }
  const records = parseLsofFieldOutput(stdout)
  return {
    ok: true,
    listeners: extractTcpListeners(records),
    byPid: extractListeningPortsByPid(records),
    reason: null,
  }
}

/**
 * 扫描指定隔离 `homeDir/sessions` 下仍被活进程打开的 `session.lock`。
 * @param {string} homeDir
 * @param {{ ignorePids?: readonly number[], portsByPid?: Map<number, number[]> | null }} [opts]
 */
export function scanLiveSessionLocks(
  homeDir: string,
  { ignorePids = [], portsByPid = null }: {
    ignorePids?: readonly number[]
    portsByPid?: Map<number, number[]> | null
  } = {},
) {
  const resolvedHome = resolve(homeDir)
  const sessionsDir = join(resolvedHome, 'sessions')
  if (!existsSync(sessionsDir)) {
    return { status: /** @type {const} */ ('clear'), holders: [], reason: null }
  }
  let realHome = resolvedHome
  let realSessions = sessionsDir
  try {
    realHome = realpathSync(resolvedHome)
    realSessions = realpathSync(sessionsDir)
  } catch { /* 保持 resolved 路径 */ }

  const lsofSessions = spawnSync('lsof', ['-nP', '-F', 'pcfn', '+D', realSessions], {
    encoding: 'utf8',
    timeout: 5000,
  })
  const sessionsErrCode = errnoCodeOf(lsofSessions.error)
  const lsofListen = portsByPid
    ? null
    : spawnSync('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-F', 'pcnT'], {
      encoding: 'utf8',
      timeout: 5000,
    })
  const listenErrCode = errnoCodeOf(lsofListen?.error)

  return evaluateSessionLockScan({
    lsofSessionsResult: {
      status: lsofSessions.status,
      stdout: lsofSessions.stdout,
      stderr: lsofSessions.stderr,
      errorCode: sessionsErrCode,
    },
    lsofListenResult: lsofListen
      ? {
        status: lsofListen.status,
        stdout: lsofListen.stdout,
        stderr: lsofListen.stderr,
        errorCode: listenErrCode,
      }
      : null,
    portsByPid,
    homeDirs: [...new Set([resolvedHome, realHome])],
    ignorePids,
  })
}
