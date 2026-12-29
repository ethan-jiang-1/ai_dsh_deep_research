// loader-composition.vendor.spec.ts — 进程内**真 Loader boot**（DSH 插件五台阶第④级的进程内一半）。
//
// 为什么缺它是一处真缺口：`bundle-composition.vendor.spec` 证的是「patch 在组合树上命中」，`preset.e2e` /
// `client-load.entry` 证的是「发布形态能起」——中间那一级（**真 Loader 读真 cordis.yml，按条目装配我们的
// 插件，并让条目的 fiber 生命周期生效**）此前零覆盖。DSH 的政策原文是 "Hand-built `ctx.plugin(...)`
// suites are insufficient"：手搭 ctx.plugin 证明不了 YAML → Loader → unwrapExports → fiber 这条链。
//
// 证明面：
//   ① **导出形状穿过 Loader**：入口以 `name:` 声明、经 `unwrapExports` 后 `inject` / `apply` 仍在，
//      3 个工具与 1 条投影真的落到真 ToolRuntime / SessionProjectionRegistry 上（不是靠直接 import `apply`）；
//   ② **`disabled: true` 是出厂面收窄的第一类语义**：同一份 cordis.yml 把该行关掉后，boot 出来一条贡献都没有
//      ——`bundle-composition.vendor.spec` 只证 patch 落到了树上，这里证「落上去的 disabled 真的阻断挂载」；
//   ③ **条目 fiber 生命周期**：dispose 该条目的 fiber，贡献撤回、服务不受牵连。
//
// 边界（诚实记账）：本件**不**证 Config 的「两脸跟随」——本包的 host 行只有 `fetch-fallback` 带 Config，而它
// 的闭包含 `fetch`，进不了任何 `tests/` 车道（`layering` 实测：forbidden runtime call: fetch）。
// 该面由 `checks/smoke/fetch-fallback.e2e` 承担。
//
// 负例留证 2026-11-30（实跑）：
//   ① 把 cordis.yml 里该行的 `name:` 改成 `…/method-library-tool-TYPO` → 用例①红
//      `工具 method_library_upsert 未经 Loader 装配（YAML → unwrapExports → apply 这条链断了）`（用例③同时红）；
//   ② 删掉该行的 `disabled: true` 后再跑用例② → 红 `被 disabled 的行仍挂载了贡献：…`。
// 两例还原后 3/3 全绿。
import { test, afterAll, onTestFinished } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import { Loader } from '../../vendor/dsh/vendor/loader/src/index.ts'
import { Include } from '../../vendor/dsh/vendor/include/src/index.ts'
import { SessionId } from '../../vendor/dsh/packages/core/session/src/index.ts'
import SystemPrompt from '../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime from '../../vendor/dsh/packages/core/tools/src/index.ts'
import * as ToolRegistryNative from '../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import PersistedSessionDataService from '../../vendor/dsh/packages/session/session-data-persisted/src/index.ts'
import { SessionProjectionRegistry } from '../../vendor/dsh/packages/session/session-projection/src/index.ts'
import * as MethodLibraryTool from '../../packages/deep-research-pack/src/method-library-tool.ts'
import * as ReviewReadinessTool from '../../packages/deep-research-pack/src/review-readiness-tool.ts'
import * as ResearchTools from '../../packages/deep-research-pack/src/research-tools.ts'
import * as EvidenceTool from '../../packages/deep-research-pack/src/evidence-tool.ts'

const TOOL_NAMES = ['method_library_upsert', 'method_library_set_default', 'method_library_remove']
const PROJECTION_KEY = 'method-library-operation'

/** 白名单 import 面：Loader 只许解析这些 specifier，顺带钉住"没被偷偷多拉了别的包"。 */
const MODULES = new Map<string, unknown>([
  ['@deepseek-ai/dsh-session-data-persisted', PersistedSessionDataService],
  ['@deepseek-ai/dsh-session-projection', SessionProjectionRegistry],
  ['@deepseek-ai/dsh-system-prompt', SystemPrompt],
  ['@deepseek-ai/dsh-tools', ToolRuntime],
  ['@deepseek-ai/dsh-tool-registry-native', ToolRegistryNative],
  ['dsh-deep-research-pack/method-library-tool', MethodLibraryTool],
  ['dsh-deep-research-pack/review-readiness-tool', ReviewReadinessTool],
  ['dsh-deep-research-pack/research-tools', ResearchTools],
  ['dsh-deep-research-pack/evidence-tool', EvidenceTool],
])

function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}

const dirs: string[] = []
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }) })

async function boot(entryLines: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'dr-loader-composition-'))
  dirs.push(dir)
  const configPath = join(dir, 'cordis.yml')
  // 0.3.0 依赖链：sessionData 提供者 → sessionProjections（注入 sessionData）→ systemPrompt（注入 sessionProjections）
  // → tools（注入 systemPrompt）→ native root（注入 tools）。
  const lines = [
    "- name: '@deepseek-ai/dsh-session-data-persisted'",
    "- name: '@deepseek-ai/dsh-session-projection'",
    "- name: '@deepseek-ai/dsh-system-prompt'",
    "- name: '@deepseek-ai/dsh-tools'",
    "- name: '@deepseek-ai/dsh-tool-registry-native'",
    ...entryLines,
    '',
  ]
  writeFileSync(configPath, lines.join('\n'))

  const ctx = new Context()
  ctx.baseUrl = pathToFileURL(dir).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  ctx.loader.internal = stubAs<NonNullable<typeof ctx.loader.internal>>({
    version: 'v2',
    async import(specifier: string) {
      if (!MODULES.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
      return MODULES.get(specifier)
    },
  })
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  for (const entry of ctx.loader.entries()) await entry.fiber?.await()
  return { ctx, entries: () => [...ctx.loader.entries()] }
}

async function isProjectionActive(ctx: Context, key: string): Promise<boolean> {
  // 0.3.0：host-only 单元不在 summaryKeys()，用 getProjections 的 meta 键集探注册活性。
  const data = await ctx.sessionData.create(SessionId(`loader-probe-${key}`))
  try {
    const snapshot = ctx.sessionProjections.getProjections(data)
    return Object.hasOwn(snapshot.meta, key)
  } finally {
    await data.close()
  }
}

const ENTRY = ['- id: method-library-tool', "  name: 'dsh-deep-research-pack/method-library-tool'"]

test('loader-composition ①：真 Loader 按 cordis.yml 装配后，3 工具 + 1 投影真的落到真注册表上', async () => {
  const { ctx } = await boot(ENTRY)
  onTestFinished(async () => { await ctx.fiber.dispose() })

  for (const toolName of TOOL_NAMES) {
    assert.equal(ctx.tools.get(toolName)?.name, toolName,
      `工具 ${toolName} 未经 Loader 装配（YAML → unwrapExports → apply 这条链断了）`)
  }
  assert.equal(await isProjectionActive(ctx, PROJECTION_KEY), true,
    `投影 ${PROJECTION_KEY} 未经 Loader 装配`)
})

test('loader-composition ②：`disabled: true` 真的阻断挂载（出厂面收窄的第一类语义）', async () => {
  const { ctx } = await boot(['- id: method-library-tool', "  name: 'dsh-deep-research-pack/method-library-tool'", '  disabled: true'])
  onTestFinished(async () => { await ctx.fiber.dispose() })

  const mounted = TOOL_NAMES.filter(toolName => ctx.tools.get(toolName) !== undefined)
  assert.deepEqual(mounted, [],
    `被 disabled 的行仍挂载了贡献：${mounted.join(', ')}——`
    + 'bundle-composition 只证 patch 落到树上，本用例证「落上去的 disabled 真的阻断挂载」；两条都绿才算收窄有效')
  assert.equal(await isProjectionActive(ctx, PROJECTION_KEY), false,
    '被 disabled 的行仍注册了投影')
  // 服务行不受影响：关掉一个插件不等于关掉它依赖的服务。
  assert.ok(ctx.tools, 'disabled 条目不得连带拆掉 ToolRuntime')
  assert.ok(ctx.get('sessionProjections'), 'disabled 条目不得连带拆掉 SessionProjectionRegistry')
})

test('loader-composition ③：条目 fiber 生命周期——dispose 该条目，贡献撤回且服务不受牵连', async () => {
  const { ctx, entries } = await boot(ENTRY)
  onTestFinished(async () => { await ctx.fiber.dispose() })

  for (const toolName of TOOL_NAMES) assert.ok(ctx.tools.get(toolName), `前置：${toolName} 应已挂载`)
  const target = entries().find(entry => entry.options?.id === 'method-library-tool')
  assert.ok(target?.fiber !== undefined, '未找到 cordis.yml 里声明的 method-library-tool 条目 fiber')

  await target.fiber.dispose()

  const leaked = TOOL_NAMES.filter(toolName => ctx.tools.get(toolName) !== undefined)
  assert.deepEqual(leaked, [], `dispose 条目 fiber 后仍有工具残留：${leaked.join(', ')}`)
  assert.equal(await isProjectionActive(ctx, PROJECTION_KEY), false,
    'dispose 条目 fiber 后投影仍处于活跃注册（refs > 0）')
  assert.ok(ctx.tools, 'dispose 条目 fiber 不得连带拆掉 ToolRuntime')
})

const LEAD_TOOL_NAMES = ['lead_method_library_save', 'lead_method_library_set_default', 'lead_method_library_remove']

test('loader-composition ④：真 Loader 解析 config.mode=lead 后只装 lead 窄工具、不装 UI 投影且 dispose 洁净', async () => {
  const { ctx, entries } = await boot([
    '- id: lead-method-library-tool',
    "  name: 'dsh-deep-research-pack/method-library-tool'",
    '  config:',
    '    mode: lead',
  ])
  onTestFinished(async () => { await ctx.fiber.dispose() })

  for (const toolName of LEAD_TOOL_NAMES) {
    assert.equal(ctx.tools.get(toolName)?.name, toolName, `Loader 未挂载 ${toolName}`)
  }
  for (const editorTool of TOOL_NAMES) {
    assert.equal(ctx.tools.get(editorTool), undefined, `config.mode=lead 不得泄露 ${editorTool}`)
  }
  assert.equal(await isProjectionActive(ctx, PROJECTION_KEY), false,
    'config.mode=lead 不得注册 Method Editor 投影')

  const target = entries().find(entry => entry.options?.id === 'lead-method-library-tool')
  assert.ok(target?.fiber !== undefined, '未找到 lead-method-library-tool 条目 fiber')
  await target.fiber.dispose()

  const leaked = LEAD_TOOL_NAMES.filter(toolName => ctx.tools.get(toolName) !== undefined)
  assert.deepEqual(leaked, [], `dispose 后仍残留 lead 工具：${leaked.join(', ')}`)
  assert.ok(ctx.tools, 'dispose 不得拆掉 ToolRuntime')
})

test('loader-composition ⑤：真 Loader 装配 review-readiness-tool 注册唯一工具且 dispose 洁净', async () => {
  const { ctx, entries } = await boot([
    '- id: review-readiness-tool',
    "  name: 'dsh-deep-research-pack/review-readiness-tool'",
  ])
  onTestFinished(async () => { await ctx.fiber.dispose() })

  assert.equal(ctx.tools.get('review_submit_readiness')?.name, 'review_submit_readiness', 'Loader 未挂载 review_submit_readiness')
  const target = entries().find(entry => entry.options?.id === 'review-readiness-tool')
  assert.ok(target?.fiber !== undefined, '未找到 review-readiness-tool 条目 fiber')
  await target.fiber.dispose()
  assert.equal(ctx.tools.get('review_submit_readiness'), undefined, 'dispose 后 review_submit_readiness 仍残留')
  assert.ok(ctx.tools, 'dispose 不得拆掉 ToolRuntime')
})

test('loader-composition ⑥：真 Loader 装配 research-tools 注册三枚 Lead 窄工具且 dispose 洁净', async () => {
  const { ctx, entries } = await boot([
    '- id: research-tools',
    "  name: 'dsh-deep-research-pack/research-tools'",
  ])
  onTestFinished(async () => { await ctx.fiber.dispose() })

  assert.equal(ctx.tools.get('review_record_verdicts')?.name, 'review_record_verdicts', 'Loader 未挂载 review_record_verdicts')
  assert.equal(ctx.tools.get('bundle_freeze_delivery')?.name, 'bundle_freeze_delivery', 'Loader 未挂载 bundle_freeze_delivery')
  assert.equal(ctx.tools.get('protocol_commit')?.name, 'protocol_commit', 'Loader 未挂载 protocol_commit')
  const target = entries().find(entry => entry.options?.id === 'research-tools')
  assert.ok(target?.fiber !== undefined, '未找到 research-tools 条目 fiber')
  await target.fiber.dispose()
  assert.equal(ctx.tools.get('review_record_verdicts'), undefined, 'dispose 后 review_record_verdicts 仍残留')
  assert.equal(ctx.tools.get('bundle_freeze_delivery'), undefined, 'dispose 后 bundle_freeze_delivery 仍残留')
  assert.equal(ctx.tools.get('protocol_commit'), undefined, 'dispose 后 protocol_commit 仍残留')
  assert.ok(ctx.tools, 'dispose 不得拆掉 ToolRuntime')
})

test('loader-composition ⑦：真 Loader 装配 evidence-tool 注册证据卡写入工具且 dispose 洁净', async () => {
  const { ctx, entries } = await boot([
    '- id: evidence-tool',
    "  name: 'dsh-deep-research-pack/evidence-tool'",
  ])
  onTestFinished(async () => { await ctx.fiber.dispose() })

  assert.equal(ctx.tools.get('evidence_write_card')?.name, 'evidence_write_card', 'Loader 未挂载 evidence_write_card')
  const target = entries().find(entry => entry.options?.id === 'evidence-tool')
  assert.ok(target?.fiber !== undefined, '未找到 evidence-tool 条目 fiber')
  await target.fiber.dispose()
  assert.equal(ctx.tools.get('evidence_write_card'), undefined, 'dispose 后 evidence_write_card 仍残留')
  assert.ok(ctx.tools, 'dispose 不得拆掉 ToolRuntime')
})
