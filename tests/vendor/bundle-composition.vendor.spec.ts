// bundle-composition — 组合层断言：我们 bundle 里每一条 `- id:` override 都必须真的命中一行。
//
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { applyEntryPatches, parseEntryYaml } from '../../vendor/dsh/vendor/include/src/index.ts'
import type { EntryOptions } from '../../vendor/dsh/vendor/loader/src/index.ts'
import { resolveProfiles } from '../../vendor/dsh/packages/llm/llm-pi-ai/src/config.ts'
import { resolveRetryPolicy } from '../../vendor/dsh/packages/llm/llm/src/retry-policy.ts'
import { isBrowserBundleFormatFalsePositive } from '../../vendor/dsh/scripts/publint-browser-format.ts'
import { buildPiAiJudgeOverlay } from '../../checks/lib/probes/judge-calibration.ts'
import { isBrowserBundleFormatFalsePositive as localBrowserBundleFilter } from '../../checks/lib/repo/publish-manifest.ts'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const yaml = { load: (text: string): unknown => parseEntryYaml(text) }
const SURFACE_HIDDEN = [
  'ui-trajectory',
  'ui-sidebar-terminal',
  'ui-schedule',
  'entry-customization',
  'ui-plugin-manager',
  'ui-sidebar',
  'ui-agent-preset',
  'ui-goal',
  'ui-settings-web-search',
  'ui-permission',
  'ui-skill',
  'ui-plan',
  'ui-cordis',
  'ui-jobs',
  'ui-workflow-run',
  'session-log-download',
  'command-feedback',
  'ui-message-feedback',
  'ui-open-in-app',
  'ui-settings-shell',
  'ui-settings-agent-loop',
  'ui-settings-subagent',
  'ui-shortcuts',
  'ui-settings-session-log',
  'skill-office',
  // BUG-690：0.2.2 官方品牌插件会向 conversation.hero.frame 注入 PixelWhale 覆盖 Orca 深度研究空白首页；本包已独立接管全部品牌槽位。
  'ui-brand-official',
]
const SURFACE_REQUIRED = [
  'ui-chat',
  'ui-conversation',
  'ui-sidebar-right',
  'ui-sidebar-files',
  'agent-team',
  'tool-agent-team',
  'ui-agent-team',
  'office-kit',
]
type PatchList = NonNullable<Parameters<typeof applyEntryPatches>[1]>
function loadPatchList(rel: string): PatchList {
  const doc = yaml.load(readFileSync(join(ROOT, rel), 'utf8'))
  assert.ok(Array.isArray(doc), `${rel}: 顶层不是 patch 列表（Loader 方言要求列表）`)
  return doc as PatchList
}
interface ComposedEntry {
  readonly id?: string
  readonly disabled?: boolean | null
  readonly config?: Readonly<Record<string, unknown>>
}
interface PackPackageJson {
  readonly dsh?: {
    readonly bundle?: { readonly patch?: string | readonly string[] }
    readonly plugins?: string | readonly string[]
  }
}
function composeLayers(): { tree: EntryOptions[]; skipped: string[] } {
  const pkg = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as PackPackageJson
  const packPatches = pkg.dsh?.bundle?.patch ?? pkg.dsh?.plugins
  assert.ok(packPatches !== undefined, 'pack 的 dsh.bundle.patch 未声明')
  const patchList = typeof packPatches === 'string' ? [packPatches] : packPatches
  const layers = [
    ['vendor/dsh/packages/bundle/base/cordis.patch.yml'],
    ['vendor/dsh/packages/bundle/web-app/cordis.patch.yml'],
    ['vendor/dsh/packages/bundle/web-app/cua.patch.yml'],
    patchList.map(rel => `packages/deep-research-pack/${rel.replace(/^\.\//, '')}`),
  ]
  const skipped: string[] = []
  const warn = (message: string, ...rest: unknown[]) => { skipped.push([message, ...rest].join(' ')) }
  let tree: EntryOptions[] = []
  for (const files of layers) {
    for (const rel of files) tree = applyEntryPatches(tree, loadPatchList(rel), warn).data
  }
  return { tree, skipped }
}
test('① 零跳过：bundle 的每一条 - id: override 都命中了组合树里的行', () => {
  const { skipped } = composeLayers()
  assert.deepEqual(
    skipped, [],
    '有 patch 落空（Loader 警告后静默跳过）：上游改了 row id 或删了行——关闭/覆盖行已失效，'
    + '产品面会悄悄长回出厂形态。修法：按 vendor 现行 id 改 packages/deep-research-pack/cordis.patch.yml，'
    + '或确认该面已不需要后删掉那条 patch。',
  )
})
// 负例留证 2026-12-07：BUG-690——0.2.2 web-app 新增 ui-brand-official 注入 PixelWhale 覆盖 Orca 空白首页；
test('② 出厂面契约（含 BUG-690）：该藏的出厂入口 disabled，该留的出厂面仍在且未 disabled', () => {
  const { tree } = composeLayers()
  const composed = tree as ComposedEntry[]
  const row = (id: string) => composed.find(entry => entry.id === id)
  const notHidden = SURFACE_HIDDEN.filter(id => row(id)?.disabled !== true)
  assert.deepEqual(
    notHidden, [],
    `这些出厂入口没有被真关闭（行缺席或 disabled !== true）：${notHidden.join(', ')}——`
    + '产品面收窄失效；CSS 隐藏或改名不算关闭，Loader 的 disabled 才是第一类语义。',
  )
  const missing = SURFACE_REQUIRED.filter(id => row(id) === undefined)
  assert.deepEqual(missing, [], `这些出厂面在组合树里缺席：${missing.join(', ')}——上游删行或层序变了`)
  const wronglyOff = SURFACE_REQUIRED.filter(id => row(id)?.disabled === true)
  assert.deepEqual(wronglyOff, [], `这些出厂面被关掉了：${wronglyOff.join(', ')}——收窄收过头，研究界面被掏空`)
  const chatRow = row('ui-chat')
  assert.equal(chatRow?.config?.transcriptView, 'compact', 'ui-chat 须声明 transcriptView: compact')
  assert.equal(chatRow?.config?.performanceUsage, 'compact', 'ui-chat 须声明 performanceUsage: compact')
  assert.equal(row('shortcuts')?.disabled ?? false, false, '底层 shortcuts 服务必须保持启用')
  const permRow = row('permission')
  assert.equal(permRow?.disabled ?? false, false, 'Host permission 服务必须保持启用')
  assert.equal(permRow?.config?.defaultPreset, 'workspace-write', 'Host permission 默认档必须钉死 workspace-write')
  const webRow = row('web')
  assert.equal(webRow?.disabled ?? false, false, 'Host web 服务必须保持启用')
  assert.equal(webRow?.config?.fetchProvider, 'deepseek-fallback-fetch', 'Host web 抓取回退必须保持 D31 deepseek-fallback-fetch')
  const fsObsRow = row('fs-observation-policy')
  assert.ok(fsObsRow !== undefined, 'fs-observation-policy 行必须在组合树里')
  assert.equal(fsObsRow.disabled, false, '0.2.2 须在 cordis.patch.yml 显式启用 fs-observation-policy（disabled: false）')
  const cuaRow = row('ui-cua')
  assert.ok(cuaRow !== undefined, 'ui-cua 行必须由 web-app cua.patch.yml 提供（composeLayers 需含 cua.patch.yml）')
  if (process.platform === 'darwin' || process.platform === 'win32') {
    assert.notEqual(cuaRow.disabled, true, 'ui-cua 不得 disabled——应走 enabled:false 保留插件与设置面')
  }
  assert.equal(cuaRow.config?.enabled, false, 'ui-cua 必须显式 enabled:false——rc.4 默认 true 会漏 CUA 工具/技能进研究 preset')
  const leadPreset = row('preset-lead')
  assert.ok(leadPreset !== undefined && leadPreset.disabled !== true, 'Host preset-lead 必须保持启用')
  const leadRaw = readFileSync(join(PACK, 'presets', 'lead.patch.yml'), 'utf8')
  assert.match(leadRaw, /@deepseek-ai\/dsh-tool-goal/, 'Lead 必须保留 Host tool-goal 以驱动长程自主续轮')
  assert.match(leadRaw, /@deepseek-ai\/dsh-skill-filesystem|@deepseek-ai\/dsh-tool-skill/, 'Lead 必须保留 Host skill 能力')
})
test('③ 异源评委路由（@deepseek-ai/dsh-llm-pi-ai）：叠加后零跳过且通过 llm-pi-ai 真实 resolveProfiles 校验', () => {
  const { tree } = composeLayers()
  const overlayYml = buildPiAiJudgeOverlay({
    provider: 'openrouter',
    model: 'anthropic/claude-sonnet-4.5',
    apiKeyEnv: 'OPENROUTER_API_KEY',
  })
  const parsedOverlay = yaml.load(overlayYml)
  assert.ok(Array.isArray(parsedOverlay))
  const skipped: string[] = []
  const composed = applyEntryPatches(
    tree,
    parsedOverlay as PatchList,
    (msg: string, ...rest: unknown[]) => { skipped.push([msg, ...rest].join(' ')) },
  ).data as ComposedEntry[]
  assert.deepEqual(skipped, [], `pi-ai judge overlay 不得有任何落空 patch：${skipped.join('; ')}`)
  const piAiRow = composed.find(e => e.id === 'llm-pi-ai')
  const defaultModelRow = composed.find(e => e.id === 'agent-default-model')
  assert.equal(defaultModelRow?.config?.provider, 'openrouter')
  assert.equal(defaultModelRow?.config?.model, 'anthropic/claude-sonnet-4.5')
  const resolved = resolveProfiles(piAiRow?.config?.providers as Parameters<typeof resolveProfiles>[0], 'strict')
  const openrouter = resolved.get('openrouter')
  assert.ok(openrouter, 'openrouter provider 必须通过 dsh-llm-pi-ai resolveProfiles strict 校验')
  assert.equal(openrouter.apiKeyEnv, 'OPENROUTER_API_KEY')
  assert.ok(openrouter.piProvider?.getModels()?.some(m => m.id === 'anthropic/claude-sonnet-4.5'))
  const badOverlay = yaml.load(buildPiAiJudgeOverlay({
    provider: 'acme-unregistered-judge',
    model: 'missing-model',
    apiKeyEnv: 'OPENROUTER_API_KEY',
  }))
  assert.ok(Array.isArray(badOverlay))
  const badTree = applyEntryPatches(tree, badOverlay as PatchList, () => {}).data as ComposedEntry[]
  const badRow = badTree.find(e => e.id === 'llm-pi-ai')
  assert.throws(() => resolveProfiles(badRow?.config?.providers as Parameters<typeof resolveProfiles>[0], 'strict'), /api|baseURL|catalog|protocol/i)
})
test('④ 上游补偿退出契约（vendor 升级复核）：三处运行时补偿的宿主条件仍在位', () => {
  const shortcutsTypes = readFileSync(join(ROOT, 'vendor/dsh/packages/client/shortcuts/src/client/types.ts'), 'utf8')
  const uiWsShortcuts = readFileSync(join(ROOT, 'vendor/dsh/packages/client/ui-workspace/src/client/shortcuts.ts'), 'utf8')
  assert.match(shortcutsTypes, /register\(command:\s*ShortcutCommand\):\s*\(\)\s*=>\s*void/)
  assert.doesNotMatch(shortcutsTypes, /\b(?:unregister|replaceCommand|removeCommand)\s*\(/)
  assert.match(uiWsShortcuts, /register\('session\.new'[\s\S]*startSession/)
  const convApply = readFileSync(join(ROOT, 'vendor/dsh/packages/client/ui-conversation/src/client/apply.ts'), 'utf8')
  const emptyHero = readFileSync(join(ROOT, 'vendor/dsh/packages/client/ui-conversation/src/client/skeleton/EmptyHero.tsx'), 'utf8')
  assert.match(convApply, /'conversation\.hero\.brand\.mark'/)
  assert.match(convApply, /'conversation\.hero\.options'/)
  assert.doesNotMatch(convApply, /'conversation\.hero\.brand\.(?:name|headline)'/)
  assert.match(emptyHero, /renderSlot\('conversation\.hero\.brand\.mark'/)
  const projSrc = readFileSync(join(ROOT, 'vendor/dsh/packages/session/session-projection/src/index.ts'), 'utf8')
  assert.match(projSrc, /\bgetProjectionsFromCache\s*\(/, 'sessionProjections.getProjectionsFromCache 缺席——冷会话标题补偿的零 I/O 读面失效')
  const dataSrc = readFileSync(join(ROOT, 'vendor/dsh/packages/session/session-data-persisted/src/index.ts'), 'utf8')
  assert.match(dataSrc, /\bgetStatesFromCache\s*\(/, 'sessionData.getStatesFromCache 缺席——投影缓存行解码面失效')
  const settingsIdx = readFileSync(join(ROOT, 'vendor/dsh/packages/client/ui-settings-general/src/client/index.ts'), 'utf8')
  assert.match(settingsIdx, /name:\s*'settings\.action'[\s\S]*?id:\s*'open-document'/)
  assert.match(settingsIdx, /name:\s*'settings\.general\.group\.display\.item'[\s\S]*?id:\s*'developer-tools'/)
  // 5) ui-conversation InputBar 的 ContextMeter 结构锚点（BUG-689 语言无关隐身契约：零文案硬编码，覆盖 0.2.2 全部 8 种语言）
  const inputBarSrc = readFileSync(join(ROOT, 'vendor/dsh/packages/client/ui-conversation/src/client/skeleton/InputBar.tsx'), 'utf8')
  const contextMeterSrc = readFileSync(join(ROOT, 'vendor/dsh/packages/client/ui-conversation/src/client/skeleton/ContextMeter.tsx'), 'utf8')
  assert.match(inputBarSrc, /data-composer-dock[\s\S]*?<ContextMeter\b/, 'vendor InputBar.tsx 须在 data-composer-dock 内直接渲染 ContextMeter')
  assert.match(contextMeterSrc, /<span\b[\s\S]*?aria-haspopup="dialog"/, 'vendor ContextMeter.tsx 须以 span 包裹 button[aria-haspopup="dialog"]')
  const stylesSrc = readFileSync(join(PACK, 'src', 'client', 'contract', 'styles.ts'), 'utf8')
  assert.match(stylesSrc, /\[data-composer-dock\]\s*>\s*span:has\(>\s*button\[aria-haspopup="dialog"\]\)/, 'styles.ts 须以语言无关结构锚点隐藏 ContextMeter')
})
function unwrapPatchRows(doc: unknown[]): unknown[] {
  return doc.flatMap((e) => {
    const rec = e as Record<string, unknown> | null | undefined
    return Array.isArray(rec?.insert) ? (rec.insert as unknown[]) : [e]
  })
}
function findPlaneIsolationLeaks(
  rootDoc: unknown[],
  presetDocs: ReadonlyArray<{ rel: string; doc: unknown[] }>,
  documentedBridges: ReadonlySet<string>,
) {
  const rootIds = new Set(
    unwrapPatchRows(rootDoc)
      .map(e => (e as Record<string, unknown> | null | undefined)?.id)
      .filter((id): id is string => typeof id === 'string'),
  )
  let inspectedCount = 0
  const bridgeHits: string[] = []
  const leaks: string[] = []
  for (const { rel, doc } of presetDocs) {
    for (const presetEntry of unwrapPatchRows(doc)) {
      const entryCfg: unknown = typeof presetEntry === 'object' && presetEntry !== null ? Reflect.get(presetEntry, 'config') : undefined
      const innerPlugins: unknown = typeof entryCfg === 'object' && entryCfg !== null ? Reflect.get(entryCfg, 'plugins') : undefined
      if (!Array.isArray(innerPlugins)) continue
      for (const row of innerPlugins) {
        const rawRowId: unknown = typeof row === 'object' && row !== null ? Reflect.get(row, 'id') : undefined
        if (typeof rawRowId !== 'string') continue
        inspectedCount += 1
        if (rootIds.has(rawRowId)) {
          const rawEntryId: unknown = typeof presetEntry === 'object' && presetEntry !== null ? Reflect.get(presetEntry, 'id') : undefined
          const entryId = typeof rawEntryId === 'string' ? rawEntryId : '?'
          const hit = `${rel}::${entryId} -> ${rawRowId}`
          if (documentedBridges.has(rawRowId)) bridgeHits.push(hit)
          else leaks.push(hit)
        }
      }
    }
  }
  return { rootIds, inspectedCount, bridgeHits, leaks }
}
// 负例留证 2026-12-07：
//   - 红配方 ②：曾把 host 平面 tool-present 当 bridge 放行；BUG-860 后零 bridge——根 bundle 若重新 insert
test('⑤ !!js 表达式可编译 + Host 根包与 Preset 内部 row.id 平面隔离（零 bridge，BUG-860）', () => {
  const yamlFiles = [
    'cordis.patch.yml',
    ...readdirSync(join(PACK, 'presets')).filter(f => f.endsWith('.patch.yml')).map(f => `presets/${f}`),
    ...readdirSync(join(PACK, 'workers')).filter(f => f.endsWith('.patch.yml')).map(f => `workers/${f}`),
  ]
  let compiledCount = 0
  for (const rel of yamlFiles) {
    const raw = readFileSync(join(PACK, rel), 'utf8')
    for (const match of raw.matchAll(/!!\s*js\s+([^\n]+)/g)) {
      const captured = match[1]
      assert.ok(captured !== undefined)
      const expr = captured.trim()
      assert.doesNotThrow(() => new Script(`(${expr})`), `${rel} !!js 表达式语法非法：${expr}`)
      compiledCount += 1
    }
  }
  assert.ok(compiledCount >= 7, `应至少编译检验 7 条 !!js 动态路径表达式（实际 ${compiledCount}）`)
  const rootDoc = loadPatchList('packages/deep-research-pack/cordis.patch.yml')
  const presetDocs = yamlFiles
    .filter(f => f !== 'cordis.patch.yml')
    .map(rel => ({ rel, doc: loadPatchList(`packages/deep-research-pack/${rel}`) }))
  const documentedBridges = new Set<string>()
  const { rootIds, inspectedCount, bridgeHits, leaks } = findPlaneIsolationLeaks(rootDoc, presetDocs, documentedBridges)
  assert.ok(rootIds.size >= 40, `解包后宿主 row.id 应 >=40（实际 ${rootIds.size}）`)
  assert.ok(rootIds.has('research-guards'), '解包后 rootIds 必须包含 insert 行 research-guards')
  assert.ok(!rootIds.has('tool-present'), 'BUG-860：host 根 bundle 不得 insert tool-present（会泄漏给非 Lead）')
  assert.ok(inspectedCount >= 50, `解包后 preset/worker 内部行采样应 >=50（实际 ${inspectedCount}）`)
  assert.deepEqual(bridgeHits, [], `BUG-860：零 bridge，不得再放行 host/preset 同名混叠：${bridgeHits.join(', ')}`)
  assert.deepEqual(leaks, [], `Host 根 bundle 与 Preset 内部 row.id 发生非桥接混叠：${leaks.join(', ')}`)
  const poisonedPresetDocs = [
    {
      rel: 'presets/scout.patch.yml',
      doc: [{ insert: [{ id: 'preset-scout', config: { plugins: [{ id: 'research-guards' }] } }] }],
    },
  ]
  const poisoned = findPlaneIsolationLeaks(rootDoc, poisonedPresetDocs, documentedBridges)
  assert.deepEqual(poisoned.leaks, ['presets/scout.patch.yml::preset-scout -> research-guards'])
  const rootWithPresent = [...rootDoc, { insert: [{ id: 'tool-present', name: '@deepseek-ai/dsh-tool-present' }] }]
  const regressed = findPlaneIsolationLeaks(rootWithPresent, presetDocs, documentedBridges)
  assert.ok(regressed.leaks.includes('presets/lead.patch.yml::preset-lead -> tool-present'))
})
test('⑥ isBrowserBundleFormatFalsePositive 过滤边界与 upstream vendor/dsh/scripts/publint-browser-format 逐案同构', () => {
  const matrix = [
    { code: 'FILE_INVALID_FORMAT', path: ['exports', './client', 'default'], args: { actualFilePath: './lib/client.js' }, type: 'warning' },
    { code: 'FILE_INVALID_FORMAT', path: ['exports', './worker'], args: {}, type: 'warning' },
    { code: 'FILE_INVALID_FORMAT', path: ['exports', '.', 'default'], args: { actualFilePath: './lib/index.js' }, type: 'warning' },
    { code: 'EXPORTS_MISSING_ROOT_ENTRYPOINT', path: ['exports'], args: {}, type: 'error' },
    { code: 'FILE_DOES_NOT_EXIST', path: ['exports', './client', 'default'], args: { actualFilePath: './lib/missing.js' }, type: 'error' },
  ]
  for (const msg of matrix) {
    assert.equal(
      localBrowserBundleFilter(msg as Parameters<typeof localBrowserBundleFilter>[0]),
      isBrowserBundleFormatFalsePositive(msg as Parameters<typeof isBrowserBundleFormatFalsePositive>[0]),
      JSON.stringify(msg),
    )
  }
})
// 负例留证 2026-12-16：BUG-832——把 packages/deep-research-pack/cordis.patch.yml 的 retryableCodes 删掉 INVALID_TOOL_ARGUMENTS → 本用例（及 H3a）红；还原 → 绿。
test('⑦ BUG-832：llm-deepseek retryPolicy.retryableCodes ⊇ vendor 默认集且保留 MALFORMED_RESPONSE', () => {
  const { tree } = composeLayers()
  const row = tree.find(entry => entry.id === 'llm-deepseek')
  const rowConfig: unknown = row?.config
  const retryPolicy: unknown = typeof rowConfig === 'object' && rowConfig !== null ? Reflect.get(rowConfig, 'retryPolicy') : undefined
  assert.ok(retryPolicy !== undefined, '组合树里 llm-deepseek 应有 retryPolicy 配置')
  const resolved = resolveRetryPolicy(retryPolicy as Parameters<typeof resolveRetryPolicy>[0], 'llm-deepseek.retryPolicy')
  const defaults = resolveRetryPolicy({ mode: 'normal' }, 'default.retryPolicy')
  assert.equal(resolved.mode, 'normal')
  assert.equal(defaults.mode, 'normal')
  for (const code of defaults.retryableCodes) {
    assert.ok(
      resolved.retryableCodes.includes(code),
      `pack retryPolicy.retryableCodes 漏掉 vendor 0.3.0 默认码 ${code}（actual=${JSON.stringify(resolved.retryableCodes)}）`,
    )
  }
  assert.ok(resolved.retryableCodes.includes('MALFORMED_RESPONSE'), 'BUG-022 缓解码 MALFORMED_RESPONSE 不得丢失')
})
// 负例留证 2026-12-21（Phase 0 壳核分离）：向 core.patch.yml 混入 ui-sidebar: disabled、
test('⑧ Phase 0 core.patch.yml：叠加于 base + sdk-app + sdk-preset 零落空警告、零 UI 壳接管、禁 skill-office', () => {
  const sdkLayers = [
    'vendor/dsh/packages/bundle/base/cordis.patch.yml',
    'vendor/dsh/packages/bundle/sdk-app/cordis.patch.yml',
    'vendor/dsh/packages/bundle/sdk-preset/cordis.patch.yml',
    'packages/deep-research-pack/core.patch.yml',
  ]
  const coreWarnings: string[] = []
  let tree: EntryOptions[] = []
  for (const rel of sdkLayers) {
    const patches = loadPatchList(rel)
    const warnings: string[] = []
    const warn = (message: string, ...rest: unknown[]) => { warnings.push([message, ...rest].join(' ')) }
    tree = applyEntryPatches(tree, patches, warn).data
    if (rel === 'packages/deep-research-pack/core.patch.yml') {
      coreWarnings.push(...warnings)
    }
  }
  assert.deepEqual(coreWarnings, [], `core.patch.yml 在 sdk-preset 上存在落空/无效 patch 警告：${coreWarnings.join('；')}`)
  const coreRaw = loadPatchList('packages/deep-research-pack/core.patch.yml') as Array<{
    id?: string
    disabled?: boolean
    insert?: Array<{ id?: string }>
  }>
  const coreTouchedIds = new Set<string>()
  const coreInsertedIds = new Set<string>()
  for (const op of coreRaw) {
    if (typeof op.id === 'string') coreTouchedIds.add(op.id)
    if (Array.isArray(op.insert)) {
      for (const row of op.insert) {
        if (typeof row?.id === 'string') coreInsertedIds.add(row.id)
      }
    }
  }
  for (const forbidden of ['ui-sidebar', 'ui-trajectory', 'ui-agent-preset', 'ui-brand-official', 'agent-preset-registry', 'web', 'permission']) {
    assert.equal(coreTouchedIds.has(forbidden), false, `core.patch.yml 不得触碰产品壳/全局共享行 ${forbidden}`)
  }
  assert.equal(coreInsertedIds.has('research-startup'), false, 'core.patch.yml 不得插入 research-startup（依赖 web-app sessionController）')
  for (const required of ['research-fetch-fallback', 'research-content', 'research-defaults', 'research-client', 'research-guards']) {
    assert.equal(coreInsertedIds.has(required), true, `core.patch.yml 缺无头内核必选行 ${required}`)
  }
  const skillOffice = tree.find(entry => entry.id === 'skill-office')
  assert.equal(skillOffice?.disabled, true, 'core.patch.yml 必须禁用 skill-office 防全局技能穿透 preset')
  const fsObs = tree.find(entry => entry.id === 'fs-observation-policy')
  assert.equal(fsObs?.disabled, false, 'core.patch.yml 必须开启 fs-observation-policy')
})
