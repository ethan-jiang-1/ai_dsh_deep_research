// workspace-files.spec.ts — workspaceFiles 读闭包的降级合同（2026-11-03 P4 拆分）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { createWorkspaceFiles, type WorkspaceFileLocation, type WorkspaceFilesRemote } from '../../../packages/deep-research-pack/src/client/contract/workspace-files.ts'

type ListResult = Awaited<ReturnType<WorkspaceFilesRemote['list']>>
type ReadResult = Awaited<ReturnType<WorkspaceFilesRemote['read']>>
type ReadPage = Extract<ReadResult, { readonly ok: true }>['value']
type ReadOpts = Parameters<WorkspaceFilesRemote['read']>[2]
const ROOT = '/ws/root'
const filesOf = (remote: WorkspaceFilesRemote) => createWorkspaceFiles(remote, () => ROOT)

const signal = new AbortController().signal
const unusedList = async (): Promise<ListResult> => ({ ok: false, error: { code: 'unused' } })
const unusedRead = async (): Promise<ReadResult> => ({ ok: false, error: { code: 'unused' } })
const remoteOf = (
  list: ListResult | null,
  read: ((id: SessionId, location: WorkspaceFileLocation, opts: ReadOpts) => ReadResult) | null,
): WorkspaceFilesRemote => ({
  list: list === null ? unusedList : async () => list,
  read: read === null ? unusedRead : async (id, location, opts) => read(id, location, opts),
})

test('listDir：not-found = 合法空态；其他错误 = null（打 console，不静默）', async () => {
  const missing = filesOf(remoteOf({ ok: false, error: { code: 'workspace-file/not-found' } }, null))
  assert.deepEqual(await missing.listDir(SessionId('s'), '.', signal), [])

  const broken = filesOf(remoteOf({ ok: false, error: { code: 'workspace-file/boom' } }, null))
  const original = console.error
  let logged = 0
  console.error = () => { logged += 1 }
  try {
    assert.equal(await broken.listDir(SessionId('s'), '.', signal), null)
  } finally {
    console.error = original
  }
  assert.ok(logged >= 1, '真故障必须打日志')
})

test('WorkspaceFiles location：相对路径拼当前根、绝对路径直通、无根 fail-closed，且每次请求重新取根', async () => {
  const seen: string[] = []
  const remote: WorkspaceFilesRemote = {
    list: async (_id, location) => {
      seen.push(location.path)
      return { ok: true, value: { entries: [] } }
    },
    read: async (_id, location) => {
      seen.push(location.path)
      return { ok: true, value: { text: 'ok', lines: 1, eof: true } }
    },
  }
  let root = '/ws/a'
  const files = createWorkspaceFiles(remote, () => root)
  assert.deepEqual(await files.listDir(SessionId('s'), '.', signal), [])
  root = '/ws/b'
  assert.equal(await files.readText(SessionId('s'), 'x.md', signal), 'ok')
  assert.equal(await files.readText(SessionId('s'), '/abs/y.md', signal), 'ok')
  assert.deepEqual(seen, ['/ws/a', '/ws/b/x.md', '/abs/y.md'])

  const original = console.error
  let logged = 0
  console.error = () => { logged += 1 }
  try {
    const noRoot = createWorkspaceFiles(remote, () => undefined)
    const before = seen.length
    assert.equal((await noRoot.readPreview(SessionId('s'), 'x.md', signal)).kind, 'error')
    assert.equal((await noRoot.readLibrary(SessionId('s'), 'method-library.md', signal)).kind, 'error')
    assert.equal(await noRoot.readText(SessionId('s'), 'x.md', signal), null)
    assert.equal(await noRoot.listDir(SessionId('s'), 'dir', signal), null)
    assert.equal(seen.length, before, '无根/相对路径绝不能发出 RPC')
    assert.ok(logged >= 2, '无根的 list/read 应显式记日志')
  } finally {
    console.error = original
  }
})

// 负例留证 2026-10-13：BUG-026——旧实现写死单次 40 行读取，超长库尾条目静默截断；
// 改为分页拼到 eof、超 20 页报 error。红配方：去掉 while(!eof) 分页循环 → 第二页 line-2 丢失即红。
test('readLibrary：分页拼到 eof；缺席 = absent；超过 20 页 = error（BUG-026）', async () => {
  let call = 0
  const paged = filesOf(remoteOf(null, () => {
    call += 1
    return call === 1
      ? { ok: true, value: { text: 'line-1', lines: 1, eof: false } }
      : { ok: true, value: { text: 'line-2', lines: 1, eof: true } }
  }))
  assert.deepEqual(await paged.readLibrary(SessionId('s'), 'method-library.md', signal), { kind: 'ok', text: 'line-1\nline-2' })

  const absent = filesOf(remoteOf(null, () => ({ ok: false, error: { code: 'workspace-file/not-found' } })))
  assert.deepEqual(await absent.readLibrary(SessionId('s'), 'method-library.md', signal), { kind: 'absent' })

  const runaway = filesOf(remoteOf(null, () => ({ ok: true, value: { text: 'x', lines: 1, eof: false } })))
  assert.deepEqual(await runaway.readLibrary(SessionId('s'), 'method-library.md', signal), { kind: 'error', detail: 'method-library.md exceeds 20000 lines' })
})

test('readPreview：缺席/畸形/取消 三态如实', async () => {
  const absent = filesOf(remoteOf(null, () => ({ ok: false, error: { code: 'workspace-file/not-found' } })))
  assert.deepEqual(await absent.readPreview(SessionId('s'), 'review.md', signal), { kind: 'absent' })

  const parsedMalformed: unknown = JSON.parse('{"text":1,"eof":"no"}')
  const malformedValue = parsedMalformed as ReadPage
  const malformed = filesOf(remoteOf(null, () => ({ ok: true, value: malformedValue })))
  assert.equal((await malformed.readPreview(SessionId('s'), 'review.md', signal)).kind, 'error')

  const controller = new AbortController()
  controller.abort()
  const cancelled = filesOf({
    list: async () => ({ ok: false, error: {} }),
    read: async () => { throw new Error('aborted') },
  })
  assert.deepEqual(await cancelled.readPreview(SessionId('s'), 'review.md', controller.signal), { kind: 'cancelled' })
})

test('readText：命中返回文本；missingOk 区分空态；真故障/抛错 → null 且打日志', async () => {
  const ok = filesOf(remoteOf(null, () => ({ ok: true, value: { text: 'hello', lines: 1, eof: true } })))
  assert.equal(await ok.readText(SessionId('s'), 'x.md', signal), 'hello')

  const missing = filesOf(remoteOf(null, () => ({ ok: false, error: { code: 'workspace-file/not-found' } })))
  assert.equal(await missing.readText(SessionId('s'), 'x.md', signal, 40, true), null, 'missingOk → 合法空态')
  const original = console.error
  let logged = 0
  console.error = () => { logged += 1 }
  try {
    assert.equal(await missing.readText(SessionId('s'), 'x.md', signal), null, '非 missingOk 仍返回 null')
    assert.ok(logged >= 1, '真故障必须打日志')
    const broken = filesOf({ list: async () => ({ ok: true, value: { entries: [] } }), read: async () => { throw new Error('boom') } })
    assert.equal(await broken.readText(SessionId('s'), 'x.md', signal), null, '抛错不炸页面')
  } finally {
    console.error = original
  }
})

// 负例留证 2026-11-12：BUG-088——>1000 行库必须分页读到 eof，不能固定 1000 行静默短读。
// 还原法 = 配置页签回到 readText(...,1000) / readLibrary 只读一页。
test('BUG-088 readLibrary：1001 行库分两页读到第 1001 行', async () => {
  let call = 0
  const remote: WorkspaceFilesRemote = { list: unusedList, read: async (_id, _location, opts) => {
    call += 1
    const start = opts.offset
    const end = Math.min(1001, start + opts.limit - 1)
    const text = Array.from({ length: end - start + 1 }, (_, i) => `line-${start + i}`).join('\n')
    return { ok: true, value: { text, lines: end - start + 1, eof: end === 1001 } }
  } }
  const result = await filesOf(remote).readLibrary(SessionId('s'), 'method-library.md', signal)
  assert.equal(result.kind, 'ok')
  assert.ok(result.text.includes('line-1001'), '第 1001 行必须读回')
  assert.equal(call, 2)
})

// 负例留证 2026-12-04：BUG-585——workspace-files.ts 对 result.error 与 catch(cause) 用 String(...)，
// 对象错误变成字面量 "[object Object]"。
test('BUG-585 workspace-files：对象型 RPC error 与 reject cause 经 errorDetailOf 提取可读文本（不退化为 [object Object]）', async () => {
  const errObj = { code: 'EACCES', message: 'permission denied on workspace file' }
  const wf = filesOf({
    list: async () => ({ ok: false, error: errObj }),
    read: async () => ({ ok: false, error: errObj }),
  })
  const libErr = await wf.readLibrary(SessionId('s1'), 'method-library.md', signal)
  assert.equal(libErr.kind, 'error')
  assert.doesNotMatch(libErr.detail, /\[object Object\]/, 'BUG-585：readLibrary 不得输出 [object Object]')
  assert.match(libErr.detail, /permission denied/, 'BUG-585：readLibrary 应提取对象 message')

  const prevErr = await wf.readPreview(SessionId('s1'), 'review.md', signal)
  assert.equal(prevErr.kind, 'error')
  assert.doesNotMatch(prevErr.detail, /\[object Object\]/, 'BUG-585：readPreview 不得输出 [object Object]')
  assert.match(prevErr.detail, /permission denied/, 'BUG-585：readPreview 应提取对象 message')

  const thrownWf = filesOf({
    list: unusedList,
    read: async () => { throw { code: 'EIO', detail: 'disk read I/O failure' } },
  })
  const libThrown = await thrownWf.readLibrary(SessionId('s1'), 'method-library.md', signal)
  assert.equal(libThrown.kind, 'error')
  assert.doesNotMatch(libThrown.detail, /\[object Object\]/)
  const prevThrown = await thrownWf.readPreview(SessionId('s1'), 'review.md', signal)
  assert.equal(prevThrown.kind, 'error')
  assert.doesNotMatch(prevThrown.detail, /\[object Object\]/)
})

// 负例留证 2026-11-27：BUG-448——快速切会话时 AbortController 取消旧请求返回的 gateway/cancelled
// 被 listDir / readText 当真故障打进 console.error，污染控制台零报错门。
// 红配方：去掉 workspace-files.ts 的 isCancelled 豁免 → 取消场景打出 console.error 红。
test('BUG-448 workspace-files：gateway/cancelled 与已取消 signal 静默退场不打 console.error，真故障仍 fail-loud', async () => {
  const original = console.error
  const errors: string[] = []
  console.error = (...args) => { errors.push(args.join(' ')) }
  try {
    const cancelledRemote: WorkspaceFilesRemote = {
      list: async () => ({ ok: false, error: { code: 'gateway/cancelled' } }),
      read: async () => ({ ok: false, error: { code: 'gateway/cancelled' } }),
    }
    const wf = filesOf(cancelledRemote)
    assert.equal(await wf.listDir(SessionId('s1'), '.', signal), null)
    assert.equal(await wf.readText(SessionId('s1'), 'research-defaults.json', signal, 40, true), null)
    assert.deepEqual(await wf.readPreview(SessionId('s1'), 'review.md', signal), { kind: 'cancelled' })
    assert.equal(errors.length, 0, `gateway/cancelled 不应打出 console.error，实际：${errors.join(' | ')}`)

    const abortedController = new AbortController()
    abortedController.abort()
    const throwingRemote: WorkspaceFilesRemote = {
      list: async () => { throw new Error('AbortError') },
      read: async () => { throw new Error('AbortError') },
    }
    const wfAborted = filesOf(throwingRemote)
    assert.equal(await wfAborted.listDir(SessionId('s1'), '.', abortedController.signal), null)
    assert.equal(await wfAborted.readText(SessionId('s1'), 'x.md', abortedController.signal), null)
    assert.equal(errors.length, 0, 'signal.aborted 抛错不应打出 console.error')

    // 负控：未取消的真实故障必须继续打 console.error
    const realFail = filesOf({
      list: async () => ({ ok: false, error: { code: 'workspace-file/boom' } }),
      read: async () => ({ ok: false, error: { code: 'workspace-file/boom' } }),
    })
    assert.equal(await realFail.listDir(SessionId('s1'), '.', signal), null)
    assert.equal(await realFail.readText(SessionId('s1'), 'x.md', signal), null)
    assert.equal(errors.length, 2, '真实错误必须保持 fail-loud 记日志')
  } finally {
    console.error = original
  }
})
