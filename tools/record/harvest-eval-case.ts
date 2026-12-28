#!/usr/bin/env node
/**
 * harvest-eval-case.ts — 从真实研究 bundle 脱敏抽取去泄题 v2 `AiEvalCase` 骨架（keyless 纯 fs）。
 *
 * 用法：node tools/record/harvest-eval-case.ts --bundle research-workspace/drt_foo --seam synthesis --id syn-harvest-01 [--out <file>]
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { argvValue } from '../../checks/lib/shared/cli-entry.ts'
import { detectPromptLeakage, scrubHarvestedText, type CapabilitySeam } from '../../checks/lib/probes/eval-ai-core.ts'

const SEAMS = new Set<CapabilitySeam>(['analyst', 'synthesis', 'scout', 'reader'])
const bundleArg = argvValue('bundle', '')
const seamArg = argvValue('seam', '')
const idArg = argvValue('id', '')
const outArg = argvValue('out', '')

if (bundleArg === '' || !SEAMS.has(seamArg as CapabilitySeam) || idArg === '') {
  console.error('用法：node tools/record/harvest-eval-case.ts --bundle <drt_dir> --seam <analyst|synthesis|scout|reader> --id <case-id> [--out <file>]')
  process.exit(2)
}

const bundleAbs = resolve(bundleArg)
if (!existsSync(bundleAbs)) {
  console.error(`harvest-eval-case: bundle 不存在：${bundleAbs}`)
  process.exit(2)
}
const slug = basename(bundleAbs).startsWith('drt_') ? basename(bundleAbs) : `drt_${idArg.replace(/[^a-z0-9_-]/gi, '_')}`
const seam = seamArg as CapabilitySeam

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

const prompt = seam === 'reader'
  ? `请基于 \`${slug}/final/v1.md\` 提炼一份面向非技术负责人的简洁读者版 \`${slug}/final/readable.md\`。`
  : seam === 'scout'
    ? `请根据 \`${slug}/question.md\` 与已收集快照整理候选线索，写入 \`${slug}/leads.md\`。`
    : seam === 'analyst'
      ? `请依据 \`${slug}/topics.md\` 与本地材料整理可核查证据卡到 \`${slug}/evidence/t1-harvested.md\`。`
      : `请综合 \`${slug}/\` 下现有证据撰写最终工作稿 \`${slug}/final.md\`。`

const SEAM_DEFAULTS: Readonly<Record<string, { role: string; skill: string; out: string }>> = {
  analyst: { role: 'analyst', skill: 'evidence-extraction', out: 'evidence/t1-harvested.md' },
  synthesis: { role: 'lead', skill: 'synthesis', out: 'final.md' },
  scout: { role: 'scout', skill: 'lead-mapping', out: 'leads.md' },
  reader: { role: 'lead', skill: 'reader-final', out: 'final/readable.md' },
}
const defaults = SEAM_DEFAULTS[seam]
if (defaults === undefined) {
  console.error(`harvest-eval-case: 未知 seam=${seam}`)
  process.exit(2)
}

const evalCase = {
  id: idArg,
  seam,
  capability: `${seam}-harvested`,
  role: defaults.role,
  expectedSkill: defaults.skill,
  checkMode: 'artifact' as const,
  bundleSlug: slug,
  outputRelPath: defaults.out,
  seedFiles,
  prompt,
  checks: {
    mustContainGroups: [],
    mustNotMatch: [],
  },
}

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
