// permission-surface.spec.ts — 产品权限面收窄守卫（keyless，纯 fs + YAML 解析）。
// 负例留证 2026-12-01：BUG-506——产品此前不声明 `permission` 行，bundle 层直接继承 vendor 出厂表
// （含 `danger-full-access` + `approval: never`）；模型侧 `write`/`edit` 还可请求 `sandbox_permissions` 升级。
// 红配方：删 `cordis.patch.yml` 的 permission 行 → ① 红；把 `danger-full-access` 加回 presets → ② 红。
//
// 为什么存在（BUG-506）：出厂 profile 的 `permission` 行把 vendor 默认预设整表搬给终端用户，
// 其中 `danger-full-access`（sandbox=danger-full-access、approval=never）是一条**一键免审批
// 全权**通道——研究产品的一切产物都住在 run 工作区（D17），全权访问没有合法用途，却在
// `/permission` 菜单与 `ui-permission` 里与安全预设并列，用户一次误点即失去围栏。
// 本 spec 把「产品不提供免审批全权预设」钉成机械判据：
//   ① cordis.patch.yml 必须有一条 `permission` replace 行（产品必须自己声明权限面，
//      不继承 vendor 默认整表）；
//   ② 该行的 presets 里不得出现 `danger-full-access`，且任何预设不得写 `approval: never`；
//   ③ defaultPreset 必须钉在 `workspace-write`（新会话的缺省围栏）；
//   ④ 类级面：pack 全部 YAML（presets/ workers/ cordis.patch.yml）零处 `danger-full-access`
//      ——防止它从别的行（如某个 worker 的 env/approval 配置）重新漏回来。
//
// 不证明：运行期用户能否通过环境变量 `DSH_PERMISSION_MODE=danger-full-access` 显式越权
//（那是部署方显式选择，不属产品默认面）；也不证明 vendor `write`/`edit` 的升级字段不存在
//（字段由 vendor 广告，拦它的是 Host 守卫，见 tests/pack/guards/guards-access-and-paths.spec.ts ⑤）。
//
// 红配方（本文件先写、修复前实跑）：删掉 cordis.patch.yml 的 `permission` 行 → ①红；
//   把 `danger-full-access` 放回 presets → ②红；把 defaultPreset 改成 `read-only` → ③红；
//   往任一 worker patch 注入 `danger-full-access` → ④红。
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
// DSH patch 用 `!!js` 表达式；本 spec 只读结构，不求值。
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
  // 注释里可以写这个模式名（解释「为什么删掉它」是正当的），判据只看真正的 YAML 取值行。
  const offenders = packYamlFiles().filter(file => readFileSync(file, 'utf8')
    .split('\n')
    .filter(line => !line.trim().startsWith('#'))
    .join('\n')
    .includes('danger-full-access'))
  assert.deepEqual(offenders.map(f => f.slice(PACK.length + 1)), [], '这些 pack YAML 里出现了 danger-full-access——产品面不允许全权沙箱')
})

// 负例留证 2026-12-07：BUG-687——cordis.patch.yml 的 permission.config.presets 曾保留 read-only，
// 用户经 `/permission read-only` 可穿透被禁用的 ui-permission 瘫痪 drt_<slug>/ 写盘；
// 红配方：把 read-only 放回 cordis.patch.yml permission.config.presets → ⑤ 红。
test('⑤ BUG-687：产品权限表不得暴露 read-only（防 /permission read-only 穿透 ui-permission 护栏瘫痪研究写盘）', () => {
  const row = patchRows().find(r => r.id === 'permission')
  assert.ok(row !== undefined, '缺 `permission` 行（见用例①）')
  const presets = isRecord(row.config?.presets) ? row.config.presets : {}
  assert.equal('read-only' in presets, false, 'BUG-687：产品权限表不得保留 read-only——/permission read-only 会直接瘫痪 drt_<slug>/ 写盘')
  assert.deepEqual(Object.keys(presets), ['workspace-write'], 'BUG-687：产品唯一允许的权限预设必须收窄为 workspace-write')
})
