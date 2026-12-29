// tests/pack/template-files-helpers.ts —— run bundle 模板集的读取缝（非 spec，不进入发现面）。
//
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PACK } from './preset-helpers.ts'
export const TEMPLATES_DIR = join(PACK, 'content', 'templates', 'run')
export const CORE_TEMPLATES = [
  'claims.json',
  'delivered.json',
  'evidence-entry.md',
  'final.md',
  'findings.md',
  'leads.md',
  'plan.md',
  'protocol.json',
  'question.md',
  'run.md',
  'topics.md',
  'verdicts.json',
]
export function templateFiles() {
  return readdirSync(TEMPLATES_DIR)
    .filter(name => /\.(md|json)$/.test(name))
    .sort()
}
export function templateText(name: string): string {
  return readFileSync(join(TEMPLATES_DIR, name), 'utf8')
}
