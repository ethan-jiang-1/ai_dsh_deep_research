#!/usr/bin/env node
// 真实进程持锁与故障恢复；子进程是本检查不可下沉到 tests/ 的原因。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

// exit 0: assertions passed; exit 1: failure or timeout. No external prerequisite to skip.

const root = mkdtempSync(join(tmpdir(), 'run-lock-process-'))
const lock = join(root, 'run.lock')
const moduleUrl = new URL('../lib/harness/run-lock.ts', import.meta.url).href
const script = process.argv.includes('--negative-child-exit') ? 'process.exit(7)' : [
  "const { acquireRunLock, releaseRunLock } = await import(process.argv[1])",
  "const lock = process.argv[2]",
  "const ok = acquireRunLock({ lockDir: lock })",
  "process.send({ ok, pid: process.pid })",
  "process.on('message', () => { if (ok) releaseRunLock(lock); process.disconnect() })",
].join('\n')
const children: { child: ReturnType<typeof spawn>; closed: Promise<[number | null, NodeJS.Signals | null]> }[] = []
let passed = false
const abort = new AbortController()
const deadlineError = new Error('child process deadline exceeded')
const deadline = setTimeout(() => {
  abort.abort(deadlineError)
  for (const { child } of children) child.kill('SIGKILL')
}, 15000)
const wait = <T>(promise: Promise<T>): Promise<T> => new Promise((resolve, reject) => {
  const onAbort = () => { reject(deadlineError) }
  if (abort.signal.aborted) { onAbort(); return }
  abort.signal.addEventListener('abort', onAbort, { once: true })
  promise.then(value => {
    abort.signal.removeEventListener('abort', onAbort)
    resolve(value)
  }, (error: unknown) => {
    abort.signal.removeEventListener('abort', onAbort)
    reject(error instanceof Error ? error : new Error(String(error)))
  }).catch(() => {})
})
const start = (source: string) => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', source, moduleUrl, lock], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] })
  let childError: Error | undefined
  child.on('error', error => { childError = error })
  const closed = new Promise<[number | null, NodeJS.Signals | null]>(resolve => {
    child.once('close', (code, signal) => { resolve([code, signal]) })
  })
  const message = new Promise<unknown>((resolve, reject) => {
    const cleanup = () => {
      child.off('message', onMessage)
      child.off('error', onError)
      child.off('close', onClose)
    }
    const onMessage = (value: unknown) => { cleanup(); resolve(value) }
    const onError = (error: Error) => { cleanup(); reject(error) }
    const onClose = (code: number | null, signal: NodeJS.Signals | null) => {
      cleanup()
      reject(childError ?? new Error(`child closed before message (code=${code}, signal=${signal})`))
    }
    child.once('message', onMessage)
    child.once('error', onError)
    child.once('close', onClose)
  })
  children.push({ child, closed })
  return { child, closed, message }
}
interface AcquireMsg { readonly ok: boolean; readonly pid: number }
interface FaultMsg { readonly error: string | null; readonly cause: string | null }
interface ReleasePhaseMsg { readonly phase: string; readonly pid: number }
interface LockOwnerJson { readonly pid: unknown }

function readOwnerPid(lockDir: string): unknown {
  const parsed: unknown = JSON.parse(readFileSync(join(lockDir, 'owner.json'), 'utf8'))
  if (typeof parsed !== 'object' || parsed === null) throw new Error('owner.json must be object')
  return (parsed as LockOwnerJson).pid
}

try {
  const a = start(script)
  const first = await wait(a.message) as AcquireMsg
  assert.equal(first.ok, true)
  assert.equal(readOwnerPid(lock), first.pid)
  const b = start(script)
  const second = await wait(b.message) as AcquireMsg
  assert.equal(second.ok, false)
  assert.notEqual(second.pid, first.pid)
  assert.equal(readOwnerPid(lock), first.pid)
  b.child.send('release'); assert.deepEqual(await wait(b.closed), [0, null])
  assert.equal(existsSync(lock), true)
  a.child.send('release'); assert.deepEqual(await wait(a.closed), [0, null])
  assert.equal(existsSync(lock), false)
  const faultScript = [
    "import fs from 'node:fs'",
    "import { syncBuiltinESMExports } from 'node:module'",
    "const original = fs.writeFileSync",
    "fs.writeFileSync = function(path, ...args) { if (String(path) === process.argv[2] + '.takeover/owner.json') throw Object.assign(new Error('injected write failure'), { code: 'EIO' }); return original.call(this, path, ...args) }",
    "syncBuiltinESMExports()",
    "const { acquireRunLock } = await import(process.argv[1])",
    "try { acquireRunLock({ lockDir: process.argv[2] }); process.send({ error: null }) } catch (error) { process.send({ error: error.message, cause: error.cause?.code }) }",
    "process.disconnect()",
  ].join('\n')
  const fault = start(faultScript)
  const failure = await wait(fault.message) as FaultMsg
  assert.deepEqual(await wait(fault.closed), [0, null])
  assert.match(failure.error ?? '', /确认所有相关进程结束/)
  assert.match(failure.error ?? '', /不要删除主锁/)
  assert.equal(failure.cause, 'EIO')
  assert.equal(existsSync(`${lock}.takeover`), true)
  assert.equal(existsSync(join(`${lock}.takeover`, 'owner.json')), false)
  assert.equal(existsSync(lock), false)
  rmSync(`${lock}.takeover`, { recursive: true })
  const releaseScript = [
    "import fs from 'node:fs'",
    "import { syncBuiltinESMExports } from 'node:module'",
    "const original = fs.rmSync",
    "const lock = process.argv[2]",
    "fs.rmSync = function(path, options) { if (String(path) !== lock) return original(path, options); original(lock + '/owner.json'); process.send({ phase: 'owner-removed' }); const until = Date.now() + 10000; while (!fs.existsSync(lock + '.continue')) { if (Date.now() > until) throw new Error('release barrier timeout'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10) } return original(path, options) }",
    "syncBuiltinESMExports()",
    "const { acquireRunLock, releaseRunLock } = await import(process.argv[1])",
    "if (!acquireRunLock({ lockDir: lock })) throw new Error('holder failed to acquire')",
    "process.send({ phase: 'held', pid: process.pid })",
    "process.on('message', () => { releaseRunLock(lock); process.disconnect() })",
  ].join('\n')
  const releasing = start(releaseScript)
  const held = await wait(releasing.message) as ReleasePhaseMsg
  assert.equal(held.phase, 'held')
  assert.equal(readOwnerPid(lock), held.pid)
  const midRelease = new Promise<unknown>(resolve => releasing.child.once('message', resolve))
  releasing.child.send('release')
  assert.deepEqual(await wait(midRelease), { phase: 'owner-removed' })
  const contender = start(script)
  const contested = await wait(contender.message) as AcquireMsg
  assert.equal(contested.ok, false, 'acquire must not publish during recursive release')
  assert.equal(existsSync(join(lock, 'owner.json')), false)
  contender.child.send('release'); assert.deepEqual(await wait(contender.closed), [0, null])
  writeFileSync(`${lock}.continue`, '')
  assert.deepEqual(await wait(releasing.closed), [0, null])
  assert.equal(existsSync(lock), false)
  rmSync(`${lock}.continue`)
  assert.equal(abort.signal.aborted, false, 'child process deadline exceeded')
  passed = true
  console.log(`PASS: live holder ${first.pid}, contender ${second.pid}; owner preserved, release observed`)
  console.log('PASS: injected owner write EIO surfaced; empty takeover retained, main lock absent')
  console.log('PASS: contender blocked during controlled recursive release')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  clearTimeout(deadline)
  for (const { child, closed } of children) {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL')
    }
    await closed
  }
  if (passed) rmSync(root, { recursive: true, force: true })
  else console.error(`run-lock.e2e: failure fixture retained: ${root}`)
}
