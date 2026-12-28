#!/usr/bin/env node
/**
 * harvest-eval-case.ts — 从真实研究 bundle 脱敏抽取去泄题 v2 `AiEvalCase` 骨架（keyless 纯 fs）。
 *
 * 用法：node tools/record/harvest-eval-case.ts --bundle research-workspace/drt_foo --seam synthesis --id syn-harvest-01 [--out <file>]
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'
import { detectPromptLeakage, scrubHarvestedText } from '../../checks/lib/probes/eval-ai-core.ts'
import { buildHarvestedAiEvalCase, isHarvestSeam } from '../../checks/lib/probes/harvest-eval-core.ts'

const bundleArg = argvValue('bundle', '')
const seamArg = argvValue('seam', '')
const idArg = argvValue('id', '')
const outArg = argvValue('out', '')

if (bundleArg === '' || !isHarvestSeam(seamArg) || idArg === '') {
  console.error('用法：node tools/record/harvest-eval-case.ts --bundle <drt_dir> --seam <analyst|synthesis|scout|reader> --id <case-id> [--out <file>]')
  process.exit(2)
}

const bundleAbs = resolve(bundleArg)
if (!existsSync(bundleAbs)) {
  console.error(`harvest-eval-case: bundle 不存在：${bundleAbs}`)
  process.exit(2)
}
const slug = basename(bundleAbs).startsWith('drt_') ? basename(bundleAbs) : `drt_${idArg.replace(/[^a-z0-9_-]/gi, '_')}`
const seam = seamArg

const readIf = (rel: string): string | null => {
  const abs = join(bundleAbs, rel)
  return existsSync(abs) ? scrubHarvestedText(readFileSync(abs, 'utf8')).slice(0, 6000) : null
}

const seedFiles: Record<string, string> = {}
for (const baseFile of ['question.md', 'topics.md']) {
  const txt = readIf(baseFile)
  if (txt !== null) seedFiles[baseFile] = txt
}
if (seam === 'synthesis' || seam === 'reader') {
  const evDir = join(bundleAbs, 'evidence')
  if (existsSync(evDir)) {
    for (const file of readdirSync(evDir).filter(f => f.endsWith('.md')).sort().slice(0, 6)) {
      const txt = readIf(join('evidence', file))
      if (txt !== null) seedFiles[`evidence/${file}`] = txt
    }
  }
}
if (seam === 'reader') {
  const canonical = readIf('final/v1.md') ?? readIf('final.md')
  if (canonical !== null) seedFiles['final/v1.md'] = canonical
}

const evalCase = buildHarvestedAiEvalCase({ id: idArg, seam, slug, seedFiles })

const leaks = detectPromptLeakage(evalCase)
if (leaks.length > 0) {
  console.error(`harvest-eval-case: 生成的 prompt 触发反泄题守卫：${leaks.join('; ')}`)
  process.exit(1)
}

const json = `${JSON.stringify(evalCase, null, 2)}\n`
if (outArg !== '') {
  mkdirSync(dirname(resolve(outArg)), { recursive: true })
  writeFileSync(resolve(outArg), json, 'utf8')
  console.log(`harvest-eval-case: 已写入 ${outArg}`)
} else {
  process.stdout.write(json)
}
