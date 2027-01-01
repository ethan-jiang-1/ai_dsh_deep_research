#!/usr/bin/env node
// lifecycle.entry — L2：发布物 → 安装 → 组合 → 显示面 → 数据面零写入/防泄漏 → 卸载保留 的整条生命周期。
//
// 与 release.entry 的分工：本条证**发布面、显示面与 T5 数据面真 IO**（已吸收原 data.entry）：
//   ① `_dist/market.json` 过 DSH 自己的 `parseMarketIndex`，且版本/兼容范围与包清单一致
//   ② tarball 带 locale/icon、不带 sourcemap（DSH 包约定）
//   ③ 干净 profile 装 tarball → dump 出本包 10 个 entry id、无 `entry "…" not found`
//   ④ 真启动打印 token URL、无 `did not activate` / `ERR_MODULE_NOT_FOUND`
//   ⑤ 运行期用 `readPluginMeta` 读四个 specifier：中英标题/描述/图标真的解析得出来 + T5 包目录零写入与假 token 零泄漏
//   ⑥ `dsh plugin remove` 后 roster 回到 base + web-app，且工作区用户文件完整保留
//
// 干净室默认（BUG-235）：vendor 钉版 dsh（不经 PATH/全局安装），`dsh --version ∈ engines.dsh`；
// 显式 `--global-dsh` 才用 PATH 上的全局 dsh（会失去版本合同保证，只作对照）。
// 前置：`_dist` 里同时有本版本 tarball 与 market.json（先跑
// `node tools/release/export-dist.ts`）。缺任一 = exit 2（未跑 ≠ 通过）；断言失败 = exit 1。
// 用法：node checks/smoke/lifecycle.entry.ts
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseMarketIndex } from '@deepseek-ai/dsh-plugin-market-index'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { authenticate } from '../lib/shared/web-harness.ts'
import { readLatestStartupLogTail } from '../lib/analyze/live-incident-core.ts'
import { artifactFreshness, packInputRoots, packagedInputEntries } from '../lib/shared/artifact-freshness.ts'
import { engineIssues, moduleLeakOf, pinnedDshBin } from '../lib/harness/clean-room.ts'
import { peerNamesOf } from '../lib/harness/clean-room-policy.ts'
import { insertedRowIdsOf, packSpecifiersOf } from '../lib/repo/shipped-surface.ts'
import { isRecord } from '../lib/shared/unknown-readers.ts'
import { createSmokeChecks } from '../lib/harness/smoke-checks.ts'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const PROFILE = 'lifecycle'
/** 生命周期面读取的 package.json 字段（其余字段不参与判据）。 */
interface LifecycleManifest {
  version: string
  engines?: { dsh?: string }
  dsh?: { bundle?: { patch?: readonly string[] } }
  peerDependencies?: Readonly<Record<string, string>>
}

/** 字符串数组判定（非数组/含非字符串元素 → false）。 */
function isStringArray(value: unknown): value is readonly string[] {
  if (!Array.isArray(value)) return false
  const rows: readonly unknown[] = value
  return rows.every(row => typeof row === 'string')
}

/** `JSON.parse(package.json)` → 生命周期面；形态不符 → null（调用方 NOT-RUN，fail-loud）。 */
function lifecycleManifestOf(value: unknown): LifecycleManifest | null {
  if (!isRecord(value)) return null
  const version: unknown = value.version
  if (typeof version !== 'string') return null
  const manifest: LifecycleManifest = { version }
  const engines: unknown = value.engines
  if (engines !== undefined) {
    if (!isRecord(engines)) return null
    const dshVersion: unknown = engines.dsh
    if (dshVersion !== undefined && typeof dshVersion !== 'string') return null
    manifest.engines = dshVersion === undefined ? {} : { dsh: dshVersion }
  }
  const dshSection: unknown = value.dsh
  if (dshSection !== undefined) {
    if (!isRecord(dshSection)) return null
    const bundle: unknown = dshSection.bundle
    if (bundle !== undefined) {
      if (!isRecord(bundle)) return null
      const patch: unknown = bundle.patch
      if (patch === undefined) manifest.dsh = { bundle: {} }
      else if (isStringArray(patch)) manifest.dsh = { bundle: { patch } }
      else return null
    }
  }
  const peerDependencies: unknown = value.peerDependencies
  if (peerDependencies !== undefined) {
    if (!isRecord(peerDependencies)) return null
    const peers: Record<string, string> = {}
    for (const key of Object.keys(peerDependencies)) {
      const peerVersion: unknown = peerDependencies[key]
      if (typeof peerVersion !== 'string') return null
      peers[key] = peerVersion
    }
    manifest.peerDependencies = peers
  }
  return manifest
}

const pkgJson: unknown = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
const pkg = lifecycleManifestOf(pkgJson)
if (pkg === null) { console.error('lifecycle.entry: package.json 形态不符（version / engines.dsh / dsh.bundle.patch / peerDependencies）'); process.exit(2) }
const PACK_YAMLS = (pkg.dsh?.bundle?.patch ?? []).map((rel: string) => readFileSync(join(PACK, rel), 'utf8'))
const EXPECTED_SPECS = packSpecifiersOf(PACK_YAMLS)
const EXPECTED_ROWS = insertedRowIdsOf(PACK_YAMLS)
const globalDsh = process.argv.includes('--global-dsh')
const dsh = process.env.DSH_BIN ?? (globalDsh ? 'dsh' : pinnedDshBin(ROOT))
if (dsh === null) { console.error('lifecycle.entry: NOT-RUN — vendor 钉版 dsh 缺席（vendor/dsh 未初始化）；或用 --global-dsh / DSH_BIN 显式指定'); process.exit(2) }
if (!globalDsh && !process.env.DSH_BIN) requireVendorArtifacts(ROOT)
const { check, finish } = createSmokeChecks({ label: 'lifecycle.entry', order: 'name-first' })
const notRun = (reason: string): never => { console.error(`lifecycle.entry: NOT-RUN — ${reason}`); process.exit(2) }
const tail = (r: { stdout?: string | null; stderr?: string | null }): string => `${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-6).join('\n')

/** 记录字段（非对象/字段缺席 → undefined）。非 shared fieldOf：数组也按对象读、用 `key in` 判存在，shared 版排除数组。 */
const fieldOf = (value: unknown, key: string): unknown =>
  value !== null && typeof value === 'object' && key in value ? Reflect.get(value, key) : undefined

/** 读 JSON 文件并收窄为记录（探针/清单 JSON；顶层非对象 = 本件 bug，fail-loud）。 */
function readJsonRecord(path: string): Record<string, unknown> {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isRecord(value)) throw new TypeError(`lifecycle.entry: ${path} 顶层不是 JSON 对象`)
  return value
}

/** profile 清单的 bundle 名清单（`dsh.profile.bundles`；非字符串条目跳过）。 */
function bundleNamesOf(manifest: unknown): string[] {
  const bundles: unknown = fieldOf(fieldOf(fieldOf(manifest, 'dsh'), 'profile'), 'bundles')
  if (!Array.isArray(bundles)) return []
  const rows: readonly unknown[] = bundles
  return rows.filter((row): row is string => typeof row === 'string')
}

/** 探针 apply 观察记录（应用期 calls + 返回的 disposer 数）。 */
interface ApplyObservation {
  calls: readonly string[]
  disposers: number
}

/** 观察记录守卫（calls 全字符串 + disposers 数字）。 */
function isApplyObservation(value: unknown): value is ApplyObservation {
  if (!isRecord(value)) return false
  const calls: unknown = value.calls
  const disposers: unknown = value.disposers
  if (!Array.isArray(calls)) return false
  if (typeof disposers !== 'number' || !Number.isFinite(disposers)) return false
  const rows: readonly unknown[] = calls
  return rows.every(row => typeof row === 'string')
}

/** 显示面 meta 的本地化场内字段（readPluginMeta 返回形状；章节/字段缺席 → undefined）。 */
const localizedOf = (meta: unknown, section: string): unknown => fieldOf(fieldOf(meta, section), 'zh')

const version = spawnSync(dsh, ['--version'], { encoding: 'utf8' })
if (version.status !== 0) notRun(`找不到 dsh（${dsh}）；用 DSH_BIN 指定`)
// 干净室版本合同：跑的是不是 engines.dsh 范围内的宿主。
const engineProblem = engineIssues(ROOT, dsh, pkg, { cwd: ROOT })
if (engineProblem.length > 0) notRun(engineProblem.join('；'))
const tarball = process.env.PACK_TARBALL ?? join(ROOT, '_dist', `dsh-deep-research-pack-${pkg.version}.tgz`)
const marketFile = join(ROOT, '_dist', 'market.json')
if (!existsSync(tarball)) notRun(`tarball 缺席：${tarball}（先 node tools/release/export-dist.ts）`)
if (!existsSync(marketFile)) notRun('_dist/market.json 缺席（先 node tools/release/export-dist.ts）')
// 产物新鲜度（BUG-174）：旧 tarball 装上也能 ALL PASS，断言对象就不是当前 HEAD。CI 先
// export-dist，天然新鲜；本地/显式 PACK_TARBALL 用 --allow-stale 覆盖并打印理由。
const allowStale = process.argv.includes('--allow-stale') || process.env.LIFECYCLE_ALLOW_STALE === '1'
if (allowStale) {
  console.log('lifecycle.entry: --allow-stale——跳过 tarball 新鲜度检查（显式旧产物覆盖）')
} else {
  const listing = spawnSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
  const tarballEntries = listing.stdout.split('\n')
    .filter(entry => entry.startsWith('package/') && !entry.endsWith('/'))
  const freshness = artifactFreshness(tarball, packInputRoots(PACK), {
    manifestPath: join(ROOT, '_dist', 'build-manifest.json'),
    artifactEntries: tarballEntries,
    sourceEntries: packagedInputEntries(PACK),
  })
  if (!freshness.fresh) {
    const detail = freshness.mode === 'mtime-only'
      ? `早于 ${freshness.newest === null ? '—' : relative(ROOT, freshness.newest.path)}`
      : freshness.reason
    notRun(`tarball 不是由当前 pack 生成（${freshness.mode}：${detail}）——先 node tools/release/export-dist.ts（显式旧产物用 --allow-stale / LIFECYCLE_ALLOW_STALE=1）`)
  }
}

// ① 市场索引：真校验器 + staged（npm 未发布，不得出现可安装条目）。
const parsed = (() => {
  try { return parseMarketIndex(JSON.parse(readFileSync(marketFile, 'utf8')), 'https://example.invalid/market.json') }
  catch (error) { check('① parseMarketIndex 通过', false, String(error)); return undefined }
})()
if (parsed !== undefined) {
  check('① parseMarketIndex 通过', true)
  check('① staged 索引无安装条目', parsed.plugins.length === 0, `plugins=${parsed.plugins.length}；npm 未发布时不得列 source=npm 条目`)
  const descEn = typeof parsed.description === 'object' ? parsed.description.en : ''
  check('① staged 文案在场', /staged/i.test(descEn), descEn)
}

// ② tarball 形状：locale/icon 在，sourcemap 不在（内容判据由 export-dist 与 pack-manifest 前置保证）。
const listing = spawnSync('tar', ['-tzf', tarball], { encoding: 'utf8' })
const entries = listing.stdout.split('\n').filter(Boolean)
check('② tarball 可列出', listing.status === 0 && entries.length > 0, listing.stderr.slice(0, 400))
check('② tarball 带 locale + icon', ['package/locale/en.json', 'package/locale/zh.json', 'package/icon.svg'].every(e => entries.includes(e)),
  entries.filter(e => /locale|icon/.test(e)).join(', '))
check('② tarball 无 sourcemap', entries.every(e => !e.endsWith('.js.map')), entries.filter(e => e.endsWith('.map')).slice(0, 3).join(', '))

const home = mkdtempSync(join(tmpdir(), 'dsh-lifecycle-'))
const probeDir = mkdtempSync(join(tmpdir(), 'dsh-lifecycle-probe-'))
const probeOut = join(probeDir, 'out.json')
const probeWorkspace = join(probeDir, 'workspace')
const userLibFile = join(probeWorkspace, 'method-library.md')
const FAKE_KEY = 'sk-lifecycle-FAKE-DO-NOT-USE-7f3c9a'
mkdirSync(probeWorkspace, { recursive: true })
writeFileSync(userLibFile, '# lifecycle user library\n')
const env = scrubbedEnv({ DSH_HOME: home, LIFECYCLE_PROBE_OUT: probeOut, LIFECYCLE_PROBE_BASE: join(home, 'profiles', PROFILE, 'package.json'), LIFECYCLE_PROBE_WORKSPACE: probeWorkspace })
const run = (args: string[], timeout = 180_000) => spawnSync(dsh, args, { encoding: 'utf8', env, cwd: ROOT, timeout })

const sha256 = (data: string | Uint8Array): string => createHash('sha256').update(data).digest('hex')
function treeHash(dir: string): string {
  const rows: string[] = []
  const walk = (cur: string): void => {
    for (const ent of readdirSync(cur, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(cur, ent.name)
      if (ent.isDirectory()) walk(full)
      else if (ent.isFile()) rows.push(`${relative(dir, full)}\0${sha256(readFileSync(full))}`)
    }
  }
  walk(dir)
  return sha256(rows.join('\n'))
}
function findKeyLeaks(dir: string, needle: string): string[] {
  const hits: string[] = []
  const walk = (cur: string): void => {
    for (const ent of readdirSync(cur, { withFileTypes: true })) {
      const full = join(cur, ent.name)
      if (ent.isDirectory()) { if (ent.name !== 'node_modules' && ent.name !== '.git') walk(full) }
      else if (ent.isFile() && statSync(full).size < 2_000_000) {
        try {
          const text = readFileSync(full, 'utf8')
          if (!text.includes('\0') && text.includes(needle)) hits.push(relative(dir, full))
        } catch { /* ignore unreadable */ }
      }
    }
  }
  walk(dir)
  return hits
}

// 探针包：只读 —— 在 apply 里调 DSH 的 readPluginMeta 读四个 specifier 的显示面，结果落文件。
function writeProbe() {
  writeFileSync(join(probeDir, 'package.json'), `${JSON.stringify({
    name: '@tmp/lifecycle-meta-probe',
    version: '0.0.1',
    private: true,
    type: 'module',
    exports: { '.': './index.js' },
    dsh: { bundle: { patch: './cordis.patch.yml' } },
    files: ['cordis.patch.yml', 'index.js'],
  }, null, 2)}\n`)
  writeFileSync(join(probeDir, 'cordis.patch.yml'), "- insert:\n    - id: lifecycle-meta-probe\n      name: '@tmp/lifecycle-meta-probe'\n")
  writeFileSync(join(probeDir, 'index.js'), `import { writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
export const name = 'lifecycle-meta-probe'
export async function apply() {
  const out = { results: {} }
  try {
    const { createRequire } = await import('node:module')
    const requireFromProfile = createRequire(process.env.LIFECYCLE_PROBE_BASE)
    const appBoot = await import(pathToFileURL(requireFromProfile.resolve('@deepseek-ai/dsh-app-boot')).href)
    const base = pathToFileURL(process.env.LIFECYCLE_PROBE_BASE).href
    for (const spec of ${JSON.stringify(EXPECTED_SPECS)}) {
      try { out.results[spec] = appBoot.readPluginMeta(spec, base) } catch (error) { out.results[spec] = { error: String(error) } }
    }
    try {
      const contentEntry = requireFromProfile.resolve('dsh-deep-research-pack/content')
      const content = await import(pathToFileURL(contentEntry).href)
      const calls = []
      const disposers = []
      let probeWorkspacePath = ''
      const fakeCtx = {
        effect(fn) { calls.push('effect'); const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose },
        logger: { warn() {}, info() {} },
        systemPrompt: {
          variable(name) { calls.push('variable:' + name); return () => {} },
          context(input) { calls.push('context:' + input.name); return () => {} },
        },
        get(name) { return name === 'systemPrompt' ? fakeCtx.systemPrompt : undefined },
      }
      const packRoot = dirname(dirname(contentEntry))
      content.apply(fakeCtx, { packRoot, manual: '# installed effect probe' })
      const disposerCount = disposers.length
      for (const dispose of disposers) dispose()
      out.effect = { calls, disposers: disposerCount }
    } catch (error) { out.effect = { error: String(error) } }
    try {
      const startupEntry = requireFromProfile.resolve('dsh-deep-research-pack/startup')
      const startup = await import(pathToFileURL(startupEntry).href)
      const calls = []
      const disposers = []
      let probeWorkspacePath = ''
      const logs = []
      const debug = {
        workspace: process.env.DEEP_RESEARCH_WORKSPACE ?? null,
        probeWorkspace: process.env.LIFECYCLE_PROBE_WORKSPACE ?? null,
        dshHome: process.env.DSH_HOME ?? null,
      }
      const fakeCtx = {
        effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose },
        logger: { info(message) { logs.push('info:' + message) }, warn(message) { logs.push('warn:' + message) } },
        workspaceRegistry: {
          create: async (path) => {
            probeWorkspacePath = path
            calls.push('workspace:' + path)
            return { id: 'probe', defaultEnvironmentId: 'env-probe' }
          },
          get: () => undefined,
          environments: { mainDirectory: () => probeWorkspacePath },
        },
        get(name) {
          if (name === 'workspaceRegistry') return fakeCtx.workspaceRegistry
          return name === 'sessionController' ? { create: async () => { calls.push('session'); return { sessionId: 'probe' } } } : undefined
        },
      }
      process.env.DEEP_RESEARCH_WORKSPACE = process.env.LIFECYCLE_PROBE_WORKSPACE
      startup.apply(fakeCtx)
      for (let i = 0; i < 40 && calls.length < 2; i += 1) await new Promise((resolve) => setTimeout(resolve, 50))
      for (const dispose of disposers) dispose()
      out.startup = { calls, disposers: disposers.length, debug, logs }
    } catch (error) { out.startup = { error: String(error) } }
    try {
      const defaultsEntry = requireFromProfile.resolve('dsh-deep-research-pack/defaults')
      const defaults = await import(pathToFileURL(defaultsEntry).href)
      const calls = []
      const disposers = []
      const fakeCtx = {
        effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose },
        logger: { info() {}, warn() {} },
        systemPrompt: {
          context(input) {
            calls.push('context:' + input.name)
            if (typeof input.text === 'function') {
              try { input.text({ agent: { session: { header: { cwd: process.env.LIFECYCLE_PROBE_WORKSPACE } } } }) } catch { /* 空库/坏文件由 warnOnce 承担 */ }
            }
            return () => {}
          },
        },
        inject(names, callback) {
          calls.push('inject:' + names.join(','))
          callback({
            commands: { register(definition) { calls.push('command:' + definition.name); return () => {} } },
            effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose },
          })
        },
        get(name) { return name === 'systemPrompt' ? fakeCtx.systemPrompt : undefined },
      }
      defaults.apply(fakeCtx)
      out.defaults = { calls, disposers: disposers.length }
    } catch (error) { out.defaults = { error: String(error) } }
    try {
      const guardsEntry = requireFromProfile.resolve('dsh-deep-research-pack/guards')
      const guards = await import(pathToFileURL(guardsEntry).href)
      const calls = []
      const disposers = []
      const fakeCtx = {
        effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose },
        logger: { info() {}, warn() {} },
        tools: { guard(fn) { calls.push('guard:' + typeof fn); return () => {} } },
        on(ev, fn) { calls.push('on:' + String(ev) + ':' + typeof fn); return () => {} },
        get(name) { return name === 'tools' ? fakeCtx.tools : undefined },
      }
      guards.apply(fakeCtx)
      for (const dispose of disposers) dispose()
      out.guards = { calls, disposers: disposers.length }
    } catch (error) { out.guards = { error: String(error) } }
  } catch (error) { out.fatal = String(error) }
  writeFileSync(process.env.LIFECYCLE_PROBE_OUT, JSON.stringify(out, null, 2))
}
`)
}

try {
  const init = run(['--profile', PROFILE, '--from-default-profile', 'web', '--dump-default-config'])
  check('③ profile 初始化（web 模板）', init.status === 0, tail(init))

  writeProbe()
  const addPack = run(['plugin', '--profile', PROFILE, 'add', `file:${tarball}`])
  // 干净室：模块解析不得从 home 走到仓根 node_modules（那会把缺失 peer 补齐 = 假绿）。
  const leaks = moduleLeakOf({ home, profile: PROFILE, root: ROOT, names: peerNamesOf(pkg) })
  check('②b 模块解析不经过仓根 node_modules', leaks.length === 0, leaks.join('；'))
  check('③ 装 tarball', addPack.status === 0, tail(addPack))
  const addProbe = run(['plugin', '--profile', PROFILE, 'add', probeDir])
  check('③ 装显示面探针', addProbe.status === 0, tail(addProbe))

  const dump = run(['--profile', PROFILE, '--dump-config'])
  const dumpText = dump.stdout
  // 本包自己的行由随包 YAML 单一正本派生；`ui-agent-team` 归 dsh-web-app 原生内置。
  const ours = EXPECTED_ROWS
  const missing = ours.filter(id => !dumpText.includes(id))
  check(`③ dump 有本包 ${ours.length} 行`, missing.length === 0, `缺：${missing.join(', ')}`)
  check('③ 0.3.0 单包即含原生 ui-agent-team（归 dsh-web-app 内置）', dumpText.includes('ui-agent-team'), '0.3.0 web-app 组合缺少原生 ui-agent-team 行')
  check('③ dump 无 entry not found', !/patch: entry ".*" not found/.test(`${dumpText}${dump.stderr}`), tail(dump))

  const installedPack = join(home, 'profiles', PROFILE, 'node_modules', 'dsh-deep-research-pack')
  const treeBefore = treeHash(installedPack)
  const webEnv = { ...env, DEEPSEEK_API_KEY: FAKE_KEY, DEEP_RESEARCH_WORKSPACE: probeWorkspace }
  const child = spawn(dsh, ['--profile', PROFILE, '--no-open', '--port', '0'], { env: webEnv, cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  try {
    // setEncoding：管道 chunk 可落在多字节字符中间，不先解码会撕成 U+FFFD（判据匹配假红）。
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (c) => { output = (output + String(c)).slice(-128_000) })
    child.stderr.on('data', (c) => { output = (output + String(c)).slice(-128_000) })
    const started = await new Promise<boolean>((resolveStarted) => {
      const timer = setTimeout(() => { resolveStarted(false) }, 120_000)
      const tick = setInterval(() => {
        if (/dsh web: http:\/\/127\.0\.0\.1:\d+\/\?token=/.test(output)) { clearInterval(tick); clearTimeout(timer); resolveStarted(true) }
      }, 200)
      child.once('exit', () => { clearInterval(tick); clearTimeout(timer); resolveStarted(false) })
    })
    const startupTailOnFail = (!started || /did not activate|ERR_MODULE_NOT_FOUND/.test(output))
      ? readLatestStartupLogTail(home)
      : null
    const withStartupTail = (detail: string): string => (startupTailOnFail ? `${detail}\n${startupTailOnFail}` : detail)
    check('④ 真启动出 token URL', started, withStartupTail(output.slice(-1500)))
    // 吸收自 cold-start.entry：token URL 必须真能换 cookie 并打开首页（HTTP 200），
    // 而不只是打印一行 token；这是用户从安装包到可用界面的最后一跳。
    if (started) {
      const tokenUrl = /dsh web: (https?:\/\/[^\s]+\?token=[^\s]+)/.exec(output)?.[1]
      let cookieCheck = false
      let cookieDetail = 'token URL 未出现在启动输出'
      if (tokenUrl !== undefined) {
        try {
          const url = new URL(tokenUrl)
          const token = url.searchParams.get('token')
          if (token === null) {
            cookieDetail = 'token URL 缺 token 参数'
          } else {
            const cookie = await authenticate(url.origin, token)
            const response = await fetch(url.origin, { headers: { cookie }, signal: AbortSignal.timeout(5000) })
            cookieCheck = response.ok
            cookieDetail = `HTTP ${response.status}`
          }
        } catch (error) {
          cookieDetail = error instanceof Error ? error.message : String(error)
        }
      }
      check('④b token 换 cookie 后首页 HTTP 200', cookieCheck, cookieDetail)
    }

    // ⑤ 显示面：等探针落盘（显式状态），再断言四个 specifier。
    const deadline = Date.now() + 30_000
    while (!existsSync(probeOut) && Date.now() < deadline) await new Promise(r => setTimeout(r, 200))
    check('④ 真启动无 did not activate / module 解析失败', !/did not activate|ERR_MODULE_NOT_FOUND/.test(output), withStartupTail(output.slice(-1500)))
    if (!existsSync(probeOut)) check('⑤ 显示面探针落盘', false, '探针没有写出结果（apply 没跑或 readPluginMeta 抛错）')
    else {
      const result = readJsonRecord(probeOut)
      const specs = EXPECTED_SPECS
      const results = fieldOf(result, 'results')
      for (const spec of specs) {
        const meta = fieldOf(results, spec)
        const icon = fieldOf(meta, 'icon')
        const ok = localizedOf(meta, 'title') !== undefined && localizedOf(meta, 'description') !== undefined &&
          typeof icon === 'string' && icon.startsWith('data:image/svg+xml')
        check(`⑤ ${spec} 有中英标题/描述/图标`, ok, JSON.stringify(meta).slice(0, 300))
      }
      const effect: unknown = fieldOf(result, 'effect')
      const effectOk = isApplyObservation(effect) && effect.calls.includes('effect') &&
        effect.calls.includes('variable:research_pack_root') && effect.calls.includes('context:research:manual') &&
        effect.disposers >= 1
      check('⑤ 装起后 content.apply 真注册 variable/context 且返回 disposer', effectOk, JSON.stringify(effect).slice(0, 400))
      const startup: unknown = fieldOf(result, 'startup')
      const startupOk = isApplyObservation(startup) && startup.calls.some(call => call.startsWith('workspace:')) && startup.disposers >= 1
      check('⑤ 装起后 startup.apply 真登记工作区且返回 disposer', startupOk, JSON.stringify(startup).slice(0, 400))
      const defaults: unknown = fieldOf(result, 'defaults')
      const defaultsOk = isApplyObservation(defaults) && defaults.calls.includes('context:research:defaults') &&
        defaults.calls.includes('command:research-defaults') && defaults.disposers >= 1
      check('⑤ 装起后 defaults.apply 真注册 context/命令且返回 disposer', defaultsOk, JSON.stringify(defaults).slice(0, 400))
      const guards: unknown = fieldOf(result, 'guards')
      const guardsOk = isApplyObservation(guards) && guards.calls.includes('guard:function') &&
        guards.calls.includes('on:tools/post-execute:function') && guards.disposers >= 1
      check('⑤ 装起后 guards.apply 真注册 guard/post-execute 且返回 disposer', guardsOk, JSON.stringify(guards).slice(0, 400))
    }
  } finally {
    const waitExit = (timeoutMs: number): Promise<boolean> => {
      if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true)
      return new Promise((done) => {
        const onExit = (): void => {
          clearTimeout(timer)
          done(true)
        }
        const timer = setTimeout(() => {
          child.off('exit', onExit)
          done(child.exitCode !== null || child.signalCode !== null)
        }, timeoutMs)
        child.once('exit', onExit)
      })
    }
    const signalChild = (sig: NodeJS.Signals): void => {
      if (child.exitCode !== null || child.signalCode !== null) return
      try {
        child.kill(sig)
      } catch (err) {
        if (!(err instanceof Error && 'code' in err && err.code === 'ESRCH')) {
          check('④ 探针子进程收割失败', false, String(err))
        }
      }
    }
    signalChild('SIGTERM')
    let exited = await waitExit(5000)
    if (!exited) {
      signalChild('SIGKILL')
      exited = await waitExit(2000)
    }
    check('④ 探针子进程在 teardown 确认退出', exited, `pid=${String(child.pid)} exitCode=${String(child.exitCode)} signal=${String(child.signalCode)}`)
  }

  // ⑤b T5 数据面真 IO（吸收自原 data.entry）：包目录零写入 + 假 token 零泄漏。
  const treeAfter = treeHash(installedPack)
  check('⑤b 包目录启动前后零写入（treeHash 不变）', treeBefore === treeAfter, `${treeBefore.slice(0, 8)} → ${treeAfter.slice(0, 8)}`)
  const keyLeaks = [...findKeyLeaks(home, FAKE_KEY), ...(output.includes(FAKE_KEY) ? ['stdout/stderr'] : [])]
  check('⑤c 假 token 不泄漏到 stdout/stderr 或 home 文本文件', keyLeaks.length === 0, keyLeaks.slice(0, 3).join('、'))

  // ⑥ 卸载：roster 回到 base + web-app；工作区用户文件保留。
  const remove = run(['plugin', '--profile', PROFILE, 'remove', 'dsh-deep-research-pack'])
  check('⑥ remove 成功', remove.status === 0, tail(remove))
  const manifest = readJsonRecord(join(home, 'profiles', PROFILE, 'package.json'))
  const bundles = bundleNamesOf(manifest)
  check('⑥ roster 里本包已移除、base + web-app 仍在',
    !bundles.includes('dsh-deep-research-pack') && bundles.includes('@deepseek-ai/dsh-base') && bundles.includes('@deepseek-ai/dsh-web-app'),
    JSON.stringify(bundles))
  check('⑥ dependency 已移除', fieldOf(fieldOf(manifest, 'dependencies'), 'dsh-deep-research-pack') === undefined, JSON.stringify(fieldOf(manifest, 'dependencies')))
  check('⑥ 卸载后工作区用户文件保留', readFileSync(userLibFile, 'utf8') === '# lifecycle user library\n')
} finally {
  rmSync(home, { recursive: true, force: true })
  rmSync(probeDir, { recursive: true, force: true })
}

finish()
