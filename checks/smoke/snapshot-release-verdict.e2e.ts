#!/usr/bin/env node
// 真实入口终态切片：隔离副本跳过回放循环，不声称执行了实际回放或浏览器。
// 负控：把汇总前释放换成 exit handler 内释放；注入 EIO 后仍输出 ALL PASS，断言必须失败。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { scrubbedEnv } from '../lib/shared/env.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const temp = realpathSync(mkdtempSync(join(tmpdir(), 'snapshot-release-verdict-')))
const repo = join(temp, 'repo')
const home = join(temp, 'home')
const profile = join(home, 'profiles', 'deep-research')
const lock = join(repo, 'runtime', 'smoke-workspace', 'snapshot-replay.lock')
let passed = false
try {
  mkdirSync(join(repo, 'checks', 'smoke'), { recursive: true })
  mkdirSync(dirname(lock), { recursive: true })
  mkdirSync(join(profile, 'node_modules'), { recursive: true })
  for (const relative of ['checks/lib', 'snapshots', 'packages', 'vendor', 'node_modules']) {
    symlinkSync(join(root, relative), join(repo, relative), 'dir')
  }
  writeFileSync(join(profile, 'package.json'), JSON.stringify({ dependencies: { 'dsh-deep-research-pack': '*' } }))
  symlinkSync(join(root, 'packages/deep-research-pack'), join(profile, 'node_modules/dsh-deep-research-pack'), 'dir')
  const source = readFileSync(join(root, 'checks/smoke/snapshot-replay.entry.ts'), 'utf8')
  const loop = 'for (const { face, scene } of SCENES) {'
  assert.ok(source.includes(loop), '入口场景循环形状变化，拒绝空跑')
  const priorityCheck = process.argv.includes('--check-priority')
  let sliced = priorityCheck ? source : source.replace(loop, 'for (const { face, scene } of SCENES.filter(() => false)) {')
  // 本切片不启动服务；隔离副本中跳过选口与 lsof，避免占用或探测用户端口。
  const portSelection = 'let PORT = EXPLICIT_PORT === null ? await pickFreePort() : EXPLICIT_PORT'
  assert.ok(sliced.includes(portSelection), '入口选口形状变化')
  sliced = sliced.replace(portSelection, 'let PORT = EXPLICIT_PORT ?? 1')
  const portCheck = "// 端口预检（verdict 契约：未跑 = exit 2）"
  const lockCheck = '// 运行锁（共享 DSH_HOME / research-workspace'
  const portStart = sliced.indexOf(portCheck)
  const portEnd = sliced.indexOf(lockCheck, portStart)
  assert.ok(portStart >= 0 && portEnd > portStart, '入口端口预检形状变化')
  sliced = sliced.slice(0, portStart) + sliced.slice(portEnd)
  if (process.argv.includes('--negative-old-finalization')) {
    const start = sliced.indexOf('let lockReleaseResult: boolean | null = null')
    const end = sliced.indexOf('// 隔离 DSH_HOME：', start)
    const finalization = "const initialExitCode = failures.length > 0 ? 1 : prerequisiteMissing ? 2 : 0\nconst released = releaseReplayLock()\nconst exitCode = exitCodeAfterLockRelease(initialExitCode, released)\nif (!released) failures.push('运行锁未能释放')\n"
    assert.ok(start >= 0 && end > start && sliced.includes(finalization), '负控目标形状变化')
    sliced = `${sliced.slice(0, start)}process.on('exit', (code) => {\n  try { rmSync(REPLAY_HOME, { recursive: true, force: true }) } catch {}\n  const released = reportRunLockRelease(LOCK_DIR, message => { console.error(\`snapshot-replay.entry: \${message}\`) })\n  process.exitCode = exitCodeAfterLockRelease(code, released)\n});\n${sliced.slice(end)}`
      .replace(finalization, '')
      .replace('process.exit(exitCode)', 'process.exit(failures.length > 0 ? 1 : prerequisiteMissing ? 2 : 0)')
  }
  const preload = join(temp, 'fault.mjs')
  writeFileSync(preload, [
    "import fs from 'node:fs'",
    "import { syncBuiltinESMExports } from 'node:module'",
    'const original = fs.rmSync',
    "fs.rmSync = function(p, ...args) { if (String(p) === process.env.CHECK_LOCK) { process.stderr.write('INJECTED_RELEASE_EIO\\n'); throw Object.assign(new Error('injected release EIO'), {code:'EIO'}) } return original.call(this,p,...args) }",
    'syncBuiltinESMExports()',
  ].join('\n'))
  const entry = join(repo, 'checks/smoke/snapshot-replay.entry.ts')
  if (priorityCheck) {
    const fixture = "  const fixtureLines = parseLines(readFileSync(FIXTURE, 'utf8'))"
    const restore = 'try { expectedEvents = restoreEvents(fixtureLines, sc.pins) }'
    assert.ok(sliced.includes(fixture) && sliced.includes(restore), '场景处理形状变化')
    for (const previousFailure of [true, false]) {
      let calls = sliced.replace(loop, `let priorityCase = 0\n${loop}`)
      calls = calls.replace(fixture, `${fixture}\n  priorityCase += 1\n  if (priorityCase === 1) { ${previousFailure ? "failures.push('INJECTED_PRIOR_FAILURE');" : ''} console.log('INJECTED_FIRST_SCENE'); continue }`)
      calls = calls.replace(restore, "try { throw new Error('INJECTED_RESTORE_FAILURE') }")
      writeFileSync(entry, calls)
      const result = spawnSync(process.execPath, [entry, '--read-only', '--layers', 'a', '--face', 'research-face'], {
        cwd: repo, env: scrubbedEnv({ HOME: temp, DSH_HOME: home }), encoding: 'utf8', timeout: 45_000,
      })
      assert.match(result.stdout, /INJECTED_FIRST_SCENE/)
      assert.match(result.stderr, /INJECTED_RESTORE_FAILURE/)
      assert.equal(result.status, previousFailure ? 1 : 2, `prior=${previousFailure}: ${result.stdout}\n${result.stderr}`)
      console.log(`PASS priority priorFailure=${previousFailure}: exit ${result.status}`)
    }
    passed = true
  } else {
  const variants = [
    { name: 'normal-fault', initial: 'ok', inject: true, status: 1 },
    { name: 'normal-control', initial: 'ok', inject: false, status: 0 },
    { name: 'failure-fault', initial: 'failure', inject: true, status: 1 },
    { name: 'not-run-fault', initial: 'not-run', inject: true, status: 2 },
  ] as const
  for (const variant of variants) {
    for (const target of [lock, `${lock}.takeover`]) if (existsSync(target)) rmSync(target, { recursive: true, force: true })
    let text = sliced
    if (variant.initial === 'failure') {
      assert.ok(text.includes('const failures: string[] = []'))
      text = text.replace('const failures: string[] = []', "const failures: string[] = ['injected baseline failure']")
    } else if (variant.initial === 'not-run') {
      assert.ok(text.includes('let prerequisiteMissing = false'))
      text = text.replace('let prerequisiteMissing = false', 'let prerequisiteMissing = true')
    }
    writeFileSync(entry, text)
    const result = spawnSync(process.execPath, [
      ...(variant.inject ? ['--import', pathToFileURL(preload).href] : []),
      entry, '--read-only', '--layers', 'a', '--face', 'research-face',
    ], { cwd: repo, env: scrubbedEnv({ HOME: temp, DSH_HOME: home, CHECK_LOCK: lock }), encoding: 'utf8', timeout: 45_000 })
    assert.equal(result.status, variant.status, `${variant.name}: ${result.stdout}\n${result.stderr}`)
    if (variant.inject) {
      assert.match(result.stderr, /INJECTED_RELEASE_EIO/, `${variant.name}: fault was not injected`)
      assert.match(result.stderr, /运行锁释放异常/)
      assert.doesNotMatch(result.stdout, /ALL PASS/)
    } else {
      assert.match(result.stdout, /ALL PASS/)
      assert.doesNotMatch(result.stderr, /INJECTED_RELEASE_EIO/)
    }
    console.log(`PASS ${variant.name}: exit ${result.status}`)
  }
  passed = true
  }
} finally {
  if (passed) rmSync(temp, { recursive: true, force: true })
  else console.error(`snapshot-release-verdict: retained isolated fixture ${temp}`)
}
