// method-library 写入边界：symlink 拒绝 / 原子 temp+rename / 跨进程锁（BUG-097/098/111）。
// 负例留证 2026-11-12：BUG-111——修复前 readFile/writeFile 跟随 symlink 写外部；
// BUG-098——直接 writeFileSync 截断；BUG-097——读-改-写无锁丢并发条目。
// 还原法 = safeMethodLibraryPath 直接 join；write 直接 writeFileSync；去掉 withMethodLibraryLock。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { accessSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mutateMethodLibrary, readLibraryFile, safeMethodLibraryPath, safeWorkspaceFilePath, withMethodLibraryLock, withWorkspaceFileLock, writeLibraryFileAtomic } from '../../../packages/deep-research-pack/src/method-library-io.ts'

const root = () => mkdtempSync(join(tmpdir(), 'method-library-io-'))

test('BUG-111 symlink 目标：读/写都拒绝，外部文件不变', () => {
  const dir = root(); const outside = root()
  try {
    writeFileSync(join(outside, 'secret.md'), 'OUTSIDE ORIGINAL\n')
    symlinkSync(join(outside, 'secret.md'), join(dir, 'method-library.md'))
    assert.throws(() => safeMethodLibraryPath(dir), /symlink|普通文件/)
    assert.throws(() => readLibraryFile(dir), /symlink|普通文件/)
    assert.throws(() =>{  writeLibraryFileAtomic(dir, '# hacked\n') }, /symlink|普通文件/)
    assert.equal(readFileSync(join(outside, 'secret.md'), 'utf8'), 'OUTSIDE ORIGINAL\n')
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }) }
})

test('BUG-098 原子写：正常写入无残留 temp；目标为目录时拒绝', () => {
  const dir = root()
  try {
    writeLibraryFileAtomic(dir, '# 库\n')
    assert.equal(readFileSync(join(dir, 'method-library.md'), 'utf8'), '# 库\n')
    assert.throws(() =>{  accessSync(join(dir, '.method-library.md.tmp-x')) })
    mkdirSync(join(dir, 'as-dir', 'method-library.md'), { recursive: true })
    assert.throws(() =>{  writeLibraryFileAtomic(join(dir, 'as-dir'), 'x') }, /普通文件/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-097 锁：活锁冲突不写；陈旧锁可接管；串行 mutate 不丢条目', () => {
  const dir = root()
  try {
    writeFileSync(join(dir, '.method-library.lock'), '{}')
    assert.throws(() => withMethodLibraryLock(dir, () => 1), /正在进行/)
    utimesSync(join(dir, '.method-library.lock'), new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
    assert.equal(withMethodLibraryLock(dir, () => 1), 1, '陈旧锁应接管')
    // 串行 mutate：后写者看到前写者的文本
    mutateMethodLibrary(dir, text => ({ text: `${text}## A\n`, value: null }))
    const second = mutateMethodLibrary(dir, text => ({ text: `${text}## B\n`, value: text }))
    assert.match(second.before, /## A/)
    assert.match(readLibraryFile(dir), /## A[\s\S]*## B/)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-13：BUG-120（hardlink 读越界）、BUG-114（旧 owner 删新锁）、
// BUG-126（活 pid 旧 mtime 被接管）。还原法 = 去掉 nlink 检查 / release 不校验 token / 只看 mtime。
test('BUG-120 hardlink 目标拒绝读；外部文件不变', () => {
  const dir = root(); const outside = root()
  try {
    writeFileSync(join(outside, 'secret.md'), 'OUTSIDE SECRET\n')
    linkSync(join(outside, 'secret.md'), join(dir, 'method-library.md'))
    assert.throws(() => readLibraryFile(dir), /hardlink|nlink/)
    assert.equal(readFileSync(join(outside, 'secret.md'), 'utf8'), 'OUTSIDE SECRET\n')
  } finally { rmSync(dir, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }) }
})

test('BUG-126 活 pid 锁即使 mtime 旧也不接管；死 pid 可接管', () => {
  const dir = root()
  const lock = join(dir, '.method-library.lock')
  try {
    writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'live', at: new Date().toISOString() }))
    utimesSync(lock, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
    assert.throws(() => withMethodLibraryLock(dir, () => 1), /正在进行/)
    writeFileSync(lock, JSON.stringify({ pid: 999999, token: 'dead', at: new Date().toISOString() }))
    assert.equal(withMethodLibraryLock(dir, () => 1), 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-114 旧 owner 释放不删新 owner 的锁（token 不匹配）', () => {
  const dir = root()
  const lock = join(dir, '.method-library.lock')
  try {
    const result = withMethodLibraryLock(dir, () => {
      writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'new-owner', at: new Date().toISOString() }))
      return 42
    })
    assert.equal(result, 42)
    assert.equal(existsSync(lock), true, '旧 owner 的 finally 不得删新锁')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})


// 负例留证 2026-11-13：BUG-130——活 pid + 1 小时旧锁只报「稍后重试」，无锁路径/恢复入口。
// 还原法 = 活 pid 分支不拼锁路径与处置。
test('BUG-130 活 pid 长龄锁：错误含锁文件路径与删除处置，死 pid 仍可接管', () => {
  const dir = root()
  const lock = join(dir, '.method-library.lock')
  try {
    writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'live', at: new Date(Date.now() - 3600_000).toISOString() }))
    utimesSync(lock, new Date(Date.now() - 3600_000), new Date(Date.now() - 3600_000))
    assert.throws(
      () => withMethodLibraryLock(dir, () => 1),
      error => error instanceof Error && /锁文件/.test(error.message) && /删除/.test(error.message) && /疑似陈旧/.test(error.message),
    )
    writeFileSync(lock, JSON.stringify({ pid: 999999, token: 'dead', at: new Date().toISOString() }))
    assert.equal(withMethodLibraryLock(dir, () => 1), 1)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// W2-5 路径形态矩阵补口（2026-11-13）：空格/CJK/多层缺席目录/空库/目录当文件。
// 现有覆盖 = symlink/hardlink/目录目标；这四格是同一「工作区文件必须是普通文件」契约的邻接形态。
test('路径形态：空格/CJK/多层缺席目录/空库正常；目录当文件拒绝', () => {
  const base = root()
  const dir = join(base, '研究 空间', 'nested', 'deeper')
  try {
    assert.equal(readLibraryFile(dir), '', '缺席库 = 空库，且父目录按需创建')
    writeLibraryFileAtomic(dir, '# 库\n')
    assert.equal(readLibraryFile(dir), '# 库\n')
    assert.equal(safeMethodLibraryPath(dir), join(dir, 'method-library.md'))
    mkdirSync(join(base, 'as-dir', 'method-library.md'), { recursive: true })
    assert.throws(() => readLibraryFile(join(base, 'as-dir')), /普通文件/)
  } finally { rmSync(base, { recursive: true, force: true }) }
})

// 负例留证 2026-12-05：BUG-617——pid<=0 误判存活死锁，且死锁抢占在 check-then-rm 之间存在 TOCTOU 竞态删掉新活锁。
// 红配方：去掉 pid<=0 守卫或去掉 reclaim 重验直接 rmSync → 本例红。
test('BUG-617 withWorkspaceFileLock：pid<=0 不得误判存活，且死锁抢占不得删除并发写入者刚创建的新活锁', () => {
  const dir = root()
  const lock = join(dir, '.method-library.lock')
  try {
    for (const badPid of [0, -1]) {
      writeFileSync(lock, JSON.stringify({ pid: badPid, token: `bad-${badPid}`, at: new Date().toISOString() }))
      assert.equal(withMethodLibraryLock(dir, () => 'taken'), 'taken', `pid=${badPid} 必须视为死锁可抢占`)
    }
    // 模拟 TOCTOU：旧锁是死 pid，但在抢占确认前另一并发者已完成接管并写入新活锁
    writeFileSync(lock, JSON.stringify({ pid: 999999, token: 'stale-token', at: new Date().toISOString() }))
    assert.throws(() => withWorkspaceFileLock(dir, '.method-library.lock', '方法库', () => 'must-not-enter', {
      beforeStaleReclaim: () => {
        writeFileSync(lock, JSON.stringify({ pid: process.pid, token: 'winner-live-token', at: new Date().toISOString() }))
      },
    }), /正在进行/)
    interface LockTokenPayload {
      readonly token?: string
    }
    const current = JSON.parse(readFileSync(lock, 'utf8')) as LockTokenPayload
    assert.equal(current.token, 'winner-live-token', '并发抢占者不得删除已属于另一活进程的锁')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-22：BUG-1000 — safeWorkspaceFilePath 在 ENOENT 分支跳过 containment 允许越界新建文件。
test('BUG-1000 safeWorkspaceFilePath：ENOENT 亦拒绝 ../ 穿越、绝对路径与 symlink 父目录外逃', () => {
  const dir = root(); const outside = root()
  try {
    assert.throws(() => safeWorkspaceFilePath(dir, '../NON_EXISTENT_ESCAPE.md', { createDir: false }), /工作区外|越界|路径/)
    assert.throws(() => safeWorkspaceFilePath(dir, join(outside, 'escape.md'), { createDir: false }), /工作区外|越界|路径|相对文件名/)
    symlinkSync(outside, join(dir, 'symdir'))
    assert.throws(() => safeWorkspaceFilePath(dir, 'symdir/newfile.md', { createDir: false }), /工作区外|越界|symlink/)
    // 正控：工作区内不存在的合法目标仍允许返回
    assert.equal(safeWorkspaceFilePath(dir, 'method-library.md', { createDir: false }), join(dir, 'method-library.md'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-22：BUG-1025 — tryReclaimStaleLock 抢占陈旧 .reclaim 时未核对 dev/ino/token，
// 可删掉并发进程刚创建的新锁（含无 token 坏锁 ABA）；且 lockOwnerOf 跟随 symlink。
test('BUG-1025 withWorkspaceFileLock：symlink 锁拒绝跟随读取，陈旧锁回收核对 dev/ino 不发生 ABA 误删', () => {
  const dir = root(); const outside = root()
  const lock = join(dir, '.method-library.lock')
  const reclaim = `${lock}.reclaim`
  try {
    const outsideTarget = join(outside, 'secret.json')
    writeFileSync(outsideTarget, JSON.stringify({ pid: process.pid, token: 'outside-live' }))
    writeFileSync(lock, JSON.stringify({ pid: 999999, token: 'stale-main', at: new Date().toISOString() }))
    // symlink .reclaim 指向外部文件（活 pid）：lockOwnerOf 必须拒绝 symlink 而非跟随读取
    symlinkSync(outsideTarget, reclaim)
    assert.throws(() => withMethodLibraryLock(dir, () => 1), /symlink|普通文件/)
    rmSync(reclaim, { force: true })

    // ABA：旧坏锁 L0（mtime 超龄、owner=null）在抢占确认窗口被另一进程替换为同内容新文件 L1（新 inode）：
    // 只比 pid/token 会把 L1 误判为 L0 并删掉！核对 dev/ino 后不得删除 L1。
    writeFileSync(lock, '{}')
    utimesSync(lock, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
    let replacedIno: bigint | number | null = null
    assert.throws(() => withWorkspaceFileLock(dir, '.method-library.lock', '方法库', () => 'must-not-enter', {
      beforeStaleReclaim: () => {
        const replacement = join(dir, '.method-library.lock.replacement')
        writeFileSync(replacement, '{}')
        utimesSync(replacement, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
        renameSync(replacement, lock)
        replacedIno = statSync(lock).ino
      },
    }), /正在进行/)
    assert.equal(existsSync(lock), true, 'BUG-1025：ABA 替换后的新锁文件 L1 不得被误删')
    assert.equal(statSync(lock).ino, replacedIno, 'BUG-1025：留存锁必须是替换后的 L1 inode')
  } finally {
    rmSync(dir, { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-22：BUG-1026 — 锁或 .reclaim 为目录时 rmSync 缺少类型检查报 EISDIR 死循环。
test('BUG-1026 withWorkspaceFileLock：锁文件或 .reclaim 为目录时抛出明确可恢复错误而非 EISDIR', () => {
  const dir = root()
  const lock = join(dir, '.method-library.lock')
  try {
    mkdirSync(lock)
    utimesSync(lock, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
    assert.throws(
      () => withMethodLibraryLock(dir, () => 1),
      error => error instanceof Error && !/EISDIR/.test(error.message) && /目录|普通文件/.test(error.message),
    )
    rmSync(lock, { recursive: true, force: true })

    // .reclaim 为目录 + 主锁为陈旧死锁
    writeFileSync(lock, JSON.stringify({ pid: 999999, token: 'dead', at: new Date().toISOString() }))
    mkdirSync(`${lock}.reclaim`)
    utimesSync(`${lock}.reclaim`, new Date(Date.now() - 60_000), new Date(Date.now() - 60_000))
    assert.throws(
      () => withMethodLibraryLock(dir, () => 1),
      error => error instanceof Error && !/EISDIR/.test(error.message) && /目录|普通文件/.test(error.message),
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1091 — safeWorkspaceFilePath 必须拒绝悬垂父目录 symlink 与 Windows UNC/盘符相对路径。
test('BUG-1091 safeWorkspaceFilePath：拒绝悬垂父目录 symlink、UNC 与盘符相对路径', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-bug1091-'))
  try {
    symlinkSync(join(dir, 'nonexistent-outside-target'), join(dir, 'dangling_dir'))
    assert.throws(
      () => safeWorkspaceFilePath(dir, 'dangling_dir/foo.md', { createDir: false }),
      /symlink|工作区外/i,
      '悬垂父目录 symlink 必须拒绝',
    )
    assert.throws(
      () => safeWorkspaceFilePath(dir, '\\\\server\\share\\x', { createDir: false }),
      /相对文件名|工作区外/i,
      'UNC 路径必须拒绝',
    )
    assert.throws(
      () => safeWorkspaceFilePath(dir, 'C:foo.md', { createDir: false }),
      /相对文件名|工作区外/i,
      'Windows 盘符相对路径必须拒绝',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1129 — finally 锁清理遇到 symlink/目录损坏时不得吞掉 fn() 的主返回值或主异常。
test('BUG-1129 withWorkspaceFileLock：锁被替换成目录时不吞掉 fn() 返回值与主异常', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-lock-1129-'))
  const lockPath = join(dir, 'test.lock')
  try {
    const val = withWorkspaceFileLock(dir, 'test.lock', 'test', () => {
      rmSync(lockPath, { force: true })
      mkdirSync(lockPath)
      return 'PRIMARY_OK'
    })
    assert.equal(val, 'PRIMARY_OK', 'BUG-1129：finally 清理失败不得丢弃主返回值')
    rmSync(lockPath, { recursive: true, force: true })
    assert.throws(
      () => withWorkspaceFileLock(dir, 'test.lock', 'test', () => {
        rmSync(lockPath, { force: true })
        mkdirSync(lockPath)
        throw new Error('PRIMARY_ERR')
      }),
      /PRIMARY_ERR/,
      'BUG-1129：finally 清理失败不得掩盖 fn() 的原始异常',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
