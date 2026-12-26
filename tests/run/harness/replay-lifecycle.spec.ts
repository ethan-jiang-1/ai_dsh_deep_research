// replay-lifecycle — 快照回放入口的中断/清理未确认状态机。
// 负例留证 2026-12-24：把 canStartScene 改成恒真后，本文件 3 项失败
// （属主仍在/中断后/清理未确认后仍允许开下一场）。去掉 boot 开始时的 PORT = port 后，
// 入口源码断言失败。去掉 finally 的 portOwned 门后，入口源码断言失败。
// 把 onSpawn 改回 spawn 即 portOwned = true 后，入口源码断言失败。还原后 6 项通过。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReplayLifecycle, type ReplayLifecycleChild } from '../../../checks/lib/harness/replay-lifecycle.ts'
import { stopProcessGroup, type ProcessGroupChild } from '../../../checks/lib/harness/process-group.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

const child = (pid: number): ReplayLifecycleChild => ({ pid })

const deferred = <T>() => {
  let finish!: (value: T) => void
  const promise = new Promise<T>((done) => { finish = done })
  return { promise, resolve: finish }
}

test('正常接纳后可开下一场；停止成功才释放句柄', async () => {
  const lifecycle = createReplayLifecycle<ReplayLifecycleChild>()
  const first = child(11)
  assert.equal(lifecycle.canStartScene(), true)
  assert.equal(lifecycle.attach(first), true)
  assert.equal(lifecycle.canStartScene(), false, '属主仍在时不得开下一场')
  assert.equal(await lifecycle.stopOwned(async () => null), null)
  assert.equal(lifecycle.active(), null)
  assert.equal(lifecycle.canStartScene(), true)
  assert.equal(lifecycle.mustRetainLock(), false)
})

test('中断后拒绝新场景，且不得用新 child 覆盖旧属主', async () => {
  const lifecycle = createReplayLifecycle<ReplayLifecycleChild>()
  const first = child(21)
  const second = child(22)
  assert.equal(lifecycle.attach(first), true)
  lifecycle.markInterrupted()
  assert.equal(lifecycle.canStartScene(), false)
  assert.equal(lifecycle.attach(second), false, '中断后不得接纳新 child')
  assert.equal(lifecycle.active(), first, '旧属主句柄必须保留')
  const stopped: number[] = []
  assert.equal(await lifecycle.stopOwned(async (item) => {
    stopped.push(item.pid ?? 0)
    return null
  }), null)
  assert.deepEqual(stopped, [21, 22], '中断后拒绝的孤儿也必须被收割')
  assert.equal(lifecycle.active(), null)
  assert.equal(lifecycle.canStartScene(), false, '中断后即使收割完成也不得再开场')
})

test('清理未确认后保留属主与锁，并且不得再开下一场', async () => {
  const lifecycle = createReplayLifecycle<ReplayLifecycleChild>()
  const first = child(31)
  const second = child(32)
  assert.equal(lifecycle.attach(first), true)
  const problem = await lifecycle.stopOwned(async () => 'still alive')
  assert.equal(problem, 'still alive')
  assert.equal(lifecycle.unconfirmed, true)
  assert.equal(lifecycle.active(), first, '清理失败不得丢掉旧组句柄')
  assert.equal(lifecycle.canStartScene(), false)
  assert.equal(lifecycle.mustRetainLock(), true)
  assert.equal(lifecycle.attach(second), false)
  assert.equal(lifecycle.active(), first)
})

test('停止完成后只清除被停的那个属主，不得把窗口内的新句柄一并清掉', async () => {
  const lifecycle = createReplayLifecycle<ReplayLifecycleChild>()
  const first = child(41)
  const second = child(42)
  const gate = deferred<string | null>()
  const stopped: number[] = []
  assert.equal(lifecycle.attach(first), true)
  const stopping = lifecycle.stopOwned(async (item) => {
    stopped.push(item.pid ?? 0)
    if (item === first) return gate.promise
    return null
  })
  assert.equal(lifecycle.attach(second), false, '停止窗口内不得覆盖属主')
  assert.equal(lifecycle.active(), first, '停止窗口内属主必须仍是被停的那个')
  gate.resolve(null)
  assert.equal(await stopping, null)
  assert.equal(lifecycle.active(), null)
  assert.deepEqual(stopped, [41, 42], '窗口内被拒绝的 child 仍须被同一轮收割，不得随旧属主一起丢掉')
})

test('信号处理与主循环清理串行：同一属主不会被并发停两次', async () => {
  const lifecycle = createReplayLifecycle<ReplayLifecycleChild>()
  const first = child(51)
  const gate = deferred<string | null>()
  let starts = 0
  assert.equal(lifecycle.attach(first), true)
  const stop = async () => {
    starts += 1
    return gate.promise
  }
  const firstStop = lifecycle.stopOwned(stop)
  const secondStop = lifecycle.stopOwned(stop)
  await Promise.resolve()
  assert.equal(starts, 1, '第二次清理必须等第一次结束')
  gate.resolve(null)
  assert.equal(await firstStop, null)
  assert.equal(await secondStop, null)
  assert.equal(starts, 1)
})

test('入口必须消费生命周期状态机，不得退回无条件清句柄', () => {
  const source = readFileSync(join(ROOT, 'checks/smoke/snapshot-replay.entry.ts'), 'utf8')
  assert.match(source, /createReplayLifecycle/)
  assert.match(source, /lifecycle\.canStartScene\(\)/)
  assert.match(source, /lifecycle\.attach\(/)
  assert.match(source, /lifecycle\.stopOwned\(/)
  assert.match(source, /lifecycle\.markInterrupted\(\)/)
  assert.doesNotMatch(source, /activeChild = null/)
  assert.match(source, /lifecycle\.mustRetainLock\(\)/)
  assert.match(source, /if \(!lifecycle\.canStartScene\(\)\) throw new Error\('回放已中断或清理未确认，拒绝启动子进程'\)\n\s+PORT = port/)
  assert.match(source, /onSpawn: child => \{ spawnedRef\.current = child; lifecycle\.attach\(child\) \}/)
  assert.match(source, /onFailure: child => \{ claimPortIfOwnedBy\(child\.pid\) \}/)
  assert.match(source, /claimPortIfOwnedBy\(lifecycle\.active\(\)\?\.pid\)/)
  assert.match(source, /claimPortIfOwnedBy\(pidOf\(spawnedRef\.current\)\)/)
  assert.match(source, /if \(!portOwned\) claimPortIfOwnedBy\(child\?\.pid \?\? lifecycle\.active\(\)\?\.pid\)/)
  assert.match(source, /if \(listeners === null\) \{\n\s+lifecycle\.markUnconfirmed\(\)/)
  assert.doesNotMatch(source, /onSpawn: child => \{ spawnedRef\.current = child; portOwned = true/)
  assert.match(source, /else if \(portOwned && REPLAY_HOME !== '' && PORT !== null\)/)
  assert.match(source, /\} else if \(portOwned\) \{\n\s+const leaked = await reclaimPort\(PORT/)
  assert.match(source, /EADDRINUSE\|address already in use\/i\.test\(errorMessageOf\(error\)\)\) portOwned = false/)
})

// 负例留证 2026-12-25：BUG-1204 / BUG-1205 — 清理在途窗口阻断与未 spawn 子进程 no-op。
test('BUG-1204: cleanup-in-flight blocks canStartScene/mustRetainLock/attach', async () => {
  const tick = (): Promise<void> => new Promise(r => setTimeout(r, 0))
  const lc = createReplayLifecycle<{ pid: number }>()
  const first = { pid: 11 }; const second = { pid: 22 }; const third = { pid: 33 }
  const gates: Array<() => void> = []
  const stop = (_child: { pid: number }): Promise<string | null> => new Promise((resolveStop) => {
    gates.push(() => { resolveStop(null) })
  })
  lc.attach(first)
  const stopping = lc.stopOwned(stop)
  await tick()
  assert.equal(gates.length, 1)
  assert.equal(lc.attach(second), false)
  gates.shift()?.()
  await tick()
  assert.equal(gates.length, 1)
  assert.equal(lc.active(), null)
  assert.equal(lc.canStartScene(), false)
  assert.equal(lc.mustRetainLock(), true)
  assert.equal(lc.attach(third), false)
  gates.shift()?.()
  await stopping
  await lc.stopOwned(async () => null)
  assert.equal(lc.canStartScene(), true)
})

test('BUG-1205: a never-spawned child (pid undefined) is a no-op, not an unconfirmed cleanup', async () => {
  const unspawned: ProcessGroupChild = { pid: undefined, kill: () => true }
  assert.equal(await stopProcessGroup(unspawned), null)
  const lc = createReplayLifecycle<ProcessGroupChild>()
  lc.attach(unspawned)
  assert.equal(await lc.stopOwned(c => stopProcessGroup(c)), null)
  assert.equal(lc.unconfirmed, false)
  assert.equal(lc.mustRetainLock(), false)
})
