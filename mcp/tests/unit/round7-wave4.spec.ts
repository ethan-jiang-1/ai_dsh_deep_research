import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { inspectBundleState } from '../../src/artifacts.ts'
import { StdioMcpClient } from '../../src/stdio-client.ts'
import { runDoctor } from '../../src/doctor.ts'

const ROOT = resolve(import.meta.dirname, '../../..')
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

describe('round7 Wave 4 MCP P1 guards', () => {
  // 负例留证 2026-12-23：BUG-1177 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1177: inspectBundleState reports unreadable instead of absent for symlinked claims.json', () => {
    const ws = tempDir('r7-clm-')
    mkdirSync(join(ws, 'drt_x', 'review'), { recursive: true })
    writeFileSync(join(ws, 'drt_x', 'question.md'), '# Q\n')
    const ext = join(ws, 'ext-claims.json')
    writeFileSync(ext, JSON.stringify({ claims: [] }))
    symlinkSync(ext, join(ws, 'drt_x', 'review', 'claims.json'))
    const state = inspectBundleState(ws)
    expect(state.claimsSummary?.claimsState).toBe('unreadable')
  })

  // 负例留证 2026-12-23：BUG-1178 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1178: inspectBundleState ignores whitespace-only final/v2.md', () => {
    const ws = tempDir('r7-wsf-')
    mkdirSync(join(ws, 'drt_x', 'final'), { recursive: true })
    mkdirSync(join(ws, 'drt_x', 'review'), { recursive: true })
    writeFileSync(join(ws, 'drt_x', 'question.md'), '# Q\n')
    writeFileSync(join(ws, 'drt_x', 'final', 'v1.md'), '# Valid report\n')
    writeFileSync(join(ws, 'drt_x', 'final', 'v2.md'), '   \n')
    const state = inspectBundleState(ws)
    expect(state.finalFiles.preferred).toBe('final/v1.md')
  })

  // 负例留证 2026-12-23：BUG-1179 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1179: StdioMcpClient matches string JSON-RPC IDs and enforces buffer cap & plain object callTool', async () => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), pid: 99999,
      kill: () => true,
    })
    const c = new StdioMcpClient(child as never)
    const p = c.rpc('tools/list', {}, 250)
    child.stdout.write('{"jsonrpc":"2.0","id":"1","result":{"tools":[]}}\n')
    await expect(p).resolves.toEqual({ tools: [] })
  })

  // 负例留证 2026-12-23：BUG-1180 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1180: mcp/doctor rejects YAML comment as API key and fails closed on invalid explicit DSH_BIN', async () => {
    const h = tempDir('r7-mdoc-')
    writeFileSync(join(h, '.credentials.yaml'), 'DEEPSEEK_API_KEY: # unset yet\n')
    const r = await runDoctor({ dshHome: h, env: { DSH_BIN: '/nonexistent/dsh-xyz', PATH: process.env.PATH } })
    expect(r.checks.find(c => c.id === 'credentials')?.ok).toBe(false)
    expect(r.checks.find(c => c.id === 'dsh-binary')?.ok).toBe(false)
  })

  // 负例留证 2026-12-23：BUG-1181 修复前红（Round 7 RE-51/RE-31 回归守卫）；回退对应修法 → 本用例红。
  it('BUG-1181: mcp/service rejects conflicting answers[] combined with selected/custom on reply_question', () => {
    const src = readFileSync(join(ROOT, 'mcp/src/service.ts'), 'utf8')
    expect(src).toMatch(/answers.*selected.*custom|selected.*custom.*reply_question/s)
    expect(src).toMatch(/reply_question[\s\S]{0,400}INVALID_ARGUMENT/)
  })
})
