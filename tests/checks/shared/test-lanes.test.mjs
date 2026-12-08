// 测试车道与可见性契约（W0-8 / 命名对齐）——四条「静默不跑」的防线：
//   ① `*.spec.mjs` = 进程内 keyless regression，只住 `run/ cockpit/ pack/ contracts/`；
//      `tests/vendor/*.vendor.spec.mjs` 是 vendor 源契约（独立 test:vendor 车道）。
//   ② `tests/checks/<owner>/*.test.mjs` = 门禁自身；owner 目录与 checks/lib/<owner>/ 同名，
//      根层零平铺、只许一层 owner（不建二级目录）。
//   ③ 旧后缀 `*.test.mjs`（checks 外）与 `*.e2e.mjs`/`*.entry.mjs`（tests 内）一律红：
//      它们要么不会被 `pnpm test:spec`/`test:checks` 选中，要么属于 `checks/smoke` 车道。
//   ④ 默认回归零 skip：`test.skip` / `it.skip` / `describe.skip` / `{ skip: ... }` 一律红；
//      必须 skip 时先登记理由（当前没有，登记表为空）。
//
// 反证：新建 `tests/root-lane.spec.mjs` → ①红；`tests/checks/x.test.mjs` 或错 owner → ②红；
// `tests/foo.test.mjs` 或 `tests/foo.e2e.mjs` → ③红；任一测试加 `test.skip` → ④红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localImportPath, parseKeylessImports } from '../../../checks/lib/test-infra/keyless-imports.mjs'
import { CHECK_OWNERS } from '../../../checks/lib/repo/test-placement.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TESTS = join(ROOT, 'tests')
const SELF = fileURLToPath(import.meta.url)
const DOMAINS = new Set(['run', 'cockpit', 'pack', 'contracts'])

function walk(dir, filter) {
  const out = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name)
    if (ent.isDirectory()) {
      if (ent.name === 'node_modules' || ent.name === '_tmp') continue
      out.push(...walk(p, filter))
    } else if (filter(ent.name)) out.push(p)
  }
  return out
}

const SPEC_RE = /\.spec\.(?:mjs|ts|tsx)$/
const VENDOR_RE = /\.vendor\.spec\.(?:mjs|ts)$/
const CHECK_RE = /\.test\.(?:mjs|ts)$/
const ALL_CODE = walk(TESTS, (name) => /\.(?:mjs|ts|tsx)$/.test(name) && !name.endsWith('.d.ts'))
const SPEC_TESTS = ALL_CODE.filter((f) => SPEC_RE.test(f) && !VENDOR_RE.test(f))
const VENDOR_TESTS = ALL_CODE.filter((f) => VENDOR_RE.test(f))
const CHECK_TESTS = ALL_CODE.filter((f) => CHECK_RE.test(f) && relative(TESTS, f).startsWith('checks/'))
const LEGACY_TESTS = ALL_CODE.filter((f) => CHECK_RE.test(f) && !relative(TESTS, f).startsWith('checks/'))
const WRONG_SUFFIX = ALL_CODE.filter((f) => /\.(?:e2e|entry)\.(?:mjs|ts|tsx)$/.test(f))
const TEST_FILES = [...SPEC_TESTS, ...VENDOR_TESTS, ...CHECK_TESTS]

test('① spec/vendor 车道：*.spec.mjs 住 run/cockpit/pack/contracts，vendor 契约住 vendor/', () => {
  assert.ok(SPEC_TESTS.length >= 100, `防空语料：spec 测试过少（${SPEC_TESTS.length}）`)
  assert.ok(VENDOR_TESTS.length >= 3, `防空语料：vendor 契约过少（${VENDOR_TESTS.length}）`)
  const byDomain = new Set()
  for (const file of SPEC_TESTS) {
    const rel = relative(TESTS, file).split('\\').join('/')
    const domain = rel.split('/')[0]
    assert.ok(DOMAINS.has(domain), `${rel} 不在已知 spec 域（${[...DOMAINS].join('/')}）——pnpm test:spec 会选中，但域映射会漏`)
    byDomain.add(domain)
  }
  for (const domain of DOMAINS) assert.ok(byDomain.has(domain), `spec 域 ${domain}/ 为空——域映射失效`)
  for (const file of VENDOR_TESTS) {
    const rel = relative(TESTS, file).split('\\').join('/')
    assert.ok(rel.startsWith('vendor/') && !rel.slice('vendor/'.length).includes('/'),
      `${rel} 必须是 tests/vendor/ 下的扁平 *.vendor.spec.mjs——test:vendor 只收这一层`)
  }
})

test('② checks 车道：tests/checks/<owner>/*.test.{mjs,ts}，根层零平铺', () => {
  assert.ok(CHECK_TESTS.length >= 15, `防空语料：checks 测试过少（${CHECK_TESTS.length}）`)
  const flat = readdirSync(join(TESTS, 'checks')).filter((n) => CHECK_RE.test(n))
  assert.deepEqual(flat, [], `tests/checks 根仍平铺：${flat.join(', ')}——按 owner 归位（${CHECK_OWNERS.join('/')}）`)
  for (const file of CHECK_TESTS) {
    const rel = relative(TESTS, file).split('\\').join('/')
    const seg = rel.split('/')
    assert.equal(seg.length, 3, `${rel} 必须是 tests/checks/<owner>/<file>.test.{mjs,ts}——只许一层 owner，不建二级目录`)
    assert.ok(CHECK_OWNERS.includes(seg[1]), `${rel} 不在已知 owner（${CHECK_OWNERS.join('/')}）`)
  }
  for (const owner of CHECK_OWNERS) {
    const files = readdirSync(join(TESTS, 'checks', owner)).filter((n) => CHECK_RE.test(n))
    assert.ok(files.length > 0, `tests/checks/${owner}/ 为空——owner 分组失效（防空语料）`)
  }
})

test('③ 后缀：没有 checks 外的 *.test.*，没有 tests 内的 *.e2e.*/ *.entry.*', () => {
  assert.deepEqual(LEGACY_TESTS.map((f) => relative(ROOT, f)), [],
    '旧后缀 *.test.{mjs,ts} 不在 checks/ 下——它不会被 test:spec/test:checks 选中；进程内改 *.spec.{ts,tsx}，真实进程改 checks/smoke/*.e2e.*|*.entry.*')
  assert.deepEqual(WRONG_SUFFIX.map((f) => relative(ROOT, f)), [],
    'tests/ 内不得出现 *.e2e.*/*.entry.*——真实进程/入口资产住 checks/smoke')

  const imported = new Set()
  const queue = [...TEST_FILES]
  const seen = new Set(queue)
  while (queue.length > 0) {
    const file = queue.shift()
    if (file === undefined) break
    const { imports } = parseKeylessImports(readFileSync(file, 'utf8'), file)
    for (const { specifier } of imports) {
      const resolved = localImportPath(file, specifier)
      if (resolved === undefined) continue
      imported.add(resolved)
      if (resolved.startsWith(`${TESTS}/`) && !seen.has(resolved)) {
        seen.add(resolved)
        queue.push(resolved)
      }
    }
  }
  const orphans = ALL_CODE
    .filter((file) => !TEST_FILES.includes(file))
    .filter((file) => !relative(TESTS, file).split('\\').join('/').startsWith('fixtures/'))
    .filter((file) => !imported.has(file))
    .map((file) => relative(ROOT, file))
  assert.deepEqual(orphans, [], '孤儿支援件：没有被任何测试 import，也不会被默认 glob 选中——删掉或接上 consumer')
})

test('④ 可见性：默认回归零 skip/only/todo（RE-03 防放水：跳过/聚焦/待办均不是通过）', () => {
  const markers = [
    /\.skip\s*\(/,
    /skipIf\s*\(/,
    /\{\s*skip\s*:/,
    /\b(?:test|it|describe)\.only\s*\(/,
    /\b(?:test|it|describe)\.todo\s*\(/,
    /\b(?:test|it|describe)\s*\([^)]*,\s*\{\s*(?:only|todo)\s*:/,
  ]
  const hits = []
  for (const file of TEST_FILES) {
    if (file === SELF) continue
    const src = readFileSync(file, 'utf8')
    for (const pattern of markers) {
      if (pattern.test(src)) hits.push(`${relative(ROOT, file)} → ${pattern}`)
    }
  }
  assert.deepEqual(hits, [], '默认回归不允许 skip/only/todo；聚焦或跳过会静默缩减回归面')
})

test('⑤ DSH Web 车道卫生：所有启动 Chromium 的 checks/smoke/*.entry.{mjs,ts} 必须监听 pageerror 与四重 console.warn 绊线', () => {
  const smokeDir = join(ROOT, 'checks', 'smoke')
  const entries = readdirSync(smokeDir).filter((n) => /\.entry\.(?:mjs|ts)$/.test(n)).sort()
  const browserEntries = []
  const missingPageError = []
  const missingTripwire = []
  for (const name of entries) {
    const src = readFileSync(join(smokeDir, name), 'utf8')
    if (!/\blaunchChromium\b/.test(src)) continue
    browserEntries.push(name)
    if (!/\.on\(\s*['"]pageerror['"]/.test(src)) missingPageError.push(name)
    if (!/\battachConsoleTripwire\b/.test(src)) missingTripwire.push(name)
  }
  assert.ok(browserEntries.length >= 3, `防空语料：Chromium 入口过少（${browserEntries.length}）`)
  assert.deepEqual(
    missingPageError,
    [],
    `以下真浏览器入口未监听 pageerror（DSH 2026-07-24 web-gui-browser-e2e-lane 纪律：未捕获异常不得被绿灯吞掉）：${missingPageError.join(', ')}`,
  )
  assert.deepEqual(
    missingTripwire,
    [],
    `以下真浏览器入口未接入 attachConsoleTripwire 四重 warn 绊线（web boot: warning / connection lost / gap repair / discontinuous）：${missingTripwire.join(', ')}`,
  )
})
