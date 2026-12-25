import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createReplayLifecycle } from '../../checks/lib/harness/replay-lifecycle.ts'
import { stopProcessGroup, type ProcessGroupChild } from '../../checks/lib/harness/process-group.ts'
import { reclaimPortFinalProblem } from '../../checks/lib/harness/port-reclaim-policy.ts'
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
    const child: ProcessGroupChild = { pid: undefined, kill: () => true }
    expect(await stopProcessGroup(child)).toBeNull()
    const lc = createReplayLifecycle<ProcessGroupChild>()
    lc.attach(child)
    expect(await lc.stopOwned(c => stopProcessGroup(c))).toBeNull()
    expect(lc.unconfirmed).toBe(false)
    expect(lc.mustRetainLock()).toBe(false)
  })

  // 负例留证 2026-12-25：BUG-1200 修复前红；回退收尾 null → 本用例红。
  it('BUG-1200: final lsof-unreadable result is not reported as port released', () => {
    expect(reclaimPortFinalProblem(1234, null)).toContain('无法确认已释放')
    expect(reclaimPortFinalProblem(1234, [])).toBeNull()
    expect(reclaimPortFinalProblem(1234, ['42'])).toContain('残留 pid 42')
    const src = readFileSync(join(ROOT, 'checks/lib/harness/port-reclaim.ts'), 'utf8')
    expect(src).toContain('reclaimPortFinalProblem(port, listenersOn(port))')
  })

  // 负例留证 2026-12-25：BUG-1206 修复前红；回退 boot 内 PORT=port → 本用例红。
  it('BUG-1206: client-load boot() records the attempted port before any failure can reach the outer catch', () => {
    const src = readFileSync(join(ROOT, 'checks/smoke/client-load.entry.ts'), 'utf8')
    const body = /async function boot\(port: number\) \{([\s\S]*?)\n\}/.exec(src)?.[1] ?? ''
    expect(body).toMatch(/\bPORT = port\b/)
    expect(body.indexOf('PORT = port')).toBeLessThan(body.indexOf('reclaimPort(port)'))
  })

  // 负例留证 2026-12-25：BUG-1207 修复前红；回退 start-time 检查 → 本用例红。
  it('BUG-1207: a recycled pid (started after owner.at) is treated as stale and the lock is reclaimable', () => {
    const root = mkdtempSync(join(tmpdir(), 'r8w3-pidreuse-'))
    const lock = join(root, 'reuse.lock')
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, at: '2020-01-01T00:00:00.000Z' }))
    const startedLater = (): number => Date.parse('2026-12-25T00:00:00Z')
    try {
      expect(lockOwnerPid(lock, startedLater)).toBeNull()
      const busy: unknown[] = []
      expect(acquireRunLock({
        lockDir: lock, reclaimStale: true, processStartMsOf: startedLater,
        onBusy: (pid, reason) => busy.push([pid, reason]),
      })).toBe(true)
      expect(busy).toEqual([])
      expect(releaseRunLock(lock)).toBe(true)
    } finally {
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
