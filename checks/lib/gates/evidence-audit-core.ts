// evidence-audit-core.ts — run bundle 证据溯源审计的判据核心（keyless 纯逻辑）。
// 从 checks/run-gates/evidence-audit.ts 拆出（2026-10-09 layering 二代：tests/
// tests/run/gates/evidence-audit.spec.ts 消费 auditBundle——驱动壳起子进程（zstd CLI），不得被 tests
// import；三条断言与语料窗的判据注释住在驱动壳头注，本文件只搬函数与判据内注释）。
// readLog 注入（company keyless-imports 的 injected readers 同型）：默认纯 reader 只读
// .jsonl——.zstd 报线索后返回 null（调用方跳过该文件，语料缺失偏红方向）；zstd CLI
// reader 由驱动壳注入（checks/run-gates/evidence-audit.ts——多帧拼接日志靠 CLI 解全帧，
// 行为不变）。返回 null 与抛错都按"跳过该文件"处理，不吞整个目录。
// 消费方：checks/run-gates/evidence-audit.ts（驱动壳）+ tests/tests/run/gates/evidence-audit.spec.ts（纯 .jsonl 夹具直调）。
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import { splitFrontmatter } from '../shared/frontmatter.ts'
import { fieldOf, textOfStrict } from '../shared/unknown-readers.ts'
import { stripBom } from '../../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { isEvidenceCardName } from '../../../packages/deep-research-pack/src/lib/run/bundle.ts'
import { provenanceOf, sha256OfFile } from './provenance.ts'
import { bundleBasenameOf, resolveContainedPath } from '../../../packages/deep-research-pack/src/host/bundle-path.ts'
import { lensScanOf } from './protocol-core.ts'
import { parseTopicsReport } from './findings-core.ts'
import { lensScopeIssueOf, type TopicState } from '../../../packages/deep-research-pack/src/lib/run/topics-schema.ts'

/** evidence 八字段（模板/手册正本；BUG-250）：审计必须逐一消费，不允许“模板有键、审计没读”。 */
export const EVIDENCE_FIELDS = Object.freeze(['source_url', 'retrieved_at', 'quality', 'found_by', 'supports', 'lens', 'source_tier', 'publisher'])
/** 硬六字段（缺 = MAJOR）；source_tier/publisher 是软二（缺 = INFO 未分级，不否决有效性）。 */
export const EVIDENCE_HARD_FIELDS = Object.freeze(['source_url', 'retrieved_at', 'quality', 'found_by', 'supports', 'lens'])
/** quality 闭集（手册 A–D；BUG-251）。 */
export const QUALITY_VALUES = Object.freeze(['A', 'B', 'C', 'D'])
/** source_tier 闭集（primary/secondary/tertiary/weak；BUG-251）。 */
export const TIER_VALUES = Object.freeze(['primary', 'secondary', 'tertiary', 'weak'])

/** 一条审计发现（CRITICAL 计红 / MAJOR 计红 / INFO 提示）。 */
export interface EvidenceFinding {
  level: 'CRITICAL' | 'MAJOR' | 'INFO'
  file: string
  kind: string
  detail: string
}

/** 证据卡的工作副本（解析 frontmatter + 摘录 + 主张 URL 后的中间态）。 */
interface EvidenceRecord {
  file: string
  fm: Record<string, string> | null
  claimedUrls: string[]
  quotes: string[]
  shortQuotes: string[]
}

/** 取回语料（web_fetch/web_search 调用与结果 + MCP 结果）。 */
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

/** 审计统计面（报告与消费方共用）。 */
export interface EvidenceAuditStats {
  evidence: number
  gapCards: number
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

/** 审计结论。 */
export interface EvidenceAuditResult {
  findings: EvidenceFinding[]
  criticalCount: number
  stats: EvidenceAuditStats
  report: string
}

/** 会话日志 reader（zstd 解压由驱动壳注入；返回 null = 跳过该文件）。 */
export type EvidenceLogReader = (path: string) => string | null

import { isGapCardText, isPublisherDomain, normalizeEvidenceSourceUrl } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
export { isPublisherDomain }

const scalarOf = (value: unknown): string => textOfStrict(value).trim().replace(/^['"]|['"]$/g, '')

/** 纯日志 reader：.jsonl 直读；.zstd 报线索后返回 null（跳过该文件，语料缺失偏红方向）。
 *  zstd CLI 解压由驱动壳注入，本模块零子进程。 */
const skipUnreadableLogReader: EvidenceLogReader = (p) => {
  if (p.endsWith('.zstd')) {
    console.error(`evidence-audit-core: ${p} 是压缩日志——纯 reader 不解压，跳过该文件（语料缺失偏红方向）；zstd 读取由驱动壳注入（checks/run-gates/evidence-audit.ts）`)
    return null
  }
  return readFileSync(p, 'utf8')
}


// 尾部清理集（2026-09-26 实测修复）：原版只剥 ASCII `.,;:)]`，于是证据卡里形如
// `` `https://x/y`（HTTP 200） `` 的写法被抽成 `https://x/y`（HTTP`——**不匹配语料 → 假 CRITICAL**。
// 现把反引号与全角括号一并排除/剥除（URL 内本就不会出现这两类字符）。
// ⚠ 反斜杠也必须排除（2026-09-26 实测）：tool/call 的 `arguments` 是内嵌 JSON 字符串，`JSON.stringify`
// 会把内层引号转义成 `\"`，于是 URL 尾巴上粘一个 `\`——抽成 `https://x/y\` 与卡片的干净 URL 对不上，
// 直接导致"真抓过的 source_url 被判没抓过"。URL 内本就不会出现反斜杠。
const URL_RE = /https?:\/\/(?:[^\s>)）』」"'\]，。；`（\\]|\([^\s()]*\))+/g
const TRIM_TAIL = /[.,;:)\]`）】」'"\\]+$/

// 协议相对 `//host/…`（2026-10-16 BUG-029 实测补）：搜索列表/页面源码里的链接常以 //host 承载，
// 抽取器原先只认字面 http(s):// → 目标 URL 读不出 → 假 CRITICAL。前视排除 `:` 与 `/`：
// 否则会从 `https://host/…` 中间再切一份出来（重复计数）。命中后补 `https:` 归一（两边同规）。
const PROTO_REL_RE = /(?<![:/\w])\/\/(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?::\d+)?(?:[/?#][^\s>)）』」"'\]，。；`（\\]*)?/g
// 裸域名 / 链接文本（2026-10-16 同上）：**只喂"域名级出现过"判定，不冒充 URL 级命中**。
// 尾部标签要求纯字母（≥2）——滤掉 `session.v4` / `v1.2` 这类版本号形态；误收 `final.md`
// 之类无害（hosts 集只被"声称 URL 的 host"查询，多收不产生命中）。
const BARE_HOST_RE = /(?:^|[^\w./@-])((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,})(?![\w-])/g

// 逐 `%XX` 序列容错解码（BUG-029 修法硬约束）：抽取前先造一份解码副本。
// ⚠ **不得整串 decodeURIComponent**——真实 payload 含孤立 `%`（HTML/CSS 里常见）会抛错，
// try/catch 吞掉后退化为原串 → 静默 0 命中（本轮先踩到的坑，卡片 §修法可行性预验证 有记录）。
// 逐序列粒度：坏序列原样保留，不牵连同串的好序列。
const decodePct = (s: string): string => s.replace(/(?:%[0-9A-Fa-f]{2})+/g, (seq) => {
  try { return decodeURIComponent(seq) } catch { return seq }
})

/** 抽 URL：原串 + 容错解码副本各扫一遍（编码形态 / 协议相对都归一成 `http(s)://…`）。 */
const urlsOf = (text: string): string[] => {
  const out: string[] = []
  for (const variant of [text, decodePct(text)]) {
    for (const m of variant.matchAll(URL_RE)) out.push(m[0].replace(TRIM_TAIL, ''))
    for (const m of variant.matchAll(PROTO_REL_RE)) out.push(`https:${m[0].replace(TRIM_TAIL, '')}`)
  }
  return out
}
/** 抽裸域名（域名级判定专用；不产生 URL 级命中）。 */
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
/** 剥除内联 HTML 标签与 Markdown 行内超链接目标（保留锚文本；不误伤 `128K<Token` 类比较符）。 */
const stripHtmlAndLinks = (s: unknown): string => textOfStrict(s)
  .replace(/<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*)?\/?>/g, '')
  .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/\/|\/)[^)\s]+\)/g, '$1')

/** 剥除财经/门户页注入的括号行内链接徽章（如 `([688256-CN](https://...))`），仅用于网页语料辅助视图。 */
const PAREN_LINK_RE = /\(\s*\[[^\]]+\]\((?:https?:\/\/|\/\/|\/)[^)\s]+\)\s*\)/g

/** 规范化（CJK 安全）：先剥 HTML/Markdown 行内超链接目标，再去全部空白 + markdown 强调符 + 小写。 */
// 去空白 + markdown 语法符（强调/引用/标题/列表/表格分隔 `|`）+ **引号/书名号类装饰符** +
// **反斜杠转义**。引号与转义都是实测补的：59 条逐字摘录只因卡片用 `"…"` 包住原文被判失败；
// 第四场 run 又有 33+ 条只因 `128K\<Token≤256K`（卡片把 `<` 转义成 `\<` 防止被当 HTML 标签、
// 来源页无转义）整条失配——判据是"文字是否来自来源"，不是"装饰与转义是否一致"。
export const normalize = (s: unknown): string => stripHtmlAndLinks(s).replace(/[\\\s>*_`#·•|"'“”‘’「」『』]+/gu, '').toLowerCase()

/** 从 tool/result 的 message.content 提取纯文本（避免 JSON.stringify 转义污染 HTML/spill 解析）。 */
const contentTextOf = (content: unknown): string => {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return JSON.stringify(content ?? '')
  const parts: readonly unknown[] = content
  return parts.map(part => (
    part !== null && typeof part === 'object' && 'text' in part && typeof part.text === 'string' ? part.text : JSON.stringify(part)
  )).join('\n')
}

/** 规范化 spill 路径（抹平 macOS `/private/var/` 与 `/var/` 等价前缀）。 */
const canonicalSpillPath = (p: unknown): string => textOfStrict(p).trim().replace(/^\/private(\/(?:var|tmp)\/)/, '$1')

/** 从 DSH spill-policy 提示提取已登记 spill 路径（正本 = vendor/dsh spill-policy/src/notice.ts）。 */
/** DSH spill-local 的默认 locator 形状：`<tmp>/dsh-spill-<rand>/session-<sha12>/<rand12>-<name>`。
 * BUG-863：notice 文本只是约定、不是来源鉴权（vendor notice.ts 自己也这么说）；限定到真实的
 * spill 路径形状，别让 web/mcp 结果里一行自写 `Full formatted result stored at: evidence/e1.md`
 * 就把 agent 自写文件洗成语料。 */
const DSH_SPILL_PATH_RE = /(?:^|\/)dsh-spill-[^/]+\/session-[0-9a-f]{12}\/[0-9a-f]{12}-[^/]+$/
const isDshSpillPath = (p: string): boolean => isAbsolute(p) && DSH_SPILL_PATH_RE.test(p)
const extractSpillPaths = (text: unknown): string[] => [...textOfStrict(text).matchAll(/Full formatted result stored at:\s*(.+?)\.(?:\s+(?:Use read|Read\b|[^\n)]*\))|\))/g)]
  .map(m => canonicalSpillPath(m[1])).filter(p => p !== '' && isDshSpillPath(p))

/** 从 read/grep tool/call 的 arguments 提取目标路径；解析失败返回 null。 */
function targetPathOf(rawArgs: unknown): string | null {
  let args = rawArgs
  if (typeof args === 'string') { try { args = JSON.parse(args) } catch { return null } }
  const record = args !== null && typeof args === 'object' ? args as Record<string, unknown> : null
  const p = record === null ? null : (record.path ?? record.file_path)
  return typeof p === 'string' && p.trim() !== '' ? canonicalSpillPath(p) : null
}
const stripTrailing = (u: string): string => u.replace(/\/+$/, '')
/** 声称 URL → host（含端口）；非法 URL 返回 null（不 throw、不猜）。 */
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
        // reader 返回 null（压缩日志纯 reader 不解压 / 驱动解压失败）= 跳过该文件，不吞目录
        if (text === null) continue
        // 语料窗（审计 P3 件⑧）：只认提及本 bundle slug 的会话——跨 run 会话里的 URL
        // 不得为本 run 作证（污染实证：全 home 语料让别的 run 抓过的 URL 过审）。
        // 真实 run 会话必含 slug（写 bundle 路径的调用）；I/O 不变（解压后才知道是否在窗内），
        // 按会话组名预筛是 vendor 私有编码耦合，被否（见 RFC 输掉的方案）。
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
          // 反转义斜杠：tool/call 的 `arguments` 是内嵌 JSON 字符串，URL 在日志里是 `https:\/\/…`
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
          // 裸域名只从**结果**（外部内容）里抽：调用参数是 agent 自撰文本，不作证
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
          // 分片存储（不要 join 成一个大字符串——历史上 RangeError: Invalid string length 就是这么来的）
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

/**
 * 审计一个 run bundle（核心逻辑，可导入；keyless）。opts.readLog 注入日志 reader（默认纯
 * reader——.zstd 跳过文件偏红；驱动壳注入 zstd CLI reader 读全帧）。
 * @param bundleDir - run bundle 目录（drt_*）。
 * @param sessionsRoot - 会话日志根。
 */
// 已知限制（2026-09-26 跑 run 实测，如实记档）：
//   · ① URL 溯源 = 逐字 / 仅域名 / 都没有 三档——"域名抓过但路径是派生态"不再误判为伪造。
//   · ② 摘录回溯对**表格行**逐格判定；但**翻译或改写过的摘录永远对不上**（本仓 run 的卡片是
//     中文交付、来源多为英文，卡内译文属正常实践）。故 ② 的未命中数**不等于**伪造数，
//     读报告时看 kind 分档，别只看总数。
export function auditBundle(
  bundleDir: string,
  sessionsRoot: string,
  { readLog = skipUnreadableLogReader }: { readLog?: EvidenceLogReader | undefined } = {},
): EvidenceAuditResult {
  const evDir = join(bundleDir, 'evidence')
  const findings: EvidenceFinding[] = []
  const evidence: EvidenceRecord[] = []
  const gapCards: string[] = []
  // 本次 run 的 lens 集合（topics.md 的 `- lenses:` 行；缺席 = 不判越界，只判字段在场）。
  const topicsPath = join(bundleDir, 'topics.md')
  const topicsText = existsSync(topicsPath) ? readFileSync(topicsPath, 'utf8') : ''
  const topicsMap: Map<string, TopicState> = topicsText === '' ? new Map<string, TopicState>() : parseTopicsReport(topicsText).topics
  const topicsLenses = topicsText === '' ? [] : lensScanOf(topicsText).ids
  const topicIds: Set<string> = new Set(topicsMap.keys())
  if (existsSync(evDir)) {
    for (const f of readdirSync(evDir).filter(x => isEvidenceCardName(x)).sort()) {
      const raw = readFileSync(join(evDir, f), 'utf8')
      // 缺口卡 = 显式记账，不是证据（BUG-732 的同一分类，矩阵/占比/步骤信号早已排除）。
      // gap 卡按契约写 source_url: none / publisher: none（evidence-tool kind:'gap'）——若按
      // 证据做 URL 溯源，会把合法缺口误报 CRITICAL「伪造链接」+ 值域非法（2026-12-31 真 run 5 卡）。
      if (isGapCardText(raw)) { gapCards.push(f); continue }
      const { fm, body } = splitFrontmatter(raw)
      const rec: EvidenceRecord = { file: f, fm, claimedUrls: [], quotes: [], shortQuotes: [] }
      if (fm?.source_url) rec.claimedUrls.push(fm.source_url)
      rec.claimedUrls.push(...urlsOf(body))
      rec.claimedUrls = [...new Set(rec.claimedUrls)]
      // 只认 `## 原文摘录` 节内的 `>` 行（2026-09-26 实测：原版扫全文，5 条未溯源行根本不在摘录节里；
      // 且 `>` 被复用为卡片自己的注——指针/标签，那些不是摘录主张）。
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
        const supportedTopicIds = [...(fm.supports ?? '').matchAll(/T\d+/g)].map(m => m[0])
        for (const topicId of supportedTopicIds) {
          if (topicIds.size > 0 && !topicIds.has(topicId)) {
            findings.push({ level: 'MAJOR', file: f, kind: 'supports 越界', detail: `supports ${topicId} 不在 topics.md` })
          }
        }
        const lens = scalarOf(fm.lens)
        if (lens !== '') {
          const issue = lensScopeIssueOf(topicsMap, supportedTopicIds, lens, topicsLenses)
          if (issue !== null) {
            findings.push({
              level: 'MAJOR',
              file: f,
              kind: 'lens 越界',
              detail: `lens=${issue.lens} 不在 ${issue.scopeLabel} 声明的 lenses 集合（${issue.allowed.join('/')}）`,
            })
          }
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

  // ① URL 溯源（三档——2026-09-26 实测细化：原版只有"逐字命中/CRITICAL"两档，把
  //    「域名抓过、路径是派生态（ar5iv/PDF 变体、站点根）」也打成 CRITICAL，假阳性淹没真问题）
  //    · 逐字命中 → OK
  //    · 域名（scheme+host）命中但路径没命中 → MAJOR「仅域名可溯源」
  //    · 域名也没命中 → CRITICAL「域名与 URL 都未出现」
  // 比 host（含端口）而不是 origin：实测 run 的卡片常写 `http://…` 而日志里是 `https://…`
  // （或反之），用 origin 比会把**同一站点**判成"域名也没抓过"→ 假 CRITICAL（实测 61 次命中被误判）。
  // 2026-10-16（BUG-029）：域名来源含 **bareHosts**（只以裸域名形态出现过的 host——链接文本/正文）；
  // 它只喂本判定，不产生 URL 级命中（"域名见过" ≠ "该 URL 取回过"）。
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
    // ④ source_url 的**抓取强度**（2026-09-26 实测补的最大缺口）：契约（研究手册 :56）要求
    //    source_url 是"**真实抓取过**的 URL"，而原审计只要求它出现在**任何**工具事件里——
    //    搜索结果列表里出现过就算过。实测两场 run 共 13 张卡的 source_url **从未被抓取**。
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
        // 旧场保留原判（历史只读，不追改）——继续走下面的 CRITICAL 分支。
      }
      if (corpusUrlSet.has(stripTrailing(u))) { urlOk += 1; continue }
      const host = hostOf(u)
      if (host !== null && hosts.has(host)) {
        findings.push({ level: 'MAJOR', file: rec.file, kind: '仅域名可溯源', detail: `具体路径未在本 run 取回语料中出现（域名出现过）：${u.slice(0, 100)}` })
        continue
      }
      // 措辞限定「本 run」：跨 run 语料窗是**有意设计**（窗外会话不得作证），说"任何 web 工具事件"
      // 会把"别的 run 搜到过"读成"哪儿都没有"（BUG-029 复核：ai-coding-security 那场判定成立，错的是措辞）。
      findings.push({ level: 'CRITICAL', file: rec.file, kind: '伪造链接/未溯源', detail: `域名与 URL 都未出现在本 run 语料窗内的取回事件里（web_fetch/web_search/MCP 结果）：${u.slice(0, 100)}` })
    }
  }
  // ② 摘录转写回溯（取回工具语料 + **限定在 `## 原文摘录` 节内** + 覆盖率分档）
  //    为什么限节：原版扫正文全部 `^>` 行，实测 5 条未溯源行根本不在摘录节里（在 §解读 或节外），
  //    而且 `>` 被复用为"卡片自己的注"（指针/标签），那些不是摘录主张。
  //    为什么用覆盖率而不是二值：语料修正后，**复合摘录**（多段拼接）与**被截断的抓取**是合法形态，
  //    二值判定会把它们一律打成伪造——实测 A2/B 桶（113 条）是逐字、E/D 桶（60 条）是复合。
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
  // ③ final 溯源链（反引号内的格式说明占位不算引用——先剥 code span）
  // ⚠ 防空语料（2026-09-26 第五场 run 实测）：原版在 final.md 缺席时**静默跳过**本检查——final 链
  //   报 0/0 看着像"无引用"，实为"没查"（第五场 lead 把当前版放进了 final/final.md，审计静默放行）。
  //   现在：缺席即 findings（契约钉死在 run 根），但**仍对实际位置执行链检查**，不丢检查。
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
      // symlink 外逃；不能靠 existsSync(join(evDir,path)) 的字符串拼接静默通过。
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
        // 文件在，但引用括号里塞了节指引——契约格式是 `[来源: evidence/<file>.md]`
        findings.push({ level: 'MAJOR', file: 'final.md', kind: '引用格式偏差', detail: `[来源: evidence/${whole}] 括号内含节指引；契约格式只写文件路径（文件本身存在）` })
      }
    }
  }
  // 卡片间 source_url 去重：同一归一化 URL 被多张卡声明时，避免单源伪装为多独立信源。
  const urlToCards = new Map<string, Array<{ file: string; topics: string[] }>>()
  for (const rec of evidence) {
    const src = rec.fm?.source_url?.trim()
    if (src === undefined || src === '') continue
    const normUrl = normalizeEvidenceSourceUrl(src)
    const topics = [...new Set([...(rec.fm?.supports ?? '').matchAll(/T\d+/g)].map(m => m[0]))]
    const list = urlToCards.get(normUrl) ?? []
    list.push({ file: rec.file, topics })
    urlToCards.set(normUrl, list)
  }
  for (const [normUrl, entries] of urlToCards) {
    if (entries.length < 2) continue
    const topicOwners = new Map<string, number>()
    for (const entry of entries) {
      for (const tid of entry.topics) topicOwners.set(tid, (topicOwners.get(tid) ?? 0) + 1)
    }
    const sharedTopics = [...topicOwners.entries()].filter(([, cnt]) => cnt >= 2).map(([tid]) => tid).sort()
    const filesLabel = entries.map(e => e.file).join(', ')
    if (sharedTopics.length > 0) {
      findings.push({
        level: 'MAJOR',
        file: filesLabel,
        kind: '重复 source_url',
        detail: `多张证据卡共用同一归一化 source_url（topic=${sharedTopics.join('/')}，去重后只算 1 源）：${normUrl.slice(0, 100)}`,
      })
    } else {
      findings.push({
        level: 'INFO',
        file: filesLabel,
        kind: '重复 source_url',
        detail: `跨 topic 证据卡共用同一归一化 source_url（不计为多独立信源）：${normUrl.slice(0, 100)}`,
      })
    }
  }
  // 佐证结构（有 frontmatter 的 evidence 才能评估；先按归一化 source_url 去重再计域数）
  const byTopic = new Map<string, Set<string>>()
  const seenUrlsByTopic = new Map<string, Set<string>>()
  for (const rec of evidence) {
    if (!rec.fm?.supports) continue
    const topicKeys = [...rec.fm.supports.matchAll(/T\d+/g)].map(m => m[0])
    const targets = topicKeys.length > 0 ? topicKeys : [rec.fm.supports]
    const normSrc = rec.fm.source_url === undefined || rec.fm.source_url.trim() === ''
      ? null
      : normalizeEvidenceSourceUrl(rec.fm.source_url)
    let domain = rec.fm.publisher ?? null
    if (domain === null && rec.claimedUrls[0] !== undefined) {
      try { domain = new URL(rec.claimedUrls[0]).hostname } catch { domain = null }
    }
    for (const t of targets) {
      const seen = seenUrlsByTopic.get(t) ?? new Set<string>()
      seenUrlsByTopic.set(t, seen)
      if (normSrc !== null) {
        if (seen.has(normSrc)) continue
        seen.add(normSrc)
      }
      if (!byTopic.has(t)) byTopic.set(t, new Set<string>())
      if (domain) byTopic.get(t)?.add(domain)
    }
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
| 缺口卡 | ${gapCards.length} 份（显式 gap 记录——不参与 URL/引文对账；BUG-732 同源分类） |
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
  return { findings, criticalCount: critical.length, stats: { evidence: evidence.length, gapCards: gapCards.length, withFm: evidence.filter(r => r.fm).length, urlOk, urlTotal, srcFetched, srcNeverFetched, quoteOk, quoteTotal, quoteComposite, quoteBad, shortQuotes, finalRefs, finalBroken, critical: critical.length, major: major.length, info: info.length, sessionFiles: corpus.sessionFiles, windowFiles: corpus.windowFiles, windowSkipped: corpus.windowSkipped }, report }
}
