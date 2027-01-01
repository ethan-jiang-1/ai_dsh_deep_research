// pack-deps.ts — 发布物依赖闭包 ↔ 声明的唯一正本（BUG-229 / 232 / 238 类级）。
//
// 为什么：`row-deps` 的判据来源是**声明文件**（preset/bundle 行的 `name:`），不是**发布物实现**。
// 于是 `lib/client.js` 的 `require('react')`、公开 `.d.ts` 的 external import、以及 peer 的版本范围，
// 都不在任何门禁的对账面上（dev 环境由根 node_modules 的 devDependencies 兜底，所以全绿）。
// 本模块把三件事收成纯函数：
//   ① 正向：发布 JS 的非相对 `require` + 发布 `.d.ts` 的 external import 的包名 ⊆ `peerDependencies`；
//   ② 反向：`peerDependencies` 的每个包必须在发布物里被用到，或在随包 YAML 行里被点名（否则是死 peer）；
//   ③ 版本：跟随 DSH tag 的 peer（`@deepseek-ai/dsh-*`）范围必须与 `engines.dsh` **同一字符串**——
//      一个包只能有一个可安装版本集（`^0.2.1-rc.2` 比 `<=0.2.1-rc.5` 宽是矛盾，BUG-238）。
// 纯函数、零 fs；文件读取与 tarball 清单由消费方（pack.e2e）提供，纯函数矩阵住 tests/checks/repo/pack-deps.test.ts。

import { textOfStringOrEmpty } from '../shared/unknown-readers.ts'

/** 外部依赖引用（`spec` = 原样说明符，`name` = 归一后包名，可缺省）。 */
export interface DepSpec {
  spec: string
  name?: string | undefined
}

/** 抽取器返回的已归一依赖引用（`name` 必非空）。 */
export interface NamedDepSpec {
  spec: string
  name: string
}

/** 依赖闭包判据消费的 manifest 面（字段全可缺省——调用方直接传 JSON.parse 结果亦可）。 */
export interface DependenciesManifest {
  engines?: { dsh?: string } | null | undefined
  peerDependencies?: Record<string, string> | null | undefined
  dsh?: { client?: { inject?: readonly string[] } | null | undefined } | null | undefined
}

/** 反引号/引号之外的包名归一：`react/jsx-runtime` → `react`；`@scope/name/sub` → `@scope/name`。 */
export function packageNameOf(spec: unknown): string | null {
  if (typeof spec !== 'string' || spec === '') return null
  if (spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('node:')) return null
  const parts = spec.split('/')
  return spec.startsWith('@') ? (parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null) : (parts[0] ?? null)
}

/** JS 里的非相对 require（`name` 为空的条目已过滤）。 */
export function requiresOf(text: unknown): NamedDepSpec[] {
  const out: NamedDepSpec[] = []
  for (const m of textOfStringOrEmpty(text).matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] ?? ''
    const name = packageNameOf(spec)
    if (name !== null) out.push({ spec, name })
  }
  return out
}

/** JS 里的动态 `import('…')`（打包器可能保留；只抽 require 会漏，BUG-247）。 */
export function dynamicImportsOf(text: unknown): NamedDepSpec[] {
  const out: NamedDepSpec[] = []
  for (const m of textOfStringOrEmpty(text).matchAll(/\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = m[1] ?? ''
    const name = packageNameOf(spec)
    if (name !== null) out.push({ spec, name })
  }
  return out
}

/** JS/TS/.d.ts 里的静态 ESM import/re-export（`import … from '…'`、`export … from '…'`、`import '…'`；相对路径与 node: 过滤，不误匹配字符串字面量）。 */
export function externalImportsOf(text: unknown): NamedDepSpec[] {
  const out: NamedDepSpec[] = []
  const src = textOfStringOrEmpty(text)
  for (const m of src.matchAll(/(?:^|[;\n])[ \t]*(?:import(?:\s+type)?[ \t]*['"]([^'"]+)['"]|(?:import|export)(?:\s+type)?\s+[\w$*,{}\s]+?\s+from\s*['"]([^'"]+)['"])/g)) {
    const spec = m[1] ?? m[2] ?? ''
    const name = packageNameOf(spec)
    if (name !== null) out.push({ spec, name })
  }
  return out
}

/**
 * 随包 YAML 行里点名的包（`name:` 行 + `@deepseek-ai/…` token）。
 * 注释不算声明：整行注释与行内 ` # …` 尾巴都先剥掉（包名里没有空格，故 `\s+#` 不会切到引号内的名字）。
 * @param text YAML 原文。
 * @returns 归一后的包名。
 */
export function declaredNamesOf(text: unknown): Set<string> {
  const names = new Set<string>()
  for (const line of textOfStringOrEmpty(text).split('\n')) {
    if (/^\s*#/.test(line)) continue
    const body = line.replace(/\s+#.*$/, '')
    for (const m of body.matchAll(/(['"]?)(@deepseek-ai\/[A-Za-z0-9._/-]+)\1/g)) {
      const name = packageNameOf(m[2] ?? '')
      if (name !== null) names.add(name)
    }
    const row = /^\s*(?:-\s*)?name:\s*['"]?([A-Za-z0-9@._/-]+)['"]?\s*$/.exec(body)
    if (row !== null) {
      const name = packageNameOf(row[1] ?? '')
      if (name !== null) names.add(name)
    }
  }
  return names
}

/** 正向/反向判据的入参（`peers` = manifest 的 peerDependencies 面）。 */
export interface DepClosureInput {
  peers: Readonly<Record<string, string>> | null | undefined
  requires?: readonly DepSpec[] | undefined
  imports?: readonly DepSpec[] | undefined
}

/**
 * 前向：发布物实际用到的包必须都在 peers。
 */
export function forwardDepIssues({ peers, requires = [], imports = [] }: DepClosureInput): string[] {
  const declared = new Set(Object.keys(peers ?? {}))
  const issues: string[] = []
  for (const { spec } of [...requires, ...imports]) {
    const name = packageNameOf(spec)
    if (name !== null && !declared.has(name)) issues.push(`发布物 require/import「${spec}」不在 peerDependencies（包名 ${name}）`)
  }
  return issues
}

/**
 * 显式 host-row allowlist（BUG-246）：preset 行以 id 引用 base 行，包名不出现在 YAML 里，
 * 反向"死 peer"对它们不可判——但**不允许前缀豁免**：每个未消费的 host peer 必须在此逐条登记理由。
 * 键 = peer 名；值 = 为什么它是合法的宿主行契约（空理由 = 红）。
 */
export const HOST_ROW_PEERS = Object.freeze({
  '@deepseek-ai/dsh-agent': 'preset 行依赖的 agent 主行（base 提供，本包按 id replace/config）',
  '@deepseek-ai/dsh-agent-team': 'Agent Teams 会话级模式与任务板服务行（base 原生提供，本包按 Lead-only 自动开启）',
  '@deepseek-ai/dsh-api-session-controller': '驾驶舱数据通道依赖的 session controller 行（base web 组合）',
  '@deepseek-ai/dsh-client-ui-agent-team': '团队任务板 Web 可视面由 web-app 原生提供（D18 有界例外）',
  '@deepseek-ai/dsh-workspace': 'workspace 服务行（startup 半登记工作区所依赖的 base 行）',
  '@deepseek-ai/dsh-session': 'session 服务行（preset 行按 id 依赖的 base 行）',
  '@deepseek-ai/dsh-session-projection': '会话投影服务行（驾驶舱数据面按 id 依赖的 base 行）',
  '@deepseek-ai/dsh-tools': '工具注册表行（角色工具面按 id 依赖的 base 行）',
  '@deepseek-ai/dsh-web': 'web 行（cordis.patch.yml 按 id 重述 search/fetch provider）',
  '@deepseek-ai/dsh-web-deepseek-api': '搜索 provider 行（web 行 searchProvider 按 id 指向它）',
  '@deepseek-ai/dsh-web-fetch-http': '本地抓取 provider 行（fetch 回退链第一腿，按 id 组合）',
  // 0.3.0：client 搜索过滤改为 TextSearchIndex（可从宿主取，但本包 tsdown 把 @deepseek-ai/dsh-util-text-search
  // 内联进 lib/client.js），发布物不 require 它；仍声明 optional peer 以满足 client 源码全 @deepseek-ai/* peer 契约。
  '@deepseek-ai/dsh-util-text-search': 'client 源码 TextSearchIndex 的可选 peer（打包内联，发布物无需宿主提供）',
  // 0.4.0：WorkspaceFiles 客户端集中适配用浏览器安全的路径工具；同样由 tsdown 内联进 lib/client.js。
  '@deepseek-ai/dsh-util-workspace-path': 'client 源码 workspace 路径工具的可选 peer（打包内联，发布物无需宿主提供）',
})

/** allowlist 自身的守卫：键必须仍是 peer，理由非空（防止 allowlist 腐烂成第二份死名单）。 */
export function hostRowIssues(pkg: DependenciesManifest | null | undefined, hostRowPeers: Readonly<Record<string, string>> = HOST_ROW_PEERS): string[] {
  const peers = new Set(Object.keys(pkg?.peerDependencies ?? {}))
  const issues: string[] = []
  for (const [name, reason] of Object.entries(hostRowPeers)) {
    if (!peers.has(name)) issues.push(`host-row allowlist 条目「${name}」已不是 peerDependency——删条目或补 peer`)
    if (typeof reason !== 'string' || reason.trim() === '') issues.push(`host-row allowlist 条目「${name}」缺理由`)
  }
  return issues
}

/** 反向判据的入参。 */
export interface UnusedPeerInput extends DepClosureInput {
  declaredYaml?: ReadonlySet<string> | undefined
  hostRowPeers?: Readonly<Record<string, string>> | undefined
}

/**
 * 反向：每个 peer 必须被发布物用到、在随包 YAML 行里点名，或在显式 host-row allowlist 里（BUG-246）。
 */
export function unusedPeerIssues({ peers, requires = [], imports = [], declaredYaml = new Set<string>(), hostRowPeers = HOST_ROW_PEERS }: UnusedPeerInput): string[] {
  const used = new Set<string>([...requires, ...imports].map(({ spec }) => packageNameOf(spec)).filter((name): name is string => name !== null))
  return Object.keys(peers ?? {})
    .filter(name => !used.has(name) && !declaredYaml.has(name) && !Object.hasOwn(hostRowPeers, name))
    .sort()
    .map(name => `peerDependency「${name}」既没被发布物 require/import，也没在随包 YAML 行里点名，且不在 host-row allowlist——死 peer（删掉或补消费方/登记理由）`)
}

/** 版本：跟随 DSH tag 的 peer 必须与 engines.dsh 同一范围字符串。 */
export function peerRangeIssues(pkg: DependenciesManifest | null | undefined, { tagPrefix = '@deepseek-ai/dsh-' }: { tagPrefix?: string | undefined } = {}): string[] {
  const engines = pkg?.engines?.dsh
  if (typeof engines !== 'string' || engines.trim() === '') return ['pkg.engines.dsh 缺席——版本合同没有可对账的正本']
  const issues: string[] = []
  for (const [name, range] of Object.entries(pkg?.peerDependencies ?? {})) {
    if (!name.startsWith(tagPrefix)) continue
    if (range !== engines) issues.push(`peerDependency「${name}」范围 ${range} ≠ engines.dsh ${engines}——同一可安装版本集只能有一个范围`)
  }
  return issues
}

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'case', 'in', 'of', 'typeof', 'void', 'delete', 'throw', 'new', 'yield', 'await', 'else', 'do',
])

/** 词法切分器的 token：`kind` = 标识符 / 字符串 / 模板或正则 / 标点。 */
export interface JsToken {
  kind: 'id' | 'str' | 'tpl' | 'punct'
  value: string
}

/**
 * 零外部依赖的轻量 JS/TS 词法切分器：跳过注释、字符串与模板内容，仅输出标识符、字面量串与标点。
 * 供 `runtimeExternalImportsOf` 做语句级解析，避免正则跨语句误吞或字符串字面量误报。
 */
function tokenizeJs(source: unknown): JsToken[] {
  const s = textOfStringOrEmpty(source)
  const tokens: JsToken[] = []
  let i = 0
  const canStartRegex = (): boolean => {
    const prev = tokens[tokens.length - 1]
    if (prev === undefined) return true
    if (prev.kind === 'id') return REGEX_PREV_KEYWORDS.has(prev.value)
    if (prev.kind === 'str' || prev.kind === 'tpl') return false
    return prev.value !== ')' && prev.value !== ']' && prev.value !== '<' && prev.value !== '}'
  }
  while (i < s.length) {
    const ch = s[i] ?? ''
    const next = s[i + 1] ?? ''
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { i += 1; continue }
    if (ch === '/' && next === '/') {
      i += 2
      while (i < s.length && s[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i += 1
      i += 2
      continue
    }
    if (ch === '/' && canStartRegex()) {
      let j = i + 1
      let inClass = false
      let closed = false
      while (j < s.length && s[j] !== '\n') {
        if (s[j] === '\\') { j += 2; continue }
        if (s[j] === '[') { inClass = true; j += 1; continue }
        if (s[j] === ']') { inClass = false; j += 1; continue }
        if (s[j] === '/' && !inClass) { closed = true; j += 1; break }
        j += 1
      }
      if (closed) {
        while (j < s.length && /[a-zA-Z]/.test(s[j] ?? '')) j += 1
        tokens.push({ kind: 'tpl', value: '' })
        i = j
        continue
      }
    }
    if (ch === "'" || ch === '"') {
      const quote = ch
      let val = ''
      i += 1
      while (i < s.length) {
        const c = s[i] ?? ''
        i += 1
        if (c === '\\' && i < s.length) { val += s[i] ?? ''; i += 1; continue }
        if (c === quote) break
        val += c
      }
      tokens.push({ kind: 'str', value: val })
      continue
    }
    if (ch === '`') {
      i += 1
      while (i < s.length) {
        const c = s[i] ?? ''
        i += 1
        if (c === '\\' && i < s.length) { i += 1; continue }
        if (c === '`') break
      }
      tokens.push({ kind: 'tpl', value: '' })
      continue
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1
      while (j < s.length && /[A-Za-z0-9_$]/.test(s[j] ?? '')) j += 1
      tokens.push({ kind: 'id', value: s.slice(i, j) })
      i = j
      continue
    }
    tokens.push({ kind: 'punct', value: ch })
    i += 1
  }
  return tokens
}

/** 判 `{ ... }` 具名导入/导出列表是否全为 inline `type` 说明符（例如 `{ type A, type B as C }`）。 */
function isAllInlineTypeSpecifiers(tokens: readonly JsToken[], openBraceIdx: number, closeBraceIdx: number): boolean {
  const groups: JsToken[][] = []
  let cur: JsToken[] = []
  for (let k = openBraceIdx + 1; k < closeBraceIdx; k += 1) {
    const tok = tokens[k]
    if (tok === undefined) continue
    if (tok.kind === 'punct' && tok.value === ',') {
      if (cur.length > 0) groups.push(cur)
      cur = []
    } else {
      cur.push(tok)
    }
  }
  if (cur.length > 0) groups.push(cur)
  return groups.length > 0 && groups.every((group) => {
    const first = group[0]
    const second = group[1]
    return first?.kind === 'id' && first.value === 'type' && second?.kind === 'id' && second.value !== 'as'
  })
}

const RUNTIME_PROMISE_METHODS = new Set(['then', 'catch', 'finally'])

/**
 * 扫 `{ ... } from 'pkg'` 子句（`i` = `{` 的 token 下标）：命中返回包说明符、是否全 inline `type`
 * 与闭合 `}` 之后两位的新游标；不合形状返回 null（调用方保持原游标继续）。
 */
function namedClauseOf(tokens: readonly JsToken[], i: number): { spec: string, allInlineType: boolean, next: number } | null {
  let j = i + 2
  while (j < tokens.length && !(tokens[j]?.kind === 'punct' && tokens[j]?.value === '}')) j += 1
  const close = tokens[j]
  const fromTok = tokens[j + 1]
  const specTok = tokens[j + 2]
  if (!(close?.value === '}' && fromTok?.kind === 'id' && fromTok.value === 'from' && specTok?.kind === 'str')) return null
  return { spec: specTok.value, allInlineType: isAllInlineTypeSpecifiers(tokens, i + 1, j), next: j + 2 }
}

/**
 * 从 TS/TSX 源码提取真实运行时外部依赖（过滤 `import type`、`export type` 与全 `type` 具名导入）。
 * 纯函数、零第三方依赖，供 L0 `pack-deps` 门禁在无 `lib/` 的 fresh clone 下即时拦截 `BUG-608` 类依赖漏配。
 */
export function runtimeExternalImportsOf(text: unknown): NamedDepSpec[] {
  const tokens = tokenizeJs(text)
  const out: NamedDepSpec[] = []
  const pushSpec = (spec: string): void => {
    const name = packageNameOf(spec)
    if (name !== null) out.push({ spec, name })
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]
    if (tok === undefined || tok.kind !== 'id') continue
    const prev = tokens[i - 1]
    if (prev?.kind === 'punct' && prev.value === '.') continue

    // CJS require('pkg')
    if (tok.value === 'require') {
      const open = tokens[i + 1]
      const specTok = tokens[i + 2]
      const close = tokens[i + 3]
      if (open?.value === '(' && specTok?.kind === 'str' && close?.value === ')') {
        pushSpec(specTok.value)
        i += 3
      }
      continue
    }

    if (tok.value === 'import') {
      const next = tokens[i + 1]
      if (next === undefined) continue
      // 动态 import('pkg') — 跳过 TS 类型位置 `import('pkg').Type`，但保留 `.then/.catch/.finally` 链式调用
      if (next.kind === 'punct' && next.value === '(') {
        const specTok = tokens[i + 2]
        const close = tokens[i + 3]
        if (specTok?.kind === 'str' && close?.value === ')') {
          const after = tokens[i + 4]
          const prop = tokens[i + 5]
          const isTypePosition = after?.kind === 'punct' && after.value === '.'
            && !(prop?.kind === 'id' && RUNTIME_PROMISE_METHODS.has(prop.value))
          if (!isTypePosition) pushSpec(specTok.value)
          i += 3
        }
        continue
      }
      // 副作用导入：import 'pkg'
      if (next.kind === 'str') {
        pushSpec(next.value)
        i += 1
        continue
      }
      // import type ...（但 `import type from 'pkg'` 中 `type` 是默认导入名）
      if (next.kind === 'id' && next.value === 'type') {
        const after = tokens[i + 2]
        if (!(after?.kind === 'id' && after.value === 'from')) continue
      }
      // 仅具名导入：import { ... } from 'pkg'
      if (next.kind === 'punct' && next.value === '{') {
        const named = namedClauseOf(tokens, i)
        if (named !== null) {
          if (!named.allInlineType) pushSpec(named.spec)
          i = named.next
        }
        continue
      }
      // 默认/命名空间/混合导入：import X from 'pkg' / import * as X from 'pkg' / import X, { ... } from 'pkg'
      if (next.kind === 'id' || (next.kind === 'punct' && next.value === '*')) {
        let j = i + 1
        let depth = 0
        while (j < tokens.length) {
          const cur = tokens[j]
          if (cur === undefined) break
          if (cur.kind === 'punct' && cur.value === '{') depth += 1
          else if (cur.kind === 'punct' && cur.value === '}') depth = Math.max(0, depth - 1)
          else if (depth === 0 && cur.kind === 'punct' && cur.value === ';') break
          else if (depth === 0 && cur.kind === 'id' && (cur.value === 'import' || cur.value === 'export')) break
          else if (depth === 0 && cur.kind === 'id' && cur.value === 'from') {
            const specTok = tokens[j + 1]
            if (specTok?.kind === 'str') {
              pushSpec(specTok.value)
              i = j + 1
              break
            }
          }
          j += 1
        }
      }
      continue
    }

    if (tok.value === 'export') {
      const next = tokens[i + 1]
      if (next === undefined) continue
      // export type ... 永远不产生运行时依赖（既过滤 export type { ... } from，也绝不跨语句扫到下一行 import）
      if (next.kind === 'id' && next.value === 'type') continue
      // export { ... } from 'pkg'
      if (next.kind === 'punct' && next.value === '{') {
        const named = namedClauseOf(tokens, i)
        if (named !== null) {
          if (!named.allInlineType) pushSpec(named.spec)
          i = named.next
        }
        continue
      }
      // export * [as ns] from 'pkg'
      if (next.kind === 'punct' && next.value === '*') {
        let j = i + 2
        const first = tokens[j]
        const second = tokens[j + 1]
        if (first?.kind === 'id' && first.value === 'as' && second?.kind === 'id') j += 2
        const fromTok = tokens[j]
        const specTok = tokens[j + 1]
        if (fromTok?.kind === 'id' && fromTok.value === 'from' && specTok?.kind === 'str') {
          pushSpec(specTok.value)
          i = j + 1
        }
      }
    }
  }
  return out
}

const HOST_EXTERNAL_RE = /^@deepseek-ai\//
const CLIENT_INJECT_RE = /^@deepseek-ai\/(?:dsh-client-|dsh-api-)/
const CLIENT_PEER_RE = /^(?:react|react-dom|@deepseek-ai\/)/

/** client 注入对账判据的入参。 */
export interface ClientInjectInput {
  pkg: DependenciesManifest | null | undefined
  clientImports?: readonly DepSpec[] | undefined
}

/**
 * client 运行时外部 `@deepseek-ai/dsh-{client,api}-*` 导入必须同时在 `dsh.client.inject` 与 `peerDependencies`（BUG-608）。
 */
export function clientInjectIssues({ pkg, clientImports = [] }: ClientInjectInput): string[] {
  const inject = new Set<string>(pkg?.dsh?.client?.inject ?? [])
  const peers = new Set(Object.keys(pkg?.peerDependencies ?? {}))
  const seen = new Set<string>()
  const issues: string[] = []
  for (const item of clientImports) {
    const name = item.name ?? packageNameOf(item.spec)
    if (!name || !CLIENT_INJECT_RE.test(name) || seen.has(name)) continue
    seen.add(name)
    if (!inject.has(name)) issues.push(`client 运行时依赖「${name}」未声明进 dsh.client.inject（BUG-608）`)
    if (!peers.has(name)) issues.push(`client 运行时依赖「${name}」未声明进 peerDependencies（BUG-608）`)
  }
  return issues
}

/** 源码层依赖闭包对账的入参。 */
export interface SourcePackDepsInput {
  pkg: DependenciesManifest | null | undefined
  srcTexts?: readonly string[] | undefined
  clientSrcTexts?: readonly string[] | undefined
}

/**
 * 源码层依赖闭包对账（fresh clone 无 `lib/` 可秒级运行，匹配 `tsdown.config.ts` 外置契约）：
 *   - 源码运行时导入的 `@deepseek-ai/*`（及 client 的 `react`/`react-dom`）⊆ `peerDependencies`；
 *   - client 源码运行时导入的 `@deepseek-ai/dsh-{client,api}-*` ⊆ `dsh.client.inject` ∩ `peerDependencies`；
 *   - `hostRowIssues` + `peerRangeIssues` 同步校验。
 */
export function sourcePackDepsIssues({ pkg, srcTexts = [], clientSrcTexts = [] }: SourcePackDepsInput): string[] {
  const peers = pkg?.peerDependencies ?? {}
  const hostImports = srcTexts
    .flatMap(t => runtimeExternalImportsOf(t))
    .filter(entry => HOST_EXTERNAL_RE.test(entry.name))
  const clientImports = clientSrcTexts
    .flatMap(t => runtimeExternalImportsOf(t))
    .filter(entry => CLIENT_PEER_RE.test(entry.name))
  const dedup = (arr: readonly NamedDepSpec[]): NamedDepSpec[] => {
    const seen = new Set<string>()
    return arr.filter((item) => {
      if (seen.has(item.name)) return false
      seen.add(item.name)
      return true
    })
  }
  return [
    ...forwardDepIssues({ peers, imports: dedup([...hostImports, ...clientImports]) }),
    ...clientInjectIssues({ pkg, clientImports }),
    ...hostRowIssues(pkg),
    ...peerRangeIssues(pkg),
  ]
}

/** 产物层汇总判据的入参。 */
export interface PackDepsInput {
  pkg: DependenciesManifest | null | undefined
  jsTexts?: readonly string[] | undefined
  dtsTexts?: readonly string[] | undefined
  yamlTexts?: readonly string[] | undefined
}

/**
 * 汇总：消费方传发布物文本与已解析 YAML 声明名。
 */
export function packDepsIssues({ pkg, jsTexts = [], dtsTexts = [], yamlTexts = [] }: PackDepsInput): string[] {
  const peers = pkg?.peerDependencies ?? {}
  // `runtimeExternalImportsOf` 走词法切分并跳过注释；不能对 built JS 用 `dynamicImportsOf` 的裸正则——
  // 打包进来的第三方 JSDoc（`@typedef {import('mdast').Node}`）会被误判成真实动态 import。
  const requires = jsTexts.flatMap(text => runtimeExternalImportsOf(text))
  const imports = [...jsTexts, ...dtsTexts].flatMap(text => externalImportsOf(text))
  const declaredYaml = new Set<string>(yamlTexts.flatMap(text => [...declaredNamesOf(text)]))
  return [
    ...forwardDepIssues({ peers, requires, imports }),
    ...unusedPeerIssues({ peers, requires, imports, declaredYaml }),
    ...hostRowIssues(pkg),
    ...peerRangeIssues(pkg),
  ]
}

/**
 * 发行包有意采纳的上游实验包。键 = 包名，值 = 非空理由。
 * 当前只留 Lead/Critic 跨会话检索这一条；上游转正或本仓不再引用时，反向守卫逼着删。
 */
export const APPROVED_EXPERIMENTAL_PEERS = Object.freeze({
  '@deepseek-ai/dsh-tool-session-query': 'Lead/Critic 跨会话检索：presets/lead.patch.yml 与 presets/critic.patch.yml 的 tool 行。移出豁免前先摘掉这两处引用',
})

/** 实验目录扫到的包少于此数 = 事实源空了，不能当成「没有实验包」。 */
export const EXPERIMENTAL_CORPUS_MIN = 20

/** 发行面上的一次包名出现（文件 + 归一后的包名）。 */
export interface ExperimentalHit {
  file: string
  name: string
}

/** 实验包资格判据的入参。`experimentalNames` 由门禁读 vendor 实验目录后传入。 */
export interface ExperimentalPackageInput {
  experimentalNames: readonly string[]
  hits?: readonly ExperimentalHit[] | undefined
  unreadable?: readonly string[] | undefined
  approved?: Readonly<Record<string, string>> | undefined
}

/**
 * package.json 里会把一个包引进发行面的名字：三份依赖表的键，加上 `dsh.client.inject`。
 * 不扫 description / scripts，避免字符串字面量误报。
 * @param pkg 已解析的 package.json。
 * @returns 归一后的包名（相对路径与 node: 已丢掉）。
 */
export function manifestDependencyNames(pkg: unknown): string[] {
  if (pkg === null || typeof pkg !== 'object' || Array.isArray(pkg)) return []
  const row = pkg as Record<string, unknown>
  const names: string[] = []
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies'] as const) {
    const table = row[field]
    if (table === null || typeof table !== 'object' || Array.isArray(table)) continue
    for (const key of Object.keys(table)) {
      const name = packageNameOf(key)
      if (name !== null) names.push(name)
    }
  }
  const dsh = row.dsh
  const client: unknown = dsh !== null && typeof dsh === 'object' && !Array.isArray(dsh)
    ? Reflect.get(dsh, 'client')
    : undefined
  const inject: unknown = client !== null && typeof client === 'object' && !Array.isArray(client)
    ? Reflect.get(client, 'inject')
    : undefined
  if (Array.isArray(inject)) {
    for (const item of inject) {
      const name = packageNameOf(item)
      if (name !== null) names.push(name)
    }
  }
  return names
}

/**
 * 源码面上的运行时外部包名。只用词法提取器，注释和字符串字面量不进结果。
 * @param text 一份 TS/TSX 源码。
 * @returns 归一后的包名。
 */
export function experimentalImportNames(text: unknown): string[] {
  return runtimeExternalImportsOf(text).map(entry => entry.name)
}

/**
 * 未审批实验包不得进入发行面；白名单本身也不得腐烂。
 * 实验包数量低于下限、package.json 读不出名字、豁免缺理由 / 已离开实验目录 / 已无人引用，都判红。
 * @param input 动态实验包集、发行面命中、读失败路径、冻结白名单。
 * @returns 人可读的问题列表；空 = 这一层通过。
 */
export function experimentalPackageIssues({
  experimentalNames,
  hits = [],
  unreadable = [],
  approved = APPROVED_EXPERIMENTAL_PEERS,
}: ExperimentalPackageInput): string[] {
  const issues: string[] = []
  for (const file of unreadable) issues.push(`实验包 package.json 不可读或无合法 name：${file}`)
  const corpus = new Set(experimentalNames)
  if (corpus.size < EXPERIMENTAL_CORPUS_MIN) {
    issues.push(`实验包事实源过小（${corpus.size} < ${EXPERIMENTAL_CORPUS_MIN}）——空扫描不能当成没有实验包`)
  }
  const used = new Set(hits.map(hit => hit.name))
  for (const [name, reason] of Object.entries(approved)) {
    if (typeof reason !== 'string' || reason.trim() === '') issues.push(`APPROVED_EXPERIMENTAL_PEERS「${name}」缺理由`)
    if (!corpus.has(name)) issues.push(`APPROVED_EXPERIMENTAL_PEERS「${name}」已不在 vendor 实验目录——上游已转正或改名，删掉豁免`)
    if (!used.has(name)) issues.push(`APPROVED_EXPERIMENTAL_PEERS「${name}」已不被发行包引用——删掉豁免`)
  }
  const seen = new Set<string>()
  for (const hit of hits) {
    if (!corpus.has(hit.name) || Object.hasOwn(approved, hit.name)) continue
    const key = `${hit.file}\0${hit.name}`
    if (seen.has(key)) continue
    seen.add(key)
    issues.push(`未审批实验包「${hit.name}」出现在 ${hit.file}`)
  }
  return issues
}
