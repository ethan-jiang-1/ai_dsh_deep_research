#!/usr/bin/env node
/**
 * index.ts — `dsh-deep-research-mcp` CLI 入口（`serve --stdio` | `serve --http` | `doctor`）。
 *
 * 进程卫生铁律（N7/D8）：
 *   - `stdio` 模式下监听 `process.stdin` `end`/`close`、`transport.onclose` 以及 `SIGINT`/`SIGTERM`，
 *     自动触发 `service.dispose()` 收割全部底层 DSH worker 子进程，确保零孤儿残留；
 *   - `stdio` 模式下严禁向 `stdout` 打印任何非 MCP JSON-RPC 日志（所有诊断日志只走 `stderr`）。
 */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio'
import { isDirectEntry } from './cli-entry.ts'
import { runDoctor } from './doctor.ts'
import { FakeResearchRunner } from './fake-runner.ts'
import { startHttpMcpServer } from './http-server.ts'
import { SdkResearchRunner } from './sdk-runner.ts'
import { ResearchService } from './service.ts'
import { createResearchMcpServer } from './tools.ts'
import type { ResearchRunner } from './types.ts'

export {
  ArtifactReadError,
  extractMarkdownOutline,
  extractMarkdownSection,
  inspectBundleState,
  listEvidenceFilenames,
  MAX_ARTIFACT_READ_BYTES,
  normalizeEvidenceFilename,
  paginateArtifactText,
  PARTIAL_UNVERIFIED_BANNER,
  readBundleFileSafe,
  resolveBundleDir,
} from './artifacts.ts'
export { ensureSdkProfile, resolveInstalledPackDir } from './bootstrap.ts'
export { runDoctor, renderHttpOverlayYaml, renderStdioOverlayYaml } from './doctor.ts'
export { FakeResearchRunner } from './fake-runner.ts'
export { inspectWorkspaceReadiness, resolveHitlQuestion } from './hitl-resolver.ts'
export { startHttpMcpServer, verifyBearerToken } from './http-server.ts'
export { buildScrubbedChildEnv, isProcessAlive, SdkJsonRpcClient } from './sdk-client.ts'
export { StdioMcpClient } from './stdio-client.ts'
export { harvestWorkspaceReport, SdkResearchRunner } from './sdk-runner.ts'
export { computeRequestFingerprint, JOB_ID_RE, ResearchService, ResearchServiceError } from './service.ts'
export {
  ANSWER_INPUT_WIRE_SCHEMA,
  ANSWER_OUTPUT_WIRE_SCHEMA,
  AnswerInputSchema,
  CANONICAL_TOOL_DEFINITIONS,
  createResearchMcpServer,
  DEFAULT_STATUS_WAIT_SECONDS,
  INQUIRE_INPUT_WIRE_SCHEMA,
  INQUIRE_OUTPUT_WIRE_SCHEMA,
  InquireInputSchema,
  LIST_INPUT_WIRE_SCHEMA,
  LIST_OUTPUT_WIRE_SCHEMA,
  ListInputSchema,
  MCP_PACKAGE_VERSION,
  MCP_TOOL_NAMES,
  REPORT_INPUT_WIRE_SCHEMA,
  REPORT_OUTPUT_WIRE_SCHEMA,
  ReportInputSchema,
  sanitizePublicError,
  STATUS_INPUT_WIRE_SCHEMA,
  STATUS_OUTPUT_WIRE_SCHEMA,
  StatusInputSchema,
  TOOL_SCHEMA_DIGEST,
} from './tools.ts'
export type * from './types.ts'

interface ParsedCli {
  readonly command: 'serve' | 'doctor' | 'help'
  readonly flags: Record<string, string | boolean>
}

/** 布尔 flag 名（BUG-978：`--flag=true|1|false|0` 必须归一为 boolean，不能静默当字符串假值）。 */
const BOOLEAN_FLAGS = new Set([
  'http',
  'stdio',
  'expose-local-paths',
  'probe-mock',
  'fake-runner',
  'fake-clarification',
  'no-configure-web',
])

function normalizeBooleanFlagValue(name: string, raw: string): boolean {
  const normalized = raw.trim().toLowerCase()
  if (normalized === 'true' || normalized === '1') return true
  if (normalized === 'false' || normalized === '0') return false
  throw new Error(`invalid boolean value for --${name}: ${JSON.stringify(raw)} (expected true|false|1|0)`)
}

export function parseArgs(argv: readonly string[]): ParsedCli {
  const args = [...argv]
  let command: 'serve' | 'doctor' | 'help' = 'serve'
  const first = args[0]
  if (first === 'serve' || first === 'doctor' || first === 'help' || first === '--help' || first === '-h') {
    args.shift()
    command = first === '--help' || first === '-h' ? 'help' : first
  }
  const flags: Record<string, string | boolean> = {}
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i]
    if (token === undefined) continue
    if (!token.startsWith('--')) continue
    const eq = token.indexOf('=')
    if (eq > 0) {
      const key = token.slice(2, eq)
      const raw = token.slice(eq + 1)
      flags[key] = BOOLEAN_FLAGS.has(key) ? normalizeBooleanFlagValue(key, raw) : raw
    } else {
      const key = token.slice(2)
      const next = args[i + 1]
      if (next !== undefined && !next.startsWith('--')) {
        flags[key] = BOOLEAN_FLAGS.has(key) ? normalizeBooleanFlagValue(key, next) : next
        i += 1
      } else {
        flags[key] = true
      }
    }
  }
  return { command, flags }
}

function stringFlag(flags: Record<string, string | boolean>, name: string): string | undefined {
  const value = flags[name]
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined
}

function numberFlag(flags: Record<string, string | boolean>, name: string, envVal: string | undefined, fallback: number, min: number): number {
  const raw = stringFlag(flags, name) ?? envVal
  if (raw === undefined) return fallback
  const n = Number(raw)
  return Number.isFinite(n) && n >= min ? Math.trunc(n) : fallback
}

function buildRunner(flags: Record<string, string | boolean>): ResearchRunner {
  if (flags['fake-runner'] === true || process.env.DSH_MCP_FAKE_RUNNER === '1') {
    const askClarification = flags['fake-clarification'] === true || process.env.DSH_MCP_FAKE_CLARIFICATION === '1'
    const delayMs = numberFlag(flags, 'fake-delay-ms', process.env.DSH_MCP_FAKE_DELAY_MS, 0, 0)
    return new FakeResearchRunner({
      askClarification,
      stepDelayMs: delayMs,
    })
  }
  const dshCommand = stringFlag(flags, 'dsh-bin') ?? process.env.DSH_BIN ?? 'dsh'
  const dshHome = resolve(stringFlag(flags, 'dsh-home') ?? process.env.DSH_HOME ?? join(homedir(), '.dsh'))
  const packSource = stringFlag(flags, 'pack-source') ?? process.env.DSH_MCP_PACK_SOURCE
  const baseUrl = stringFlag(flags, 'base-url') ?? process.env.DEEPSEEK_BASE_URL
  const apiKey = process.env.DEEPSEEK_API_KEY
  const model = stringFlag(flags, 'model') ?? process.env.DSH_MCP_MODEL ?? 'deepseek-v4-flash'
  return new SdkResearchRunner({
    dshCommand,
    dshHome,
    ...(packSource !== undefined ? { packSource } : {}),
    ...(baseUrl !== undefined ? { baseUrl } : {}),
    ...(apiKey !== undefined ? { apiKey } : {}),
    model,
    configureDeepResearchWeb: flags['no-configure-web'] !== true,
  })
}

async function runCli(argv: readonly string[]): Promise<void> {
  let parsed: ParsedCli
  try {
    parsed = parseArgs(argv)
  } catch (error) {
    process.stderr.write(`dsh-deep-research-mcp: ${error instanceof Error ? error.message : String(error)}\n`)
    process.exitCode = 2
    return
  }
  const { command, flags } = parsed
  if (command === 'help') {
    process.stderr.write([
      'Usage: dsh-deep-research-mcp <serve|doctor> [options]',
      '',
      'Commands:',
      '  serve --stdio [options]       Run MCP server over stdio (default)',
      '  serve --http [options]        Run Streamable HTTP MCP server (default 127.0.0.1)',
      '  doctor [options]              Verify environment and print DSH MCP overlay YAML',
      '',
      'Options:',
      '  --jobs-root <dir>             Directory for job.json and per-job workspaces',
      '  --dsh-home <dir>              Isolated DSH_HOME for deep-research-sdk profile',
      '  --dsh-bin <path>              Explicit dsh executable path',
      '  --pack-source <dir|tgz>       Explicit dsh-deep-research-pack directory or tarball',
      '  --max-concurrent <n>          Maximum concurrent research jobs (default 2)',
      '  --max-queued <n>              Maximum queued waiting jobs before QUEUE_SATURATED (default 20)',
      '  --job-ttl-hours <n>           Retention TTL in hours for terminal jobs (default 168)',
      '  --max-retained-jobs <n>       Maximum retained terminal jobs (default 200)',
      '  --expose-local-paths          Include host localPaths in research_report (default false)',
      '  --host <addr>                 HTTP bind host (default 127.0.0.1)',
      '  --port <n>                    HTTP bind port (default 3456; 0 for ephemeral)',
      '  --token-env <VAR>             Env var holding required HTTP Bearer token (default DSH_MCP_AUTH_TOKEN)',
      '  --allowed-origins <csv>       Comma-separated Origin allowlist for HTTP mode',
      '  --allowed-hosts <csv>         Comma-separated extra Host header allowlist for HTTP mode',
      '  --probe-mock                  (doctor) Run in-memory state machine & profile bootstrap probe',
      '  --fake-runner                 (serve) Use deterministic in-memory FakeResearchRunner for sandbox/testing',
      '  --no-configure-web            (serve) Skip explicit searchProvider/fetchProvider in SDK overlay',
      '',
      'Boolean options accept --flag, --flag=true, --flag=1, --flag=false, and --flag=0.',
      '',
    ].join('\n'))
    return
  }

  if (command === 'doctor') {
    const dshBin = stringFlag(flags, 'dsh-bin')
    const dshHome = stringFlag(flags, 'dsh-home')
    const packSource = stringFlag(flags, 'pack-source')
    const report = await runDoctor({
      ...(dshBin !== undefined ? { dshBin } : {}),
      ...(dshHome !== undefined ? { dshHome } : {}),
      ...(packSource !== undefined ? { packSource } : {}),
      probeMock: flags['probe-mock'] === true,
    })
    for (const item of report.checks) {
      const tag = item.ok ? 'PASS' : (item.severity === 'required' ? 'FAIL' : 'WARN')
      process.stdout.write(`${tag}  ${item.id}: ${item.detail}\n`)
      if (!item.ok && item.remedy !== undefined) {
        process.stdout.write(`      remedy: ${item.remedy}\n`)
      }
    }
    if (report.ok) {
      process.stdout.write('\n--- DSH stdio overlay (copy into your consumer profile) ---\n')
      process.stdout.write(report.stdioOverlayYaml)
      process.stdout.write('\n--- DSH Streamable HTTP overlay ---\n')
      process.stdout.write(report.httpOverlayYaml)
    }
    process.exitCode = report.exitCode
    return
  }

  const jobsRoot = resolve(
    stringFlag(flags, 'jobs-root')
      ?? process.env.DSH_MCP_JOBS_ROOT
      ?? join(stringFlag(flags, 'dsh-home') ?? process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'deep-research-mcp-jobs'),
  )
  const useHttp = flags.http === true
  const exposeLocalPaths = flags['expose-local-paths'] === true
  if (useHttp && exposeLocalPaths) {
    process.stderr.write('dsh-deep-research-mcp: WARNING --expose-local-paths is enabled in HTTP mode; remote callers will see host paths.\n')
  }

  const runner = buildRunner(flags)
  const service = new ResearchService({
    jobsRoot,
    runner,
    maxConcurrentJobs: numberFlag(flags, 'max-concurrent', process.env.DSH_MCP_MAX_CONCURRENT, 2, 1),
    maxQueuedJobs: numberFlag(flags, 'max-queued', process.env.DSH_MCP_MAX_QUEUED, 20, 1),
    jobTtlHours: numberFlag(flags, 'job-ttl-hours', process.env.DSH_MCP_JOB_TTL_HOURS, 168, 0),
    maxRetainedJobs: numberFlag(flags, 'max-retained-jobs', process.env.DSH_MCP_MAX_RETAINED_JOBS, 200, 1),
    exposeLocalPaths,
  })

  if (useHttp) {
    const tokenEnv = stringFlag(flags, 'token-env') ?? 'DSH_MCP_AUTH_TOKEN'
    const authToken = process.env[tokenEnv] ?? ''
    if (authToken.trim().length < 8) {
      process.stderr.write(`dsh-deep-research-mcp: HTTP mode requires non-empty Bearer token in env ${tokenEnv} (>= 8 chars)\n`)
      await service.dispose()
      process.exitCode = 2
      return
    }
    const host = stringFlag(flags, 'host') ?? '127.0.0.1'
    const port = numberFlag(flags, 'port', undefined, 3456, 0)
    const originsRaw = stringFlag(flags, 'allowed-origins') ?? ''
    const allowedOrigins = originsRaw.split(',').map(s => s.trim()).filter(Boolean)
    const hostsRaw = stringFlag(flags, 'allowed-hosts') ?? ''
    const allowedHosts = hostsRaw.split(',').map(s => s.trim()).filter(Boolean)
    const running = await startHttpMcpServer({
      service,
      host,
      port,
      authToken,
      allowedOrigins,
      allowedHosts,
    })
    let shuttingDownHttp = false
    const shutdown = async () => {
      if (shuttingDownHttp) return
      shuttingDownHttp = true
      await running.close()
      await service.dispose()
      process.exit(0)
    }
    process.once('SIGINT', () => { void shutdown() })
    process.once('SIGTERM', () => { void shutdown() })
    process.stderr.write(`dsh-deep-research-mcp: Streamable HTTP listening at ${running.url} (health: ${running.healthUrl})\n`)
    return
  }

  // Default: stdio mode
  const server = createResearchMcpServer(service)
  const transport = new StdioServerTransport()
  let shuttingDown = false
  const shutdownStdio = async () => {
    if (shuttingDown) return
    shuttingDown = true
    await server.close().catch(() => { /* @silent-catch: stdio 退出清理阶段关闭失败不阻塞 service.dispose() */ })
    await service.dispose()
    process.exit(0)
  }

  transport.onclose = () => { void shutdownStdio() }
  process.stdin.once('end', () => { void shutdownStdio() })
  process.stdin.once('close', () => { void shutdownStdio() })
  process.once('SIGINT', () => { void shutdownStdio() })
  process.once('SIGTERM', () => { void shutdownStdio() })

  await server.connect(transport)
}

if (isDirectEntry(import.meta.url)) {
  runCli(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`dsh-deep-research-mcp fatal: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`)
    process.exit(1)
  })
}
