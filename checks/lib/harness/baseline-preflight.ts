// baseline-preflight.ts — 四底线可跑性预检（2026-12-14 L1 接手体检 D3/D10 的补口）。
//
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from '../shared/cli-entry.ts'
import { ARTIFACT_REMEDY, assertVendorArtifacts } from './vendor-artifacts.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
export type BaselineId = 'static' | 'mount' | 'browser' | 'install'
export interface BaselineVerdict {
  readonly id: BaselineId
  readonly label: string
  readonly runnable: boolean
  readonly missing: readonly string[]
  readonly remedy: string
  readonly command: string
}
export interface BaselinePreflightOptions {
  readonly fileExists?: (rel: string) => boolean
  readonly chromium?: boolean
  readonly dshHome?: string | null
  readonly vendorArtifacts?: { readonly ok: boolean; readonly missing: readonly string[] }
  readonly packVersion?: string | null
}
export function chromiumCacheDirs(env: NodeJS.ProcessEnv = process.env): string[] {
  const explicit = env.PLAYWRIGHT_BROWSERS_PATH
  if (explicit !== undefined && explicit !== '') return [explicit]
  const home = homedir()
  const localAppData = env.LOCALAPPDATA
  return [
    join(home, 'Library', 'Caches', 'ms-playwright'),
    join(home, '.cache', 'ms-playwright'),
    ...(localAppData === undefined || localAppData === '' ? [] : [join(localAppData, 'ms-playwright')]),
  ]
}
export function chromiumAvailable(env: NodeJS.ProcessEnv = process.env): boolean {
  return chromiumCacheDirs(env).some((dir) => {
    if (!existsSync(dir)) return false
    try {
      return readdirSync(dir).some(name => name.startsWith('chromium'))
    } catch {
      /* @silent-catch: 缓存根不可读 = 视为缺席，remedy 会指向 playwright install；不阻断其余三行判定 */
      return false
    }
  })
}
export function packVersionOf(root: string): string | null {
  const p = join(root, 'packages', 'deep-research-pack', 'package.json')
  if (!existsSync(p)) return null
  try {
    const parsed: unknown = JSON.parse(readFileSync(p, 'utf8'))
    if (parsed === null || typeof parsed !== 'object') return null
    const version: unknown = Reflect.get(parsed, 'version')
    return typeof version === 'string' && version !== '' ? version : null
  } catch {
    /* @silent-catch: 包清单缺失/畸形 = install 行无法定位 tgz，落到 missing 行点名而不是抛栈 */
    return null
  }
}
export function baselinePreflight(root: string, options: BaselinePreflightOptions = {}): BaselineVerdict[] {
  const fileExists = options.fileExists ?? ((rel: string) => existsSync(join(root, rel)))
  const vendor = options.vendorArtifacts ?? assertVendorArtifacts(root)
  const dshHome = options.dshHome === undefined ? (process.env.DSH_HOME ?? null) : options.dshHome
  const chromium = options.chromium ?? chromiumAvailable()
  const packVersion = options.packVersion === undefined ? packVersionOf(root) : options.packVersion
  const BIN = 'vendor/dsh/apps/cli/src/bin.ts'
  const PACK_LIB = 'packages/deep-research-pack/lib/client.js'
  const mountMissing: string[] = []
  if (!fileExists(BIN)) mountMissing.push(BIN)
  for (const rel of vendor.missing) mountMissing.push(`vendor/dsh/${rel}`)
  if (dshHome === null) mountMissing.push('DSH_HOME（隔离 home）')
  const mountRemedy = !fileExists(BIN)
    ? 'git submodule update --init vendor/dsh（机制基线 = 仓内钉 tag 源码）'
    : !vendor.ok
      ? ARTIFACT_REMEDY
      : dshHome === null
        ? 'source tools/env.sh（把 DSH_HOME 指到 runtime/harness-home）'
        : ''
  const browserMissing = [...mountMissing]
  if (!fileExists(PACK_LIB)) browserMissing.push(PACK_LIB)
  if (!chromium) browserMissing.push('Playwright Chromium（浏览器缓存）')
  const browserRemedy = !vendor.ok || !fileExists(BIN)
    ? mountRemedy
    : !fileExists(PACK_LIB)
      ? 'pnpm build（构建 packages/deep-research-pack/lib）'
      : !chromium
        ? 'pnpm run browser:install（或把 PLAYWRIGHT_BROWSERS_PATH 指向已有缓存）'
        : mountRemedy
  const tgz = packVersion === null ? null : `_dist/dsh-deep-research-pack-${packVersion}.tgz`
  const installMissing: string[] = []
  if (tgz === null) installMissing.push('packages/deep-research-pack/package.json（版本不可读）')
  else if (!fileExists(tgz)) installMissing.push(tgz)
  if (!fileExists(BIN)) installMissing.push(BIN)
  if (dshHome === null) installMissing.push('DSH_HOME（隔离 home）')
  const installRemedy = tgz === null
    ? '检查 pack package.json 的 version 字段（tgz 名由它派生）'
    : !fileExists(tgz)
      ? 'node tools/release/export-dist.ts（从当前 pack 源导出 _dist tgz）'
      : mountRemedy
  return [
    {
      id: 'static',
      label: '① 静态面（类型 + keyless 回归）',
      runnable: true,
      missing: [],
      remedy: '',
      command: 'node checks/verify/verify.ts && node_modules/.bin/vitest run --project spec --project checks',
    },
    {
      id: 'mount',
      label: '② 真挂载（preset.e2e 真会话档）',
      runnable: mountMissing.length === 0,
      missing: mountMissing,
      remedy: mountRemedy,
      command: 'source tools/env.sh && DSH_SMOKE_REAL=1 node checks/smoke/preset.e2e.ts',
    },
    {
      id: 'browser',
      label: '③ 真浏览器（client-load.entry）',
      runnable: browserMissing.length === 0,
      missing: browserMissing,
      remedy: browserRemedy,
      command: 'source tools/env.sh && node checks/smoke/client-load.entry.ts --seed tests/fixtures/client-load-home',
    },
    {
      id: 'install',
      label: '④ 干净室安装（release.entry --install-only）',
      runnable: installMissing.length === 0,
      missing: installMissing,
      remedy: installRemedy,
      command: 'source tools/env.sh && node checks/smoke/release.entry.ts --install-only',
    },
  ]
}
export function formatVerdict(row: BaselineVerdict): string {
  if (row.runnable) return `ok   ${row.label} — 可跑`
  return `warn ${row.label} — 缺 ${row.missing.join('、')}`
}
if (isMain(import.meta.url)) {
  const rows = baselinePreflight(ROOT)
  for (const row of rows) {
    console.log(formatVerdict(row))
    console.log(`       $ ${row.command}`)
    if (!row.runnable && row.remedy !== '') console.log(`       → ${row.remedy}`)
  }
  const blocked = rows.filter(row => !row.runnable)
  console.log(blocked.length === 0
    ? 'baseline-preflight: 四底线全可跑'
    : `baseline-preflight: ${blocked.length} 条承重证据当前不可跑（未跑 ≠ 通过；按 → 补齐后重跑本预检）`)
  process.exit(blocked.length === 0 ? 0 : 2)
}
