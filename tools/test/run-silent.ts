#!/usr/bin/env node
// run-silent.ts — 测试输出背压包装（绿灯单行汇总、失败全量倾倒 + 日志落盘、0 用例/skipped 强判红）。
// 消费 checks/lib/test-infra/run-silent-core.ts；支持默认全量（spec + checks + vendor + mcp）与按文件列表窄跑。

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluateSilentRun } from '../../checks/lib/test-infra/run-silent-core.ts'
import { formatWorkerBudgetNotice, lowerProcessPriority, vitestWorkerBudget } from '../../checks/lib/test-infra/worker-budget.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const LOG_DIR = join(ROOT, 'runtime', 'smoke-workspace')
const LAST_LOG = join(LOG_DIR, 'run-silent.last.log')

type OnlyMode = 'all' | 'spec' | 'checks' | 'vendor' | 'mcp' | 'files'

interface SilentArgs {
  label: string
  namePattern: string | null
  logFile: string
  onlyMode: OnlyMode
  files: string[]
}

function parseArgs(argv: string[]): SilentArgs {
  let label = 'pnpm test'
  let namePattern: string | null = null
  let logFile = LAST_LOG
  let onlyMode: OnlyMode = 'all' // 'all' | 'spec' | 'checks' | 'vendor' | 'mcp' | 'files'
  const files: string[] = []

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === undefined) continue
    // 取下一个 token 作值：缺席/空串 = 不当值（该 flag 落入未知选项 → exit 2，与原判据一致）。
    const raw = argv[i + 1]
    const next: string | null = raw === undefined || raw === '' ? null : raw
    if (a === '--spec') onlyMode = 'spec'
    else if (a === '--checks') onlyMode = 'checks'
    else if (a === '--vendor') onlyMode = 'vendor'
    else if (a === '--mcp') onlyMode = 'mcp'
    else if (a.startsWith('--label=')) label = a.slice('--label='.length)
    else if (a === '--label' && next !== null) { label = next; i += 1 }
    else if (a.startsWith('--test-name-pattern=')) namePattern = a.slice('--test-name-pattern='.length)
    else if (a === '--test-name-pattern' && next !== null) { namePattern = next; i += 1 }
    else if (a.startsWith('--log=')) logFile = resolve(ROOT, a.slice('--log='.length))
    else if (a === '--log' && next !== null) { logFile = resolve(ROOT, next); i += 1 }
    else if (a === '--') { files.push(...argv.slice(i + 1)); onlyMode = 'files'; break }
    else if (a.startsWith('-')) {
      console.error(`run-silent: 未知选项 ${a}`)
      process.exit(2)
    } else {
      files.push(a)
      onlyMode = 'files'
    }
  }
  return { label, namePattern, logFile, onlyMode, files }
}

function runVitest({
  files,
  projects,
  namePattern,
  maxWorkers,
}: {
  files: string[]
  projects: readonly string[] | undefined
  namePattern: string | null
  maxWorkers: number
}) {
  const localVitest = join(ROOT, 'node_modules', '.bin', 'vitest')
  const useLocalBin = existsSync(localVitest)
  const vitestArgs = ['run', `--maxWorkers=${maxWorkers}`]
  for (const project of projects ?? []) vitestArgs.push('--project', project)
  if (namePattern) vitestArgs.push('-t', namePattern)
  vitestArgs.push(...files)
  const command = useLocalBin ? localVitest : 'pnpm'
  const args = useLocalBin ? vitestArgs : ['exec', 'vitest', ...vitestArgs]
  return spawnSync(command, args, {
    cwd: ROOT,
    env: { ...process.env, NO_COLOR: '1' },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  mkdirSync(dirname(args.logFile), { recursive: true })
  const priority = lowerProcessPriority()
  const maxWorkers = vitestWorkerBudget()

  const chunks = []
  let finalExit = 0

  if (args.onlyMode === 'files') {
    if (args.files.length === 0) {
      console.error('run-silent: 未传入测试文件路径')
      process.exit(2)
    }
    const r = runVitest({ files: args.files, projects: undefined, namePattern: args.namePattern, maxWorkers })
    chunks.push(r.stdout || '', r.stderr || '')
    if ((r.status ?? 1) !== 0) finalExit = r.status ?? 1
  } else {
    const projects = args.onlyMode === 'spec'
      ? ['spec']
      : args.onlyMode === 'checks'
        ? ['checks']
        : args.onlyMode === 'vendor'
          ? ['vendor']
          : args.onlyMode === 'mcp'
            ? ['mcp']
            : ['spec', 'checks', 'vendor', 'mcp']
    const r = runVitest({ files: [], projects, namePattern: args.namePattern, maxWorkers })
    chunks.push(r.stdout || '', r.stderr || '')
    if ((r.status ?? 1) !== 0) finalExit = r.status ?? 1
  }

  const notice = formatWorkerBudgetNotice(maxWorkers, undefined, priority.priority)
  const output = chunks.join('\n')
  const logContent = `${notice}\n${output}`
  writeFileSync(args.logFile, logContent, 'utf8')

  const label = args.onlyMode === 'files' && args.label === 'pnpm test'
    ? `scoped(${args.files.length})`
    : args.label
  const verdict = evaluateSilentRun({ exitCode: finalExit, output, label })
  if (verdict.ok) {
    console.log(verdict.summaryLine)
    process.exit(0)
  }

  process.stderr.write(`${logContent}\n`)
  console.error(`${verdict.summaryLine}\nlog: ${args.logFile}`)
  process.exit(1)
}

main()
