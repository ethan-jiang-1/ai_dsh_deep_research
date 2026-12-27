#!/usr/bin/env node
// 类型逃逸账本只降不升：比较 base 提交与当前索引中的 checks/type-escape-baseline.json。
// pre-commit 用默认 --base HEAD；CI 可用 --base HEAD^ 对上一提交做独立复核。
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitEnv } from '../../checks/lib/repo/git-env.ts'
import { evaluateTypeEscapeRatchet, parseTypeEscapeLedger, TYPE_ESCAPE_LEDGER_PATH, type TypeEscapeLedger } from '../../checks/lib/repo/type-escape-ledger.ts'
import { isRecord } from '../../checks/lib/shared/unknown-readers.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const empty: TypeEscapeLedger = { version: 4, seamCaps: {}, waivers: [] }

function arg(name: string, fallback: string): string {
  const index = process.argv.indexOf(name)
  const value = index >= 0 ? process.argv[index + 1] : undefined
  return value !== undefined ? value : fallback
}

function git(args: readonly string[]): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  const result = spawnSync('git', args, { cwd: ROOT, env: gitEnv('index'), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  return { status: result.status ?? 1, stdout: result.stdout, stderr: result.stderr }
}

function blob(spec: string): { readonly ledger: TypeEscapeLedger; readonly legacy: boolean } | null {
  const result = git(['show', spec])
  if (result.status !== 0) return null
  const raw: unknown = JSON.parse(result.stdout)
  if (isRecord(raw) && (raw.version === 2 || raw.version === 3)) return { ledger: empty, legacy: true }
  return { ledger: parseTypeEscapeLedger(raw), legacy: false }
}

const baseRev = arg('--base', 'HEAD')
const allowMissingBase = process.argv.includes('--allow-missing-base')
const baseBlob = blob(`${baseRev}:${TYPE_ESCAPE_LEDGER_PATH}`)
const currentBlob = blob(`:${TYPE_ESCAPE_LEDGER_PATH}`)
const outcome = evaluateTypeEscapeRatchet({
  baseRev,
  allowMissingBase,
  base: baseBlob,
  current: currentBlob,
})
if (outcome.ok) console.log(outcome.message)
else console.error(outcome.message)
process.exit(outcome.exitCode)
