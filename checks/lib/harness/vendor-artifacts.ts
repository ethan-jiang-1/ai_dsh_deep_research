// vendor-artifacts.ts — vendor 构建产物自检（boot 面护栏；共享模块，十余个 boot 入口共用）。
//
// 两个前置 helper（2026-12-08 结构收敛，jscpd 实测逐字克隆）：`requireVendorBin` 收敛
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from '../shared/cli-entry.ts'
import { fieldOf } from '../shared/unknown-readers.ts'
export interface VendorArtifactSpec {
  readonly rel: string
  readonly why: string
}
export interface HostRuntimeEnv {
  readonly platform?: NodeJS.Platform | undefined
  readonly arch?: string | undefined
  readonly libc?: 'glibc' | 'musl' | null | undefined
}
export const REPRESENTATIVE_ARTIFACTS: readonly VendorArtifactSpec[] = [
  {
    rel: 'packages/goal/goal/lib/typert.host.js',
    why: 'typert host 面（goal 是 24 个 typert 贡献包之一）',
  },
  {
    rel: 'packages/client/ui-sidebar-right/lib/client.js',
    why: 'client 面 bundle（ui-sidebar-right = 右栏页签宿主，观察面依赖）',
  },
  {
    rel: 'vendor/cordis/lib/index.js',
    why: 'vendored cordis 核心 host 产物（内联依赖与运行期解析前提）',
  },
  {
    rel: 'apps/cli/lib/profile-boot.js',
    why: 'CLI 子路径导出产物（exports["./profile-boot"]）',
  },
  {
    rel: 'apps/web/dist/index.html',
    why: 'Web 前端壳冻结产物（apps/web/dist）',
  },
  {
    rel: 'native/system/packages/entry/lib/flock.js',
    why: 'native flock JS 子路径入口（@deepseek-ai/node-addon-system/flock）',
  },
  {
    rel: 'native/system/packages/entry/lib/index.js',
    why: 'native landlock-run JS 子路径入口（@deepseek-ai/node-addon-system/landlock-run）',
  },
]
function detectLinuxLibc(): 'glibc' | 'musl' {
  const report: unknown = typeof process.report.getReport === 'function' ? process.report.getReport() : null
  const glibc = fieldOf(fieldOf(report, 'header'), 'glibcVersionRuntime')
  return typeof glibc === 'string' && glibc !== '' ? 'glibc' : 'musl'
}
export function nativeHostAddonArtifact(env: HostRuntimeEnv = {}): VendorArtifactSpec | null {
  const platform = env.platform ?? process.platform
  const arch = env.arch ?? process.arch
  if (platform === 'darwin') {
    return {
      rel: `native/system/packages/${platform}-${arch}/bin/system.node`,
      why: 'native flock host addon（darwin）',
    }
  }
  if (platform === 'linux') {
    const libc = env.libc ?? detectLinuxLibc()
    return {
      rel: `native/system/packages/${platform}-${arch}/bin/${libc}/system.node`,
      why: `native flock host addon（linux ${libc}）`,
    }
  }
  return null
}
export function assertVendorArtifacts(root: string, env: HostRuntimeEnv = {}): { ok: boolean, missing: string[] } {
  const missing: string[] = []
  const nativeAddon = nativeHostAddonArtifact(env)
  const specs: readonly VendorArtifactSpec[] = nativeAddon === null
    ? REPRESENTATIVE_ARTIFACTS
    : [...REPRESENTATIVE_ARTIFACTS, nativeAddon]
  for (const { rel } of specs) {
    if (!existsSync(join(root, 'vendor', 'dsh', rel))) missing.push(rel)
  }
  return { ok: missing.length === 0, missing }
}
export const ARTIFACT_REMEDY =
  'vendor 构建产物缺失——先跑 `bash tools/build/vendor-build.sh --clean`（升 pin 固定动作，见 docs/guides/dev-loop.md §3）'
export interface VendorBinOptions {
  readonly label: string
  readonly note?: string | undefined
}
export function requireVendorBin(bin: string, options: VendorBinOptions): string {
  if (existsSync(bin)) return bin
  console.error(`${options.label}: 机制基线不在位（${bin}）${options.note ?? ''}`)
  process.exit(2)
}
export function requireVendorArtifacts(root: string): void {
  const { ok, missing } = assertVendorArtifacts(root)
  if (ok) return
  printArtifactFailure(missing)
  process.exit(2)
}
function printArtifactFailure(missing: readonly string[]): void {
  console.error(`boot 前自检红：vendor 构建产物缺失（${missing.join('、')}）`)
  console.error(ARTIFACT_REMEDY)
}
export const defaultRoot = () => join(fileURLToPath(new URL('../../..', import.meta.url)))
if (isMain(import.meta.url)) {
  const root = process.argv[2] ?? defaultRoot()
  const { ok, missing } = assertVendorArtifacts(root)
  if (!ok) {
    printArtifactFailure(missing)
    process.exit(1)
  }
  console.log('boot 前自检绿：vendor 构建产物在位')
}
