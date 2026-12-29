// workspace-parsers.ts — 从本仓 pnpm-lock.yaml 锁定的 node_modules/.pnpm 存储加载纯函数解析器
// （yaml@2 与 mdast-util-from-markdown@2），供 checks/lib 与 tests/ 契约验证使用。
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { isRecord } from '../shared/unknown-readers.ts'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PNPM_STORE = join(ROOT, 'node_modules', '.pnpm')
export function resolveLockedParserPath(dirPattern: RegExp, innerPath: string, label: string): string {
  if (!existsSync(PNPM_STORE)) {
    throw new Error(`workspace-parsers: 找不到 ${PNPM_STORE}——先执行 pnpm install`)
  }
  const matches = readdirSync(PNPM_STORE).filter(name => dirPattern.test(name)).sort()
  if (matches.length === 0) {
    throw new Error(`workspace-parsers: 本仓 .pnpm 未锁定 ${label}（${String(dirPattern)}）`)
  }
  const newest = matches[matches.length - 1]
  if (newest === undefined) {
    throw new Error(`workspace-parsers: 本仓 .pnpm 未锁定 ${label}（${String(dirPattern)}）`)
  }
  const target = resolve(PNPM_STORE, newest, innerPath)
  if (!target.startsWith(`${PNPM_STORE}/`) || !existsSync(target)) {
    throw new Error(`workspace-parsers: ${label} 入口缺失或越界：${target}`)
  }
  return target
}
const yamlEntry = resolveLockedParserPath(/^yaml@2\./, 'node_modules/yaml/dist/index.js', 'yaml@2')
const mdastEntry = resolveLockedParserPath(
  /^mdast-util-from-markdown@2\./,
  'node_modules/mdast-util-from-markdown/index.js',
  'mdast-util-from-markdown@2',
)
const isCallable = (value: unknown): value is (...args: readonly unknown[]) => unknown => typeof value === 'function'
const yamlMod: unknown = await import(pathToFileURL(yamlEntry).href)
const mdastMod: unknown = await import(pathToFileURL(mdastEntry).href)
type FromMarkdown = (input: string, opts?: Record<string, unknown>) => unknown
export interface YamlDocumentLike {
  readonly errors: ReadonlyArray<{ readonly message: string }>
  readonly contents: unknown
  toJS(opts?: { readonly maxAliasCount?: number }): unknown
}
export interface YamlVisitExtras {
  readonly Pair?: (key: unknown, pair: YamlPairLike) => void
  readonly Scalar?: (key: unknown, node: unknown) => void
  readonly Node?: (key: unknown, node: unknown) => void
  readonly Value?: (key: unknown, node: unknown) => void
}
export interface YamlPairLike {
  readonly key: unknown
  readonly value?: { readonly tag?: string | null } | null
}
export interface YamlApi {
  parse(text: string, opts?: Record<string, unknown>): unknown
  stringify(value: unknown, opts?: Record<string, unknown>): string
  parseDocument(text: string, opts?: { readonly uniqueKeys?: boolean; readonly prettyErrors?: boolean }): YamlDocumentLike
  visit(doc: YamlDocumentLike, visitor: YamlVisitExtras): void
  isScalar(node: unknown): boolean
}
const YAML_METHODS: readonly string[] = ['parse', 'stringify', 'parseDocument', 'visit', 'isScalar']
const isYamlApi = (value: unknown): value is YamlApi =>
  isRecord(value) && YAML_METHODS.every(name => isCallable(value[name]))
const isMdastApi = (value: unknown): value is { readonly fromMarkdown: FromMarkdown } =>
  isRecord(value) && isCallable(value.fromMarkdown)
if (!isYamlApi(yamlMod)) throw new Error(`workspace-parsers: ${yamlEntry} 不提供 yaml@2 API（缺 ${YAML_METHODS.join('/')}）`)
if (!isMdastApi(mdastMod)) throw new Error(`workspace-parsers: ${mdastEntry} 不导出 fromMarkdown`)
export const yaml: YamlApi = yamlMod
export const fromMarkdown: FromMarkdown = mdastMod.fromMarkdown
