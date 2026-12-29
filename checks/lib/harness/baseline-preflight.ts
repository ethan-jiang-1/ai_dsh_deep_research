// baseline-preflight.ts — 四底线可跑性预检（2026-12-14 L1 接手体检 D3/D10 的补口）。
//
// 为什么存在：L0 秒级绿与 `preset.e2e` 的形状预检都只证明「包内形状」，不证明「这台机器此刻能产出
// ② 真挂载 / ③ 真浏览器 / ④ 干净室安装」三条承重证据。过去缺件时只能等各入口自己 exit 2 报一行，
// 接手者得先知道该跑哪个入口、再逐个撞红。本模块把「哪条底线现在能跑 / 缺什么 / 用哪条命令补」
// 收成一张只读表：`bootstrap.sh --check` 打印它，`preset.e2e` 的 keyless 档拿 mount 行当前置。
//
// 分层（与 vendor-artifacts 的分工）：那边是「boot 前一瞬」的护栏（缺件必须拦在起服务前，消息是
// 契约）；这边是「开始跑之前」的判定（缺什么 + 怎么补）。**不启动服务、不联网、不写盘**。
// 判定面只收「缺失时入口确实 exit 2」的硬前置；软前置（端口占用、磁盘余量）留给入口自身。
//
// 诊断面纪律：每条缺件必须带可执行 remedy；`missing` 为空却 `runnable=false` 属实现 bug（CLI 会红）。
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from '../shared/cli-entry.ts'
import { ARTIFACT_REMEDY, assertVendorArtifacts } from './vendor-artifacts.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

/** 四底线的稳定 id：① 静态面是表的锚（永远可跑），②③④ = 承重证据。 */
export type BaselineId = 'static' | 'mount' | 'browser' | 'install'

/** 单条底线的判定结果：`runnable` = 现在就能产出该证据；否则 `missing` 逐件点名 + `remedy` 给动作。 */
export interface BaselineVerdict {
  readonly id: BaselineId
  readonly label: string
  readonly runnable: boolean
  readonly missing: readonly string[]
  readonly remedy: string
  readonly command: string
}

/** 预检注入面（测试用：真实盘面之外可给假 fs/环境，纯判定不落盘）。 */
export interface BaselinePreflightOptions {
  /** 相对仓库根的路径是否存在（缺省 = 真实 fs）。 */
  readonly fileExists?: (rel: string) => boolean
  /** Playwright Chromium 缓存是否在（缺省 = 探测 `PLAYWRIGHT_BROWSERS_PATH` 与平台默认缓存根）。 */
  readonly chromium?: boolean
  /** 隔离 DSH_HOME（缺省 = `process.env.DSH_HOME`；`null` = 未 source tools/env.sh）。 */
  readonly dshHome?: string | null
  /** vendor 产物自检结果（缺省 = `assertVendorArtifacts(root)`；测试注入用）。 */
  readonly vendorArtifacts?: { readonly ok: boolean; readonly missing: readonly string[] }
  /** 本包版本（缺省读包 `package.json`；`null` = 读不出，install 行按缺件判）。 */
  readonly packVersion?: string | null
}

/** Playwright 浏览器缓存的候选根（跨平台；`PLAYWRIGHT_BROWSERS_PATH` 优先）。 */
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

/** Chromium 是否已安装（缓存根下存在 `chromium-*` 目录即判在场，不探版本）。 */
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

/** 读本包版本（install 行要用它拼 `_dist` tgz 名）。读不出 = `null`（按缺件判，不猜）。 */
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

/**
 * 判定四底线的可跑性（纯读：不启动服务、不联网、不写盘）。
 * @param root - 仓库根（安装锚）。
 * @param options - 注入面（测试用；缺省读真实盘面与环境）。
 * @returns 固定 4 行（static / mount / browser / install），顺序稳定便于人读与快照比对。
 */
export function baselinePreflight(root: string, options: BaselinePreflightOptions = {}): BaselineVerdict[] {
  const fileExists = options.fileExists ?? ((rel: string) => existsSync(join(root, rel)))
  const vendor = options.vendorArtifacts ?? assertVendorArtifacts(root)
  const dshHome = options.dshHome === undefined ? (process.env.DSH_HOME ?? null) : options.dshHome
  const chromium = options.chromium ?? chromiumAvailable()
  const packVersion = options.packVersion === undefined ? packVersionOf(root) : options.packVersion

  const BIN = 'vendor/dsh/apps/cli/src/bin.ts'
  const PACK_LIB = 'packages/deep-research-pack/lib/client.js'

  // ② 真挂载：机制基线源码 + vendor 构建产物（含宿主 native addon）+ 隔离 home。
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

  // ③ 真浏览器：挂载前置 + 本包 client 构建产物 + Chromium。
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

  // ④ 干净室安装：发布 tgz（版本对得上本包）+ 机制基线 + 隔离 home。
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

/** 证据绑定的工作树身份（commit + dirty，供 smoke/entry 结果锚定工作树）。 */
export interface SourceIdentity {
  readonly commit: string | null
  readonly dirty: boolean | null
}

/** 只读 git 文本 runner：成功返回 stdout，失败返回 null。 */
export type SourceIdentityGit = (args: readonly string[]) => string | null

/** 从注入的 git runner 读取源码身份；任一项读不到显式返回 null。 */
export function sourceIdentityOf(readGit: SourceIdentityGit): SourceIdentity {
  const commitOutput = readGit(['rev-parse', '--verify', 'HEAD'])
  const statusOutput = readGit(['status', '--porcelain'])
  const commit = commitOutput === null ? null : commitOutput.trim()
  return {
    commit: commit === null || commit === '' ? null : commit,
    dirty: statusOutput === null ? null : statusOutput.trim() !== '',
  }
}

/** 一行可读判定（CLI 与 bootstrap 共用措辞；`missing` 逐件点名，禁止只说「前置缺失」）。 */
export function formatVerdict(row: BaselineVerdict): string {
  if (row.runnable) return `ok   ${row.label} — 可跑`
  return `warn ${row.label} — 缺 ${row.missing.join('、')}`
}

// CLI：`node checks/lib/harness/baseline-preflight.ts`（bootstrap --check 调用；0 = 四底线全可跑，2 = 有承重证据不可跑）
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
