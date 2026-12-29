// multi-write-rollback.spec.ts — 原子落盘与多文件事务故障注入回滚测试。
// 覆盖面：
//   1. mcp/src/atomic-fs.ts（atomicWriteFile / atomicWriteJson）在 writeSync/fsyncSync/renameSync 故障及 symlink/hardlink 下不毁原件且零 .tmp 残留；
//   2. packages/deep-research-pack/src/method-library-io.ts（writeWorkspaceFileAtomic / mutateMethodLibrary）故障与 verify 拒绝回滚且零锁/零 .tmp 残留；
//   3. packages/deep-research-pack/src/host/tool-tx.ts（commitFrozenFiles）3 文件批量提交在 writeTemp/rename 故障时全量回滚且保护既有关联文件；
//   4. 负控测试：同一注入故障打到朴素非原子多写 helper 时确实抛错并留下半写/脏状态，证明故障注入真触发。
import assert from 'node:assert/strict'
import {
  closeSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, test, vi } from 'vitest'

type FaultOp = 'writeFileSync' | 'fsyncSync' | 'renameSync' | 'openSync'

interface FaultState {
  armed: boolean
  op: FaultOp | null
  failAtCall: number
  callCount: number
  code: string
  partialWriteBytes: string | null
}

const fault = vi.hoisted((): FaultState => ({
  armed: false,
  op: null,
  failAtCall: 1,
  callCount: 0,
  code: 'ENOSPC',
  partialWriteBytes: null,
}))

function makeErrnoError(code: string, message: string): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(message)
  error.code = code
  return error
}

function maybeTrip(op: FaultOp, onBeforeThrow?: () => void): void {
  if (!fault.armed || fault.op !== op) return
  fault.callCount += 1
  if (fault.callCount !== fault.failAtCall) return
  onBeforeThrow?.()
  throw makeErrnoError(fault.code, `injected ${fault.code} during ${op}`)
}

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    openSync: (...args: Parameters<typeof actual.openSync>) => {
      maybeTrip('openSync')
      return actual.openSync(...args)
    },
    writeFileSync: (...args: Parameters<typeof actual.writeFileSync>) => {
      maybeTrip('writeFileSync', () => {
        if (fault.partialWriteBytes !== null) {
          const target = args[0]
          actual.writeFileSync(target, fault.partialWriteBytes, 'utf8')
        }
      })
      actual.writeFileSync(...args)
    },
    fsyncSync: (...args: Parameters<typeof actual.fsyncSync>) => {
      maybeTrip('fsyncSync')
      actual.fsyncSync(...args)
    },
    renameSync: (...args: Parameters<typeof actual.renameSync>) => {
      maybeTrip('renameSync')
      actual.renameSync(...args)
    },
  }
})

import { atomicWriteFile, atomicWriteJson, errnoCodeOf } from '../../../mcp/src/atomic-fs.ts'
import { commitFrozenFiles } from '../../../packages/deep-research-pack/src/host/tool-tx.ts'
import {
  LIBRARY_FILE,
  mutateMethodLibrary,
  readLibraryFile,
  writeWorkspaceFileAtomic,
} from '../../../packages/deep-research-pack/src/method-library-io.ts'

function disarmFault(): void {
  fault.armed = false
  fault.op = null
  fault.failAtCall = 1
  fault.callCount = 0
  fault.code = 'ENOSPC'
  fault.partialWriteBytes = null
}

function runWithFault<T>(
  config: { readonly op: FaultOp; readonly code: string; readonly failAtCall?: number; readonly partialWriteBytes?: string },
  fn: () => T,
): T {
  fault.armed = true
  fault.op = config.op
  fault.code = config.code
  fault.failAtCall = config.failAtCall ?? 1
  fault.callCount = 0
  fault.partialWriteBytes = config.partialWriteBytes ?? null
  try {
    return fn()
  } finally {
    disarmFault()
  }
}

function naiveNonAtomicMultiWrite(
  dir: string,
  files: ReadonlyArray<{ readonly rel: string; readonly content: string }>,
): void {
  for (const file of files) {
    writeFileSync(join(dir, file.rel), file.content, 'utf8')
  }
}

afterEach(() => {
  disarmFault()
})

test('MCP atomicWriteFile & atomicWriteJson preserve original bytes and leave zero .tmp files on ENOSPC/EIO/EACCES', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-mwr-mcp-'))
  try {
    const target = join(dir, 'job.json')
    const original = `${JSON.stringify({ version: 1, state: 'committed' }, null, 2)}\n`
    atomicWriteJson(target, { version: 1, state: 'committed' })
    assert.equal(readFileSync(target, 'utf8'), original)

    const cases: ReadonlyArray<{ readonly op: FaultOp; readonly code: string; readonly partialWriteBytes?: string }> = [
      { op: 'openSync', code: 'EACCES' },
      { op: 'writeFileSync', code: 'ENOSPC', partialWriteBytes: '{"truncated":' },
      { op: 'fsyncSync', code: 'EIO' },
      { op: 'renameSync', code: 'EACCES' },
    ]
    for (const c of cases) {
      let caught: unknown
      try {
        runWithFault(c, () => { atomicWriteFile(target, '{"version":2,"state":"new"}\n') })
      } catch (error) {
        caught = error
      }
      assert.equal(errnoCodeOf(caught), c.code, `expected ${c.code} for ${c.op}`)
      assert.equal(readFileSync(target, 'utf8'), original, `original bytes corrupted on ${c.op}/${c.code}`)
      assert.deepEqual(readdirSync(dir), ['job.json'], `stray temp file left on ${c.op}/${c.code}`)
    }

    // Retry without fault commits cleanly.
    atomicWriteJson(target, { version: 2, state: 'updated' })
    assert.deepEqual(JSON.parse(readFileSync(target, 'utf8')), { version: 2, state: 'updated' })
    assert.deepEqual(readdirSync(dir), ['job.json'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('MCP atomicWriteFile refuses symlink and hardlink targets without modifying original target bytes', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-mwr-links-'))
  try {
    const realTarget = join(dir, 'real.txt')
    const symTarget = join(dir, 'sym.txt')
    const hardTarget = join(dir, 'hard.txt')
    writeFileSync(realTarget, 'SAFE_ORIGINAL', 'utf8')
    symlinkSync(realTarget, symTarget)
    linkSync(realTarget, hardTarget)

    assert.throws(() => { atomicWriteFile(symTarget, 'OVERWRITE') }, /ATOMIC_WRITE_REFUSED.*symlink/)
    assert.equal(readFileSync(realTarget, 'utf8'), 'SAFE_ORIGINAL')

    assert.throws(() => { atomicWriteFile(hardTarget, 'OVERWRITE') }, /ATOMIC_WRITE_REFUSED.*hardlink/)
    assert.equal(readFileSync(realTarget, 'utf8'), 'SAFE_ORIGINAL')
    assert.deepEqual(readdirSync(dir).sort(), ['hard.txt', 'real.txt', 'sym.txt'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('pack writeWorkspaceFileAtomic & mutateMethodLibrary roll back cleanly with zero stray .tmp or lock files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-mwr-pack-'))
  try {
    const original = '# Method Library\n\n## Alpha\nOriginal body.\n'
    writeWorkspaceFileAtomic(dir, LIBRARY_FILE, original)

    for (const c of [
      { op: 'writeFileSync' as const, code: 'ENOSPC', partialWriteBytes: '# PARTIAL' },
      { op: 'fsyncSync' as const, code: 'EIO' },
      { op: 'renameSync' as const, code: 'EACCES' },
    ]) {
      let caught: unknown
      try {
        runWithFault(c, () => { writeWorkspaceFileAtomic(dir, LIBRARY_FILE, '# Replaced\n') })
      } catch (error) {
        caught = error
      }
      assert.equal(errnoCodeOf(caught), c.code)
      assert.equal(readLibraryFile(dir), original)
      assert.deepEqual(readdirSync(dir), [LIBRARY_FILE], `stray files after ${c.op}/${c.code}`)
    }

    // mutateMethodLibrary rolls back on mid-write fault AND on verify rejection, always releasing lock.
    assert.throws(
      () => runWithFault(
        { op: 'renameSync', code: 'EACCES' },
        () => mutateMethodLibrary(dir, text => ({ text: `${text}\n## Beta\n`, value: 'beta' })),
      ),
      /EACCES/,
    )
    assert.equal(readLibraryFile(dir), original)
    assert.deepEqual(readdirSync(dir), [LIBRARY_FILE])

    assert.throws(
      () => mutateMethodLibrary(dir, text => ({ text: `${text}\n## Invalid\n`, value: 'bad' }), {
        verify: () => { throw new Error('post-write invariant failed') },
      }),
      /post-write invariant failed/,
    )
    assert.equal(readLibraryFile(dir), original)
    assert.deepEqual(readdirSync(dir), [LIBRARY_FILE])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('commitFrozenFiles rolls back all staged temps and committed targets on mid-batch write/rename faults', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-mwr-tx-'))
  try {
    mkdirSync(join(dir, 'final'), { recursive: true })
    const untouchedPath = join(dir, 'final', 'v1.md')
    writeFileSync(untouchedPath, '# v1 immutable\n', 'utf8')

    const batch = [
      { targetRel: 'final/v2.md', tempRel: 'final/.v2.md.tmp', content: '# v2 final\n' },
      { targetRel: 'final/readable-v2.md', tempRel: 'final/.readable-v2.md.tmp', content: '# v2 reader\n' },
      { targetRel: 'final/brief-v2.json', tempRel: 'final/.brief-v2.json.tmp', content: '{"schemaVersion":1}\n' },
    ] as const
    const ops = {
      writeTemp: (tempRel: string, content: string): void => {
        const full = join(dir, tempRel)
        const fd = openSync(full, 'wx', 0o600)
        try {
          writeFileSync(fd, content, 'utf8')
        } finally {
          closeSync(fd)
        }
      },
      rename: (tempRel: string, targetRel: string): void => {
        renameSync(join(dir, tempRel), join(dir, targetRel))
      },
      remove: (rel: string): void => {
        const full = join(dir, rel)
        if (existsSync(full)) unlinkSync(full)
      },
    }

    // Mid-staging fault on file #2 write: temp #1 removed, no v2 targets created, v1 untouched.
    assert.throws(
      () => {
        runWithFault(
          { op: 'writeFileSync', code: 'ENOSPC', failAtCall: 2, partialWriteBytes: '# PART' },
          () => { commitFrozenFiles(batch, ops) },
        )
      },
      /ENOSPC/,
    )
    assert.deepEqual(readdirSync(join(dir, 'final')), ['v1.md'])
    assert.equal(readFileSync(untouchedPath, 'utf8'), '# v1 immutable\n')

    // Mid-commit fault on file #3 rename: v2.md & readable-v2.md rolled back, all temps cleaned, v1 untouched.
    assert.throws(
      () => {
        runWithFault(
          { op: 'renameSync', code: 'EACCES', failAtCall: 3 },
          () => { commitFrozenFiles(batch, ops) },
        )
      },
      /EACCES/,
    )
    assert.deepEqual(readdirSync(join(dir, 'final')), ['v1.md'])
    assert.equal(readFileSync(untouchedPath, 'utf8'), '# v1 immutable\n')

    // Clean retry succeeds completely.
    commitFrozenFiles(batch, ops)
    assert.deepEqual(readdirSync(join(dir, 'final')).sort(), ['brief-v2.json', 'readable-v2.md', 'v1.md', 'v2.md'])
    assert.equal(readFileSync(join(dir, 'final', 'v2.md'), 'utf8'), '# v2 final\n')
    assert.equal(readFileSync(join(dir, 'final', 'readable-v2.md'), 'utf8'), '# v2 reader\n')
    assert.equal(readFileSync(join(dir, 'final', 'brief-v2.json'), 'utf8'), '{"schemaVersion":1}\n')
    assert.equal(readFileSync(untouchedPath, 'utf8'), '# v1 immutable\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('negative control: naive non-atomic multi-write leaves partial/corrupted state under the exact same injected ENOSPC fault', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-mwr-neg-'))
  try {
    writeFileSync(join(dir, 'a.txt'), 'OLD_A', 'utf8')
    writeFileSync(join(dir, 'b.txt'), 'OLD_B', 'utf8')

    assert.throws(
      () => {
        runWithFault(
          { op: 'writeFileSync', code: 'ENOSPC', failAtCall: 2, partialWriteBytes: 'PARTIAL_' },
          () => {
            naiveNonAtomicMultiWrite(dir, [
              { rel: 'a.txt', content: 'NEW_A' },
              { rel: 'b.txt', content: 'NEW_B' },
            ])
          },
        )
      },
      /ENOSPC/,
    )

    // Proves fault injection fired mid-flight and naive non-atomic writes leave torn state (a updated, b corrupted/truncated).
    assert.equal(readFileSync(join(dir, 'a.txt'), 'utf8'), 'NEW_A')
    assert.equal(readFileSync(join(dir, 'b.txt'), 'utf8'), 'PARTIAL_')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
