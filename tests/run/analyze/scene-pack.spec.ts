// scene-pack.spec.mjs — 场景包读取回归（2026-10-21 卫生轮 维度6 高项）。
// scene-capture 的抓取半边自落地后，场景包全仓零消费者（grep 实证——"看见当时页面"只完成了
// 抓取半边，抓了只能人肉逐文件开）。本测试钉读取半边契约：概要如实（缺件标记 / meta 不可
// 解析降级报因，不静默）、mtime 降序、散件与点目录跳过。
// 负例留证 2026-10-21：①模块缺席即红（先写本测试，lib/scene-pack.mjs 后落地）；
//   ②sabotage consoleProblems 计数恒 0 →「概要如实」红；③sabotage 排序方向 →「mtime 降序」红；
//   均还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportSessionZip, listScenePacks, readScenePack, PACK_FILES } from '../../../checks/lib/analyze/scene-pack.mjs'

const fullPack = (dir: string, { at = '2026-10-21T00:00:00Z', url = 'http://x/?token=REDACTED' }: { at?: string; url?: string } = {}) => {
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'page.png'), 'png')
  writeFileSync(join(dir, 'page.html'), '<html></html>')
  writeFileSync(join(dir, 'body.txt'), '页面正文')
  writeFileSync(join(dir, 'console.txt'), '')
  writeFileSync(join(dir, 'meta.json'), JSON.stringify({ url, at, screenshot: 'page.png', consoleProblems: ['a', 'b'], exceptions: ['boom'] }, null, 2))
}

interface ScenePackFileEntry {
  present: boolean
  bytes?: number
}

interface ScenePackMeta {
  url?: string
  at?: string
  screenshot?: string
  consoleProblems?: unknown[]
  exceptions?: unknown[]
}

interface ScenePack {
  name: string
  mtime: number
  files: Record<string, ScenePackFileEntry>
  sessionExportZip: { present: boolean; bytes?: number }
  meta: ScenePackMeta | null
  metaError: string | null
  consoleProblems: number | null
  exceptions: number | null
}

const readPack = readScenePack as (dir: string) => ScenePack | null
const listPacks = listScenePacks as (root: string) => ScenePack[]

test('readScenePack：五件套概要如实（字节/meta 计数/url 脱敏形态），缺件与坏 meta 不静默', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sp-'))
  try {
    const good = join(dir, 'scene-good')
    fullPack(good)
    const p = readPack(good)
    assert.ok(p !== null)
    assert.equal(p.name, 'scene-good')
    for (const f of PACK_FILES) assert.ok(p.files[f]?.present, `${f} 应在场`)
    assert.ok((p.files['page.png']?.bytes ?? 0) > 0, 'page.png 字节数应 >0')
    assert.equal(p.consoleProblems, 2, 'consoleProblems 计数')
    assert.equal(p.exceptions, 1, 'exceptions 计数')
    assert.ok(p.meta !== null)
    assert.equal(p.meta.url, 'http://x/?token=REDACTED')

    // 缺件：只造 meta.json——其余四件如实标缺席
    const poor = join(dir, 'scene-poor')
    mkdirSync(poor)
    writeFileSync(join(poor, 'meta.json'), '{}')
    const q = readPack(poor)
    assert.ok(q !== null)
    assert.equal(q.files['page.png']?.present, false, '缺件应如实标记（不装在场）')
    assert.equal(q.consoleProblems, null, 'meta 无 consoleProblems → null（不猜 0）')

    // meta 不可解析：降级 + 原因，不静默吞掉
    const bad = join(dir, 'scene-bad')
    mkdirSync(bad)
    writeFileSync(join(bad, 'meta.json'), '{oops')
    const r = readPack(bad)
    assert.ok(r !== null)
    assert.equal(r.meta, null)
    assert.ok(r.metaError, 'meta 不可解析应报原因')

    assert.equal(readPack(join(dir, 'absent')), null, '目录缺席 → null（CLI 壳负责 fail-loud 提示）')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('listScenePacks：mtime 降序；散件与点目录跳过；根缺席 = 空数组', () => {
  const dir = mkdtempSync(join(tmpdir(), 'spl-'))
  try {
    const a = join(dir, 'scene-a')
    const b = join(dir, 'scene-b')
    fullPack(a)
    fullPack(b)
    utimesSync(a, new Date('2026-10-19T00:00:00Z'), new Date('2026-10-19T00:00:00Z'))
    utimesSync(b, new Date('2026-10-20T00:00:00Z'), new Date('2026-10-20T00:00:00Z'))
    writeFileSync(join(dir, 'loose-file.txt'), 'x') // 散件不是场景包
    mkdirSync(join(dir, '.hidden')) // 点目录跳过
    const list = listPacks(dir)
    assert.deepEqual(list.map(p => p.name), ['scene-b', 'scene-a'], 'mtime 降序（最新先看）')
    assert.equal(list.length, 2, '散件与点目录不得计入')
    assert.deepEqual(listPacks(join(dir, 'nope')), [], '根缺席 = 空数组（CLI 壳负责提示先抓）')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('readScenePack：可选 --export-zip 产物存在/缺席如实汇报且不破坏五件套契约', () => {
  const dir = mkdtempSync(join(tmpdir(), 'sp-zip-'))
  try {
    const withoutZip = join(dir, 'without-zip')
    fullPack(withoutZip)
    const parsedWithout = readScenePack(withoutZip)
    assert.ok(parsedWithout)
    assert.deepEqual(parsedWithout.sessionExportZip, { present: false })

    const withZip = join(dir, 'with-zip')
    fullPack(withZip)
    writeFileSync(join(withZip, 'session-export.zip'), Buffer.from('PK\x03\x04dummy-zip'))
    const parsed = readScenePack(withZip)
    assert.ok(parsed)
    assert.equal(parsed.sessionExportZip.present, true)
    assert.ok((parsed.sessionExportZip.bytes ?? 0) > 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-07：Blocker 3 修复——DSH session/list 要求 payload.args._request:{} 且 SessionSummary
// 字段名为 sessionId（非 id）；错误响应字段或非 2xx 必须返回 ok=false 并释放响应体，不静默写空包。
test('exportSessionZip：按 DSH session/list {_request:{}} 与 items[0].sessionId 自动导包并覆盖错误/取消路径', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sp-export-'))
  try {
    /** @type {Array<{ url: string, init?: RequestInit }>} */
    const calls = []
    const zipBytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00])
    const outAuto = join(dir, 'auto')
    fullPack(outAuto)

    const cookieHeaderOf = (headers: HeadersInit | undefined): string | undefined => {
      if (headers === undefined) return undefined
      if (headers instanceof Headers) return headers.get('cookie') ?? undefined
      if (Array.isArray(headers)) return headers.find(([k]) => k === 'cookie')?.[1]
      return headers.cookie
    }

    const autoRes = await exportSessionZip({
      targetUrl: 'http://127.0.0.1:4123/?token=secret-tok',
      outDir: outAuto,
      authenticateUrl: async (origin, tok) => origin === 'http://127.0.0.1:4123' && tok === 'secret-tok' ? 'dsh_sid=cookie-ok' : 'bad',
      httpRequest: async (url, init) => {
        calls.push({ url, init })
        if (url.endsWith('/api/session/list')) {
          const bodyText = typeof init?.body === 'string' ? init.body : '{}'
          const parsedBody = JSON.parse(bodyText) as { method?: string; payload?: unknown }
          assert.equal(parsedBody.method, 'session/list')
          assert.deepEqual(parsedBody.payload, { args: { _request: {} } })
          assert.equal(cookieHeaderOf(init?.headers), 'dsh_sid=cookie-ok')
          return {
            ok: true,
            status: 200,
            json: async () => ({ result: { ok: true, value: { items: [{ sessionId: 'sess-live-001' }] } } }),
          }
        }
        assert.equal(url, 'http://127.0.0.1:4123/api/session.export?sessionId=sess-live-001&includeDescendants=true')
        assert.equal(cookieHeaderOf(init?.headers), 'dsh_sid=cookie-ok')
        return {
          ok: true,
          status: 200,
          arrayBuffer: async () => zipBytes.buffer.slice(0),
        }
      },
    })
    assert.deepEqual(autoRes, { ok: true, file: 'session-export.zip', sessionId: 'sess-live-001', bytes: zipBytes.byteLength })
    assert.equal(calls.length, 2)
    const parsedPack = readScenePack(outAuto)
    assert.equal(parsedPack?.sessionExportZip.present, true)
    assert.equal(parsedPack?.sessionExportZip.bytes, zipBytes.byteLength)

    // 优先选择已落盘（blank: false）会话，跳过无日志的空白新标签（blank: true）
    const outPreferNonBlank = join(dir, 'prefer-non-blank')
    fullPack(outPreferNonBlank)
    const nonBlankRes = await exportSessionZip({
      targetUrl: 'http://127.0.0.1:4123/',
      outDir: outPreferNonBlank,
      httpRequest: async (url) => {
        if (url.endsWith('/api/session/list')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              result: {
                ok: true,
                value: {
                  items: [
                    { sessionId: 'sess-blank', blank: true },
                    { sessionId: 'sess-persisted', blank: false },
                  ],
                },
              },
            }),
          }
        }
        assert.equal(url, 'http://127.0.0.1:4123/api/session.export?sessionId=sess-persisted&includeDescendants=true')
        return { ok: true, status: 200, arrayBuffer: async () => zipBytes.buffer.slice(0) }
      },
    })
    assert.equal(nonBlankRes.ok, true)
    assert.equal(nonBlankRes.sessionId, 'sess-persisted')

    // 显式 sessionId：不得发 session/list
    const outExplicit = join(dir, 'explicit')
    fullPack(outExplicit)
    let listCalled = false
    const explicitRes = await exportSessionZip({
      targetUrl: 'http://127.0.0.1:4123/',
      explicitSessionId: 'sess-explicit-99',
      outDir: outExplicit,
      httpRequest: async (url) => {
        if (url.endsWith('/api/session/list')) listCalled = true
        return { ok: true, status: 200, arrayBuffer: async () => zipBytes.buffer.slice(0) }
      },
    })
    assert.equal(listCalled, false)
    assert.equal(explicitRes.ok, true)
    assert.equal(explicitRes.sessionId, 'sess-explicit-99')

    // 负控 ①：旧错误字段 items[0].id（缺失 sessionId）必须 fail-loud 拒绝
    const legacyWrongKey = await exportSessionZip({
      targetUrl: 'http://127.0.0.1:4123/',
      outDir: outExplicit,
      httpRequest: async () => ({
        ok: true,
        status: 200,
        json: async () => ({ result: { ok: true, value: { items: [{ id: 'legacy-wrong-key' }] } } }),
      }),
    })
    assert.equal(legacyWrongKey.ok, false)
    assert.match(legacyWrongKey.reason, /no active session/)

    // 负控 ②：session/list HTTP 500 与 session.export HTTP 404 必须 cancel body 并报状态码
    let listCancelled = 0
    const list500 = await exportSessionZip({
      targetUrl: 'http://127.0.0.1:4123/',
      outDir: outExplicit,
      httpRequest: async () => ({ ok: false, status: 500, body: { cancel: async () => { listCancelled += 1 } } }),
    })
    assert.equal(list500.ok, false)
    assert.equal(list500.status, 500)
    assert.equal(listCancelled, 1)

    let exportCancelled = 0
    const export404 = await exportSessionZip({
      targetUrl: 'http://127.0.0.1:4123/',
      explicitSessionId: 'sess-missing',
      outDir: outExplicit,
      httpRequest: async () => ({ ok: false, status: 404, body: { cancel: async () => { exportCancelled += 1 } } }),
    })
    assert.equal(export404.ok, false)
    assert.equal(export404.status, 404)
    assert.match(export404.reason, /--inspector/)
    assert.equal(exportCancelled, 1)

    // 负控 ③：非法协议 URL
    const badProto = await exportSessionZip({
      targetUrl: 'file:///tmp/page.html',
      outDir: outExplicit,
      httpRequest: async () => { throw new Error('must not request') },
    })
    assert.equal(badProto.ok, false)
    assert.match(badProto.reason, /unsupported protocol/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
