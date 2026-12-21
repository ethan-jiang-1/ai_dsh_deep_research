/**
 * bootstrap.ts — `deep-research-sdk` 无头 DSH profile 幂等并发安全自举器。
 *
 * 按 DSH 0.3.0-rc.4 真实 `installedProfilePackageNames` 装配语义：
 *   - `dsh.profile.bundles` 仅保留官方 3 项（`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-sdk-app`、`@deepseek-ai/dsh-sdk-preset`）；
 *   - `dsh-deep-research-pack` 放进 `dependencies` 并通过版本戳 + 临时 staging 目录原子切换物化到 `node_modules/dsh-deep-research-pack`
 *     （消除多进程并发共享同一 `DSH_HOME` 时的 `rmSync`/`cpSync` 竞态，D8）；
 *   - 绝不加载人类 Web 壳 `cordis.patch.yml`，启动时用多 `--patch` 依次叠加 `core.patch.yml` + 7 个 preset/worker patch + 独立运行 overlay。
 */
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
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

const STAMP_FILENAME = '.mcp-pack-stamp.json'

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

function atomicWriteText(filePath: string, content: string): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tmpPath = `${filePath}.${process.pid}.${randomUUID().slice(0, 8)}.tmp`
  writeFileSync(tmpPath, content, 'utf8')
  renameSync(tmpPath, filePath)
}

function computeSourceStamp(absSource: string): string {
  const st = statSync(absSource)
  const h = createHash('sha256')
  h.update(absSource)
  if (st.isFile()) {
    h.update(`file:${st.size}:${Math.trunc(st.mtimeMs)}`)
    return h.digest('hex')
  }
  const probeFiles = [
    'package.json',
    'core.patch.yml',
    'lib/index.js',
    'lib/guards.js',
    'lib/hitl.js',
    'lib/domain.js',
    'content/manual.md',
  ]
  for (const rel of probeFiles) {
    const p = join(absSource, rel)
    if (!existsSync(p)) continue
    const pst = statSync(p)
    h.update(`${rel}:${pst.size}:${Math.trunc(pst.mtimeMs)}|`)
  }
  for (const dirName of ['presets', 'workers']) {
    const subDir = join(absSource, dirName)
    if (!existsSync(subDir)) continue
    for (const file of readdirSync(subDir).filter(f => f.endsWith('.patch.yml')).sort()) {
      const pst = statSync(join(subDir, file))
      h.update(`${dirName}/${file}:${pst.size}:${Math.trunc(pst.mtimeMs)}|`)
    }
  }
  return h.digest('hex')
}

function readExistingStamp(destDir: string): string | null {
  const stampFile = join(destDir, STAMP_FILENAME)
  if (!existsSync(stampFile)) return null
  try {
    const parsed = JSON.parse(readFileSync(stampFile, 'utf8').replace(/^\uFEFF/, '')) as { stamp?: unknown }
    return typeof parsed.stamp === 'string' ? parsed.stamp : null
  } catch {
    return null
  }
}

function materializePackSource(source: string, destDir: string): void {
  const absSource = resolve(source)
  if (!existsSync(absSource)) {
    throw new Error(`deep-research-pack source does not exist: ${absSource}`)
  }
  const st = statSync(absSource)
  const sourceStamp = computeSourceStamp(absSource)
  if (existsSync(join(destDir, 'core.patch.yml')) && readExistingStamp(destDir) === sourceStamp) {
    return
  }

  const parentDir = dirname(destDir)
  mkdirSync(parentDir, { recursive: true })
  const stageDir = join(parentDir, `.dsh-pack-stage-${process.pid}-${randomUUID().slice(0, 8)}`)
  mkdirSync(stageDir, { recursive: true })

  try {
    if (st.isFile() && (absSource.endsWith('.tgz') || absSource.endsWith('.tar.gz'))) {
      const tmp = mkdtempSync(join(tmpdir(), 'dsh-pack-unpack-'))
      try {
        execFileSync('tar', ['-xzf', absSource, '-C', tmp], { stdio: 'pipe' })
        const unpacked = join(tmp, 'package')
        if (!existsSync(join(unpacked, 'package.json'))) {
          throw new Error(`Invalid pack tarball (missing package/package.json): ${absSource}`)
        }
        cpSync(unpacked, stageDir, { recursive: true })
      } finally {
        rmSync(tmp, { recursive: true, force: true })
      }
    } else if (st.isDirectory()) {
      for (const item of PACK_ITEMS_TO_COPY) {
        const from = join(absSource, item)
        if (existsSync(from)) {
          cpSync(from, join(stageDir, item), { recursive: true })
        }
      }
      if (!existsSync(join(stageDir, 'core.patch.yml'))) {
        throw new Error(`Invalid deep-research-pack directory (missing core.patch.yml): ${absSource}`)
      }
    } else {
      throw new Error(`Unsupported packSource (expected directory or .tgz): ${absSource}`)
    }

    writeFileSync(join(stageDir, STAMP_FILENAME), `${JSON.stringify({ stamp: sourceStamp })}\n`, 'utf8')

    // 原子目录切换：先移走旧目录到同父目录临时名，再 rename stageDir → destDir，最后清旧目录。
    // 若并发进程抢先换入相同 stamp，直接清理本地 stageDir 即可，绝不删毁对方正在读的目录。
    const backupDir = join(parentDir, `.dsh-pack-old-${process.pid}-${randomUUID().slice(0, 8)}`)
    let movedOld = false
    if (existsSync(destDir)) {
      if (readExistingStamp(destDir) === sourceStamp) {
        return
      }
      try {
        renameSync(destDir, backupDir)
        movedOld = true
      } catch {
        /* @silent-catch: 并发进程已换走 destDir 时继续检查目标 stamp */
      }
    }
    try {
      renameSync(stageDir, destDir)
    } catch (error) {
      if (readExistingStamp(destDir) === sourceStamp) {
        return
      }
      if (movedOld && existsSync(backupDir) && !existsSync(destDir)) {
        renameSync(backupDir, destDir)
      }
      throw error
    } finally {
      if (movedOld && existsSync(backupDir)) {
        rmSync(backupDir, { recursive: true, force: true })
      }
    }
  } finally {
    if (existsSync(stageDir)) {
      rmSync(stageDir, { recursive: true, force: true })
    }
  }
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
  atomicWriteText(join(profileDir, 'package.json'), `${JSON.stringify(profileManifest, null, 2)}\n`)
  if (!existsSync(join(profileDir, 'cordis.patch.yml'))) {
    atomicWriteText(join(profileDir, 'cordis.patch.yml'), '[]\n')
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
  if (options.configureDeepResearchWeb !== false) {
    overlayLines.push(
      '- id: web',
      '  config:',
      '    searchProvider: deepseek-search-api',
      '    fetchProvider: deepseek-fallback-fetch',
    )
  }
  const overlayPath = join(profileDir, 'deep-research-sdk.overlay.patch.yml')
  atomicWriteText(overlayPath, `${overlayLines.join('\n')}\n`)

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
