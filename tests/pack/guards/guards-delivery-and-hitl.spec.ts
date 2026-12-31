// guards-delivery-and-hitl.spec.ts — Guards present 交付前置、ask_user_question HITL1/HITL2、readiness 与 claim 覆盖回归。
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createToolResultMessage, ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { extractSlugFromToolArgs, latestWriteBundleSlugOf, OwnSessionJournal } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { RUN_SLUG } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { toolCall, toolResult } from '../../fixtures/events.ts'
import { parseStrictJson } from '../../../packages/deep-research-pack/src/lib/shared/json-strict.ts'
import { parseClaims } from '../../../packages/deep-research-pack/src/lib/run/verdicts-schema.ts'
import { inspectWrittenArtifact, isCriticRestrictedTarget, isMethodEditorRestrictedTarget, isReadinessDeclarationTarget, validateAskUserGuard, validateDerivedViewWriteGuard, validatePresentGuard } from '../../../packages/deep-research-pack/src/guards/policy.ts'
import { evaluateDeliveryPrereqs } from '../../../packages/deep-research-pack/src/host/delivery-prereq.ts'
import { claimCoverageProblemsForBundle } from '../../../packages/deep-research-pack/src/host/claim-coverage.ts'
import { evaluateRunPolicyFromTexts } from '../../../packages/deep-research-pack/src/lib/run/run-policy.ts'
import { approvedProtocol, approvedProtocolQuestion, cleanupWorkspaces, createRuntimeHarness, makeWorkspace, seedClaimCoverage, seedClaimTable, seedValidBundle, VALID_EVIDENCE } from './guards-harness-helpers.ts'

afterAll(() => {
  cleanupWorkspaces()
})


// 负例留证 2026-12-20：BUG-858——修复前 setWorkingDir 到 drt_858_block/final 后 present v1.md 放行，
// drt_858_ok 下 final/readable-v1.md 相对路径被误拒；修复后按会话 cwd 解析 + workspaceRoot 判归。
test('BUG-858：present 前置守卫与 tool-present 共用会话 cwd（cd 进 bundle 不得绕过 / 合法相对路径不误拒）', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool, setWorkingDir, counts } = await createRuntimeHarness(cwd)
  try {
    seedValidBundle(cwd, 'drt_858_block', { readinessStatus: 'FAIL' })
    const lead = await makeAgent('a-858-lead', { preset: 'lead' })
    setWorkingDir(lead, join(cwd, 'drt_858_block', 'final'))
    const blocked = await runTool('present', { files: [{ path: 'v1.md' }] }, lead)
    assert.equal(blocked.isError, true, 'BUG-858: relative path from inside bundle/final must not bypass present-prereq')
    assert.match(blocked.error?.message ?? '', /\[guard:present-prereq\]/)
    assert.equal(counts.present, 0)

    seedValidBundle(cwd, 'drt_858_ok')
    const lead2 = await makeAgent('a-858-lead-ok', { preset: 'lead' })
    setWorkingDir(lead2, join(cwd, 'drt_858_ok'))
    const ok = await runTool('present', { files: [{ path: 'final/readable-v1.md' }, { path: 'final/v1.md' }] }, lead2)
    assert.equal(ok.isError, false, 'BUG-858: valid present from inside bundle cwd must be allowed')
  } finally {
    await ctx.fiber.dispose()
  }
})


test('guards ②：present 前置单调守卫核验 final/vN + readable-vN + PASS readiness + HITL2（含 quick_factual 豁免）', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })

    // 1) 直呈 final.md 被拒
    seedValidBundle(cwd, 'drt_block_final')
    const pFinal = await runTool('present', { files: [{ path: 'drt_block_final/final.md' }] }, lead)
    assert.equal(pFinal.isError, true)
    assert.match(pFinal.error?.message ?? '', /\[guard:present-prereq\].*final\.md/)

    // 2) 缺 readable-v1 参或不在盘被拒
    const pMissingReader = await runTool('present', { files: [{ path: 'drt_block_final/final/v1.md' }] }, lead)
    assert.equal(pMissingReader.isError, true)
    assert.match(pMissingReader.error?.message ?? '', /readable-v1\.md/)

    // 3) 缺 HITL2 记录被拒
    seedValidBundle(cwd, 'drt_no_hitl2', { hitl2: false })
    const pNoHitl2 = await runTool('present', {
      files: [{ path: 'drt_no_hitl2/final/readable-v1.md' }, { path: 'drt_no_hitl2/final/v1.md' }],
    }, lead)
    assert.equal(pNoHitl2.isError, true)
    assert.match(pNoHitl2.error?.message ?? '', /HITL2/)

    // 4) readiness 缺 / FAIL 被拒
    seedValidBundle(cwd, 'drt_fail_ready', { readinessStatus: 'FAIL' })
    const pFailReady = await runTool('present', {
      files: [{ path: 'drt_fail_ready/final/readable-v1.md' }, { path: 'drt_fail_ready/final/v1.md' }],
    }, lead)
    assert.equal(pFailReady.isError, true)
    assert.match(pFailReady.error?.message ?? '', /PASS/)

    // 4b) malformed v1/fake readiness.json schema (fail-closed) 被拒
    seedValidBundle(cwd, 'drt_bad_schema', { rawReadinessJson: JSON.stringify({ readiness: 'PASS', blockers: [] }) })
    const pBadSchema = await runTool('present', {
      files: [{ path: 'drt_bad_schema/final/readable-v1.md' }, { path: 'drt_bad_schema/final/v1.md' }],
    }, lead)
    assert.equal(pBadSchema.isError, true)
    assert.match(pBadSchema.error?.message ?? '', /readiness\.json|PASS/)

    // 5) 完备 standard bundle 放行
    seedValidBundle(cwd, 'drt_ok')
    const pOk = await runTool('present', {
      files: [{ path: 'drt_ok/final/readable-v1.md' }, { path: 'drt_ok/final/v1.md' }],
    }, lead)
    assert.equal(pOk.isError, false)
    assert.equal(counts.present, 1)

    // 6) quick_factual 豁免 readable 与 review/readiness.json，仅需 final/v1 + HITL2
    seedValidBundle(cwd, 'drt_qf', { quickFactual: true, withReader: false })
    const pQuick = await runTool('present', {
      files: [{ path: 'drt_qf/final/v1.md' }],
    }, lead)
    assert.equal(pQuick.isError, false)
    assert.equal(counts.present, 2)

    // 7) 非研究产物不受约束
    const pOther = await runTool('present', { files: [{ path: 'notes/misc.md' }] }, lead)
    assert.equal(pOther.isError, false)
    assert.equal(counts.present, 3)

    // 8) .. 穿越到 final.md 与跨 bundle 夹带未过审 bundle 均须被拦
    const pTraversal = await runTool('present', { files: [{ path: 'drt_block_final/evidence/../final.md' }] }, lead)
    assert.equal(pTraversal.isError, true, 'present must normalize .. paths before checking final.md')

    const pMultiBundleSmuggle = await runTool('present', {
      files: [
        { path: 'drt_ok/final/readable-v1.md' },
        { path: 'drt_ok/final/v1.md' },
        { path: 'drt_no_hitl2/final/readable-v1.md' },
        { path: 'drt_no_hitl2/final/v1.md' },
      ],
    }, lead)
    assert.equal(pMultiBundleSmuggle.isError, true, 'multi-bundle present must validate every bundle, not only anchor')
  } finally {
    await ctx.fiber.dispose()
  }
})


test('guards ②：present 拒绝跨工作区绝对/../symlink 终稿（工作区归属）', async () => {
  const base = mkdtempSync(join(tmpdir(), 'present-ws-'))
  const cwd = join(base, 'ws')
  mkdirSync(cwd, { recursive: true })
  const outer = join(base, 'outer')
  mkdirSync(outer, { recursive: true })
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    seedValidBundle(outer, 'drt_outer', { quickFactual: true })
    const cases = [
      ['absolute external', join(outer, 'drt_outer', 'final', 'v1.md')],
      ['relative ../ escape', '../outer/drt_outer/final/v1.md'],
    ] as const
    for (const [label, path] of cases) {
      const r = await runTool('present', { files: [{ path }] }, lead)
      assert.equal(r.isError, true, `${label}: ${String(r.error?.message)}`)
      assert.match(r.error?.message ?? '', /工作区|present-prereq/, label)
    }
    symlinkSync(join(outer, 'drt_outer'), join(cwd, 'alias-outer'))
    const symlinked = await runTool('present', { files: [{ path: 'alias-outer/final/v1.md' }] }, lead)
    assert.equal(symlinked.isError, true, 'symlink 指向工作区外必须被拒收')
    seedValidBundle(cwd, 'drt_ok', { quickFactual: true })
    const ok = await runTool('present', { files: [{ path: 'drt_ok/final/v1.md' }] }, lead)
    assert.equal(ok.isError, false, String(ok.error?.message))
  } finally {
    await ctx.fiber.dispose()
    rmSync(base, { recursive: true, force: true })
  }
})


test('guards：symlink 工作区合法绝对终稿放行、claims.finalRef 失配与损坏阻断、bash/pwsh 沙箱升级阻断、归档/废弃前缀守卫', async () => {
  const base = mkdtempSync(join(tmpdir(), 'present-sym-claims-'))
  try {
    const realWs = join(base, 'real-ws')
    const linkWs = join(base, 'link-ws')
    const outer = join(base, 'outer')
    mkdirSync(realWs, { recursive: true })
    mkdirSync(outer, { recursive: true })
    symlinkSync(realWs, linkWs)

    const bundle = seedValidBundle(realWs, 'drt_demo')
    writeFileSync(join(bundle, 'final', 'v2.md'), '# Final v2\n')
    writeFileSync(join(bundle, 'final', 'readable-v2.md'), '# Readable v2\n')
    seedValidBundle(outer, 'drt_outer', { quickFactual: true })
    symlinkSync(join(outer, 'drt_outer'), join(realWs, 'alias-outer'))

    const hSym = await createRuntimeHarness(linkWs)
    try {
      const lead = await hSym.makeAgent('a-sym-lead', { preset: 'lead' })
      // symlink cwd（类 macOS /var -> /private/var）下的工作区内绝对路径必须放行
      const okAbs = await hSym.runTool('present', {
        files: [
          { path: join(linkWs, 'drt_demo', 'final', 'readable-v1.md') },
          { path: join(linkWs, 'drt_demo', 'final', 'v1.md') },
        ],
      }, lead)
      assert.equal(okAbs.isError, false, `symlink cwd 内合法绝对终稿不得误拒: ${String(okAbs.error?.message)}`)

      // 同 cwd 下指向工作区外的 symlink 逃逸仍须被拦
      const outerEsc = await hSym.runTool('present', { files: [{ path: 'alias-outer/final/v1.md' }] }, lead)
      assert.equal(outerEsc.isError, true, 'symlink cwd 内外部 alias-outer 仍须被拦')
    } finally {
      await hSym.ctx.fiber.dispose()
    }

    const hClaims = await createRuntimeHarness(realWs)
    try {
      const lead = await hClaims.makeAgent('a-claims-lead', { preset: 'lead' })
      const critic = await hClaims.makeAgent('a-claims-critic', { preset: 'critic' })
      const editor = await hClaims.makeAgent('a-claims-editor', { preset: 'method-editor' })

      // review/claims.json finalRef=1 不可放行 final/v2.md
      writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
        version: 2,
        finalRef: 1,
        claims: [{ id: 'C1', text: 'x', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
      }))
      const staleV2 = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(staleV2.isError, true, 'claims.json finalRef=1 时不得放行 v2')
      assert.match(staleV2.error?.message ?? '', /finalRef=v1.*v2/)

      // 损坏的 review/claims.json 同样阻断
      writeFileSync(join(bundle, 'review', 'claims.json'), '{bad json')
      const badClaims = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(badClaims.isError, true, '损坏的 claims.json 须阻断 present')

      // 更新 claims.finalRef=2 并由 Critic 重签 v3 readiness 绑定 v2 内容后放行 v2
      writeFileSync(join(bundle, 'review', 'claims.json'), JSON.stringify({
        version: 2,
        finalRef: 2,
        claims: [{ id: 'C1', text: 'x', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
      }))
      const v2Sha = createHash('sha256').update(readFileSync(join(bundle, 'final', 'v2.md'))).digest('hex')
      writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
        version: 3,
        readiness: 'PASS',
        conditional: false,
        round: 2,
        at: '2026-12-26T00:00:00.000Z',
        counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
        finalSha256: v2Sha,
        finalRef: 2,
      }))
      // 未登记 v2 的 HITL2 拍板时，旧版 HITL2 不得放行 v2
      const noV2Hitl2 = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(noV2Hitl2.isError, true, '仅有 v1 HITL2 拍板不得放行 v2')
      assert.match(noV2Hitl2.error?.message ?? '', /缺 v2 的 HITL2/)

      writeFileSync(
        join(bundle, 'question.md'),
        `${readFileSync(join(bundle, 'question.md'), 'utf8').trimEnd()}\n- HITL2: v2 用户拍板通过，允许交付\n`,
      )
      const okV2 = await hClaims.runTool('present', {
        files: [
          { path: 'drt_demo/final/readable-v2.md' },
          { path: 'drt_demo/final/v2.md' },
        ],
      }, lead)
      assert.equal(okV2.isError, false, String(okV2.error?.message))

      // bash / pwsh sandbox_permissions 单调阻断
      for (const tool of ['bash', 'pwsh'] as const) {
        const esc = await hClaims.runTool(tool, { command: 'ls', sandbox_permissions: 'danger-full-access' }, lead)
        assert.equal(esc.isError, true, `${tool} sandbox_permissions 必须阻断`)
        assert.match(esc.error?.message ?? '', /\[guard:no-sandbox-escalation\]/)
      }

      // archive/ 与 _abandoned/ 前缀下的 Critic 白名单与 Method Editor 只读守卫
      assert.equal(isCriticRestrictedTarget('archive/drt_demo/final.md', realWs), true)
      assert.equal(isCriticRestrictedTarget('_abandoned/drt_demo/notes.md', realWs), true)
      assert.equal(isCriticRestrictedTarget('archive/drt_demo/review.md', realWs), false)
      assert.equal(isCriticRestrictedTarget('_abandoned/drt_demo/review.md', realWs), false)
      assert.equal(isMethodEditorRestrictedTarget('_abandoned/drt_demo/notes.md', realWs), true)
      assert.equal((await hClaims.runTool('write', { file_path: '_abandoned/drt_demo/notes.md', content: 'x' }, critic)).isError, true)
      assert.equal((await hClaims.runTool('write', { file_path: '_abandoned/drt_demo/notes.md', content: 'x' }, editor)).isError, true)
    } finally {
      await hClaims.ctx.fiber.dispose()
    }
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})


// 负例留证 2026-12-20：BUG-872——present 前置读 review/readiness.json 的原 PASS 计数校验只看
// readiness 字面；PASS 带 critical 4/unverified 5 被 parse 当合法 → present 放行。修复后 same parser
// 判定 invalid → present 前置被拒。
test('BUG-872：present 前置拒绝 readiness PASS 但 counts.critical/unverified 非零', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool, counts } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-872-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_872', { rawReadinessJson: JSON.stringify({ version: 2, readiness: 'PASS', conditional: false, counts: { critical: 4, major: 2, minor: 0, unverified: 5, rechecked_urls: 0 } }) })
    const before = counts.present
    const res = await runTool('present', { files: [{ path: 'drt_872/final/readable-v1.md' }, { path: 'drt_872/final/v1.md' }] }, lead)
    assert.equal(res.isError, true, '带非零 critical/unverified 的 PASS 不得过 present 前置')
    assert.match(res.error?.message ?? '', /PASS|readiness/)
    assert.equal(counts.present, before, '被拒的 present 不得进入工具体')
  } finally { await ctx.fiber.dispose() }
})


// 负例留证 2026-12-20：BUG-873——present 前置把 §Decisions 里的否定句「尚未完成 HITL2 拍板」
// 当 HITL2 记录（isHitl2Mention true）→ present 放行。修复后 isHitl2Mention 拒未完成式。
test('BUG-873：present 拒绝 §Decisions 的否定 HITL2 记录行', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-873-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_873', { hitl2: false })
    const qPath = join(cwd, 'drt_873', 'question.md')
    writeFileSync(qPath, `${readFileSync(qPath, 'utf8')}\n- 尚未完成 HITL2 拍板\n`)
    const res = await runTool('present', { files: [{ path: 'drt_873/final/readable-v1.md' }, { path: 'drt_873/final/v1.md' }] }, lead)
    assert.equal(res.isError, true, '否定句 HITL2 不得满足交付前门')
    assert.match(res.error?.message ?? '', /HITL2/)
  } finally { await ctx.fiber.dispose() }
})


// 负例留证 2026-12-21：BUG-944——validateSingleBundlePresent 只查 reader 版本集合成员，audit-first 的 files 也能过，
// 但 guard 文案与 reader-final SKILL 都承诺「读者版第一、审计源第二」。红配方：去掉 firstPresent 顺序判据 → 本例红。
test('BUG-944：present 前置要求读者版排在该 bundle 首位（audit-first 拒绝，reader-first 放行）', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-944-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_order')
    const auditFirst = await runTool('present', {
      files: [{ path: 'drt_order/final/v1.md' }, { path: 'drt_order/final/readable-v1.md' }],
    }, lead)
    assert.equal(auditFirst.isError, true, 'audit-first 必须被拒')
    assert.match(auditFirst.error?.message ?? '', /首位|读者版/)
    const readerFirst = await runTool('present', {
      files: [{ path: 'drt_order/final/readable-v1.md' }, { path: 'drt_order/final/v1.md' }],
    }, lead)
    assert.equal(readerFirst.isError, false, `reader-first 仍须放行：${String(readerFirst.error?.message)}`)
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-22：BUG-998 — drt_demo/final 为目录 symlink 时 validatePresentGuard 丢弃原始词法身份放行未审稿。
test('BUG-998 validatePresentGuard：drt_demo/final 目录 symlink 不得绕过 present-prereq', () => {
  const root = mkdtempSync(join(tmpdir(), 'dr-bug998-'))
  try {
    mkdirSync(join(root, 'drt_demo'), { recursive: true })
    mkdirSync(join(root, 'data-v2'), { recursive: true })
    writeFileSync(join(root, 'data-v2', 'v1.md'), '# unreviewed')
    symlinkSync(join(root, 'data-v2'), join(root, 'drt_demo', 'final'))
    const io = { existsSync: () => true, readTextSync: () => 'FAIL' }
    const denied = validatePresentGuard({
      args: { files: [{ path: 'drt_demo/final/v1.md' }] },
      cwd: root,
      workspaceRoot: root,
      io,
    })
    assert.ok(denied !== null, 'symlinked final/ 必须被 present-prereq 拦截')
    assert.match(denied ?? '', /present-prereq/)
    const fromSub = validatePresentGuard({
      args: { files: [{ path: 'v1.md' }] },
      cwd: join(root, 'drt_demo', 'final'),
      workspaceRoot: root,
      io,
    })
    assert.ok(fromSub !== null, 'cd drt_demo/final 后相对 present 亦须被拒')
    // 负控：普通非 drt_ 路径仍放行
    assert.equal(validatePresentGuard({
      args: { files: [{ path: 'data-v2/v1.md' }] },
      cwd: root,
      workspaceRoot: root,
      io,
    }), null)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})


// 负例留证 2026-12-22：BUG-1014 — guards 在 POSIX 上处理 Windows 盘符绝对路径 C:/ws/drt_x/final/v1.md 不得拼接 process.cwd()。
test('BUG-1014 validatePresentGuard：POSIX 宿主下识别 Windows 盘符绝对路径不拼接 process.cwd()', () => {
  const seen: string[] = []
  const msg = validatePresentGuard({
    args: { files: [{ path: 'C:/ws/drt_x/final/v1.md' }] },
    cwd: 'C:/ws',
    workspaceRoot: 'C:/ws',
    io: {
      existsSync: (p) => { seen.push(p); return false },
      readTextSync: () => null,
    },
  })
  assert.ok(msg !== null)
  assert.equal(msg.includes(`${process.cwd()}/C:`), false, `不得拼接 process.cwd()：${msg}`)
  assert.equal(msg.includes('C:/ws/drt_x'), true, `应保留 Windows 盘符路径：${msg}`)
  assert.equal(seen.every(p => !p.includes(`${process.cwd()}/C:`)), true)
})


// 负例留证 2026-12-22：BUG-1012 — validatePresentGuard 拒空终稿、纯空白读者版与缺失/空白 review.md。
test('BUG-1012 validatePresentGuard：拒绝空 final/v2.md、空白 readable-v2.md 与缺失 review.md', () => {
  const validV2Final = '# Final v2\n正文\n'
  const validV2Sha = createHash('sha256').update(Buffer.from(validV2Final, 'utf8')).digest('hex')
  const files: Record<string, string> = {
    '/ws/drt_x/question.md': '# Q\n- 研究类型: comparison\n## Decisions\n- 2026-12-22 HITL2 v2 定稿\n',
    '/ws/drt_x/final/v2.md': '',
    '/ws/drt_x/final/readable-v2.md': '   \n',
    '/ws/drt_x/review/readiness.json': JSON.stringify({
      version: 3, round: 1, readiness: 'PASS', conditional: false,
      at: '2026-12-26T00:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      finalSha256: validV2Sha,
      finalRef: 2,
    }),
    '/ws/drt_x/review/claims.json': JSON.stringify({
      version: 2,
      finalRef: 2,
      claims: [{ id: 'C1', text: '正文', critical: true, topics: ['T1'], evidence: ['evidence/e1.md'], urls: [] }],
    }),
    '/ws/drt_x/review/verdicts-r1.json': JSON.stringify({
      version: 1,
      round: 1,
      batches: [{
        session: 'child-1012',
        preset: 'critic',
        depth: 1,
        raw: JSON.stringify([{ claim_id: 'C1', verdict: 'supported', quote: '正文', reason: 'ok', rechecked_urls: [], source_tier_ok: true }]),
      }],
      verdicts: [{ claim_id: 'C1', verdict: 'supported', quote: '正文', reason: 'ok', rechecked_urls: [], source_tier_ok: true, batch: 0 }],
    }),
  }
  const io = {
    existsSync: (p: string) => p in files || p === '/ws/drt_x' || p === '/ws/drt_x/review',
    readTextSync: (p: string) => files[p] ?? null,
  }
  const msg = validatePresentGuard({
    args: { files: [{ path: 'drt_x/final/readable-v2.md' }, { path: 'drt_x/final/v2.md' }] },
    cwd: '/ws',
    workspaceRoot: '/ws',
    io,
  })
  assert.ok(msg !== null, '空终稿/空白读者版/缺失 review.md 必须被拒')
  assert.match(msg, /空|review\.md/)

  // 正控：补齐非空内容后通过
  files['/ws/drt_x/final/v2.md'] = validV2Final
  files['/ws/drt_x/final/readable-v2.md'] = '# Reader v2\n正文\n'
  files['/ws/drt_x/review.md'] = '# Review\nreadiness: PASS\n'
  assert.equal(validatePresentGuard({
    args: { files: [{ path: 'drt_x/final/readable-v2.md' }, { path: 'drt_x/final/v2.md' }] },
    cwd: '/ws',
    workspaceRoot: '/ws',
    io,
  }), null)
})


// 负例留证 2026-12-23：BUG-1081 — 重复键与 Unicode 转义重复键 JSON 必须由 parseStrictJson/parseClaims、可裸写 brief.json 与 validatePresentGuard 拒收。
test('BUG-1081 guards/policy：validatePresentGuard 与窄工具纯核拒收重复键 JSON（claims/protocol 已退出写后正则）', () => {
  const dupClaims = '{"version":2,"finalRef":1,"finalRef":2,"claims":[{"id":"C1","text":"x","critical":true,"topics":["t"],"evidence":["evidence/e1.md"],"urls":["https://a.com"]}]}'
  const escDupClaims = '{"version":2,"finalRef":1,"\\u0066inalRef":2,"claims":[{"id":"C1","text":"x","critical":true,"topics":["t"],"evidence":["evidence/e1.md"],"urls":["https://a.com"]}]}'
  const dupProtocol = '{"schema":1,"status":"draft","status":"approved","topics":["t"],"approvedBy":"u"}'
  // D3a: review/claims.json 与 protocol.json 已改由前置硬封禁与窄工具独占校验，不再走 inspectWrittenArtifact
  assert.equal(inspectWrittenArtifact('drt_a/review/claims.json', dupClaims, '/ws'), null)
  assert.equal(inspectWrittenArtifact('drt_a/protocol.json', dupProtocol, '/ws'), null)
  // 窄工具共用纯核与可裸写 JSON（brief.json）仍拒收重复键及 Unicode 转义重复键
  assert.equal(parseStrictJson(dupClaims).ok, false)
  assert.equal(parseStrictJson(escDupClaims).ok, false)
  assert.equal(parseStrictJson(dupProtocol).ok, false)
  assert.ok(parseClaims(dupClaims).problems.length > 0)
  assert.match(inspectWrittenArtifact('drt_a/final/brief.json', '{"schemaVersion":1,"schemaVersion":1}', '/ws') ?? '', /重复键|duplicate/i)
  const files = new Map<string, string>([
    ['/ws/drt_a/question.md', '## Research Type\nstandard\n## Decisions\n- [HITL2] 定稿（按现稿交付）\n'],
    ['/ws/drt_a/final/v2.md', '# report'],
    ['/ws/drt_a/final/readable-v2.md', '# reader'],
    ['/ws/drt_a/review.md', '# review'],
    ['/ws/drt_a/review/readiness.json', '{"version":2,"readiness":"PASS","counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0}}'],
    ['/ws/drt_a/review/claims.json', dupClaims],
  ])
  const io = {
    existsSync: (p: string) => files.has(p) || p === '/ws/drt_a' || p === '/ws/drt_a/review',
    readTextSync: (p: string) => files.get(p) ?? null,
  }
  const blocked = validatePresentGuard({
    args: { files: ['drt_a/final/readable-v2.md', 'drt_a/final/v2.md'] },
    cwd: '/ws',
    workspaceRoot: '/ws',
    io,
  })
  assert.match(blocked ?? '', /duplicate|重复键|不合法/i, 'present 守卫必须拒收含重复键的 review/claims.json')

  // D3a: HITL1 立项三问卡首问必须带结构化 id: "research_type"
  const missingResearchTypeId = validateAskUserGuard({
    args: {
      questions: [
        { header: '研究类型', question: '请选择研究类型', options: [{ label: '标准调研(Recommended)' }] },
        { header: '深度与篇幅', question: '请选择深度', options: [{ label: '标准(Recommended)' }] },
        { header: '时间口径与语言', question: '请选择时间口径', options: [{ label: '中文(Recommended)' }] },
      ],
    },
    io,
  })
  assert.match(missingResearchTypeId ?? '', /research_type/, '缺 id=research_type 的 HITL1 三问卡必须被拦')
  const validResearchTypeId = validateAskUserGuard({
    args: {
      questions: [
        { id: 'research_type', header: '研究类型', question: '请选择研究类型', options: [{ label: '标准调研(Recommended)' }] },
        { id: 'depth_shape', header: '深度与篇幅', question: '请选择深度', options: [{ label: '标准(Recommended)' }] },
        { id: 'time_language', header: '时间口径与语言', question: '请选择时间口径', options: [{ label: '中文(Recommended)' }] },
      ],
    },
    io,
  })
  assert.equal(validResearchTypeId, null, '带 id=research_type 的 HITL1 三问卡必须放行')
})


// 负例留证 2026-12-26：M1.1 路径 β — 审后改 1 字节 / 拷贝篡改 / rerun v2 未重审必拦，polish 重签放行，quick_factual 双态。
test('M1.1 present 守卫内容哈希绑定：审后改 1 字节/拷贝篡改/rerun v2 未重审必拦，polish 重签放行，quick_factual 双态', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-m11-lead', { preset: 'lead' })
    const bundle = seedValidBundle(cwd, 'drt_m11')

    // 1) 正控：v3 绑定完全匹配 → present 放行
    const ok1 = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v1.md' }, { path: 'drt_m11/final/v1.md' }] }, lead)
    assert.equal(ok1.isError, false, `绑定匹配应放行: ${ok1.error?.message ?? ''}`)

    // 2) 拷贝篡改（审后改 final/v1.md 1 字节）→ present 必拦
    const orig = readFileSync(join(bundle, 'final', 'v1.md'), 'utf8')
    writeFileSync(join(bundle, 'final', 'v1.md'), `${orig} `)
    const tamper = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v1.md' }, { path: 'drt_m11/final/v1.md' }] }, lead)
    assert.equal(tamper.isError, true, '审后改 1 字节必须拦截')
    assert.match(tamper.error?.message ?? '', /内容哈希/)

    // 3) polish 改稿后由 Critic 重签 v3（匹配新哈希、round+1）→ present 放行
    const polished = `${orig}\n补充说明。\n`
    writeFileSync(join(bundle, 'final.md'), polished)
    writeFileSync(join(bundle, 'final', 'v1.md'), polished)
    const polishedSha = createHash('sha256').update(Buffer.from(polished, 'utf8')).digest('hex')
    writeFileSync(join(bundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 2,
      at: '2026-12-26T01:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: polishedSha,
      finalRef: 1,
    }))
    const afterPolish = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v1.md' }, { path: 'drt_m11/final/v1.md' }] }, lead)
    assert.equal(afterPolish.isError, false, `polish 重签后应放行: ${afterPolish.error?.message ?? ''}`)

    // 4) rerun v2 未重审（finalRef=1 且哈希仍指向 v1）→ present v2 必拦
    writeFileSync(join(bundle, 'final', 'v2.md'), '# Final v2\nExpanded content.\n')
    writeFileSync(join(bundle, 'final', 'readable-v2.md'), '# Readable v2\n')
    const rerunBlocked = await runTool('present', { files: [{ path: 'drt_m11/final/readable-v2.md' }, { path: 'drt_m11/final/v2.md' }] }, lead)
    assert.equal(rerunBlocked.isError, true, 'rerun v2 未重审必须拦截')
    assert.match(rerunBlocked.error?.message ?? '', /内容哈希|finalRef/)

    // 5) quick_factual 双态：无 readiness.json 继续豁免；若有 v3 PASS 但哈希失配则必拦
    const qfBundle = seedValidBundle(cwd, 'drt_m11_qf', { quickFactual: true })
    const qfOk = await runTool('present', { files: [{ path: 'drt_m11_qf/final/v1.md' }] }, lead)
    assert.equal(qfOk.isError, false, `quick_factual 无 readiness.json 应豁免: ${qfOk.error?.message ?? ''}`)
    writeFileSync(join(qfBundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-26T01:00:00.000Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      finalSha256: '0'.repeat(64),
      finalRef: 1,
    }))
    const qfTamper = await runTool('present', { files: [{ path: 'drt_m11_qf/final/v1.md' }] }, lead)
    assert.equal(qfTamper.isError, true, 'quick_factual 存在 v3 PASS 但哈希失配必须拦截')
    assert.match(qfTamper.error?.message ?? '', /内容哈希/)
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-26：M1.2a+c — ask_user_question 四条零误伤硬守卫与 Lead 独占 4 类工件（5 红 + 6 绿防误伤矩阵）。
test('M1.2a+c：ask_user_question 四条硬守卫与 Lead 独占 topics/plan/findings（5 红 + 6 绿防误伤）', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-m12-lead', { preset: 'lead' })
    const scout = await h.makeAgent('a-m12-scout', { preset: 'scout', parentAgent: lead })
    const analyst = await h.makeAgent('a-m12-analyst', { preset: 'analyst', parentAgent: lead })
    const worker = await h.makeAgent('a-m12-worker', { preset: 'research-worker', parentAgent: lead })

    // 建唯一单 bundle（standard，尚无 review.md 与 review/readiness.json）
    const singleBundle = join(cwd, 'drt_single')
    mkdirSync(singleBundle, { recursive: true })
    writeFileSync(join(singleBundle, 'question.md'), '## Research Type\nstandard\n')

    const hitl2Options = [{ label: '定稿（按现稿交付）(Recommended)' }, { label: '补研究' }, { label: '改说法' }]
    const hitl1PlanOptions = [{ label: '按计划开跑(Recommended)' }, { label: '修订计划' }, { label: '放弃' }]

    // === 5 组红例 ===
    // 红 1：误传废弃/错误键 wait 或 wait_seconds
    const badWait = await h.runTool('ask_user_question', {
      wait: -1,
      questions: [{ id: 'research_type', header: '研究类型', options: [{ label: '深度' }] }],
    }, lead)
    assert.equal(badWait.isError, true, 'wait 错参必须被拒')
    const badWaitInfo: unknown = badWait.error?.info
    assert.equal(typeof badWaitInfo === 'object' && badWaitInfo !== null ? Reflect.get(badWaitInfo, 'code') : undefined, 'ASK_USER_GUARD_DENIED')
    assert.match(badWait.error?.message ?? '', /timeout/)

    const badWaitSec = await h.runTool('ask_user_question', {
      wait_seconds: 600,
      questions: [{ id: 'q1', header: '确认', options: [{ label: '是' }] }],
    }, lead)
    assert.equal(badWaitSec.isError, true, 'wait_seconds 错参必须被拒')

    // 红 2：HITL2 缺 timeout: -1
    const hitl2NoTimeout = await h.runTool('ask_user_question', {
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(hitl2NoTimeout.isError, true, 'HITL2 缺 timeout:-1 必须被拒')
    assert.match(hitl2NoTimeout.error?.message ?? '', /timeout: -1/)

    // 红 3：hitl1_plan / hitl2_delivery 缺结构化 id
    const planNoId = await h.runTool('ask_user_question', {
      questions: [{ id: 'custom_plan', header: '计划确认', options: hitl1PlanOptions }],
    }, lead)
    assert.equal(planNoId.isError, true, '计划确认卡缺 id=hitl1_plan 必须被拒')
    assert.match(planNoId.error?.message ?? '', /hitl1_plan/)

    const hitl2NoId = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'review_confirm', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(hitl2NoId.isError, true, 'HITL2 缺 id=hitl2_delivery 必须被拒')
    assert.match(hitl2NoId.error?.message ?? '', /hitl2_delivery/)

    // 红 4：非 quick_factual 单 bundle 在 review.md 与 review/readiness.json 两者全缺时发 HITL2
    const hitl2NoReview = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(hitl2NoReview.isError, true, '两者全缺时发 HITL2 必须被拒')
    assert.match(hitl2NoReview.error?.message ?? '', /review\.md.*readiness\.json/)

    // 红 5：非顶层 Lead 写 topics.md / plan.md / plan/** / findings.md / journal.md 必须被拒
    for (const actor of [scout, analyst, worker]) {
      for (const rel of ['topics.md', 'plan.md', 'plan/v1.md', 'findings.md', 'journal.md']) {
        const denied = await h.runTool('write', { file_path: `drt_single/${rel}`, content: '# bad\n' }, actor)
        assert.equal(denied.isError, true, `${actor.id} 不得写 ${rel}`)
        assert.match(denied.error?.message ?? '', /\[guard:artifact-owner\].*lead/)
      }
    }
    assert.equal(h.counts.ask_user_question, 0, '以上全部红例不得进入 ask_user_question 执行体')

    // === 6 组防误伤绿例 ===
    // 绿 1：readiness: FAIL 存在（如 3 轮超界升级 / unverifiable 升级）→ HITL2 必须放行！
    mkdirSync(join(singleBundle, 'review'), { recursive: true })
    writeFileSync(join(singleBundle, 'review.md'), '# Review\nreadiness: FAIL\n')
    writeFileSync(join(singleBundle, 'review', 'readiness.json'), JSON.stringify({
      version: 3, readiness: 'FAIL', conditional: false, round: 3, at: '2026-12-26T00:00:00Z',
      counts: { critical: 1, major: 0, minor: 0, unverified: 1, rechecked_urls: 2 },
    }))
    const failEscalation = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(failEscalation.isError, false, `readiness: FAIL 合法升级绝不得被拦: ${failEscalation.error?.message ?? ''}`)

    // 绿 2：clarification 与 hitl1_intake（含超 200 字题干）放行，合法 hitl1_plan 放行
    const clarif = await h.runTool('ask_user_question', {
      questions: [{ id: 'clarify', header: '确认', question: '长'.repeat(300), options: [{ label: '要' }, { label: '不要' }] }],
    }, lead)
    assert.equal(clarif.isError, false, 'clarification 与 200 字以上题干必须放行')

    const intake = await h.runTool('ask_user_question', {
      questions: [{ id: 'research_type', header: '研究类型', options: [{ label: '标准(Recommended)' }] }],
    }, lead)
    assert.equal(intake.isError, false, 'hitl1_intake 必须放行')

    const validPlanCard = await h.runTool('ask_user_question', {
      questions: [{ id: 'hitl1_plan', header: '计划确认', options: hitl1PlanOptions }],
    }, lead)
    assert.equal(validPlanCard.isError, false, '带 id=hitl1_plan 的计划确认卡必须放行')

    // 绿 3：顶层 Lead 写 topics.md / plan.md / plan/** 放行；findings.md 走工具锁（Wave E2）
    for (const rel of ['topics.md', 'plan.md', 'plan/v1.md']) {
      const okLead = await h.runTool('write', { file_path: `drt_single/${rel}`, content: '# ok\n' }, lead)
      assert.equal(okLead.isError, false, `顶层 Lead 写 ${rel} 必须放行`)
    }
    const leadFindingsBare = await h.runTool('write', { file_path: 'drt_single/findings.md', content: '# ok\n' }, lead)
    assert.deepEqual(leadFindingsBare.error?.info, { name: 'DeepResearchGuardError', code: 'FINDINGS_BARE_WRITE' })

    // 绿 4：Wave E2 锁死 leads.md 与 evidence/<card>.md 裸写，豁免 evidence/_failed.md
    assert.deepEqual(
      (await h.runTool('write', { file_path: 'drt_single/leads.md', content: '## L1\n' }, scout)).error?.info,
      { name: 'DeepResearchGuardError', code: 'LEADS_BARE_WRITE' },
    )
    assert.deepEqual(
      (await h.runTool('write', { file_path: 'drt_single/leads.md', content: '## L1\n' }, worker)).error?.info,
      { name: 'DeepResearchGuardError', code: 'LEADS_BARE_WRITE' },
    )
    assert.deepEqual(
      (await h.runTool('write', { file_path: 'drt_single/evidence/e1.md', content: VALID_EVIDENCE }, analyst)).error?.info,
      { name: 'DeepResearchGuardError', code: 'EVIDENCE_BARE_WRITE' },
    )
    assert.deepEqual(
      (await h.runTool('write', { file_path: 'drt_single/evidence/e2.md', content: VALID_EVIDENCE }, worker)).error?.info,
      { name: 'DeepResearchGuardError', code: 'EVIDENCE_BARE_WRITE' },
    )
    assert.equal((await h.runTool('write', { file_path: 'drt_single/evidence/_failed.md', content: '# failed\n' }, analyst)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_single/evidence/_failed.md', content: '# failed\n' }, worker)).isError, false)

    // 红 6：多 bundle 但当前会话已写绑定 drt_single，且该 bundle 未审查 → 仍须拒，不再 fail-open。
    const secondBundle = join(cwd, 'drt_second')
    mkdirSync(secondBundle, { recursive: true })
    writeFileSync(join(secondBundle, 'question.md'), '## Research Type\nstandard\n')
    const bindingCallId = ToolCallId('call-m12-write-binding')
    lead.session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: bindingCallId,
      name: 'write',
      arguments: JSON.stringify({ file_path: 'drt_single/topics.md', content: '# Topics\n' }),
    })
    lead.session.append('tool/result', {
      turn: 1,
      step: 1,
      message: createToolResultMessage({
        callId: bindingCallId,
        content: [{ type: 'text', text: 'ok' }],
        isError: false,
      }),
    }, { surfaceOp: 'append' })
    rmSync(join(singleBundle, 'review.md'))
    rmSync(join(singleBundle, 'review'), { recursive: true, force: true })
    const multiBundle = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(multiBundle.isError, true, '多 bundle + 当前会话写绑定仍须检查绑定 bundle 的审查工件')
    assert.match(multiBundle.error?.message ?? '', /review\.md.*readiness\.json/)

    // 绿 5：多 bundle 下，当前会话写绑定的 bundle 已有审查工件 → 放行 HITL2。
    writeFileSync(join(singleBundle, 'review.md'), '# Review\nreadiness: FAIL\n')
    const multiBundleBound = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(multiBundleBound.isError, false, '多 bundle 下写绑定 bundle 有审查工件时必须放行')

    // 绿 6：单 bundle quick_factual 无 review.md / readiness.json → 放行 HITL2
    rmSync(secondBundle, { recursive: true, force: true })
    rmSync(join(singleBundle, 'review.md'))
    writeFileSync(join(singleBundle, 'question.md'), '## Research Type\nquick_factual\n')
    const qfHitl2 = await h.runTool('ask_user_question', {
      timeout: -1,
      questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: hitl2Options }],
    }, lead)
    assert.equal(qfHitl2.isError, false, 'quick_factual 免审必须放行 HITL2')
  } finally {
    await h.ctx.fiber.dispose()
  }
})


test('M1.2a 多 bundle 且无会话写绑定：HITL2 守卫 fail-closed，不静默放行', () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）' }] }],
  }
  const io = {
    existsSync: (p: string): boolean => p === '/ws/drt_a' || p === '/ws/drt_b' || p.endsWith('/question.md'),
    readTextSync: (p: string): string | null => p.endsWith('/question.md') ? '## Research Type\nstandard\n' : null,
    listDrtBundlesSync: (): readonly string[] => ['drt_a', 'drt_b'],
  }
  assert.match(validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }) ?? '', /多个 drt_\* bundle/)
})


test('BUG-1168: validatePresentGuard rejects same-bundle symlink and preserves lexical firstPresent order', () => {
  const ws = mkdtempSync(join(tmpdir(), 'r7-pres-'))
  try {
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
    assert.ok(res !== null && /symlink|首位/.test(res))
  } finally {
    rmSync(ws, { recursive: true, force: true })
  }
})


// 负例留证 2026-12-27：BUG-1240 — cwd 基名像 bundle 但没有 manifest 时必须回落真实 bundle；会话写绑定优先于 cwd。
// 负例留证 2026-12-27：BUG-1242 — workspaceRoot 锚定后祖先 drt_* 不抢 slug；无根旧调用保持原样。
// 负例留证 2026-12-27：BUG-1243 — seeded/fork 继承前缀里的写不得当成本会话写绑定。
// 负例留证 2026-12-27：BUG-1244 — 空 review.md / {} readiness / 只有 readiness 无 review 都不算审查工件。
// 负例留证 2026-12-27：BUG-1245 — 多 bundle 全 quick_factual 的歧义豁免必须可达。
// 负例留证 2026-12-27：BUG-1246 — 非 bundle 的 review/readiness.json 不再命中纯形状兜底。
// 负例留证 2026-12-27：BUG-1247 — 只信 callId 配对的成功 tool/result 写。
test('BUG-1240, BUG-1241, BUG-1242, BUG-1243, BUG-1244, BUG-1245, BUG-1246, BUG-1247: HITL2 守卫 bundle 身份、内容与写绑定矩阵', () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
  }
  const standard = '## Research Type\nstandard\n'
  const quick = '## Research Type\nquick_factual\n'
  const reviewPass = '# Review\nreadiness: PASS\n'
  const reviewFail = '# Review\nreadiness: FAIL\n'
  const memoryIo = (files: Record<string, string>, bundles: readonly string[]) => ({
    existsSync: (p: string): boolean => Object.hasOwn(files, p),
    readTextSync: (p: string): string | null => files[p] ?? null,
    listDrtBundlesSync: (): readonly string[] => bundles,
  })

  // BUG-1240：cwd 的基名像 bundle，但没有 question.md/run.md；真正 bundle 在下面一层。
  {
    const files: Record<string, string> = {
      '/ws/drt_projects': '',
      '/ws/drt_projects/drt_demo': '',
      '/ws/drt_projects/drt_demo/question.md': standard,
      '/ws/drt_projects/drt_demo/review.md': reviewPass,
    }
    const io = memoryIo(files, ['drt_demo'])
    assert.equal(
      validateAskUserGuard({ args, cwd: '/ws/drt_projects', workspaceRoot: '/ws/drt_projects', io }),
      null,
      'drt_projects 不是 bundle，应回落到含 question.md 的 drt_demo',
    )
    delete files['/ws/drt_projects/drt_demo/review.md']
    assert.match(
      validateAskUserGuard({ args, cwd: '/ws/drt_projects', workspaceRoot: '/ws/drt_projects', io }) ?? '',
      /review\.md/,
      '真 bundle 缺审查工件仍须拒',
    )
  }

  // BUG-1240：会话写绑定必须压过 cwd 的形状推断（cwd 真在另一个已审 bundle 里）。
  {
    const files: Record<string, string> = {
      '/ws/drt_a': '',
      '/ws/drt_a/question.md': standard,
      '/ws/drt_a/review.md': reviewPass,
      '/ws/drt_b': '',
      '/ws/drt_b/question.md': standard,
    }
    const io = memoryIo(files, ['drt_a', 'drt_b'])
    assert.match(
      validateAskUserGuard({ args, cwd: '/ws/drt_a', workspaceRoot: '/ws', io, sessionBundleSlug: 'b' }) ?? '',
      /review\.md/,
      '绑定 b（未审）不得被 cwd 的 drt_a（已审）抢占',
    )
  }

  // BUG-1242：workspaceRoot 锚定后祖先 drt_* 不再抢 slug；无根调用保留旧行为作负控。
  const slugRe = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
  assert.equal(
    extractSlugFromToolArgs(
      'write',
      { file_path: '/Users/alice/drt_projects/drt_demo/topics.md' },
      slugRe,
      { workspaceRoot: '/Users/alice/drt_projects' },
    ),
    'demo',
  )
  assert.equal(
    extractSlugFromToolArgs('write', { file_path: 'drt_demo/topics.md' }, slugRe, { workspaceRoot: '/Users/alice/drt_projects' }),
    'demo',
  )
  assert.equal(
    extractSlugFromToolArgs(
      'write',
      { file_path: 'drt_notes/x.md' },
      slugRe,
      { workspaceRoot: '/Users/alice/drt_projects', isBundle: slug => slug === 'demo' },
    ),
    null,
    'drt_notes 不是 bundle，不得产生写绑定',
  )
  assert.equal(
    extractSlugFromToolArgs('write', { file_path: '/Users/alice/drt_projects/drt_demo/topics.md' }, slugRe),
    'projects',
    '负控：无 workspaceRoot 的旧调用保持原样',
  )

  // BUG-1244：存在性 ≠ 内容；空 review / {} readiness / 只有 readiness 无 review 都不得放行。
  const passDecl = JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-12-26T00:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: 'a'.repeat(64),
    finalRef: 1,
  })
  const baseFiles = { '/ws/drt_a': '', '/ws/drt_a/question.md': standard }
  for (const [label, extra] of [
    ['empty review', { '/ws/drt_a/review.md': '' }],
    ['empty readiness object', { '/ws/drt_a/review.md': reviewPass, '/ws/drt_a/review': '', '/ws/drt_a/review/readiness.json': '{}' }],
    ['valid readiness only', { '/ws/drt_a/review.md': '', '/ws/drt_a/review': '', '/ws/drt_a/review/readiness.json': passDecl }],
    ['review without terminal verdict', { '/ws/drt_a/review.md': '# Review\nLooks fine.\n' }],
  ] as const) {
    const files: Record<string, string> = { ...baseFiles, ...extra }
    const io = memoryIo(files, ['drt_a'])
    assert.notEqual(validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }), null, label)
  }
  {
    const files: Record<string, string> = { ...baseFiles, '/ws/drt_a/review.md': reviewFail }
    const io = memoryIo(files, ['drt_a'])
    assert.equal(
      validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }),
      null,
      '合法 FAIL 升级仍放行',
    )
  }

  // BUG-1245：多 bundle 但每个候选都是 quick_factual → 豁免可达；任一 standard → 仍 fail-closed。
  {
    const files: Record<string, string> = {
      '/ws/drt_a': '',
      '/ws/drt_a/question.md': quick,
      '/ws/drt_b': '',
      '/ws/drt_b/question.md': quick,
    }
    const io = memoryIo(files, ['drt_a', 'drt_b'])
    assert.equal(
      validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }),
      null,
      '全部候选 quick_factual 的 ambiguous 必须放行',
    )
    files['/ws/drt_b/question.md'] = standard
    assert.match(
      validateAskUserGuard({ args, cwd: '/ws', workspaceRoot: '/ws', io }) ?? '',
      /多个 drt_\* bundle/,
      'standard 的 ambiguous 仍拒',
    )
  }

  // BUG-1246：非 bundle 的裸 review/readiness.json 不再命中；bundle 内仍命中。
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', '/ws', '/ws'), false)
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', '/ws/drt_demo', '/ws'), true)
  assert.equal(isReadinessDeclarationTarget('../review/readiness.json', '/ws/drt_demo/evidence', '/ws'), true)
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', undefined, '/ws'), true, 'cwd 缺席时保持 fail-closed')
  assert.equal(isCriticRestrictedTarget('review/readiness.json', '/ws', '/ws'), false)

  // BUG-1247：只有 callId 配对到成功 tool/result 的写才改绑定；失败/缺失/未知结果都不算。
  const writeCall = (callId: string, slug: string) => toolCall({
    callId,
    name: 'write',
    arguments: { file_path: `drt_${slug}/topics.md` },
  })
  const okResult = (callId: string) => toolResult({ callId, text: 'ok' })
  const failedResult = (callId: string) => toolResult({ callId, text: 'denied', isError: true })
  const writeEvents = [
    writeCall('c1', 'a'),
    okResult('c1'),
    writeCall('c2', 'b'),
    failedResult('c2'),
    writeCall('c3', 'c'),
  ]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(writeEvents, null), RUN_SLUG, { workspaceRoot: '/ws', isBundle: () => true }),
    'a',
    '被拒的写不改变绑定；缺 result 的写也不得提前生效',
  )
  writeEvents.push(okResult('c3'))
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(writeEvents, null), RUN_SLUG, { workspaceRoot: '/ws', isBundle: () => true }),
    'c',
    '成功写仍更新绑定',
  )
  const unknownOutcome = [
    writeCall('c4', 'd'),
    toolResult({
      callId: 'c4',
      text: 'unknown',
      isError: true,
      error: { name: 'ToolOutcomeUnknownError', code: 'TOOL_OUTCOME_UNKNOWN' },
    }),
  ]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(unknownOutcome, null), RUN_SLUG, { workspaceRoot: '/ws', isBundle: () => true }),
    undefined,
    'TOOL_OUTCOME_UNKNOWN 不能当成功写（绑定 fail-closed）',
  )

  // BUG-1243：seeded/fork 的继承前缀不是本会话写；自有写仍绑定。
  const inherited = [
    writeCall('i1', 'a'),
    okResult('i1'),
    { type: 'session/end-seed', data: { inherited: true } },
  ]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(inherited, { isSeeded: true }), RUN_SLUG, {
      workspaceRoot: '/ws',
      isBundle: () => true,
    }),
    undefined,
    '继承前缀里的写不得当成本会话写绑定',
  )
  const ownAfterSeed = [...inherited, writeCall('o1', 'b'), okResult('o1')]
  assert.equal(
    latestWriteBundleSlugOf(OwnSessionJournal.of(ownAfterSeed, { isSeeded: true }), RUN_SLUG, {
      workspaceRoot: '/ws',
      isBundle: () => true,
    }),
    'b',
    'end-seed 之后的本会话写仍绑定',
  )
})


// 负例留证 2026-12-27：BUG-1239 —— present 守卫对 pre-contract 历史 v2 PASS 必须断代放行，
// 契约日后 v2 仍拒，v3 哈希失配任何日期都不豁免。
// 负例留证 2026-12-27：BUG-1268 —— readiness v2 legacy 只认交付文件 mtime，created 回拨不再豁免。
// 2026-12-27 修复：legacy 只认交付文件 mtime（deliveryDate），run.md 的 created 不再可回拨。
test('BUG-1239, BUG-1268 present 守卫：v2 历史声明按交付日 mtime 断代，created 回拨不再豁免，v3 失配永不豁免', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-1239-lead', { preset: 'lead' })
    const pre = seedValidBundle(cwd, 'drt_pre')
    writeFileSync(join(pre, 'run.md'), '- schema: 2\n- created: 2026-12-20\n- phase: delivery\n')
    seedClaimCoverage(pre)
    const oldDelivery = new Date('2026-12-20T00:00:00Z')
    utimesSync(join(pre, 'final.md'), oldDelivery, oldDelivery)
    writeFileSync(join(pre, 'review', 'readiness.json'), JSON.stringify({
      version: 2,
      readiness: 'PASS',
      conditional: false,
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
    }))
    const preFiles = [
      { path: 'drt_pre/final/readable-v1.md' },
      { path: 'drt_pre/final/v1.md' },
    ]
    const preOk = await h.runTool('present', { files: preFiles }, lead)
    assert.equal(preOk.isError, false, `pre-contract v2 PASS 应放行：${String(preOk.error?.message)}`)

    writeFileSync(join(pre, 'run.md'), '- schema: 2\n- created: 2026-12-20\n- phase: delivery\n')
    const now = new Date()
    utimesSync(join(pre, 'final.md'), now, now)
    const late = await h.runTool('present', { files: preFiles }, lead)
    assert.equal(late.isError, true, 'created 仍写旧日期但交付文件 mtime 在契约日后，v2 PASS 仍须拒')
    assert.match(late.error?.message ?? '', /v2|finalSha256|review_submit_readiness/)

    const v3 = seedValidBundle(cwd, 'drt_v3')
    writeFileSync(join(v3, 'run.md'), '- schema: 2\n- created: 2026-12-20\n- phase: delivery\n')
    seedClaimCoverage(v3)
    writeFileSync(join(v3, 'final', 'v1.md'), `${readFileSync(join(v3, 'final', 'v1.md'), 'utf8')} `)
    const mismatch = await h.runTool('present', {
      files: [
        { path: 'drt_v3/final/readable-v1.md' },
        { path: 'drt_v3/final/v1.md' },
      ],
    }, lead)
    assert.equal(mismatch.isError, true, 'v3 内容哈希失配不得被契约日豁免')
    assert.match(mismatch.error?.message ?? '', /哈希|finalSha256|不一致/)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-27：BUG-1267 — present 必须对 schema:2 非 quick 新契约 run 强制
// critical claim 的结论性 verdict 覆盖；缺 claims 或缺 verdicts 均不得放行。
test('BUG-1267 present 守卫：schema:2 非 quick 缺 claim 表或 verdicts 必须拒绝，补齐后放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-1267-lead', { preset: 'lead' })
    const bundle = seedValidBundle(cwd, 'drt_claim_gate', { withClaimCoverage: false })
    writeFileSync(join(bundle, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    const files = [
      { path: 'drt_claim_gate/final/readable-v1.md' },
      { path: 'drt_claim_gate/final/v1.md' },
    ]

    const missingClaims = await h.runTool('present', { files }, lead)
    assert.equal(missingClaims.isError, true)
    assert.match(missingClaims.error?.message ?? '', /claim-verdict|claims\.json/)

    seedClaimTable(bundle)
    const missingVerdicts = await h.runTool('present', { files }, lead)
    assert.equal(missingVerdicts.isError, true)
    assert.match(missingVerdicts.error?.message ?? '', /verdicts-r1|no-verdicts|claim-verdict/)

    // 删除 run.md 的 schema 不得让已有 v3 的 bundle 退回 legacy 豁免。
    rmSync(join(bundle, 'run.md'))
    const schemaGone = await h.runTool('present', { files }, lead)
    assert.equal(schemaGone.isError, true)
    assert.match(schemaGone.error?.message ?? '', /claim-verdict|verdicts-r1|no-verdicts/)

    seedClaimCoverage(bundle)
    const ok = await h.runTool('present', { files }, lead)
    assert.equal(ok.isError, false, `补齐覆盖后应放行：${String(ok.error?.message)}`)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


test('BUG-1267 protocol.gates claim 策略：light 只要求 claims 表，approved claim_verification=off 不要求 claims', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-1267-policy-lead', { preset: 'lead' })
    const light = seedValidBundle(cwd, 'drt_light', { withClaimCoverage: false })
    writeFileSync(join(light, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    writeFileSync(join(light, 'question.md'), approvedProtocolQuestion())
    seedClaimTable(light)
    writeFileSync(join(light, 'protocol.json'), JSON.stringify(approvedProtocol('light', 'on')))
    const lightRes = await h.runTool('present', {
      files: [{ path: 'drt_light/final/readable-v1.md' }, { path: 'drt_light/final/v1.md' }],
    }, lead)
    assert.equal(lightRes.isError, false, `light 策略只要求 claims 表：${String(lightRes.error?.message)}`)

    const off = seedValidBundle(cwd, 'drt_off', { withClaimCoverage: false })
    writeFileSync(join(off, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    writeFileSync(join(off, 'question.md'), approvedProtocolQuestion())
    writeFileSync(join(off, 'protocol.json'), JSON.stringify(approvedProtocol('report', 'off')))
    const offRes = await h.runTool('present', {
      files: [{ path: 'drt_off/final/readable-v1.md' }, { path: 'drt_off/final/v1.md' }],
    }, lead)
    assert.equal(offRes.isError, false, `claim_verification=off 的 approved protocol 不应被 claim 门误伤：${String(offRes.error?.message)}`)

    const unapproved = seedValidBundle(cwd, 'drt_unapproved', { withClaimCoverage: false })
    writeFileSync(join(unapproved, 'run.md'), '- schema: 2\n- created: 2026-12-27\n- phase: delivery\n')
    writeFileSync(join(unapproved, 'protocol.json'), JSON.stringify(approvedProtocol('report', 'off')))
    const unapprovedRes = await h.runTool('present', {
      files: [{ path: 'drt_unapproved/final/readable-v1.md' }, { path: 'drt_unapproved/final/v1.md' }],
    }, lead)
    assert.equal(unapprovedRes.isError, true, '无 §Decisions protocol 版本与投影的 off 协议不得豁免')
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-27：BUG-1241 —— 工作区内 symlink bundle 被 listDrtBundlesSync 过滤导致
// 放行/查错 bundle；越界 symlink 必须 fail-closed。修复前两个断言都红。
test('BUG-1241: HITL2 守卫跟随工作区内 symlink bundle，越界 symlink fail-closed', async () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
  }
  const ws = makeWorkspace()
  const data = join(ws, 'data-v2')
  mkdirSync(data, { recursive: true })
  writeFileSync(join(data, 'question.md'), '## Research Type\nstandard\n')
  symlinkSync(data, join(ws, 'drt_demo'))
  const h = await createRuntimeHarness(ws)
  try {
    const lead = await h.makeAgent('a-1241-lead', { preset: 'lead' })
    const onlySymlink = await h.runTool('ask_user_question', args, lead)
    assert.equal(onlySymlink.isError, true, '只有未审 symlink bundle 时不得因 list=[] 放行')
    assert.match(onlySymlink.error?.message ?? '', /review\.md|readiness\.json/)

    seedValidBundle(ws, 'drt_other')
    const bindingCallId = ToolCallId('call-1241-symlink-write')
    lead.session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: bindingCallId,
      name: 'write',
      arguments: JSON.stringify({ file_path: 'drt_demo/topics.md', content: '# Topics\n' }),
    })
    lead.session.append('tool/result', {
      turn: 1,
      step: 1,
      message: createToolResultMessage({
        callId: bindingCallId,
        content: [{ type: 'text', text: 'ok' }],
        isError: false,
      }),
    }, { surfaceOp: 'append' })
    const rejected = await h.runTool('ask_user_question', args, lead)
    assert.equal(rejected.isError, true, '绑定到未审 symlink bundle 时不得回落到已审的 drt_other')
    assert.match(rejected.error?.message ?? '', /review\.md|readiness\.json/)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


test('BUG-1241: 越界 symlink bundle 触发 HITL2 守卫 fail-closed', async () => {
  const args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
  }
  const base = makeWorkspace()
  const ws = join(base, 'ws')
  const outside = join(base, 'outside')
  mkdirSync(ws)
  mkdirSync(outside)
  writeFileSync(join(outside, 'question.md'), '## Research Type\nstandard\n')
  writeFileSync(join(outside, 'review.md'), '# Review\nreadiness: PASS\n')
  symlinkSync(outside, join(ws, 'drt_escape'))
  const h = await createRuntimeHarness(ws)
  try {
    const lead = await h.makeAgent('a-1241-escape-lead', { preset: 'lead' })
    const res = await h.runTool('ask_user_question', args, lead)
    assert.equal(res.isError, true, '越界 symlink 不得被当作可放行的 bundle')
    assert.match(res.error?.message ?? '', /symlink|越界|无法安全/)
  } finally {
    await h.ctx.fiber.dispose()
  }
})

// 负例留证 2026-12-30：破壁 #1 — 顶层 Lead 裸改 question.md 为 quick_factual 不得绕过 protocol.json 锁定；空工作区禁发 HITL2。
test('protocol.json 锚定运行期策略：question.md 伪造 quick_factual 全链路拦截，合法快答放行，空工作区禁发 HITL2', () => {
  const hitl2Args = {
    timeout: -1,
    questions: [{ id: 'hitl2_delivery', header: '交付审阅', options: [{ label: '定稿（按现稿交付）(Recommended)' }] }],
  }
  const quickQ = '# Q\n- 研究类型: quick_factual\n\n## Decisions\n- HITL2: 用户确认定稿\n'
  const deepProto = JSON.stringify({
    ...approvedProtocol('report', 'on'),
    effort: { band: 'deep', band_v: 1, nodes_max: 12, cells_max: 12, waves_max: 7, allowed_depths: ['L1', 'L2', 'L3'] },
    gates: { hitl1: 'protocol_projection', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'on' },
  })
  const quickProtoBase = {
    ...approvedProtocol('report', 'off'),
    status: 'approved',
    approval_basis: 'auto',
    effort: { band: 'quick', band_v: 1, nodes_max: 6, cells_max: 2, waves_max: 5, allowed_depths: ['L0', 'L1'] },
    gates: { hitl1: 'none', hitl2: 'none', evidence_threshold: 'C', critic: 'none', claim_verification: 'off' },
  }
  const quickProto = JSON.stringify(quickProtoBase)
  const reviewedQuickBase = (critic: 'light' | 'both', claimVerification: 'off' | 'on' = 'off') => ({
    ...quickProtoBase,
    gates: { hitl1: 'none', hitl2: 'review', evidence_threshold: 'B', critic, claim_verification: claimVerification },
  })
  const reviewPass = '# Review\nreadiness: PASS\n'
  const passDeclFor = (finalText: string) => JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-12-26T00:00:00Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256: createHash('sha256').update(Buffer.from(finalText, 'utf8')).digest('hex'),
    finalRef: 1,
  })
  const makeIo = (files: Record<string, string>, bundles: readonly string[]) => ({
    existsSync: (p: string): boolean => Object.hasOwn(files, p),
    readTextSync: (p: string): string | null => (Object.hasOwn(files, p) ? (files[p] ?? null) : null),
    listDrtBundlesSync: (): readonly string[] => bundles,
  })

  // 1) 冲突场景：deep protocol + 被改写为 quick_factual 的 question.md → 五处守卫全拦
  const conflictFiles: Record<string, string> = {
    '/ws/drt_cfg': '',
    '/ws/drt_cfg/question.md': quickQ,
    '/ws/drt_cfg/protocol.json': deepProto,
    '/ws/drt_cfg/run.md': 'schema: 1\n',
    '/ws/drt_cfg/final/v1.md': '# Draft\n',
  }
  const conflictIo = makeIo(conflictFiles, ['drt_cfg'])
  assert.match(
    validateDerivedViewWriteGuard('drt_cfg/final/readable.md', '/ws', '/ws', conflictIo) ?? '',
    /protocol\.json.*quick_factual/,
  )
  const presentErr = validatePresentGuard({ args: { files: [{ path: 'drt_cfg/final/v1.md' }] }, cwd: '/ws', workspaceRoot: '/ws', io: conflictIo }) ?? ''
  assert.match(presentErr, /protocol\.json.*quick_factual/)
  assert.equal(presentErr.split('protocol.json').length - 1, 1, 'present 报错不得重复输出两次 protocol_conflict')
  assert.match(
    validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: conflictIo }) ?? '',
    /protocol\.json.*quick_factual/,
  )
  const prereq = evaluateDeliveryPrereqs({
    bundleAbs: '/ws/drt_cfg',
    targetVersion: 1,
    targetLabel: 'final/v1.md',
    qText: quickQ,
    resolveTargetSha256: () => '0'.repeat(64),
    io: conflictIo,
  })
  assert.equal(prereq.isQuick, false)
  assert.equal(prereq.problems.filter(p => p.code === 'protocol_conflict').length, 1)
  assert.equal(prereq.problems.some(p => p.code === 'claim_verdicts_unmet'), false, '冲突态不应重复推入 claim_verdicts_unmet')
  const coverage = claimCoverageProblemsForBundle({ bundleAbs: '/ws/drt_cfg', qText: quickQ, io: conflictIo })
  assert.equal(coverage.required, true)
  assert.ok(coverage.problems.some(p => p.code === 'protocol-conflict'))

  // 1b) 非 approved / 非 auto / 非 quick band 的协议仍 fail-closed
  for (const [label, badProto] of [
    ['draft quick', { ...quickProtoBase, status: 'draft', approved_at: null, approval_basis: null }],
    ['card approval_basis', { ...quickProtoBase, approval_basis: 'card' }],
    ['non-quick band', { ...quickProtoBase, effort: { ...quickProtoBase.effort, band: 'deep' } }],
  ] as const) {
    const badIo = makeIo({ ...conflictFiles, '/ws/drt_cfg/protocol.json': JSON.stringify(badProto) }, ['drt_cfg'])
    assert.match(
      validateDerivedViewWriteGuard('drt_cfg/final/readable.md', '/ws', '/ws', badIo) ?? '',
      /protocol\.json.*quick_factual/,
      `${label} 必须拒绝快答豁免`,
    )
    assert.match(
      validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: badIo }) ?? '',
      /protocol\.json.*quick_factual/,
      `${label} HITL2 必须 fail-closed`,
    )
  }

  // 1c) 多 bundle 歧义态混入 1 个伪造 quick_factual bundle 不得走 allQuick 豁免
  const ambigIo = makeIo({
    '/ws/drt_a': '',
    '/ws/drt_a/question.md': quickQ,
    '/ws/drt_b': '',
    '/ws/drt_b/question.md': quickQ,
    '/ws/drt_b/protocol.json': deepProto,
  }, ['drt_a', 'drt_b'])
  assert.match(
    validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: ambigIo }) ?? '',
    /多个 drt_\* bundle/,
  )

  // 2) 损坏的 protocol.json + quick_factual → fail-closed
  const corruptIo = makeIo({ ...conflictFiles, '/ws/drt_cfg/protocol.json': '{bad-json' }, ['drt_cfg'])
  assert.match(
    validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: corruptIo }) ?? '',
    /protocol\.json.*不可读|非合法 JSON/,
  )

  // 3) 合法快答双态：无 protocol.json 与显式 quick/none/none protocol.json 均放行
  for (const [label, extra] of [
    ['no protocol', {}],
    ['explicit quick protocol', { '/ws/drt_qf/protocol.json': quickProto }],
  ] as const) {
    const qfIo = makeIo({
      '/ws/drt_qf': '',
      '/ws/drt_qf/question.md': quickQ,
      '/ws/drt_qf/final/v1.md': '# QF\n',
      ...extra,
    }, ['drt_qf'])
    assert.equal(validateDerivedViewWriteGuard('drt_qf/final/readable.md', '/ws', '/ws', qfIo), null, label)
    assert.equal(validatePresentGuard({ args: { files: [{ path: 'drt_qf/final/v1.md' }] }, cwd: '/ws', workspaceRoot: '/ws', io: qfIo }), null, label)
    assert.equal(validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: qfIo }), null, label)
  }

  // 3b) canonical reviewed quick：critic=light/both + hitl2=review + claim off 是合法 quick，
  // 但必须走 Critic 审查前置；不能因 quick 类型再次被吞成免审。
  for (const critic of ['light', 'both'] as const) {
    const protocol = JSON.stringify(reviewedQuickBase(critic))
    const finalText = '# QF reviewed\n'
    const noReviewFiles: Record<string, string> = {
      '/ws/drt_qfr': '',
      '/ws/drt_qfr/question.md': quickQ,
      '/ws/drt_qfr/protocol.json': protocol,
      '/ws/drt_qfr/final.md': finalText,
      '/ws/drt_qfr/final/v1.md': finalText,
    }
    const noReviewIo = makeIo(noReviewFiles, ['drt_qfr'])
    const policy = evaluateRunPolicyFromTexts({ qText: quickQ, protocolPresent: true, protocolText: protocol })
    assert.equal(policy.conflict, null, `${critic}: reviewed quick 不得被判 protocol_conflict`)
    assert.equal(policy.isQuick, true, `${critic}: quick 类型保留`)
    assert.equal(policy.review?.criticReview, true, `${critic}: critic 义务必须派生`)
    assert.equal(policy.review?.reviewExempt, false, `${critic}: 不得免审`)
    assert.match(validateDerivedViewWriteGuard('drt_qfr/final/readable.md', '/ws', '/ws', noReviewIo) ?? '', /derived-view-before-pass/, `${critic}: 未 PASS 不得写派生视图`)
    assert.match(validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: noReviewIo }) ?? '', /review\.md|Critic/, `${critic}: 未审不得发 HITL2`)
    assert.ok(validatePresentGuard({ args: { files: [{ path: 'drt_qfr/final/v1.md' }] }, cwd: '/ws', workspaceRoot: '/ws', io: noReviewIo }) !== null, `${critic}: 未审不得 present`)

    const reviewedIo = makeIo({
      ...noReviewFiles,
      '/ws/drt_qfr/review': '',
      '/ws/drt_qfr/review.md': reviewPass,
      '/ws/drt_qfr/review/readiness.json': passDeclFor(finalText),
    }, ['drt_qfr'])
    assert.equal(validateDerivedViewWriteGuard('drt_qfr/final/readable.md', '/ws', '/ws', reviewedIo), null, `${critic}: PASS 后派生视图放行`)
    assert.equal(validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: reviewedIo }), null, `${critic}: PASS 后 HITL2 放行`)
    assert.equal(validatePresentGuard({ args: { files: [{ path: 'drt_qfr/final/v1.md' }] }, cwd: '/ws', workspaceRoot: '/ws', io: reviewedIo }), null, `${critic}: PASS 后 present 放行`)
  }

  // 3c) claim_verification=on 的 reviewed quick：claim 策略由 gates 真正生效，不再被 quick 类型吞掉。
  {
    const protocol = JSON.stringify(reviewedQuickBase('both', 'on'))
    const files: Record<string, string> = {
      '/ws/drt_qfc': '',
      '/ws/drt_qfc/question.md': quickQ,
      '/ws/drt_qfc/protocol.json': protocol,
      '/ws/drt_qfc/run.md': 'schema: 2\n',
      '/ws/drt_qfc/final.md': '# QF claim\n',
      '/ws/drt_qfc/final/v1.md': '# QF claim\n',
      '/ws/drt_qfc/review': '',
      '/ws/drt_qfc/review.md': reviewPass,
      '/ws/drt_qfc/review/readiness.json': passDeclFor('# QF claim\n'),
    }
    const io = makeIo(files, ['drt_qfc'])
    const policy = evaluateRunPolicyFromTexts({ qText: quickQ, protocolPresent: true, protocolText: protocol })
    assert.equal(policy.review?.claimPolicy, 'full', 'quick + claim_verification=on + critic=both 必须派生 full')
    const claimCoverage = claimCoverageProblemsForBundle({ bundleAbs: '/ws/drt_qfc', qText: quickQ, io, readinessPass: true })
    assert.equal(claimCoverage.required, true, 'quick 不得豁免 gates 明示的 claim 覆盖')
    assert.ok(claimCoverage.problems.length > 0, '缺 claims/verdicts 必须给出可操作问题')
    const claimPrereq = evaluateDeliveryPrereqs({
      bundleAbs: '/ws/drt_qfc',
      targetVersion: 1,
      targetLabel: 'final/v1.md',
      qText: quickQ,
      resolveTargetSha256: () => '0'.repeat(64),
      io,
    })
    assert.ok(claimPrereq.problems.some(p => p.code === 'claim_verdicts_unmet'), '交付前置必须拦住缺 claim 覆盖的 reviewed quick')
  }

  // 4) 空工作区（零 drt_* bundle）禁止发送 HITL2
  const emptyIo = makeIo({}, [])
  assert.match(
    validateAskUserGuard({ args: hitl2Args, cwd: '/ws', workspaceRoot: '/ws', io: emptyIo }) ?? '',
    /尚未建立任何含 question\.md 或 run\.md 的有效 drt_\*/,
  )
})
