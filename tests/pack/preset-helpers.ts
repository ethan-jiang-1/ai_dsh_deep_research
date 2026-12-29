// tests/pack/preset-helpers.ts — preset YAML 的读取缝（非 spec，不进入默认测试发现面）。
//
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
export const PACK = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'packages', 'deep-research-pack')
const PRESETS = join(PACK, 'presets')
const WORKERS = join(PACK, 'workers')
interface JsYamlModule {
  DEFAULT_SCHEMA: {
    extend(types: readonly unknown[]): unknown
  }
  Type: new (tag: string, options: { kind: string; construct: (data: unknown) => unknown }) => unknown
  load(input: string, options?: { schema?: unknown }): unknown
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function isJsYamlModule(value: unknown): value is JsYamlModule {
  if (!isRecord(value)) return false
  if (typeof value['Type'] !== 'function' || typeof value['load'] !== 'function') return false
  const defaultSchema = value['DEFAULT_SCHEMA']
  return isRecord(defaultSchema) && typeof defaultSchema['extend'] === 'function'
}
function loadJsYaml(): JsYamlModule {
  const loaded: unknown = createRequire(join(PACK, '..', '..', 'vendor', 'dsh', 'package.json'))('js-yaml')
  if (!isJsYamlModule(loaded)) throw new Error('preset-helpers: failed to load js-yaml')
  return loaded
}
const yaml = loadJsYaml()
const SCHEMA = yaml.DEFAULT_SCHEMA.extend([
  new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (data: unknown) => data }),
])
export function presetRoles() {
  return readdirSync(PRESETS)
    .filter(name => name.endsWith('.patch.yml'))
    .map(name => name.replace(/\.patch\.yml$/, ''))
    .sort()
}
export function workerPresets() {
  try {
    return readdirSync(WORKERS)
      .filter(name => name.endsWith('.patch.yml'))
      .map(name => name.replace(/\.patch\.yml$/, ''))
      .sort()
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') return []
    throw error
  }
}
export interface PresetRow {
  id?: string
  name?: string
  disabled?: boolean
  config?: unknown
  [key: string]: unknown
}
function isPresetRow(value: unknown): value is PresetRow {
  return isRecord(value)
}
function flattenPlugins(plugins: PresetRow[]): PresetRow[] {
  const out: PresetRow[] = []
  const walk = (rows: PresetRow[]) => {
    for (const row of rows) {
      out.push(row)
      if (Array.isArray(row.config)) {
        walk(row.config.filter((item): item is PresetRow => isPresetRow(item)))
      }
    }
  }
  walk(plugins)
  return out
}
export function rowById(rows: PresetRow[], id: string): PresetRow | undefined {
  return rows.find(row => row?.id === id)
}
function extractAgentPresetPlugins(raw: string, label: string): PresetRow[] {
  const docs: unknown = yaml.load(raw, { schema: SCHEMA })
  let first: unknown
  if (Array.isArray(docs)) {
    for (const item of docs) {
      first = item
      break
    }
  }
  const insert = isRecord(first) ? first['insert'] : undefined
  const row = Array.isArray(insert)
    ? insert.find((item): item is PresetRow => isPresetRow(item) && item.name === '@deepseek-ai/dsh-agent-preset')
    : undefined
  if (row === undefined) throw new Error(`${label}: 缺 @deepseek-ai/dsh-agent-preset 行`)
  const rawPlugins = isRecord(row.config) ? row.config['plugins'] : undefined
  if (!Array.isArray(rawPlugins)) throw new Error(`${label}: config.plugins 不是数组`)
  return rawPlugins.filter((item): item is PresetRow => isPresetRow(item))
}
export function loadWorker(id: string) {
  const raw = readFileSync(join(WORKERS, `${id}.patch.yml`), 'utf8')
  const plugins = extractAgentPresetPlugins(raw, id)
  return { role: id, raw, plugins, rows: flattenPlugins(plugins) }
}
export function loadPreset(role: string) {
  const raw = readFileSync(join(PRESETS, `${role}.patch.yml`), 'utf8')
  const plugins = extractAgentPresetPlugins(raw, role)
  return {
    role,
    raw,
    plugins,
    rows: flattenPlugins(plugins),
  }
}
export function skillsOf(role: string) {
  const dir = join(PRESETS, role, 'skills')
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()
}
export const BUNDLE_PATCH = join(PACK, 'cordis.patch.yml')
export function loadPatchRows(file: string): PresetRow[] {
  const doc: unknown = yaml.load(readFileSync(file, 'utf8'), { schema: SCHEMA })
  const rows: PresetRow[] = []
  const walk = (node: unknown, insideConfig = false) => {
    if (Array.isArray(node)) { for (const item of node) walk(item, insideConfig); return }
    if (!isPresetRow(node)) return
    if (!insideConfig && typeof node.id === 'string') rows.push(node)
    for (const [key, value] of Object.entries(node)) walk(value, insideConfig || key === 'config')
  }
  walk(doc)
  return rows
}
