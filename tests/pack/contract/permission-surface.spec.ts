// permission-surface.spec.ts — 产品权限面收窄守卫（keyless，纯 fs + YAML 解析）。
// 负例留证 2026-12-01：BUG-506——产品此前不声明 `permission` 行，bundle 层直接继承 vendor 出厂表
// 为什么存在（BUG-506）：出厂 profile 的 `permission` 行把 vendor 默认预设整表搬给终端用户，
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PACK } from '../preset-helpers.ts'
interface YamlSchema {
  extend(types: readonly unknown[]): YamlSchema
}
interface YamlModule {
  readonly DEFAULT_SCHEMA: YamlSchema
  readonly Type: new (
    tag: string,
    options: { readonly kind: 'scalar'; readonly construct: (data: unknown) => unknown },
  ) => unknown
  load(text: string, options?: { readonly schema?: unknown }): unknown
}
interface PatchRow {
  readonly id?: unknown
  readonly config?: Record<string, unknown>
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}
function isYamlModule(value: unknown): value is YamlModule {
  if (!isRecord(value) || !isRecord(value.DEFAULT_SCHEMA)) return false
  return typeof value.DEFAULT_SCHEMA.extend === 'function'
    && typeof value.Type === 'function'
    && typeof value.load === 'function'
}
const rawYaml: unknown = createRequire(join(PACK, '..', '..', 'vendor', 'dsh', 'package.json'))('js-yaml')
if (!isYamlModule(rawYaml)) throw new Error('js-yaml module shape mismatch')
const yaml: YamlModule = rawYaml
const SCHEMA = yaml.DEFAULT_SCHEMA.extend([
  new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (data: unknown) => data }),
])
function patchRows(): PatchRow[] {
  const loaded = yaml.load(readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8'), { schema: SCHEMA })
  if (!isUnknownArray(loaded)) return []
  const rows: PatchRow[] = []
  for (const item of loaded) {
    if (!isRecord(item)) continue
    rows.push({
      id: item.id,
      ...(isRecord(item.config) ? { config: item.config } : {}),
    })
  }
  return rows
}
function packYamlFiles() {
  const files = [
    join(PACK, 'cordis.patch.yml'),
    ...readdirSync(join(PACK, 'presets')).filter(f => f.endsWith('.yml')).map(f => join(PACK, 'presets', f)),
  ]
  try {
    files.push(...readdirSync(join(PACK, 'workers')).filter(f => f.endsWith('.yml')).map(f => join(PACK, 'workers', f)))
  } catch (error) {
    if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 'ENOENT') throw error
  }
  return files
}
test('① 产品必须自己声明 permission 面（BUG-506；不继承 vendor 默认整表）', () => {
  const row = patchRows().find(r => r.id === 'permission')
  assert.ok(row !== undefined, 'cordis.patch.yml 缺 `- id: permission` replace 行——产品在继承 vendor 默认权限表')
  assert.equal(typeof row.config, 'object', '`permission` 行必须是带 config 的 replace 行（只写 id 等于没声明）')
})
test('② presets 不得含 danger-full-access，且任何预设不得 approval: never', () => {
  const row = patchRows().find(r => r.id === 'permission')
  assert.ok(row !== undefined, '缺 `permission` 行（见用例①）')
  const presets = isRecord(row.config?.presets) ? row.config.presets : {}
  assert.ok(Object.keys(presets).length > 0, '`permission.presets` 不得为空')
  assert.equal('danger-full-access' in presets, false, '产品权限表不得提供 danger-full-access 预设（免审批全权）')
  for (const [name, spec] of Object.entries(presets)) {
    const approval = isRecord(spec) ? spec.approval : undefined
    assert.notEqual(approval, 'never', `预设 ${name} 写死 approval: never——任何全权/免审批组合都不得进入产品面`)
  }
})
test('③ defaultPreset 钉在 workspace-write（新会话缺省围栏）', () => {
  const row = patchRows().find(r => r.id === 'permission')
  assert.equal(row?.config?.defaultPreset, 'workspace-write', '`permission.defaultPreset` 必须是 workspace-write')
})
test('④ 类级：pack 全部 YAML 的**取值**零处 danger-full-access（注释不计）', () => {
  const offenders = packYamlFiles().filter(file => readFileSync(file, 'utf8')
    .split('\n')
    .filter(line => !line.trim().startsWith('#'))
    .join('\n')
    .includes('danger-full-access'))
  assert.deepEqual(offenders.map(f => f.slice(PACK.length + 1)), [], '这些 pack YAML 里出现了 danger-full-access——产品面不允许全权沙箱')
})
// 负例留证 2026-12-07：BUG-687——cordis.patch.yml 的 permission.config.presets 曾保留 read-only，
test('⑤ BUG-687：产品权限表不得暴露 read-only（防 /permission read-only 穿透 ui-permission 护栏瘫痪研究写盘）', () => {
  const row = patchRows().find(r => r.id === 'permission')
  assert.ok(row !== undefined, '缺 `permission` 行（见用例①）')
  const presets = isRecord(row.config?.presets) ? row.config.presets : {}
  assert.equal('read-only' in presets, false, 'BUG-687：产品权限表不得保留 read-only——/permission read-only 会直接瘫痪 drt_<slug>/ 写盘')
  assert.deepEqual(Object.keys(presets), ['workspace-write'], 'BUG-687：产品唯一允许的权限预设必须收窄为 workspace-write')
})
