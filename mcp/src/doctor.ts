/**
 * doctor.ts — `dsh-deep-research-mcp doctor` 诊断与接入配置生成器。
 *
 * 职责（N14 / T3 干净室验收）：
 *   1. 检查 Node 版本、`dsh` 可执行文件、`dsh-deep-research-pack` 源（支持 `--pack-source <dir|tgz>`）与 `DEEPSEEK_API_KEY`；
 *   2. 缺失任一前置时给出明确缺项名、可执行修法与非零退出码（exit 1/2），绝不返回模糊成功；
 *   3. 校验通过时打印可直接粘贴的 `stdio` 与 `Streamable HTTP` DSH `@deepseek-ai/dsh-mcp-client` YAML overlay（零硬编码密钥，带 `expandTemplates: true`）；
 *   4. 支持 `--probe-mock`：在隔离临时目录运行内存 `FakeResearchRunner` 验通 `inquire → status → answer → report` 全状态机，并自举验证 `deep-research-sdk` profile 落盘无误。
 */
import { execFileSync } from 'node:child_process'
import { accessSync, constants, existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ensureSdkProfile, resolveInstalledPackDir } from './bootstrap.ts'
import { FakeResearchRunner } from './fake-runner.ts'
import { ResearchService } from './service.ts'

/** 单项体检结果。 */
export interface DoctorCheckItem {
  readonly id: string
  readonly ok: boolean
  readonly severity: 'required' | 'advisory'
  readonly detail: string
  readonly remedy?: string
}

/** `runDoctor` 输出摘要。 */
export interface DoctorReport {
  readonly ok: boolean
  readonly exitCode: 0 | 1 | 2
  readonly checks: readonly DoctorCheckItem[]
  readonly stdioOverlayYaml: string
  readonly httpOverlayYaml: string
}

/** `runDoctor` 参数。 */
export interface RunDoctorOptions {
  readonly dshBin?: string
  readonly dshHome?: string
  readonly packSource?: string
  readonly probeMock?: boolean
  readonly env?: Readonly<Record<string, string | undefined>>
  readonly commandPath?: string
}

// ── Node 版本判据（BUG-979）：与 mcp/package.json engines.node 同判，而不是只看 major ──
// pack 的 satisfiesVersion 未通过 package exports 暴露（tsconfig rootDir=src 也不能直接 import 其源码），
// 故这里保留同一 SemVer 子集实现（exact / >= / > / <= / < / ^ / ||），测试与 pack 版本对拍。
const NODE_SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

interface SemverParts {
  readonly nums: readonly [number, number, number]
  readonly pre: readonly string[]
}

function parseSemverVersion(version: string): SemverParts | null {
  const match = NODE_SEMVER_RE.exec(version.trim())
  if (match === null) return null
  return {
    nums: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] === undefined ? [] : match[4].split('.'),
  }
}

function compareSemverPre(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 0
  if (a.length === 0) return 1 // release > prerelease
  if (b.length === 0) return -1
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i += 1) {
    const x = a[i]
    const y = b[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    const xNumeric = /^\d+$/.test(x)
    const yNumeric = /^\d+$/.test(y)
    if (xNumeric && yNumeric) return Number(x) < Number(y) ? -1 : 1
    if (xNumeric) return -1
    if (yNumeric) return 1
    return x < y ? -1 : 1
  }
  return 0
}

function compareSemver(a: SemverParts, b: SemverParts): number {
  for (let i = 0; i < 3; i += 1) {
    const left = a.nums[i] ?? 0
    const right = b.nums[i] ?? 0
    if (left !== right) return left < right ? -1 : 1
  }
  return compareSemverPre(a.pre, b.pre)
}

function semverTokenSatisfied(version: SemverParts, op: string, target: SemverParts): boolean {
  const comparison = compareSemver(version, target)
  if (op === '=') return comparison === 0
  if (op === '>=') return comparison >= 0
  if (op === '>') return comparison > 0
  if (op === '<=') return comparison <= 0
  if (op === '<') return comparison < 0
  if (op === '^') {
    if (comparison < 0) return false
    if (target.nums[0] !== 0) return version.nums[0] === target.nums[0]
    if (target.nums[1] !== 0) return version.nums[0] === 0 && version.nums[1] === target.nums[1]
    return version.nums[0] === 0 && version.nums[1] === 0 && version.nums[2] === target.nums[2]
  }
  return false
}

/** mcp/package.json 的 engines.node（src/ 与 lib/ 的上一级都是 mcp 根）。读不到返回 null（fail closed）。 */
function nodeEngineRange(): string | null {
  try {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8').replace(/^\uFEFF/, '')) as {
      engines?: { node?: unknown }
    }
    const range = manifest.engines?.node
    return typeof range === 'string' && range.trim() !== '' ? range.trim() : null
  } catch {
    return null
  }
}

/**
 * 判断 Node 版本是否满足 mcp/package.json 声明的 engines.node。
 * 语义与 packages/deep-research-pack 的 satisfiesVersion 子集相同（exact / >= / > / <= / < / ^ / ||）。
 * BUG-979：旧 doctor 只看 major>=24，把 24.0.0 / 24.22.2 / 25.0.0 误判为通过。
 */
export function nodeVersionSatisfies(version: string, range: string | null = nodeEngineRange()): boolean {
  const parsed = parseSemverVersion(version)
  if (parsed === null || typeof range !== 'string' || range.trim() === '') return false
  for (const alternative of range.split('||')) {
    const rawTokens = alternative.trim().split(/\s+/).filter(Boolean)
    const tokens: string[] = []
    for (let i = 0; i < rawTokens.length; i += 1) {
      const token = rawTokens[i] ?? ''
      if (/^(?:>=|<=|>|<|=|\^)$/.test(token) && i + 1 < rawTokens.length) {
        tokens.push(`${token}${rawTokens[i + 1] ?? ''}`)
        i += 1
      } else {
        tokens.push(token)
      }
    }
    if (tokens.length === 0) continue
    let satisfied = true
    for (const token of tokens) {
      const match = /^(>=|<=|>|<|=|\^)?(.+)$/.exec(token)
      const op = match?.[1] ?? '='
      const target = parseSemverVersion(match?.[2] ?? '')
      if (target === null || !semverTokenSatisfied(parsed, op, target)) {
        satisfied = false
        break
      }
    }
    if (satisfied) return true
  }
  return false
}

// ── required 门的真实形状判据（BUG-980）：不再把「路径存在」当「可用」 ──
function isRegularFile(path: string): boolean {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

function isExecutableFile(path: string): boolean {
  try {
    if (!statSync(path).isFile()) return false
    accessSync(path, constants.X_OK)
    return true
  } catch {
    return false
  }
}

const PACK_PACKAGE_NAME = 'dsh-deep-research-pack'

interface PackShape {
  readonly ok: boolean
  readonly detail: string
}

function validatePackDirectory(dir: string): PackShape {
  let manifest: unknown
  try {
    manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return { ok: false, detail: 'package.json missing or unreadable' }
  }
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    return { ok: false, detail: 'package.json is not a JSON object' }
  }
  const record = manifest as Record<string, unknown>
  if (record.name !== PACK_PACKAGE_NAME) {
    return { ok: false, detail: `package.json name is ${JSON.stringify(record.name)} (expected ${PACK_PACKAGE_NAME})` }
  }
  if (typeof record.version !== 'string' || record.version.trim() === '') {
    return { ok: false, detail: 'package.json version is missing' }
  }
  const missing: string[] = []
  if (!isRegularFile(join(dir, 'core.patch.yml'))) missing.push('core.patch.yml')
  if (!isRegularFile(join(dir, 'lib', 'index.js'))) missing.push('lib/index.js')
  if (!isDirectory(join(dir, 'presets'))) missing.push('presets/')
  if (!isDirectory(join(dir, 'workers'))) missing.push('workers/')
  if (missing.length > 0) return { ok: false, detail: `missing ${missing.join(', ')}` }
  return { ok: true, detail: `${PACK_PACKAGE_NAME}@${record.version}` }
}

function validatePackTarball(abs: string): PackShape {
  const scratch = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-pack-'))
  try {
    try {
      const listing = execFileSync('tar', ['-tzvf', abs], { encoding: 'utf8', stdio: 'pipe', timeout: 30_000 })
      for (const line of listing.split('\n')) {
        const trimmed = line.trim()
        if (trimmed === '') continue
        const typeChar = trimmed[0]
        if (typeChar === 'l' || typeChar === 'h' || typeChar === 'b' || typeChar === 'c' || typeChar === 'p') {
          return { ok: false, detail: `tarball contains forbidden link/special entry: ${trimmed}` }
        }
        const entryPath = /\s(\S+)$/.exec(trimmed)?.[1] ?? ''
        if (entryPath.startsWith('/') || entryPath.split('/').includes('..')) {
          return { ok: false, detail: `tarball contains unsafe path: ${entryPath}` }
        }
      }
      execFileSync('tar', ['--no-same-owner', '-xzf', abs, '-C', scratch], { stdio: 'pipe', timeout: 30_000 })
    } catch (error) {
      return { ok: false, detail: `cannot extract tarball (${error instanceof Error ? error.message : String(error)})` }
    }
    const unpacked = join(scratch, 'package')
    if (!isDirectory(unpacked)) return { ok: false, detail: 'tarball has no top-level package/ directory' }
    return validatePackDirectory(unpacked)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

function validatePackSource(abs: string): PackShape {
  let isDir = false
  let isFile = false
  try {
    const stat = statSync(abs)
    isDir = stat.isDirectory()
    isFile = stat.isFile()
  } catch {
    return { ok: false, detail: 'path does not exist' }
  }
  if (isDir) return validatePackDirectory(abs)
  if (isFile && (abs.endsWith('.tgz') || abs.endsWith('.tar.gz'))) return validatePackTarball(abs)
  return { ok: false, detail: 'path is not a dsh-deep-research-pack directory or .tgz tarball' }
}

interface CredentialsFileShape {
  readonly status: 'absent' | 'invalid' | 'no-key' | 'ok'
  readonly detail: string
}

function credentialsFileHasDeepSeekKey(text: string): boolean {
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*DEEPSEEK_API_KEY\s*:\s*(.*)$/.exec(line)
    if (match === null) continue
    const raw = (match[1] ?? '').trim()
    if (raw === '' || raw.startsWith('#')) continue
    if (raw.startsWith('"') || raw.startsWith("'")) {
      const end = raw.indexOf(raw[0] ?? '', 1)
      if (end > 1 && raw.slice(1, end).trim() !== '') return true
      continue
    }
    const hash = raw.search(/\s#/)
    const value = (hash >= 0 ? raw.slice(0, hash) : raw).trim()
    if (value !== '' && value !== '~' && value.toLowerCase() !== 'null' && value !== '{}' && value !== '[]' && value !== 'true' && value !== 'false') return true
  }
  return false
}

function inspectCredentialsFile(dshHome: string): CredentialsFileShape {
  const path = join(dshHome, '.credentials.yaml')
  let stat
  try {
    stat = lstatSync(path)
  } catch {
    return { status: 'absent', detail: `.credentials.yaml not found under ${dshHome}` }
  }
  if (stat.isSymbolicLink() || !stat.isFile()) {
    return { status: 'invalid', detail: `${path} is not a regular file` }
  }
  if (stat.size > 64 * 1024) {
    return { status: 'invalid', detail: `${path} exceeds 64KB safety limit` }
  }
  let text: string
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return { status: 'invalid', detail: `${path} is not readable` }
  }
  if (text.trim() === '') return { status: 'no-key', detail: `${path} is empty` }
  if (!credentialsFileHasDeepSeekKey(text)) {
    return { status: 'no-key', detail: `${path} has no non-empty DEEPSEEK_API_KEY` }
  }
  return { status: 'ok', detail: `.credentials.yaml present under ${dshHome} (DEEPSEEK_API_KEY set)` }
}

function resolveDshBinary(explicit: string | undefined, env: Readonly<Record<string, string | undefined>>): string | null {
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    return isExecutableFile(explicit) ? resolve(explicit) : null
  }
  if (typeof env.DSH_BIN === 'string' && env.DSH_BIN.trim() !== '') {
    return existsSync(env.DSH_BIN) && isExecutableFile(env.DSH_BIN) ? resolve(env.DSH_BIN) : null
  }
  try {
    const found = execFileSync('which', ['dsh'], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return found.length > 0 && isExecutableFile(found) ? found : null
  } catch {
    return null
  }
}

/** 生成可被 DSH `0.3.0-rc.4` `@deepseek-ai/dsh-mcp-client` 直接解析的 `stdio` overlay YAML。 */
export function renderStdioOverlayYaml(command = 'dsh-deep-research-mcp'): string {
  return [
    '# DSH 0.3.0-rc.4 @deepseek-ai/dsh-mcp-client stdio overlay (zero plaintext secrets)',
    '- insert:',
    '    - id: mcp-deep-research',
    '      name: "@deepseek-ai/dsh-mcp-client"',
    '      config:',
    '        serverName: deep_research',
    '        transport: stdio',
    `        command: ${JSON.stringify(command)}`,
    '        args:',
    '          - serve',
    '          - --stdio',
    '        expandTemplates: true',
    '        env:',
    '          DEEPSEEK_API_KEY: "${credential:DEEPSEEK_API_KEY}"',
    '        maxInstructionBytes: 1',
    '',
  ].join('\n')
}

/** 生成 Streamable HTTP overlay YAML 示例。 */
export function renderHttpOverlayYaml(url = 'https://deep-research.internal.example/mcp'): string {
  return [
    '# DSH 0.3.0-rc.4 @deepseek-ai/dsh-mcp-client Streamable HTTP overlay',
    '- insert:',
    '    - id: mcp-deep-research-http',
    '      name: "@deepseek-ai/dsh-mcp-client"',
    '      config:',
    '        serverName: deep_research',
    '        transport: streamable-http',
    `        url: ${JSON.stringify(url)}`,
    '        expandTemplates: true',
    '        headers:',
    '          Authorization: "Bearer ${credential:DSH_MCP_AUTH_TOKEN}"',
    '        maxInstructionBytes: 1',
    '',
  ].join('\n')
}

/** 执行完整环境体检与可选 `--probe-mock` 端到端状态机自检。 */
export async function runDoctor(options: RunDoctorOptions = {}): Promise<DoctorReport> {
  const env = options.env ?? process.env
  const checks: DoctorCheckItem[] = []

  // 1. Node 版本检查（与 mcp/package.json engines.node 同判，不再只看 major）
  const nodeVersion = process.versions.node
  const enginesNode = nodeEngineRange()
  const nodeOk = nodeVersionSatisfies(nodeVersion, enginesNode)
  checks.push({
    id: 'node-version',
    ok: nodeOk,
    severity: 'required',
    detail: `Node ${nodeVersion}${enginesNode === null ? ' (engines.node unreadable)' : ` (requires ${enginesNode})`}`,
    ...(nodeOk ? {} : { remedy: `Upgrade Node to ${enginesNode ?? '^24.22.3 || >=26.13.1'} (e.g. \`nvm use 24\`).` }),
  })

  // 2. deep-research-pack 源解析（required：校验真实 pack 形状，不只 existsSync）
  let resolvedPackSource: string | undefined
  if (options.packSource !== undefined) {
    const abs = resolve(options.packSource)
    const shape = validatePackSource(abs)
    if (shape.ok) {
      resolvedPackSource = abs
      checks.push({ id: 'pack-source', ok: true, severity: 'required', detail: `packSource=${abs} (${shape.detail})` })
    } else {
      checks.push({
        id: 'pack-source',
        ok: false,
        severity: 'required',
        detail: `packSource invalid: ${abs} (${shape.detail})`,
        remedy: 'Provide a dsh-deep-research-pack directory (package.json name/version, core.patch.yml, lib/index.js, presets/, workers/) or .tgz tarball via --pack-source <path>.',
      })
    }
  } else {
    try {
      resolvedPackSource = resolveInstalledPackDir()
      const shape = validatePackDirectory(resolvedPackSource)
      if (shape.ok) {
        checks.push({ id: 'pack-source', ok: true, severity: 'required', detail: `installed=${resolvedPackSource} (${shape.detail})` })
      } else {
        checks.push({
          id: 'pack-source',
          ok: false,
          severity: 'required',
          detail: `installed pack invalid: ${resolvedPackSource} (${shape.detail})`,
          remedy: 'Reinstall dsh-deep-research-pack (must include package.json name/version, core.patch.yml, lib/index.js, presets/, workers/).',
        })
      }
    } catch {
      checks.push({
        id: 'pack-source',
        ok: false,
        severity: 'required',
        detail: 'dsh-deep-research-pack is not resolvable from node_modules',
        remedy: 'Install dsh-deep-research-pack alongside dsh-deep-research-mcp or pass --pack-source <dir|tgz>.',
      })
    }
  }

  // 3. DSH 可执行文件检查（--probe-mock 模式下若未传 dshBin 则降为 advisory）
  const dshBin = resolveDshBinary(options.dshBin, env)
  if (dshBin !== null) {
    checks.push({ id: 'dsh-binary', ok: true, severity: 'required', detail: `dsh=${dshBin}` })
  } else {
    checks.push({
      id: 'dsh-binary',
      ok: false,
      severity: options.probeMock === true ? 'advisory' : 'required',
      detail: 'dsh executable not found or not a regular executable file (PATH / DSH_BIN / --dsh-bin)',
      remedy: 'Install @deepseek-ai/dsh (>=0.3.0-rc.4) or set DSH_BIN=/path/to/executable-dsh (must be a regular executable file).',
    })
  }

  // 4. DEEPSEEK_API_KEY 检查（--probe-mock 模式下不强求真实密钥，降为 advisory）
  const dshHome = options.dshHome ?? env.DSH_HOME ?? join(homedir(), '.dsh')
  const hasKeyEnv = typeof env.DEEPSEEK_API_KEY === 'string' && env.DEEPSEEK_API_KEY.trim().length > 0
  const credentialsFile = inspectCredentialsFile(dshHome)
  let hasCredentials: boolean
  let credentialsDetail: string
  if (credentialsFile.status === 'invalid') {
    hasCredentials = false
    credentialsDetail = `Invalid credentials file: ${credentialsFile.detail}`
  } else if (credentialsFile.status === 'ok') {
    hasCredentials = true
    credentialsDetail = credentialsFile.detail
  } else if (hasKeyEnv) {
    hasCredentials = true
    credentialsDetail = 'DEEPSEEK_API_KEY env present'
  } else if (credentialsFile.status === 'no-key') {
    hasCredentials = false
    credentialsDetail = `No usable DEEPSEEK_API_KEY: ${credentialsFile.detail}`
  } else {
    hasCredentials = false
    credentialsDetail = 'Neither DEEPSEEK_API_KEY nor DSH_HOME/.credentials.yaml is configured'
  }
  checks.push({
    id: 'credentials',
    ok: hasCredentials,
    severity: options.probeMock === true ? 'advisory' : 'required',
    detail: credentialsDetail,
    ...(hasCredentials ? {} : { remedy: 'Export DEEPSEEK_API_KEY or configure a regular $DSH_HOME/.credentials.yaml containing a non-empty DEEPSEEK_API_KEY.' }),
  })

  // 5. 可选 --probe-mock：在临时目录实测 profile 自举 + ResearchService 完整状态机
  if (options.probeMock === true && resolvedPackSource !== undefined) {
    const scratch = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-probe-'))
    let service: ResearchService | undefined
    try {
      const profile = ensureSdkProfile({
        dshHome: join(scratch, 'home'),
        packSource: resolvedPackSource,
      })
      const runner = new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] })
      service = new ResearchService({ jobsRoot: join(scratch, 'jobs'), runner })
      const { job } = service.inquire({ topic: 'doctor probe verification', idempotencyKey: 'doctor-probe-1' })
      const suspended = await service.waitForQuiescent(job.jobId, 10_000)
      if (suspended.status !== 'suspended_waiting_caller' || suspended.pendingQuestion === undefined) {
        throw new Error(`Expected suspended_waiting_caller, got ${suspended.status}`)
      }
      await service.answer({
        jobId: job.jobId,
        action: 'reply_question',
        questionId: suspended.pendingQuestion.questionId,
        selected: ['国内市场'],
      })
      const delivered = await service.waitForQuiescent(job.jobId, 10_000)
      if (delivered.status !== 'delivered') {
        throw new Error(`Expected delivered after resume, got ${delivered.status}`)
      }
      const report = service.getReportView(job.jobId, { view: 'brief' })
      const listed = service.listJobs({ limit: 5 })
      if (listed.total < 1) {
        throw new Error('Expected listJobs to include completed probe job')
      }
      checks.push({
        id: 'probe-mock',
        ok: true,
        severity: 'required',
        detail: `profile patches=${profile.patches.length}, job=${job.jobId}, status=${delivered.status}, reportChars=${report.totalChars}`,
      })
    } catch (error) {
      checks.push({
        id: 'probe-mock',
        ok: false,
        severity: 'required',
        detail: `probe-mock failed: ${error instanceof Error ? error.message : String(error)}`,
        remedy: 'Check pack-source integrity (must include core.patch.yml, lib/, presets/, workers/).',
      })
    } finally {
      if (service !== undefined) await service.dispose()
      rmSync(scratch, { recursive: true, force: true })
    }
  }

  const requiredFailures = checks.filter(c => c.severity === 'required' && !c.ok)
  const ok = requiredFailures.length === 0
  const exitCode: 0 | 1 | 2 = ok ? 0 : (requiredFailures.some(c => c.id === 'probe-mock') ? 1 : 2)

  return {
    ok,
    exitCode,
    checks,
    stdioOverlayYaml: renderStdioOverlayYaml(options.commandPath ?? 'dsh-deep-research-mcp'),
    httpOverlayYaml: renderHttpOverlayYaml(),
  }
}
