// checks/lib/shared/probe-index.ts — 探针索引的纯函数（扫描/解析/渲染）。
//
// 为什么存在：根 `probes/` 的目录清单是唯一事实源，但「有哪些、证明什么」需要一张可读索引；
// 手维护表一定会漂（company 的教训 = 手写清单漏项）。本件把「递归扫描目录 + 读头注 + 按域分组
// 渲染表格」做成纯函数，CLI（probes/_index.ts）只负责 --write/--check；门禁（probe-registry）
// 只比较生成物与目录。索引不复制判据/不证明全文——那两段是头注的事实，索引只列一行摘要。
//
// 域 = 第一级子目录（behavior/ / browser/ / stream/ ...）；域内平铺 `<mechanism>-probe.ts`。
// 头注协议（必填六字段）：状态 / 一句话 / 何时跑 / 档位 / 判据 / 不证明；
// `为什么存在` 推荐。字段解析只读首个匹配行；多行值不进入索引（避免第二份长文）。
import { readFileSync, readdirSync } from 'node:fs'
import type { Dirent } from 'node:fs'
import { join } from 'node:path'

/** 头注必填字段（顺序即索引/门禁的报错顺序）。 */
export const REQUIRED_FIELDS = ['状态', '一句话', '何时跑', '档位', '判据', '不证明']

/** 可选字段（推荐写，门禁不拦）。 */
export const OPTIONAL_FIELDS = ['为什么存在']

/** 不是探针的目录内工具（按文件名跳过，任意层）。 */
export const NON_PROBE_FILES = new Set(['_index.ts'])

/** 非面驱动（按相对路径跳过：同名的真探针不受影响）。stream tee 是预载仪器，不判 PASS/FAIL。 */
export const NON_PROBE_PATHS = new Set(['stream/llm-stream-tee.cjs'])

/** 没有域目录时的分组名。 */
export const UNGROUPED = '（未分组）'

const FIELD_RE = /^\/\/\s*(探针|状态|一句话|何时跑|档位|判据|不证明|为什么存在)\s*[:：]\s*(.*)$/

/** 头注字段表（字段名 → 值；只收首次出现的行）。 */
export type ProbeHeaderFields = Record<string, string>

/** 一支探针的索引条目（file 相对扫描根；text = 全文）。 */
export interface ProbeEntry {
  file: string
  text: string
  fields: ProbeHeaderFields
}

/**
 * 递归列出探针文件（`*.ts` / `*.cjs`，跳过任意层的 `_index.ts`），返回相对 dir 的路径。
 * 目录不存在返回空数组；调用方决定防空语料怎么报。
 */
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

/**
 * 从头注前 16 行解析字段。只取每个字段首次出现的行；返回扁平对象。
 * `探针` 字段是标题行（可选），其余见 REQUIRED_FIELDS / OPTIONAL_FIELDS。
 */
export function parseProbeHeader(text: string): ProbeHeaderFields {
  const fields: ProbeHeaderFields = {}
  for (const line of String(text).split('\n').slice(0, 16)) {
    const match = FIELD_RE.exec(line)
    if (!match) continue
    const key = match[1]
    const value = match[2]
    if (key === undefined || value === undefined) continue
    if (!(key in fields)) fields[key] = value.trim()
  }
  return fields
}

/** 返回缺失的必填字段（保持 REQUIRED_FIELDS 顺序）。 */
export function missingProbeFields(fields: ProbeHeaderFields): string[] {
  return REQUIRED_FIELDS.filter(key => !fields[key])
}

/** 域 = 相对路径第一段；没有子目录归 UNGROUPED。 */
export function domainOf(file: string): string {
  const parts = String(file).split('/')
  const first = parts[0]
  return parts.length > 1 && first !== undefined ? first : UNGROUPED
}

/**
 * 渲染索引 Markdown。`entries` = [{ file, fields }]；按域分组、组内按文件名排序。
 * 只列一行摘要；表格管道转义，避免字段里的 `|` 破表。
 */
export function renderProbeIndex(entries: readonly ProbeEntry[]): string {
  const cell = (value: string | undefined): string => String(value ?? '').replace(/\|/g, '\\|').trim()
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

/** 扫描目录并返回 [{ file, fields, text }]；目录为空返回 []。 */
export function scanProbeEntries(dir: string): ProbeEntry[] {
  return listProbeFiles(dir).map((file) => {
    const text = readFileSync(join(dir, file), 'utf8')
    return { file, text, fields: parseProbeHeader(text) }
  });
}
