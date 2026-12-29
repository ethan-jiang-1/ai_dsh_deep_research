// dev-blackbox.spec.ts — dev 黑匣子脱敏、有界环形缓冲、轮转落盘与耐损回读单测（keyless）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createBlackboxStore,
  normalizeBlackboxEvent,
  readBlackboxTail,
  redactBlackboxText,
} from '../../../checks/lib/channel/dev-blackbox.ts'

test('redactBlackboxText 与 normalizeBlackboxEvent 彻底抹除 token / Bearer / sk- / apiKey / cookie', () => {
  const sample = [
    'GET /?token=secretLaunchTok999&apiKey=myApiKey123',
    'Authorization: Bearer abcdefghijklmnop1234',
    'sk-proj-abcdefghijklmnopqrstuvwxyz0123456',
    'cookie: dsh_session=xyz123',
  ].join(' | ')
  const clean = redactBlackboxText(sample)
  assert.doesNotMatch(clean, /secretLaunchTok999/)
  assert.doesNotMatch(clean, /myApiKey123/)
  assert.doesNotMatch(clean, /abcdefghijklmnop1234/)
  assert.doesNotMatch(clean, /sk-proj-/)
  assert.doesNotMatch(clean, /dsh_session=xyz123/)
  assert.match(clean, /\[REDACTED/)

  const ev = normalizeBlackboxEvent({
    kind: 'http/error',
    url: '/api/foo?token=topsecret999',
    message: 'POST failed with Bearer zzzzzzzzzzzzzzz999',
    detail: {
      apiKey: 'secret-val',
      accessToken: 'accTokSecret111',
      refreshToken: 'refTokSecret222',
      nested: { headers: { authorization: 'Bearer xxxxxxxx12345', 'x-api-key': 'xApiKeySecret333' } },
    },
  }, { defaultPort: 3083, now: 1_700_000_000_000 })
  assert.equal(ev.port, 3083)
  assert.equal(ev.level, 'warn')
  assert.doesNotMatch(
    JSON.stringify(ev),
    /topsecret999|zzzzzzzzzzzzzzz999|secret-val|xxxxxxxx12345|accTokSecret111|refTokSecret222|xApiKeySecret333/,
  )
})

test('createBlackboxStore 环形上限、按体积轮转与 readBlackboxTail 容错回读', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dev-blackbox-test-'))
  try {
    const logPath = join(dir, 'dev-blackbox.jsonl')
    let tick = 1_700_000_000_000
    const store = createBlackboxStore({
      maxEntries: 3,
      logPath,
      maxFileBytes: 1200,
      now: () => (tick += 10),
    })
    for (let i = 1; i <= 12; i += 1) {
      store.record({
        kind: 'ui/alert',
        level: 'error',
        message: `alert-${i} padding-${'x'.repeat(160)}`,
      })
    }
    const snap = store.snapshot()
    assert.equal(snap.totalRecorded, 12)
    assert.equal(snap.buffered, 3, '内存环形缓冲上限=3')
    const ev0 = snap.events[0]
    const ev2 = snap.events[2]
    assert.ok(ev0 !== undefined && ev2 !== undefined)
    assert.match(ev0.message, /^alert-10/)
    assert.match(ev2.message, /^alert-12/)
    assert.ok(snap.rotations >= 1, '超过字节上限必须触发轮转')
    assert.equal(existsSync(`${logPath}.1`), true, '轮转备份文件应存在')

    // 注入半截损坏行模拟进程崩断
    appendFileSync(logPath, '{"broken_json": \n', 'utf8')
    const tail = readBlackboxTail(logPath, { limit: 10 })
    assert.equal(tail.exists, true)
    assert.equal(tail.parseErrors, 1, '损坏行计数而不抛错')
    assert.ok(tail.events.length >= 1)

    const missing = readBlackboxTail(join(dir, 'absent.jsonl'))
    assert.deepEqual(missing, { exists: false, events: [], parseErrors: 0 })

    // 轮转备份也保持完整有效 jsonl
    const backup = readFileSync(`${logPath}.1`, 'utf8').trim().split('\n')
    assert.ok(backup.length >= 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1134 — dev-blackbox 补全 client_secret/access_token/转义引号脱敏与异常时间戳保护。
test('BUG-1134 dev-blackbox：脱敏 client_secret/access_token/转义引号且 1e20 时间戳不抛 RangeError', () => {
  const masked = redactBlackboxText('{"client_secret":"s123","access_token":"t456"} {\\"token\\":\\"esc789\\"}')
  assert.equal(masked.includes('s123'), false, 'client_secret 必须脱敏')
  assert.equal(masked.includes('t456'), false, 'access_token 必须脱敏')
  assert.equal(masked.includes('esc789'), false, '转义 JSON 引号 token 必须脱敏')
  const entry = normalizeBlackboxEvent({ ts: 1e20, kind: 'x', message: 'm' }, { defaultSource: 'host', defaultPort: 3000 })
  assert.ok(entry.iso.length > 0)
})
