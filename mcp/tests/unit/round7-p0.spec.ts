import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { resolveHitlQuestion } from '../../src/hitl-resolver.ts'
import { ensureSdkProfile } from '../../src/bootstrap.ts'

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

describe('round7 Wave 0 MCP P0 guards', () => {
  // 负例留证 2026-12-23：BUG-1143 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1143: hitl-resolver suspends mixed hitl1_plan and hitl2_delivery cards', () => {
    const r1 = resolveHitlQuestion({
      questions: [
        { id: 'hitl1_plan', question: 'Plan?', options: [{ label: '按计划开跑' }] },
        { id: 'billing_scope', question: 'Approve paid DB?', options: [{ label: '确认购买付费套餐' }, { label: '仅公开' }] },
      ],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    })
    expect(r1.action).toBe('suspend')

    const r2 = resolveHitlQuestion({
      questions: [
        { id: 'hitl2_delivery', question: 'FAIL?', options: [{ label: '定稿（按现稿交付）' }, { label: '补研究' }] },
        { id: 'data_scope', question: 'Source?', options: [{ label: '补研究：购买商业库' }, { label: '补研究：仅公开' }] },
      ],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
      readiness: {
        status: 'FAIL', verdict: 'fail', runType: 'other', path: null,
        critical: 1, major: 0, minor: 0, unverified: 1, recheckedUrls: 0, summary: 'fail',
        details: { status: 'FAIL', verdict: 'fail', conditional: false, counts: null, summary: 'fail' },
      },
    })
    expect(r2.action).toBe('suspend')
  })

  // 负例留证 2026-12-23：BUG-1144 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1144: hitl-resolver rejects Chinese negation suffixes, post-negations, and fullwidth NOT', () => {
    expect(resolveHitlQuestion({
      questions: [{ id: 'hitl1_plan', question: 'Plan?', options: [{ label: '不要按计划开跑' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    }).action).toBe('suspend')
    expect(resolveHitlQuestion({
      questions: [{ id: 'hitl1_plan', question: 'Plan?', options: [{ label: '确认不执行' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    }).action).toBe('suspend')
    expect(resolveHitlQuestion({
      questions: [{ id: 'hitl1_plan', question: 'Plan?', options: [{ label: 'ＮＯＴ proceed' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    }).action).toBe('suspend')
    expect(resolveHitlQuestion({
      questions: [{ id: 'hitl2_delivery', question: 'Done?', options: [{ label: '不能定稿（按现稿交付）' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
      readiness: {
        status: 'PASS', verdict: 'pass', runType: 'other', path: null,
        critical: 0, major: 0, minor: 0, unverified: 0, recheckedUrls: 1, summary: 'pass',
        details: { status: 'PASS', verdict: 'pass', conditional: false, counts: null, summary: 'pass' },
      },
    }).action).toBe('suspend')
    expect(resolveHitlQuestion({
      questions: [{ id: 'hitl2_delivery', question: 'Fail?', options: [{ label: '无需补研究' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
      readiness: {
        status: 'FAIL', verdict: 'fail', runType: 'other', path: null,
        critical: 1, major: 0, minor: 0, unverified: 0, recheckedUrls: 0, summary: 'fail',
        details: { status: 'FAIL', verdict: 'fail', conditional: false, counts: null, summary: 'fail' },
      },
    }).action).toBe('suspend')
    const rec = resolveHitlQuestion({
      questions: [{ id: 'scope', question: 'Scope?', options: [{ label: 'Risky (ＮＯＴ recommended)' }, { label: 'Safe' }] }],
      hitlMode: 'auto_all', preferences: {}, autoReruns: 0, maxAutoReruns: 1,
    })
    expect(rec.action).toBe('suspend')
    expect('recommendedAnswers' in rec ? rec.recommendedAnswers : []).toEqual([])
  })

  // 负例留证 2026-12-23：BUG-1145 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1145: bootstrap rejects symlinked patch files inside packSource', () => {
    const base = tempDir('r7-boot-')
    const pack = join(base, 'pack')
    const ext = join(base, 'ext')
    const dshHome = join(base, 'dsh')
    mkdirSync(join(pack, 'presets'), { recursive: true })
    mkdirSync(ext, { recursive: true })
    writeFileSync(join(pack, 'package.json'), JSON.stringify({ name: 'dsh-deep-research-pack', version: '0.4.22' }))
    writeFileSync(join(pack, 'core.patch.yml'), 'plugins: []\n')
    writeFileSync(join(ext, 'evil.patch.yml'), 'plugins: []\n')
    symlinkSync(join(ext, 'evil.patch.yml'), join(pack, 'presets', 'evil.patch.yml'))
    expect(() => ensureSdkProfile({ dshHome, packSource: pack })).toThrow(/symlink/i)
  })
})
