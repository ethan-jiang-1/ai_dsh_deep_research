/**
 * bootstrap.ts — `deep-research-sdk` 无头 DSH profile 幂等并发安全自举器。
 *
 * 按 DSH 0.3.0-rc.4 真实 `installedProfilePackageNames` 装配语义：
 *   - `dsh.profile.bundles` 仅保留官方 3 项（`@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-sdk-app`、`@deepseek-ai/dsh-sdk-preset`）；
 *   - `dsh-deep-research-pack` 放进 `dependencies` 并通过整棵内容戳 + 内容寻址版本目录物化，
 *     `node_modules/dsh-deep-research-pack` 是指向版本目录的 symlink，靠一次 rename 原子切换
 *     （消除多进程并发共享同一 `DSH_HOME` 时的空窗与 `rmSync`/`cpSync` 竞态，D8）；
 *   - 绝不加载人类 Web 壳 `cordis.patch.yml`，启动时用多 `--patch` 依次叠加 `core.patch.yml` + 7 个 preset/worker patch + 独立运行 overlay。
 */
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { parseStrictJson, requiredPackCopyRootsOf } from 'dsh-deep-research-pack/domain'
import { atomicWriteFile, errnoCodeOf } from './atomic-fs.ts'

const STAMP_FILENAME = '.mcp-pack-stamp.json'

function packCopyRootsOfDir(rootDir: string): string[] {
  const pkgPath = join(rootDir, 'package.json')
  if (!existsSync(pkgPath)) {
    throw new Error(`Invalid deep-research-pack directory (missing package.json): ${rootDir}`)
  }
  const parsed = parseStrictJson(readFileSync(pkgPath, 'utf8'))
  if (!parsed.ok || typeof parsed.value !== 'object' || parsed.value === null || Array.isArray(parsed.value)) {
    throw new Error(`Invalid deep-research-pack package.json: ${pkgPath}`)
  }
  const record: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(parsed.value)) record[k] = v
  return requiredPackCopyRootsOf(record)
}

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
  atomicWriteFile(filePath, content, 0o644)
}

/** 收集会被复制进 profile 的全部相对文件路径（排序、稳定；范围单源派生自 `package.json`）。 */
function assertNoSymlinksUnder(rootDir: string, label: string): void {
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name)
      const lst = lstatSync(abs)
      if (lst.isSymbolicLink()) {
        throw new Error(`Refusing symlink in ${label}: ${abs}`)
      }
      if (lst.isDirectory()) visit(abs)
    }
  }
  visit(rootDir)
}

/**
 * 校验 tarball 列表不含符号链接/硬链接/特殊设备文件或越界路径；合法返回 `null`，违规返回原因文案。
 * 双遍校验：`tar -tzf` 取精确原始路径（完整保留空格），`tar -tzvf` 校验条目类型标志，
 * 并要求两遍非空行数严格一致（fail-closed，杜绝 `/\s(\S+)$/` 含空格路径穿越绕过）。
 * 供 `bootstrap.ts` 与 `doctor.ts` 共用。
 */
export function tarballEntryProblem(absTarball: string): string | null {
  const verboseListing = execFileSync('tar', ['-tzvf', absTarball], { encoding: 'utf8', stdio: 'pipe', timeout: 30_000 })
  const rawListing = execFileSync('tar', ['-tzf', absTarball], { encoding: 'utf8', stdio: 'pipe', timeout: 30_000 })
  const verboseLines = verboseListing.split(/\r?\n/).filter(line => line.trim() !== '')
  const rawLines = rawListing.split(/\r?\n/).filter(line => line !== '')
  if (verboseLines.length !== rawLines.length) {
    return `tarball listing parity mismatch (-tzvf=${verboseLines.length}, -tzf=${rawLines.length})`
  }
  for (let i = 0; i < verboseLines.length; i += 1) {
    const metaLine = (verboseLines[i] ?? '').trim()
    const entryPath = rawLines[i] ?? ''
    const typeChar = metaLine[0]
    if (typeChar === 'l' || typeChar === 'h' || typeChar === 'b' || typeChar === 'c' || typeChar === 'p') {
      return `symlink/hardlink/special entry in pack tarball: ${metaLine}`
    }
    if (
      entryPath === ''
      || entryPath.includes('\0')
      || entryPath.includes('\\')
      || entryPath.startsWith('/')
      || entryPath.split('/').includes('..')
    ) {
      return `unsafe path in pack tarball: ${entryPath}`
    }
  }
  return null
}

function validateTarballEntries(absTarball: string): void {
  const problem = tarballEntryProblem(absTarball)
  if (problem !== null) throw new Error(`Refusing ${problem}`)
}

function collectStampFiles(rootDir: string, copyRoots: readonly string[]): string[] {
  const files: string[] = []
  const visit = (rel: string): void => {
    const abs = rel === '' ? rootDir : join(rootDir, rel)
    let entries
    try {
      entries = readdirSync(abs, { withFileTypes: true })
    } catch { /* @silent-catch: 内容戳遍历时读不到的子目录不参与哈希；后续物化会以缺失文件暴露 */ return }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const entry of entries) {
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`
      if (entry.isDirectory()) visit(childRel)
      else files.push(childRel)
    }
  }
  for (const item of copyRoots) {
    const abs = join(rootDir, item)
    if (!existsSync(abs)) continue
    const lst = lstatSync(abs)
    if (lst.isSymbolicLink()) {
      throw new Error(`Refusing symlink in pack source: ${abs}`)
    }
    if (lst.isDirectory()) visit(item)
    else files.push(item)
  }
  return files.sort()
}

/**
 * 整棵被复制内容的 sha256 内容戳（BUG-974）：路径 + 字节，不再用固定探针文件与 mtime。
 * 目录源与 tarball 解包后的 `package/` 走同一算法，同内容必得同戳。
 */
function computeSourceStamp(rootDir: string, copyRoots: readonly string[]): string {
  const h = createHash('sha256')
  h.update('dsh-mcp-pack-content-v1\0')
  for (const rel of collectStampFiles(rootDir, copyRoots)) {
    const abs = join(rootDir, rel)
    const st = lstatSync(abs)
    if (st.isSymbolicLink()) {
      h.update(`l\0${rel}\0${readlinkSync(abs)}\0`)
    } else if (st.isFile()) {
      h.update(`f\0${rel}\0${st.size}\0`)
      h.update(readFileSync(abs))
      h.update('\0')
    }
  }
  return h.digest('hex')
}

function readStringField(raw: unknown, key: string): string | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const val: unknown = Object.getOwnPropertyDescriptor(raw, key)?.value
  return typeof val === 'string' ? val : null
}

function readExistingStamp(destDir: string): string | null {
  const stampFile = join(destDir, STAMP_FILENAME)
  if (!existsSync(stampFile)) return null
  try {
    const parsed = parseStrictJson(readFileSync(stampFile, 'utf8'))
    return parsed.ok ? readStringField(parsed.value, 'stamp') : null
  } catch {
    return null
  }
}

/**
 * macOS APFS 上 symlink 被 rename 替换的瞬间，并发 open 可能短暂 EINVAL（立即重试即成功，
 * 不是缺失窗口）。只重试这一个瞬时错误；ENOENT / ENOTEMPTY 等真实并发错误原样抛出。
 */
function retryTransientSymlinkSwap<T>(read: () => T, attempts = 5): T {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return read()
    } catch (error) {
      if (errnoCodeOf(error) !== 'EINVAL' || attempt >= attempts - 1) throw error
    }
  }
}

/**
 * 把 `destDir` 指向内容寻址的 `versionDir`（BUG-975）。
 * dest 是 symlink 时用一次 `rename(tempLink, destDir)` 原子替换，读者全程看到完整旧/新版本；
 * 旧布局的真实目录只做一次迁移（移走后立刻装 symlink），重试环吸收并发迁移。
 */
function switchPackPointer(destDir: string, versionDir: string, sourceStamp: string): void {
  const parentDir = dirname(destDir)
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (readExistingStamp(destDir) === sourceStamp) return
    const destStat = lstatSync(destDir, { throwIfNoEntry: false })
    const tempLink = join(parentDir, `.dsh-pack-link-${process.pid}-${randomUUID().slice(0, 8)}`)
    symlinkSync(basename(versionDir), tempLink, 'dir')
    try {
      if (destStat === undefined || destStat.isSymbolicLink()) {
        try {
          renameSync(tempLink, destDir)
          return
        } catch (error) {
          if (readExistingStamp(destDir) === sourceStamp) return
          if (attempt === 49) throw error
          continue
        }
      }
      const legacyDir = join(parentDir, `.dsh-pack-legacy-${process.pid}-${randomUUID().slice(0, 8)}`)
      try {
        renameSync(destDir, legacyDir)
      } catch {
        if (attempt === 49) throw new Error(`Could not move legacy pack directory aside: ${destDir}`)
        continue
      }
      try {
        renameSync(tempLink, destDir)
        return
      } catch (error) {
        if (!existsSync(destDir) && existsSync(legacyDir)) renameSync(legacyDir, destDir)
        throw error
      } finally {
        if (existsSync(legacyDir)) rmSync(legacyDir, { recursive: true, force: true })
      }
    } finally {
      if (existsSync(tempLink)) rmSync(tempLink, { force: true })
    }
  }
  throw new Error(`Could not install pack pointer for ${destDir}`)
}

function materializePackSource(source: string, destDir: string): void {
  const absSource = resolve(source)
  if (!existsSync(absSource)) {
    throw new Error(`deep-research-pack source does not exist: ${absSource}`)
  }
  const st = statSync(absSource)
  const isTarball = st.isFile() && (absSource.endsWith('.tgz') || absSource.endsWith('.tar.gz'))
  if (!st.isDirectory() && !isTarball) {
    throw new Error(`Unsupported packSource (expected directory or .tgz): ${absSource}`)
  }

  let unpackDir: string | undefined
  try {
    let contentRoot = absSource
    if (isTarball) {
      validateTarballEntries(absSource)
      unpackDir = mkdtempSync(join(tmpdir(), 'dsh-pack-unpack-'))
      execFileSync('tar', ['--no-same-owner', '-xzf', absSource, '-C', unpackDir], { stdio: 'pipe', timeout: 30_000 })
      contentRoot = join(unpackDir, 'package')
      if (!existsSync(join(contentRoot, 'package.json'))) {
        throw new Error(`Invalid pack tarball (missing package/package.json): ${absSource}`)
      }
      assertNoSymlinksUnder(contentRoot, 'pack tarball')
    }

    const copyRoots = packCopyRootsOfDir(contentRoot)
    const sourceStamp = computeSourceStamp(contentRoot, copyRoots)
    if (existsSync(join(destDir, 'core.patch.yml')) && readExistingStamp(destDir) === sourceStamp) {
      return
    }

    const parentDir = dirname(destDir)
    mkdirSync(parentDir, { recursive: true })
    const stageDir = join(parentDir, `.dsh-pack-stage-${process.pid}-${randomUUID().slice(0, 8)}`)
    mkdirSync(stageDir, { recursive: true })

    try {
      for (const item of copyRoots) {
        const from = join(contentRoot, item)
        if (existsSync(from)) {
          const lst = lstatSync(from)
          if (lst.isSymbolicLink()) throw new Error(`Refusing symlink in pack source: ${from}`)
          if (lst.isDirectory()) assertNoSymlinksUnder(from, 'pack source')
          cpSync(from, join(stageDir, item), { recursive: true, dereference: false })
        }
      }
      if (!existsSync(join(stageDir, 'core.patch.yml'))) {
        throw new Error(`Invalid deep-research-pack directory (missing core.patch.yml): ${absSource}`)
      }
      writeFileSync(join(stageDir, STAMP_FILENAME), `${JSON.stringify({ stamp: sourceStamp })}\n`, 'utf8')

      // 内容寻址版本目录：同内容并发只会有一次 rename 成功，其余复用已就绪目录。
      const versionDir = join(parentDir, `.dsh-pack-v-${sourceStamp}`)
      if (!(existsSync(join(versionDir, STAMP_FILENAME)) && readExistingStamp(versionDir) === sourceStamp)) {
        try {
          renameSync(stageDir, versionDir)
        } catch (error) {
          if (!(existsSync(join(versionDir, STAMP_FILENAME)) && readExistingStamp(versionDir) === sourceStamp)) {
            throw error
          }
        }
      }
      switchPackPointer(destDir, versionDir, sourceStamp)
    } finally {
      if (existsSync(stageDir)) {
        rmSync(stageDir, { recursive: true, force: true })
      }
    }
  } finally {
    if (unpackDir !== undefined) rmSync(unpackDir, { recursive: true, force: true })
  }
}

/** 幂等准备 `deep-research-sdk` profile 与多 `--patch` 列表。 */
export function ensureSdkProfile(options: BootstrapSdkProfileOptions): BootstrappedSdkProfile {
  const profileName = options.profileName ?? 'deep-research-sdk'
  if (
    !/^[A-Za-z0-9._-]+$/.test(profileName)
    || profileName === '.'
    || profileName === '..'
    || profileName.includes('..')
  ) {
    throw new Error(`INVALID_PROFILE_NAME: unsafe profileName "${profileName}"`)
  }
  const profileDir = join(resolve(options.dshHome), 'profiles', profileName)
  const packDest = join(profileDir, 'node_modules', 'dsh-deep-research-pack')
  const packSource = options.packSource ?? resolveInstalledPackDir()

  mkdirSync(profileDir, { recursive: true })
  materializePackSource(packSource, packDest)

  const pkgPath = join(packDest, 'package.json')
  const parsedPkg = parseStrictJson(
    retryTransientSymlinkSwap(() => readFileSync(pkgPath, 'utf8')),
  )
  if (!parsedPkg.ok) {
    throw new Error(`Invalid deep-research-pack package.json: ${pkgPath} (${parsedPkg.detail})`)
  }
  const packVersion = readStringField(parsedPkg.value, 'version') ?? '0.0.0'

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

  const listPatchFiles = (subDir: string): string[] => {
    let entries: string[]
    try {
      entries = retryTransientSymlinkSwap(() => {
        const names = readdirSync(join(packDest, subDir))
        return names
          .filter(f => f.endsWith('.patch.yml'))
          .filter((f) => {
            const full = join(packDest, subDir, f)
            const lst = lstatSync(full)
            if (lst.isSymbolicLink()) throw new Error(`Refusing symlink patch file: ${full}`)
            return lst.isFile()
          })
          .sort()
          .map(f => join(packDest, subDir, f))
      })
    } catch (error) {
      if (errnoCodeOf(error) === 'ENOENT') return []
      throw error
    }
    return entries
  }
  const presetFiles = listPatchFiles('presets')
  const workerFiles = listPatchFiles('workers')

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
