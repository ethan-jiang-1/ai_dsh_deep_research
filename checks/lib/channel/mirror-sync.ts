// checks/lib/channel/mirror-sync.ts —— 漂移恢复快路径的分类判据（BUG-435 修法 A）。
//
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMain } from '../shared/cli-entry.ts'
const DOC_FILES = new Set(['README.md', 'README.zh.md', 'LICENSE'])
const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? value as Record<string, unknown> : null
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
export interface DriftPlan {
  client: string[]
  doc: string[]
  host: string[]
}
export function clientArtifactRel(packDir: string): string {
  const pkg: unknown = JSON.parse(readFileSync(join(packDir, 'package.json'), 'utf8'))
  const entry = asRecord(asRecord(pkg)?.exports)?.['./client']
  const target = typeof entry === 'string' ? entry : asRecord(entry)?.default
  if (typeof target !== 'string' || target === '') {
    throw new Error(`mirror-sync: ${packDir} exports["./client"] 缺席或无 default 字符串——无法定位 client 产物`)
  }
  return target.replace(/^\.\//, '')
}
export function classifyDrift({ packDir, driftRels }: { packDir: string, driftRels: string[] }): DriftPlan {
  const clientRel = clientArtifactRel(packDir)
  const plan: DriftPlan = { client: [], doc: [], host: [] }
  for (const rel of driftRels) {
    // BUG-1190：拒绝路径穿越、绝对路径与反斜杠，防写穿 $PROFDIR。
    if (rel === '' || rel.startsWith('/') || rel.startsWith('\\') || rel.includes('\\') || /^[A-Za-z]:/.test(rel) || rel.split('/').some(seg => seg === '' || seg === '.' || seg === '..')) {
      throw new Error(`mirror-sync: 非法漂移相对路径（拒绝越界同步）：${rel}`)
    }
    if (rel === clientRel) plan.client.push(rel)
    else if (DOC_FILES.has(rel) || rel.endsWith('.d.ts')) plan.doc.push(rel)
    else plan.host.push(rel)
  }
  return plan
}
if (isMain(import.meta.url)) {
  const packDir = process.argv[2]
  if (packDir === undefined) { console.error('usage: mirror-sync.ts <packDir> < drift-rels'); process.exit(2) }
  let text = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk: string) => { text += chunk })
  process.stdin.on('end', () => {
    const driftRels = text.split('\n').map(line => line.trim()).filter(Boolean)
    const plan = ((): DriftPlan => {
      try { return classifyDrift({ packDir, driftRels }) } catch (error) {
        console.error(messageOf(error)); process.exit(2)
      }
    })()
    for (const rel of plan.host) console.log(rel)
    process.exit(plan.host.length > 0 ? 1 : 0)
  })
}
