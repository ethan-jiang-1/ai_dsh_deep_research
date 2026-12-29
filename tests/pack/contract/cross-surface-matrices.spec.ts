// cross-surface-matrices.spec.ts — 3 张跨面完备闭集矩阵（Issue 3 / A2）。
//
// ① WRITE_TOOLS × guards/index × verdict-audit-core × journal-wire；
// ② 受保护路径 × 盘上动态枚举的全部 presets/ + workers/（含团队工具权限表）；
// ③ METHOD_LIBRARY_TOOL_KEYS × host 工具注册 × client apply/card × zh/en 词典。
// 矩阵从盘上 YAML/源码动态枚举，新增角色或工具漏接线即红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, workerPresets } from '../../../checks/lib/shared/roles.ts'
import { WRITE_TOOLS, toolWritePathsOf } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
import { VERIFIER_WRITE_TOOLS } from '../../../checks/lib/gates/verdict-audit-core.ts'
import {
  isCriticRestrictedTarget,
  isMethodEditorRestrictedTarget,
  isWorkspaceDefaultsTarget,
  isWorkspaceMethodLibraryTarget,
  validateSandboxEscalationGuard,
  validateTeamToolGuard,
} from '../../../packages/deep-research-pack/src/guards/policy.ts'
import {
  LEAD_METHOD_LIBRARY_REMOVE,
  LEAD_METHOD_LIBRARY_SAVE,
  LEAD_METHOD_LIBRARY_SET_DEFAULT,
  METHOD_LIBRARY_DEFAULT,
  METHOD_LIBRARY_REMOVE,
  METHOD_LIBRARY_TOOL,
  METHOD_LIBRARY_TOOL_KEYS,
} from '../../../packages/deep-research-pack/src/client/contract/keys.ts'
import { en, zh } from '../../../packages/deep-research-pack/src/client/locales.ts'
import { loadPreset, loadWorker } from '../preset-helpers.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const ROLES = presetRoles(ROOT)
const WORKERS = workerPresets(ROOT)
const ALL_PROFILES = [...ROLES, ...WORKERS]

test('矩阵①：WRITE_TOOLS 是全写工具闭集，guards 与 verdict-audit 消费同一正本', () => {
  const expectedWriteTools = ['apply_patch', 'edit', 'multiedit', 'str_replace_editor', 'write']
  assert.deepEqual([...WRITE_TOOLS].sort(), expectedWriteTools, 'WRITE_TOOLS 必须保留历史 multiedit 超集')
  for (const tool of expectedWriteTools) {
    if (tool === 'apply_patch') continue
    assert.equal(toolWritePathsOf(tool, { file_path: 'drt_demo/notes.md' }).includes('drt_demo/notes.md'), true, `${tool}: journal-wire 提取失败`)
  }
  const patch = '*** Begin Patch\n*** Update File: drt_demo/notes.md\n*** Add File: drt_demo/evidence/e1.md\n+ok\n*** End Patch'
  assert.deepEqual(toolWritePathsOf('apply_patch', { input: patch }), ['drt_demo/notes.md', 'drt_demo/evidence/e1.md'])
  for (const tool of WRITE_TOOLS) {
    assert.equal(VERIFIER_WRITE_TOOLS.has(tool), true, `verdict-audit 漏掉写工具 ${tool}`)
  }
  assert.equal(VERIFIER_WRITE_TOOLS.has('bash'), true)
  assert.equal(VERIFIER_WRITE_TOOLS.has('pwsh'), true)
  const guardsSource = readFileSync(join(PACK, 'src', 'guards', 'index.ts'), 'utf8')
  assert.match(guardsSource, /WRITE_TOOLS/, 'guards/index.ts 必须消费 WRITE_TOOLS 单源')
  assert.match(guardsSource, /toolWritePathsOf\(exec\.name, exec\.arguments\)/, 'guards/index.ts 必须消费 journal-wire 路径提取正本')
})

test('矩阵②：受保护路径 × 全角色/Worker 决策表 + 团队工具权限闭集', () => {
  const cwd = '/tmp/cross-surface-ws'
  const protectedPaths: readonly { readonly path: string; readonly final?: boolean; readonly rootConfig?: 'method-library' | 'defaults' }[] = [
    { path: 'drt_demo/final/v1.md', final: true },
    { path: 'drt_demo/final/readable-v1.md', final: true },
    { path: 'drt_demo/evidence/e1.md', final: true },
    { path: 'drt_demo/review/claims.json', final: true },
    // M1.1 路径 β：review/readiness.json 禁止任何角色裸写（Critic 亦须经 review_submit_readiness 提交）
    { path: 'drt_demo/review/readiness.json', final: true },
    { path: 'drt_demo/review.md', final: false },
    { path: 'drt_demo/plan.md', final: true },
    { path: 'drt_demo/question.md', final: true },
    { path: 'method-library.md', rootConfig: 'method-library' },
    { path: 'research-defaults.json', rootConfig: 'defaults' },
  ] as const
  for (const profile of ALL_PROFILES) {
    for (const item of protectedPaths) {
      const criticBlocked = isCriticRestrictedTarget(item.path, cwd)
      const methodEditorBlocked = isMethodEditorRestrictedTarget(item.path, cwd)
      const rootConfigBlocked = item.rootConfig === 'method-library'
        ? isWorkspaceMethodLibraryTarget(item.path, cwd, cwd)
        : item.rootConfig === 'defaults'
          ? isWorkspaceDefaultsTarget(item.path, cwd, cwd)
          : false
      if (item.rootConfig !== undefined) {
        assert.equal(rootConfigBlocked, true, `${profile}: 根受控配置 ${item.path} 必须被守卫识别`)
      }
      if (item.final) {
        assert.equal(criticBlocked, true, `${profile}: Critic 对 ${item.path} 必须受限`)
      }
      if (item.path.startsWith('drt_demo/')) {
        assert.equal(methodEditorBlocked, true, `${profile}: Method Editor 对 bundle 路径 ${item.path} 必须受限`)
      }
      // 角色决策：仅 critic/method-editor 有对应只读护栏；根受控配置对全部角色都拦裸写。
      const blocked = (profile === 'critic' && criticBlocked)
        || (profile === 'method-editor' && methodEditorBlocked)
        || rootConfigBlocked
      const expectedBlocked = item.rootConfig !== undefined
        || (profile === 'critic' && item.final)
        || (profile === 'method-editor' && item.path.startsWith('drt_demo/'))
      assert.equal(blocked, expectedBlocked, `${profile} × ${item.path} 决策表错位`)
    }
    for (const tool of ['write', 'edit', 'apply_patch', 'bash', 'pwsh']) {
      assert.ok(validateSandboxEscalationGuard(tool, { sandbox_permissions: 'danger-full-access' }) !== null, `${profile}: ${tool} 沙箱升级必须被拦`)
    }
  }

  const nonTeam = new Set(['method-editor', 'research-worker', 'research-wave'])
  const research = new Set(ROLES.filter(role => !nonTeam.has(role)))
  for (const profile of ALL_PROFILES) {
    for (const isSubagent of [false, true]) {
      if (nonTeam.has(profile)) {
        for (const tool of ['team_task_create', 'wait_agent']) {
          assert.ok(validateTeamToolGuard({ toolName: tool, preset: profile, isSubagent }), `${profile}${isSubagent ? '/subagent' : ''}: ${tool} 必须被拦`)
        }
      } else if (profile === 'lead' && !isSubagent) {
        assert.equal(validateTeamToolGuard({ toolName: 'team_task_create', preset: profile, isSubagent }), null)
        assert.equal(validateTeamToolGuard({ toolName: 'wait_agent', preset: profile, isSubagent }), null)
      } else if (isSubagent) {
        for (const tool of ['ask_user_question', 'create_goal', 'present', 'wait_agent']) {
          assert.ok(validateTeamToolGuard({ toolName: tool, preset: profile, isSubagent }), `${profile}/subagent: ${tool} 必须被拦`)
        }
        assert.equal(validateTeamToolGuard({ toolName: 'team_task_create', preset: profile, isSubagent }), null)
      } else if (research.has(profile)) {
        for (const tool of ['team_task_create', 'wait_agent']) {
          assert.ok(validateTeamToolGuard({ toolName: tool, preset: profile, isSubagent }), `${profile}/root: ${tool} 必须被拦`)
        }
      }
    }
  }
  // 盘上 YAML 的 allowedAgentPresets 必须全部指向动态角色全集。
  const known = new Set(ALL_PROFILES)
  for (const { profileId, rows } of [
    ...ROLES.map(role => ({ profileId: role, rows: loadPreset(role).rows })),
    ...WORKERS.map(worker => ({ profileId: worker, rows: loadWorker(worker).rows })),
  ]) {
    for (const row of rows) {
      const config = row.config
      if (config === null || typeof config !== 'object' || Array.isArray(config)) continue
      const allowed = (config as { allowedAgentPresets?: unknown }).allowedAgentPresets
      if (!Array.isArray(allowed)) continue
      for (const target of allowed) {
        if (typeof target === 'string') assert.equal(known.has(target), true, `${profileId}: allowedAgentPresets 指向未知角色 ${target}`)
      }
    }
  }
})

test('矩阵③：METHOD_LIBRARY_TOOL_KEYS × host 注册 × client apply/card × zh/en 词典完备对齐', () => {
  assert.equal(METHOD_LIBRARY_TOOL_KEYS.length, 6)
  assert.deepEqual([...METHOD_LIBRARY_TOOL_KEYS].sort(), [
    METHOD_LIBRARY_DEFAULT, METHOD_LIBRARY_REMOVE, METHOD_LIBRARY_TOOL,
    LEAD_METHOD_LIBRARY_REMOVE, LEAD_METHOD_LIBRARY_SAVE, LEAD_METHOD_LIBRARY_SET_DEFAULT,
  ].sort())
  const hostSource = readFileSync(join(PACK, 'src', 'method-library-tool.ts'), 'utf8')
  for (const key of METHOD_LIBRARY_TOOL_KEYS) {
    assert.match(hostSource, new RegExp(`name: '${key}'`), `host method-library-tool 缺注册 ${key}`)
  }
  const applySource = readFileSync(join(PACK, 'src', 'client', 'apply.ts'), 'utf8')
  assert.match(applySource, /for \(const key of METHOD_LIBRARY_TOOL_KEYS\)/, 'client apply 必须遍历 METHOD_LIBRARY_TOOL_KEYS 注册 toolview')
  const cardSource = readFileSync(join(PACK, 'src', 'client', 'method-library', 'MethodLibraryToolCard.tsx'), 'utf8')
  for (const constant of ['METHOD_LIBRARY_REMOVE', 'LEAD_METHOD_LIBRARY_REMOVE', 'METHOD_LIBRARY_DEFAULT', 'LEAD_METHOD_LIBRARY_SET_DEFAULT', 'LEAD_METHOD_LIBRARY_SAVE']) {
    assert.match(cardSource, new RegExp(`\\b${constant}\\b`), `MethodLibraryToolCard 未消费 ${constant}`)
  }
  const localeKeys = new Set<string>()
  for (const match of cardSource.matchAll(/props\.t\(['"]([A-Za-z0-9_]+)['"]/g)) {
    const key = match[1]
    if (key !== undefined) localeKeys.add(key)
  }
  assert.ok(localeKeys.size >= 4, `防空语料：卡片未解析到 locale key（${localeKeys.size}）`)
  for (const key of localeKeys) {
    const zhValue = (zh as Record<string, string | undefined>)[key]
    const enValue = (en as Record<string, string | undefined>)[key]
    assert.equal(typeof zhValue, 'string', `zh 缺卡片词典键 ${key}`)
    assert.equal(typeof enValue, 'string', `en 缺卡片词典键 ${key}`)
    assert.ok((zhValue ?? '').trim().length > 0, `zh.${key} 为空`)
    assert.ok((enValue ?? '').trim().length > 0, `en.${key} 为空`)
  }
})
