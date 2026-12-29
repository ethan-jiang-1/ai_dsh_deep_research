#!/usr/bin/env node
// secret-scan.ts — run bundle **交付物**里的高置信凭据形态（keyless，只读）。
//
// 默认只扫读者会拿到的面（final/、final.md、acceptance.md、delivered.json、manifest.json、
// audit.md、node-gate.md）；`--all` 才加 evidence/ 与研究过程件（证据里引用示例代码会误伤，
// 默认不把研究素材判红）。旧 bundle 可 `--allow-legacy` 只报告。
//
// 退出码：0 干净或显式豁免 / 1 发现高置信凭据 / 2 前置缺席（未跑 ≠ 通过）。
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
