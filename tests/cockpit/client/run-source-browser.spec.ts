// run-source-browser 回归 —— `remote.workspaceFiles` → RunSource 的 wire 映射（keyless）。
// 断言：not-found → missing（不是空目录）、空目录 → ok 空值、read 页字段透传、stat → version、
// malformed wire → unreadable；位置/读策略本身由 tests/run/gates/run-context.spec.ts 钉。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { listRuns, openRun } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { browserRunSource, type WorkspaceFilesLike } from '../../../packages/deep-research-pack/src/client/contract/run-source-browser.ts'

type WireNode = string | WireTree
interface WireTree {
  readonly [key: string]: WireNode
}
interface WireOptions {
  readonly errors?: Readonly<Record<string, string>>
  readonly version?: string
  readonly malformed?: 'list' | 'read' | 'stat' | null
}

const ok = <T>(value: T): { readonly ok: true; readonly value: T } => ({ ok: true, value })
const notFound = (): { readonly ok: false; readonly error: { readonly code: string } } => ({ ok: false, error: { code: 'workspace-file/not-found' } })
const failure = (code = 'workspace-file/not-a-directory'): { readonly ok: false; readonly error: { readonly code: string } } => ({ ok: false, error: { code } })

/** 最小 wire 假件：目录 → 条目；文件 → 行数组；stat → version。 */
function wire(
  tree: WireTree,
  { errors = {}, version = 'v-1', malformed = null }: WireOptions = {},
): WorkspaceFilesLike & { readonly calls: Array<[string, string, unknown?]> } {
  const calls: Array<[string, string, unknown?]> = []
  const ROOT = '/ws'
  const nodeAt = (path: string): WireNode | undefined => {
    if (path === '' || path === '.') return tree
    let node: WireNode | undefined = tree
    for (const part of path.split('/').filter(Boolean)) {
      if (node === undefined || typeof node !== 'object') return undefined
      node = node[part]
    }
    return node
  }
  const relativePathOf = (location: { readonly path: string }): string => {
    if (!location.path.startsWith(`${ROOT}/`) && location.path !== ROOT) {
      throw new Error(`wire: WorkspaceFiles 必须收到 ${ROOT} 下的绝对路径，得到 ${location.path}`)
    }
    return location.path === ROOT ? '' : location.path.slice(ROOT.length + 1)
  }
  return {
    calls,
    async list(_sessionId, location) {
      calls.push(['list', location.path])
      const path = relativePathOf(location)
      const errCode = errors[path]
      if (errCode !== undefined) return failure(errCode)
      if (malformed === 'list') return ok({ noEntries: true })
      const node = nodeAt(path)
      if (node === undefined) return notFound()
      if (typeof node === 'string') return failure()
      return ok({ entries: Object.entries(node).map(([name, child]) => ({ name, type: typeof child === 'string' ? 'file' : 'directory' })) })
    },
    async read(_sessionId, location, opts) {
      calls.push(['read', location.path, opts])
      const path = relativePathOf(location)
      const errCode = errors[path]
      if (errCode !== undefined) return failure(errCode)
      if (malformed === 'read') return ok({ text: 1, lines: 'x', eof: null })
      const node = nodeAt(path)
      if (node === undefined) return notFound()
      if (typeof node !== 'string') return failure()
      const lines = node === '' ? [] : node.split('\n')
      if (node.endsWith('\n')) lines.pop()
      const offset = opts.offset ?? 1
      const limit = opts.limit ?? 40
      const slice = lines.slice(offset - 1, offset - 1 + limit)
      return ok({ text: slice.join('\n'), lines: slice.length, eof: offset - 1 + slice.length >= lines.length, version })
    },
    async readBytes(_sessionId, location) {
      calls.push(['readBytes', location.path])
      const path = relativePathOf(location)
      const errCode = errors[path]
      if (errCode !== undefined) return failure(errCode)
      const node = nodeAt(path)
      if (node === undefined) return notFound()
      if (typeof node !== 'string') return failure()
      return ok({ data: new TextEncoder().encode(node), eof: true, version })
    },
    async stat(_sessionId, location) {
      calls.push(['stat', location.path])
      const path = relativePathOf(location)
      const errCode = errors[path]
      if (errCode !== undefined) return failure(errCode)
      if (malformed === 'stat') return ok({ noVersion: true })
      return nodeAt(path) === undefined ? notFound() : ok({ version })
    },
  }
}

test('browserRunSource：openRun 根/archive；空根目录不让位；read/stat 透传', async () => {
  const tree = {
    drt_a: { 'review.md': 'readiness: PASS\n', final: { 'v2.md': 'body v2\n' } },
    archive: { drt_b: { 'final.md': 'archived\n' } },
    drt_empty: {},
  }
  const source = browserRunSource(wire(tree), 'sess-1' as SessionId, () => '/ws')

  const root = await openRun(source, 'drt_a')
  assert.equal(root.ok, true)
  assert.equal(root.value.bucket, 'root')
  assert.ok(root.value.names.has('final'))

  const review = await root.value.read('review.md')
  assert.equal(review.ok, true)
  assert.equal(review.value.text, 'readiness: PASS')
  assert.equal(review.value.version, 'v-1')

  const version = await root.value.version('review.md')
  assert.equal(version.ok, true)
  assert.equal(version.value, 'v-1')

  const empty = await openRun(source, 'drt_empty')
  assert.equal(empty.ok, true)
  assert.equal(empty.value.dir, 'drt_empty')
  assert.equal(empty.value.entries.length, 0)

  const arch = await openRun(source, 'drt_b')
  assert.equal(arch.ok, true)
  assert.equal(arch.value.bucket, 'archive')
})

test('browserRunSource：not-found → missing；其它错误 → unreadable', async () => {
  const source = browserRunSource(wire({ drt_a: {} }, { errors: { 'drt_a/blocked.md': 'workspace-file/outside-workspace' } }), 'sess-1' as SessionId, () => '/ws')
  const opened = await openRun(source, 'drt_a')
  assert.equal(opened.ok, true)

  const missing = await opened.value.read('nope.md')
  assert.equal(missing.ok, false)
  assert.equal(missing.reason, 'missing')

  const blocked = await opened.value.read('blocked.md')
  assert.equal(blocked.ok, false)
  assert.equal(blocked.reason, 'unreadable')
  assert.match(blocked.detail ?? '', /outside-workspace/)

  const ghost = await openRun(source, 'drt_ghost')
  assert.equal(ghost.ok, false)
  assert.equal(ghost.reason, 'missing')
})

test('browserRunSource：malformed wire 一律 unreadable（不猜）', async () => {
  const listBad = browserRunSource(wire({ drt_a: {} }, { malformed: 'list' }), 'sess-1' as SessionId, () => '/ws')
  const opened = await openRun(listBad, 'drt_a')
  assert.equal(opened.ok, false)
  assert.equal(opened.reason, 'unreadable')

  const readBad = browserRunSource(wire({ drt_a: { 'x.md': 'x' } }, { malformed: 'read' }), 'sess-1' as SessionId, () => '/ws')
  const view = await openRun(readBad, 'drt_a')
  assert.equal(view.ok, true)
  const read = await view.value.read('x.md')
  assert.equal(read.ok, false)
  assert.equal(read.reason, 'unreadable')

  const statBad = browserRunSource(wire({ drt_a: { 'x.md': 'x' } }, { malformed: 'stat' }), 'sess-1' as SessionId, () => '/ws')
  const statView = await openRun(statBad, 'drt_a')
  assert.equal(statView.ok, true)
  const version = await statView.value.version('x.md')
  assert.equal(version.ok, false)
  assert.equal(version.reason, 'unreadable')
})

test('browserRunSource：没有根不发明相对路径；切目录后每次请求重新取根', async () => {
  const noRootWire = wire({ drt_a: {} })
  const noRoot = browserRunSource(noRootWire, 'sess-1' as SessionId)
  const opened = await openRun(noRoot, 'drt_a')
  assert.equal(opened.ok, false)
  assert.equal(opened.reason, 'unreadable')
  assert.equal(noRootWire.calls.length, 0, '无根的相对路径请求不得发出 RPC')

  const seen: string[] = []
  const files: WorkspaceFilesLike = {
    list: async (_sessionId, location) => {
      seen.push(location.path)
      return ok({ entries: [] })
    },
    read: async (_sessionId, location) => {
      seen.push(location.path)
      return ok({ text: 'x', lines: 1, eof: true, version: 'v-1' })
    },
    stat: async (_sessionId, location) => {
      seen.push(location.path)
      return ok({ version: 'v-1' })
    },
  }
  let root = '/ws/a'
  const source = browserRunSource(files, 'sess-1' as SessionId, () => root)
  await source.list('')
  root = '/ws/b'
  await source.read('drt_a/final.md', { offset: 1, limit: 10 })
  await source.version('drt_a/final.md')
  assert.deepEqual(seen, ['/ws/a', '/ws/b/drt_a/final.md', '/ws/b/drt_a/final.md'])
})

test('browserRunSource：listRuns 把根空路径映射成 .，无 mtime 时按桶序 + slug', async () => {
  const tree = { drt_a: {}, archive: { drt_b: {} } }
  const source = browserRunSource(wire(tree), 'sess-1' as SessionId, () => '/ws')
  const runs = await listRuns(source)
  assert.equal(runs.ok, true)
  assert.deepEqual(runs.value.map(run => run.slug), ['a', 'b'])
  assert.deepEqual(runs.value.map(run => run.bucket), ['root', 'archive'])
})

// 负例留证 2026-12-27：BUG-1264 —— 行分页 read 丢末尾换行，v3 哈希必须走 readBytes 原始字节。
test('browserRunSource：readBytes 原样返回带末尾换行的 final.md 字节', async () => {
  const raw = '# Final\n\nBound body.\n'
  const source = browserRunSource(wire({ drt_a: { 'final.md': raw } }), 'sess-1' as SessionId, () => '/ws')
  const opened = await openRun(source, 'drt_a')
  assert.equal(opened.ok, true)
  if (!opened.ok) return
  assert.equal(opened.value.readBytes !== undefined, true)
  if (opened.value.readBytes !== undefined) {
    const bytes = await opened.value.readBytes('final.md')
    assert.equal(bytes.ok, true)
    if (bytes.ok) assert.equal(new TextDecoder().decode(bytes.value), raw)
  }
})
