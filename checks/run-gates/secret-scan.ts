#!/usr/bin/env node
// secret-scan.ts — run bundle **交付物**里的高置信凭据形态（keyless，只读）。
import { resolve } from 'node:path'
import { evaluateSecretScan } from '../lib/shared/secret-scan.ts'
const args = process.argv.slice(2)
const KNOWN_FLAGS = new Set(['--allow-legacy', '--all'])
const unknownFlag = args.find(a => a.startsWith('--') && !KNOWN_FLAGS.has(a))
if (unknownFlag !== undefined) {
  console.error(`secret-scan: 未知参数 ${unknownFlag}（支持 --allow-legacy / --all）`)
  process.exit(2)
}
const bundleArg = args.find(a => !a.startsWith('--'))
const allowLegacy = args.includes('--allow-legacy')
const all = args.includes('--all')
if (bundleArg === undefined) {
  console.error('secret-scan: 需要 <bundleDir> [--allow-legacy] [--all]')
  process.exit(2)
}
const result = evaluateSecretScan(resolve(bundleArg), { all, allowLegacy })
for (const line of result.lines) console.log(line)
if (result.exitCode === 0) console.log(result.summary)
else console.error(result.summary)
process.exit(result.exitCode)
