// tests-typecheck — 测试代码自身的类型面（`tsconfig.tests.json` + 棘轮），DSH「测试代码自身也过静态门」的本仓落点。
//
// 为什么是棘轮：`pnpm test` 的 .mjs 测试件此前不在任何类型面里。一次纳入带出 680 条历史诊断（checkJs 在纯
// JS 上把 DOM 查询、夹具对象与 branded id 全推成宽类型），逐条改要么弱化断言、要么拖一整轮。棘轮 = 现状可见
// （逐文件登记）+ 只降不升（总量与逐文件都不许涨）+ 新文件零诊断。判据正本 = lib/checkjs-ratchet。
//
// 负例留证 2026-11-30：新增一个带类型错的 tests/run 文件 → `新文件 ... 条（新文件须零诊断）` 红（本文件尾两条用例
// 用合成 counts 直测该判据，不依赖真编译）；把基线里某文件的计数改小 → `回归` 红；还原 → 绿。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import {
  BASELINE_PATH, CLIENT_BASELINE_PATH, CLIENT_INCLUDE_ROOTS, INCLUDE_ROOTS, PLANE_EXEMPT,
  collectCheckJsDiagnostics, judgeRatchet, loadBaseline, nextBaseline, parseTsDiagnostics,
} from '../../../checks/lib/test-infra/checkjs-ratchet.mjs'

/** @typedef {{ counts: Map<string, number>, rawCounts: Map<string, number>, samples: string[], fileCount: number }} CheckJsReport */

const RATCHET_URL = pathToFileURL(join(import.meta.dirname, '../../../checks/lib/test-infra/checkjs-ratchet.mjs')).href

/** @returns {Promise<CheckJsReport>} */
function runClientCheckJsInWorker() {
  return new Promise((resolvePromise, rejectPromise) => {
    const code = `
      import { parentPort, workerData } from 'node:worker_threads';
      const mod = await import(workerData.ratchetUrl);
      const report = mod.collectClientCheckJsDiagnostics();
      parentPort.postMessage({
        counts: [...report.counts.entries()],
        rawCounts: [...report.rawCounts.entries()],
        samples: report.samples,
        fileCount: report.fileCount,
      });
    `
    const worker = new Worker(code, { eval: true, workerData: { ratchetUrl: RATCHET_URL } })
    let settled = false
    worker.once('message', (payload) => {
      settled = true
      resolvePromise({
        counts: new Map(payload.counts),
        rawCounts: new Map(payload.rawCounts),
        samples: payload.samples,
        fileCount: payload.fileCount,
      })
    })
    worker.once('error', (err) => {
      if (!settled) { settled = true; rejectPromise(err) }
    })
    worker.once('exit', (exitCode) => {
      if (!settled && exitCode !== 0) {
        settled = true
        rejectPromise(new Error(`client checkJs worker exited with code ${exitCode}`))
      }
    })
  })
}

/** @type {CheckJsReport | null} */
let cachedReport = null
/** @type {Promise<CheckJsReport> | null} */
let cachedClientPromise = null

function ensureStarted() {
  if (cachedClientPromise === null) {
    cachedClientPromise = runClientCheckJsInWorker()
  }
  if (cachedReport === null) {
    cachedReport = collectCheckJsDiagnostics()
  }
}

function defaultReport() {
  ensureStarted()
  if (cachedReport === null) throw new Error('defaultReport failed to initialize')
  return cachedReport
}

function clientReport() {
  ensureStarted()
  if (cachedClientPromise === null) throw new Error('clientReport failed to initialize')
  return cachedClientPromise
}

test('tests-typecheck：测试件棘轮在基线内（只降不升；新文件零诊断）', () => {
  assert.ok(existsSync(BASELINE_PATH), '基线件缺席：checks/checkjs-baseline.json')
  const baseline = loadBaseline()
  const { counts, fileCount, samples } = defaultReport()
  assert.ok(fileCount >= 200, `防空语料：tsconfig.tests.json 只匹配到 ${fileCount} 个文件`)
  const verdict = judgeRatchet(counts, baseline)
  const lines = [
    ...verdict.regressions.map((r) => `回归 ${r.file}: ${r.baseline} → ${r.current}`),
    ...verdict.newFiles.map((n) => `新文件 ${n.file}: ${n.count} 条（新文件须零诊断）`),
  ]
  assert.ok(
    verdict.ok,
    `checkJs 棘轮红了（当前 ${verdict.total} / 基线 ${verdict.baselineTotal}）：\n${lines.join('\n')}\n`
    + `修法：新写入的测试件必须零诊断；确属既有历史项则修掉后跑 node tools/test/checkjs-baseline.mjs --lower 降基线（拒绝上调）。\n`
    + `样例：\n${samples.slice(0, 8).join('\n')}`,
  )
})

test('tests-typecheck：tsconfig.tests.json 的 include 根与 INCLUDE_ROOTS 同源（两处不同步即红）', async () => {
  const { readFileSync } = await import('node:fs')
  const { dirname, resolve } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
  const raw = readFileSync(join(root, 'tsconfig.tests.json'), 'utf8')
  const includeBlock = /"include"\s*:\s*\[([\s\S]*?)\]/.exec(raw)
  assert.ok(includeBlock !== null, 'tsconfig.tests.json 缺 include 段')
  const globs = [...includeBlock[1].matchAll(/"([^"]+)"/g)].map((m) => m[1])
  const roots = [...new Set(globs.map((glob) => glob.split('/**')[0]))]
  assert.deepEqual([...roots].sort(), [...INCLUDE_ROOTS].sort(),
    'tsconfig.tests.json 的 include 根与 checkjs-ratchet INCLUDE_ROOTS 不一致——改一处须同改另一处')
})

test('tests-typecheck：客户端测试面棘轮（tsconfig.tests-client.json；只降不升；新文件零诊断）', async () => {
  assert.ok(existsSync(CLIENT_BASELINE_PATH), '客户端基线件缺席：checks/checkjs-client-baseline.json')
  const baseline = loadBaseline(CLIENT_BASELINE_PATH)
  const { counts, fileCount, samples } = await clientReport()
  assert.ok(fileCount >= 80, `防空语料：tsconfig.tests-client.json 只匹配到 ${fileCount} 个文件`)
  const verdict = judgeRatchet(counts, baseline)
  const lines = [
    ...verdict.regressions.map((r) => `回归 ${r.file}: ${r.baseline} → ${r.current}`),
    ...verdict.newFiles.map((n) => `新文件 ${n.file}: ${n.count} 条（新文件须零诊断）`),
  ]
  assert.ok(
    verdict.ok,
    `客户端 checkJs 棘轮红了（当前 ${verdict.total} / 基线 ${verdict.baselineTotal}）：\n${lines.join('\n')}\n`
    + `修法：新写入的 tests/cockpit/**/* 测试与夹具必须零诊断；存量历史项修掉后跑 node tools/test/checkjs-baseline.mjs --client --lower 降基线。\n`
    + `样例：\n${samples.slice(0, 8).join('\n')}`,
  )
  assert.deepEqual(CLIENT_INCLUDE_ROOTS, ['tests/cockpit'])
})

test('tests-typecheck：判据本身（合成输入）——回归 / 新文件 / 总量三条都咬人', () => {
  const baseline = { total: 3, files: { 'tests/run/a.spec.mjs': 2, 'tests/run/b.spec.mjs': 1 } }

  // 干净：与基线一致
  const clean = new Map([['tests/run/a.spec.mjs', 2], ['tests/run/b.spec.mjs', 1]])
  assert.equal(judgeRatchet(clean, baseline).ok, true)

  // 回归：已登记文件涨了
  const worse = new Map([['tests/run/a.spec.mjs', 3], ['tests/run/b.spec.mjs', 1]])
  const reg = judgeRatchet(worse, baseline)
  assert.equal(reg.ok, false, '已登记文件诊断数上升必须红')
  assert.deepEqual(reg.regressions, [{ file: 'tests/run/a.spec.mjs', baseline: 2, current: 3 }])

  // 新文件带病：不在基线里的文件不许有任何诊断
  const newcomer = new Map([...clean, ['tests/run/new.spec.mjs', 1]])
  const added = judgeRatchet(newcomer, baseline)
  assert.equal(added.ok, false, '新文件有诊断必须红')
  assert.deepEqual(added.newFiles, [{ file: 'tests/run/new.spec.mjs', count: 1 }])

  // 新文件干净：放行
  assert.equal(judgeRatchet(new Map([...clean, ['tests/run/new.spec.mjs', 0]]), baseline).ok, true)

  // 下降：放行，且 nextBaseline 接受下调
  const better = new Map([['tests/run/a.spec.mjs', 1], ['tests/run/b.spec.mjs', 1]])
  assert.equal(judgeRatchet(better, baseline).ok, true)
  const down = nextBaseline(better, baseline)
  assert.equal(down.accepted, true)
  assert.equal(down.next.total, 2)

  // 只许降：与基线持平或上涨时 nextBaseline 拒绝重写（防「刷新即通过」）
  assert.equal(nextBaseline(clean, baseline).accepted, false, '总量未降时不得重写基线')
  assert.equal(nextBaseline(worse, baseline).accepted, false, '有回归时不得重写基线')
})

test('tests-typecheck：tsc 文本解析只认 include 根（闭包拉进来的 vendor / pack src 不计入棘轮）', () => {
  const text = [
    "tests/run/a.spec.mjs(1,2): error TS2345: bad",
    "tests/cockpit/x.spec.mjs(3,4): error TS2345: 平面外的 DOM 面不计入",
    "vendor/dsh/packages/core/agent-loop/src/index.ts(5,6): error TS2322: 闭包噪声不计入",
    "packages/deep-research-pack/src/client/index.ts(7,8): error TS6142: 闭包噪声不计入",
  ].join('\n')
  const counts = parseTsDiagnostics(text)
  assert.deepEqual([...counts.keys()], ['tests/run/a.spec.mjs'])
  assert.equal(counts.get('tests/run/a.spec.mjs'), 1)
})

test('tests-typecheck：防空语料——include 根下的文件数足够（收窄范围即红）', () => {
  const { counts, fileCount } = defaultReport()
  assert.ok(INCLUDE_ROOTS.length >= 8, 'include 根少于 8 个——范围被收窄')
  assert.ok(counts.size >= 50, `有诊断的文件数骤降到 ${counts.size}——解析或路径口径坏了`)
  assert.ok(fileCount >= 200, `入面文件数骤降到 ${fileCount}——tsconfig include 被收窄`)
})

test('tests-typecheck：结构性平面豁免不许腐烂（登记件必须存在、且确实仍有诊断；清偿后必须删登记）', async () => {
  const { dirname, join: joinPath, resolve } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

  const missing = [...PLANE_EXEMPT.keys()].filter((rel) => !existsSync(joinPath(root, rel)))
  assert.deepEqual(missing, [], `PLANE_EXEMPT 点名了不存在的件（删件须同 diff 删登记）：\n${missing.join('\n')}`)

  // 免检不许空转：登记件被 inScope 过滤掉了，直接从单次编译产物取 rawCounts 复核它确实仍有诊断。
  const { rawCounts: raw } = defaultReport()
  const clean = [...PLANE_EXEMPT.keys()].filter((rel) => !raw.has(rel))
  assert.deepEqual(
    clean, [],
    `这些件已在本面零诊断，却仍留在 PLANE_EXEMPT 里——豁免过期即隐性空洞，请删登记：\n${clean.join('\n')}`,
  )
})
