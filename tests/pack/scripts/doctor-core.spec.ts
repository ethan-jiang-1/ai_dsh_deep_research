// doctor-core.spec.ts — dsh-deep-research-doctor 纯判据核全矩阵回归（毫秒级直测，替 doctor.e2e 补齐直测 oracle）。
import { test, onTestFinished } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  evaluateDumpConfig,
  evaluateSettingsJson,
  expectedPackRowsOf,
  missingInstalledFiles,
  requiredInstalledFilesOf,
} from '../../../packages/deep-research-pack/src/doctor/doctor-core.ts'
import { checkNodeEngine, packManifest } from '../../../packages/deep-research-pack/src/doctor/profile-read.ts'

function parseJsonObject(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw)
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Expected JSON object')
  }
  return parsed as Record<string, unknown>
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const pkg = parseJsonObject(readFileSync(join(PACK, 'package.json'), 'utf8'))
const patchText = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')

test('requiredInstalledFilesOf & missingInstalledFiles：对照真实 package.json 派生并捕获缺件', () => {
  const req = requiredInstalledFilesOf(pkg)
  assert.ok(req.includes('cordis.patch.yml'))
  assert.ok(req.includes('lib/client.js'))
  assert.ok(req.includes('content/manual.md'))
  assert.ok(req.includes('icon.svg'))

  const fakeRoot = mkdtempSync(join(tmpdir(), 'doctor-core-'))
  onTestFinished(() =>{  rmSync(fakeRoot, { recursive: true, force: true }) })
  for (const rel of req) {
    mkdirSync(dirname(join(fakeRoot, rel)), { recursive: true })
    writeFileSync(join(fakeRoot, rel), 'ok\n')
  }
  assert.deepEqual(missingInstalledFiles(fakeRoot, pkg).missing, [])

  rmSync(join(fakeRoot, 'lib/client.js'))
  assert.deepEqual(missingInstalledFiles(fakeRoot, pkg).missing, ['lib/client.js'])
})

test('expectedPackRowsOf & evaluateDumpConfig：全绿、缺行、patch 错、非零退出、spawn 失败与防空语料', () => {
  const rows = expectedPackRowsOf(patchText)
  assert.ok(rows.length >= 4, `应解析出真实本包行（实际 ${rows.length}）`)

  const goodOut = rows.map(r => `  name: '${r}'`).join('\n')
  assert.equal(evaluateDumpConfig({ status: 0, stdout: goodOut, expectedRows: rows }).level, 'ok')

  const firstRow = rows[0]
  assert.ok(firstRow !== undefined)
  const missingOne = rows.slice(1).map(r => `  name: ${r}`).join('\n')
  const missRes = evaluateDumpConfig({ status: 0, stdout: missingOne, expectedRows: rows })
  assert.equal(missRes.level, 'fail')
  assert.match(missRes.detail, new RegExp(firstRow))

  const patchErr = evaluateDumpConfig({ status: 0, stdout: goodOut, stderr: 'patch: entry "foo" not found', expectedRows: rows })
  assert.equal(patchErr.level, 'fail')
  assert.match(patchErr.detail, /patch\/激活错误/)

  assert.equal(evaluateDumpConfig({ status: 1, stderr: 'boom', expectedRows: rows }).level, 'fail')
  assert.equal(evaluateDumpConfig({ status: null, errorMessage: 'ENOENT', expectedRows: rows }).level, 'warn')
  assert.equal(evaluateDumpConfig({ status: 0, stdout: goodOut, expectedRows: [] }).level, 'fail')
})

test('evaluateSettingsJson：schema 2 正常、缺 workspace、旧 schema 与坏 JSON 四态', () => {
  assert.deepEqual(evaluateSettingsJson('{"schemaVersion":2,"workspace":"/tmp/ws"}', 's.json'), { workspace: '/tmp/ws', warning: null })
  assert.match(evaluateSettingsJson('{"schemaVersion":2,"workspace":"   "}', 's.json').warning ?? '', /workspace/)
  assert.match(evaluateSettingsJson('{"schemaVersion":2}', 's.json').warning ?? '', /没有 workspace/)
  assert.match(evaluateSettingsJson('{"schemaVersion":1,"workspace":"/tmp/ws"}', 's.json').warning ?? '', /schemaVersion=1/)
  assert.match(evaluateSettingsJson('{bad json', 's.json').warning ?? '', /不可读\/坏 JSON/)
})

// 负例留证 2026-12-07：BUG-686——doctor 升级前不校验 engines.node；负控 `checkNodeEngine({ nodeVersion: '22.21.0' })`
// 与 `'24.8.0'` 返回 `ok: false`；红配方：放宽 checkNodeEngine 主/次版本比较 → 本用例红。
test('BUG-686 checkNodeEngine：校验当前 Node 版本满足 engines.node（拒绝 22.x 与 24.8、24.22.2，放行 24.22.3+ 与 26.13.1+）', () => {
  const manifest = packManifest(PACK)
  assert.equal(manifest.enginesNode, '^24.22.3 || >=26.13.1')
  assert.equal(checkNodeEngine({ packVersion: manifest.version, enginesNode: manifest.enginesNode, nodeVersion: '24.22.3' }).ok, true)
  assert.equal(checkNodeEngine({ packVersion: manifest.version, enginesNode: manifest.enginesNode, nodeVersion: 'v24.23.0' }).ok, true)
  assert.equal(checkNodeEngine({ packVersion: manifest.version, enginesNode: manifest.enginesNode, nodeVersion: '26.13.1' }).ok, true)
  const low22 = checkNodeEngine({ packVersion: manifest.version, enginesNode: manifest.enginesNode, nodeVersion: '22.21.0' })
  assert.equal(low22.ok, false)
  assert.match(low22.error ?? '', /engines\.node=/)
  const low2422 = checkNodeEngine({ packVersion: manifest.version, enginesNode: manifest.enginesNode, nodeVersion: '24.22.2' })
  assert.equal(low2422.ok, false)
  assert.match(low2422.error ?? '', /24\.22\.2/)
})

// 负例留证 2026-12-20：BUG-882——evaluateSettingsJson 直接 JSON.parse(rawText)，带 UTF-8 BOM 的
// settings.json（真实 Windows 编辑器常见）被当坏 JSON → doctor 假红。修复：同读面先 stripBom。
test('BUG-882 evaluateSettingsJson：带 UTF-8 BOM 的 schema2 settings 正常读取', () => {
  const verdict = evaluateSettingsJson('\uFEFF{"schemaVersion":2,"workspace":"/tmp/ws-bom"}', 's.json')
  assert.equal(verdict.workspace, '/tmp/ws-bom')
  assert.equal(verdict.warning, null)
})

// 负例留证 2026-12-23：BUG-1087 / BUG-1088 / BUG-1096 — doctor settings 重复键、未 trim env、patch 注释/双引号。
test('BUG-1087 / BUG-1088 / BUG-1096 doctor：重复键告警、trim DSH_HOME/workspace、expectedPackRowsOf 锚定与双引号', async () => {
  const { resolveDshHome } = await import('../../../packages/deep-research-pack/src/doctor/dsh-home.ts')
  const { doctorWorkspaceVerdict } = await import('../../../packages/deep-research-pack/src/doctor/doctor-core.ts')
  const dup = evaluateSettingsJson('{"schemaVersion":2,"workspace":"/a","workspace":"/b"}', 's.json')
  assert.ok(dup.warning !== null && /duplicate|重复键/i.test(dup.warning), 'evaluateSettingsJson 必须拒收重复键')

  // BUG-1088 复核：vendor/dsh util/home-paths 不 trim 非空 DSH_HOME，故 doctor/dsh-home.ts 与上游保持一致。
  assert.equal(resolveDshHome({ DSH_HOME: '  ~/custom-dsh  ' }, '/home/u'), `${process.cwd()}/  ~/custom-dsh  `)
  const ws = doctorWorkspaceVerdict({
    workspaceArg: null,
    envWorkspace: '  /Users/bowhead/ai_dsh_deep_research  ',
    settingsWorkspace: null,
    osHome: '/Users/bowhead',
    dshHome: '/tmp/isolated-dsh',
    packRoot: '/tmp/pack',
  })
  assert.equal(ws.path, '/Users/bowhead/ai_dsh_deep_research', 'doctorWorkspaceVerdict 须先 trim envWorkspace')

  const rows = expectedPackRowsOf('# name: dsh-deep-research-pack-old\n- name: "dsh-deep-research-pack"\n  name: \'dsh-deep-research-pack-sub\'\n')
  assert.deepEqual(rows, ['dsh-deep-research-pack', 'dsh-deep-research-pack-sub'], '须忽略注释行并去双引号')
})

// 负例留证 2026-12-23：BUG-1176 — 双引号 pack 行匹配与全空白 --workspace 忽略。
test('BUG-1176: doctor-core matches double-quoted pack rows and ignores whitespace --workspace arg', async () => {
  const { doctorWorkspaceVerdict } = await import('../../../packages/deep-research-pack/src/doctor/doctor-core.ts')
  assert.equal(evaluateDumpConfig({ status: 0, stdout: '  name: "dsh-deep-research-pack/guards"\n', expectedRows: ['dsh-deep-research-pack/guards'] }).level, 'ok')
  assert.equal(doctorWorkspaceVerdict({
    workspaceArg: '   ', envWorkspace: '/tmp', settingsWorkspace: '/tmp',
    osHome: '/Users/alice', dshHome: '/Users/alice/.dsh', packRoot: '/opt/pack',
  }).workspace, '/tmp')
})
