#!/usr/bin/env node
// `pnpm dsh` 的隔离入口：在 vendor CLI 动态载入前设置 DSH_HOME。
// 这使「源 env.sh 后 export 的 DSH_HOME」不再是正确隔离的唯一保证。
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolveDshHomeForRun } from '../../checks/lib/channel/dev-home.ts'

function hasRunCli(value: unknown): value is { readonly runCli: () => Promise<void> } {
  return typeof value === 'object' && value !== null && 'runCli' in value && typeof value.runCli === 'function'
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const home = resolveDshHomeForRun({ repoRoot: ROOT, env: process.env, processCwd: process.cwd() })
process.env.DSH_HOME = home
process.env.DSH_DEV_HOME = home
const cliModule: unknown = await import(pathToFileURL(join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')).href)
if (!hasRunCli(cliModule)) {
  throw new Error('run-dsh: vendor CLI entry did not export runCli()')
}
await cliModule.runCli()
