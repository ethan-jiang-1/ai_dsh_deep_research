// session-log 回归 — 组发现契约（findGroup：组过滤盲区的逃生口）。
// 反证（红先行实录，2026-10-21 卫生轮 维度6 件①）：findGroup 未实现时本文件 import 即红——
// 「函数缺席即红」由 import 直接承担；还原后绿。背景：researchWorkspaceGroup 硬过滤
// 'research-workspace'，dev home 982 场冒烟/自测会话（dev-smoke-workspace / runtime-smoke-workspace /
// lib-selftest 组）对 session-events / watch-run 两工具不可见——症状发生在冒烟会话时
// 「刚才发生了什么」统一入口失效。逃生口 = 组名子串发现（findGroup），缺省语义不变。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { decodeSessionLog, findGroup, findSessionDir, readSessionLog, readSessionTextOf, researchWorkspaceGroup, resolveSessionLog, sessionLogsInGroup } from '../../../checks/lib/shared/session-log.ts'
import { decodeZstdFrames } from '../../../packages/deep-research-pack/src/host/zstd-frames.ts'
import { readRawSessionFallback } from '../../../packages/deep-research-pack/src/session-log-fallback.ts'
import { decodeMultiFrameZstd } from '../../../packages/deep-research-pack/src/session-log-fallback.ts'

const mkSessionsRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'session-groups-'))
  for (const g of [
    '--tmp--',
    '--x-dev-smoke-workspace--',
    '--x-research-workspace--',
    '--x-runtime-smoke-workspace-lib-selftest--',
  ]) mkdirSync(join(root, g))
  return root
}

test('findGroup：组名含子串的首个目录（冒烟组可达——盲区逃生口）', () => {
  const root = mkSessionsRoot()
  try {
    assert.equal(findGroup(root, 'dev-smoke-workspace'), '--x-dev-smoke-workspace--')
    assert.equal(findGroup(root, 'lib-selftest'), '--x-runtime-smoke-workspace-lib-selftest--')
    assert.equal(findGroup(root, 'research-workspace'), '--x-research-workspace--')
    assert.equal(findGroup(root, 'smoke-workspace'), '--x-dev-smoke-workspace--', '多组命中取首个（readdir 序）')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('findGroup：无命中 / 根缺席 → undefined（不猜、不静默换组）', () => {
  const root = mkSessionsRoot()
  try {
    assert.equal(findGroup(root, 'no-such-group'), undefined)
  } finally { rmSync(root, { recursive: true, force: true }) }
  assert.equal(findGroup(join(tmpdir(), 'session-groups-absent'), 'research-workspace'), undefined)
})

test('researchWorkspaceGroup：缺省语义不变——仍只在 research-workspace 组里发现（冒烟组在场不劫持）', () => {
  const root = mkSessionsRoot()
  try {
    assert.equal(researchWorkspaceGroup(root), '--x-research-workspace--')
  } finally { rmSync(root, { recursive: true, force: true }) }
  assert.equal(researchWorkspaceGroup(join(tmpdir(), 'session-groups-absent')), undefined)
})

// findSessionDir / readSessionTextOf = 2026-11-04 从六个真模型档消费方收进 canonical 的
// 双形态会话目录发现（旧决定“sessionDirOf 保留本地”的重开；语义逐字保留）。
// 反证：函数缺席时本文件 import 即红；实现后绿。
test('findSessionDir：session-<id> 优先于裸 <id>（形态优先不随组序漂移）', () => {
  const root = mkdtempSync(join(tmpdir(), 'session-dir-'))
  try {
    mkdirSync(join(root, 'group-a', 'session-abc'), { recursive: true })
    mkdirSync(join(root, 'group-b', 'abc'), { recursive: true })
    assert.equal(findSessionDir(root, 'abc'), join(root, 'group-a', 'session-abc'))
    assert.equal(findSessionDir(root, 'missing'), null)
  } finally { rmSync(root, { recursive: true, force: true }) }
  assert.equal(findSessionDir(join(tmpdir(), 'session-dir-absent'), 'abc'), null)
})

test('readSessionTextOf：定位后走 canonical 日志读取；缺件返回空串而不是猜', () => {
  const root = mkdtempSync(join(tmpdir(), 'session-read-'))
  try {
    const dir = join(root, 'group-a', 'abc')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'session.v4.jsonl'), '{"type":"session"}\n')
    assert.equal(readSessionTextOf(root, 'abc'), '{"type":"session"}\n')
    assert.equal(readSessionTextOf(root, 'missing'), '')
  } finally { rmSync(root, { recursive: true, force: true }) }
  assert.equal(readSessionTextOf(join(tmpdir(), 'session-read-absent'), 'abc'), '')
})

// 负例留证 2026-12-23：BUG-1132 — session-log-fallback 解压 Zstd 上限、turn/end 保留原错/缺省 unknown、剥 BOM。
test('BUG-1132 session-log-fallback：Zstd 炸弹有界截断、turn/end 不伪造 completed、首行 BOM 保留 inheritedEventCount', async () => {
  const { buildProjectionSafeEvents } = await import('../../../packages/deep-research-pack/src/session-log-fallback.ts')
  const bomb = zstdCompressSync(Buffer.alloc(10 * 1024 * 1024, 'A'))
  const decoded = decodeMultiFrameZstd(bomb)
  assert.ok(decoded.length < 10 * 1024 * 1024, `BUG-1132：Zstd 解压必须受 maxOutputLength 约束，实际=${decoded.length}`)

  const events = buildProjectionSafeEvents(
    { id: 'sess-1132', createdAt: 1000, cwd: '/ws' },
    [{
      type: 'turn/end',
      seq: 1,
      time: 1000,
      data: { turn: 1 },
    }],
    false,
  )
  const turnEnd = events.find(e => e.type === 'turn/end')
  const turnEndData: unknown = turnEnd?.data
  const reason: unknown = typeof turnEndData === 'object' && turnEndData !== null ? Reflect.get(turnEndData, 'reason') : undefined
  assert.notEqual(typeof reason === 'object' && reason !== null ? Reflect.get(reason, 'kind') : undefined, 'completed', 'BUG-1132：缺省 turn/end.reason 不得伪造 completed')

  const root = mkdtempSync(join(tmpdir(), 'slf-bom-1132-'))
  try {
    const dir = join(root, 'grp', 'sess-bom')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'session.v4.jsonl'), '\uFEFF{"type":"session","inheritedEventCount":7}\n{"type":"turn/start","seq":8,"time":1000,"data":{"turn":1}}\n')
    const raw = readRawSessionFallback('sess-bom', { sessionsRoot: root })
    assert.equal(raw?.inheritedEventCount, 7, 'BUG-1132：首行含 BOM 必须保留 inheritedEventCount')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('C4.3 zstd-frames 单源差分：skippable 帧、炸弹上限、坏中间帧 vs 尾截断与两侧对拍', () => {
  const f1 = zstdCompressSync(Buffer.from('{"seq":0}\n', 'utf8'))
  const f2 = zstdCompressSync(Buffer.from('{"seq":1}\n', 'utf8'))
  // 构造合法 Zstd skippable frame (magic=0x184D2A50, size=4, payload="SKIP")
  const skippable = Buffer.alloc(12)
  skippable.writeUInt32LE(0x184d2a50, 0)
  skippable.writeUInt32LE(4, 4)
  skippable.write('SKIP', 8, 'ascii')

  const combined = Buffer.concat([f1, skippable, f2])
  const viaCore = decodeZstdFrames(combined, { requireTrailingNewline: true })
  const viaSession = decodeSessionLog(combined)
  const viaFallback = decodeMultiFrameZstd(combined)
  assert.ok(viaCore !== null && viaSession !== null)
  assert.equal(viaCore.truncatedTail, false)
  assert.equal(viaCore.buffer.toString('utf8'), '{"seq":0}\n{"seq":1}\n')
  assert.equal(viaSession.buffer.toString('utf8'), viaCore.buffer.toString('utf8'))
  assert.equal(viaFallback, '{"seq":0}\n{"seq":1}\n')

  // 尾部截断半帧 → 保留前缀并标 truncatedTail=true
  const truncatedTail = Buffer.concat([f1, f2.subarray(0, 6)])
  const tailRes = decodeSessionLog(truncatedTail)
  assert.ok(tailRes !== null && tailRes.truncatedTail)
  assert.equal(tailRes.buffer.toString('utf8'), '{"seq":0}\n')

  // 中间帧损坏（垃圾字节后仍有合法帧）→ decodeSessionLog 判 null（不可当完整前缀）
  const corruptMiddle = Buffer.concat([f1, Buffer.from([0xde, 0xad, 0xbe, 0xef]), f2])
  assert.equal(decodeSessionLog(corruptMiddle), null)

  // 炸弹上限（maxFrameBytes=64 拦截 256B 载荷）
  const big = zstdCompressSync(Buffer.from(`${'x'.repeat(256)}\n`, 'utf8'))
  assert.equal(decodeZstdFrames(big, { maxFrameBytes: 64, requireTrailingNewline: true })?.buffer.length ?? 0, 0)
})

// 负例留证 2026-12-27：BUG-1266 — checks 读取面必须与 readSessionLog 的 64MiB 原始日志上限对齐，
// 不能沿用 host 默认 8MiB/帧、32MiB/累计把合法的 33MiB 解压日志判成 unreadable。
test('BUG-1266 checks 会话 zstd 解码上限对齐 64MiB 原始日志上限', () => {
  const size = 33 * 1024 * 1024
  const payload = Buffer.alloc(size, 0x78)
  payload[payload.length - 1] = 0x0a
  const compressed = zstdCompressSync(payload)
  const hostDefault = decodeZstdFrames(compressed, { requireTrailingNewline: true })
  assert.equal(
    hostDefault === null || hostDefault.buffer.length < size,
    true,
    'host 默认 32MiB 上限不能解出整份日志',
  )
  const decoded = decodeSessionLog(compressed)
  assert.ok(decoded !== null)
  assert.equal(decoded.buffer.length, size)
  assert.equal(decoded.truncatedTail, false)

  const dir = mkdtempSync(join(tmpdir(), 'session-zstd-64m-'))
  try {
    const log = join(dir, 'session.v4.jsonl.zstd')
    writeFileSync(log, compressed)
    const read = readSessionLog(log)
    assert.ok(read !== null, 'readSessionLog 必须读回 >32MiB 的合法 zstd 会话')
    assert.equal(read.text.length, size)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1175 / BUG-1193 / BUG-1199 — session-log 路径穿越与 symlink 逃逸拒收。
test('BUG-1175: session-log-fallback refuses symlinks escaping sessionsRoot', () => {
  const base = mkdtempSync(join(tmpdir(), 'r7-sl-'))
  try {
    const sroot = join(base, 'sessions')
    mkdirSync(join(sroot, 'ws1', 'sid1'), { recursive: true })
    const outside = join(base, 'outside.jsonl')
    writeFileSync(outside, JSON.stringify({ type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: 'SECRET_OUTSIDE' }] } }) + '\n')
    symlinkSync(outside, join(sroot, 'ws1', 'sid1', 'session.v4.jsonl'))
    assert.equal(readRawSessionFallback('sid1', { sessionsRoot: sroot }), undefined)
  } finally { rmSync(base, { recursive: true, force: true }) }
})

test('BUG-1193: findSessionDir rejects traversal and empty sessionId', () => {
  const base = mkdtempSync(join(tmpdir(), 'r7-sd-'))
  try {
    const sroot = join(base, 'sessions')
    mkdirSync(join(sroot, 'grp'), { recursive: true })
    writeFileSync(join(base, 'outside'), 'hi')
    for (const bad of ['../../outside', '../../../..', '', '.', '..']) {
      assert.equal(findSessionDir(sroot, bad), null, bad)
    }
  } finally { rmSync(base, { recursive: true, force: true }) }
})

test('BUG-1199: a session-log symlink leaf is not selected or read; a regular log still works', () => {
  const root = mkdtempSync(join(tmpdir(), 'r8w6-slog-'))
  try {
    const sessionsRoot = join(root, 'sessions')
    const sidDir = join(sessionsRoot, 'ws1', 'sid1')
    mkdirSync(sidDir, { recursive: true })
    const outside = join(root, 'outside.jsonl')
    writeFileSync(outside, '{"type":"user/message","secret":"OUTSIDE_SECRET"}\n')
    symlinkSync(outside, join(sidDir, 'session.v4.jsonl'))
    assert.equal(resolveSessionLog(sidDir), join(sidDir, 'session.v4.jsonl'))
    assert.equal(readSessionTextOf(sessionsRoot, 'sid1'), '')
    assert.deepEqual(sessionLogsInGroup(join(sessionsRoot, 'ws1')), [])

    const good = join(sessionsRoot, 'ws1', 'sid2')
    mkdirSync(good, { recursive: true })
    writeFileSync(join(good, 'session.v4.jsonl'), '{"type":"user/message","ok":true}\n')
    assert.ok(readSessionTextOf(sessionsRoot, 'sid2').includes('"ok":true'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})
