// cli-entry.spec.ts — 安装后 symlink bin 必须仍能进入 CLI（N7 的入口前提）。
//
// 负例留证 2026-12-22：pnpm 安装后的 mcp bin 经 node_modules 符号链接进入；
// 旧实现按 resolve(argv[1]) === resolve(import.meta.url) 比较 → 静默 exit 0、无输出。
// 修复 = realpath 归一（src/cli-entry.ts）；本测试用真实 symlink 留红证。
import assert from 'node:assert/strict'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { test } from 'vitest'
import { isDirectEntry } from '../../src/cli-entry.ts'
import { runDoctor } from '../../src/doctor.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const MCP_ROOT = resolve(HERE, '../..')
const REPO_ROOT = resolve(MCP_ROOT, '..')

test('isDirectEntry：argv[1] 经 symlink 指向真实入口时仍为 true，其他路径为 false', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-mcp-cli-entry-'))
  try {
    const real = join(dir, 'real.js')
    const link = join(dir, 'link.js')
    writeFileSync(real, '')
    symlinkSync(real, link)
    const metaUrl = pathToFileURL(real).href
    assert.equal(isDirectEntry(metaUrl, link), true)
    assert.equal(isDirectEntry(metaUrl, join(dir, 'other.js')), false)
    assert.equal(isDirectEntry(metaUrl, undefined), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ── classics round 4 · G8：CLI 布尔 flag 归一（BUG-978）与 doctor 必需门（BUG-979/980）──

interface ParsedCliLike {
  readonly command: string
  readonly flags: Record<string, string | boolean>
}

async function loadParseArgs(): Promise<(argv: readonly string[]) => ParsedCliLike> {
  const mod = (await import('../../src/index.ts')) as Record<string, unknown>
  assert.equal(typeof mod.parseArgs, 'function', 'mcp/src/index.ts 必须导出 parseArgs 以守卫布尔 flag 归一')
  return mod.parseArgs as (argv: readonly string[]) => ParsedCliLike
}

function makeMinimalPack(dir: string): string {
  mkdirSync(join(dir, 'lib'), { recursive: true })
  mkdirSync(join(dir, 'presets'), { recursive: true })
  mkdirSync(join(dir, 'workers'), { recursive: true })
  mkdirSync(join(dir, 'content'), { recursive: true })
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'dsh-deep-research-pack', version: '0.0.0-test' }))
  writeFileSync(join(dir, 'core.patch.yml'), '- insert: []\n')
  writeFileSync(join(dir, 'lib', 'index.js'), 'export {}\n')
  writeFileSync(join(dir, 'content', 'manual.md'), '# manual\n')
  writeFileSync(join(dir, 'icon.svg'), '<svg/>\n')
  return dir
}

function spawnCliServe(args: string[]): { child: ChildProcess; stdout: () => string; stderr: () => string } {
  const child = spawn(process.execPath, ['--import', 'tsx/esm', join(MCP_ROOT, 'src', 'index.ts'), 'serve', ...args], {
    cwd: REPO_ROOT,
    env: { ...process.env, DSH_MCP_AUTH_TOKEN: 'cli-entry-test-token-123456' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })
  child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
  return { child, stdout: () => stdout, stderr: () => stderr }
}

async function waitFor(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return true
    await new Promise(resolveWait => setTimeout(resolveWait, 50))
  }
  return predicate()
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<number | null> {
  return new Promise((resolveExit) => {
    if (child.exitCode !== null) {
      resolveExit(child.exitCode)
      return
    }
    const timer = setTimeout(() => { child.kill('SIGKILL') }, timeoutMs)
    child.once('close', (code) => {
      clearTimeout(timer)
      resolveExit(code)
    })
  })
}

test('BUG-978：parseArgs 把布尔 flag 的 =true|1|false|0 归一为 boolean（--http=false 明确为 false）', async () => {
  const parseArgs = await loadParseArgs()
  for (const [raw, expected] of [['true', true], ['1', true], ['false', false], ['0', false]] as const) {
    assert.equal(parseArgs(['serve', `--http=${raw}`]).flags.http, expected, `--http=${raw}`)
  }
  assert.equal(parseArgs(['serve', '--http']).flags.http, true, '无值 --http 行为不变')
  assert.equal(parseArgs(['serve', '--http', '--port', '0']).flags.http, true, '无值 --http 不吞下一个 flag')
  assert.equal(parseArgs(['serve', '--http', 'false']).flags.http, false, '空格形式的 --http false 也按布尔语义')
  for (const name of ['probe-mock', 'fake-runner', 'fake-clarification', 'expose-local-paths', 'no-configure-web']) {
    assert.equal(parseArgs(['doctor', `--${name}=true`]).flags[name], true, `--${name}=true`)
    assert.equal(parseArgs(['doctor', `--${name}=0`]).flags[name], false, `--${name}=0`)
  }
  assert.equal(parseArgs(['serve', '--port=0']).flags.port, '0', '非布尔 flag 的 =value 仍为字符串')
  assert.equal(parseArgs(['serve', '--port', '0']).flags.port, '0')
})

test('BUG-978：parseArgs 对无法归一的布尔 flag 值显式报错（--http=yes）', async () => {
  const parseArgs = await loadParseArgs()
  assert.throws(() => parseArgs(['serve', '--http=yes']), /--http.*(true|false)/)
  assert.throws(() => parseArgs(['doctor', '--probe-mock=maybe']), /--probe-mock/)
})

test('BUG-978：serve --http=true 进入 HTTP 监听，--http=false 明确走 stdio', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-cli-http-'))
  const common = ['--host', '127.0.0.1', '--port', '0', '--jobs-root', join(tmp, 'jobs'), '--dsh-home', join(tmp, 'home'), '--fake-runner=true']
  try {
    const http = spawnCliServe(['--http=true', ...common])
    try {
      const listened = await waitFor(
        () => http.stderr().includes('Streamable HTTP listening at ') || http.child.exitCode !== null,
        20_000,
      )
      assert.equal(listened, true, `--http=true 未进入 HTTP 模式：${http.stderr()}`)
      http.child.kill('SIGTERM')
      assert.equal(await waitForExit(http.child, 10_000), 0, `--http=true HTTP server 未干净退出：${http.stderr()}`)
    } finally {
      if (http.child.exitCode === null) http.child.kill('SIGKILL')
    }

    const stdio = spawnCliServe(['--http=false', ...common])
    try {
      assert.equal(await waitForExit(stdio.child, 20_000), 0, `--http=false 应作为 stdio 正常退出：${stdio.stderr()}`)
      assert.equal(stdio.stderr().includes('Streamable HTTP listening at '), false, '--http=false 不得起 HTTP 监听')
    } finally {
      if (stdio.child.exitCode === null) stdio.child.kill('SIGKILL')
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('BUG-979：nodeVersionSatisfies 以 mcp/package.json engines.node 判定 Node 版本', async () => {
  const mod = (await import('../../src/doctor.ts')) as Record<string, unknown>
  assert.equal(typeof mod.nodeVersionSatisfies, 'function', 'doctor.ts 必须导出 nodeVersionSatisfies')
  const nodeVersionSatisfies = mod.nodeVersionSatisfies as (version: string) => boolean
  interface NodeEnginesManifest { readonly engines?: { readonly node?: string } }
  const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as NodeEnginesManifest
  const enginesNode = manifest.engines?.node ?? ''
  assert.equal(enginesNode, '^24.22.3 || >=26.13.1')
  const { satisfiesVersion } = await import('../../../packages/deep-research-pack/src/lib/shared/version-range.ts')
  const cases: Array<[string, boolean]> = [
    ['24.22.3', true], ['24.23.0', true], ['26.13.1', true], ['26.13.2', true], ['27.0.0', true],
    ['24.22.2', false], ['24.0.0', false], ['25.0.0', false], ['26.13.0', false],
  ]
  for (const [version, expected] of cases) {
    assert.equal(nodeVersionSatisfies(version), expected, `nodeVersionSatisfies(${version})`)
    assert.equal(nodeVersionSatisfies(version), satisfiesVersion(version, enginesNode), `与 pack satisfiesVersion 对拍：${version}`)
  }
})

test('BUG-979：runDoctor node-version 门按 engines 判据（24.22.2 / 25.0.0 FAIL 并带 remedy，24.22.3 PASS）', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-node-'))
  const nodeDescriptor = Object.getOwnPropertyDescriptor(process.versions, 'node')
  try {
    const packSource = makeMinimalPack(join(tmp, 'pack'))
    const env = { PATH: process.env.PATH ?? '', DEEPSEEK_API_KEY: 'sk-test-doctor-node' }
    for (const [version, expected] of [['24.22.2', false], ['25.0.0', false], ['24.22.3', true], ['26.13.1', true]] as const) {
      Object.defineProperty(process.versions, 'node', { value: version, configurable: true, enumerable: true })
      const report = await runDoctor({ dshBin: process.execPath, dshHome: join(tmp, 'home'), packSource, env })
      const item = report.checks.find(c => c.id === 'node-version')
      assert.equal(item?.ok, expected, `Node ${version} -> ok=${String(item?.ok)} (${item?.detail})`)
      if (!expected) {
        assert.ok((item?.remedy ?? '').length > 10, `Node ${version} FAIL 必须带可执行 remedy`)
        assert.equal(report.ok, false)
        assert.equal(report.exitCode, 2)
      }
    }
  } finally {
    if (nodeDescriptor !== undefined) Object.defineProperty(process.versions, 'node', nodeDescriptor)
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('BUG-980：doctor pack-source required 门校验 pack 形状（文本文件/空目录 FAIL + remedy），真 pack PASS', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-pack-'))
  try {
    const env = { PATH: process.env.PATH ?? '', DEEPSEEK_API_KEY: 'sk-test-doctor-pack' }
    const base = { dshBin: process.execPath, dshHome: join(tmp, 'home'), env }
    const textFile = join(tmp, 'bogus-pack.txt')
    writeFileSync(textFile, 'not a pack\n')
    const emptyDir = join(tmp, 'empty-pack')
    mkdirSync(emptyDir, { recursive: true })
    for (const source of [textFile, emptyDir]) {
      const report = await runDoctor({ ...base, packSource: source })
      const item = report.checks.find(c => c.id === 'pack-source')
      assert.equal(item?.ok, false, `伪 pack 不得 PASS：${source}`)
      assert.equal(report.ok, false)
      assert.equal(report.exitCode, 2)
      assert.ok((item?.remedy ?? '').length > 10, 'pack-source FAIL 必须给可执行 remedy')
    }
    const good = await runDoctor({ ...base, packSource: makeMinimalPack(join(tmp, 'pack')) })
    assert.equal(good.checks.find(c => c.id === 'pack-source')?.ok, true)
    assert.equal(good.ok, true)
    assert.equal(good.exitCode, 0)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('BUG-980：doctor dsh-binary required 门拒绝目录（必须常规可执行文件），node 可执行路径 PASS', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-bin-'))
  try {
    const env = { PATH: process.env.PATH ?? '', DEEPSEEK_API_KEY: 'sk-test-doctor-bin' }
    const packSource = makeMinimalPack(join(tmp, 'pack'))
    const fakeDshDir = join(tmp, 'dsh-dir')
    mkdirSync(fakeDshDir)
    const bad = await runDoctor({ dshBin: fakeDshDir, dshHome: join(tmp, 'home'), packSource, env })
    const badItem = bad.checks.find(c => c.id === 'dsh-binary')
    assert.equal(badItem?.ok, false, '目录不得当可执行 dsh')
    assert.equal(bad.ok, false)
    assert.equal(bad.exitCode, 2)
    assert.ok((badItem?.remedy ?? '').length > 10, 'dsh-binary FAIL 必须给可执行 remedy')

    const good = await runDoctor({ dshBin: process.execPath, dshHome: join(tmp, 'home'), packSource, env })
    assert.equal(good.checks.find(c => c.id === 'dsh-binary')?.ok, true)
    assert.equal(good.ok, true)
    assert.equal(good.exitCode, 0)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('BUG-980：doctor credentials required 门拒绝目录/空凭据文件（真凭据文件 PASS）', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-cred-'))
  try {
    const packSource = makeMinimalPack(join(tmp, 'pack'))
    const env = { PATH: process.env.PATH ?? '' }
    const dirHome = join(tmp, 'home-dir')
    mkdirSync(join(dirHome, '.credentials.yaml'), { recursive: true })
    let report = await runDoctor({ dshBin: process.execPath, dshHome: dirHome, packSource, env })
    let item = report.checks.find(c => c.id === 'credentials')
    assert.equal(item?.ok, false, '目录形态的 .credentials.yaml 不得 PASS')
    assert.equal(report.ok, false)
    assert.equal(report.exitCode, 2)
    assert.ok((item?.remedy ?? '').length > 10, 'credentials FAIL 必须给可执行 remedy')

    const emptyHome = join(tmp, 'home-empty')
    mkdirSync(emptyHome)
    writeFileSync(join(emptyHome, '.credentials.yaml'), '')
    report = await runDoctor({ dshBin: process.execPath, dshHome: emptyHome, packSource, env })
    item = report.checks.find(c => c.id === 'credentials')
    assert.equal(item?.ok, false, '空 .credentials.yaml 不得 PASS')

    const goodHome = join(tmp, 'home-good')
    mkdirSync(goodHome)
    writeFileSync(
      join(goodHome, '.credentials.yaml'),
      'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-test-doctor-cred\n',
      { mode: 0o600 },
    )
    report = await runDoctor({ dshBin: process.execPath, dshHome: goodHome, packSource, env })
    item = report.checks.find(c => c.id === 'credentials')
    assert.equal(item?.ok, true, `真凭据文件应 PASS：${item?.detail ?? ''}`)
    assert.equal(report.ok, true)
    assert.equal(report.exitCode, 0)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
