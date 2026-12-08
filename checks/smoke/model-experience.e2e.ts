#!/usr/bin/env node
// Keyless real-Loader Model Experience smoke: price the Lead/Scout first request.
//
// 前置：vendor 树 native system 产物（同 method-library-tool.e2e；vendor-build ⑨ 提供，
// nightly deploy job 经缓存 v2 携带，CI 已在跑）。
// 捕获真实组装的首请求（persona + 手册 runtime context + skill 目录 + 工具 schema），
// 用 DSH fixed-density estimator 计价；绝对总数含时钟注入运行期变量，稳定面 = 工具 schema
// 与手册占比。README Model Experience 的数字以本冒烟为生成命令，不写死易漂的绝对总数。
import assert from 'node:assert/strict'
import { mkdir, lstat, symlink } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'
import { presetRoles } from '../lib/shared/roles.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const DRIVER = join(ROOT, 'tests/fixtures/model-experience/driver.ts')
const PATCH = join(ROOT, 'tests/fixtures/model-experience/cordis.patch.yml')
const packDirectory = resolve(ROOT, 'packages/deep-research-pack')

/** 逐角色计价（driver 末行 JSON 的单条；缺失/类型漂移 = 本冒烟 red）。 */
interface RolePricing {
  role: string
  total: number
  toolTokens: number
  toolNames: readonly string[]
}

/** driver 末行 JSON 的断言面（首请求计价 + manual 占比）。 */
interface ModelExperienceResult {
  type: string
  roles: readonly RolePricing[]
  manualTokens: number
  manualShareOfLeadMessages: number
}

/** 单条角色计价守卫（子进程 stdout 不可信：逐字段判类型）。 */
function isRolePricing(value: unknown): value is RolePricing {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const role: unknown = Reflect.get(value, 'role')
  const total: unknown = Reflect.get(value, 'total')
  const toolTokens: unknown = Reflect.get(value, 'toolTokens')
  const toolNames: unknown = Reflect.get(value, 'toolNames')
  if (typeof role !== 'string' || typeof total !== 'number' || typeof toolTokens !== 'number') return false
  if (!Array.isArray(toolNames)) return false
  const names: readonly unknown[] = toolNames
  return names.every(name => typeof name === 'string')
}

/** 末行结果守卫（顶层形状 + 每个角色条目）。 */
function isModelExperienceResult(value: unknown): value is ModelExperienceResult {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const type: unknown = Reflect.get(value, 'type')
  const roles: unknown = Reflect.get(value, 'roles')
  const manualTokens: unknown = Reflect.get(value, 'manualTokens')
  const manualShare: unknown = Reflect.get(value, 'manualShareOfLeadMessages')
  if (typeof type !== 'string' || !Array.isArray(roles)) return false
  if (typeof manualTokens !== 'number' || !Number.isFinite(manualTokens)) return false
  if (typeof manualShare !== 'number' || !Number.isFinite(manualShare)) return false
  const rows: readonly unknown[] = roles
  return rows.every(entry => isRolePricing(entry))
}
const { stdout, stderr } = await runLoaderSmoke({
  label: 'model-experience',
  tempDirPrefix: 'model-experience.e2e-',
  binScript: DRIVER,
  libBinScript: DRIVER,
  configPath: PATCH,
  binArgs: [PATCH],
  mode: 'src',
  sourceImport: 'tsx/esm',
  tsconfigPath: join(ROOT, 'tsconfig.json'),
  processTimeoutMs: 90_000,
  prepare: async (cwd) => {
    const profileModules = join(cwd, '.dsh', 'profiles', 'headless', 'node_modules')
    const linkPath = join(profileModules, 'dsh-deep-research-pack')
    await mkdir(profileModules, { recursive: true })
    try {
      await lstat(linkPath)
      throw new Error(`unexpected package link already exists in isolated profile: ${linkPath}`)
    } catch (cause) {
      if (cause instanceof Error && 'code' in cause && cause.code !== 'ENOENT') throw cause
      if (cause instanceof Error && !('code' in cause)) throw cause
    }
    await symlink(packDirectory, linkPath, 'dir')
  },
})
assert.equal(stderr, '', `model-experience smoke wrote stderr: ${stderr}`)
const lines = stdout.trim().split('\n')
const parsedOutput: unknown = JSON.parse(lines.at(-1) ?? 'null')
const expectedRoles = presetRoles(ROOT)
if (!isModelExperienceResult(parsedOutput)) {
  assert.fail(`model-experience.e2e 末行不是期望的 JSON 形状：${lines.at(-1) ?? '<empty>'}`)
}
const result = parsedOutput
assert.equal(result.type, 'model-experience.e2e')
assert.ok(result.roles.length === expectedRoles.length, `expected all ${expectedRoles.length} presets priced, got ${result.roles.length}`)
for (const role of result.roles) {
  assert.ok(Number.isInteger(role.total) && role.total > 0, `${role.role}: first-request total must be a positive integer`)
  assert.ok(Number.isInteger(role.toolTokens) && role.toolTokens > 0, `${role.role}: tool schema tokens must be positive`)
  assert.ok(role.toolNames.length > 0, `${role.role}: request carried no tools`)
}
assert.ok(Number.isInteger(result.manualTokens) && result.manualTokens > 0, 'manual.md token estimate must be positive')
assert.ok(result.manualShareOfLeadMessages > 0 && result.manualShareOfLeadMessages <= 1, 'manual share of Lead messages out of range')
const byRole = new Map(result.roles.map((r): [string, RolePricing] => [r.role, r]))
const pricingOf = (id: string): RolePricing => {
  const pricing = byRole.get(id)
  assert.ok(pricing !== undefined, `${id}: 首请求未计价（driver 输出缺该角色）`)
  return pricing
}
// 运行态上下文膨胀防线（token 上限棘轮：防常驻手册与角色首请求无声膨胀）
assert.ok(result.manualTokens <= 2500, `manual.md token 膨胀 (${result.manualTokens} > 2500)`)
for (const r of result.roles) {
  const cap = r.role === 'lead' ? 12000 : r.role === 'method-editor' ? 7500 : 10500
  assert.ok(r.total <= cap, `${r.role} first-request token 膨胀 (${r.total} > ${cap})`)
}
const summary = expectedRoles
  .map((id) => {
    const pricing = pricingOf(id)
    return `${id} ${pricing.total} (tools ${pricing.toolTokens})`
  })
  .join('; ')
process.stdout.write(`PASS model-experience: ${summary}; manual.md ${result.manualTokens} tokens ≈ ${(result.manualShareOfLeadMessages * 100).toFixed(1)}% of Lead message tokens\n`)
