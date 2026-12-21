/**
 * bootstrap.ts — `deep-research-sdk` 无头 DSH profile 幂等自举器。
 *
 * 按 DSH 0.3.0-rc.4 真实 `installedProfilePackageNames` 装配语义：
 *   - `dsh.profile.bundles` 仅保留官方 3 项（`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-sdk-app`、`@deepseek-ai/dsh-sdk-preset`）；
 *   - `dsh-deep-research-pack` 放进 `dependencies` 并物化到 `node_modules/dsh-deep-research-pack`（支持目录源或 `.tgz` tarball，满足 T3 干净室验收）；
 *   - 绝不加载人类 Web 壳 `cordis.patch.yml`，启动时用多 `--patch` 依次叠加 `core.patch.yml` + 7 个 preset/worker patch + 独立运行 overlay。
 */
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

const PACK_ITEMS_TO_COPY = [
  'package.json',
  'core.patch.yml',
  'cordis.patch.yml',
  'lib',
  'presets',
  'workers',
  'content',
  'locale',
  'locale-content',
  'locale-defaults',
  'locale-fetch-fallback',
  'locale-guards',
  'locale-method-library',
  'locale-startup',
] as const

/** 自举选项。 */
export interface BootstrapSdkProfileOptions {
  readonly dshHome: string
  readonly profileName?: string
  /** `dsh-deep-research-pack` 源路径：支持解包目录或 `.tgz` tarball；缺省自动经 Node 解析已安装的 `dsh-deep-research-pack`。 */
  readonly packSource?: string
  /** 可选：是否注入深研专用 `web` 提供方（默认 `true`，注入 `deepseek-search-api` + `deepseek-fallback-fetch` 避免与 `dsh-base` 冲突；设为 `false` 时跳过）。 */
  readonly configureDeepResearchWeb?: boolean
}

/** 自举结果（可直接传给 `SdkJsonRpcClient`）。 */
export interface BootstrappedSdkProfile {
  readonly profileName: string
  readonly profileDir: string
  readonly packDir: string
  readonly overlayPath: string
  readonly patches: readonly string[]
}

/** 解析已安装的 `dsh-deep-research-pack` 包根目录。 */
export function resolveInstalledPackDir(): string {
  const req = createRequire(import.meta.url)
  const pkgPath = req.resolve('dsh-deep-research-pack/package.json')
  return dirname(pkgPath)
}

function materializePackSource(source: string, destDir: string): void {
  const absSource = resolve(source)
  if (!existsSync(absSource)) {
    throw new Error(`deep-research-pack source does not exist: ${absSource}`)
  }
  const st = statSync(absSource)
  rmSync(destDir, { recursive: true, force: true })
  mkdirSync(destDir, { recursive: true })

  if (st.isFile() && (absSource.endsWith('.tgz') || absSource.endsWith('.tar.gz'))) {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-pack-unpack-'))
    try {
      execFileSync('tar', ['-xzf', absSource, '-C', tmp], { stdio: 'pipe' })
      const unpacked = join(tmp, 'package')
      if (!existsSync(join(unpacked, 'package.json'))) {
        throw new Error(`Invalid pack tarball (missing package/package.json): ${absSource}`)
      }
      cpSync(unpacked, destDir, { recursive: true })
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
    return
  }

  if (st.isDirectory()) {
    for (const item of PACK_ITEMS_TO_COPY) {
      const from = join(absSource, item)
      if (existsSync(from)) {
        cpSync(from, join(destDir, item), { recursive: true })
      }
    }
    if (!existsSync(join(destDir, 'core.patch.yml'))) {
      throw new Error(`Invalid deep-research-pack directory (missing core.patch.yml): ${absSource}`)
    }
    return
  }

  throw new Error(`Unsupported packSource (expected directory or .tgz): ${absSource}`)
}

/** 幂等准备 `deep-research-sdk` profile 与多 `--patch` 列表。 */
export function ensureSdkProfile(options: BootstrapSdkProfileOptions): BootstrappedSdkProfile {
  const profileName = options.profileName ?? 'deep-research-sdk'
  const profileDir = join(resolve(options.dshHome), 'profiles', profileName)
  const packDest = join(profileDir, 'node_modules', 'dsh-deep-research-pack')
  const packSource = options.packSource ?? resolveInstalledPackDir()

  mkdirSync(profileDir, { recursive: true })
  materializePackSource(packSource, packDest)

  const pkg = JSON.parse(readFileSync(join(packDest, 'package.json'), 'utf8').replace(/^\uFEFF/, '')) as { version?: string }
  const packVersion = typeof pkg.version === 'string' ? pkg.version : '0.0.0'

  const profileManifest = {
    name: `dsh-profile-${profileName}`,
    private: true,
    dsh: {
      profile: {
        bundles: [
          '@deepseek-ai/dsh-base',
          '@deepseek-ai/dsh-sdk-app',
          '@deepseek-ai/dsh-sdk-preset',
        ],
      },
    },
    dependencies: {
      'dsh-deep-research-pack': packVersion,
    },
  }
  writeFileSync(join(profileDir, 'package.json'), `${JSON.stringify(profileManifest, null, 2)}\n`)
  if (!existsSync(join(profileDir, 'cordis.patch.yml'))) {
    writeFileSync(join(profileDir, 'cordis.patch.yml'), '[]\n')
  }

  const overlayLines = [
    '# Standalone launch overlay for headless deep-research-sdk worker.',
    '- id: agent-preset-registry',
    '  disabled: false',
    '  config:',
    '    default: lead',
    '- id: action-cards',
    '  disabled: true',
    '- id: creation-recommendations',
    '  disabled: true',
    '- id: plugin-recommendations',
    '  disabled: true',
  ]
  // core.patch.yml 会挂载 research-fetch-fallback（deepseek-fallback-fetch），与 dsh-base 的 http
  // 并存时必须显式声明 searchProvider / fetchProvider，否则 web_fetch 会报 multiple usable web providers。
  if (options.configureDeepResearchWeb !== false) {
    overlayLines.push(
      '- id: web',
      '  config:',
      '    searchProvider: deepseek-search-api',
      '    fetchProvider: deepseek-fallback-fetch',
    )
  }
  const overlayPath = join(profileDir, 'deep-research-sdk.overlay.patch.yml')
  writeFileSync(overlayPath, `${overlayLines.join('\n')}\n`)

  const presetFiles = existsSync(join(packDest, 'presets'))
    ? readdirSync(join(packDest, 'presets'))
        .filter(f => f.endsWith('.patch.yml'))
        .sort()
        .map(f => join(packDest, 'presets', f))
    : []
  const workerFiles = existsSync(join(packDest, 'workers'))
    ? readdirSync(join(packDest, 'workers'))
        .filter(f => f.endsWith('.patch.yml'))
        .sort()
        .map(f => join(packDest, 'workers', f))
    : []

  const patches = [
    join(packDest, 'core.patch.yml'),
    ...presetFiles,
    ...workerFiles,
    overlayPath,
  ]

  return {
    profileName,
    profileDir,
    packDir: packDest,
    overlayPath,
    patches,
  }
}
