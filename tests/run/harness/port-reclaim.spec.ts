// port-reclaim 身份判定：只收割本仓 DSH web（BUG-104 / BUG-113）。
// 负例留证 2026-11-12：BUG-104 / BUG-113——修复前对任意 listener 或按仓库路径子串放行，会误杀仓内无关进程；
// 还原法 = isOwnListener 恒 true 或退回路径子串匹配 → 下方仓内无关 tail/server 例红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  decidePortListenerOwnership,
  isOwnListener,
  isOwnListenerFromLsof,
  isPsPermissionError,
  parseLsofPidHandles,
} from '../../../checks/lib/harness/port-reclaim-policy.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

test('BUG-104 / BUG-113 只认本仓 DSH web 命令行；仓内无关 listener 不杀', () => {
  const vendorBin = join(ROOT, 'vendor/dsh/apps/cli/src/bin.ts')
  assert.ok(existsSync(vendorBin), 'vendor CLI 入口存在，防命令行锚点漂移')
  const harnessSrc = readFileSync(join(ROOT, 'checks/lib/shared/web-harness.ts'), 'utf8')
  assert.ok(harnessSrc.includes("'--import', 'tsx/esm', bin, '--profile'"), 'web-harness 启动 argv 形状仍在位')
  assert.equal(isOwnListener(`node --import tsx/esm ${vendorBin} --profile deep-research -- --port 3103 --no-open`), true)
  assert.equal(isOwnListener(`/Users/me/.nvm/versions/node/v22.23.1/bin/node --import tsx/esm ${vendorBin} --profile data.entry -- --port 3141 --no-open`), true, 'process.execPath 绝对路径 node（nvm/volta/homebrew）必须被认作本仓 DSH 进程')
  assert.equal(isOwnListener('/Users/me/.nvm/versions/node/v22.23.1/bin/node /Users/me/ai_dsh_deep_research/checks/my-server.mjs'), false, '绝对路径 node 跑非 DSH 入口仍必须拒杀')
  assert.equal(isOwnListener('node /Users/me/ai_dsh_deep_research/packages/deep-research-pack/lib/client.js'), false)
  assert.equal(isOwnListener('python3 -m http.server 3103'), false)
  assert.equal(isOwnListener('tail -f /Users/me/ai_dsh_deep_research/runtime/x.log'), false)
  assert.equal(isOwnListener('node /Users/me/ai_dsh_deep_research/checks/my-server.mjs'), false)
  assert.equal(isOwnListener('dsh --profile deep-research web'), true)
  assert.equal(isOwnListener('node unrelated-service.js'), false)
  assert.equal(isOwnListener(''), false)
})

// 负例留证 2026-11-19：BUG-315 / BUG-316 / BUG-317——三个入口缺省必须取空闲端口（静态契约）。
test('入口端口缺省 = pickFreePort，不再有 3129/3103/3109 固定缺省（BUG-315 / BUG-316 / BUG-317）', () => {
  const files = ['checks/smoke/snapshot-replay.entry.ts', 'checks/smoke/client-load.entry.ts']
  for (const rel of files) {
    const text = readFileSync(join(ROOT, rel), 'utf8')
    assert.match(text, /pickFreePort/, `${rel} 必须用 pickFreePort`)
    assert.doesNotMatch(text, /'31(?:29|03|09)'/, `${rel} 不得再有固定端口缺省`)
  }
})

// 负例留证 2026-11-21：BUG-338——自动端口被抢占后必须有界重选；显式端口只试一次。
test('BUG-338：bootOnFreePort 有界重选；显式端口不重试；非占用错误立即抛', async () => {
  const { bootOnFreePort } = await import('../../../checks/lib/shared/boot-port.ts')
  const ports = [4101, 4102, 4103]
  const pick = async () => ports.shift() ?? null
  const retries = []
  const result = await bootOnFreePort({
    pick,
    attempts: 3,
    boot: async (port) => { if (port === 4101) throw new Error('listen EADDRINUSE: address already in use'); return `ok:${port}` },
    onRetry: info => retries.push(info),
  })
  assert.deepEqual(result, { port: 4102, value: 'ok:4102' })
  assert.equal(retries.length, 1)
  // 显式端口：不调用 pick，也不重试
  let picks = 0
  const explicit = await bootOnFreePort({ explicitPort: 4200, pick: async () => { picks += 1; return 1 }, boot: async port => `ok:${port}` })
  assert.deepEqual(explicit, { port: 4200, value: 'ok:4200' })
  assert.equal(picks, 0)
  // 非占用错误立即抛
  await assert.rejects(bootOnFreePort({ explicitPort: null, pick: async () => 4300, boot: async () => { throw new Error('boom') } }), /boom/)
  // 耗尽：抛最后一次
  await assert.rejects(bootOnFreePort({
    pick: (() => { const p = [4400, 4401]; return async () => p.shift() ?? null })(),
    attempts: 2,
    boot: async () => { throw new Error('listen EADDRINUSE') },
  }), /EADDRINUSE/)
})

// 静态契约：三个自动端口入口都必须经 bootOnFreePort（显式端口传 EXPLICIT_PORT，不重选）。
test('BUG-338：自动端口入口接线（client-load / snapshot-replay）', () => {
  for (const rel of ['checks/smoke/client-load.entry.ts', 'checks/smoke/snapshot-replay.entry.ts']) {
    const source = readFileSync(join(ROOT, rel), 'utf8')
    assert.match(source, /bootOnFreePort(?:<[^>]*>)?\(/, `${rel} 未接 bootOnFreePort`)
    assert.match(source, /explicitPort(?::\s*|\s*=\s*)EXPLICIT_PORT/, `${rel} 未区分显式端口`)
  }
})

test('EXP-058/060/061/062/067/070 harness 与入口边界守卫', () => {
  const cdpSrc = readFileSync(join(ROOT, 'checks/lib/shared/cdp-driver.ts'), 'utf8')
  assert.doesNotMatch(cdpSrc, /settle = async \(\) => \{\s*chrome\.kill\(\)/, 'cdp-driver settle 不得裸调 chrome.kill() 跳过整组 close()')
  assert.match(cdpSrc, /Number\.isInteger\(.*\)\s*&&\s*\w+\s*>\s*0/, 'DevToolsActivePort 读入 0/NaN 不得直接 break')
  assert.match(cdpSrc, /closeProcessAndProfile/, 'launchCdpBrowser 启动期异常必须清理 Chrome 进程组与 profileDir')

  const marketSrc = readFileSync(join(ROOT, 'tools/release/market.ts'), 'utf8')
  assert.match(marketSrc, /--help/, 'market.mjs 必须处理 --help 且拦截未知参数而不写盘')

  const releaseSrc = readFileSync(join(ROOT, 'checks/smoke/release.entry.ts'), 'utf8')
  assert.match(releaseSrc, /acquireRunLock|existsSync\(distTarball\)[\s\S]*acquireRunLock|rmSync\(lockDir/, 'release.entry tarball 缺失不得泄漏 lockDir')
  assert.match(releaseSrc, /acquireRunLock/, 'release.entry 应复用 acquireRunLock 防 SIGKILL 死锁')

  const cleanSrc = readFileSync(join(ROOT, 'tools/clean/runtime-clean.ts'), 'utf8')
  assert.match(cleanSrc, /raw\.trim\(\)\s*!==\s*''/, 'runtime-clean 必须拦截空 --older-than=""（防 Number("")=0 误删当期）')

  const handoffSrc = readFileSync(join(ROOT, 'tools/release/export-handoff.ts'), 'utf8')
  assert.match(handoffSrc, /readCliFlag/, 'export-handoff 必须接入 readCliFlag 支持 --out=dir 且不吞后续开关')
})

test('port-reclaim 沙箱 ps EPERM 回退：仅确认本仓 DSH 句柄 + 目标监听端口才放行，绝不误杀无关 PID', () => {
  const repoRoot = '/repo/ai_dsh_deep_research'
  const homeDir = '/repo/ai_dsh_deep_research/runtime/harness-home'

  assert.equal(isPsPermissionError({ ok: false, errorCode: 'EPERM', status: null, stderr: '' }), true)
  assert.equal(isPsPermissionError({ ok: false, errorCode: null, status: 1, stderr: 'ps: Operation not permitted\n' }), true)
  assert.equal(isPsPermissionError({ ok: false, errorCode: null, status: 1, stderr: '' }), false, '普通退出无权限报错不应误判 EPERM')

  const ownLsof = [
    'p1234',
    'cnode',
    'fcwd',
    `n${repoRoot}`,
    'f12',
    `n${repoRoot}/vendor/dsh/apps/cli/lib/bin.js`,
    'f13',
    'n127.0.0.1:3083',
    'TST=LISTEN',
  ].join('\n')
  const parsedOwn = parseLsofPidHandles(ownLsof)
  assert.deepEqual(parsedOwn.commands, ['node'])
  assert.deepEqual(parsedOwn.listensPorts, [3083])
  assert.equal(isOwnListenerFromLsof(parsedOwn, { port: 3083, repoRoot, homeDir }), true)
  assert.equal(isOwnListenerFromLsof(parsedOwn, { port: 3099, repoRoot, homeDir }), false, '监听端口不匹配不得回收')

  // 无关进程（例如同仓 cwd 下的测试进程/普通 node 服务）绝不误杀
  const unrelatedHandles = parseLsofPidHandles([
    'p5555',
    'cnode',
    'fcwd',
    `n${repoRoot}`,
    'f10',
    `n${repoRoot}/checks/my-unrelated-server.mjs`,
    'f11',
    'n127.0.0.1:3083',
    'TST=LISTEN',
  ].join('\n'))
  assert.equal(isOwnListenerFromLsof(unrelatedHandles, { port: 3083, repoRoot, homeDir }), false)

  // 伪装成 python 但读了某个 vendor 文本也拒杀
  const pythonHandles = parseLsofPidHandles([
    'p6666',
    'cpython3',
    'f3',
    `n${repoRoot}/vendor/dsh/README.md`,
    'f4',
    'n127.0.0.1:3083',
    'TST=LISTEN',
  ].join('\n'))
  assert.equal(isOwnListenerFromLsof(pythonHandles, { port: 3083, repoRoot, homeDir }), false)

  // 端到端纯决策树：ps EPERM + DSH 句柄 → lsof-fallback 放行
  assert.deepEqual(
    decidePortListenerOwnership({
      pid: 1234,
      port: 3083,
      psResult: { ok: false, status: 1, errorCode: null, stderr: 'Operation not permitted' },
      readLsofHandles: () => ({ ok: true, handles: parsedOwn }),
      repoRoot,
      homeDir,
    }),
    { action: 'reclaim', via: 'lsof-fallback' },
  )

  // ps EPERM + dsh-native- 安装副本句柄 → lsof-fallback 放行
  const nativeHandles = parseLsofPidHandles([
    'p2345',
    'cnode',
    'f9',
    `n${homeDir}/profiles/deep-research/node_modules/dsh-native-addon/index.node`,
    'f10',
    'n*:3083',
    'TST=LISTEN',
  ].join('\n'))
  assert.deepEqual(
    decidePortListenerOwnership({
      pid: 2345,
      port: 3083,
      psResult: { ok: false, status: null, errorCode: 'EPERM', stderr: '' },
      readLsofHandles: () => ({ ok: true, handles: nativeHandles }),
      repoRoot,
      homeDir,
    }),
    { action: 'reclaim', via: 'lsof-fallback' },
  )

  // ps EPERM + vendor/dsh/native/system.node 句柄 → lsof-fallback 放行
  const nativeAddonHandles = parseLsofPidHandles([
    'p2346',
    'cnode',
    'f9',
    `n${repoRoot}/vendor/dsh/native/system.node`,
    'f10',
    'n127.0.0.1:3083',
    'TST=LISTEN',
  ].join('\n'))
  assert.equal(isOwnListenerFromLsof(nativeAddonHandles, { port: 3083, repoRoot, homeDir }), true)

  // ps EPERM + 无关进程 → refuse
  const refused = decidePortListenerOwnership({
    pid: 5555,
    port: 3083,
    psResult: { ok: false, status: 1, errorCode: null, stderr: 'Operation not permitted' },
    readLsofHandles: () => ({ ok: true, handles: unrelatedHandles }),
    stillListening: () => true,
    repoRoot,
    homeDir,
  })
  assert.equal(refused.action, 'refuse')

  // ps 普通退出（进程已消逝）且不再监听 → gone
  assert.deepEqual(
    decidePortListenerOwnership({
      pid: 7777,
      port: 3083,
      psResult: { ok: false, status: 1, errorCode: null, stderr: '' },
      readLsofHandles: () => { throw new Error('非 EPERM 不得调用 lsof') },
      stillListening: () => false,
      repoRoot,
      homeDir,
    }),
    { action: 'gone' },
  )
})

test('端口探测与并发保护收敛：port-reclaim 不重复 createServer；入口接入 bootOnFreePort；隔离固定端口显式认领', () => {
  const reclaimSrc = readFileSync(join(ROOT, 'checks/lib/harness/port-reclaim.ts'), 'utf8')
  assert.equal((reclaimSrc.match(/\bcreateServer\b/g) ?? []).length, 1, 'port-reclaim 只能有 pickFreePort 一处 createServer 实现')

  for (const rel of [
    'checks/smoke/cockpit-locale.entry.ts',
    'checks/lib/harness/exploratory-overlay.ts',
    'tools/channel/demo-showcase.ts',
  ]) {
    const text = readFileSync(join(ROOT, rel), 'utf8')
    assert.match(text, /bootOnFreePort/, `${rel} 必须经 bootOnFreePort 兜住 TOCTOU 窗口`)
  }

  const demoSrc = readFileSync(join(ROOT, 'tools/channel/demo-showcase.ts'), 'utf8')
  assert.doesNotMatch(demoSrc, /function pickFreePort/, 'demo-showcase 不得维护本地 pickFreePort 副本')

  const isoSrc = readFileSync(join(ROOT, 'checks/smoke/workspace-isolation.entry.ts'), 'utf8')
  assert.match(isoSrc, /\bport:\s*3151\b/, 'workspace-isolation 端口 3151 必须走 port: 显式认领进 port-exclusive')
  assert.match(isoSrc, /\bport:\s*3152\b/, 'workspace-isolation 端口 3152 必须走 port: 显式认领进 port-exclusive')

  const runE2eCliSrc = readFileSync(join(ROOT, 'tools/channel/run-e2e.ts'), 'utf8')
  assert.doesNotMatch(runE2eCliSrc, /listenersOn\([^)]*\)\s*\?\?\s*\[\]/, 'run-e2e CLI 不得把 listenersOn 返回 null 按空数组 fail-open')
})

// 负例留证 2026-12-23：BUG-1084 — port-reclaim 必须绑定 repoRoot/homeDir 属主且拒杀无关 node/日用 ~/.dsh 与 pid <= 1。
test('BUG-1084 port-reclaim：isOwnListener/isOwnListenerFromLsof 拒杀跨仓/日用 DSH 与路径文本无关进程', () => {
  const repoRoot = '/repo/ai_dsh_deep_research'
  const homeDir = '/repo/ai_dsh_deep_research/runtime/harness-home'
  assert.equal(isOwnListener('node tool.mjs --doc vendor/dsh/apps/cli/src/bin.ts'), false, '命令行参数提及 vendor 路径的无关脚本不得误杀')
  assert.equal(
    isOwnListener('node --import tsx/esm /other/repo/vendor/dsh/apps/cli/src/bin.ts --profile deep-research', { repoRoot, homeDir }),
    false,
    '其他仓库的 DSH 进程不得被误杀',
  )
  assert.equal(
    isOwnListener('dsh web --profile daily', { repoRoot, homeDir }),
    false,
    '未绑定隔离 homeDir 的 dsh web 不得被误杀',
  )
  const foreignLsof = parseLsofPidHandles([
    'p9999',
    'cnode',
    'f12',
    'n/other/repo/vendor/dsh/apps/cli/lib/bin.js',
    'f13',
    'n127.0.0.1:3083',
    'TST=LISTEN',
  ].join('\n'))
  assert.equal(isOwnListenerFromLsof(foreignLsof, { port: 3083, repoRoot, homeDir }), false, 'lsof 回退亦须匹配 repoRoot/homeDir')
  const reclaimSrc = readFileSync(join(ROOT, 'checks/lib/harness/port-reclaim.ts'), 'utf8')
  assert.match(reclaimSrc, /!Number\.is(?:Safe)?Integer\(\w+\)\s*\|\|\s*\w+\s*<=\s*1/, 'process.kill 前必须校验 pid 为安全整数且 > 1')
})

// 负例留证 2026-12-23：BUG-1085 — export-handoff FORBIDDEN_ENTRY_PATTERNS 必须拦截 research-workspace 直子目录 drt_* 与 sessions。
test('BUG-1085 export-handoff：FORBIDDEN_ENTRY_PATTERNS 拦截 research-workspace/drt_* 与 sessions', () => {
  // 通过源码提取构造正则而非 import export-handoff CLI（后者含 node:child_process，守 layering ③）。
  const src = readFileSync(join(ROOT, 'tools/release/export-handoff.ts'), 'utf8')
  const archiveDirMatch = /const ARCHIVE_DIR = '([^']+)'/.exec(src)
  assert.ok(archiveDirMatch, '必须能定位 export-handoff.ts 的 ARCHIVE_DIR 常量')
  const archivePrefix = `${archiveDirMatch[1]}/`
  const rwRegexMatch = /new RegExp\(`[^`]*(research-workspace\/[^`]*)`\)/.exec(src)
  assert.ok(rwRegexMatch, '必须能定位 export-handoff.ts 中 research-workspace 的 FORBIDDEN_ENTRY_PATTERNS 正则')
  const escapedPrefix = archivePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const rwPattern = new RegExp(`^${escapedPrefix}${rwRegexMatch[1]}`)
  assert.equal(
    rwPattern.test('ai_dsh_deep_research/research-workspace/drt_secret/final.md'),
    true,
    '直子目录 research-workspace/drt_secret/final.md 必须被禁入',
  )
  assert.equal(
    rwPattern.test('ai_dsh_deep_research/research-workspace/sessions/s1.jsonl'),
    true,
    '直子目录 research-workspace/sessions/s1.jsonl 必须被禁入',
  )
  assert.equal(
    rwPattern.test('ai_dsh_deep_research/research-workspace/nested/drt_secret/final.md'),
    true,
    '嵌套子目录 research-workspace/nested/drt_secret/final.md 必须被禁入',
  )
  assert.equal(
    rwPattern.test('ai_dsh_deep_research/research-workspace/method-library.md'),
    false,
    '非运行产物 research-workspace/method-library.md 不得误拦',
  )
})

// 负例留证 2026-12-23：BUG-1195 / BUG-1200 — lsof status=1 stderr 校验与收尾不可读拒判已释放。
test('BUG-1195: port-reclaim and run-driver check lsof stderr on status 1', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  assert.match(readFileSync(join(root, 'checks/lib/harness/port-reclaim.ts'), 'utf8'), /stderr/)
  assert.match(readFileSync(join(root, 'tools/channel/run-driver.ts'), 'utf8'), /stderr/)
})

test('BUG-1200: final lsof-unreadable result is not reported as port released', async () => {
  const { reclaimPortFinalProblem } = await import('../../../checks/lib/harness/port-reclaim-policy.ts')
  assert.ok(reclaimPortFinalProblem(1234, null)?.includes('无法确认已释放'))
  assert.equal(reclaimPortFinalProblem(1234, []), null)
  assert.ok(reclaimPortFinalProblem(1234, ['42'])?.includes('残留 pid 42'))
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  assert.ok(readFileSync(join(root, 'checks/lib/harness/port-reclaim.ts'), 'utf8').includes('reclaimPortFinalProblem(port, listenersOn(port))'))
})
