// path-parity.vendor.spec.ts — DSH fs-local 物理路径差分 + tool-fs 写工具集守卫（Issue 3 / A1）。
//
// 真源：vendor/dsh/packages/fs/fs-local/src/fsio.ts（expandHomePrefix / localFileOperation）与
// vendor/dsh/packages/fs/tool-fs/src/index.ts。pack 侧对应：guards/policy.ts（expandGuardHome /
// normalizeGuardPath）与 journal-wire.ts#WRITE_TOOLS。用 18 组 symlink / ../ / ~ / cwd / 缺失路径
// 对账物理 targetKey，防止两边路径语义悄悄漂移；并断言 tool-fs 写工具集 ⊆ WRITE_TOOLS。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { isAbsolute, join, posix, resolve } from 'node:path'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import * as toolFs from '../../vendor/dsh/packages/fs/tool-fs/src/index.ts'
import { expandHomePrefix, localFileOperation } from '../../vendor/dsh/packages/fs/fs-local/src/fsio.ts'
import { expandGuardHome, normalizeGuardPath } from '../../packages/deep-research-pack/src/guards/policy.ts'
import { WRITE_TOOLS } from '../../packages/deep-research-pack/src/lib/events/journal-wire.ts'

test('expandHomePrefix 与 expandGuardHome 的 ~ 展开语义逐例一致', () => {
  const original = process.env.HOME
  process.env.HOME = homedir()
  try {
    const cases = ['~', '~/', '~/a/b', '~/../sibling', '~user/x', '/abs/~/x', '~\\win']
    for (const raw of cases) {
      assert.equal(expandGuardHome(raw), expandHomePrefix(raw), `~ 展开差分：${raw}`)
    }
  } finally {
    if (original === undefined) delete process.env.HOME
    else process.env.HOME = original
  }
})

test('18 组 symlink / ../ / cwd / 缺失路径：pack normalizeGuardPath 与 vendor resolveLocalTarget 物理目标一致', async () => {
  const base = mkdtempSync(join(tmpdir(), 'dr-path-parity-'))
  try {
    const ws = join(base, 'ws')
    const outside = join(base, 'outside')
    mkdirSync(join(ws, 'drt_demo', 'final'), { recursive: true })
    mkdirSync(join(ws, 'sub'), { recursive: true })
    mkdirSync(join(ws, 'real-dir'), { recursive: true })
    mkdirSync(outside, { recursive: true })
    writeFileSync(join(ws, 'plain.txt'), 'plain\n')
    writeFileSync(join(ws, 'sub', 'nested.txt'), 'nested\n')
    writeFileSync(join(ws, 'drt_demo', 'final', 'v1.md'), '# final\n')
    writeFileSync(join(ws, 'real-dir', 'file.md'), '# real\n')
    writeFileSync(join(outside, 'out.md'), '# outside\n')
    symlinkSync(join(ws, 'real-dir'), join(ws, 'link-dir'))
    symlinkSync(join(ws, 'plain.txt'), join(ws, 'link-file'))
    symlinkSync(outside, join(ws, 'escape'))
    const wsLink = join(base, 'ws-link')
    symlinkSync(ws, wsLink)

    const cases: Array<{ raw: string; cwd: string }> = [
      { raw: 'drt_demo/final/v1.md', cwd: ws },
      { raw: './drt_demo/final/v1.md', cwd: ws },
      { raw: 'drt_demo/../drt_demo/final/v1.md', cwd: ws },
      { raw: 'sub/nested.txt', cwd: ws },
      { raw: 'link-file', cwd: ws },
      { raw: 'link-dir/file.md', cwd: ws },
      { raw: 'link-dir/../link-dir/file.md', cwd: ws },
      { raw: 'plain.txt', cwd: ws },
      { raw: 'new-dir/new-file.md', cwd: ws },
      { raw: 'missing/child.md', cwd: ws },
      { raw: join(ws, 'drt_demo', 'final', 'v1.md'), cwd: ws },
      { raw: join(ws, 'link-file'), cwd: ws },
      { raw: join(outside, 'out.md'), cwd: ws },
      { raw: '../outside/out.md', cwd: ws },
      { raw: 'escape/out.md', cwd: ws },
      { raw: 'link-dir', cwd: ws },
      { raw: 'drt_demo', cwd: ws },
      { raw: 'drt_demo/final/v1.md', cwd: wsLink },
    ]
    assert.equal(cases.length, 18)
    for (const { raw, cwd } of cases) {
      const vendor = await localFileOperation({ op: 'resolve', path: raw, cwd })
      const normalized = normalizeGuardPath(raw, cwd)
      assert.ok(normalized !== null, `normalizeGuardPath 不应拒绝合法路径：${raw}`)
      const packAbs = isAbsolute(normalized)
        ? normalized
        : resolve(realpathSync(cwd), normalized)
      const vendorKey = vendor.real.replaceAll('\\', '/')
      assert.equal(posix.normalize(packAbs.replaceAll('\\', '/')), vendorKey, `物理路径差分：cwd=${cwd} raw=${raw}`)
    }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('tool-fs 真源写工具集 ⊆ journal-wire#WRITE_TOOLS（含 apply_patch）', () => {
  const registered: string[] = []
  const ctx = new Context()
  ctx.provide('tools', {
    register: (tool: { name?: string }) => {
      if (typeof tool.name === 'string') registered.push(tool.name)
      return () => {}
    },
    get: () => undefined,
  })
  ctx.provide('fs', { sandboxMode: undefined })
  ctx.provide('systemPrompt', { section: () => {}, getSectionOrder: () => 0 })
  ctx.provide('workingDirectory', {})
  toolFs.apply(ctx, {
    read: false,
    readImage: false,
    write: true,
    edit: true,
    applyPatch: true,
    readLimit: 10,
    readMaxLineLength: 100,
    readMaxBytes: 1000,
    readStreamMinSize: 1000,
  })
  assert.deepEqual(registered.sort(), ['apply_patch', 'edit', 'write'])
  for (const name of registered) {
    assert.equal(WRITE_TOOLS.has(name), true, `tool-fs 写工具 ${name} 未进 WRITE_TOOLS`)
  }
  assert.equal(WRITE_TOOLS.has('multiedit'), true, '历史超集 multiedit 必须保留')
})
