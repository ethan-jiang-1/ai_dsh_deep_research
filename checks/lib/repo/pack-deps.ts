// pack-deps.ts — 发布物依赖闭包 ↔ 声明的唯一正本（BUG-229 / 232 / 238 类级）。
//
//      一个包只能有一个可安装版本集（`^0.2.1-rc.2` 比 `<=0.2.1-rc.5` 宽是矛盾，BUG-238）。
import { textOfStringOrEmpty } from '../shared/unknown-readers.ts'
export interface DepSpec {
  spec: string
  name?: string | undefined
}
export interface NamedDepSpec {
  spec: string
  name: string
}
export interface DependenciesManifest {
  engines?: { dsh?: string } | null | undefined
  peerDependencies?: Record<string, string> | null | undefined
  dsh?: { client?: { inject?: readonly string[] } | null | undefined } | null | undefined
}
export function packageNameOf(spec: unknown): string | null {
  if (typeof spec !== 'string' || spec === '') return null
  if (spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('node:')) return null
  const parts = spec.split('/')
  return spec.startsWith('@') ? (parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null) : (parts[0] ?? null)
}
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
export interface DepClosureInput {
  peers: Readonly<Record<string, string>> | null | undefined
  requires?: readonly DepSpec[] | undefined
  imports?: readonly DepSpec[] | undefined
}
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
  '@deepseek-ai/dsh-util-text-search': 'client 源码 TextSearchIndex 的可选 peer（打包内联，发布物无需宿主提供）',
})
export function hostRowIssues(pkg: DependenciesManifest | null | undefined, hostRowPeers: Readonly<Record<string, string>> = HOST_ROW_PEERS): string[] {
  const peers = new Set(Object.keys(pkg?.peerDependencies ?? {}))
  const issues: string[] = []
  for (const [name, reason] of Object.entries(hostRowPeers)) {
    if (!peers.has(name)) issues.push(`host-row allowlist 条目「${name}」已不是 peerDependency——删条目或补 peer`)
    if (typeof reason !== 'string' || reason.trim() === '') issues.push(`host-row allowlist 条目「${name}」缺理由`)
  }
  return issues
}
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
export interface JsToken {
  kind: 'id' | 'str' | 'tpl' | 'punct'
  value: string
}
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
      if (next.kind === 'str') {
        pushSpec(next.value)
        i += 1
        continue
      }
      if (next.kind === 'id' && next.value === 'type') {
        const after = tokens[i + 2]
        if (!(after?.kind === 'id' && after.value === 'from')) continue
      }
      if (next.kind === 'punct' && next.value === '{') {
        const named = namedClauseOf(tokens, i)
        if (named !== null) {
          if (!named.allInlineType) pushSpec(named.spec)
          i = named.next
        }
        continue
      }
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
      if (next.kind === 'id' && next.value === 'type') continue
      if (next.kind === 'punct' && next.value === '{') {
        const named = namedClauseOf(tokens, i)
        if (named !== null) {
          if (!named.allInlineType) pushSpec(named.spec)
          i = named.next
        }
        continue
      }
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
export interface SourcePackDepsInput {
  pkg: DependenciesManifest | null | undefined
  srcTexts?: readonly string[] | undefined
  clientSrcTexts?: readonly string[] | undefined
}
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
export interface PackDepsInput {
  pkg: DependenciesManifest | null | undefined
  jsTexts?: readonly string[] | undefined
  dtsTexts?: readonly string[] | undefined
  yamlTexts?: readonly string[] | undefined
}
export function packDepsIssues({ pkg, jsTexts = [], dtsTexts = [], yamlTexts = [] }: PackDepsInput): string[] {
  const peers = pkg?.peerDependencies ?? {}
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
export const APPROVED_EXPERIMENTAL_PEERS = Object.freeze({
  '@deepseek-ai/dsh-tool-session-query': 'Lead/Critic 跨会话检索：presets/lead.patch.yml 与 presets/critic.patch.yml 的 tool 行。移出豁免前先摘掉这两处引用',
})
export const EXPERIMENTAL_CORPUS_MIN = 20
export interface ExperimentalHit {
  file: string
  name: string
}
export interface ExperimentalPackageInput {
  experimentalNames: readonly string[]
  hits?: readonly ExperimentalHit[] | undefined
  unreadable?: readonly string[] | undefined
  approved?: Readonly<Record<string, string>> | undefined
}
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
export function experimentalImportNames(text: unknown): string[] {
  return runtimeExternalImportsOf(text).map(entry => entry.name)
}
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
