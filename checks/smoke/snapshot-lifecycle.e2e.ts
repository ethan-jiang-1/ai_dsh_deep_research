#!/usr/bin/env node
// 真实子进程组生命周期检查：隔离子进程及其后代忽略 SIGTERM 时，须升级 SIGKILL 并确认整组消失。
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stopProcessGroup } from '../lib/harness/process-group.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const root = mkdtempSync(join(ROOT, 'runtime', 'smoke-workspace', 'e2e-snapshot-lifecycle-'))
let passed = false
let child: ChildProcess | null = null

const pause = (ms: number) => new Promise<void>(resolveWait => { setTimeout(resolveWait, ms) })
const gone = (pid: number): boolean => {
  try { process.kill(pid, 0); return false } catch (error) {
    if (error !== null && typeof error === 'object' && 'code' in error && error.code === 'ESRCH') return true
    throw error
  }
}

try {
  const worker = [
    "import { spawn } from 'node:child_process'",
    "const grandchild = spawn(process.execPath, ['-e', 'process.on(\"SIGTERM\",()=>{});setInterval(()=>{},1000)'], { stdio: 'ignore' })",
    "process.on('SIGTERM', () => {})",
    "grandchild.on('spawn', () => process.send({ grandchild: grandchild.pid }))",
    "setInterval(() => {}, 1000)",
  ].join('\n')
  child = spawn(process.execPath, ['--input-type=module', '-e', worker], {
    detached: true, stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
  })
  const ready = await new Promise<{ grandchild: number }>((resolveReady, rejectReady) => {
    const timer = setTimeout(() => { rejectReady(new Error('子进程未在期限内报告后代 pid')) }, 5_000)
    child?.once('error', rejectReady)
    child?.once('exit', (code, signal) => { rejectReady(new Error(`子进程提前退出 ${String(code)}/${String(signal)}`)) })
    child?.once('message', (value: unknown) => {
      clearTimeout(timer)
      if (value !== null && typeof value === 'object' && 'grandchild' in value && typeof value.grandchild === 'number') {
        resolveReady({ grandchild: value.grandchild })
      } else rejectReady(new Error('子进程消息缺少后代 pid'))
    })
  })
  assert.equal(gone(child.pid ?? 0), false, '测试子进程组应仍存活')
  assert.equal(gone(ready.grandchild), false, '孙进程应仍存活')
  const started = Date.now()
  const result = await stopProcessGroup(child, { graceMs: 160, killWaitMs: 1_000, pollMs: 20 })
  assert.equal(result, null, result ?? '')
  assert.ok(Date.now() - started >= 100, '应先给 SIGTERM 宽限，再升级 SIGKILL')
  assert.equal(gone(child.pid ?? 0), true, '测试子进程应被终止')
  assert.equal(gone(ready.grandchild), true, '孙进程应被同一组收割')
  if (child.exitCode === null && child.signalCode === null) {
    await Promise.race([new Promise(resolveClose => child?.once('exit', resolveClose)), pause(1_000)])
  }
  passed = true
  console.log('PASS snapshot-lifecycle: real detached child and SIGTERM-ignoring grandchild are gone after SIGKILL')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  if (child?.pid !== undefined && !gone(child.pid)) {
    try { process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ }
  }
  if (passed) rmSync(root, { recursive: true, force: true })
  else console.error(`snapshot-lifecycle.e2e: failure fixture retained: ${root}`)
}
