#!/usr/bin/env node
// measure-seam-ratio.ts — 机械度量：tests/ 对 deep-research-pack/src 的 import 中，有多少穿过公开 Seam。
//
// 定义（与 Wave 3 Note 一致）：公开 Seam = package.json exports 的源入口 + src/lib/run 的三份
// face-clean 深入口（run-bundle / run-delivery / run-client）+ src/public-api.ts 聚合面。
// 用法：node --import tsx/esm tools/record/measure-seam-ratio.ts   （低于 35% exit 1）
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
const PUBLIC = new Set([
  'index.ts', 'client/index.ts', 'content/index.ts', 'startup/index.ts', 'defaults/index.ts',
  'guards/index.ts', 'fetch-fallback/index.ts', 'method-library-tool.ts', 'review-readiness-tool.ts',
  'research-tools.ts', 'evidence-tool.ts', 'hitl.ts', 'domain.ts', 'public-api.ts',
  'lib/run/run-bundle.ts', 'lib/run/run-delivery.ts', 'lib/run/run-client.ts',
])

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const p = join(dir, ent.name)
    if (ent.isDirectory()) return walk(p)
    return /\.(ts|tsx|mjs)$/.test(ent.name) ? [p] : []
  })
}

let imports = 0
let publicImports = 0
for (const file of walk(join(ROOT, 'tests'))) {
  const text = readFileSync(file, 'utf8')
  for (const m of text.matchAll(/from\s+['"]([^'"]*?)packages\/deep-research-pack\/src\/([^'"]+)['"]/g)) {
    imports += 1
    if (PUBLIC.has(m[2] ?? '')) publicImports += 1
  }
}
const ratio = imports === 0 ? 0 : publicImports / imports
console.log(`public-seam import ratio: ${publicImports}/${imports} = ${(ratio * 100).toFixed(1)}% (target >=35%)`)
process.exit(ratio >= 0.35 ? 0 : 1)
