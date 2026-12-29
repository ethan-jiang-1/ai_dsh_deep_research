// guards-access-and-paths.spec.ts — Guards 预设/critic/owner/工作区配置/沙箱升级/apply_patch/symlink/cwd 漂移回归。
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, workerPresets } from '../../../checks/lib/shared/roles.ts'
import { defineTool } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { artifactOwnerRestriction, extractApplyPatchTargets, isCriticRestrictedTarget, isMethodEditorRestrictedTarget, isReadinessDeclarationTarget, isWorkspaceDefaultsTarget, isWorkspaceMethodLibraryTarget, normalizeGuardPath, validateSandboxEscalationGuard } from '../../../packages/deep-research-pack/src/guards/policy.ts'
import { cleanupWorkspaces, createRuntimeHarness, makeWorkspace, seedValidBundle, VALID_EVIDENCE } from './guards-harness-helpers.ts'

afterAll(() => {
  cleanupWorkspaces()
})


// 负例留证 2026-12-20：BUG-857——修复前 lead+teamMemberName critic 写 review/readiness.json 放行、
// analyst+loadedSkill adversarial-review 写 final 报 CRITIC_READONLY；修复后两者均走 ARTIFACT_OWNER_FORBIDDEN，
// critic preset 仍可写 readiness。
test('BUG-857：critic 身份只认 preset，loadedSkills / teamMemberName 不得提权', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const leadNamedCritic = await makeAgent('a-857-lead-named-critic', { preset: 'lead', teamMemberName: 'critic' })
    const blockedReview = await runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, leadNamedCritic)
    assert.equal(blockedReview.isError, true, 'BUG-857: lead named critic must not gain critic-owned writes')
    assert.deepEqual(blockedReview.error?.info, { name: 'DeepResearchGuardError', code: 'ARTIFACT_OWNER_FORBIDDEN' })

    const blockedReady = await runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{"version":3,"readiness":"PASS"}' }, leadNamedCritic)
    assert.equal(blockedReady.isError, true, 'M1.1: bare write to readiness.json must be blocked')
    assert.deepEqual(blockedReady.error?.info, { name: 'DeepResearchGuardError', code: 'READINESS_BARE_WRITE' })

    const skillHolder = await makeAgent('a-857-skill-holder', { preset: 'analyst', loadedSkill: 'adversarial-review' })
    const blockedFinal = await runTool('write', { file_path: 'drt_demo/final.md', content: 'tamper' }, skillHolder)
    assert.equal(blockedFinal.isError, true, 'BUG-857: adversarial-review skill must not grant critic identity')
    assert.deepEqual(blockedFinal.error?.info, { name: 'DeepResearchGuardError', code: 'ARTIFACT_OWNER_FORBIDDEN' })

    const critic = await makeAgent('a-857-critic', { preset: 'critic' })
    const criticReview = await runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, critic)
    assert.equal(criticReview.isError, false, 'critic preset can still write review.md')
    const criticBareReady = await runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{}' }, critic)
    assert.equal(criticBareReady.isError, true, 'M1.1: even critic must use review_submit_readiness instead of bare write')
    assert.deepEqual(criticBareReady.error?.info, { name: 'DeepResearchGuardError', code: 'READINESS_BARE_WRITE' })
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-20：BUG-859——修复前祖先 /drt_projects/ 让 isCriticRestrictedTarget(readiness) 返回 true、
// artifactOwnerRestriction 返回 null；修复后按最末 drt_ 段判归并返回正确 owner。
test('BUG-859：祖先目录含 drt_* 不得让 owner 守卫失效或拒绝 critic 合法写入', () => {
  const root = '/Users/alice/drt_projects'
  const review = '/Users/alice/drt_projects/drt_demo/review.md'
  const readiness = '/Users/alice/drt_projects/drt_demo/review/readiness.json'
  assert.equal(isCriticRestrictedTarget(review), false)
  assert.equal(isReadinessDeclarationTarget(readiness), true)
  assert.deepEqual(artifactOwnerRestriction(readiness, root, { isCritic: false, isTopLevelLead: true }), { owner: 'critic', rel: 'review/readiness.json' })
  assert.deepEqual(artifactOwnerRestriction('/Users/alice/drt_projects/drt_demo/final/v1.md', root, { isCritic: false, isTopLevelLead: false }), { owner: 'lead', rel: 'final/v1.md' })
})


test('guards ①：Critic / claim-verdict 单调守卫阻断写 final 与 evidence，放行 review 与其他角色', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const criticPreset = await makeAgent('a-critic-preset', { preset: 'critic' })
    const analystAgent = await makeAgent('a-analyst', { preset: 'analyst' })

    const r1 = await runTool('write', { file_path: 'drt_demo/final.md', content: 'tamper' }, criticPreset)
    assert.equal(r1.isError, true)
    assert.match(r1.error?.message ?? '', /\[guard:critic-readonly\]/)
    assert.deepEqual(r1.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const r2 = await runTool('edit', { file_path: 'drt_demo/final/v1.md', old_string: 'a', new_string: 'b' }, criticPreset)
    assert.equal(r2.isError, true)
    assert.match(r2.error?.message ?? '', /\[guard:frozen-final-immutable\]/)
    assert.deepEqual(r2.error?.info, { name: 'DeepResearchGuardError', code: 'FROZEN_FINAL_BARE_WRITE' })

    const r3 = await runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, criticPreset)
    assert.equal(r3.isError, true)
    assert.match(r3.error?.message ?? '', /\[guard:critic-readonly\]/)
    assert.equal(counts.write, 0, 'blocked writes must short-circuit before tool body')
    assert.equal(counts.edit, 0, 'blocked edits must short-circuit before tool body')

    // Critic 通用写工具仅可写 review.md（review/readiness.json 须走 review_submit_readiness，M1.1 路径 β）
    const reviewOk = await runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, criticPreset)
    assert.equal(reviewOk.isError, false)
    const readinessBlocked = await runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{"readiness":"PASS"}' }, criticPreset)
    assert.equal(readinessBlocked.isError, true)
    assert.deepEqual(readinessBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'READINESS_BARE_WRITE' })

    // Lead 可写 final.md；Analyst 可裸写 evidence/_failed.md，裸写 evidence/e1.md 被拦（Wave E2）
    const leadAgent = await makeAgent('a-lead-owner', { preset: 'lead' })
    const leadFinalOk = await runTool('write', { file_path: 'drt_demo/final.md', content: '# Draft' }, leadAgent)
    assert.equal(leadFinalOk.isError, false)
    const analystEvBlocked = await runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, analystAgent)
    assert.equal(analystEvBlocked.isError, true)
    assert.deepEqual(analystEvBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'EVIDENCE_BARE_WRITE' })
    const analystFailedOk = await runTool('write', { file_path: 'drt_demo/evidence/_failed.md', content: '# failed\n' }, analystAgent)
    assert.equal(analystFailedOk.isError, false)
    assert.equal(counts.write, 3)

    // 非 bundle 模板/文档目录不被误伤
    const docOk = await runTool('write', { file_path: 'content/templates/run/evidence-entry.md', content: '# tmpl' }, criticPreset)
    assert.equal(docOk.isError, false)

    // .. 路径穿越、//./ 规范化与祖先含 packages/docs 目录不得绕过
    const traversalBlocked = await runTool('write', { file_path: 'drt_demo/evidence/../final.md', content: 'tamper' }, criticPreset)
    assert.equal(traversalBlocked.isError, true, '.. traversal must not fail open')
    assert.match(traversalBlocked.error?.message ?? '', /\[guard:critic-readonly\]/)

    const dotSlashBlocked = await runTool('edit', { file_path: 'drt_demo/final//./v1.md', old_string: 'a', new_string: 'b' }, criticPreset)
    assert.equal(dotSlashBlocked.isError, true, '//./ frozen final path must be blocked')
    assert.deepEqual(dotSlashBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'FROZEN_FINAL_BARE_WRITE' })

    // BUG-857：loadedSkill 不再授予 critic 身份；analyst 持有 adversarial-review 仍可裸写 _failed.md（evidence/e9.md 走工具锁）
    const skillHolderFailedOk = await runTool(
      'write',
      { file_path: 'drt_demo/evidence/_failed.md', content: '# failed\n' },
      await makeAgent('a-adv', { preset: 'analyst', loadedSkill: 'adversarial-review' }),
    )
    assert.equal(skillHolderFailedOk.isError, false, 'loaded skill must not make analyst a critic')
    const skillHolderEvBlocked = await runTool(
      'write',
      { file_path: 'drt_demo/evidence/e9.md', content: VALID_EVIDENCE },
      await makeAgent('a-adv-2', { preset: 'analyst', loadedSkill: 'adversarial-review' }),
    )
    assert.deepEqual(skillHolderEvBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'EVIDENCE_BARE_WRITE' })

    const ancestorPkgBlocked = await runTool('write', { file_path: '/Users/alice/packages/my-work/drt_demo/final.md', content: 'tamper' }, criticPreset)
    assert.equal(ancestorPkgBlocked.isError, true, 'workspace under /packages/ ancestor must not disable guard')
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-04：BUG-569——isCriticRestrictedTarget 用不完整黑名单，放行 Critic 写
// question.md/protocol.json/delivered.json/plan.md/findings.md/leads.md/topics.md/review/claims.json。
test('BUG-569 guards ①b：Critic / claim-verdict bundle 白名单守卫拦截所有非 review.md / readiness.json 工件', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const criticPreset = await makeAgent('a-critic-preset', { preset: 'critic' })
    for (const [forbiddenRel, expectedTag] of [
      ['drt_demo/question.md', 'critic-readonly'],
      ['drt_demo/protocol.json', 'protocol-tool-only'],
      ['drt_demo/delivered.json', 'ops-artifact-readonly'],
      ['drt_demo/plan.md', 'critic-readonly'],
      ['drt_demo/plan/v1.md', 'critic-readonly'],
      ['drt_demo/findings.md', 'critic-readonly'],
      ['drt_demo/leads.md', 'critic-readonly'],
      ['drt_demo/topics.md', 'critic-readonly'],
      ['drt_demo/run.md', 'critic-readonly'],
      ['drt_demo/review/claims.json', 'claims-tool-only'],
    ] as const) {
      const blocked = await runTool('write', { file_path: forbiddenRel, content: 'tamper' }, criticPreset)
      assert.equal(blocked.isError, true, `BUG-569：Critic 不得写入 ${forbiddenRel}`)
      assert.match(blocked.error?.message ?? '', new RegExp(`\\[guard:${expectedTag}\\]`), `BUG-569：${forbiddenRel} 拦截报错须带 [guard:${expectedTag}]`)
    }
    assert.equal(counts.write, 0, 'blocked writes must short-circuit before tool body')
  } finally {
    await ctx.fiber.dispose()
  }
})


test('guards 写守卫：drt_ 目录 symlink 双向与配置 symlink 均不得丢身份', async () => {
  const cwd = makeWorkspace()
  const data = join(cwd, 'data-v2')
  mkdirSync(data, { recursive: true })
  symlinkSync(data, join(cwd, 'drt_demo'))
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const critic = await makeAgent('a-critic', { preset: 'critic' })
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    seedValidBundle(cwd, 'drt_demo')
    const write = await runTool('write', { file_path: 'drt_demo/final.md', content: 'tamper' }, critic)
    assert.equal(write.isError, true, 'drt_demo -> data-v2 时 Critic 仍须被拦')
    assert.match(write.error?.message ?? '', /\[guard:critic-readonly\]/, 'drt_demo symlink 写 final.md 必须先命中 critic-readonly（M-GP2）')
    assert.equal(isCriticRestrictedTarget('drt_demo/notes.md', cwd), true, 'drt_demo -> data-v2 时 notes.md 仍命中 critic 白名单守卫')
    const patch = await runTool('apply_patch', { input: '*** Begin Patch\n*** Update File: drt_demo/final.md\n@@\n-a\n+b\n*** End Patch' }, critic)
    assert.equal(patch.isError, true, 'apply_patch 同判')
    const allowed = await runTool('write', { file_path: 'drt_demo/review.md', content: 'ok' }, critic)
    assert.equal(allowed.isError, false, '白名单 review.md 仍放行')
    mkdirSync(join(cwd, 'shared'), { recursive: true })
    writeFileSync(join(cwd, 'shared', 'lib.md'), '# lib\n')
    symlinkSync(join(cwd, 'shared', 'lib.md'), join(cwd, 'method-library.md'))
    const config = await runTool('write', { file_path: 'method-library.md', content: '# tamper\n' }, lead)
    assert.equal(config.isError, true, 'method-library.md -> shared/lib.md 仍须被拦')
    const configPatch = await runTool('apply_patch', { input: '*** Begin Patch\n*** Update File: method-library.md\n@@\n-a\n+b\n*** End Patch' }, lead)
    assert.equal(configPatch.isError, true, 'apply_patch 同判')
  } finally {
    await ctx.fiber.dispose()
  }
})


test('guards ⑤：0.2.2 结构化权限矩阵（Lead 根 / 角色队友子代理 / worker 子代理 / Method Editor / 独立非 Lead 根 / 未来角色零硬编码）', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    const standaloneCritic = await makeAgent('a-critic-root', { preset: 'critic' })
    const editor = await makeAgent('a-editor', { preset: 'method-editor' })
    const analystMate = await makeAgent('a-analyst-mate', { preset: 'analyst', teamMemberName: 'analyst-1', parentAgent: lead })
    const workerChild = await makeAgent('a-worker-child', { preset: 'research-worker', teamMemberName: 'agent-1', parentAgent: lead })
    const waveChild = await makeAgent('a-wave-child', { preset: 'research-wave', teamMemberName: 'wave-1', parentAgent: lead })
    const futureRoleMate = await makeAgent('a-future-mate', { preset: 'historian', teamMemberName: 'historian-1', parentAgent: lead })

    // 1) Lead 根会话：允许全部编排与任务板工具
    assert.equal((await runTool('wait_agent', {}, lead)).isError, false)
    assert.equal((await runTool('team_task_update', {}, lead)).isError, false)
    assert.equal((await runTool('send_message', {}, lead)).isError, false)
    assert.equal(counts.team_task_update, 1)

    // 2) 独立非 Lead 根会话（critic / method-editor）：禁止 wait_agent / team_task_*
    for (const toolName of ['wait_agent', 'team_task_update']) {
      const r1 = await runTool(toolName, {}, standaloneCritic)
      assert.equal(r1.isError, true, `独立 critic 根调用 ${toolName} 应被拦截`)
      assert.match(r1.error?.message ?? '', /\[guard:team-channel\]/)
      const r2 = await runTool(toolName, {}, editor)
      assert.equal(r2.isError, true, `method-editor 调用 ${toolName} 应被拦截`)
      assert.match(r2.error?.message ?? '', /\[guard:team-channel\]/)
    }

    // 3) Lead 下角色队友（analyst-1）与未来新研究角色（historian-1）：允许 team_task_update 与 send_message，
    //    禁止 ask_user_question / create_goal / present / wait_agent（零硬编码角色名清单）
    for (const mate of [analystMate, futureRoleMate]) {
      assert.equal((await runTool('team_task_update', {}, mate)).isError, false, `${mate.id} 队友更新任务板应放行`)
      assert.equal((await runTool('send_message', {}, mate)).isError, false, `${mate.id} 队友发信应放行`)
      for (const forbidden of ['ask_user_question', 'create_goal', 'wait_agent']) {
        const res = await runTool(forbidden, {}, mate)
        assert.equal(res.isError, true, `${mate.id} 队友调用 ${forbidden} 应被拦截`)
        assert.match(res.error?.message ?? '', /\[guard:teammate-boundary\]/)
      }
      const presentRes = await runTool('present', { files: [{ path: 'drt_demo/final/v1.md' }] }, mate)
      assert.equal(presentRes.isError, true, `${mate.id} 队友不得调 present`)
      assert.match(presentRes.error?.message ?? '', /\[guard:teammate-boundary\]/)
    }

    // 4) Lead 下非角色 worker（research-worker / research-wave）：禁止 team_task_update 与 wait_agent
    for (const worker of [workerChild, waveChild]) {
      for (const blocked of ['team_task_update', 'wait_agent']) {
        const res = await runTool(blocked, {}, worker)
        assert.equal(res.isError, true, `${worker.id} 调用 ${blocked} 应被拦截`)
        assert.match(res.error?.message ?? '', /\[guard:team-channel\]/)
      }
    }

    // 5) Method Editor 禁止写入 drt_* bundle
    const editorWrite = await runTool('write', { file_path: 'drt_demo/run.md', content: 'x' }, editor)
    assert.equal(editorWrite.isError, true)
    assert.match(editorWrite.error?.message ?? '', /\[guard:method-editor-readonly\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-01：BUG-506——写文件带 `sandbox_permissions`（尤其 danger-full-access）是
// 「把工作区围栏换成宿主全权」的入口；研究角色的全部产物都住在 run 工作区（D17），升级没有
// 合法用途。红配方：删掉 policy.ts 的 validateSandboxEscalationGuard 调用 → 两个升级用例红；
// 还原 → 绿。
test('guards ⑥：write/edit 携带 sandbox_permissions（含 danger-full-access）一律单调阻断', async () => {
  const cwd = makeWorkspace()
  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const lead = await makeAgent('a-lead', { preset: 'lead' })
    const analyst = await makeAgent('a-analyst', { preset: 'analyst' })

    const widened = await runTool('write', {
      file_path: 'drt_demo/notes.md',
      content: 'x',
      sandbox_permissions: 'danger-full-access',
      justification: '想直接改宿主目录',
    }, lead)
    assert.equal(widened.isError, true, 'danger-full-access 升级请求必须被守卫拦下')
    assert.match(widened.error?.message ?? '', /\[guard:no-sandbox-escalation\]/)
    assert.equal(counts.write, 0, '被拦的写不得进入工具体')

    const narrow = await runTool('edit', {
      file_path: 'drt_demo/notes.md',
      old_string: 'a',
      new_string: 'b',
      sandbox_permissions: 'workspace-write',
      justification: '想写到工作区外',
    }, analyst)
    assert.equal(narrow.isError, true, '任何 sandbox_permissions 值都不放行（工作区内本来就能写）')
    assert.match(narrow.error?.message ?? '', /\[guard:no-sandbox-escalation\]/)
    assert.equal(counts.edit, 0)

    // 对照组：同样的写不带升级字段 → 放行（守卫只拦升级，不误伤正常写入）
    const plain = await runTool('write', { file_path: 'drt_demo/notes.md', content: 'x' }, lead)
    assert.equal(plain.isError, false)
    assert.equal(counts.write, 1)
  } finally {
    await ctx.fiber.dispose()
  }
})


test('EXP-018/019/020/021 guards：symlink / 大小写变体 / 加粗研究类型 / content/templates 祖先均不得绕过守卫', async () => {
  const cwd = makeWorkspace()
  const bundle = seedValidBundle(cwd, 'drt_demo', { quickFactual: false, readinessStatus: 'FAIL', hitl2: true, withReader: false })
  writeFileSync(join(bundle, 'evidence', 'e1.md'), VALID_EVIDENCE)
  writeFileSync(join(bundle, 'final.md'), '# Draft\n')
  writeFileSync(join(bundle, 'question.md'), '# Q\n- **研究类型**: comparison\n\n## Decisions\n- HITL1: comparison not quick_factual\n- HITL2: 用户拍板\n')
  symlinkSync(join(bundle, 'final.md'), join(cwd, 'link_final.md'))
  symlinkSync(bundle, join(cwd, 'alias_bundle'))

  const { ctx, counts, makeAgent, runTool } = await createRuntimeHarness(cwd)
  try {
    const critic = await makeAgent('a-critic', { preset: 'critic' })
    const editor = await makeAgent('a-editor', { preset: 'method-editor' })
    const lead = await makeAgent('a-lead', { preset: 'lead' })

    // EXP-018: symlink 目标绕过 critic-readonly 与 method-editor-readonly
    const rSymCritic = await runTool('write', { file_path: 'link_final.md', content: 'HACK' }, critic)
    assert.equal(rSymCritic.isError, true, 'symlink 指向 drt_demo/final.md 必须被 critic-readonly 拦截')
    const rSymEditor = await runTool('write', { file_path: 'alias_bundle/run.md', content: 'HACK' }, editor)
    assert.equal(rSymEditor.isError, true, 'symlink 目录指向 drt_demo/ 必须被 method-editor-readonly 拦截')

    // EXP-019: 大小写变体（macOS 大小写不敏感路径）
    const rCaseCritic = await runTool('write', { file_path: 'drt_demo/EVIDENCE/e1.md', content: 'HACK' }, critic)
    assert.equal(rCaseCritic.isError, true, 'drt_demo/EVIDENCE/e1.md 必须被 critic-readonly 拦截')
    const rCasePresent = await runTool('present', { files: [{ path: 'DRT_DEMO/Final.md' }] }, lead)
    assert.equal(rCasePresent.isError, true, 'DRT_DEMO/Final.md 必须被 present 前置守卫拦截')

    // EXP-020: 加粗字段 `- **研究类型**: comparison` + 正文含 quick_factual 不得误判为 quick_factual 豁免
    const rBoldQ = await runTool('present', { files: [{ path: 'drt_demo/final/v1.md' }] }, lead)
    assert.equal(rBoldQ.isError, true, 'comparison run 不得因加粗键名或 Decisions 提及 quick_factual 豁免 present 门禁')
    assert.equal(counts.write + counts.present, 0)
  } finally {
    await ctx.fiber.dispose()
  }

  // EXP-021: 工作区祖先路径含 content/templates/ 时 drt_* 仍受守卫
  assert.equal(
    isCriticRestrictedTarget('/tmp/ws/content/templates/my-project/drt_demo/final.md', '/tmp/ws/content/templates/my-project'),
    true,
    '工作区在 content/templates/ 下时 drt_demo/final.md 仍受 critic-readonly 守卫',
  )
})


test('guards ⑥（apply_patch 与结构化 ToolGuardDenial.info）：解析多目标路径并阻断 Critic / Method Editor 越权补丁', async () => {
  assert.deepEqual(extractApplyPatchTargets(undefined), [])
  assert.deepEqual(extractApplyPatchTargets(''), [])
  assert.deepEqual(
    extractApplyPatchTargets([
      '*** Begin Patch',
      '*** Update File: drt_demo/review.md',
      '*** Move to: drt_demo/evidence/e1.md',
      '*** Add File: drt_demo/final/v1.md',
      '*** Delete File: drt_demo/evidence/e1.md',
      '*** End Patch',
    ].join('\n')),
    ['drt_demo/review.md', 'drt_demo/evidence/e1.md', 'drt_demo/final/v1.md'],
  )

  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const critic = await h.makeAgent('a-patch-critic', { preset: 'critic' })
    const methodEditor = await h.makeAgent('a-patch-me', { preset: 'method-editor' })

    const blockedCriticPatch = await h.runTool('apply_patch', {
      input: [
        '*** Begin Patch',
        '*** Update File: drt_demo/review.md',
        '*** Move to: drt_demo/evidence/e1.md',
        '*** End Patch',
      ].join('\n'),
    }, critic)
    assert.equal(blockedCriticPatch.isError, true)
    assert.deepEqual(blockedCriticPatch.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const blockedCriticFinal = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/final/v1.md\n@@\n-a\n+b\n*** End Patch',
    }, critic)
    assert.equal(blockedCriticFinal.isError, true)
    assert.deepEqual(blockedCriticFinal.error?.info, { name: 'DeepResearchGuardError', code: 'FROZEN_FINAL_BARE_WRITE' })

    const blockedCriticDraftFinal = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/final.md\n@@\n-a\n+b\n*** End Patch',
    }, critic)
    assert.equal(blockedCriticDraftFinal.isError, true)
    assert.deepEqual(blockedCriticDraftFinal.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const blockedMePatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Add File: drt_demo/plan.md\n+tamper\n*** End Patch',
    }, methodEditor)
    assert.equal(blockedMePatch.isError, true)
    assert.deepEqual(blockedMePatch.error?.info, { name: 'DeepResearchGuardError', code: 'METHOD_EDITOR_READONLY' })

    const blockedTeam = await h.runTool('wait_agent', {}, critic)
    assert.equal(blockedTeam.isError, true)
    assert.deepEqual(blockedTeam.error?.info, { name: 'DeepResearchGuardError', code: 'TEAM_TOOL_FORBIDDEN' })

    const blockedPresent = await h.runTool('present', { files: [{ path: 'drt_demo/final/v1.md' }] }, await h.makeAgent('a-patch-lead', { preset: 'lead' }))
    assert.equal(blockedPresent.isError, true)
    assert.deepEqual(blockedPresent.error?.info, { name: 'DeepResearchGuardError', code: 'PRESENT_PREREQ_UNMET' })

    assert.equal(h.counts.apply_patch, 0, 'blocked apply_patch must never invoke execute()')

    // Critic 可通过 apply_patch 写入 drt_demo/review.md
    const okPatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/review.md\n@@\n-old\n+new\n*** End Patch',
    }, critic)
    assert.equal(okPatch.isError, false)
    assert.equal(h.counts.apply_patch, 1)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


test('guards ⑦（Goal A / D6）：拦截 Lead 通用 write/edit/apply_patch 裸写工作区根 method-library.md，放行 drt_<slug>/ 与普通文件', async () => {
  const cwd = makeWorkspace()
  writeFileSync(join(cwd, 'method-library.md'), '## 已有（2026-12-13，对话）\n- 找来源: A\n- 怎么核实: B\n- 报告怎么写: C\n- 不承诺: D\n')
  symlinkSync(join(cwd, 'method-library.md'), join(cwd, 'ml-alias.md'))
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-lead-ml-bare', { preset: 'lead' })
    const blockedWrites = [
      'method-library.md',
      './method-library.md',
      join(cwd, 'method-library.md'),
      'sub/../method-library.md',
      'METHOD-LIBRARY.MD',
      'ml-alias.md',
    ]
    for (const filePath of blockedWrites) {
      const blocked = await h.runTool('write', { file_path: filePath, content: 'overwrite' }, lead)
      assert.equal(blocked.isError, true, `Lead write ${filePath} 必须被 R1 拦截`)
      assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })
      assert.match(blocked.error?.message ?? '', /\[guard:method-library-tool-only\]/)
    }

    const blockedEdit = await h.runTool('edit', { file_path: 'method-library.md', old_string: 'A', new_string: 'X' }, lead)
    assert.equal(blockedEdit.isError, true)
    assert.deepEqual(blockedEdit.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    const blockedPatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: method-library.md\n@@\n-A\n+X\n*** End Patch',
    }, lead)
    assert.equal(blockedPatch.isError, true)
    assert.deepEqual(blockedPatch.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    assert.equal(h.counts.write, 0, '被拦截的 write 不得执行')
    assert.equal(h.counts.edit, 0, '被拦截的 edit 不得执行')
    assert.equal(h.counts.apply_patch, 0, '被拦截的 apply_patch 不得执行')

    // 负控放行：bundle 内文件与工作区其它文件不受误伤
    const allowedTargets = ['drt_demo/question.md', 'drt_demo/method-library.md', 'sub/notes.md']
    for (const filePath of allowedTargets) {
      const res = await h.runTool('write', { file_path: filePath, content: 'ok' }, lead)
      assert.equal(res.isError, false, `合法路径 ${filePath} 不得被 method-library 守卫误杀`)
    }

    // `working_directory cd('drt_demo')` 漂移抗性：
    // ① 仍拦截 `../method-library.md`、工作区绝对路径、apply_patch `../method-library.md` 与跨目录 symlink；
    // ② 允许在 `drt_demo` 内写入 bundle 私有 `method-library.md`（实际落 `drt_demo/method-library.md`）。
    mkdirSync(join(cwd, 'drt_demo'), { recursive: true })
    symlinkSync(join(cwd, 'method-library.md'), join(cwd, 'drt_demo', 'bundle-alias.md'))
    h.setWorkingDir(lead, join(cwd, 'drt_demo'))
    for (const filePath of ['../method-library.md', join(cwd, 'method-library.md'), 'bundle-alias.md']) {
      const blocked = await h.runTool('write', { file_path: filePath, content: 'bypass' }, lead)
      assert.equal(blocked.isError, true, `cd=drt_demo 时 ${filePath} 仍必须被 R1 拦截`)
      assert.deepEqual(blocked.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })
    }
    const blockedCdPatch = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: ../method-library.md\n@@\n-A\n+X\n*** End Patch',
    }, lead)
    assert.equal(blockedCdPatch.isError, true)
    assert.deepEqual(blockedCdPatch.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    const allowedInsideBundle = await h.runTool('write', { file_path: 'method-library.md', content: 'bundle-local' }, lead)
    assert.equal(allowedInsideBundle.isError, false, 'cd=drt_demo 时写相对 method-library.md（即 drt_demo/method-library.md）不得被误杀')

    assert.equal(h.counts.write, allowedTargets.length + 1)
    assert.equal(h.counts.apply_patch, 0, 'cd 漂移路径下被拦截的 apply_patch 不得执行')
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-13：BUG-773——APPLY_PATCH_TARGET_RE 未允许前导空白且未对齐 DSH parsePatch trim 语义，
// 导致带前导空格/Tab/全角空格或 heredoc 包裹的 ` *** Update File:` 绕过全部三项单调写守卫；
// 红配方：把 extractApplyPatchTargets 退回无前导 \s* 的 APPLY_PATCH_TARGET_RE → 下方带缩进补丁全部 executed=true 变红。
test('BUG-773 guards：apply_patch 前导空白/Tab/全角空格/CRLF/heredoc/Move-to 均对齐 parsePatch 并受三项写守卫拦截', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-773-lead', { preset: 'lead' })
    const critic = await h.makeAgent('a-773-critic', { preset: 'critic' })
    const editor = await h.makeAgent('a-773-me', { preset: 'method-editor' })

    // 1) 前导空格 / Tab / 全角空格 / CRLF / heredoc 包装
    const indentedLead = await h.runTool('apply_patch', {
      input: [
        '<<\'EOF\'',
        '*** Begin Patch',
        ' *** Update File: method-library.md',
        '@@',
        '-a',
        '+b',
        '*** End Patch',
        'EOF',
      ].join('\r\n'),
    }, lead)
    assert.equal(indentedLead.isError, true)
    assert.deepEqual(indentedLead.error?.info, { name: 'DeepResearchGuardError', code: 'LEAD_METHOD_LIBRARY_BARE_WRITE' })

    const tabCritic = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n\t*** Update File: drt_demo/final.md\n@@\n-a\n+b\n*** End Patch',
    }, critic)
    assert.equal(tabCritic.isError, true)
    assert.deepEqual(tabCritic.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    const fullwidthEditor = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n\u3000*** Update File: drt_demo/protocol.json\n@@\n-a\n+b\n*** End Patch',
    }, editor)
    assert.equal(fullwidthEditor.isError, true)
    assert.deepEqual(fullwidthEditor.error?.info, { name: 'DeepResearchGuardError', code: 'PROTOCOL_BARE_WRITE' })

    const fullwidthEditorTopics = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n\u3000*** Update File: drt_demo/topics.md\n@@\n-a\n+b\n*** End Patch',
    }, editor)
    assert.equal(fullwidthEditorTopics.isError, true)
    assert.deepEqual(fullwidthEditorTopics.error?.info, { name: 'DeepResearchGuardError', code: 'METHOD_EDITOR_READONLY' })

    // 2) Add / Delete / Move to 越权（合法源路径重命名到受保护路径；含合法与截断畸形两种）
    const moveToLib = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/notes.md\n*** Move to: drt_demo/../method-library.md\n@@\n-a\n+b\n*** End Patch',
    }, lead)
    assert.equal(moveToLib.isError, true)
    const malformedMoveTo = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Update File: drt_demo/notes.md\n *** Move to: method-library.md\n@@',
    }, lead)
    assert.equal(malformedMoveTo.isError, true)
    assert.equal(h.counts.apply_patch, 0)

    // 3) 负控：带前导空白的合规目标仍放行
    const okLead = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n *** Update File: drt_demo/final.md\n@@\n-a\n+b\n*** End Patch',
    }, lead)
    assert.equal(okLead.isError, false)
    const okCritic = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n *** Update File: drt_demo/review.md\n@@\n-a\n+b\n*** End Patch',
    }, critic)
    assert.equal(okCritic.isError, false)
    assert.equal(h.counts.apply_patch, 2)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-13：BUG-775——工作区根 method-library.md 只拦了 lead，放行 critic/scout/analyst/worker/method-editor 裸写，
// 且所有预设均允许裸写工作区根 research-defaults.json；
// 红配方：把 guards/index.ts 守卫改回仅判 id.preset === 'lead' 且删除 research-defaults.json 拦截 → 下方预设全部放行变红。
test('BUG-775 guards：全预设禁裸写工作区根 method-library.md 与 research-defaults.json，放行 bundle 内同名文件', async () => {
  const cwd = makeWorkspace()
  mkdirSync(join(cwd, 'drt_demo'), { recursive: true })
  writeFileSync(join(cwd, 'method-library.md'), '# Lib\n')
  writeFileSync(join(cwd, 'research-defaults.json'), '{"schemaVersion":1}\n')
  symlinkSync(join(cwd, 'research-defaults.json'), join(cwd, 'defaults-alias.json'))

  const h = await createRuntimeHarness(cwd)
  try {
    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
    const roles = [...presetRoles(repoRoot), ...workerPresets(repoRoot)]
    const actors = await Promise.all(roles.map(async (preset, i) => [preset, await h.makeAgent(`a-775-${i}`, { preset })] as const))

    for (const [preset, agent] of actors) {
      const bareLibWrite = await h.runTool('write', { file_path: 'method-library.md', content: 'tamper' }, agent)
      assert.equal(bareLibWrite.isError, true, `${preset} 裸写工作区根 method-library.md 必须被拒`)
      assert.match(bareLibWrite.error?.message ?? '', /\[guard:method-library-tool-only\]/)

      const bareDefaultsWrite = await h.runTool('write', { file_path: 'research-defaults.json', content: '{}' }, agent)
      assert.equal(bareDefaultsWrite.isError, true, `${preset} 裸写工作区根 research-defaults.json 必须被拒`)
      assert.match(bareDefaultsWrite.error?.message ?? '', /\[guard:research-defaults-command-only\]/)
    }

    // edit / apply_patch / symlink / cd=../ 变体同样拦截
    const lead = actors.find(([preset]) => preset === 'lead')![1]
    const critic = actors.find(([preset]) => preset === 'critic')![1]
    assert.equal((await h.runTool('edit', { file_path: 'defaults-alias.json', old_string: '1', new_string: '2' }, lead)).isError, true)
    assert.equal((await h.runTool('apply_patch', {
      input: '*** Begin Patch\n *** Update File: research-defaults.json\n@@\n-a\n+b\n*** End Patch',
    }, critic)).isError, true)

    h.setWorkingDir(lead, join(cwd, 'drt_demo'))
    assert.equal((await h.runTool('write', { file_path: '../research-defaults.json', content: '{}' }, lead)).isError, true)

    // 负控：bundle 内 research-defaults.json 与 topics.md 放行；repo scaffold 放行
    assert.equal((await h.runTool('write', { file_path: 'research-defaults.json', content: '{}' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: '../drt_demo/topics.md', content: 'ok' }, lead)).isError, false)
    assert.equal(h.counts.write, 2)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-13：BUG-776——当 cwd 切入 drt_<slug>/（或子目录 review/、archive/drt_<slug>）后，
// Critic 与 Method Editor 写相对路径不带 drt_ 前缀致白名单/只读守卫失效；
// 红配方：删去 policy.ts 对 cwd 的绝对路径拼接解析 → run.md/journal.md/protocol.json 全部 restricted=false 变红。
test('BUG-776 guards：cwd 切入 drt_<slug>/、review/ 或 archive/drt_<slug>/ 后 Critic 与 Method Editor 相对路径仍受严格约束', async () => {
  const cwd = makeWorkspace()
  const bundleCwd = join(cwd, 'drt_demo')
  const reviewCwd = join(bundleCwd, 'review')
  const archivedCwd = join(cwd, 'archive', 'drt_demo')
  mkdirSync(reviewCwd, { recursive: true })
  mkdirSync(archivedCwd, { recursive: true })

  for (const rel of ['run.md', 'journal.md', 'manifest.json', 'audit.md', 'acceptance.md', 'review/verdicts-r1.json']) {
    assert.equal(isCriticRestrictedTarget(rel, bundleCwd), true, `Critic cwd=drt_demo 写 ${rel} 必须受限`)
  }
  assert.equal(isCriticRestrictedTarget('review.md', bundleCwd), false)
  assert.equal(isCriticRestrictedTarget('review/readiness.json', bundleCwd), true, 'M1.1：review/readiness.json 禁止通用写工具裸写')
  assert.equal(isReadinessDeclarationTarget('review/readiness.json', bundleCwd), true)

  assert.equal(isCriticRestrictedTarget('verdicts-r1.json', reviewCwd), true, 'cwd=drt_demo/review 下写 verdicts-r1.json 必须受限')
  assert.equal(isCriticRestrictedTarget('../run.md', reviewCwd), true)
  assert.equal(isCriticRestrictedTarget('readiness.json', reviewCwd), true, 'M1.1：cwd=drt_demo/review 下裸写 readiness.json 必须受限')
  assert.equal(isReadinessDeclarationTarget('readiness.json', reviewCwd), true)
  assert.equal(isCriticRestrictedTarget('final.md', archivedCwd), true)

  for (const rel of ['protocol.json', 'final.md', 'run.md', 'evidence/e1.md', 'review.md']) {
    assert.equal(isMethodEditorRestrictedTarget(rel, bundleCwd), true, `Method Editor cwd=drt_demo 写 ${rel} 必须受限`)
  }
  assert.equal(isMethodEditorRestrictedTarget('notes.md', cwd), false, '普通 workspace 目录非 bundle 文件不应误伤 Method Editor')

  const h = await createRuntimeHarness(cwd)
  try {
    const critic = await h.makeAgent('a-776-critic', { preset: 'critic' })
    const editor = await h.makeAgent('a-776-me', { preset: 'method-editor' })
    h.setWorkingDir(critic, bundleCwd)
    h.setWorkingDir(editor, bundleCwd)

    assert.equal((await h.runTool('write', { file_path: 'run.md', content: 'tamper' }, critic)).isError, true)
    assert.equal((await h.runTool('write', { file_path: 'review.md', content: 'ok' }, critic)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'protocol.json', content: '{}' }, editor)).isError, true)
    assert.equal(h.counts.write, 1)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-13：BUG-791——normalizeGuardPath 不展开 `~/`，DSH fs-local 却会展开，任意角色可写
//   `~/ws/method-library.md` 绕过全部工作区配置守卫；BUG-792——先 posix.normalize 再 realpath，使
//   `symlink/../受保护文件` 在守卫里消失而 OS 仍命中真实目标。红配方：把归一退回 `posix.normalize(resolve(...))`
//   且不做 `~/` 展开 → 下方 tilt/symlink 断言转 false，负控仍绿。
test('BUG-791 BUG-792：~/ 展开与 symlink/.. 逐段物理解析命中受保护目标，合法 alias 仍放行', () => {
  const sb = makeWorkspace()
  const origHome = process.env.HOME
  try {
    const fakeHome = join(sb, 'home')
    const ws = join(fakeHome, 'ws')
    const bundle = join(ws, 'drt_demo')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const workDir = join(bundle, 'work')
    mkdirSync(workDir)
    mkdirSync(join(ws, 'sub'))
    writeFileSync(join(bundle, 'final', 'brief.json'), '{}')
    writeFileSync(join(bundle, 'final.md'), '# final')
    writeFileSync(join(bundle, 'review.md'), '# review')
    writeFileSync(join(ws, 'method-library.md'), '# lib')
    writeFileSync(join(ws, 'research-defaults.json'), '{}')
    symlinkSync(bundle, join(fakeHome, 'cur'))
    symlinkSync(join(bundle, 'evidence'), join(workDir, 'ev-link'))
    symlinkSync(join(ws, 'sub'), join(workDir, 'sub-link'))
    symlinkSync(join(bundle, 'review'), join(ws, 'alias-review'))
    process.env.HOME = fakeHome

    // BUG-791：~/ 前缀必须按 DSH fs-local 展开后再与工作区真实路径对齐。
    assert.equal(isWorkspaceMethodLibraryTarget('~/ws/method-library.md', ws, workDir), true)
    assert.equal(isWorkspaceDefaultsTarget('~/ws/research-defaults.json', ws, workDir), true)
    assert.equal(isCriticRestrictedTarget('~/cur/final/brief.json', ws), true)
    assert.equal(isMethodEditorRestrictedTarget('~/cur/final/brief.json', ws), true)

    // BUG-792：symlink 先解引用，再消费紧随其后的 `..`（不得先词法折叠）。
    assert.equal(isCriticRestrictedTarget('ev-link/../final/brief.json', workDir), true)
    assert.equal(isMethodEditorRestrictedTarget('ev-link/../final/brief.json', workDir), true)
    assert.equal(isWorkspaceMethodLibraryTarget('sub-link/../method-library.md', ws, workDir), true)
    assert.equal(isWorkspaceDefaultsTarget('sub-link/../research-defaults.json', ws, workDir), true)

    // 负控/互补态：工作区外普通草稿不误杀；指向允许产物的 alias 仍放行；指向 readiness.json 的 alias 被禁裸写。
    assert.equal(isWorkspaceMethodLibraryTarget('~/scratch/notes.md', ws, workDir), false)
    assert.equal(isCriticRestrictedTarget('alias-review/readiness.json', ws), true)
    assert.equal(isReadinessDeclarationTarget('alias-review/readiness.json', ws), true)
    assert.equal(isCriticRestrictedTarget('alias-review/../review.md', ws), false)
    assert.equal(isMethodEditorRestrictedTarget('notes.md', ws), false)
    assert.equal(isMethodEditorRestrictedTarget('drt_demo/notes.md', ws), true)
  } finally {
    if (origHome === undefined) delete process.env.HOME
    else process.env.HOME = origHome
  }
})


// 负例留证 2026-12-16：BUG-827——把 sessionCwdOf / isWorkspaceConfigTarget 对已删除 cwd 的回退删掉 →
// deleted cwd 下 method-library.md / research-defaults.json 返回 false 且真挂载写入放行（红）；还原 → 绿。
test('BUG-827（P0）：cwd 目录被删后守卫与 0.3.0 ensure() 对齐回退 header.cwd，阻断裸写工作区根受控文件', async () => {
  const ws = makeWorkspace()
  const bundle = join(ws, 'drt_deleted')
  mkdirSync(bundle, { recursive: true })
  writeFileSync(join(ws, 'method-library.md'), '# Lib\n')
  writeFileSync(join(ws, 'research-defaults.json'), '{}\n')

  // 1) 纯函数矩阵：cwd 存活时相对路径指向 bundle 内（放行），../ 指向根（拦截）
  assert.equal(isWorkspaceMethodLibraryTarget('method-library.md', ws, bundle), false)
  assert.equal(isWorkspaceMethodLibraryTarget('../method-library.md', ws, bundle), true)
  // 删除 cwd 目录后，纯函数与 0.3.0 ensure() 一致回退到 workspaceRoot
  rmSync(bundle, { recursive: true, force: true })
  assert.equal(isWorkspaceMethodLibraryTarget('method-library.md', ws, bundle), true, 'BUG-827：deleted cwd 后裸写 method-library.md 必须被判为根文件')
  assert.equal(isWorkspaceDefaultsTarget('research-defaults.json', ws, bundle), true, 'BUG-827：deleted cwd 后裸写 research-defaults.json 必须被判为根文件')
  assert.equal(isCriticRestrictedTarget('final/v1.md', bundle), true, 'BUG-827 负控：critic 白名单在 deleted cwd 下保持 fail-closed')

  // 2) 真 ToolRuntime 挂载：setWorkingDir(drt_deleted) → rmSync(drt_deleted) → write/edit/apply_patch 全拦
  const aliveBundle = join(ws, 'drt_live_then_del')
  mkdirSync(aliveBundle, { recursive: true })
  const h = await createRuntimeHarness(ws)
  try {
    const lead = await h.makeAgent('a-827-lead', { preset: 'lead' })
    h.setWorkingDir(lead, aliveBundle)
    // 存活态负对照：bundle 内同名写放行，../ 根写拦截
    assert.equal((await h.runTool('write', { file_path: 'method-library.md', content: 'in-bundle' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: '../method-library.md', content: 'tamper' }, lead)).isError, true)

    // 删除 cwd 目录：workingDirectory.get() 仍返回陈旧 aliveBundle，但真目录已不存在
    rmSync(aliveBundle, { recursive: true, force: true })
    for (const [tool, args] of [
      ['write', { file_path: 'method-library.md', content: 'tamper' }],
      ['edit', { file_path: 'research-defaults.json', old_string: '{}', new_string: '{"x":1}' }],
      ['apply_patch', { input: '*** Begin Patch\n*** Update File: method-library.md\n@@\n-a\n+b\n*** End Patch' }],
      ['apply_patch', { input: '*** Begin Patch\n*** Update File: research-defaults.json\n@@\n-a\n+b\n*** End Patch' }],
    ] as const) {
      const res = await h.runTool(tool, args, lead)
      assert.equal(res.isError, true, `BUG-827 真挂载：deleted cwd 下 ${tool} 裸写受控根文件必须被拒`)
    }
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-16：BUG-855——把 guards/policy.ts 的 artifactOwnerRestriction 撤掉 →
// worker/wave/team-descendant 写 review.md / readiness.json / final.md 全放行（红）；还原 → 绿。
test('BUG-855：交付/审查工件按 owner 归属单调守护——worker/wave/team-descendant/非 owner 禁写，各角色合法写全放行', async () => {
  const cwd = makeWorkspace()
  const h = await createRuntimeHarness(cwd)
  try {
    const lead = await h.makeAgent('a-855-lead', { preset: 'lead' })
    const critic = await h.makeAgent('a-855-critic', { preset: 'critic' })
    const worker = await h.makeAgent('a-855-worker', { preset: 'research-worker' })
    const wave = await h.makeAgent('a-855-wave', { preset: 'research-wave' })
    const analyst = await h.makeAgent('a-855-analyst', { preset: 'analyst' })
    const scout = await h.makeAgent('a-855-scout', { preset: 'scout' })
    const subLead = await h.makeAgent('a-855-sub-lead', { preset: 'lead', teamMemberName: 'helper', parentAgent: lead })
    const subAnalyst = await h.makeAgent('a-855-sub-analyst', { preset: 'analyst', teamMemberName: 'analyst-1', parentAgent: lead })

    // 1) 非 critic 禁写 critic 专属工件（review.md / review/readiness.json）
    const nonCritics = [
      lead,
      worker,
      wave,
      analyst,
      scout,
      subLead,
      subAnalyst,
    ]
    for (const actor of nonCritics) {
      const reviewRes = await h.runTool('write', { file_path: 'drt_demo/review.md', content: 'forged' }, actor)
      assert.equal(reviewRes.isError, true, `BUG-855：${actor.id} 写 drt_demo/review.md 必须被拒`)
      assert.match(reviewRes.error?.message ?? '', /\[guard:artifact-owner\].*critic/)
      const readyRes = await h.runTool('write', { file_path: 'drt_demo/review/readiness.json', content: 'forged' }, actor)
      assert.equal(readyRes.isError, true, `M1.1：${actor.id} 裸写 drt_demo/review/readiness.json 必须被拒`)
      assert.match(readyRes.error?.message ?? '', /\[guard:readiness-tool-only\]/)
    }

    // 2) 非顶层 lead 禁写 lead 专属交付族（final.md / run.md），且全角色禁裸写窄工具独占/冻结工件（D3a）
    const nonTopLeads = [
      worker,
      wave,
      analyst,
      scout,
      subLead,
      subAnalyst,
    ]
    for (const actor of nonTopLeads) {
      for (const path of ['drt_demo/final.md', 'drt_demo/run.md']) {
        const res = await h.runTool('write', { file_path: path, content: 'forged' }, actor)
        assert.equal(res.isError, true, `BUG-855/D3a：${actor.id} 写 ${path} 必须被拒`)
        assert.match(res.error?.message ?? '', /\[guard:artifact-owner\].*lead/)
      }
      for (const [path, code, tag] of [
        ['drt_demo/final/v1.md', 'FROZEN_FINAL_BARE_WRITE', 'frozen-final-immutable'],
        ['drt_demo/review/claims.json', 'CLAIMS_BARE_WRITE', 'claims-tool-only'],
        ['drt_demo/review/verdicts-r1.json', 'VERDICTS_BARE_WRITE', 'verdicts-tool-only'],
      ] as const) {
        const res = await h.runTool('write', { file_path: path, content: 'forged' }, actor)
        assert.equal(res.isError, true, `D3a：${actor.id} 裸写 ${path} 必须被拒`)
        assert.deepEqual(res.error?.info, { name: 'DeepResearchGuardError', code })
        assert.match(res.error?.message ?? '', new RegExp(`\\[guard:${tag}\\]`))
      }
    }
    // apply_patch 同样拦截
    const patchForge = await h.runTool('apply_patch', {
      input: '*** Begin Patch\n*** Add File: drt_demo/review/readiness.json\n+{"readiness":"PASS"}\n*** End Patch',
    }, worker)
    assert.equal(patchForge.isError, true)
    assert.match(patchForge.error?.message ?? '', /\[guard:readiness-tool-only\]/)

    // D3a：全角色（含顶层 Lead 与 Critic）硬封禁 ops 产物与窄工具独占/冻结文件裸写
    const hardBlockedCases: ReadonlyArray<readonly [string, string, string]> = [
      ['drt_demo/delivered.json', 'OPS_ARTIFACT_BARE_WRITE', 'ops-artifact-readonly'],
      ['drt_demo/audit.md', 'OPS_ARTIFACT_BARE_WRITE', 'ops-artifact-readonly'],
      ['drt_demo/node-gate.md', 'OPS_ARTIFACT_BARE_WRITE', 'ops-artifact-readonly'],
      ['drt_demo/acceptance.md', 'OPS_ARTIFACT_BARE_WRITE', 'ops-artifact-readonly'],
      ['drt_demo/manifest.json', 'OPS_ARTIFACT_BARE_WRITE', 'ops-artifact-readonly'],
      ['drt_demo/protocol-audit.md', 'OPS_ARTIFACT_BARE_WRITE', 'ops-artifact-readonly'],
      ['drt_demo/review/verdicts-r1.json', 'VERDICTS_BARE_WRITE', 'verdicts-tool-only'],
      ['drt_demo/review/verdicts/r1.json', 'VERDICTS_BARE_WRITE', 'verdicts-tool-only'],
      ['drt_demo/final/v1.md', 'FROZEN_FINAL_BARE_WRITE', 'frozen-final-immutable'],
      ['drt_demo/final/readable-v1.md', 'FROZEN_FINAL_BARE_WRITE', 'frozen-final-immutable'],
      ['drt_demo/final/brief-v1.json', 'FROZEN_FINAL_BARE_WRITE', 'frozen-final-immutable'],
      ['drt_demo/protocol.json', 'PROTOCOL_BARE_WRITE', 'protocol-tool-only'],
      ['drt_demo/protocol/v1.json', 'PROTOCOL_BARE_WRITE', 'protocol-tool-only'],
      ['drt_demo/review/claims.json', 'CLAIMS_BARE_WRITE', 'claims-tool-only'],
      ['drt_demo/review/claims-extra.json', 'CLAIMS_BARE_WRITE', 'claims-tool-only'],
    ]
    for (const actor of [lead, critic]) {
      for (const [path, code, tag] of hardBlockedCases) {
        const res = await h.runTool('write', { file_path: path, content: '{}' }, actor)
        assert.equal(res.isError, true, `D3a：${actor.id} 不得裸写 ${path}`)
        assert.deepEqual(res.error?.info, { name: 'DeepResearchGuardError', code })
        assert.match(res.error?.message ?? '', new RegExp(`\\[guard:${tag}\\]`))
      }
    }
    const criticRunBlocked = await h.runTool('write', { file_path: 'drt_demo/run.md', content: '# hijacked\n' }, critic)
    assert.equal(criticRunBlocked.isError, true)
    assert.deepEqual(criticRunBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })

    // 3) 负控放行：critic 写 review.md（readiness.json 必走窄工具）、顶层 lead 写未冻结工作稿、
    //    worker 写 evidence/journal、wave 写 wave 产物
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/review.md', content: '# Review\n' }, critic)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/review/readiness.json', content: '{}' }, critic)).isError, true)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/final.md', content: '# Draft\n' }, lead)).isError, false)
    // Wave E3：PASS 前禁裸写 final/readable.md 与 final/*.html；PASS 后放行 readable.md，report-v1.html 仍禁裸写
    const prePassReadable = await h.runTool('write', { file_path: 'drt_demo/final/readable.md', content: '# Readable\n' }, lead)
    assert.deepEqual(prePassReadable.error?.info, { name: 'DeepResearchGuardError', code: 'DERIVED_VIEW_BEFORE_PASS' })
    const prePassHtml = await h.runTool('write', { file_path: 'drt_demo/final/brief.html', content: '<p>x</p>' }, lead)
    assert.deepEqual(prePassHtml.error?.info, { name: 'DeepResearchGuardError', code: 'DERIVED_VIEW_BEFORE_PASS' })
    const immutableHtml = await h.runTool('write', { file_path: 'drt_demo/final/report-v1.html', content: '<p>x</p>' }, lead)
    assert.deepEqual(immutableHtml.error?.info, { name: 'DeepResearchGuardError', code: 'FROZEN_FINAL_BARE_WRITE' })
    mkdirSync(join(cwd, 'drt_demo', 'review'), { recursive: true })
    writeFileSync(join(cwd, 'drt_demo', 'review.md'), '# Review\nreadiness: PASS\n')
    writeFileSync(
      join(cwd, 'drt_demo', 'review', 'readiness.json'),
      JSON.stringify({
        version: 2,
        readiness: 'PASS',
        conditional: false,
        round: 1,
        at: '2026-12-30T00:00:00.000Z',
        counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
      }),
    )
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/final/readable.md', content: '# Readable\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/final/brief.json', content: '{}' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/run.md', content: '# Run\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/topics.md', content: '# Topics\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/plan.md', content: '# Plan\n' }, lead)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/plan/v1.md', content: '# Plan v1\n' }, lead)).isError, false)
    const findingsBareBlocked = await h.runTool('write', { file_path: 'drt_demo/findings.md', content: '## F1: ok\n' }, lead)
    assert.deepEqual(findingsBareBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'FINDINGS_BARE_WRITE' })
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/journal.md', content: '# J\n' }, lead)).isError, false)
    const workerEvBlocked = await h.runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: VALID_EVIDENCE }, worker)
    assert.deepEqual(workerEvBlocked.error?.info, { name: 'DeepResearchGuardError', code: 'EVIDENCE_BARE_WRITE' })
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/evidence/_failed.md', content: '# failed\n' }, worker)).isError, false)
    assert.equal((await h.runTool('write', { file_path: 'drt_demo/wave-notes.md', content: '# Wave\n' }, wave)).isError, false)
  } finally {
    await h.ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-20：BUG-879——guardAbsoluteRaw 在 replaceAll(\\) 之前调 expandGuardHome，
// Windows `~\ws\method-library.md` 未展开→写护栏绕过；resolvePhysicalAbsolute 硬编码 current='/'，
// 盘符路径 lstat('/C:/...') 永 ENOENT。修复：先转 `/` 再 expand；盘符根逐段解析。
test('BUG-879：Windows 反斜杠 tilde 展开到 HOME 并命中 method-library 守卫；盘符路径逐段解析', () => {
  const sb = makeWorkspace()
  const origHome = process.env.HOME
  try {
    const fakeHome = join(sb, 'home')
    const ws = join(fakeHome, 'ws')
    mkdirSync(ws, { recursive: true })
    writeFileSync(join(ws, 'method-library.md'), '# lib')
    writeFileSync(join(ws, 'research-defaults.json'), '{}\n')
    process.env.HOME = fakeHome
    assert.ok(normalizeGuardPath('~\\ws\\method-library.md')?.replaceAll('\\', '/').endsWith('/ws/method-library.md'), 'Windows ~\\ 必须展开到 HOME')
    assert.equal(isWorkspaceMethodLibraryTarget('~\\ws\\method-library.md', ws, ws), true, 'Windows ~\\ 必须命中工作区根受控文件')
    assert.equal(isWorkspaceDefaultsTarget('~\\ws\\research-defaults.json', ws, ws), true, 'Windows ~\\ 下 research-defaults 同判')
  } finally {
    if (origHome === undefined) delete process.env.HOME
    else process.env.HOME = origHome
  }
  assert.equal(
    normalizeGuardPath('C:\\Users\\me\\ws\\drt_x\\final\\v1.md', 'C:\\Users\\me\\ws'),
    'C:/Users/me/ws/drt_x/final/v1.md',
    'Windows 盘符路径不得被当相对路径拼到本地根',
  )
  assert.equal(
    normalizeGuardPath('C:\\Users\\me\\ws\\x\\..\\drt_x\\final\\v1.md', 'C:\\Users\\me\\ws'),
    'C:/Users/me/ws/drt_x/final/v1.md',
    '盘符下 .. 必须保留 C:/ 根',
  )
})


// 负例留证 2026-12-21：BUG-942——bundleRelativeOf 取最后一个 drt_* 段，嵌套 drt_notes 目录把 owner/critic 作用域重置。
// 红配方：bundleRelativeOf 改回从右往左取最后 drt_* → 下列 nested owner 断言红。
test('BUG-942 guards：嵌套 drt_* 目录不得重置 owner/critic 作用域，祖先 drt_* 正例不回退', () => {
  const ws = makeWorkspace()
  const worker = { isCritic: false, isTopLevelLead: false }
  assert.deepEqual(
    artifactOwnerRestriction('drt_demo/final/drt_notes/v1.md', ws, worker),
    { owner: 'lead', rel: 'final/drt_notes/v1.md' },
    'final/** 内嵌套 drt_* 仍归 lead',
  )
  assert.equal(isCriticRestrictedTarget('drt_demo/evidence/drt_notes/review.md', ws), true, 'evidence/** 内嵌套 drt_* 仍受限')
  assert.deepEqual(artifactOwnerRestriction('drt_demo/final/v1.md', ws, worker), { owner: 'lead', rel: 'final/v1.md' }, 'control')
  assert.equal(isCriticRestrictedTarget('drt_demo/evidence/e1.md', ws), true, 'control')

  const root = '/Users/alice/drt_projects'
  const review = '/Users/alice/drt_projects/drt_demo/review.md'
  const readiness = '/Users/alice/drt_projects/drt_demo/review/readiness.json'
  assert.equal(isCriticRestrictedTarget(review), false, 'BUG-859 祖先 drt_* 正例不回退')
  assert.deepEqual(
    artifactOwnerRestriction(readiness, root, { isCritic: false, isTopLevelLead: true }),
    { owner: 'critic', rel: 'review/readiness.json' },
  )
})


// 负例留证 2026-12-22：BUG-997 — isRepoScaffoldPath 用可变 cwd 导致 cd drt_demo 后写 notes/docs 绕过只读守卫。
test('BUG-997 isRepoScaffoldPath：cd drt_demo 后 notes/docs/tests/packages 仍受 Critic 与 Method-Editor 只读守卫', () => {
  assert.equal(isCriticRestrictedTarget('notes/final.md', '/Users/alice/drt_demo', '/Users/alice'), true)
  assert.equal(isCriticRestrictedTarget('docs/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('tests/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('packages/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('content/templates/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isMethodEditorRestrictedTarget('notes/foo.md', '/Users/alice/drt_demo', '/Users/alice'), true)
  assert.equal(isMethodEditorRestrictedTarget('docs/foo.md', '/ws/drt_demo', '/ws'), true)
  // 正控：在工作区根写仓级 docs/notes 脚手架仍豁免
  assert.equal(isCriticRestrictedTarget('docs/foo.md', '/ws', '/ws'), false)
  assert.equal(isMethodEditorRestrictedTarget('notes/foo.md', '/ws', '/ws'), false)
})


// 负例留证 2026-12-22：BUG-999 — bundleRelativeOf 在 cd drt_demo/review 击穿 BUG-942，且 drt_projects 工作区误拦非 bundle 文件。
test('BUG-999 bundleRelativeOf：cd bundle 子目录守住嵌套 drt_notes，且 drt_* 命名工作区不误拦非 bundle 文件', () => {
  assert.equal(isCriticRestrictedTarget('../drt_notes/review.md', '/ws/drt_demo/review', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('../drt_notes/review/readiness.json', '/ws/drt_demo/review', '/ws'), true)
  assert.equal(
    artifactOwnerRestriction('../drt_notes/final.md', '/ws/drt_demo/evidence', { isCritic: false, isTopLevelLead: false }, '/ws'),
    null,
    'bundle 内嵌套 drt_notes/final.md 不是根 final.md，不得误判为 lead 交付工件',
  )
  // drt_* 命名工作区根下的普通文件不得被误判为 bundle
  assert.equal(isCriticRestrictedTarget('drafts/x.md', '/Users/alice/drt_projects', '/Users/alice/drt_projects'), false)
  assert.equal(isMethodEditorRestrictedTarget('scratch.md', '/Users/alice/drt_projects', '/Users/alice/drt_projects'), false)
  assert.equal(
    artifactOwnerRestriction('final.md', '/Users/alice/drt_projects', { isCritic: false, isTopLevelLead: false }, '/Users/alice/drt_projects'),
    null,
  )
  // 正控：drt_projects 下的真实 bundle 仍受保护
  assert.equal(
    artifactOwnerRestriction('drt_real/final.md', '/Users/alice/drt_projects', { isCritic: false, isTopLevelLead: false }, '/Users/alice/drt_projects')?.owner,
    'lead',
  )
})


// 负例留证 2026-12-22：BUG-1013 — SANDBOX_ESCALATION_TOOLS 覆盖 run_code，WRITE_TOOLS 覆盖 str_replace_editor。
test('BUG-1013 guards：run_code 带 sandbox_permissions 被拒，str_replace_editor 写入受写守卫拦截', async () => {
  assert.ok(validateSandboxEscalationGuard('run_code', { sandbox_permissions: 'danger-full-access' }) !== null)
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool } = await createRuntimeHarness(cwd)
  ctx.tools.register(defineTool({
    name: 'str_replace_editor',
    description: 'str_replace_editor',
    parameters: {
      command: { type: 'string', required: true },
      path: { type: 'string', required: true },
      old_str: { type: 'string' },
      new_str: { type: 'string' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { ok: { type: 'boolean', required: true } } },
      render: () => [{ type: 'text', text: 'ok' }],
    },
    async execute() { return { ok: true } },
  }))
  try {
    const critic = await makeAgent('a-1013-critic', { preset: 'critic' })
    const blocked = await runTool('str_replace_editor', { command: 'str_replace', path: 'drt_demo/final.md', old_str: 'a', new_str: 'b' }, critic)
    assert.equal(blocked.isError, true, 'critic 调 str_replace_editor 写 final.md 必须被拒')
    assert.match(blocked.error?.message ?? '', /\[guard:critic-readonly\]/)
  } finally {
    await ctx.fiber.dispose()
  }
})


// 负例留证 2026-12-23：BUG-1080 — 悬垂相对 symlink 含 symlink/.. 不得在 resolvePhysicalAbsolute 被 path.resolve 词法折叠绕过。
test('BUG-1080 guards/policy：悬垂相对 symlink 含 out_link/.. 不得绕过 method-library/defaults 守卫', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-bug1080-'))
  try {
    const wsParent = join(root, 'ws_parent')
    const ws = join(wsParent, 'ws')
    const outside = join(root, 'outside_dir')
    mkdirSync(join(ws, 'sub'), { recursive: true })
    mkdirSync(outside, { recursive: true })
    symlinkSync(outside, join(ws, 'out_link'))
    symlinkSync('../out_link/../ws_parent/ws/method-library.md', join(ws, 'sub', 'sneak'))
    symlinkSync('../out_link/../ws_parent/ws/research-defaults.json', join(ws, 'sub', 'sneak-defaults'))
    assert.equal(isWorkspaceMethodLibraryTarget('sub/sneak', ws), true, '悬垂相对 symlink 指向 method-library.md 必须被拦截')
    assert.equal(isWorkspaceDefaultsTarget('sub/sneak-defaults', ws), true, '悬垂相对 symlink 指向 research-defaults.json 必须被拦截')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})


// 负例留证 2026-12-23：BUG-1110 — question.md / protocol.json / delivered.json 必须由顶层 lead 独占写入。
test('BUG-1110 artifactOwnerRestriction：非顶层 lead 写 question.md/protocol.json/delivered.json 被拦截，顶层 lead 放行', () => {
  const worker = { isCritic: false, isTopLevelLead: false }
  const lead = { isCritic: false, isTopLevelLead: true }
  for (const rel of ['question.md', 'protocol.json', 'delivered.json']) {
    assert.deepEqual(artifactOwnerRestriction(`drt_demo/${rel}`, '/ws', worker), { owner: 'lead', rel }, `worker 不得写 ${rel}`)
    assert.equal(artifactOwnerRestriction(`drt_demo/${rel}`, '/ws', lead), null, `顶层 lead 可写 ${rel}`)
  }
})


// 负例留证 2026-12-23：BUG-1142 / BUG-1167 / BUG-1168 / BUG-1171 / BUG-1172 — guards 策略与归属边界回归。
test('BUG-1142: guards resolveAgentPreset ignores empty string from composedPreset', async () => {
  const cwd = makeWorkspace()
  const { ctx, makeAgent, runTool, counts } = await createRuntimeHarness(cwd)
  try {
    const critic = await makeAgent('a-1142-critic', {
      preset: 'critic',
      composedPresetOverride: '',
      omitSessionPreset: true,
    })
    const res = await runTool('write', { file_path: 'drt_demo/evidence/e1.md', content: 'x' }, critic)
    assert.equal(res.isError, true)
    assert.deepEqual(res.error?.info, { name: 'DeepResearchGuardError', code: 'CRITIC_READONLY' })
    assert.equal(counts.write, 0)
  } finally {
    await ctx.fiber.dispose()
  }
})


test('BUG-1167: validateSandboxEscalationGuard blocks multiedit and str_replace_editor', () => {
  assert.notEqual(validateSandboxEscalationGuard('multiedit', { sandbox_permissions: 'danger-full-access' }), null)
  assert.notEqual(validateSandboxEscalationGuard('str_replace_editor', { sandbox_permissions: 'danger-full-access' }), null)
})


test('BUG-1171: isRepoScaffoldPath does not exempt drt_<slug>/ under docs/content/templates or bundle root docs/*', () => {
  assert.equal(isCriticRestrictedTarget('/ws/docs/content/templates/drt_demo/final/v1.md', '/ws', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('/ws/drt_demo/docs/x.md', '/ws/drt_demo', '/ws'), true)
  assert.equal(isCriticRestrictedTarget('/Users/alice/drt_projects/docs/foo.md', '/Users/alice/drt_projects', '/Users/alice/drt_projects'), false)
})


test('BUG-1172: artifactOwnerRestriction protects nested review/verdicts/*.json and review/claims-*.json', () => {
  assert.notEqual(artifactOwnerRestriction('/ws/drt_demo/review/verdicts/r1.json', '/ws', { isCritic: false, isTopLevelLead: false }, '/ws'), null)
  assert.notEqual(artifactOwnerRestriction('/ws/drt_demo/review/claims-r2.json', '/ws', { isCritic: false, isTopLevelLead: false }, '/ws'), null)
  assert.equal(artifactOwnerRestriction('/ws/drt_demo/review/verdicts/r1.json', '/ws', { isCritic: false, isTopLevelLead: true }, '/ws'), null)
})
