#!/usr/bin/env node
// 真实入口生命周期切片：隔离副本保留主循环、信号处理器与 finally 清理，只把场景 boot 换成可观察的假子进程。
// 不声称执行了实际回放或浏览器。
// 负例留证 2026-12-24：`--negative-continue-after-halt` 去掉 canStartScene 短路并取消 halt 后，
// cleanup-fail 仍启动 5 场，断言 `5 !== 1` 红。还原后 cleanup-fail 与 SIGTERM 均只 boot 1 场。
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../lib/shared/env.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'snapshot-replay-halt-')))
const repo = join(temp, 'repo')
const home = join(temp, 'home')
const profile = join(home, 'profiles', 'deep-research')
const lock = join(repo, 'runtime', 'smoke-workspace', 'snapshot-replay.lock')
let passed = false

const pause = (ms: number) => new Promise<void>(done => { setTimeout(done, ms) })
const gone = (pid: number): boolean => {
  try { process.kill(pid, 0); return false } catch (error) {
    return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ESRCH'
  }
}

const waitFor = async (label: string, probe: () => boolean, timeoutMs: number): Promise<void> => {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    if (probe()) return
    await pause(20)
  }
  throw new Error(`${label} 在 ${timeoutMs}ms 内未出现`)
}

const prepareIsolatedReplayRepo = (): void => {
  mkdirSync(join(profile, 'node_modules'), { recursive: true })
  mkdirSync(join(repo, 'checks', 'smoke'), { recursive: true })
  mkdirSync(dirname(lock), { recursive: true })
  const links: Array<[string, string]> = [
    [join(root, 'node_modules'), join(repo, 'node_modules')],
    [join(root, 'vendor'), join(repo, 'vendor')],
    [join(root, 'packages'), join(repo, 'packages')],
    [join(root, 'snapshots'), join(repo, 'snapshots')],
    [join(root, 'checks/lib'), join(repo, 'checks/lib')],
    [join(root, 'packages/deep-research-pack'), join(profile, 'node_modules/dsh-deep-research-pack')],
  ]
  for (const [from, to] of links) symlinkSync(from, to, 'dir')
  writeFileSync(join(profile, 'package.json'), `${JSON.stringify({ private: true, dependencies: { 'dsh-deep-research-pack': '*' } })}\n`)
}

try {
  prepareIsolatedReplayRepo()

  const source = readFileSync(join(root, 'checks/smoke/snapshot-replay.entry.ts'), 'utf8')
  const loop = 'for (const { face, scene } of SCENES) {'
  assert.ok(source.includes(loop), '入口场景循环形状变化，拒绝空跑')
  assert.ok(source.includes('lifecycle.canStartScene()'), '入口未消费 canStartScene，拒绝空跑')
  let sliced = source.replace(
    "import { execSync, type ChildProcess } from 'node:child_process'",
    "import { execSync, spawn, type ChildProcess } from 'node:child_process'",
  )
  const portSelection = 'let PORT = EXPLICIT_PORT === null ? await pickFreePort() : EXPLICIT_PORT'
  assert.ok(sliced.includes(portSelection), '入口选口形状变化')
  sliced = sliced.replace(portSelection, 'let PORT = EXPLICIT_PORT ?? 1')
  const portCheck = '// 端口预检（verdict 契约：未跑 = exit 2）'
  const lockCheck = '// 运行锁（共享 DSH_HOME / research-workspace'
  const portStart = sliced.indexOf(portCheck)
  const portEnd = sliced.indexOf(lockCheck, portStart)
  assert.ok(portStart >= 0 && portEnd > portStart, '入口端口预检形状变化')
  sliced = sliced.slice(0, portStart) + sliced.slice(portEnd)
  const tryStart = '  try {\n    const boot = await bootOnFreePort(bootOptions)'
  const tryEnd = '    } catch (error) {\n      if (isBrowserPrerequisiteError(error)) {'
  const bodyStart = sliced.indexOf(tryStart)
  const bodyEnd = sliced.indexOf(tryEnd, bodyStart)
  assert.ok(bodyStart >= 0 && bodyEnd > bodyStart, '入口场景 try 形状变化')
  const fakeBody = [
    '  try {',
    "    child = spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { detached: true, stdio: 'ignore' })",
    '    lifecycle.attach(child)',
    '    console.log(`SCENE_BOOT ${face}/${sc.id} pid=${String(child.pid)}`)' ,
    '    if (process.env.SNAPSHOT_HALT_MODE === \'cleanup-fail\') {',
    '      await new Promise(done => setTimeout(done, 80))',
    "      throw new Error('injected scene end')",
    '    }',
    '    await new Promise((resolveWait, rejectWait) => {',
    "      const timer = setTimeout(() => rejectWait(new Error('fake child hung too long')), 15_000)",
    "      child?.once('exit', () => { clearTimeout(timer); resolveWait(null) })",
    '    })',
    "    throw new Error('fake child exited')",
  ].join('\n')
  sliced = `${sliced.slice(0, bodyStart)}${fakeBody}\n${sliced.slice(bodyEnd)}`
  sliced = sliced.replaceAll(
    'const leaked = await reclaimPort(PORT, { repoRoot: ROOT, homeDir: REPLAY_HOME })',
    'const leaked = process.env.SNAPSHOT_FAKE_RECLAIM ?? null',
  )
  const stopImport = "import { stopProcessGroup } from '../lib/harness/process-group.ts'"
  assert.ok(sliced.includes(stopImport), '入口进程组导入形状变化')
  sliced = sliced.replace(
    stopImport,
    "import { stopProcessGroup as stopProcessGroupReal } from '../lib/harness/process-group.ts'\nconst stopProcessGroup = async (child: ChildProcess | null) => process.env.SNAPSHOT_FAKE_STOP === '1' ? 'injected stop failure' : stopProcessGroupReal(child)",
  )
  if (process.argv.includes('--negative-continue-after-halt')) {
    sliced = sliced.replaceAll('if (!lifecycle.canStartScene())', 'if (false && !lifecycle.canStartScene())')
    sliced = sliced.replaceAll('haltScenes = true', 'haltScenes = false')
  }
  const entry = join(repo, 'checks/smoke/snapshot-replay.entry.ts')
  writeFileSync(entry, sliced)

  const runEntry = (mode: 'signal' | 'cleanup-fail') => spawn(process.execPath, [
    entry, '--read-only', '--layers', 'a', '--face', 'research-face',
  ], {
    cwd: repo,
    env: scrubbedEnv({
      HOME: temp,
      DSH_HOME: home,
      SNAPSHOT_HALT_MODE: mode,
      ...(mode === 'cleanup-fail' ? { SNAPSHOT_FAKE_STOP: '1' } : {}),
    }),
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  const collect = (child: ReturnType<typeof spawn>) => {
    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', chunk => { stdout += String(chunk) })
    child.stderr?.on('data', chunk => { stderr += String(chunk) })
    return {
      text: () => ({ stdout, stderr }),
      done: new Promise<{ status: number | null, stdout: string, stderr: string }>((resolveDone, rejectDone) => {
        child.once('error', rejectDone)
        child.once('exit', status => { resolveDone({ status, stdout, stderr }) })
      }),
    }
  }

  // 清理失败：第一场结束后不得再 boot 下一场，锁必须留下。
  {
    writeFileSync(entry, sliced)
    const child = runEntry('cleanup-fail')
    const io = collect(child)
    const result = await Promise.race([
      io.done,
      pause(20_000).then(() => { throw new Error(`cleanup-fail 超时\n${io.text().stdout}\n${io.text().stderr}`) }),
    ])
    const boots = result.stdout.match(/SCENE_BOOT /g) ?? []
    assert.equal(boots.length, 1, `cleanup-fail 后仍启动了后续场景\n${result.stdout}\n${result.stderr}`)
    assert.equal(existsSync(lock), true, '清理未确认后必须保留运行锁')
    assert.notEqual(result.status, 0, '清理失败不得报成功')
    for (const match of result.stdout.matchAll(/SCENE_BOOT \S+ pid=(\d+)/g)) {
      const pid = Number(match[1])
      try { process.kill(-pid, 'SIGKILL') } catch { /* already gone */ }
      try { process.kill(pid, 'SIGKILL') } catch { /* already gone */ }
    }
    console.log(`PASS cleanup-fail: boots=${boots.length} exit=${String(result.status)} lock retained`)
    rmSync(lock, { recursive: true, force: true })
    if (existsSync(`${lock}.takeover`)) rmSync(`${lock}.takeover`, { recursive: true, force: true })
  }

  // 信号：第一场 boot 后发 SIGTERM，不得再出现第二场 listener/boot。
  {
    writeFileSync(entry, sliced)
    const child = runEntry('signal')
    const io = collect(child)
    await waitFor('第一场 SCENE_BOOT', () => io.text().stdout.includes('SCENE_BOOT '), 10_000)
    assert.ok(child.pid !== undefined)
    process.kill(child.pid, 'SIGTERM')
    const result = await Promise.race([
      io.done,
      pause(20_000).then(() => { throw new Error(`signal 超时\n${io.text().stdout}\n${io.text().stderr}`) }),
    ])
    const boots = result.stdout.match(/SCENE_BOOT /g) ?? []
    assert.equal(boots.length, 1, `SIGTERM 后仍启动了后续场景\n${result.stdout}\n${result.stderr}`)
    assert.match(result.stderr, /收到 SIGTERM/)
    assert.notEqual(result.status, 0)
    assert.equal(existsSync(lock), false, '信号路径确认静默后应释放运行锁')
    for (const match of result.stdout.matchAll(/SCENE_BOOT \S+ pid=(\d+)/g)) {
      assert.equal(gone(Number(match[1])), true, `SIGTERM 后假子进程仍存活: ${match[1]}`)
    }
    console.log(`PASS signal: boots=${boots.length} exit=${String(result.status)}`)
  }

  passed = true
} finally {
  if (passed) rmSync(temp, { recursive: true, force: true })
  else console.error(`snapshot-replay-halt: retained isolated fixture ${temp}`)
}
