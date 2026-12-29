// vendor-artifacts.ts — vendor 构建产物自检（boot 面护栏；共享模块，十余个 boot 入口共用）。
//
// 为什么存在（RFC vendor-build-guard，2026-09-25 升 pin 实测）：0.1.7 起启动依赖构建产物，
// 缺失时报错**极其隐晦**——typert 面：`typert-loader: N contributors failed to register …
// Cannot find module …/lib/typert.host.js`；client 面：`client-modules: 51 client packages
// failed to compose: client bundle not found` / `Plugin client-hmr — Missing services:
// clientModules`。本模块把"深处隐晦失败"提前成"boot 前一行 remedy"。
//
// 范围纪律：这是 **boot 面护栏，不是 L0 门禁**——verify.ts 刻意不依赖构建产物（新 clone /
// CI 未构建时 L0 仍应秒级绿）；本检查只在"真正要起 web"的时刻拦（boot-run.sh 与十余个冒烟/
// 探针脚本的 boot 前）。代表产物只取两类（0.1.7 实测的两种失败面），不做全量扫描——全量
// 是 vendor-build.sh 的职责，这里只求"缺失时必拦 + 在位时不误报"。
//
// 两个前置 helper（2026-12-08 结构收敛，jscpd 实测逐字克隆）：`requireVendorBin` 收敛
// 「机制基线（vendor/dsh/apps/cli/src/bin.ts）不在位 → exit 2」，`requireVendorArtifacts`
// 收敛「boot 前自检红 → 两行 remedy → exit 2」。诊断前缀与尾注由各消费壳传入（消息是契约）。
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from '../shared/cli-entry.ts'
import { fieldOf } from '../shared/unknown-readers.ts'

/** 代表构建产物规格（`rel` 相对 `vendor/dsh/`）。 */
export interface VendorArtifactSpec {
  readonly rel: string
  readonly why: string
}

/** 宿主运行时平台信息（供纯单测注入；缺省取当前 `process`）。 */
export interface HostRuntimeEnv {
  readonly platform?: NodeJS.Platform | undefined
  readonly arch?: string | undefined
  readonly libc?: 'glibc' | 'musl' | null | undefined
}

// 代表产物（换 pin 后若上游包改名，这里随升 pin 重校更新——覆盖全部跨平台缓存产物族）：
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

/** 按 `vendor/dsh/native/system/scripts/build.ts` 同口径识别 Linux C 库。 */
function detectLinuxLibc(): 'glibc' | 'musl' {
  const report: unknown = typeof process.report.getReport === 'function' ? process.report.getReport() : null
  const glibc = fieldOf(fieldOf(report, 'header'), 'glibcVersionRuntime')
  return typeof glibc === 'string' && glibc !== '' ? 'glibc' : 'musl'
}

/** 解析当前宿主平台所需的 native flock addon 产物；不支持的平台返回 null。 */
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

/** 自检：root 下 vendor/dsh 的代表构建产物与宿主 native addon 是否在位。返回 { ok, missing }——纯 fs，keyless。 */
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

/** 一行 remedy（boot 面失败消息用它，指引升 pin 固定动作）。 */
export const ARTIFACT_REMEDY =
  'vendor 构建产物缺失——先跑 `bash tools/build/vendor-build.sh --clean`（升 pin 固定动作，见 docs/guides/dev-loop.md §3）'

/** `requireVendorBin` 的入参：诊断前缀 + 可选的机制侧提示。 */
export interface VendorBinOptions {
  /** 诊断前缀 = 脚本名（`l4-lite` / `team-preflight` / …；消息逐字保形，不是文风）。 */
  readonly label: string
  /** 消息尾注（缺省无；entry-chain-probe 用它指向 `git submodule update --init`）。 */
  readonly note?: string | undefined
}

/**
 * 机制基线前置：vendor/dsh 的 CLI 入口不在位 → 打印诊断并 exit 2（未跑 ≠ 通过）。
 * 收敛自五个冒烟/探针入口的同一段 `if (!existsSync(bin))`——各壳前缀与尾注不同，故由调用方传入。
 * @param bin 机制基线入口的绝对路径（`<dshSrc>/vendor/dsh/apps/cli/src/bin.ts`）。
 * @param options 诊断前缀与可选尾注。
 * @returns 入参 bin（供调用方继续使用）。
 */
export function requireVendorBin(bin: string, options: VendorBinOptions): string {
  if (existsSync(bin)) return bin
  console.error(`${options.label}: 机制基线不在位（${bin}）${options.note ?? ''}`)
  process.exit(2)
}

/**
 * boot 前自检（RFC vendor-build-guard）：0.1.7 起启动依赖构建产物，缺失时报错**极其隐晦**——
 * 提前拦成两行 remedy 并 exit 2（与"未 source env"同档：环境前置缺失 = 未跑）。
 * 收敛自 l4-lite / entry-chain-probe / discipline-probe / team-preflight 四处逐字相同的块。
 * @param root 机制源根（`<dshSrc>`；下文查 `vendor/dsh/<rel>`）。
 */
export function requireVendorArtifacts(root: string): void {
  const { ok, missing } = assertVendorArtifacts(root)
  if (ok) return
  printArtifactFailure(missing)
  process.exit(2)
}

/** 两行失败播报（exit code 由调用方定：库前置 = 2 未跑，本件 CLI 模式 = 1）。 */
function printArtifactFailure(missing: readonly string[]): void {
  console.error(`boot 前自检红：vendor 构建产物缺失（${missing.join('、')}）`)
  console.error(ARTIFACT_REMEDY)
}

/** CLI 缺省 root = 仓根。本文件住 checks/lib/harness/：向上三层才是仓根；搬家前住
 *  checks/lib/（两层）。2026-11-15 owner 镜像重构后 `../..` 只到 checks/，bootstrap 因此
 *  永远误报“vendor 产物缺席”（真因 = 检查的是 checks/vendor/dsh/…）。 */
export const defaultRoot = () => join(fileURLToPath(new URL('../../..', import.meta.url)))

// CLI 模式：node checks/lib/harness/vendor-artifacts.ts [root]——缺失即打印 remedy 并 exit 1
// （boot-run.sh 用；root 缺省 = 本仓根）。判据：只认 process.argv[1] 指向本文件。
if (isMain(import.meta.url)) {
  const root = process.argv[2] ?? defaultRoot()
  const { ok, missing } = assertVendorArtifacts(root)
  if (!ok) {
    printArtifactFailure(missing)
    process.exit(1)
  }
  console.log('boot 前自检绿：vendor 构建产物在位')
}
