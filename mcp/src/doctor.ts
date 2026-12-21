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
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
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

function resolveDshBinary(explicit: string | undefined, env: Readonly<Record<string, string | undefined>>): string | null {
  if (typeof explicit === 'string' && explicit.trim() !== '') {
    return existsSync(explicit) ? resolve(explicit) : null
  }
  if (typeof env.DSH_BIN === 'string' && env.DSH_BIN.trim() !== '' && existsSync(env.DSH_BIN)) {
    return resolve(env.DSH_BIN)
  }
  try {
    const found = execFileSync('which', ['dsh'], {
      env,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    return found.length > 0 && existsSync(found) ? found : null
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

  // 1. Node 版本检查
  const major = Number(process.versions.node.split('.')[0] ?? '0')
  const nodeOk = major >= 24
  checks.push({
    id: 'node-version',
    ok: nodeOk,
    severity: 'required',
    detail: `Node ${process.versions.node}`,
    ...(nodeOk ? {} : { remedy: 'Upgrade Node to ^24.22.3 || >=26.13.1 (e.g. `nvm use 24`).' }),
  })

  // 2. deep-research-pack 源解析
  let resolvedPackSource: string | undefined
  if (options.packSource !== undefined) {
    const abs = resolve(options.packSource)
    if (existsSync(abs)) {
      resolvedPackSource = abs
      checks.push({ id: 'pack-source', ok: true, severity: 'required', detail: `packSource=${abs}` })
    } else {
      checks.push({
        id: 'pack-source',
        ok: false,
        severity: 'required',
        detail: `packSource missing: ${abs}`,
        remedy: 'Provide an existing directory or .tgz tarball via --pack-source <path>.',
      })
    }
  } else {
    try {
      resolvedPackSource = resolveInstalledPackDir()
      checks.push({ id: 'pack-source', ok: true, severity: 'required', detail: `installed=${resolvedPackSource}` })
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
      detail: 'dsh executable not found on PATH or DSH_BIN',
      remedy: 'Install @deepseek-ai/dsh (>=0.3.0-rc.4) or set DSH_BIN=/path/to/dsh.',
    })
  }

  // 4. DEEPSEEK_API_KEY 检查（--probe-mock 模式下不强求真实密钥，降为 advisory）
  const dshHome = options.dshHome ?? env.DSH_HOME ?? join(homedir(), '.dsh')
  const hasKeyEnv = typeof env.DEEPSEEK_API_KEY === 'string' && env.DEEPSEEK_API_KEY.trim().length > 0
  const hasCredFile = existsSync(join(dshHome, '.credentials.yaml'))
  const hasCredentials = hasKeyEnv || hasCredFile
  checks.push({
    id: 'credentials',
    ok: hasCredentials,
    severity: options.probeMock === true ? 'advisory' : 'required',
    detail: hasCredentials
      ? (hasKeyEnv ? 'DEEPSEEK_API_KEY env present' : `.credentials.yaml present under ${dshHome}`)
      : 'Neither DEEPSEEK_API_KEY nor DSH_HOME/.credentials.yaml is configured',
    ...(hasCredentials ? {} : { remedy: 'Export DEEPSEEK_API_KEY or configure $DSH_HOME/.credentials.yaml.' }),
  })

  // 5. 可选 --probe-mock：在临时目录实测 profile 自举 + ResearchService 完整状态机
  if (options.probeMock === true && resolvedPackSource !== undefined) {
    const scratch = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-probe-'))
    try {
      const profile = ensureSdkProfile({
        dshHome: join(scratch, 'home'),
        packSource: resolvedPackSource,
      })
      const runner = new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] })
      const service = new ResearchService({ jobsRoot: join(scratch, 'jobs'), runner })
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
      await service.dispose()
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
