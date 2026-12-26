// run-lock — 原子建锁与陈旧接管（BUG-073）。
// 负例留证 2026-11-12：BUG-073——修复前 mkdir 后补写 owner.json，创建窗口内并发者会接管并
// 被创建者覆盖属主。还原法 = acquireRunLock 改回「mkdirSync(lockDir) + writeFileSync(owner.json)」。
import { test, vi } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { acquireRunLock, exitCodeAfterLockRelease, formatRunLockBusy, lockOwnerPid, releaseRunLock, reportRunLockRelease } from '../../../checks/lib/harness/run-lock.ts'
import { pidInProcessTree, stopProcessGroup, type ProcessGroupChild } from '../../../checks/lib/harness/process-group.ts'

const makeRoot = () => mkdtempSync(join(tmpdir(), 'run-lock-'))
const ownerFile = (lock: string): { readonly pid: unknown } => {
  const parsed: unknown = JSON.parse(readFileSync(join(lock, 'owner.json'), 'utf8'))
  assert.ok(typeof parsed === 'object' && parsed !== null && 'pid' in parsed)
  return parsed
}

test('BUG-073 建锁原子：锁出现时 owner.json 已在，二次拿锁被拒', () => {
  const root = makeRoot()
  const lock = join(root, 'a.lock')
  const busy: Array<number | null> = []
  try {
    assert.equal(acquireRunLock({ lockDir: lock, onBusy: pid => busy.push(pid) }), true)
    assert.equal(existsSync(join(lock, 'owner.json')), true, '锁目录出现时必须自带 owner.json')
    assert.equal(ownerFile(lock).pid, process.pid)
    assert.equal(acquireRunLock({ lockDir: lock, onBusy: pid => busy.push(pid) }), false)
    assert.deepEqual(busy, [process.pid], '第二实例应看到存活属主')
    assert.equal(ownerFile(lock).pid, process.pid, '第二次尝试不得覆盖属主')
    assert.equal(releaseRunLock(lock), true)
    assert.equal(existsSync(lock), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('BUG-073 陈旧锁（死 pid）：宽限后接管，属主变成自己', () => {
  const root = makeRoot()
  const lock = join(root, 'stale.lock')
  try {
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: 999999, at: new Date().toISOString() }))
    assert.equal(lockOwnerPid(lock), null, '假 pid 必须判死')
    assert.equal(acquireRunLock({ lockDir: lock, onBusy: () => {} }), true)
    assert.equal(ownerFile(lock).pid, process.pid)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('BUG-073 创建窗口（目录在、owner.json 暂缺）：宽限后才接管，不抢跑', () => {
  const root = makeRoot()
  const lock = join(root, 'window.lock')
  try {
    mkdirSync(lock)
    const started = Date.now()
    assert.equal(acquireRunLock({ lockDir: lock, onBusy: () => {} }), true)
    assert.ok(Date.now() - started >= 100, '必须给创建者 ≥100ms 宽限（3×50ms）')
    assert.equal(ownerFile(lock).pid, process.pid)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('BUG-073 释放只动自己的锁：别人存活属主在场时不删', () => {
  const root = makeRoot()
  const lock = join(root, 'owned.lock')
  try {
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: process.ppid, at: new Date().toISOString() }))
    assert.equal(releaseRunLock(lock), false, '属主是别的存活进程 → 不释放')
    assert.equal(existsSync(lock), true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// W2-4 状态/交错矩阵补口（2026-11-13）：owner 文件的坏形态、存活的**外部**属主、释放不存在锁。
// 这三类此前只有「死 pid / 创建窗口 / 自己的锁」三条；坏 JSON 与外部存活属主是 BUG-073 的邻接变体。
test('owner 文件非法/空/0/负/非整数：一律不可作存活属主', () => {
  const root = makeRoot()
  const lock = join(root, 'invalid.lock')
  try {
    mkdirSync(lock)
    for (const body of ['', '{', 'null', '{}', '{"pid":0}', '{"pid":-1}', '{"pid":"x"}', '{"pid":1.5}']) {
      writeFileSync(join(lock, 'owner.json'), body)
      assert.equal(lockOwnerPid(lock), null, `坏 owner 形态被当活属主：${JSON.stringify(body)}`)
    }
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('存活外部属主：拿锁被拒、onBusy 给 pid、owner 文件不被覆盖', () => {
  const root = makeRoot()
  const lock = join(root, 'external.lock')
  try {
    mkdirSync(lock)
    const body = JSON.stringify({ pid: process.ppid, at: new Date().toISOString() })
    writeFileSync(join(lock, 'owner.json'), body)
    const busy: Array<number | null> = []
    assert.equal(acquireRunLock({ lockDir: lock, onBusy: pid => busy.push(pid) }), false)
    assert.deepEqual(busy, [process.ppid], '外部存活属主必须原样报给 onBusy')
    assert.equal(readFileSync(join(lock, 'owner.json'), 'utf8'), body, '失败路径不得改写别人的 owner')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('owner 是目录时读取失败，不得作为陈旧锁删除', () => {
  const root = makeRoot()
  const lock = join(root, 'unreadable.lock')
  try {
    mkdirSync(lock)
    mkdirSync(join(lock, 'owner.json'))
    assert.throws(() => acquireRunLock({ lockDir: lock }), /owner/)
    assert.equal(existsSync(join(lock, 'owner.json')), true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('进程探测未知错误不等于死亡，保留 owner', () => {
  const root = makeRoot()
  const lock = join(root, 'probe-error.lock')
  const body = JSON.stringify({ pid: process.ppid })
  try {
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner.json'), body)
    const spy = vi.spyOn(process, 'kill').mockImplementation(() => { throw Object.assign(new Error('probe failure'), { code: 'EIO' }) })
    try { assert.throws(() => acquireRunLock({ lockDir: lock }), /probe failure/) } finally { spy.mockRestore() }
    assert.equal(readFileSync(join(lock, 'owner.json'), 'utf8'), body)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('owner 读取拒绝 fail-loud，不调用 busy 或改写属主', () => {
  const root = makeRoot()
  const lock = join(root, 'read-denied.lock')
  const path = join(lock, 'owner.json')
  const body = JSON.stringify({ pid: process.ppid })
  try {
    mkdirSync(lock)
    writeFileSync(path, body)
    const original = fs.readFileSync
    const spy = vi.spyOn(fs, 'readFileSync').mockImplementation((file: fs.PathOrFileDescriptor, options?: unknown) => {
      if (file === path) throw Object.assign(new Error('injected access denied'), { code: 'EACCES' })
      return Reflect.apply(original, fs, [file, options]) as string
    })
    syncBuiltinESMExports()
    let busy = false
    try {
      assert.throws(() => acquireRunLock({ lockDir: lock, onBusy: () => { busy = true } }), /无法读取锁 owner/)
    } finally { spy.mockRestore(); syncBuiltinESMExports() }
    assert.equal(busy, false)
    assert.equal(readFileSync(path, 'utf8'), body)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('锁路径存在性检查失败不得当作不存在', () => {
  for (const mode of ['acquire', 'release'] as const) {
    const root = makeRoot()
    const lock = join(root, 'stat-error.lock')
    try {
      assert.equal(acquireRunLock({ lockDir: lock }), true)
      const body = readFileSync(join(lock, 'owner.json'), 'utf8')
      const originalExists = fs.existsSync
      const originalStat = fs.lstatSync
      const existsSpy = vi.spyOn(fs, 'existsSync').mockImplementation(path => path === lock ? false : originalExists(path))
      const statSpy = vi.spyOn(fs, 'lstatSync').mockImplementation((path: fs.PathLike, options?: unknown) => {
        if (path === lock) throw Object.assign(new Error('injected stat failure'), { code: 'EIO' })
        return Reflect.apply(originalStat, fs, [path, options]) as fs.Stats
      })
      syncBuiltinESMExports()
      let busy = false
      try {
        assert.throws(() => mode === 'acquire' ? acquireRunLock({ lockDir: lock, onBusy: () => { busy = true } }) : releaseRunLock(lock), /锁/)
      } finally { existsSpy.mockRestore(); statSpy.mockRestore(); syncBuiltinESMExports() }
      assert.equal(busy, false)
      assert.equal(readFileSync(join(lock, 'owner.json'), 'utf8'), body)
    } finally { rmSync(root, { recursive: true, force: true }) }
  }
})

test('释放不存在的锁 = 幂等成功（不是「未跑」）', () => {
  const root = makeRoot()
  try {
    assert.equal(releaseRunLock(join(root, 'missing.lock')), true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('释放时接管门占用则保留主锁，门释放后可重试', () => {
  const root = makeRoot()
  const lock = join(root, 'release-busy.lock')
  try {
    assert.equal(acquireRunLock({ lockDir: lock }), true)
    const owner = readFileSync(join(lock, 'owner.json'), 'utf8')
    mkdirSync(`${lock}.takeover`)
    assert.equal(releaseRunLock(lock), false)
    assert.equal(readFileSync(join(lock, 'owner.json'), 'utf8'), owner)
    rmSync(`${lock}.takeover`, { recursive: true })
    assert.equal(releaseRunLock(lock), true)
    assert.equal(existsSync(lock), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('接管门 owner 被替换或缺失时获取和释放均不得报告成功', () => {
  for (const mode of ['acquire-replaced', 'release-missing'] as const) {
    const root = makeRoot()
    const lock = join(root, 'gate.lock')
    const gate = `${lock}.takeover`
    const owner = join(gate, 'owner.json')
    const foreign = JSON.stringify({ pid: process.ppid, token: 'foreign' })
    try {
      if (mode === 'release-missing') assert.equal(acquireRunLock({ lockDir: lock }), true)
      const original = fs.readFileSync
      let injected = false
      const spy = vi.spyOn(fs, 'readFileSync').mockImplementation((file: fs.PathOrFileDescriptor, options?: unknown) => {
        if (file === owner && !injected) {
          injected = true
          if (mode === 'acquire-replaced') writeFileSync(owner, foreign)
          else rmSync(owner)
        }
        return Reflect.apply(original, fs, [file, options]) as string
      })
      syncBuiltinESMExports()
      try {
        assert.throws(() => mode === 'acquire-replaced' ? acquireRunLock({ lockDir: lock }) : releaseRunLock(lock), /接管门/)
      } finally { spy.mockRestore(); syncBuiltinESMExports() }
      assert.equal(injected, true)
      assert.equal(existsSync(gate), true)
      if (mode === 'acquire-replaced') assert.equal(readFileSync(owner, 'utf8'), foreign)
      else assert.equal(existsSync(owner), false)
    } finally { rmSync(root, { recursive: true, force: true }) }
  }
})

test('释放失败报告并保留锁，门解除后可重试', () => {
  const root = makeRoot()
  const lock = join(root, 'reported.lock')
  const messages: string[] = []
  try {
    assert.equal(acquireRunLock({ lockDir: lock }), true)
    mkdirSync(`${lock}.takeover`)
    assert.equal(reportRunLockRelease(lock, message => messages.push(message)), false)
    assert.equal(messages.length, 1)
    assert.match(messages[0] ?? '', /未释放/)
    assert.match(messages[0] ?? '', /reported\.lock/)
    assert.equal(ownerFile(lock).pid, process.pid)
    rmSync(`${lock}.takeover`, { recursive: true })
    assert.equal(reportRunLockRelease(lock, message => messages.push(message)), true)
    assert.equal(messages.length, 1)
    assert.equal(existsSync(lock), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('退出清理失败不能保留成功状态，也不覆盖已有失败或未跑', () => {
  assert.equal(exitCodeAfterLockRelease(0, false), 1)
  assert.equal(exitCodeAfterLockRelease(1, false), 1)
  assert.equal(exitCodeAfterLockRelease(2, false), 2)
  assert.equal(exitCodeAfterLockRelease(0, true), 0)
})

test('EXP-055 acquireRunLock：遇到同名普通文件或缺失 onBusy 回调不崩溃（fail-closed）', () => {
  const root = makeRoot()
  const lock = join(root, 'file.lock')
  try {
    writeFileSync(lock, 'not-a-dir')
    assert.equal(acquireRunLock({ lockDir: lock }), true, '同名失效文件应被安全接管且缺少 onBusy 不抛 TypeError')
    assert.equal(ownerFile(lock).pid, process.pid)
    assert.equal(existsSync(`${lock}.takeover`), false, '接管完成后 .takeover 互斥锁目录必须释放')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('EXP-055 acquireRunLock：存活 .takeover 互斥锁阻断二次陈旧接管并保留新属主（零 TOCTOU 删锁）', () => {
  const root = makeRoot()
  const lock = join(root, 'race.lock')
  const takeover = `${lock}.takeover`
  try {
    mkdirSync(lock)
    mkdirSync(takeover)
    writeFileSync(join(takeover, 'owner.json'), JSON.stringify({ pid: process.ppid, at: new Date().toISOString() }))
    const busy: Array<number | null> = []
    assert.equal(acquireRunLock({ lockDir: lock, onBusy: pid => busy.push(pid) }), false, '另一进程持有 .takeover 时禁止删 lockDir 重命名')
    assert.equal(existsSync(lock), true)
    assert.equal(busy.length, 1)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('陈旧 takeover 不自动删除，避免与新属主竞争', () => {
  const root = makeRoot()
  const lock = join(root, 'race.lock')
  const takeover = `${lock}.takeover`
  const staleOwner = JSON.stringify({ pid: 999999, token: 'old-owner' })
  try {
    mkdirSync(lock)
    mkdirSync(takeover)
    writeFileSync(join(takeover, 'owner.json'), staleOwner)
    assert.equal(acquireRunLock({ lockDir: lock }), false)
    assert.equal(readFileSync(join(takeover, 'owner.json'), 'utf8'), staleOwner)
    assert.equal(existsSync(join(lock, 'owner.json')), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('空 takeover 阻止新建锁，人工确认清理后可恢复', () => {
  const root = makeRoot()
  const lock = join(root, 'new.lock')
  const takeover = `${lock}.takeover`
  try {
    mkdirSync(takeover)
    const busy: Array<number | null> = []
    assert.equal(acquireRunLock({ lockDir: lock, onBusy: pid => busy.push(pid) }), false)
    assert.deepEqual(busy, [null])
    assert.equal(existsSync(takeover), true)
    assert.equal(existsSync(lock), false)
    rmSync(takeover, { recursive: true })
    assert.equal(acquireRunLock({ lockDir: lock }), true)
    assert.equal(ownerFile(lock).pid, process.pid)
    assert.equal(releaseRunLock(lock), true)
    assert.equal(existsSync(takeover), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('占用的 takeover 返回明确原因与路径', () => {
  const root = makeRoot()
  const lock = join(root, 'diagnostic.lock')
  try {
    mkdirSync(`${lock}.takeover`)
    let reason: unknown
    const onBusy = (...args: unknown[]): void => { reason = args[1] }
    assert.equal(acquireRunLock({ lockDir: lock, onBusy }), false)
    assert.deepEqual(reason, { kind: 'takeover-blocked', path: `${lock}.takeover` })
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('接管门诊断给出安全恢复条件及准确路径', () => {
  const message = formatRunLockBusy(null, { kind: 'takeover-blocked', path: '/example/run.lock.takeover' })
  assert.match(message, /\/example\/run\.lock\.takeover/)
  assert.match(message, /确认所有相关进程结束/)
  assert.match(message, /不要删除主锁/)
})

// 负例留证 2026-12-23：BUG-1128 — releaseRunLock 在 owner.json 损坏/不可读时不得误删他人锁。
test('BUG-1128 releaseRunLock：owner.json 损坏时不得删除 lockDir', () => {
  const root = mkdtempSync(join(tmpdir(), 'run-lock-1128-'))
  const lock = join(root, 'run.lock')
  try {
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner.json'), '{corrupt')
    assert.equal(releaseRunLock(lock), false, 'BUG-1128：无法确认属主时不得删锁')
    assert.equal(existsSync(lock), true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('reclaimStale:false：死属主锁不自动接管，明确要求离线清理', () => {
  const root = makeRoot()
  const lock = join(root, 'retain.lock')
  try {
    mkdirSync(lock)
    writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: 999999 }))
    let reason: unknown
    assert.equal(acquireRunLock({ lockDir: lock, reclaimStale: false, onBusy: (_pid, why) => { reason = why } }), false)
    assert.deepEqual(reason, { kind: 'stale-retained', path: lock })
    assert.equal(existsSync(lock), true, '无接管许可时保留旧锁与属主')
    assert.equal(formatRunLockBusy(null, { kind: 'stale-retained', path: lock }).includes('确认相关进程全部结束'), true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

const fakeGroupChild = (pid: number, calls: unknown[]): ProcessGroupChild =>
  ({ pid, kill: (signal?: NodeJS.Signals | number) => { calls.push(['child', signal]); return true } })

test('stopProcessGroup：忽略 SIGTERM 的组升级 SIGKILL 后确认消失', async () => {
  let alive = true
  const calls: unknown[] = []
  const kill = (pid: number, signal: NodeJS.Signals | 0): void => {
    calls.push([pid, signal])
    if (signal === 0) {
      if (!alive) throw Object.assign(new Error('gone'), { code: 'ESRCH' })
      return
    }
    if (signal === 'SIGKILL') alive = false
  }
  const result = await stopProcessGroup(fakeGroupChild(4321, calls), {
    graceMs: 3, killWaitMs: 3, pollMs: 1, kill, sleep: async () => {},
  })
  assert.equal(result, null)
  assert.ok(calls.some(call => Array.isArray(call) && call[0] === -4321 && call[1] === 'SIGTERM'))
  assert.ok(calls.some(call => Array.isArray(call) && call[0] === -4321 && call[1] === 'SIGKILL'))
  assert.equal(alive, false)
})

test('stopProcessGroup：已无进程组时立即成功，探测错误和杀不掉都不冒充成功', async () => {
  const calls: unknown[] = []
  const gone = await stopProcessGroup(fakeGroupChild(4444, calls), {
    kill: (_pid, signal) => { if (signal === 0) throw Object.assign(new Error('gone'), { code: 'ESRCH' }) },
    sleep: async () => {},
  })
  assert.equal(gone, null)
  assert.deepEqual(calls, [], '已消失的组不再发终止信号')

  const unresolved = await stopProcessGroup(fakeGroupChild(4555, []), {
    graceMs: 2, killWaitMs: 2, pollMs: 1, kill: () => {}, sleep: async () => {},
  })
  assert.match(unresolved ?? '', /仍存在/)

  const unknowable = await stopProcessGroup(fakeGroupChild(4666, []), {
    kill: () => { throw Object.assign(new Error('probe denied'), { code: 'EIO' }) }, sleep: async () => {},
  })
  assert.match(unknowable ?? '', /无法探测/)
})

test('pidInProcessTree：只把本身与后代认作同一棵树，成环或无关 pid 不放行', () => {
  const parentOf = new Map<number, number>([
    [20, 10],
    [30, 20],
    [40, 1],
    [50, 50],
  ])
  assert.equal(pidInProcessTree(10, 10, parentOf), true)
  assert.equal(pidInProcessTree(20, 10, parentOf), true)
  assert.equal(pidInProcessTree(30, 10, parentOf), true)
  assert.equal(pidInProcessTree(40, 10, parentOf), false)
  assert.equal(pidInProcessTree(50, 10, parentOf), false)
  assert.equal(pidInProcessTree(10, 20, parentOf), false)
})

// 负例留证 2026-12-23：BUG-1150 / BUG-1207 — run-lock 原子接管校验与复用 PID 过期判据。
test('BUG-1150: run-lock acquireTakeover uses atomic rename with token ownership verification', () => {
  const dir = makeRoot()
  try {
    const lockDir = join(dir, 'lock')
    mkdirSync(lockDir, { recursive: true })
    writeFileSync(join(lockDir, 'owner.json'), JSON.stringify({ pid: 999999, at: new Date().toISOString() }))
    const src = readFileSync(join(import.meta.dirname, '../../../checks/lib/harness/run-lock.ts'), 'utf8')
    assert.match(src, /takeover.*token|takeoverCandidate/s)
    assert.equal(acquireRunLock({ lockDir }), true)
    assert.equal(existsSync(join(lockDir, 'owner.json')), true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('BUG-1207: a recycled pid (started after owner.at) is treated as stale and the lock is reclaimable', () => {
  const root = makeRoot()
  const lock = join(root, 'reuse.lock')
  mkdirSync(lock)
  writeFileSync(join(lock, 'owner.json'), JSON.stringify({ pid: process.pid, at: '2020-01-01T00:00:00.000Z' }))
  const startedLater = (): number => Date.parse('2026-12-25T00:00:00Z')
  try {
    assert.equal(lockOwnerPid(lock, startedLater), null)
    const busy: unknown[] = []
    assert.equal(acquireRunLock({
      lockDir: lock, reclaimStale: true, processStartMsOf: startedLater,
      onBusy: (pid, reason) => busy.push([pid, reason]),
    }), true)
    assert.deepEqual(busy, [])
    assert.equal(releaseRunLock(lock), true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
