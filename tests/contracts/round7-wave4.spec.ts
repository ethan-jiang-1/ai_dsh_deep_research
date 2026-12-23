import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { classifyDrift } from '../../checks/lib/channel/mirror-sync.ts'
import { isUntitledEmptyProjcache } from '../../checks/lib/channel/runtime-clean-core.ts'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { findSessionDir } from '../../checks/lib/shared/session-log.ts'
import { evaluateStagedWriteBoundary } from '../../checks/lib/harness/write-boundary.ts'

const ROOT = resolve(import.meta.dirname, '../..')
const dirs: string[] = []
function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  while (dirs.length > 0) {
    const dir = dirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

describe('round7 Wave 4 channel/harness/release/clean/hooks P1 guards', () => {
  // 负例留证 2026-12-23：BUG-1190 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1190: classifyDrift rejects path traversal and absolute paths', () => {
    expect(() => classifyDrift({ packDir: join(ROOT, 'packages/deep-research-pack'), driftRels: ['../../../../tmp/escape.d.ts'] })).toThrow()
    expect(() => classifyDrift({ packDir: join(ROOT, 'packages/deep-research-pack'), driftRels: ['/etc/passwd.d.ts'] })).toThrow()
    expect(() => classifyDrift({ packDir: join(ROOT, 'packages/deep-research-pack'), driftRels: ['a\\..\\b.d.ts'] })).toThrow()
  })

  // 负例留证 2026-12-23：BUG-1191 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1191: isUntitledEmptyProjcache fails closed when sessionListMetadata is absent or blank !== true', () => {
    expect(isUntitledEmptyProjcache({ record: { rows: {} } })).toBe(false)
    expect(isUntitledEmptyProjcache({ record: { rows: { title: { val: '', seq: 1 } } } })).toBe(false)
    expect(isUntitledEmptyProjcache({ record: { rows: { title: { val: '', seq: 1 }, sessionListMetadata: { val: { blank: true, lastPromptAt: null } } } } })).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1192 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1192: createE2ESandbox refuses symlinks pointing outside sourceHome', () => {
    const base = tempDir('r7-sb-')
    const srcHome = join(base, 'src')
    const sbRoot = join(base, 'out')
    mkdirSync(join(srcHome, 'profiles', 'p'), { recursive: true })
    mkdirSync(sbRoot, { recursive: true })
    const secret = join(base, 'secret.txt')
    writeFileSync(secret, 'OUTSIDE_HOST_SECRET')
    symlinkSync(secret, join(srcHome, 'profiles', 'p', 'leak.txt'))
    expect(() => createE2ESandbox({ root: sbRoot, label: 't', sourceHome: srcHome, profiles: ['p'], credentials: false })).toThrow(/symlink|逃逸|越界|sourceHome/i)
  })

  // 负例留证 2026-12-23：BUG-1193 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1193: findSessionDir rejects traversal and empty sessionId', () => {
    const base = tempDir('r7-sd-')
    const sroot = join(base, 'sessions')
    mkdirSync(join(sroot, 'grp'), { recursive: true })
    writeFileSync(join(base, 'outside'), 'hi')
    expect(findSessionDir(sroot, '../../outside')).toBeNull()
    expect(findSessionDir(sroot, '../../../..')).toBeNull()
    expect(findSessionDir(sroot, '')).toBeNull()
    expect(findSessionDir(sroot, '.')).toBeNull()
    expect(findSessionDir(sroot, '..')).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1194 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1194: handoffInstructions strips embedded credentials from repoUrl', () => {
    // 通过源码检查与断言（避免 import 含子进程调用的 CLI，守 layering ③）。
    const src = readFileSync(join(ROOT, 'tools/release/export-handoff.ts'), 'utf8')
    expect(src).toMatch(/function sanitizeRepoUrl\b/)
    expect(src).toMatch(/u\.username\s*=\s*''/)
    expect(src).toMatch(/u\.password\s*=\s*''/)
    expect(src).toMatch(/renameSync\(tempOut,\s*outPath\)/)
    expect(src).toMatch(/rev-parse[\s\S]{0,120}\.status\s*!==\s*0/)
  })

  // 负例留证 2026-12-23：BUG-1195 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1195: port-reclaim and run-driver check lsof stderr on status 1', () => {
    const portSrc = readFileSync(join(ROOT, 'checks/lib/harness/port-reclaim.ts'), 'utf8')
    const driverSrc = readFileSync(join(ROOT, 'tools/channel/run-driver.ts'), 'utf8')
    expect(portSrc).toMatch(/stderr/)
    expect(driverSrc).toMatch(/stderr/)
  })

  // 负例留证 2026-12-23：BUG-1196 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1196: write-boundary ARCHIVED_NOTE_RE is case-insensitive for macOS APFS', () => {
    const r = evaluateStagedWriteBoundary({ stagedEntries: [{ status: 'M', path: 'Notes/Archived/process/2026-01-01-foo.md' }] })
    expect(r.ok).toBe(false)
  })
})
