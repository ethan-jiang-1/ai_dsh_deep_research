// checks/lib/shared/probe-index.ts — 探针索引的纯函数（扫描/解析/渲染）。
//
import { readFileSync, readdirSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { join } from 'node:path'
export const REQUIRED_FIELDS = ['状态', '一句话', '何时跑', '档位', '判据', '不证明']
export const OPTIONAL_FIELDS = ['为什么存在']
export const NON_PROBE_FILES = new Set(['_index.ts'])
export const NON_PROBE_PATHS = new Set(['stream/llm-stream-tee.cjs'])
export const UNGROUPED = '（未分组）'
const FIELD_RE = /^\/\/\s*(探针|状态|一句话|何时跑|档位|判据|不证明|为什么存在)\s*[:：]\s*(.*)$/
export type ProbeHeaderFields = Record<string, string>
export interface ProbeEntry {
  file: string
  text: string
  fields: ProbeHeaderFields
}
export function listProbeFiles(dir: string): string[] {
  const rels: string[] = []
  const walk = (current: string, prefix = ''): void => {
    let entries: Dirent[]
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      if (entry.isDirectory()) {
        walk(join(current, entry.name), `${prefix}${entry.name}/`)
        continue;
      }
      if (!entry.isFile()) continue
      if (!/\.(?:ts|cjs)$/.test(entry.name)) continue
      if (NON_PROBE_FILES.has(entry.name)) continue
      const rel = `${prefix}${entry.name}`
      if (NON_PROBE_PATHS.has(rel)) continue
      rels.push(rel)
    }
  }
  walk(dir)
  return rels.sort()
}
export function parseProbeHeader(text: string): ProbeHeaderFields {
  const fields: ProbeHeaderFields = {}
  for (const line of text.split('\n').slice(0, 16)) {
    const match = FIELD_RE.exec(line)
    if (!match) continue
    const key = match[1]
    const value = match[2]
    if (key === undefined || value === undefined) continue
    if (!(key in fields)) fields[key] = value.trim()
  }
  return fields
}
export function missingProbeFields(fields: ProbeHeaderFields): string[] {
  return REQUIRED_FIELDS.filter(key => !fields[key])
}
export function domainOf(file: string): string {
  const parts = file.split('/')
  const first = parts[0]
  return parts.length > 1 && first !== undefined ? first : UNGROUPED
}
export function renderProbeIndex(entries: readonly ProbeEntry[]): string {
  const cell = (value: string | undefined): string => (value ?? '').replace(/\|/g, '\\|').trim()
  const groups = new Map<string, ProbeEntry[]>()
  for (const entry of entries) {
    const domain = domainOf(entry.file)
    const existing = groups.get(domain)
    if (existing === undefined) groups.set(domain, [entry])
    else existing.push(entry)
  }
  const lines = [
    '# 探针索引（生成物，勿手改）',
    '',
    '> 生成器 = `probes/_index.ts --write`；事实源 = 每支探针头注；本表只答「有哪些、在哪」。',
    '> 指南 = [../docs/guides/probe-playbook.md](../docs/guides/probe-playbook.md)。',
  ]
  for (const domain of [...groups.keys()].sort()) {
    const rows = (groups.get(domain) ?? [])
      .sort((a, b) => a.file.localeCompare(b.file))
      .map(({ file, fields }) => [
        `[${file.split('/').pop()}](${file})`,
        cell(fields['一句话']),
        cell(fields['档位']),
        cell(fields['何时跑']),
        cell(fields['状态']),
      ])
    lines.push('', `## ${domain}/（${rows.length} 支）`, '', '| 探针 | 一句话 | 档位 | 何时跑 | 状态 |', '|---|---|---|---|---|')
    lines.push(...rows.map(row => `| ${row.join(' | ')} |`))
  }
  lines.push('')
  return lines.join('\n')
}
export function scanProbeEntries(dir: string): ProbeEntry[] {
  return listProbeFiles(dir).map((file) => {
    const text = readFileSync(join(dir, file), 'utf8')
    return { file, text, fields: parseProbeHeader(text) }
  });
}
