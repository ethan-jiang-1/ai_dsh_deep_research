import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { toolWritePathsOf } from '../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { artifactOwnerRestriction, isCriticRestrictedTarget, validatePresentGuard, validateSandboxEscalationGuard } from '../../packages/deep-research-pack/src/guards/policy.ts'
import { visibleTextOf } from '../../packages/deep-research-pack/src/fetch-fallback/policy.ts'
import { fetchWithFallback } from '../../packages/deep-research-pack/src/fetch-fallback/orchestrate.ts'
import { credentialStatus } from '../../packages/deep-research-pack/src/doctor/credentials-status.ts'
import { resolveDshHome as doctorResolveDshHome } from '../../packages/deep-research-pack/src/doctor/dsh-home.ts'
import { resolveDshHome as settingsResolveDshHome } from '../../packages/deep-research-pack/src/startup/settings.ts'
import { readRawSessionFallback } from '../../packages/deep-research-pack/src/session-log-fallback.ts'
import { doctorWorkspaceVerdict, evaluateDumpConfig } from '../../packages/deep-research-pack/src/doctor/doctor-core.ts'
import { existsSync, readFileSync } from 'node:fs'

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

describe('round7 Wave 3 guards/doctor/fetch/session-log P1 guards', () => {
  // 负例留证 2026-12-23：BUG-1166 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1166: toolWritePathsOf extracts targets from multiedit args.edits[]', () => {
    expect(toolWritePathsOf('multiedit', {
      edits: [{ file_path: 'drt_demo/final/v1.md', old_string: 'a', new_string: 'b' }, { path: 'drt_demo/review/readiness.json' }],
    })).toEqual(['drt_demo/final/v1.md', 'drt_demo/review/readiness.json'])
  })

  // 负例留证 2026-12-23：BUG-1167 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1167: validateSandboxEscalationGuard blocks multiedit and str_replace_editor', () => {
    expect(validateSandboxEscalationGuard('multiedit', { sandbox_permissions: 'danger-full-access' })).not.toBeNull()
    expect(validateSandboxEscalationGuard('str_replace_editor', { sandbox_permissions: 'danger-full-access' })).not.toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1168 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1168: validatePresentGuard rejects same-bundle symlink and preserves lexical firstPresent order', () => {
    const ws = tempDir('r7-pres-')
    mkdirSync(join(ws, 'drt_demo', 'final'), { recursive: true })
    mkdirSync(join(ws, 'drt_demo', 'review'), { recursive: true })
    writeFileSync(join(ws, 'drt_demo', 'question.md'), '# Q\n## Decisions\n- HITL2: 已定稿\n')
    writeFileSync(join(ws, 'drt_demo', 'review.md'), 'readiness: PASS\n')
    writeFileSync(join(ws, 'drt_demo', 'review', 'readiness.json'), JSON.stringify({
      version: 2, readiness: 'PASS', conditional: false,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }))
    writeFileSync(join(ws, 'drt_demo', 'final', 'readable-v1.md'), '# r\n')
    symlinkSync(join(ws, 'drt_demo', 'final', 'readable-v1.md'), join(ws, 'drt_demo', 'final', 'v1.md'))
    const io = {
      existsSync: (p: string) => existsSync(p),
      readTextSync: (p: string) => readFileSync(p, 'utf8'),
      readdirSync: () => [],
    }
    const res = validatePresentGuard({
      args: { files: [{ path: 'drt_demo/final/v1.md' }, { path: 'drt_demo/final/readable-v1.md' }] },
      cwd: ws, workspaceRoot: ws, io,
    })
    expect(res).not.toBeNull()
    expect(res).toMatch(/symlink|首位/)
  })

  // 负例留证 2026-12-23：BUG-1169 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1169: visibleTextOf strips HTML linearly without O(N^2) backtracking', () => {
    const t0 = performance.now()
    visibleTextOf('<'.repeat(25_000))
    expect(performance.now() - t0).toBeLessThan(80)
    expect(visibleTextOf('<p>Hello&nbsp;<b>World</b></p>')).toBe('Hello World')
  })

  // 负例留证 2026-12-23：BUG-1170 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1170: fetchWithFallback skips API rescue when localOutcome.url redirected to metadata/private IP', async () => {
    let apiCalled = false
    await fetchWithFallback({
      local: async () => ({ url: 'http://169.254.169.254/latest/meta-data/', statusCode: 503, body: { kind: 'text', content: 'err' }, truncated: false }),
      api: async (req: { url: string }) => { apiCalled = true; return { url: req.url, statusCode: 200, body: { kind: 'text', content: 'ok' }, truncated: false } },
      deadline: (_sig: AbortSignal | undefined, ms: number) => AbortSignal.timeout(ms),
      makeError: (m: string, c: string) => Object.assign(new Error(m), { code: c }),
      now: () => 1000,
      resolveHost: async () => ['93.184.216.34'],
    } as never, { enabled: true, localTimeoutMs: 50, totalBudgetMs: 100, fallbackOnStatus: [503], apiKeyEnv: 'TEST_API_KEY_ENV' }, { url: 'https://public-redirect.example/' })
    expect(apiCalled).toBe(false)
  })

  // 负例留证 2026-12-23：BUG-1171 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红（保留既有工作区根契约）。
  it('BUG-1171: isRepoScaffoldPath does not exempt drt_<slug>/ under docs/content/templates or bundle root docs/*', () => {
    expect(isCriticRestrictedTarget('/ws/docs/content/templates/drt_demo/final/v1.md', '/ws', '/ws')).toBe(true)
    expect(isCriticRestrictedTarget('/ws/drt_demo/docs/x.md', '/ws/drt_demo', '/ws')).toBe(true)
    expect(isCriticRestrictedTarget('/Users/alice/drt_projects/docs/foo.md', '/Users/alice/drt_projects', '/Users/alice/drt_projects')).toBe(false)
  })

  // 负例留证 2026-12-23：BUG-1172 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1172: artifactOwnerRestriction protects nested review/verdicts/*.json and review/claims-*.json', () => {
    expect(artifactOwnerRestriction('/ws/drt_demo/review/verdicts/r1.json', '/ws', { isCritic: false, isTopLevelLead: false }, '/ws')).not.toBeNull()
    expect(artifactOwnerRestriction('/ws/drt_demo/review/claims-r2.json', '/ws', { isCritic: false, isTopLevelLead: false }, '/ws')).not.toBeNull()
    expect(artifactOwnerRestriction('/ws/drt_demo/review/verdicts/r1.json', '/ws', { isCritic: false, isTopLevelLead: true }, '/ws')).toBeNull()
  })

  // 负例留证 2026-12-23：BUG-1173 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1173: credentialStatus parses quoted commas, rejects trailing garbage and invalid multiline flow maps', () => {
    const base = tempDir('r7-cred-')
    const write = (name: string, content: string): string => {
      const d = join(base, name)
      mkdirSync(d, { recursive: true })
      const p = join(d, '.credentials.yaml')
      writeFileSync(p, content)
      chmodSync(p, 0o600)
      return d
    }
    expect(credentialStatus({ dshHome: write('comma', 'version: 1\nrefs: { DEEPSEEK_API_KEY: "sk-abc,def" }\n'), env: {} }).ok).toBe(true)
    expect(credentialStatus({ dshHome: write('trailing', 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: "sk-ok" trailing-garbage\n'), env: {} }).ok).toBe(false)
    expect(credentialStatus({ dshHome: write('multiline', 'version: 1\nrefs: {\n  DEEPSEEK_API_KEY: "sk-ok"\n}\n'), env: { DEEPSEEK_API_KEY: 'sk-env' } }).ok).toBe(false)
  })

  // 负例留证 2026-12-23：BUG-1174 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红（对齐 vendor 不 trim 非空 DSH_HOME 契约）。
  it('BUG-1174: doctor and startup resolveDshHome agree on padded DSH_HOME and empty HOME', () => {
    const expectedPadded = doctorResolveDshHome({ DSH_HOME: '  ~/my-dsh  ', HOME: '/Users/alice' })
    expect(settingsResolveDshHome({ DSH_HOME: '  ~/my-dsh  ', HOME: '/Users/alice' })).toBe(expectedPadded)
    expect(settingsResolveDshHome({ DSH_HOME: '   ', HOME: '', USERPROFILE: '/Users/fallback' })).toBe('/Users/fallback/.dsh')
    expect(doctorResolveDshHome({ DSH_HOME: '   ', HOME: '', USERPROFILE: '/Users/fallback' })).toBe('/Users/fallback/.dsh')
  })

  // 负例留证 2026-12-23：BUG-1175 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1175: session-log-fallback refuses symlinks escaping sessionsRoot', () => {
    const base = tempDir('r7-sl-')
    const sroot = join(base, 'sessions')
    mkdirSync(join(sroot, 'ws1', 'sid1'), { recursive: true })
    const outside = join(base, 'outside.jsonl')
    writeFileSync(outside, JSON.stringify({ type: 'user/message', seq: 1, data: { content: [{ type: 'text', text: 'SECRET_OUTSIDE' }] } }) + '\n')
    symlinkSync(outside, join(sroot, 'ws1', 'sid1', 'session.v4.jsonl'))
    expect(readRawSessionFallback('sid1', { sessionsRoot: sroot })).toBeUndefined()
  })

  // 负例留证 2026-12-23：BUG-1176 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1176: doctor-core matches double-quoted pack rows and ignores whitespace --workspace arg', () => {
    expect(evaluateDumpConfig({ status: 0, stdout: '  name: "dsh-deep-research-pack/guards"\n', expectedRows: ['dsh-deep-research-pack/guards'] }).level).toBe('ok')
    expect(doctorWorkspaceVerdict({
      workspaceArg: '   ', envWorkspace: '/tmp', settingsWorkspace: '/tmp',
      osHome: '/Users/alice', dshHome: '/Users/alice/.dsh', packRoot: '/opt/pack',
    }).workspace).toBe('/tmp')
  })
})
