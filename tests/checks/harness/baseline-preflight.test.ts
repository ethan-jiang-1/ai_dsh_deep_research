// baseline-preflight.test.ts — 四底线可跑性预检的判定矩阵（2026-12-14 L1 接手体检 D3/D10）。
//
// 边界：真挂载 / 真浏览器 / 真安装本身要起服务或真装包，归 smoke/entry 车道；本文件只钉
// 「哪条底线现在能跑」的纯判定——缺件必须逐件点名 + 给 remedy，齐全必须放行，`_dist` tgz 名
// 必须由 pack 版本派生（写死 = 换版本后预检假绿）。
// 负例留证 2026-12-14：把 mount 行的 vendor 缺件从 missing 里滤掉 → 「全缺」用例红（少点名）；
//   把 install 行的 tgz 名换成固定串 → 版本派生用例红；还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  baselinePreflight,
  chromiumCacheDirs,
  formatVerdict,
  type BaselineVerdict,
} from '../../../checks/lib/harness/baseline-preflight.ts'
import { sourceIdentityOf, type SourceIdentityGit } from '../../../checks/lib/harness/baseline-preflight.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const IDS = ['static', 'mount', 'browser', 'install']

const rowOf = (rows: BaselineVerdict[], id: string): BaselineVerdict => {
  const row = rows.find(r => r.id === id)
  assert.ok(row !== undefined, `四底线缺 ${id} 行——判定表不完整`)
  return row
}

test('四行形状：id 稳定 / ① 恒可跑 / 每条都有可执行命令与防空点名', () => {
  const rows = baselinePreflight(ROOT)
  assert.deepEqual(rows.map(r => r.id), IDS, '四底线 id 顺序漂移（表是给人读的稳定面）')
  assert.equal(rowOf(rows, 'static').runnable, true, '① 静态面无前置，必须恒可跑')
  for (const row of rows) {
    assert.ok(row.label.length > 0, `${row.id} 缺 label`)
    assert.ok(row.command.length > 0, `${row.id} 缺可执行命令——预检只报「缺什么」却不给「怎么跑」等于半个工具`)
    if (!row.runnable) {
      assert.ok(row.missing.length > 0, `${row.id} 判 blocked 却零缺件——防空语料：点名面不得为空`)
      assert.ok(row.remedy.length > 0, `${row.id} 判 blocked 却不给 remedy——读者只能靠猜`)
      assert.match(formatVerdict(row), /^warn .+ — 缺 .+/, `${row.id} 的 blocked 行未逐件点名`)
    } else {
      assert.equal(row.missing.length, 0, `${row.id} 判可跑却仍列缺件——自相矛盾`)
      assert.match(formatVerdict(row), /^ok .+ — 可跑$/)
    }
  }
})

test('全缺：②③④ 逐件点名（CLI 基线 / vendor 产物 / DSH_HOME / tgz），不是一句「前置缺失」', () => {
  const rows = baselinePreflight(ROOT, {
    fileExists: () => false,
    dshHome: null,
    chromium: false,
    vendorArtifacts: { ok: false, missing: ['packages/goal/goal/lib/typert.host.js'] },
    packVersion: '1.2.3',
  })
  const mount = rowOf(rows, 'mount')
  assert.equal(mount.runnable, false)
  assert.ok(mount.missing.includes('vendor/dsh/apps/cli/src/bin.ts'), '缺机制基线源码却没点名')
  assert.ok(mount.missing.includes('vendor/dsh/packages/goal/goal/lib/typert.host.js'), 'vendor 缺件没带 vendor/dsh/ 前缀点名')
  assert.ok(mount.missing.some(m => m.includes('DSH_HOME')), '缺隔离 home 却没点名')
  assert.match(mount.remedy, /submodule update/, '机制基线缺席的 remedy 应指 submodule（不是 vendor-build）')

  const browser = rowOf(rows, 'browser')
  assert.equal(browser.runnable, false)
  assert.ok(browser.missing.some(m => m.includes('Chromium')), '缺浏览器却未点名 Chromium')
  assert.ok(browser.missing.includes('packages/deep-research-pack/lib/client.js'), '缺本包 client 产物却未点名')

  const install = rowOf(rows, 'install')
  assert.equal(install.runnable, false)
  assert.ok(install.missing.includes('_dist/dsh-deep-research-pack-1.2.3.tgz'), '缺发布 tgz 却未按版本点名')
  assert.match(install.remedy, /export-dist/, '缺 tgz 的 remedy 应指向导出脚本')
})

test('全齐：四行全放行（预检不得对健康树误报）', () => {
  const rows = baselinePreflight(ROOT, {
    fileExists: () => true,
    dshHome: '/tmp/dsh-home',
    chromium: true,
    vendorArtifacts: { ok: true, missing: [] },
    packVersion: '9.9.9',
  })
  for (const row of rows) assert.equal(row.runnable, true, `${row.id} 在齐备树上被误判 blocked：${row.missing.join('、')}`)
  assert.equal(rowOf(rows, 'install').missing.length, 0)
})

test('缺 Chromium 的 remedy 指向本仓可用的同源安装入口（不是根 bin 不存在的安装命令）', () => {
  const rows = baselinePreflight(ROOT, {
    fileExists: () => true,
    dshHome: '/tmp/dsh-home',
    chromium: false,
    vendorArtifacts: { ok: true, missing: [] },
    packVersion: '9.9.9',
  })
  const browser = rowOf(rows, 'browser')
  assert.equal(browser.runnable, false)
  assert.match(browser.remedy, /pnpm run browser:install/, '缺浏览器的 remedy 必须指向同源浏览器安装脚本')
})

// 证据源身份纯核：git runner 注入；commit/dirty 失败显式 null，绝不伪装成旧提交或干净树。
const okGit = (head: string, status: string): SourceIdentityGit => (args) => {
  if (args[0] === 'rev-parse') return `${head}\n`
  if (args[0] === 'status') return status
  throw new Error(`unexpected git args: ${args.join(' ')}`)
}

test('source-identity：commit 取 HEAD 且 trim；dirty 按 porcelain 是否为空判定', () => {
  assert.deepEqual(sourceIdentityOf(okGit('a'.repeat(40), '')), { commit: 'a'.repeat(40), dirty: false })
  assert.deepEqual(
    sourceIdentityOf(okGit('b'.repeat(40), ' M checks/smoke/client-load.entry.ts\n')),
    { commit: 'b'.repeat(40), dirty: true },
  )
})

test('source-identity：非 git / 空 HEAD / status 读失败都显式 null，不伪装干净或旧提交', () => {
  assert.deepEqual(sourceIdentityOf(() => null), { commit: null, dirty: null })

  const emptyHead = sourceIdentityOf(args => args[0] === 'rev-parse' ? '  \n' : 'M x\n')
  assert.deepEqual(emptyHead, { commit: null, dirty: true })

  const noStatus = sourceIdentityOf(args => args[0] === 'rev-parse' ? `${'c'.repeat(40)}\n` : null)
  assert.deepEqual(noStatus, { commit: 'c'.repeat(40), dirty: null })
})

test('install 行的 tgz 名由 pack 版本派生（写死版本 = 换版本后假绿）', () => {
  const withBin = (rel: string): boolean => rel === 'vendor/dsh/apps/cli/src/bin.ts'
  const onlyOld = baselinePreflight(ROOT, {
    fileExists: rel => withBin(rel) || rel === '_dist/dsh-deep-research-pack-0.4.16.tgz',
    dshHome: '/tmp/dsh-home',
    chromium: true,
    vendorArtifacts: { ok: true, missing: [] },
    packVersion: '9.9.9',
  })
  assert.equal(rowOf(onlyOld, 'install').runnable, false, '旧版本 tgz 在盘上时不得判可跑')
  assert.ok(rowOf(onlyOld, 'install').missing.includes('_dist/dsh-deep-research-pack-9.9.9.tgz'))

  const onlyNew = baselinePreflight(ROOT, {
    fileExists: rel => withBin(rel) || rel === '_dist/dsh-deep-research-pack-9.9.9.tgz',
    dshHome: '/tmp/dsh-home',
    chromium: true,
    vendorArtifacts: { ok: true, missing: [] },
    packVersion: '9.9.9',
  })
  assert.equal(rowOf(onlyNew, 'install').runnable, true, '当前版本 tgz 在位却判 blocked')
})

test('Chromium 缓存根可被 PLAYWRIGHT_BROWSERS_PATH 覆盖（离线机的唯一可靠入口）', () => {
  const dirs = chromiumCacheDirs({ PLAYWRIGHT_BROWSERS_PATH: '/opt/pw' })
  assert.deepEqual(dirs, ['/opt/pw'], '显式缓存路径必须独占候选面——否则离线机永远探测不到')
  assert.ok(chromiumCacheDirs({}).length >= 2, '默认候选面应覆盖 macOS/Linux/Windows 三种缓存根')
})

// canonical 双读者：判据读真实包清单，再到盘面核 tgz 是否存在——两向都咬（有 = 不得点名缺；
// 无 = 必须点名缺），避免「永远 blocked」的假绿与「永远 runnable」的假红。
test('盘面对账：④ 行的 tgz 名 = 真实 package.json 版本拼出的 _dist 文件名', () => {
  const pkgPath = join(ROOT, 'packages', 'deep-research-pack', 'package.json')
  const parsed: unknown = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const version: unknown = parsed !== null && typeof parsed === 'object' ? Reflect.get(parsed, 'version') : undefined
  assert.equal(typeof version, 'string', '包清单缺 version——install 行无法派生 tgz 名')
  const expected = `_dist/dsh-deep-research-pack-${String(version)}.tgz`
  const onDisk = existsSync(join(ROOT, expected))
  const install = rowOf(baselinePreflight(ROOT, { dshHome: '/tmp/dsh-home', chromium: true }), 'install')
  assert.equal(install.missing.includes(expected), !onDisk,
    `预检与盘面不一致：${expected} onDisk=${onDisk}（预检 missing=${install.missing.join('、')}）`)
})
