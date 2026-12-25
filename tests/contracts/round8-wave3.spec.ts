import { spawn, type ChildProcess } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createReplayLifecycle } from '../../checks/lib/harness/replay-lifecycle.ts'
import { stopProcessGroup } from '../../checks/lib/harness/process-group.ts'
import { reclaimPort } from '../../checks/lib/harness/port-reclaim.ts'
import { acquireRunLock, lockOwnerPid, releaseRunLock } from '../../checks/lib/harness/run-lock.ts'
import { inFlightBlockersOf } from '../../checks/lib/channel/rebuild-guard.ts'

const ROOT = resolve(import.meta.dirname, '../..')
const tick = (): Promise<void> => new Promise(r => setTimeout(r, 0))

describe('round8 Wave 3 lifecycle/port P1 guards', () => {
  // 负例留证 2026-12-25：BUG-1204 修复前红；回退 stopping 窗口 → 本用例红。
  it('BUG-1204: cleanup-in-flight blocks canStartScene/mustRetainLock/attach', async () => {
    const lc = createReplayLifecycle<{ pid: number }>()
    const first = { pid: 11 }; const second = { pid: 22 }; const third = { pid: 33 }
    const gates: Array<() => void> = []
    const stop = (_child: { pid: number }): Promise<string | null> => new Promise((resolveStop) => {
      gates.push(() => { resolveStop(null) })
    })
    lc.attach(first)
    const stopping = lc.stopOwned(stop)
    await tick()
    expect(gates.length).toBe(1)
    expect(lc.attach(second)).toBe(false)
    gates.shift()?.()
    await tick()
    expect(gates.length).toBe(1)
    expect(lc.active()).toBeNull()
    expect(lc.canStartScene()).toBe(false)
    expect(lc.mustRetainLock()).toBe(true)
    expect(lc.attach(third)).toBe(false)
    gates.shift()?.()
    await stopping
    // attach(third) 被拒后记入 orphans，所以还需一次 stopOwned 才清空；清理完成后才可开新场。
    await lc.stopOwned(async () => null)
    expect(lc.canStartScene()).toBe(true)
  })

  // 负例留证 2026-12-25：BUG-1205 修复前红；回退 pid undefined no-op → 本用例红。
  it('BUG-1205: a never-spawned child (pid undefined) is a no-op, not an unconfirmed cleanup', async () => {
    const child = spawn('/definitely/not/a/real/binary-r8-1205', { detached: true, stdio: 'ignore' })
    await new Promise<void>((done) => { child.once('error', () => done()) })
    expect(child.pid).toBeUndefined()
    expect(await stopProcessGroup(child)).toBeNull()
    const lc = createReplayLifecycle<ChildProcess>()
    lc.attach(child)
    expect(await lc.stopOwned(c => stopProcessGroup(c))).toBeNull()
    expect(lc.unconfirmed).toBe(false)
    expect(lc.mustRetainLock()).toBe(false)
  })

  // 负例留证 2026-12-25：BUG-1200 修复前红；回退收尾 null → 本用例红。
  it('BUG-1200: final lsof-unreadable result is not reported as port released', async () => {
    if (process.platform === 'win32') return
    const base = realpathSync(mkdtempSync(join(tmpdir(), 'r8w3-reclaim-')))
    const repo = join(base, 'repo')
    const entry = join(repo, 'vendor/dsh/apps/cli/src/bin.ts')
    mkdirSync(join(repo, 'vendor/dsh/apps/cli/src'), { recursive: true })
    writeFileSync(entry, "import { createServer } from 'node:net'\nconst port = Number(process.argv[2])\ncreateServer().listen(port, '127.0.0.1')\nsetInterval(() => {}, 1000)\n")
    const home = join(base, 'home'); mkdirSync(home)
    const bin = join(base, 'bin'); mkdirSync(bin)
    const counter = join(base, 'count')
    const fakeLsof = join(bin, 'lsof')
    const port = await new Promise<number>((done) => {
      import('node:net').then(({ createServer }) => {
        const s = createServer(); s.listen(0, '127.0.0.1', () => { const a = s.address(); const p = typeof a === 'object' && a !== null ? a.port : 0; s.close(() => done(p)) })
      }).catch(() => done(0))
    })
    const child = spawn(process.execPath, [entry, String(port)], { stdio: 'ignore' })
    await new Promise(r => setTimeout(r, 400))
    writeFileSync(fakeLsof, [
      '#!/bin/sh',
      'if [ "$1" = "-t" ]; then',
      `  n=$(cat "${counter}" 2>/dev/null || echo 0)`,
      `  n=$((n+1)); echo $n > "${counter}"`,
      `  if [ "$n" -le 3 ]; then echo ${child.pid}; exit 0; fi`,
      "  echo 'lsof: transient failure' >&2; exit 1",
      'fi',
      `printf 'p%s\\ncdsh\\nn%s\\nn*:%s\\nTST=LISTEN\\n' '${child.pid}' '${entry}' '${port}'`,
      'exit 0',
    ].join('\n') + '\n')
    chmodSync(fakeLsof, 0o755)
    const oldPath = process.env.PATH
    const originalKill = process.kill
    process.env.PATH = `${bin}:${oldPath}`
    process.kill = (() => true) as typeof process.kill
    try {
      const verdict = await reclaimPort(port, { repoRoot: repo, homeDir: home })
      const stillListening = await new Promise<boolean>((done) => {
        const sock = createConnection({ port, host: '127.0.0.1' })
        sock.once('connect', () => { sock.destroy(); done(true) })
        sock.once('error', () => done(false))
      })
      expect(stillListening).toBe(true)
      expect(verdict).not.toBeNull()
    } finally {
      process.kill = originalKill
      process.env.PATH = oldPath
      child.kill('SIGKILL')
      rmSync(base, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-25：BUG-1206 修复前红；回退 boot 内 PORT=port → 本用例红。
  it('BUG-1206: client-load boot() records the attempted port before any failure can reach the outer catch', () => {
    const src = readFileSync(join(ROOT, 'checks/smoke/client-load.entry.ts'), 'utf8')
    const body = /async function boot\(port: number\) \{([\s\S]*?)\n\}/.exec(src)?.[1] ?? ''
    expect(body).toMatch(/\bPORT = port\b/)
    expect(body.indexOf('PORT = port')).toBeLessThan(body.indexOf('reclaimPort(port)'))
  })

  // 负例留证 2026-12-25：BUG-1207 修复前红；回退 start-time 检查 → 本用例红。
  it('BUG-1207: a recycled pid (started after owner.at) is treated as stale and the lock is reclaimable', async () => {
    if (process.platform === 'win32') return
    const root = mkdtempSync(join(tmpdir(), 'r8w3-pidreuse-'))
    const sleeper = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' })
    await new Promise<void>((done) => { sleeper.once('spawn', () => done()) })
    const lock = join(root, 'reuse.lock')
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: sleeper.pid, at: '2020-01-01T00:00:00.000Z' }))
    // 沙箱常禁止 ps 子进程（EPERM）；用 PATH 上的 ps shim 给出「启动于 2026-12-25」的 lstart。
    const bin = join(root, 'bin'); mkdirSync(bin)
    const fakePs = join(bin, 'ps')
    writeFileSync(fakePs, "#!/bin/sh\necho 'Thu Dec 25 09:00:00 2026'\n")
    chmodSync(fakePs, 0o755)
    const oldPath = process.env.PATH
    process.env.PATH = `${bin}:${oldPath}`
    try {
      expect(lockOwnerPid(lock)).toBeNull()
      const busy: unknown[] = []
      expect(acquireRunLock({ lockDir: lock, reclaimStale: true, onBusy: (pid, reason) => busy.push([pid, reason]) })).toBe(true)
      expect(busy).toEqual([])
      expect(releaseRunLock(lock)).toBe(true)
    } finally {
      process.env.PATH = oldPath
      sleeper.kill('SIGKILL')
      rmSync(root, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-25：BUG-1231 修复前红；回退 readdir 失败 fail-closed → 本用例红。
  it('BUG-1231: an unreadable sessions group is a blocker, not an empty blocker list', () => {
    if (process.platform === 'win32' || (typeof process.getuid === 'function' && process.getuid() === 0)) return
    const root = mkdtempSync(join(tmpdir(), 'r8w3-guard-'))
    const group = join(root, 'group'); const session = join(group, 'session-abc')
    mkdirSync(session, { recursive: true })
    writeFileSync(join(session, 'session.v4.jsonl'), '{"type":"turn/start"}\n')
    try {
      expect(inFlightBlockersOf({ sessionsRoot: root, now: Date.now() }).length).toBe(1)
      chmodSync(group, 0o000)
      const blocked = inFlightBlockersOf({ sessionsRoot: root, now: Date.now() })
      expect(blocked.length).toBeGreaterThan(0)
      expect(blocked.some(b => b.reason === 'unreadable')).toBe(true)
    } finally {
      try { chmodSync(group, 0o755) } catch { /* ignore */ }
      rmSync(root, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-25：BUG-1232 修复前红；回退 probe 分支 alive 检查 → 本用例红。
  it('BUG-1232: run-driver probe checks channelState().alive before mirrorDrift/probe', () => {
    const src = readFileSync(join(ROOT, 'tools/channel/run-driver.ts'), 'utf8')
    const start = src.indexOf("if (sub === 'probe')")
    const end = src.indexOf("if (isCli && sub !== 'up')")
    expect(start).toBeGreaterThanOrEqual(0)
    const block = src.slice(start, end)
    expect(block).toMatch(/if \(!s\.alive\)/)
    expect(block.indexOf('!s.alive')).toBeLessThan(block.indexOf('mirrorDrift()'))
  })
})
