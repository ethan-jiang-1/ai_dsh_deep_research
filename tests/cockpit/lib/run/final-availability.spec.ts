// final-availability.spec.ts — 终稿可用性纯判定（BUG-772：present 是历史声明，不是「文件现在还在」）。
//
// 判据矩阵（available / missing / unknown × 真实盘面形态）：本件用**真实临时目录 + 真 fs 读面**
// 取证——bug 本身就是「盘上文件没了观察面还说在」，只有真删、真移才能钉住这个判据：
//   - 记录的终稿文件在盘 → available（含 bundle 被整体移到 archive/ 的邻接变体：靠 D28 桶序找回）；
//   - bundle 或记录的那份文件确实不在 → missing（同 bundle 的其它终稿文件不得冒充，悬空声明不借壳）；
//   - 读面抛错/权限失败/非终稿族路径 → unknown（降级不冒充 missing —— 一次抖动不许把好报告摘下来）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, renameSync, rmSync, statSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Entry, Outcome, Page, RunSource } from '../../../../packages/deep-research-pack/src/lib/run/run-context.ts'
import {
  finalAvailabilityKeyOf,
  probeFinalAvailability,
} from '../../../../packages/deep-research-pack/src/lib/run/final-availability.ts'

const DELIVERED = 'drt_demo/final/readable-v1.md'

const codeOf = (error: unknown): string => {
  const code: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined
  return typeof code === 'string' ? code : ''
}

/** 真 fs 读面：list/stat 直接落盘（keyless：只读/写临时目录，不触网不开进程）。 */
function makeFsRunSource(root: string): RunSource {
  const at = (rel: string): string => join(root, rel)
  return {
    root,
    async list(dir: string): Promise<Outcome<readonly Entry[]>> {
      try {
        const entries = readdirSync(at(dir), { withFileTypes: true })
        return {
          ok: true,
          value: entries.map(entry => ({
            name: entry.name,
            type: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other',
          })),
        }
      } catch (error) {
        const code = codeOf(error)
        if (code === 'ENOENT' || code === 'ENOTDIR') return { ok: false, reason: 'missing' }
        return { ok: false, reason: 'unreadable', detail: String(error) }
      }
    },
    async read(): Promise<Outcome<Page>> {
      return { ok: false, reason: 'missing' }
    },
    async version(path: string): Promise<Outcome<string>> {
      try {
        const info = statSync(at(path))
        if (!info.isFile()) return { ok: false, reason: 'unreadable', detail: 'not a regular file' }
        return { ok: true, value: `${String(info.size)}:${String(info.mtimeMs)}` }
      } catch (error) {
        const code = codeOf(error)
        if (code === 'ENOENT' || code === 'ENOTDIR') return { ok: false, reason: 'missing' }
        return { ok: false, reason: 'unreadable', detail: String(error) }
      }
    },
  }
}

function makeWorkspace(): { readonly root: string; readonly source: RunSource; cleanup(): void } {
  const root = mkdtempSync(join(tmpdir(), 'drp-final-availability-'))
  return { root, source: makeFsRunSource(root), cleanup: () => { rmSync(root, { recursive: true, force: true }) } }
}

function writeFileAt(root: string, rel: string, text = '# file\n'): void {
  const parts = rel.split('/')
  mkdirSync(join(root, ...parts.slice(0, -1)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

test('probeFinalAvailability：记录的那份终稿在盘 → available（真实文件）', async () => {
  const ws = makeWorkspace()
  try {
    writeFileAt(ws.root, DELIVERED, '# 读者版\n')
    assert.deepEqual(await probeFinalAvailability(ws.source, DELIVERED), { state: 'available' })
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability 邻接变体：bundle 整体移入 archive/ 而记录路径仍是根 → 仍 available', async () => {
  const ws = makeWorkspace()
  try {
    writeFileAt(ws.root, DELIVERED, '# 读者版\n')
    mkdirSync(join(ws.root, 'archive'), { recursive: true })
    renameSync(join(ws.root, 'drt_demo'), join(ws.root, 'archive', 'drt_demo'))
    assert.equal((await probeFinalAvailability(ws.source, DELIVERED)).state, 'available', '位置移动不是交付失效')
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability：记录路径自带 archive/ 前缀且文件在盘 → available（带前缀的正向）', async () => {
  const ws = makeWorkspace()
  try {
    writeFileAt(ws.root, 'archive/drt_demo/final/v1.md', '# V1\n')
    assert.equal((await probeFinalAvailability(ws.source, 'archive/drt_demo/final/v1.md')).state, 'available')
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability：记录的文件被删而同 bundle 其它终稿仍在 → missing（不借壳冒充可用）', async () => {
  const ws = makeWorkspace()
  try {
    writeFileAt(ws.root, 'drt_demo/final/v1.md', '# V1\n')
    writeFileAt(ws.root, 'drt_demo/final.md', '# 工作稿\n')
    const answer = await probeFinalAvailability(ws.source, DELIVERED)
    assert.equal(answer.state, 'missing', '记录点名的 readable-v1.md 不在盘，不得拿 v1.md 顶上')
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability：bundle 三处皆无 → missing', async () => {
  const ws = makeWorkspace()
  try {
    assert.equal((await probeFinalAvailability(ws.source, DELIVERED)).state, 'missing')
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability：记录路径带 _abandoned/ 前缀且文件已删 → missing（位置前缀不豁免在场检查）', async () => {
  const ws = makeWorkspace()
  try {
    mkdirSync(join(ws.root, '_abandoned', 'drt_demo', 'final'), { recursive: true })
    assert.equal((await probeFinalAvailability(ws.source, '_abandoned/drt_demo/final/v1.md')).state, 'missing')
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability：读面抛错 → unknown（fail-soft，绝不冒充 missing）', async () => {
  const ws = makeWorkspace()
  try {
    writeFileAt(ws.root, DELIVERED, '# 读者版\n')
    const throwing: RunSource = {
      ...ws.source,
      list: async () => { throw new Error('channel broke') },
    }
    assert.equal((await probeFinalAvailability(throwing, DELIVERED)).state, 'unknown')
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability：stat 权限失败 → unknown（不是 missing）', async () => {
  const ws = makeWorkspace()
  try {
    writeFileAt(ws.root, DELIVERED, '# 读者版\n')
    const denied: RunSource = {
      ...ws.source,
      version: async () => ({ ok: false, reason: 'unreadable', detail: 'permission denied' }),
    }
    assert.equal((await probeFinalAvailability(denied, DELIVERED)).state, 'unknown')
  } finally {
    ws.cleanup()
  }
})

test('probeFinalAvailability：非 run bundle 终稿族路径 → unknown（本模块不据它说缺失）', async () => {
  const ws = makeWorkspace()
  try {
    for (const path of ['notes/drt_demo/final.md', 'drt_demo/plan.md', 'drt_demo/evidence/final.md']) {
      assert.equal((await probeFinalAvailability(ws.source, path)).state, 'unknown', `${path} 不是终稿族，不得判 missing`)
    }
  } finally {
    ws.cleanup()
  }
})

test('finalAvailabilityKeyOf：会话 + 路径唯一，拼接不互相别名', () => {
  assert.notEqual(
    finalAvailabilityKeyOf('s1', 'drt_a/final/v1.md'),
    finalAvailabilityKeyOf('s2', 'drt_a/final/v1.md'),
    '不同会话的同名路径是两条事实',
  )
  assert.notEqual(
    finalAvailabilityKeyOf('s1', 'drt_a/final/v1.md'),
    finalAvailabilityKeyOf('s1', 'drt_a/final/v2.md'),
    '同会话不同版本是两条事实',
  )
  assert.equal(finalAvailabilityKeyOf('s1', 'drt_a/final/v1.md'), finalAvailabilityKeyOf('s1', 'drt_a/final/v1.md'))
})
