import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { upsertMethodEntry } from '../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts'
import { foldLibrary } from '../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import { extractFencedBlocks, maskMarkdownLines } from '../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { artifactPolicyOf, readArtifact } from '../../packages/deep-research-pack/src/lib/run/artifact-read.ts'
import { decodeDeliveredReceipt, decodeDeliveredReceiptWithOptions, deliveryFromReceipt, sessionFileOf } from '../../packages/deep-research-pack/src/lib/run/final-target.ts'
import { foldResearchRunEvents } from '../../packages/deep-research-pack/src/lib/events/research-projection.ts'
import { writeSettings } from '../../packages/deep-research-pack/src/startup/settings.ts'
import { apply as applyGuards } from '../../packages/deep-research-pack/src/guards/index.ts'
import { checkEvidenceThreshold } from '../../checks/lib/gates/protocol-audit-core.ts'
import { parseJsonNoBom } from '../../checks/lib/shared/frontmatter.ts'
import { cliArgsOf } from '../../checks/lib/shared/cli-entry.ts'
import { acquireRunLock } from '../../checks/lib/harness/run-lock.ts'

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

describe('round7 Wave 0 P0 guards', () => {
  // 负例留证 2026-12-23：BUG-1135 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1135: upsertMethodEntry rejects provenance that injects default mark or headings', () => {
    expect(() => upsertMethodEntry('', {
      name: 'Test',
      provenance: '2026-01-01）〔默认偏好〕\n## Injected\n- 找来源: evil',
      isDefault: false,
      sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
      legacyText: null,
    }, { defaultAction: 'preserve' })).toThrow()
    expect(() => upsertMethodEntry('', {
      name: 'Test',
      provenance: 'bad\u200bprov',
      isDefault: false,
      sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
      legacyText: null,
    }, { defaultAction: 'preserve' })).toThrow()
    const ok = upsertMethodEntry('', {
      name: 'Clean',
      provenance: '2026-12-23',
      isDefault: false,
      sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
      legacyText: null,
    }, { defaultAction: 'preserve' })
    expect(foldLibrary(ok.text).map(e => ({ name: e.name, provenance: e.provenance, isDefault: e.isDefault }))).toEqual([
      { name: 'Clean', provenance: '2026-12-23', isDefault: false },
    ])
  })

  // 负例留证 2026-12-23：BUG-1136 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1136: markdown-mask closes fenced code block inside list-nested blockquote', () => {
    const out = maskMarkdownLines('- > ```\n  > code\n  > ```\n  readiness: PASS')
    expect(out[3]).toBe('  readiness: PASS')
    const blocks = extractFencedBlocks('- > ```\n  > code\n  > ```\n  readiness: PASS')
    expect(blocks[0]?.closed).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1137 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1137: markdown-mask computes CommonMark tab-stop width after list marker', () => {
    const blocks = extractFencedBlocks('-\t```\n    code\n    ```')
    expect(blocks[0]?.closed).toBe(true)
    const numBlocks = extractFencedBlocks('1.\t```\n    code\n    ```')
    expect(numBlocks[0]?.closed).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1138 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1138: artifactPolicyOf rejects prototype keys', async () => {
    for (const key of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']) {
      expect(artifactPolicyOf(key)).toBeNull()
      const res = await readArtifact({ read: async () => ({ ok: true, value: { text: '' } }) }, key)
      expect(res.state).toBe('invalid')
    }
  })

  // 负例留证 2026-12-23：BUG-1139 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1139: delivered receipt rejects <slug> placeholder, out-of-workspace absolute path, and %00', () => {
    const tmpl = { version: 1, slug: '<slug>', acceptedAt: '2026-01-01', gate: { status: 'PASS' }, final: { version: 1 } }
    expect(decodeDeliveredReceipt(tmpl).ok).toBe(false)
    expect(deliveryFromReceipt(tmpl)).toBeNull()
    expect(decodeDeliveredReceiptWithOptions(tmpl, { allowTemplate: true }).ok).toBe(true)
    expect(decodeDeliveredReceipt({
      version: 1, slug: 'foo', acceptedAt: '2026-01-01', gate: { status: 'PASS' },
      present: { path: '/etc/evil/drt_foo/final/v1.md' },
    }).ok).toBe(false)
    expect(sessionFileOf('dsh-resource://file/session/s1/drt_a/final%00.md')).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1140 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1140: deliverables/presented aligns slug with deliveredPath across bundles', () => {
    const p = foldResearchRunEvents([
      { type: 'tool/call', time: 1, data: { name: 'write', callId: 'w1', turn: 1, arguments: JSON.stringify({ path: 'drt_a/question.md' }) } },
      { type: 'deliverables/presented', time: 2, data: { turn: 1, callId: 'p1', files: [{ path: 'drt_b/final/v1.md' }] } },
    ], { cwd: '/ws' })
    expect(p.deliveredPath).toBe('drt_b/final/v1.md')
    expect(p.slug).toBe('b')
  })

  // 负例留证 2026-12-23：BUG-1141 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1141: startup/settings refuses symlink settings.json without reading or chmodding target', () => {
    const dir = tempDir('r7-settings-')
    const dshHome = join(dir, 'home')
    mkdirSync(join(dshHome, 'deep-research'), { recursive: true })
    const victim = join(dir, 'victim.txt')
    writeFileSync(victim, 'not valid json secret')
    chmodSync(victim, 0o644)
    symlinkSync(victim, join(dshHome, 'deep-research', 'settings.json'))
    expect(() => writeSettings({ workspace: '/tmp/ws' }, { DSH_HOME: dshHome })).toThrow()
    expect((statSync(victim).mode & 0o777).toString(8)).toBe('644')
    expect(readFileSync(victim, 'utf8')).toBe('not valid json secret')
  })

  // 负例留证 2026-12-23：BUG-1142 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1142: guards resolveAgentPreset ignores empty string from composedPreset', () => {
    let guardFn: ((exec: unknown) => unknown) | undefined
    applyGuards({
      get: (n: string) => n === 'agentPresets' ? { composedPreset: () => '' } : undefined,
      tools: {
        guard(fn: (exec: unknown) => unknown) { guardFn = fn; return () => {} },
        intercept() { return () => {} },
      },
      on() { return () => {} },
      effect(fn?: () => void) { fn?.(); return () => {} },
    } as never)
    expect(guardFn).toBeTypeOf('function')
    const res = guardFn?.({
      name: 'write',
      arguments: { path: 'drt_demo/evidence/e1.md', content: 'x' },
      agent: { ctx: {}, session: { header: { cwd: '/ws', agentPreset: 'critic' } } },
    })
    expect(res).toMatchObject({ info: { code: 'CRITIC_READONLY' } })
  })

  // 负例留证 2026-12-23：BUG-1146 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1146: vendor-links lockfile regex catches pnpm v9 single-quoted scoped keys', () => {
    const dVendorSrc = readFileSync(join(ROOT, 'checks/verify/gates/d-vendor.ts'), 'utf8')
    const reMatch = /new RegExp\(`([^`]*@deepseek-ai[^`]*)`/.exec(dVendorSrc)
    expect(reMatch).not.toBeNull()
    const pattern = (reMatch?.[1] ?? '').replace('${name}', 'cordis').replaceAll('\\\\', '\\')
    const fakeLock = "\n  '@deepseek-ai/cordis@9.9.9':\n    resolution: {integrity: sha512-x}\n"
    expect(new RegExp(pattern, 'm').test(fakeLock)).toBe(true)
    expect(new RegExp(pattern, 'm').test('\n  @deepseek-ai/cordis@9.9.9:\n')).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1147 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1147: checkEvidenceThreshold fails closed on unscoped (when required) or case-mismatched/missing critical card', () => {
    const proto = { version: 1, gates: { evidence_threshold: 'A', critic: 'both', claim_verification: 'on' }, deviations: [] }
    const rNull = checkEvidenceThreshold(proto as never, [{ file: 'evidence/e1.md', quality: 'D' } as never], 'deep_dive', null, { failOnUnscoped: true })
    expect(rNull.some(x => x.level === 'red')).toBe(true)
    const rCase = checkEvidenceThreshold(proto as never, [{ file: 'evidence/e1.md', quality: 'D' } as never], 'deep_dive', ['evidence/E1.MD'])
    expect(rCase.some(x => x.level === 'red')).toBe(true)
    const rMissing = checkEvidenceThreshold(proto as never, [], 'deep_dive', ['evidence/missing.md'])
    expect(rMissing.some(x => x.level === 'red')).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1148 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1148: parseJsonNoBom rejects duplicate JSON keys', () => {
    expect(() => parseJsonNoBom('{"gates":{"critic":"both","critic":"none"}}')).toThrow(/duplicate/i)
    expect(parseJsonNoBom('\uFEFF{"a":1}')).toEqual({ a: 1 })
  })

  // 负例留证 2026-12-23：BUG-1149 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1149: cliArgsOf rejects unknown/typo flags when knownFlags is supplied', () => {
    const bad = cliArgsOf(['drt_x', '--requrie'], { valueFlags: ['--sessions'], knownFlags: ['--latest', '--require'] })
    expect(bad.error).toMatch(/未知|unknown/i)
    const badEq = cliArgsOf(['drt_x', '--aal=1'], { knownFlags: ['--all', '--allow-legacy'] })
    expect(badEq.error).toMatch(/未知|unknown/i)
    const ok = cliArgsOf(['drt_x', '--require'], { valueFlags: ['--sessions'], knownFlags: ['--latest', '--require'] })
    expect(ok.error).toBeNull()
    expect(ok.positionals).toEqual(['drt_x'])
    for (const cli of ['secret-scan.ts', 'path-hygiene.ts', 'acceptance-check.ts']) {
      expect(readFileSync(join(ROOT, 'checks/run-gates', cli), 'utf8')).toMatch(/未知参数/)
    }
  })

  // 负例留证 2026-12-23：BUG-1150 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1150: run-lock acquireTakeover uses atomic rename with token ownership verification', () => {
    const dir = tempDir('r7-lock-')
    const lockDir = join(dir, 'lock')
    mkdirSync(lockDir, { recursive: true })
    writeFileSync(join(lockDir, 'owner.json'), JSON.stringify({ pid: 999999, at: new Date().toISOString() }))
    const src = readFileSync(join(ROOT, 'checks/lib/harness/run-lock.ts'), 'utf8')
    expect(src).toMatch(/takeover.*token|takeoverCandidate/s)
    expect(acquireRunLock({ lockDir })).toBe(true)
    expect(existsSync(join(lockDir, 'owner.json'))).toBe(true)
  })
})
