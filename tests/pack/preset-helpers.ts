// tests/pack/preset-helpers.ts — preset YAML 的读取缝（非 spec，不进入默认测试发现面）。
//
// 为什么单独成文件：preset 是 `!!js` 表达式 + `config.plugins` 嵌套结构的 YAML；把 schema 与
// group 展开逻辑各抄一份，抄错一次测试就会静默少看一半行。参照 company 仓 tests/presets/preset-yaml.ts：
// 模型（期望）住测试，观测从同一份解析器出来。
//
// 不是测试：文件名不带 `.spec.mjs`，`pnpm test` 的递归 glob 不会选中本文件。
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
// DSH preset 用 `!!js` 表达式；测试只把它当字符串，不求值。
const SCHEMA = yaml.DEFAULT_SCHEMA.extend([
  new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (data: unknown) => data }),
])

/** 盘上角色清单（单一事实源 = presets/*.patch.yml；workers/ 不计入角色）。 */
export function presetRoles() {
  return readdirSync(PRESETS)
    .filter(name => name.endsWith('.patch.yml'))
    .map(name => name.replace(/\.patch\.yml$/, ''))
    .sort()
}

/** 盘上 worker profile 清单（D47；非研究角色，单独目录）。 */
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

/** 递归展开 group 行：`config` 是数组时才是子行（普通行的 config 对象不展开）。 */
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

/** 按行 id 找一行（含 group 子行）。 */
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

/** 读一个 worker profile（workers/<id>.patch.yml）。 */
export function loadWorker(id: string) {
  const raw = readFileSync(join(WORKERS, `${id}.patch.yml`), 'utf8')
  const plugins = extractAgentPresetPlugins(raw, id)
  return { role: id, raw, plugins, rows: flattenPlugins(plugins) }
}

/** 读一个 preset，返回 config.plugins 与展开后的全部行。 */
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

/** 一个角色自己的 skill 目录名（盘上事实，字典序）。 */
export function skillsOf(role: string) {
  const dir = join(PRESETS, role, 'skills')
  return readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort()
}

/** bundle 层 patch（顶层行：replace 行 + insert 行）。 */
export const BUNDLE_PATCH = join(PACK, 'cordis.patch.yml')

/**
 * 读任意 patch 文件并摊平所有带 `id` 的行（bundle 的顶层行与 `insert:` 子行）。
 * `config` 子树不进入（那里是插件参数，不是行）。
 */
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
