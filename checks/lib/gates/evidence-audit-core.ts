// evidence-audit-core.ts — run bundle 证据溯源审计的判据核心（keyless 纯逻辑）。
// 从 checks/run-gates/evidence-audit.ts 拆出（2026-10-09 layering 二代：tests/
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { splitFrontmatter } from '../shared/frontmatter.ts'
import { fieldOf, textOfStrict } from '../shared/unknown-readers.ts'
import { stripBom } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { isEvidenceCardName } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { provenanceOf, sha256OfFile } from './provenance.ts'
import { bundleBasenameOf, resolveContainedPath } from './bundle-path.ts'
import { lensScanOf } from './protocol-core.ts'
import { parseTopicsReport } from './findings-core.ts'
/** evidence 八字段（模板/手册正本；BUG-250）：审计必须逐一消费，不允许“模板有键、审计没读”。 */
export const EVIDENCE_FIELDS = Object.freeze(['source_url', 'retrieved_at', 'quality', 'found_by', 'supports', 'lens', 'source_tier', 'publisher'])
export const EVIDENCE_HARD_FIELDS = Object.freeze(['source_url', 'retrieved_at', 'quality', 'found_by', 'supports', 'lens'])
/** quality 闭集（手册 A–D；BUG-251）。 */
export const QUALITY_VALUES = Object.freeze(['A', 'B', 'C', 'D'])
/** source_tier 闭集（primary/secondary/tertiary/weak；BUG-251）。 */
export const TIER_VALUES = Object.freeze(['primary', 'secondary', 'tertiary', 'weak'])
export interface EvidenceFinding {
  level: 'CRITICAL' | 'MAJOR' | 'INFO'
  file: string
  kind: string
  detail: string
}
interface EvidenceRecord {
  file: string
  fm: Record<string, string> | null
  claimedUrls: string[]
  quotes: string[]
  shortQuotes: string[]
}
export interface EvidenceCorpus {
  webUrls: Set<string>
  bareHosts: Set<string>
  fetchedOk: Set<string>
  fetchFailed: Set<string>
  webChunks: string[]
  sessionFiles: number
  windowFiles: number
  windowSkipped: number
  retrievalEvents: number
}
export interface EvidenceAuditStats {
  evidence: number
  withFm: number
  urlOk: number
  urlTotal: number
  srcFetched: number
  srcNeverFetched: number
  quoteOk: number
  quoteTotal: number
  quoteComposite: number
  quoteBad: number
  shortQuotes: number
  finalRefs: number
  finalBroken: number
  critical: number
  major: number
  info: number
  sessionFiles: number
  windowFiles: number
  windowSkipped: number
}
export interface EvidenceAuditResult {
  findings: EvidenceFinding[]
  criticalCount: number
  stats: EvidenceAuditStats
  report: string
}
export type EvidenceLogReader = (path: string) => string | null
export function isPublisherDomain(value: unknown): boolean {
  const v = textOfStrict(value).trim()
  if (v === 'localhost') return true
  return /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(v)
}
const scalarOf = (value: unknown): string => textOfStrict(value).trim().replace(/^['"]|['"]$/g, '')
const skipUnreadableLogReader: EvidenceLogReader = (p) => {
  if (p.endsWith('.zstd')) {
    console.error(`evidence-audit-core: ${p} 是压缩日志——纯 reader 不解压，跳过该文件（语料缺失偏红方向）；zstd 读取由驱动壳注入（checks/run-gates/evidence-audit.ts）`)
    return null
  }
  return readFileSync(p, 'utf8')
}
const URL_RE = /https?:\/\/[^\s>)）』」"'\]，。；`（\\]+/g
const TRIM_TAIL = /[.,;:)\]`）】」'"\\]+$/
// 协议相对 `//host/…`（2026-10-16 BUG-029 实测补）：搜索列表/页面源码里的链接常以 //host 承载，
const PROTO_REL_RE = /(?<![:/\w])\/\/(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?::\d+)?(?:[/?#][^\s>)）』」"'\]，。；`（\\]*)?/g
const BARE_HOST_RE = /(?:^|[^\w./@-])((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})(?![\w-])/g
// 逐 `%XX` 序列容错解码（BUG-029 修法硬约束）：抽取前先造一份解码副本。
const decodePct = (s: string): string => s.replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
  try { return decodeURIComponent(seq) } catch { return seq }
})
const urlsOf = (text: string): string[] => {
  const out: string[] = []
  for (const variant of [text, decodePct(text)]) {
    for (const m of variant.matchAll(URL_RE)) out.push(m[0].replace(TRIM_TAIL, ''))
    for (const m of variant.matchAll(PROTO_REL_RE)) out.push(`https:${m[0].replace(TRIM_TAIL, '')}`)
  }
  return out
}
const hostsOf = (text: string): string[] => {
  const out: string[] = []
  for (const variant of [text, decodePct(text)]) {
    for (const m of variant.matchAll(BARE_HOST_RE)) {
      const host = m[1]
      if (host !== undefined) out.push(host.toLowerCase())
    }
  }
  return out
}
const stripHtmlAndLinks = (s: unknown): string => textOfStrict(s)
  .replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*)?\/?>/g, '')
  .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/\/|\/)[^)\s]+\)/g, '$1')
const PAREN_LINK_RE = /\(\s*\[[^\]]+\]\((?:https?:\/\/|\/\/|\/)[^)\s]+\)\s*\)/g
export const normalize = (s: unknown): string => stripHtmlAndLinks(s).replace(/[\\\s>*_`#·•|"'“”‘’「」『』]+/gu, '').toLowerCase()
const contentTextOf = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return JSON.stringify(content ?? '')
  const parts: readonly unknown[] = content
  return parts.map(part => (
    part !== null && typeof part === 'object' && 'text' in part && typeof part.text === 'string' ? part.text : JSON.stringify(part)
  )).join('\n')
}
const canonicalSpillPath = (p: unknown): string => textOfStrict(p).trim().replace(/^\/private(\/(?:var|tmp)\/)/, '$1')
/** DSH spill-local 的默认 locator 形状：`<tmp>/dsh-spill-<rand>/session-<sha12>/<rand12>-<name>`。
 * BUG-863：notice 文本只是约定、不是来源鉴权（vendor notice.ts 自己也这么说）；限定到真实的
 * spill 路径形状，别让 web/mcp 结果里一行自写 `Full formatted result stored at: evidence/e1.md`
 * 就把 agent 自写文件洗成语料。 */
const DSH_SPILL_PATH_RE = /(?:^|\/)dsh-spill-[^/]+\/session-[0-9a-f]{12}\/[0-9a-f]{12}-[^/]+$/
const isDshSpillPath = (p: string): boolean => isAbsolute(p) && DSH_SPILL_PATH_RE.test(p)
const extractSpillPaths = (text: unknown): string[] => [...textOfStrict(text).matchAll(/Full formatted result stored at:\s*(.+?)\.(?:\s+(?:Use read|Read\b|[^\n)]*\))|\))/g)]
  .map(m => canonicalSpillPath(m[1])).filter(p => p !== '' && isDshSpillPath(p))
function targetPathOf(rawArgs: unknown): string | null {
  let args = rawArgs
  if (typeof args === 'string') { try { args = JSON.parse(args) } catch { return null } }
  const record = args !== null && typeof args === 'object' ? args as Record<string, unknown> : null
  const p = record === null ? null : (record.path ?? record.file_path)
  return typeof p === 'string' && p.trim() !== '' ? canonicalSpillPath(p) : null
}
const stripTrailing = (u: string): string => u.replace(/\/+$/, '')
const hostOf = (u: string): string | null => { try { return new URL(u).host } catch { return null } }
/**
 * 会话日志语料——**只认取回类工具事件**：`web_fetch` / `web_search` 的 call 与 result，
 * 加 **MCP 工具的结果**（2026-10-16 BUG-029 类别②取向 (a)：本仓已采纳本地 Playwright MCP，
 * 浏览器取回是真实取证路径——把"MCP 读回过"判成"伪造"是量具说谎）。
 *
 * ⚠ MCP **调用参数**不进语料（与 web 工具不同）：web_fetch/web_search 的参数**就是取回目标**
 * （`url` / `query`，语义即"我要取这个"）；MCP 参数是 agent 自撰的任意代码/文本，把它算作
 * 取证会把"在脚本里写过一个 URL"洗成"取回过"——那正是本审计要防的自证。MCP 只认**结果**
 * （外部返回的内容）。裸域名同理只从结果里抽。
 *
 * ⚠ 为什么必须剔除 agent 自撰文本（2026-09-26 实测的重大缺陷）：原版吞掉**全部** tool/call 与
 * tool/result，其中 `write` 的 arguments **就是被审的那张证据卡本身**、`read`/`grep` 的 result 又把
 * 它读回来——于是"摘录可回溯"在很大程度上是**自证**。实测：判"已溯源"的摘录里，deep-research 有
 * 102/279、infra 有 266/333 仅由自撰事件命中；把语料限到 web 结果后，真实可回溯降到 196/446 与
 * 51/368。更糟的是：任何 normalize 放宽都会把它推成 446/446 满堂红（实测未溯源的 167/167、35/35
 * 全部被"修好"）——**一个能自证的审计等于不存在**。
 *
 * 返回：webUrls（取回事件里出现过的 URL——含搜索结果列表、编码/协议相对/裸域名形态的归一）/
 * bareHosts（只以裸域名形态出现过的 host，仅供域名级判定）/ fetchedOk / fetchFailed（web_fetch 的
 * 成败，按 call 的 url 与 result 的 `Fetched …` vs `Error:` 判定——**MCP 不计入**：浏览器内容里
 * （MCP 不计入：浏览器内容里出现某 URL 不等于"单独抓取过该 URL"，档位不许因此升级）/ webChunks（取回结果正文分片）。
 */
export function buildCorpus(
  root: string,
  slug: string | null = null,
  readLog: EvidenceLogReader = skipUnreadableLogReader,
): EvidenceCorpus {
  const webUrls = new Set<string>()
  const bareHosts = new Set<string>()
  const fetchedOk = new Set<string>()
  const fetchFailed = new Set<string>()
  const webChunks: string[] = []
  let sessionFiles = 0
  let windowFiles = 0
  let windowSkipped = 0
  let retrievalEvents = 0
  if (!existsSync(root)) return { webUrls, bareHosts, fetchedOk, fetchFailed, webChunks, sessionFiles, windowFiles, windowSkipped, retrievalEvents }
  const isFetchTool = (name: unknown): boolean => name === 'web_fetch' || name === 'web_search'
  const isMcpTool = (name: unknown): boolean => typeof name === 'string' && name.startsWith('mcp__')
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, ent.name)
      if (ent.isDirectory()) walk(p)
      else if (/\.jsonl(\.zstd)?$/.test(ent.name)) {
        sessionFiles += 1
        const text = readLog(p)
        if (text === null) continue
        // BUG-863：slug 窗必须有边界——裸 substring 让 `drt_ai` 吸入 `drt_ai_safety` 的会话。
        if (slug && !new RegExp(`(^|[^A-Za-z0-9_.-])${slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z0-9_.-])`).test(text)) { windowSkipped += 1; continue }
        windowFiles += 1
        const callName = new Map<unknown, unknown>()
        const callUrl = new Map<unknown, string>()
        const callReadTarget = new Map<unknown, string>()
        const spillPaths = new Set<string>()
        const isSpillReaderTool = (name: unknown): boolean => name === 'read' || name === 'grep'
        for (const line of text.split('\n')) {
          if (!/"type"\s*:\s*"tool[/-]/.test(line)) continue
          let event: unknown
          try { event = JSON.parse(line) } catch { continue }
          const type = fieldOf(event, 'type')
          if (type !== 'tool/call' && type !== 'tool/result' && type !== 'tool-call' && type !== 'tool-result') continue
          const data = fieldOf(event, 'data')
          const payload = JSON.stringify(data ?? {}).replace(/\\\//g, '/')
          if (type === 'tool/call' || type === 'tool-call') {
            const name = fieldOf(data, 'name')
            const callId = fieldOf(data, 'callId')
            const hasValidCallId = typeof callId === 'string' && callId.trim() !== ''
            if (hasValidCallId) callName.set(callId, name)
            if (isFetchTool(name)) {
              retrievalEvents += 1
              const us = urlsOf(payload)
              for (const u of us) webUrls.add(u)
              const argsObj = fieldOf(data, 'arguments')
              const parsedArgs = typeof argsObj === 'string'
                ? (() => { try { return JSON.parse(argsObj) as unknown } catch { return null } })()
                : argsObj
              const directUrl = fieldOf(parsedArgs, 'url')
              if (name === 'web_fetch' && hasValidCallId && typeof directUrl === 'string' && directUrl.trim() !== '') {
                callUrl.set(callId, directUrl.trim())
              }
            } else if (isSpillReaderTool(name) && hasValidCallId) {
              const target = targetPathOf(fieldOf(data, 'arguments'))
              if (target !== null) callReadTarget.set(callId, target)
            }
            continue
          }
          // tool/result：按 callId 反查工具名（result 自身不带名字；无有效 callId 一律跳过防止 undefined 碰撞，BUG-1115）
          const id = fieldOf(fieldOf(data, 'message'), 'toolCallId') ?? fieldOf(data, 'toolCallId')
          if (typeof id !== 'string' || id.trim() === '') continue
          const name = callName.get(id)
          const mcp = isMcpTool(name)
          const readTarget = isSpillReaderTool(name) ? callReadTarget.get(id) : undefined
          const spillHit = readTarget !== undefined && spillPaths.has(readTarget)
          if (!isFetchTool(name) && !mcp && !spillHit) continue
          retrievalEvents += 1
          for (const u of urlsOf(payload)) webUrls.add(u)
          for (const h of hostsOf(payload)) bareHosts.add(h)
          const rawBody = contentTextOf(fieldOf(fieldOf(data, 'message'), 'content') ?? '')
          for (const sp of extractSpillPaths(rawBody)) spillPaths.add(sp)
          if (name === 'web_fetch') {
            const target = callUrl.get(id)
            if (target !== undefined) {
              if (rawBody.trimStart().startsWith('Error:')) fetchFailed.add(target)
              else if (rawBody.includes('Fetched ')) fetchedOk.add(target)
            }
          }
          const clipped = rawBody.slice(0, 4 * 1024 * 1024)
          webChunks.push(normalize(clipped))
          if (PAREN_LINK_RE.test(clipped)) {
            PAREN_LINK_RE.lastIndex = 0
            webChunks.push(normalize(clipped.replace(PAREN_LINK_RE, '')))
          }
        }
      }
    }
  }
  walk(root)
  return { webUrls, bareHosts, fetchedOk, fetchFailed, webChunks, sessionFiles, windowFiles, windowSkipped, retrievalEvents }
}
export function auditBundle(
  bundleDir: string,
  sessionsRoot: string,
  { readLog = skipUnreadableLogReader }: { readLog?: EvidenceLogReader | undefined } = {},
): EvidenceAuditResult {
  const evDir = join(bundleDir, 'evidence')
  const findings: EvidenceFinding[] = []
  const evidence: EvidenceRecord[] = []
  const topicsPath = join(bundleDir, 'topics.md')
  const topicsText = existsSync(topicsPath) ? readFileSync(topicsPath, 'utf8') : ''
  const topicsLenses = topicsText === '' ? [] : lensScanOf(topicsText).ids
  const topicIds: Set<string> = topicsText === '' ? new Set<string>() : new Set(parseTopicsReport(topicsText).topics.keys())
  if (existsSync(evDir)) {
    for (const f of readdirSync(evDir).filter(x => isEvidenceCardName(x)).sort()) {
      const raw = readFileSync(join(evDir, f), 'utf8')
      const { fm, body } = splitFrontmatter(raw)
      const rec: EvidenceRecord = { file: f, fm, claimedUrls: [], quotes: [], shortQuotes: [] }
      if (fm?.source_url) rec.claimedUrls.push(fm.source_url)
      rec.claimedUrls.push(...urlsOf(body))
      rec.claimedUrls = [...new Set(rec.claimedUrls)]
      const secLines = []
      let inQuoteSec = false
      // BUG-941：围栏里的 `## 其他` 不是节界——先掩码再扫原文摘录节。
      for (const line of maskMarkdownLines(stripBom(body))) {
        if (/^##\s/.test(line)) { inQuoteSec = /^##\s*原文摘录/.test(line); continue }
        if (inQuoteSec) secLines.push(line)
      }
      for (const line of secLines) {
        const m = /^>\s*(.+)$/.exec(line)
        const quoteText = m?.[1]
        if (quoteText === undefined) continue
        const quote = quoteText.trim()
        if (quote === '') continue
        if (quote.length >= 16) rec.quotes.push(quote)
        else rec.shortQuotes.push(quote)
      }
      for (const quote of rec.shortQuotes) {
        findings.push({ level: 'INFO', file: f, kind: '短引文未回溯', detail: `「${quote}」（${quote.length} 字）——太短未进入转写回溯，需人工核对` })
      }
      if (!fm) findings.push({ level: 'MAJOR', file: f, kind: '契约不符', detail: '无 frontmatter（硬五字段全缺）——存量散文式证据卡' })
      else {
        for (const k of EVIDENCE_HARD_FIELDS) {
          if (!fm[k]) findings.push({ level: 'MAJOR', file: f, kind: '契约不符', detail: `缺字段 ${k}` })
        }
        if (!fm.source_tier || !fm.publisher) findings.push({ level: 'INFO', file: f, kind: '未分级', detail: '软二字段（source_tier/publisher）缺失' })
        const quality = scalarOf(fm.quality)
        if (quality !== '' && !QUALITY_VALUES.includes(quality)) {
          findings.push({ level: 'MAJOR', file: f, kind: '值域非法', detail: `quality=${quality} ∉ {${QUALITY_VALUES.join('/')}}` })
        }
        const tier = scalarOf(fm.source_tier)
        if (tier !== '' && !TIER_VALUES.includes(tier)) {
          findings.push({ level: 'MAJOR', file: f, kind: '值域非法', detail: `source_tier=${tier} ∉ {${TIER_VALUES.join('/')}}` })
        }
        const publisher = scalarOf(fm.publisher)
        if (publisher !== '' && !isPublisherDomain(publisher)) {
          findings.push({ level: 'MAJOR', file: f, kind: '值域非法', detail: `publisher=${publisher} 不是注册域（host.tld；localhost 例外）` })
        }
        for (const m of (fm.supports ?? '').matchAll(/T\d+/g)) {
          if (topicIds.size > 0 && !topicIds.has(m[0])) {
            findings.push({ level: 'MAJOR', file: f, kind: 'supports 越界', detail: `supports ${m[0]} 不在 topics.md` })
          }
        }
        const lens = scalarOf(fm.lens)
        if (lens !== '' && topicsLenses.length > 0 && !topicsLenses.includes(lens)) {
          findings.push({ level: 'MAJOR', file: f, kind: 'lens 越界', detail: `lens=${lens} 不在 topics.md 的 lenses 集合（${topicsLenses.join('/')}）` })
        }
      }
      evidence.push(rec)
    }
  }
  const prov = provenanceOf(bundleDir)
  findings.push(...prov.findings)
  const newRun = existsSync(join(bundleDir, 'run.md'))
  const validLocal = new Map([...prov.records].filter(([, r]) => {
    if (r.kind !== 'local-file' || typeof r.sha256 !== 'string' || typeof r.path !== 'string') return false
    const contained = resolveContainedPath(bundleDir, r.path)
    return contained !== null && sha256OfFile(contained) === r.sha256.toLowerCase()
  }))
  const bundleName = bundleBasenameOf(bundleDir)
  const corpus = buildCorpus(sessionsRoot, bundleName, readLog)
  if (bundleName && corpus.windowFiles === 0) {
    findings.push({
      level: prov.records.size > 0 ? 'INFO' : 'MAJOR',
      file: '—',
      kind: prov.records.size > 0 ? '语料缺席，provenance 离线' : '语料窗零命中',
      detail: `没有会话日志提及 ${bundleName}——` + (prov.records.size > 0
        ? `以 provenance/ 的 ${prov.records.size} 条离线证明为准（不冒充会话审计）`
        : '审计对象与语料不匹配（核对 --sessions 根或 run 是否在本机跑过）；窗内 0 文件 = 三条溯源断言全部失据'),
    })
  }
  const corpusUrlSet = new Set([...corpus.webUrls].map(stripTrailing))
  // 2026-10-16（BUG-029）：域名来源含 **bareHosts**（只以裸域名形态出现过的 host——链接文本/正文）；
  const hosts = new Set()
  for (const u of corpusUrlSet) {
    const h = hostOf(u)
    if (h !== null) hosts.add(h)
  }
  for (const h of corpus.bareHosts) hosts.add(h)
  const fetchedOkSet = new Set([...corpus.fetchedOk].map(stripTrailing))
  const fetchFailedSet = new Set([...corpus.fetchFailed].map(stripTrailing))
  let urlOk = 0
  let urlTotal = 0
  let srcFetched = 0
  let srcNeverFetched = 0
  for (const rec of evidence) {
    const src = rec.fm?.source_url
    const id = rec.file.replace(/\.md$/, '')
    const local = validLocal.get(id)
    const srcIsLocal = typeof src === 'string' && src.startsWith('file://')
    if (srcIsLocal) {
      if (local) srcFetched += 1
      else findings.push({ level: newRun ? 'MAJOR' : 'INFO', file: rec.file, kind: '本地源缺 provenance', detail: `${src.slice(0, 100)}——新 run 用 provenance/<id>.json（kind=local-file）离线证明；旧场只提示` })
    } else if (typeof src === 'string' && src.length > 0) {
      const su = stripTrailing(src)
      if (fetchedOkSet.has(su)) srcFetched += 1
      else {
        srcNeverFetched += 1
        const srcHost = hostOf(src)
        // 四档措辞按**证据强度**分（BUG-029：域名出现过却写"从未出现"= 措辞说谎；档位不变，仍是 MAJOR）
        const kind = fetchFailedSet.has(su) ? '声明抓取但抓取失败'
          : (corpusUrlSet.has(su) ? '取回语料里出现过、未真正抓取'
            : (srcHost !== null && hosts.has(srcHost) ? '仅域名出现过、该 URL 未被抓取' : '本 run 取回语料里从未出现过'))
        findings.push({ level: 'MAJOR', file: rec.file, kind: 'source_url 未抓取', detail: `${kind}：${src.slice(0, 100)}` })
      }
    }
    for (const u of rec.claimedUrls) {
      urlTotal += 1
      if (u.startsWith('file://')) {
        if (local) { urlOk += 1; continue }
        if (newRun) {
          findings.push({ level: 'MAJOR', file: rec.file, kind: '本地源缺 provenance', detail: `新 run 的 file:// 源需要 provenance/<id>.json：${u.slice(0, 100)}` })
          continue
        }
      }
      if (corpusUrlSet.has(stripTrailing(u))) { urlOk += 1; continue }
      const host = hostOf(u)
      if (host !== null && hosts.has(host)) {
        findings.push({ level: 'MAJOR', file: rec.file, kind: '仅域名可溯源', detail: `具体路径未在本 run 取回语料中出现（域名出现过）：${u.slice(0, 100)}` })
        continue
      }
      // 会把"别的 run 搜到过"读成"哪儿都没有"（BUG-029 复核：ai-coding-security 那场判定成立，错的是措辞）。
      findings.push({ level: 'CRITICAL', file: rec.file, kind: '伪造链接/未溯源', detail: `域名与 URL 都未出现在本 run 语料窗内的取回事件里（web_fetch/web_search/MCP 结果）：${u.slice(0, 100)}` })
    }
  }
  const webText = corpus.webChunks.join('\u0000')
  const inWeb = (x: string): boolean => x.length >= 8 && webText.includes(x)
  const coverage = (n: string): number => {
    if (inWeb(n)) return 1
    const N = 16
    const STRIDE = 8
    const sh = []
    for (let i = 0; i + N <= n.length; i += STRIDE) sh.push(n.slice(i, i + N))
    if (sh.length === 0) return 0
    const cap = 40
    const step = Math.max(1, Math.ceil(sh.length / cap))
    const use = sh.filter((_, i) => i % step === 0)
    return use.filter(inWeb).length / use.length
  }
  const ELLIPSIS_SPLIT_RE = /\[\s*(?:…|\.{3})\s*\]|…|\.{3}/
  const quoteCoverage = (rawQuote: string): number => {
    if (!ELLIPSIS_SPLIT_RE.test(rawQuote)) return coverage(normalize(rawQuote))
    const segments = rawQuote.split(ELLIPSIS_SPLIT_RE).map(part => normalize(part)).filter(seg => seg.length >= 4)
    if (segments.length < 2 || !segments.some(seg => seg.length >= 8)) return coverage(normalize(rawQuote))
    let weighted = 0
    let totalLen = 0
    for (const seg of segments) {
      const score = seg.length >= 8 ? coverage(seg) : (webText.includes(seg) ? 1 : 0)
      weighted += score * seg.length
      totalLen += seg.length
    }
    return totalLen === 0 ? 0 : weighted / totalLen
  }
  let quoteOk = 0
  let quoteTotal = 0
  let quoteComposite = 0
  let quoteBad = 0
  let shortQuotes = 0
  for (const rec of evidence) {
    shortQuotes += rec.shortQuotes.length
    for (const q of rec.quotes) {
      quoteTotal += 1
      const cov = quoteCoverage(q)
      if (cov >= 0.95) { quoteOk += 1; continue }
      if (cov >= 0.6) {
        quoteComposite += 1
        findings.push({ level: 'INFO', file: rec.file, kind: '摘录非逐字（复合/标注/截断）', detail: `web 语料覆盖率 ${cov.toFixed(2)}：${q.slice(0, 60)}` })
        continue
      }
      quoteBad += 1
      findings.push({ level: 'MAJOR', file: rec.file, kind: '转写不符', detail: `web 语料覆盖率仅 ${cov.toFixed(2)}（摘录文字在抓取到的来源里基本找不到）：${q.slice(0, 60)}` })
    }
  }
  let finalRefs = 0
  let finalBroken = 0
  const finalPath = join(bundleDir, 'final.md')
  const finalAltPath = join(bundleDir, 'final', 'final.md')
  if (!existsSync(finalPath) && !existsSync(finalAltPath)) {
    findings.push({ level: 'CRITICAL', file: 'final.md', kind: '防空语料', detail: 'run 根与 final/ 下都没有 final.md——final 溯源链无处可查；这不是"通过"，是没有对象' })
  } else if (!existsSync(finalPath)) {
    findings.push({ level: 'MAJOR', file: 'final.md', kind: '当前版位置违约', detail: '当前版在 final/final.md——契约钉死在 run 根（[来源: evidence/] 相对 run 根解析）；链检查按实际位置执行' })
  }
  const finalActual = existsSync(finalPath) ? finalPath : finalAltPath
  if (existsSync(finalActual)) {
    // 只清同行代码 span（占位说明）；跨行/不成对反引号不得吞掉正文引用（BUG-863）。
    const finalText = readFileSync(finalActual, 'utf8').replace(/`[^`\n]*`/g, '')
    for (const m of finalText.matchAll(/\[来源\s*[:：]\s*evidence\/([^\]]+?)\]/g)) {
      finalRefs += 1
      const refTarget = m[1]
      if (refTarget === undefined) continue
      const whole = refTarget.trim()
      const path = whole.split(/[\s§]/)[0] // 路径只取到空白/§ 为止（`xx.md §四` 是节指引，不是文件名）
      if (path === undefined) continue
      // BUG-863：引用必须 resolve 后落在 evidence/ 内、且是普通文件——拦 `../question.md`、`.` 目录冒充、
      const targetAbs = resolve(evDir, path)
      const lexRel = relative(evDir, targetAbs)
      let targetQualifies = false
      if (lexRel !== '' && !lexRel.startsWith('..') && !isAbsolute(lexRel)) {
        try {
          const realTarget = realpathSync(targetAbs)
          const realRoot = realpathSync(evDir)
          const realRel = relative(realRoot, realTarget)
          targetQualifies = realRel !== '' && !realRel.startsWith('..') && !isAbsolute(realRel) && statSync(realTarget).isFile()
        } catch {
          targetQualifies = false
        }
      }
      if (!targetQualifies) {
        finalBroken += 1
        findings.push({ level: 'CRITICAL', file: 'final.md', kind: '溯源断链', detail: `[来源: evidence/${whole}] 指向的文件不存在或越出 evidence/ 普通文件边界` })
      } else if (path !== whole) {
        findings.push({ level: 'MAJOR', file: 'final.md', kind: '引用格式偏差', detail: `[来源: evidence/${whole}] 括号内含节指引；契约格式只写文件路径（文件本身存在）` })
      }
    }
  }
  const byTopic = new Map<string, Set<string>>()
  for (const rec of evidence) {
    if (!rec.fm?.supports) continue
    const t = rec.fm.supports
    let domain = rec.fm.publisher ?? null
    if (domain === null && rec.claimedUrls[0] !== undefined) {
      try { domain = new URL(rec.claimedUrls[0]).hostname } catch { domain = null }
    }
    if (!byTopic.has(t)) byTopic.set(t, new Set<string>())
    if (domain) byTopic.get(t)?.add(domain)
  }
  for (const [t, domains] of byTopic) {
    if (domains.size < 2) findings.push({ level: 'INFO', file: '(佐证结构)', kind: '单域 topic', detail: `${t} 仅 ${domains.size} 个独立域名（交叉验证纪律：关键结论 ≥2 独立信源——判定归 critic，此处机械提示）` })
  }
  const critical = findings.filter(f => f.level === 'CRITICAL')
  const major = findings.filter(f => f.level === 'MAJOR')
  const info = findings.filter(f => f.level === 'INFO')
  const report = `# Evidence Audit — ${bundleBasenameOf(bundleDir)}（${new Date().toISOString()}）

> 由 checks/run-gates/evidence-audit.ts 生成（keyless 机械对账；正本判据 = 研究手册 §证据文件契约）。
> 会话语料：${corpus.sessionFiles} 个日志文件（**语料窗**：提及本 run slug 的 ${corpus.windowFiles} 个在窗内${corpus.windowSkipped > 0 ? `、${corpus.windowSkipped} 个窗外不计入对账` : ''}——跨 run URL 不得作证）、${corpus.retrievalEvents} 个 **取回事件**（web_fetch/web_search 的调用与结果 + MCP 工具结果；${corpus.webUrls.size} 个 URL；已剔除 agent 自撰文本——否则摘录审计自证）。

## 概要

| 检查 | 结果 |
|---|---|
| 证据文件 | ${evidence.length} 份（frontmatter 契约符合：${evidence.filter(r => r.fm).length} 份） |
| ① URL 溯源 | ${urlOk}/${urlTotal} 可回溯到会话日志工具事件 |
| ② 摘录转写回溯 | ${quoteOk}/${quoteTotal} 可在工具结果语料中找到；短引文 ${shortQuotes} 条未回溯 |
| ③ final 溯源链 | ${finalRefs} 条引用，断链 ${finalBroken} 条 |
| 发现 | CRITICAL ${critical.length} · MAJOR ${major.length} · INFO ${info.length} |

## CRITICAL（伪造链接 / 溯源断链）

${critical.length === 0 ? '（无）' : critical.map(f => `- **${f.file}** [${f.kind}] ${f.detail}`).join('\n')}

## MAJOR（契约不符 / 转写不符）

${major.length === 0 ? '（无）' : major.map(f => `- **${f.file}** [${f.kind}] ${f.detail}`).join('\n')}

## INFO（未分级 / 佐证结构提示）

${info.length === 0 ? '（无）' : info.map(f => `- **${f.file}** [${f.kind}] ${f.detail}`).join('\n')}
`
  return { findings, criticalCount: critical.length, stats: { evidence: evidence.length, withFm: evidence.filter(r => r.fm).length, urlOk, urlTotal, srcFetched, srcNeverFetched, quoteOk, quoteTotal, quoteComposite, quoteBad, shortQuotes, finalRefs, finalBroken, critical: critical.length, major: major.length, info: info.length, sessionFiles: corpus.sessionFiles, windowFiles: corpus.windowFiles, windowSkipped: corpus.windowSkipped }, report }
}
