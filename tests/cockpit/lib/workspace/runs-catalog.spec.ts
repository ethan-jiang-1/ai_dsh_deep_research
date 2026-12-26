// runs-catalog.spec.ts — Research Hub 工作区 run 三位置扫描 + 内置 8 透镜目录测试。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BUILT_IN_LENSES,
  filterLenses,
  filterRunsCatalog,
  preferredFinalPathOf,
  scanRunsCatalog,
} from '../../../../packages/deep-research-pack/src/lib/workspace/runs-catalog.ts'
import type { Entry, Outcome, Page, RunSource } from '../../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import { sha256HexOfText } from '../../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')

type MemoryTreeNode = string | { readonly [key: string]: MemoryTreeNode }

function makeMemoryRunSource(
  tree: Readonly<Record<string, MemoryTreeNode>>,
  errors: Readonly<Record<string, 'unreadable'>> = {},
): RunSource {
  const nodeAt = (rel: string): MemoryTreeNode | undefined => {
    const norm = rel === '.' || rel === '' ? [] : rel.split('/').filter(Boolean)
    let cur: MemoryTreeNode | undefined = tree
    for (const seg of norm) {
      if (cur === undefined || typeof cur !== 'object') return undefined
      cur = cur[seg]
    }
    return cur
  }
  return {
    async list(dir: string): Promise<Outcome<readonly Entry[]>> {
      const key = dir === '' ? '.' : dir
      if (errors[key] === 'unreadable') return { ok: false, reason: 'unreadable', detail: `fail:${key}` }
      const target = nodeAt(dir)
      if (target === undefined || typeof target === 'string') {
        return { ok: false, reason: 'missing', detail: `missing:${key}` }
      }
      return {
        ok: true,
        value: Object.entries(target).map(([name, val]) => ({
          name,
          type: typeof val === 'string' ? ('file' as const) : ('directory' as const),
        })),
      }
    },
    async read(
      path: string,
      opts: { readonly offset: number; readonly limit: number; readonly signal?: AbortSignal } = { offset: 1, limit: 500 },
    ): Promise<Outcome<Page>> {
      if (errors[path] === 'unreadable') return { ok: false, reason: 'unreadable', detail: `fail:${path}` }
      const val = nodeAt(path)
      if (typeof val !== 'string') return { ok: false, reason: 'missing', detail: `missing:${path}` }
      const lines = val.split('\n')
      const start = Math.max(0, (opts.offset ?? 1) - 1)
      const slice = lines.slice(start, start + (opts.limit ?? 500))
      return {
        ok: true,
        value: {
          text: slice.join('\n'),
          lines: slice.length,
          eof: start + slice.length >= lines.length,
        },
      }
    },
    async readBytes(path: string) {
      if (errors[path] === 'unreadable') return { ok: false, reason: 'unreadable' as const, detail: `fail:${path}` }
      const val = nodeAt(path)
      if (typeof val !== 'string') return { ok: false, reason: 'missing' as const, detail: `missing:${path}` }
      return { ok: true, value: new TextEncoder().encode(val) }
    },
    async version(): Promise<Outcome<string>> {
      return { ok: false, reason: 'missing' }
    },
  }
}

test('BUILT_IN_LENSES 与 content/lenses/*.md 一一对应（8 个）', () => {
  const onDisk = readdirSync(join(ROOT, 'packages/deep-research-pack/content/lenses'))
    .filter(f => f.endsWith('.md'))
    .map(f => f.replace(/\.md$/, ''))
    .sort()
  const exported = BUILT_IN_LENSES.map(l => l.id).sort()
  assert.deepEqual(exported, onDisk)
  for (const lens of BUILT_IN_LENSES) {
    assert.ok(lens.pairsWith.length > 0)
  }
})

test('scanRunsCatalog：扫描三位置、提取 question 标题、证据计数与最高版本', async () => {
  const source = makeMemoryRunSource({
    drt_active: {
      'question.md': '# Question\n评估 PostgreSQL vs DuckDB 在本地 OLAP 中的延迟。\n',
      evidence: { 'e1.md': 'ok', 'e2.md': 'ok', '_failed.md': 'skip' },
      final: { 'v1.md': 'draft1', 'v2.md': 'draft2', 'readable-v2.md': 'r2' },
      'final.md': 'main final',
      'delivered.json': JSON.stringify({
        version: 1,
        slug: 'drt_active',
        acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'PASS' },
        present: { path: 'drt_active/final/readable-v2.md', version: 2 },
      }),
      'review.md': '# Review\nreadiness: PASS\n',
      review: {
        'readiness.json': JSON.stringify({
          version: 2,
          readiness: 'PASS',
          conditional: false,
          counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
        }),
      },
    },
    archive: {
      drt_done: {
        'question.md': '# Topic\n归档研究项目\n',
        evidence: { 'a1.md': 'card' },
      },
    },
    _abandoned: {
      drt_old: {
        'question.md': '# Old\n停放研究\n',
      },
    },
  })

  const result = await scanRunsCatalog(source)
  assert.deepEqual(result.dirErrors, [])
  assert.equal(result.runs.length, 3)

  const active = result.runs.find(r => r.slug === 'active')
  assert.equal(active?.location, 'active')
  assert.equal(active?.status, 'delivered')
  assert.equal(active?.title, '评估 PostgreSQL vs DuckDB 在本地 OLAP 中的延迟。')
  assert.equal(active?.evidenceCount, 2)
  assert.equal(active?.latestFinalVersion, 2)
  assert.equal(active?.latestReaderVersion, 2)
  assert.equal(active?.reviewVerdict, 'pass')
  assert.equal(active?.hasFinalMd, true)

  const done = result.runs.find(r => r.slug === 'done')
  assert.equal(done?.location, 'archive')
  assert.equal(done?.status, 'archived')

  const old = result.runs.find(r => r.slug === 'old')
  assert.equal(old?.location, 'abandoned')
  assert.equal(old?.status, 'abandoned')
})

test('scanRunsCatalog：可选桶缺失不报错；目录或关键读失败诚实标记 unreadable', async () => {
  const source = makeMemoryRunSource(
    {
      drt_broken: {
        'question.md': '# Q\n损坏测试\n',
        evidence: { 'e1.md': 'x' },
      },
    },
    {
      archive: 'unreadable',
      'drt_broken/evidence': 'unreadable',
    },
  )

  const result = await scanRunsCatalog(source)
  const [dirError] = result.dirErrors
  assert.equal(result.dirErrors.length, 1)
  assert.ok(dirError)
  assert.equal(dirError.location, 'archive')
  const [brokenRun] = result.runs
  assert.equal(result.runs.length, 1)
  assert.ok(brokenRun)
  assert.equal(brokenRun.status, 'unreadable')
  assert.equal(brokenRun.evidenceCount, null)
  assert.match(brokenRun.error ?? '', /fail:drt_broken\/evidence/)
})

test('filterRunsCatalog 与 filterLenses：按关键词与位置过滤', async () => {
  const source = makeMemoryRunSource({
    drt_alpha: { 'question.md': 'Alpha 研究' },
    archive: { drt_beta: { 'question.md': 'Beta 调研' } },
  })
  const { runs } = await scanRunsCatalog(source)
  assert.equal(filterRunsCatalog(runs, 'alpha').length, 1)
  assert.equal(filterRunsCatalog(runs, '', 'archive').length, 1)
  assert.equal(filterLenses(BUILT_IN_LENSES, 'adversarial').length, 2) // adversarial + quant pairsWith
  assert.equal(filterLenses(BUILT_IN_LENSES, 'regulatory').length, 1)
  assert.equal(filterLenses(BUILT_IN_LENSES, '监管', l => (l.id === 'regulatory' ? '监管与合规' : '')).length, 1)
})

// 负例留证 2026-11-27：BUG-459——RunsView 过去无视 in-disk final 目录，一律硬编码 `${rootPath}/final.md`。
// 红配方：preferredFinalPathOf 退化为永远返回 `${rootPath}/final.md` → 本例红。
test('BUG-459 preferredFinalPathOf：优先选择可读读者版/审计版再回退根 final.md', () => {
  const base = {
    slug: 'demo',
    dirName: 'drt_demo',
    location: 'archive',
    title: 'demo',
    status: 'archived',
    delivered: false,
    evidenceCount: 1,
    reviewVerdict: 'absent',
  }
  assert.equal(
    preferredFinalPathOf({ ...base, rootPath: 'archive/drt_demo', hasFinalMd: true, latestFinalVersion: 2, latestReaderVersion: 2 }),
    'archive/drt_demo/final/readable-v2.md',
  )
  assert.equal(
    preferredFinalPathOf({ ...base, rootPath: '_abandoned/drt_demo', hasFinalMd: true, latestFinalVersion: 3, latestReaderVersion: null }),
    '_abandoned/drt_demo/final/v3.md',
  )
  assert.equal(
    preferredFinalPathOf({ ...base, rootPath: 'drt_demo', hasFinalMd: true, latestFinalVersion: null, latestReaderVersion: null }),
    'drt_demo/final.md',
  )
  assert.equal(
    preferredFinalPathOf({ ...base, rootPath: 'drt_demo', hasFinalMd: false, latestFinalVersion: null, latestReaderVersion: null }),
    null,
  )
})

// 负例留证 2026-12-04：BUG-540——deriveStatus 先判 delivered/verdict 后判 location === 'archive'，
// 导致归档包误标为 delivered/reviewed_pass；红配方：把 archive 判定放回 verdict 之后 → BUG-540 用例红。
test('BUG-540 scanRunsCatalog：archive/ 目录下已交付或审查通过的档案必须保持 status === archived', async () => {
  const source = makeMemoryRunSource({
    drt_live: {
      'question.md': '实时在途交付',
      'delivered.json': JSON.stringify({
        version: 1,
        slug: 'drt_live',
        acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'PASS' },
        present: { path: 'drt_live/final/v1.md', version: 1 },
      }),
      final: { 'v1.md': '# v1' },
      'final.md': '# final',
      'review.md': 'readiness: PASS\n',
    },
    archive: {
      drt_done_arch: {
        'question.md': '归档的已交付报告',
        'delivered.json': JSON.stringify({
          version: 1,
          slug: 'drt_done_arch',
          acceptedAt: '2026-12-01T00:00:00Z',
          gate: { status: 'PASS' },
          present: { path: 'archive/drt_done_arch/final/v1.md', version: 1 },
        }),
        final: { 'v1.md': '# v1', 'readable-v1.md': '# readable' },
        'final.md': '# final',
        'review.md': 'readiness: PASS\n',
      },
      drt_review_arch: {
        'question.md': '归档的已审查未交付报告',
        'final.md': '# draft',
        'review.md': 'readiness: FAIL\n',
      },
    },
  })
  const { runs } = await scanRunsCatalog(source)
  const doneArch = runs.find(r => r.slug === 'done_arch')
  const reviewArch = runs.find(r => r.slug === 'review_arch')
  const liveRun = runs.find(r => r.slug === 'live')
  assert.equal(doneArch?.location, 'archive')
  assert.equal(doneArch?.status, 'archived', 'BUG-540：archive/ 下含 final/review 的 run 必须归类为 archived，不得被覆写为 delivered/reviewed_pass')
  assert.equal(reviewArch?.status, 'archived', 'BUG-540：archive/ 下审查 Fail 的 run 也必须保持 archived')
  assert.equal(liveRun?.status, 'delivered', '正例对照组：工作区根目录下交付物仍为 delivered')
})

// 负例留证 2026-12-04：BUG-573——scanRunsCatalog 仅凭 hasFileEntry(view, 'delivered.json') 即判 delivered=true，
// 损坏 JSON / gate FAIL / slug 不匹配全部伪标为 delivered。
test('BUG-573 scanRunsCatalog：损坏、FAIL 或错 slug 的 delivered.json 不得判为 delivered', async () => {
  const source = makeMemoryRunSource({
    drt_corrupt: {
      'question.md': '坏回执',
      'delivered.json': '{not json',
    },
    drt_failgate: {
      'question.md': '门禁未过回执',
      'delivered.json': JSON.stringify({
        version: 1,
        slug: 'drt_failgate',
        acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'FAIL' },
        present: { path: 'drt_failgate/final/v1.md', version: 1 },
      }),
    },
    drt_wrongslug: {
      'question.md': '错目录回执',
      'delivered.json': JSON.stringify({
        version: 1,
        slug: 'drt_other',
        acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'PASS' },
        present: { path: 'drt_other/final/v1.md', version: 1 },
      }),
    },
  })
  const { runs } = await scanRunsCatalog(source)
  for (const slug of ['corrupt', 'failgate', 'wrongslug']) {
    const row = runs.find(r => r.slug === slug)
    assert.ok(row, `缺少 ${slug}`)
    assert.equal(row.delivered, false, `BUG-573：${slug} 不合法回执不得标记 delivered=true`)
    assert.notEqual(row.status, 'delivered', `BUG-573：${slug} 状态不得伪报 delivered`)
  }
})

// 负例留证 2026-12-20：BUG-887——Hub 盲选 latestReaderVersion，reader v1 遮住更高审计版 v2。
test('BUG-887 preferredFinalPathOf：读者版版本低于审计版时选更高的 final/v2', () => {
  assert.equal(preferredFinalPathOf({
    rootPath: 'drt_demo', hasFinalMd: true, latestFinalVersion: 2, latestReaderVersion: 1,
  }), 'drt_demo/final/v2.md')
  assert.equal(preferredFinalPathOf({
    rootPath: 'drt_demo', hasFinalMd: true, latestFinalVersion: 2, latestReaderVersion: 2,
  }), 'drt_demo/final/readable-v2.md', '同版本仍优先读者版（负控）')
  assert.equal(preferredFinalPathOf({
    rootPath: 'drt_demo', hasFinalMd: true, latestFinalVersion: null, latestReaderVersion: 1,
  }), 'drt_demo/final/readable-v1.md', '只有读者版时仍可选')
})

// 负例留证 2026-12-20：BUG-887——scanRunsCatalog 的 deriveStatus 在 verdict fail/conflict 前抢返
// delivered，且不核终稿在盘（delivered.json 有效但 final/ 全部已删仍报 delivered）。
test('BUG-887 scanRunsCatalog：终稿不在盘不得 delivered；fail/conflict 优先于 delivered', async () => {
  const receipt = (slug: string) => JSON.stringify({
    version: 1, slug: `drt_${slug}`, acceptedAt: '2026-12-01T00:00:00Z',
    gate: { status: 'PASS' }, present: { path: `drt_${slug}/final/v1.md`, version: 1 },
  })
  const readinessPass = JSON.stringify({
    version: 2, readiness: 'PASS', conditional: false,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  })
  const source = makeMemoryRunSource({
    drt_gone: { 'question.md': '# Gone\n\nover', 'delivered.json': receipt('gone') },
    drt_fail: {
      'question.md': '# Fail\n\nover', 'delivered.json': receipt('fail'), 'review.md': '# Review\nreadiness: FAIL\n',
      final: { 'v1.md': '# v1' },
    },
    drt_conflict: {
      'question.md': '# Conflict\n\nover', 'delivered.json': receipt('conflict'),
      'review.md': '# Review\nreadiness: FAIL\n',
      review: { 'readiness.json': readinessPass },
      final: { 'v1.md': '# v1' },
    },
  })
  const { runs } = await scanRunsCatalog(source)
  const bySlug = (slug: string) => runs.find(r => r.slug === slug)
  assert.notEqual(bySlug('gone')?.status, 'delivered', 'final 已删盘的合法回执不得报 delivered')
  assert.equal(bySlug('gone')?.status, 'in_progress')
  assert.equal(bySlug('fail')?.reviewVerdict, 'fail')
  assert.equal(bySlug('fail')?.status, 'reviewed_fail', 'verdict fail 必须先于 delivered')
  assert.equal(bySlug('conflict')?.reviewVerdict, 'conflict')
  assert.equal(bySlug('conflict')?.status, 'reviewed_conflict', 'verdict conflict 必须先于 delivered')
})

// 负例留证 2026-12-22：BUG-1036 — preferredFinalPathOf 让孤儿 readable-v3 覆盖 final/v2。
test('BUG-1036 preferredFinalPathOf：孤儿更高 readable-v3 不得覆盖 final/v2', () => {
  assert.equal(preferredFinalPathOf({
    rootPath: 'drt_x', hasFinalMd: false, latestFinalVersion: 2, latestReaderVersion: 3,
  }), 'drt_x/final/v2.md')
})

// 负例留证 2026-12-22：BUG-1039 — review/readiness.json 损坏（invalid）时仍返回 status: 'delivered'。
test('BUG-1039 scanRunsCatalog：readiness.json 损坏时不得返回 delivered', async () => {
  const source = makeMemoryRunSource({
    drt_bad_ready: {
      'question.md': '# Bad\n\nover',
      'delivered.json': JSON.stringify({
        version: 1, slug: 'drt_bad_ready', acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'PASS' }, present: { path: 'drt_bad_ready/final/v1.md', version: 1 },
      }),
      final: { 'v1.md': '# v1' },
      review: { 'readiness.json': '{CORRUPT' },
    },
  })
  const { runs } = await scanRunsCatalog(source)
  const row = runs.find(r => r.slug === 'bad_ready')
  assert.ok(row !== undefined)
  assert.notEqual(row.status, 'delivered', 'BUG-1039：readiness.json 损坏不得返回 delivered')
})

// 负例留证 2026-12-22：BUG-1055 — delivered.json 声明缺失的 v2 时仍把仅存的 v1 标为 delivered。
test('BUG-1055 scanRunsCatalog：delivered.json 声明版本不在盘时不得标为 delivered', async () => {
  const source = makeMemoryRunSource({
    drt_dangling: {
      'question.md': '# Dangling\n\nover',
      'delivered.json': JSON.stringify({
        version: 1, slug: 'drt_dangling', acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'PASS' }, present: { path: 'drt_dangling/final/v2.md', version: 2 },
      }),
      final: { 'v1.md': '# only v1' },
    },
    drt_valid: {
      'question.md': '# Valid\n\nover',
      'delivered.json': JSON.stringify({
        version: 1, slug: 'drt_valid', acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'PASS' }, present: { path: 'drt_valid/final/v2.md', version: 2 },
      }),
      final: { 'v1.md': '# v1', 'v2.md': '# v2' },
    },
  })
  const { runs } = await scanRunsCatalog(source)
  assert.notEqual(runs.find(r => r.slug === 'dangling')?.status, 'delivered', 'BUG-1055：声明 v2 但仅存 v1 不得报 delivered')
  assert.equal(runs.find(r => r.slug === 'valid')?.status, 'delivered', '正控：声明 v2 且 v2 在盘仍报 delivered')
})

// 负例留证 2026-12-23：BUG-1101 — path-only 指向已删 v2.md 不得报 delivered；损坏 delivered.json 不得静默降级为 in_progress。
test('BUG-1101 scanRunsCatalog：path-only 悬空回执与损坏回执均不得静默误报', async () => {
  const source = makeMemoryRunSource({
    drt_path_only_gone: {
      'question.md': '# PathOnly\n\nover',
      'delivered.json': JSON.stringify({
        version: 1, slug: 'drt_path_only_gone', acceptedAt: '2026-12-01T00:00:00Z',
        gate: { status: 'PASS' }, present: { path: 'drt_path_only_gone/final/v2.md' },
      }),
      final: { 'v1.md': '# stale v1' },
    },
    drt_bad_receipt: {
      'question.md': '# BadReceipt\n\nover',
      'delivered.json': '{not json',
      final: { 'v1.md': '# v1' },
    },
  })
  const { runs } = await scanRunsCatalog(source)
  const gone = runs.find(r => r.slug === 'path_only_gone')
  const bad = runs.find(r => r.slug === 'bad_receipt')
  assert.notEqual(gone?.status, 'delivered', 'BUG-1101：path-only 指向缺失 v2.md 不得报 delivered')
  assert.equal(gone?.delivered, false)
  assert.equal(bad?.status, 'unreadable', 'BUG-1101：损坏 delivered.json 必须报 unreadable 而非静默 in_progress')
  assert.ok(bad?.error !== undefined)
})

// 负例留证 2026-12-27：BUG-1264 —— 工作区 run 目录的 reviewVerdict 也要核 v3 final.md 哈希。
test('BUG-1264 scanRunsCatalog：v3 PASS 的 final.md 哈希失配降级 conflict', async () => {
  const draft = '# Final\n\nBound body.\n'
  const sha = await sha256HexOfText(draft)
  const readiness = JSON.stringify({
    version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-27T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: sha, finalRef: 1,
  })
  const treeFor = (finalMd: string) => ({
    drt_x: {
      'question.md': '# X\n\nbody\n',
      'review.md': '# Review\nreadiness: PASS\n',
      review: { 'readiness.json': readiness },
      'final.md': finalMd,
    },
  })
  const good = await scanRunsCatalog(makeMemoryRunSource(treeFor(draft)))
  assert.equal(good.runs.find(r => r.slug === 'x')?.reviewVerdict, 'pass')
  const bad = await scanRunsCatalog(makeMemoryRunSource(treeFor(`${draft} `)))
  assert.equal(bad.runs.find(r => r.slug === 'x')?.reviewVerdict, 'conflict')
})
