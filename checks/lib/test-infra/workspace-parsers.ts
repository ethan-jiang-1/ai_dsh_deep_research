// workspace-parsers.ts — 从本仓 pnpm-lock.yaml 锁定的 node_modules/.pnpm 存储加载纯函数解析器
// （yaml@2 与 mdast-util-from-markdown@2），供 checks/lib 与 tests/ 契约验证使用。
//
// 为什么不走裸 createRequire(ROOT)：若根 package.json 未直列某传递包，Node 模块解析会向上穿透到
// 宿主机父目录（如 /Users/<user>/node_modules），本机假绿而 CI ubuntu-latest 必挂。显式锚定在
// ROOT/node_modules/.pnpm 内查找并校验前缀，既遵守发布包零运行时 dependencies 铁律，又保证离线/CI 同源。
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PNPM_STORE = join(ROOT, 'node_modules', '.pnpm')

/**
 * 在本仓锁定的 `.pnpm` 目录内定位包入口绝对路径（严禁越出 ROOT）。
 * @param {RegExp} dirPattern `.pnpm` 子目录匹配正则
 * @param {string} innerPath `node_modules/<pkg>/...` 相对路径
 * @param {string} label 报错可读名
 */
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

// 动态 `import()` 的返回值是 `any`（入口是 .pnpm 内不可静态解析的绝对路径），在边界先按 `unknown`
// 接住，再用下面的本地谓词确认导出面——不把 `any` 带进声明接口。
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isCallable = (value: unknown): value is (...args: readonly unknown[]) => unknown => typeof value === 'function'

const yamlMod: unknown = await import(pathToFileURL(yamlEntry).href)
const mdastMod: unknown = await import(pathToFileURL(mdastEntry).href)

/** mdast-util-from-markdown@2 的声明面：唯一导出 `fromMarkdown`。 */
type FromMarkdown = (input: string, opts?: Record<string, unknown>) => unknown

/**
 * YAML 1.2 解析器的**声明面**（yaml@2）。
 *
 * 为什么显式声明：本模块为了「钉在 node_modules/.pnpm 内的外部解析器」用动态 `import()` 加载，
 * 动态导入的返回值是 `any`，会让每个消费方的成员访问都落进 `no-unsafe-*`。这里把真实用到的方法
 * 声明成结构化接口（yaml@2 没有随包 `@types`，取其**用到的子集**并按官方签名写）：
 * 入参 `unknown`（消费方负责给字符串），返回值 `unknown`（消费方必须自己收窄）。
 */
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

/** yaml@2 的导出面：`YamlApi` 用到的五个方法都在场才认（缺席即 fail-loud）。 */
const YAML_METHODS: readonly string[] = ['parse', 'stringify', 'parseDocument', 'visit', 'isScalar']
const isYamlApi = (value: unknown): value is YamlApi =>
  isRecord(value) && YAML_METHODS.every(name => isCallable(value[name]))

const isMdastApi = (value: unknown): value is { readonly fromMarkdown: FromMarkdown } =>
  isRecord(value) && isCallable(value.fromMarkdown)

if (!isYamlApi(yamlMod)) throw new Error(`workspace-parsers: ${yamlEntry} 不提供 yaml@2 API（缺 ${YAML_METHODS.join('/')}）`)
if (!isMdastApi(mdastMod)) throw new Error(`workspace-parsers: ${mdastEntry} 不导出 fromMarkdown`)

/** 标准 YAML 1.2 解析器（yaml@2；声明面见 `YamlApi`）。 */
export const yaml: YamlApi = yamlMod
/** 标准 CommonMark AST 解析器（mdast-util-from-markdown@2）；返回值是 mdast 根节点（`unknown`，消费方收窄）。 */
export const fromMarkdown: FromMarkdown = mdastMod.fromMarkdown
