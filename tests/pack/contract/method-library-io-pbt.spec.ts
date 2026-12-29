// method-library-io-pbt.spec.ts — 方法库安全写接缝的 fast-check 事务属性（Issue 5 / A1）。
//
// 不变量：① 任意字符串原子写后可逐字节读回；② mutateMethodLibrary 成功后回读 = 目标文本；
//        ③ verify 失败在锁内回滚到修改前盘面；④ 锁内重入显式冲突、退出后锁释放。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import fc from 'fast-check'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  mutateMethodLibrary,
  readLibraryFile,
  withMethodLibraryLock,
  writeLibraryFileAtomic,
} from '../../../packages/deep-research-pack/src/method-library-io.ts'

test('PBT: 任意 UTF-8 文本原子写后 readLibraryFile 逐字节一致且无残留锁/临时文件', () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 300 }), (text) => {
      const dir = mkdtempSync(join(tmpdir(), 'mlio-pbt-'))
      try {
        writeLibraryFileAtomic(dir, text)
        assert.equal(readLibraryFile(dir), text)
        assert.deepEqual(readdirSync(dir).filter(name => name !== 'method-library.md'), [])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }),
    { numRuns: 25 },
  )
})

test('PBT: mutateMethodLibrary 成功落盘、verify 失败回滚、锁内重入冲突且锁必释放', () => {
  fc.assert(
    fc.property(fc.string({ maxLength: 200 }), fc.string({ maxLength: 80 }), (existing, suffix) => {
      const dir = mkdtempSync(join(tmpdir(), 'mlio-pbt-'))
      try {
        if (existing !== '') writeLibraryFileAtomic(dir, existing)
        const first = mutateMethodLibrary(dir, text => ({ text: `${text}${suffix}`, value: suffix }))
        assert.equal(first.before, existing)
        assert.equal(first.after, `${existing}${suffix}`)
        assert.equal(readLibraryFile(dir), `${existing}${suffix}`)

        let rejected = false
        try {
          mutateMethodLibrary(dir, text => ({ text: `${text}BAD`, value: null }), {
            verify: () => { throw new Error('verify rejected') },
          })
        } catch (error) {
          rejected = error instanceof Error && error.message === 'verify rejected'
        }
        assert.equal(rejected, true, 'verify 失败必须抛回')
        assert.equal(readLibraryFile(dir), `${existing}${suffix}`, 'verify 失败必须回滚到修改前盘面')
        assert.deepEqual(readdirSync(dir).filter(name => name !== 'method-library.md'), [], '失败路径也必须清理锁与临时文件')

        withMethodLibraryLock(dir, () => {
          let conflict = false
          try { withMethodLibraryLock(dir, () => 'nested') } catch (error) {
            conflict = error instanceof Error && /另一个.*写入正在进行/.test(error.message)
          }
          assert.equal(conflict, true, '同进程重入必须显式冲突')
        })
        assert.deepEqual(readdirSync(dir).filter(name => name !== 'method-library.md'), [])
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }),
    { numRuns: 20 },
  )
})
