import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readSessionTextOf, resolveSessionLog, sessionLogsInGroup } from '../../checks/lib/shared/session-log.ts'
import { oxlintThreadBudget } from '../../checks/lib/test-infra/worker-budget.ts'
import { foldResearchRunEvents, isProjectionReopened } from '../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { jsonRatchetViolations } from '../../checks/lib/harness/json-parse-ratchet.ts'
import { routePreCommitScope } from '../../checks/lib/harness/change-scope-route.ts'
import { extractSlugFromToolArgs } from '../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { EXPECTED_LINT_RULE_FINGERPRINT, lintRuleFingerprintOf } from '../../checks/lib/repo/lint-rule-fingerprint.ts'
import { walkNoteTree } from '../../checks/lib/repo/note-tree.ts'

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

describe('round8 Wave 6 remaining P1 guards', () => {
  // 负例留证 2026-12-25：BUG-1199 修复前红；回退叶 symlink 拒收 → 本用例红。
  it('BUG-1199: a session-log symlink leaf is not selected or read; a regular log still works', () => {
    const root = tempDir('r8w6-slog-')
    const sessionsRoot = join(root, 'sessions')
    const sidDir = join(sessionsRoot, 'ws1', 'sid1')
    mkdirSync(sidDir, { recursive: true })
    const outside = join(root, 'outside.jsonl')
    writeFileSync(outside, '{"type":"user/message","secret":"OUTSIDE_SECRET"}\n')
    symlinkSync(outside, join(sidDir, 'session.v4.jsonl'))
    expect(resolveSessionLog(sidDir)).toBe(join(sidDir, 'session.v4.jsonl'))
    expect(readSessionTextOf(sessionsRoot, 'sid1')).toBe('')
    expect(sessionLogsInGroup(join(sessionsRoot, 'ws1'))).toEqual([])

    const good = join(sessionsRoot, 'ws1', 'sid2')
    mkdirSync(good, { recursive: true })
    writeFileSync(join(good, 'session.v4.jsonl'), '{"type":"user/message","ok":true}\n')
    expect(readSessionTextOf(sessionsRoot, 'sid2')).toContain('"ok":true')
  })

  // 负例留证 2026-12-25：BUG-1202 修复前红；回退 GOMAXPROCS 预算夹取 → 本用例红。
  it('BUG-1202: run-lint caps inherited GOMAXPROCS (invalid/high) to the thread budget', () => {
    const root = tempDir('r8w6-lint-')
    mkdirSync(join(root, 'tools/test'), { recursive: true })
    mkdirSync(join(root, 'checks/lib/test-infra'), { recursive: true })
    mkdirSync(join(root, 'node_modules/oxlint/bin'), { recursive: true })
    writeFileSync(join(root, 'tools/test/run-lint.ts'), readFileSync(join(ROOT, 'tools/test/run-lint.ts'), 'utf8'))
    writeFileSync(join(root, 'checks/lib/test-infra/worker-budget.ts'), readFileSync(join(ROOT, 'checks/lib/test-infra/worker-budget.ts'), 'utf8'))
    writeFileSync(join(root, 'node_modules/oxlint/bin/oxlint'), "console.log('GOMAXPROCS=' + process.env.GOMAXPROCS)\n")
    const budget = oxlintThreadBudget(process.env, undefined, 2)
    for (const raw of ['abc', '64']) {
      const r = spawnSync(process.execPath, ['--import', 'tsx/esm', join(root, 'tools/test/run-lint.ts'), 'type-aware'], {
        cwd: ROOT, encoding: 'utf8', env: { ...process.env, GOMAXPROCS: raw },
      })
      expect(r.status, r.stderr).toBe(0)
      expect(r.stdout).toContain(`GOMAXPROCS=${budget}`)
      expect(r.stdout).not.toContain(`GOMAXPROCS=${raw}`)
    }
  })

  // 负例留证 2026-12-25：BUG-1203 修复前红；回退 pre-push nice 解析 → 本用例红。
  it('BUG-1203: pre-push parses DR_TEST_NICE with the same fallback as resolveTargetNice', () => {
    const root = tempDir('r8w6-prepush-')
    const bin = join(root, 'bin'); mkdirSync(bin)
    const log = join(root, 'renice.log')
    writeFileSync(join(bin, 'renice'), '#!/bin/sh\nprintf "%s\\n" "$*" >> "$RENICE_LOG"\n')
    chmodSync(join(bin, 'renice'), 0o755)
    writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\nexit 0\n')
    chmodSync(join(bin, 'pnpm'), 0o755)
    const envBase: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}`, RENICE_LOG: log }
    const cases: Array<[string | undefined, string]> = [['abc', '10'], [' 10 ', '10'], ['-5', '10'], ['20', '10'], ['15', '15'], ['0', '']]
    for (const [value, expected] of cases) {
      writeFileSync(log, '')
      const env: NodeJS.ProcessEnv = { ...envBase }
      if (value === undefined) delete env.DR_TEST_NICE
      else env.DR_TEST_NICE = value
      const r = spawnSync('bash', [join(ROOT, 'tools/hooks/pre-push')], { cwd: ROOT, encoding: 'utf8', env })
      expect(r.status, r.stderr).toBe(0)
      const logged = existsSync(log) ? readFileSync(log, 'utf8') : ''
      if (expected === '') expect(logged, JSON.stringify(value)).toBe('')
      else {
        expect(logged, JSON.stringify(value)).not.toContain('abc')
        expect(logged, JSON.stringify(value)).toContain(`${expected} `)
      }
    }
  })

  // 负例留证 2026-12-25：BUG-1213 修复前红；回退正向 bundle-root 判定 → 本用例红。
  it('BUG-1213: only workspace-root/archive/_abandoned drt_ writes reopen a delivered bundle', () => {
    const base = [
      { type: 'tool/call', time: 1, data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ file_path: 'drt_a/question.md' }) } },
      { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_a/final/v1.md' }] } },
    ]
    const writeAt = (path: string) => ({ type: 'tool/call', time: 3, data: { name: 'write', callId: 'w2', turn: 2, arguments: JSON.stringify({ file_path: path }) } })
    for (const path of ['docs/drt_a/scratch.md', 'out/drt_a/scratch.md', 'tmp/drt_a/scratch.md', 'packages/drt_a/scratch.md', 'sandbox/drt_a/scratch.md', 'drt_a/../drt_a/scratch.md']) {
      expect(isProjectionReopened(foldResearchRunEvents([...base, writeAt(path)], { cwd: '/ws' })), path).toBe(false)
    }
    for (const path of ['drt_a/scratch.md', 'archive/drt_a/scratch.md', '_abandoned/drt_a/scratch.md', '/ws/drt_a/scratch.md']) {
      expect(isProjectionReopened(foldResearchRunEvents([...base, writeAt(path)], { cwd: '/ws' })), path).toBe(true)
    }
    expect(isProjectionReopened(foldResearchRunEvents([...base, writeAt('/other/drt_a/scratch.md')], { cwd: '/ws' }))).toBe(false)
  })

  // 负例留证 2026-12-25：BUG-1218 修复前红；回退 TS AST 计数 → 本用例红。
  it('BUG-1218: JSON.parse ratchet counts whitespace/comment/optional-chain/bracket/unicode-escape spellings', () => {
    const variants = ['JSON .parse(s)', 'JSON.\nparse(s)', 'JSON?.parse(s)', 'JSON.parse?.(s)', "JSON['parse'](s)", 'JSON./*x*/parse(s)', 'JSON.p\\u0061rse(s)']
    for (const text of variants) {
      expect(jsonRatchetViolations([{ path: 'checks/lib/gates/example.ts', text }]), JSON.stringify(text)).toEqual([
        'checks/lib/gates/example.ts: 1 > baseline 0',
      ])
    }
    expect(jsonRatchetViolations([{ path: 'checks/lib/gates/example.ts', text: 'parseStrictJson(s)' }])).toEqual([])
  })

  // 负例留证 2026-12-25：BUG-1219 修复前红；回退三本账本的 owner edge → 本用例红。
  it('BUG-1219: the three ledgers route the waiver-metadata test in scoped pre-commit', () => {
    for (const path of ['checks/type-escape-baseline.json', 'checks/no-unknown-casts-baseline.json', 'checks/test-path-redirects.json']) {
      expect(routePreCommitScope([path]).testPatterns, path).toContain('tests/checks/repo/waiver-metadata.test.ts')
    }
  })

  // 负例留证 2026-12-25：BUG-1230 修复前红；回退 multiedit slug 提取 → 本用例红。
  it('BUG-1230: multiedit edits[] binds the slug and reopens a delivered bundle', () => {
    const re = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/
    const args = { edits: [{ file_path: 'drt_demo/final/v1.md' }] }
    expect(extractSlugFromToolArgs('multiedit', args, re)).toBe('demo')
    const events = [
      { type: 'tool/call', time: 1, data: { name: 'multiedit', callId: 'c1', turn: 1, arguments: JSON.stringify(args) } },
      { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_demo/final/v1.md' }] } },
      { type: 'tool/call', time: 3, data: { name: 'multiedit', callId: 'c2', turn: 2, arguments: JSON.stringify(args) } },
    ]
    const p = foldResearchRunEvents(events, { cwd: '/ws' })
    expect(p.slug).toBe('demo')
    expect(p.reopenedAt).not.toBeNull()
  })

  // 负例留证 2026-12-25：BUG-1233 修复前红；回退 override plugins 入指纹 → 本用例红。
  it('BUG-1233: weakening an override plugins list changes the lint fingerprint', () => {
    const cfg = JSON.parse(readFileSync(join(ROOT, '.oxlintrc.json'), 'utf8')) as { overrides: Array<{ plugins?: string[] }> }
    expect(lintRuleFingerprintOf(cfg)).toBe(EXPECTED_LINT_RULE_FINGERPRINT)
    const weak = structuredClone(cfg)
    const first = weak.overrides[0]
    if (first === undefined) return
    first.plugins = ['react']
    expect(lintRuleFingerprintOf(weak)).not.toBe(EXPECTED_LINT_RULE_FINGERPRINT)
  })

  // 负例留证 2026-12-25：BUG-1234 修复前红；回退 walkNoteTree symlink 拒收 → 本用例红。
  it('BUG-1234: a symlinked Note class directory is reported, not silently skipped', () => {
    const root = tempDir('r8w6-notes-')
    const notes = join(root, 'notes')
    for (const lifecycle of ['proposed', 'implemented', 'rejected', 'archived']) mkdirSync(join(notes, lifecycle), { recursive: true })
    mkdirSync(join(notes, 'implemented', 'bug-fix'), { recursive: true })
    writeFileSync(join(notes, 'implemented', 'bug-fix', '2026-01-01-normal.md'), '# Note\n')
    const outside = join(root, 'outside'); mkdirSync(outside)
    writeFileSync(join(outside, '2026-01-01-hidden.md'), '# Hidden\n')
    symlinkSync(outside, join(notes, 'implemented', 'feature'), 'dir')
    const result = walkNoteTree(notes)
    expect(result.errors.some(e => e.includes('symlink'))).toBe(true)
    expect(result.notes.some(n => n.rel.includes('hidden'))).toBe(false)
    expect(result.notes.some(n => n.rel.includes('normal'))).toBe(true)
  })
})
