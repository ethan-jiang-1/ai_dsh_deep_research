// 守卫：会 session/create 的 smoke / probe / fixture 录制器必须走隔离沙箱（e2e-sandbox.ts）。
// 背景 = 2026-12-16 用户直派：端到端测试内容混进日常通道的「未分组」。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  E2E_SESSION_WRITER_ALLOWLIST,
  E2E_SESSION_WRITER_SCAN_ROOTS,
  findUnisolatedSessionWriters,
  type SourceEntry,
} from '../../../checks/lib/test-infra/e2e-sandbox-isolation.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function walkSources(dir: string, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git') continue
    const abs = join(dir, ent.name)
    if (ent.isDirectory()) walkSources(abs, out)
    else if (/\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/.test(ent.name)) out.push(abs)
  }
  return out
}

function repoEntries(): SourceEntry[] {
  const files = E2E_SESSION_WRITER_SCAN_ROOTS.flatMap(root => walkSources(join(ROOT, root)))
  return files.map(abs => ({
    path: relative(ROOT, abs).split('\\').join('/'),
    source: readFileSync(abs, 'utf8'),
  }))
}

test('真实树：会 session/create 的测试资产都走隔离沙箱或已登记允许清单', () => {
  const entries = repoEntries()
  assert.ok(entries.length >= 20, `防空语料：扫描源码过少（${entries.length}）`)
  const writers = entries.filter(entry => /['"`]session\/create['"`]/.test(entry.source))
  assert.ok(writers.length >= 10, `防空语料：session/create 脚本过少（${writers.length}）`)
  assert.deepEqual(findUnisolatedSessionWriters(entries), [], '新增会建会话的测试脚本必须调用 createE2ESandbox（或写明允许清单理由）')
})

test('允许清单无常驻空项：每个例外仍存在、仍会建会话、理由非空', () => {
  const entries = repoEntries()
  const byPath = new Map(entries.map(entry => [entry.path, entry.source]))
  for (const [path, reason] of Object.entries(E2E_SESSION_WRITER_ALLOWLIST)) {
    assert.ok(reason.trim().length > 0, `${path} 的允许理由不能为空`)
    const source = byPath.get(path)
    assert.ok(source !== undefined, `允许清单项不在盘上：${path}`)
    assert.match(source, /['"`]session\/create['"`]/, `${path} 已不再建会话，移出允许清单`)
    assert.doesNotMatch(source, /\bcreateE2ESandbox\s*\(/, `${path} 已改用 createE2ESandbox，移出允许清单`)
  }
})

test('判据负控：无 helper / 只 import 不调用 / 非建会话文件 / allowlist', () => {
  const bad = findUnisolatedSessionWriters([
    { path: 'checks/smoke/bad.entry.ts', source: "await rpc('session/create', {})" },
    { path: 'probes/behavior/bad-probe.ts', source: "import { x } from '../../checks/lib/harness/e2e-sandbox.ts'\nawait rpc('session/create', {})" },
  ])
  assert.deepEqual(bad, ['checks/smoke/bad.entry.ts', 'probes/behavior/bad-probe.ts'])

  const good = findUnisolatedSessionWriters([
    {
      path: 'checks/smoke/good.entry.ts',
      source: "import { createE2ESandbox } from '../lib/harness/e2e-sandbox.ts'\nconst s = createE2ESandbox({ root, label: 'x', sourceHome })\nawait rpc('session/create', {})",
    },
    { path: 'probes/behavior/read-only.ts', source: "await rpc('session/list', {})" },
    { path: 'checks/smoke/client-load.entry.ts', source: "await rpc('session/create', {})" },
  ])
  assert.deepEqual(good, [])
})
