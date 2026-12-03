// doctor-core.spec.mjs — dsh-deep-research-doctor 纯判据核全矩阵回归（毫秒级直测，替 doctor.e2e 补齐直测 oracle）。
import { test } from 'node:test'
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
} from '../../../packages/deep-research-pack/scripts/lib/doctor-core.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const pkg = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8'))
const patchText = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')

test('requiredInstalledFilesOf & missingInstalledFiles：对照真实 package.json 派生并捕获缺件', (t) => {
  const req = requiredInstalledFilesOf(pkg)
  assert.ok(req.includes('cordis.patch.yml'))
  assert.ok(req.includes('lib/client.js'))
  assert.ok(req.includes('content/manual.md'))
  assert.ok(req.includes('icon.svg'))

  const fakeRoot = mkdtempSync(join(tmpdir(), 'doctor-core-'))
  t.after(() => rmSync(fakeRoot, { recursive: true, force: true }))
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

  const goodOut = rows.map((r) => `  name: '${r}'`).join('\n')
  assert.equal(evaluateDumpConfig({ status: 0, stdout: goodOut, expectedRows: rows }).level, 'ok')

  const missingOne = rows.slice(1).map((r) => `  name: ${r}`).join('\n')
  const missRes = evaluateDumpConfig({ status: 0, stdout: missingOne, expectedRows: rows })
  assert.equal(missRes.level, 'fail')
  assert.match(missRes.detail, new RegExp(rows[0]))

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
