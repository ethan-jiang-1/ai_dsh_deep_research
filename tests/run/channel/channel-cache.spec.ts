// tests/run/channel/channel-cache.spec.ts — 启动加速缓存的 keyless 契约
// （checks/lib/channel/channel-cache.ts；2026-11-05 实测：漂移门 5.1s + 探针 12s 是热启动的主要开销）。
//
// 负例留证 2026-11-21：BUG-327——把共享构造器的 mcp 丢掉 → 「MCP on/off 不得同键」红；还原 → 绿。
// 立的规矩：缓存只省重复计算，不改变判据——键必须含身份（web pid + pack 指纹），
// 只复用 GREEN，TTL 外/键不符/时间戳坏一律 miss。反证：把 probeCacheHit 的 GREEN 过滤或
// key 比较删掉 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  PROBE_CACHE_TTL_MS,
  collectPackEntries,
  packFingerprint,
  probeCacheHit,
  probeCacheKey,
  importClosureHash,
  probeIdentityOf,
  probeCacheKeyOf,
  writeJsonAtomic,
  readShippedCache,
  writeShippedCache,
} from '../../../checks/lib/channel/channel-cache.ts'

const entry = (rel: string, size: number, mtimeMs: number) => ({ rel, size, mtimeMs })

test('packFingerprint：与遍历顺序无关，随 rel/size/mtime 变化', () => {
  const a = [entry('a.js', 10, 1000), entry('b/c.md', 20, 2000)]
  const b = [entry('b/c.md', 20, 2000), entry('a.js', 10, 1000)]
  assert.equal(packFingerprint(a), packFingerprint(b))
  assert.notEqual(packFingerprint(a), packFingerprint([entry('a.js', 11, 1000), entry('b/c.md', 20, 2000)]))
  assert.notEqual(packFingerprint(a), packFingerprint([entry('a.js', 10, 1001), entry('b/c.md', 20, 2000)]))
  assert.notEqual(packFingerprint(a), packFingerprint([entry('a.js', 10, 1000), entry('b/d.md', 20, 2000)]))
})

test('collectPackEntries：收集嵌套文件、跳过 node_modules 与 .git', () => {
  const root = mkdtempSync(join(tmpdir(), 'channel-cache-'))
  writeFileSync(join(root, 'package.json'), '{}')
  mkdirSync(join(root, 'presets'))
  writeFileSync(join(root, 'presets', 'lead.yml'), 'x')
  mkdirSync(join(root, 'node_modules'))
  writeFileSync(join(root, 'node_modules', 'ignored.js'), 'x')
  mkdirSync(join(root, '.git'))
  writeFileSync(join(root, '.git', 'ignored'), 'x')
  const rels = collectPackEntries(root).map(e => e.rel).sort((a, b) => a.localeCompare(b))
  assert.deepEqual(rels, ['package.json', 'presets/lead.yml'])
})

test('发布清单缓存：roundtrip / 键不符 miss / 损坏 miss', () => {
  const dir = mkdtempSync(join(tmpdir(), 'channel-cache-'))
  const path = join(dir, 'pack-shipped.json')
  writeShippedCache(path, 'k1', ['a.js', 'b.md'])
  assert.deepEqual(readShippedCache(path, 'k1'), ['a.js', 'b.md'])
  assert.deepEqual(readdirSync(dir), ['pack-shipped.json'], 'atomic publication leaves no partial temp artifact')
  assert.equal(readShippedCache(path, 'k2'), null)
  writeFileSync(path, '{not json')
  assert.equal(readShippedCache(path, 'k1'), null)
})

test('probeCacheKey：pid 顺序无关、可省略（冷启动跨重启复用）、runtime 参与身份', () => {
  assert.equal(
    probeCacheKey({ pids: ['12', '11'], packFingerprint: 'f', runtime: 'r' }),
    probeCacheKey({ pids: ['11', '12'], packFingerprint: 'f', runtime: 'r' }),
  )
  assert.notEqual(
    probeCacheKey({ pids: ['11'], packFingerprint: 'f', runtime: 'r' }),
    probeCacheKey({ pids: ['11'], packFingerprint: 'g', runtime: 'r' }),
  )
  // 省略 pids = 不绑进程（冷启动也能命中同一份 pack+runtime 的最近 GREEN）
  assert.equal(probeCacheKey({ packFingerprint: 'f', runtime: 'r' }), probeCacheKey({ pids: null, packFingerprint: 'f', runtime: 'r' }))
  assert.match(probeCacheKey({ packFingerprint: 'f', runtime: 'r' }), /^any@f@r$/)
  assert.notEqual(
    probeCacheKey({ packFingerprint: 'f', runtime: 'r1' }),
    probeCacheKey({ packFingerprint: 'f', runtime: 'r2' }),
  )
})

test('probeCacheHit：只认 GREEN + 键相符 + TTL 内', () => {
  const now = Date.parse('2026-11-05T10:00:00.000Z')
  const fresh = { key: 'k', level: 'GREEN', at: '2026-11-05T09:59:50.000Z' }
  assert.deepEqual(probeCacheHit({ entry: fresh, key: 'k', now }), { hit: true, ageMs: 10_000 })
  assert.equal(probeCacheHit({ entry: fresh, key: 'other', now }).hit, false)
  assert.equal(probeCacheHit({ entry: { ...fresh, level: 'RED' }, key: 'k', now }).hit, false)
  assert.equal(probeCacheHit({ entry: { ...fresh, level: 'NOT-RUN' }, key: 'k', now }).hit, false)
  assert.equal(probeCacheHit({ entry: { ...fresh, at: 'not-a-date' }, key: 'k', now }).hit, false)
  assert.equal(probeCacheHit({ entry: null, key: 'k', now }).hit, false)
})

test('probeCacheHit：TTL 外与未来时间戳都 miss', () => {
  const now = Date.parse('2026-11-05T10:00:00.000Z')
  const old = { key: 'k', level: 'GREEN', at: new Date(now - PROBE_CACHE_TTL_MS - 1).toISOString() }
  assert.equal(probeCacheHit({ entry: old, key: 'k', now }).hit, false)
  const future = { key: 'k', level: 'GREEN', at: new Date(now + 60_000).toISOString() }
  assert.equal(probeCacheHit({ entry: future, key: 'k', now }).hit, false)
  assert.equal(
    probeCacheHit({ entry: { ...old, at: new Date(now - 1000).toISOString() }, key: 'k', now, ttlMs: 500 }).hit,
    false,
  )
})

// 负例留证 2026-11-11：BUG-065——修复前缓存键只有 pack + runtime，只改 dev overlay/boot-run
// 仍命中旧 GREEN。还原法 = probeCacheKey 忽略 extra、run-driver 不传 devShellFingerprint。
test('BUG-065 probeCacheKey：dev 外壳身份参与键（extra 不同 → miss）', () => {
  const base = { packFingerprint: 'f', runtime: 'r' }
  assert.equal(probeCacheKey(base), 'any@f@r', '无 extra 时保持旧形态（向后兼容）')
  assert.notEqual(
    probeCacheKey({ ...base, extra: 'shell-a' }),
    probeCacheKey({ ...base, extra: 'shell-b' }),
    'dev 外壳指纹不同必须得到不同键',
  )
  assert.equal(probeCacheKey({ ...base, extra: '' }), 'any@f@r', '空 extra 不改变旧键')
})

// ── BUG-259：探针缓存键覆盖驱动 import 闭包 ─────────────────────────────────────
// 负例留证 2026-11-18：BUG-259——从键里去掉驱动闭包或让 importClosureHash 不跟随相对 import → 用例红；还原 → 绿。
test('import 闭包哈希：跟随相对 import/动态 import，内容变则变，同内容稳定（BUG-259）', () => {
  const files = {
    'tools/channel/run-driver.ts': "import { x } from './a.mjs'\nconst y = await import('./b.js')\n",
    'tools/channel/a.mjs': "export { z } from '../shared/c.mjs'\n",
    'tools/channel/b.js': "import './d'\n",
    'tools/channel/d.mjs': 'export const d = 1\n',
    'tools/shared/c.mjs': 'export const z = 1\n',
  }
  const hashOf = (f: Record<string, string>) => importClosureHash({
    root: '/r',
    entry: 'tools/channel/run-driver.ts',
    read: (rel: string): string => {
      const txt = f[rel]
      if (txt === undefined) throw new Error('missing')
      return txt
    },
    exists: (rel: string): boolean => rel in f,
  })
  const base = hashOf(files)
  assert.equal(base, hashOf({ ...files }), '同内容稳定')
  assert.notEqual(base, hashOf({ ...files, 'tools/shared/c.mjs': 'export const z = 2\n' }), '闭包内内容变 → 变')
  assert.notEqual(base, hashOf({ ...files, 'tools/channel/a.mjs': files['tools/channel/a.mjs'] + '// x\n' }), '入口依赖变 → 变')
  assert.notEqual(base, hashOf({ ...files, 'tools/channel/run-driver.ts': files['tools/channel/run-driver.ts'] + '// probe\n' }), '驱动自身变 → 变')
  assert.equal(hashOf({ 'tools/channel/run-driver.ts': '// no imports\n' }).length, 16)
})

// 负例留证 2026-11-19：BUG-308 / BUG-318 / BUG-319——MCP 身份、symlink 入指纹、原子写。
// 负例留证 2026-11-18：BUG-296 / BUG-297 / BUG-298 / BUG-299——身份/内容哈希变化必须 miss。
// ── 缓存身份 ─────────────────────────────────────────────
test('packFingerprint：内容 sha256 变化即变（同 size/mtime 也不行）（BUG-298）', () => {
  const a = [{ rel: 'a.md', size: 10, mtimeMs: 1000, sha256: 'a'.repeat(64) }]
  const b = [{ rel: 'a.md', size: 10, mtimeMs: 1000, sha256: 'b'.repeat(64) }]
  assert.notEqual(packFingerprint(a), packFingerprint(b))
})

test('probeIdentityOf：profile/bootstrap/workspace 任一变化都改变身份（BUG-296 / BUG-297 / BUG-299）', () => {
  const base = probeIdentityOf({ profile: 'deep-research', bootstrap: false, workspace: '/ws' })
  assert.notEqual(base, probeIdentityOf({ profile: 'research', bootstrap: false, workspace: '/ws' }))
  assert.notEqual(base, probeIdentityOf({ profile: 'deep-research', bootstrap: true, workspace: '/ws' }))
  assert.notEqual(base, probeIdentityOf({ profile: 'deep-research', bootstrap: false, workspace: '/other' }))
  assert.equal(base, probeIdentityOf({ profile: 'deep-research', bootstrap: false, workspace: '/ws' }))
})

test('BUG-308：MCP 开关改变 probe 身份', () => {
  const base = probeIdentityOf({ profile: 'p', bootstrap: false, workspace: '/ws', mcp: '0' })
  assert.notEqual(base, probeIdentityOf({ profile: 'p', bootstrap: false, workspace: '/ws', mcp: '1' }))
})

test('BUG-318：symlink 的目标/内容进入 pack 指纹', () => {
  const a = [{ rel: 'link', size: 0, mtimeMs: 0, sha256: 'a'.repeat(64), link: 'target-a' }]
  const b = [{ rel: 'link', size: 0, mtimeMs: 0, sha256: 'a'.repeat(64), link: 'target-b' }]
  assert.notEqual(packFingerprint(a), packFingerprint(b))
})

test('BUG-319：writeJsonAtomic 写入可读 JSON，且不留下临时文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atomic-'))
  try {
    const file = join(dir, 'cache.json')
    writeJsonAtomic(file, { key: 'k', n: 1 })
    assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { key: 'k', n: 1 })
    assert.deepEqual(readdirSync(dir).filter(n => n.endsWith('.tmp')), [])
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-318：collectPackEntries 收录 symlink 并哈希目标内容', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pack-symlink-'))
  try {
    writeFileSync(join(dir, 'target.md'), 'content\n')
    symlinkSync('target.md', join(dir, 'link.md'))
    const entries = collectPackEntries(dir)
    const link = entries.filter(e => e.rel === 'link.md')[0]
    assert.ok(link !== undefined && typeof link.sha256 === 'string', 'symlink 必须入条目')
    assert.equal(link.link, 'target.md')
    assert.match(link.sha256, /^[0-9a-f]{64}$/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-327：probe 缓存键读写同一构造器——MCP 身份必须入键，读写不得各写一份', () => {
  const base = {
    packFingerprint: 'pack', runtime: 'runtime', devShell: 'dev', probeSource: 'source',
    profile: 'lead', bootstrap: false, workspace: '/ws', expectFace: null, requireData: false,
  }
  assert.equal(probeCacheKeyOf({ ...base, mcp: 'on' }), probeCacheKeyOf({ ...base, mcp: 'on' }), '同配置同键')
  assert.notEqual(probeCacheKeyOf({ ...base, mcp: 'on' }), probeCacheKeyOf({ ...base, mcp: '' }), 'MCP on/off 不得同键')
  // 断言参数也在同一个构造器里（旧实现两处内联，任何一处漏字段都会让读写不对称）。
  assert.notEqual(probeCacheKeyOf({ ...base, expectFace: 'A' }), probeCacheKeyOf({ ...base, expectFace: 'B' }))
  assert.notEqual(probeCacheKeyOf({ ...base, requireData: true }), probeCacheKeyOf({ ...base, requireData: false }))
})
