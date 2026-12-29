// review-contract.ts — review.md 的结构化判据（BUG-254 / 257；keyless）。
//
// 技能说 review.md 终局块必须有 topic × lens 覆盖表、CRITICAL/MAJOR 清单；
// 此前只有 readiness 被解析，覆盖表与 severity 是散文。本模块把两件事机械化：
//   ① 有 lens 的 run：覆盖表必须在场；每个 lens-bearing topic 必须有行；表内 evidence 引用
//      必须指向真实文件且 `lens` 属于该 topic 的 lenses；`—`/空 格必须同行有 gap/n-a 解释；
//   ② review 的 CRITICAL 清单：readiness PASS 时不得有未解释的 CRITICAL；
//      解释 = 显式 `resolved-critical: C1, C2`（或 all）行——只认结构，不认散文。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { splitFrontmatter } from '../shared/frontmatter.ts'
import { parseTopicsOf } from './findings-core.ts'
import { isEvidenceCardName } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { maskMarkdownLines } from '../../../packages/deep-research-pack/src/lib/shared/markdown-mask.ts'
import { isGapCardText, normalizeEvidenceSourceUrl } from '../../../packages/deep-research-pack/src/lib/run/evidence-matrix.ts'
import { textOfStrict } from '../shared/unknown-readers.ts'

const scalarOf = (value: unknown): string => textOfStrict(value).trim().replace(/^['"]|['"]$/g, '')
const stripDecor = (value: unknown): string => textOfStrict(value).replace(/\*\*|__|`/g, '').trim()
const topicIdOf = (cell: unknown): string | null => /^(T\d+)\b/.exec(stripDecor(scalarOf(cell)))?.[1] ?? null

/** 覆盖表里的计数桶（A/B 分级计数；total = 全量卡数）。 */
interface EvidenceCountBucket {
  total: number
  A: number
  B: number
}

/** 覆盖表的行（每行 = 一列单元格；首行是表头）。 */
type CoverageRow = string[]

/** 计数键 = `${topicId}|${lens}` → 桶。 */
type EvidenceCountMap = Map<string, EvidenceCountBucket>

/**
 * 多轮 review.md 时定位当前生效的最高轮终局块（H1 优先，不足两块再看 H2）；
 * 单轮 review.md 返回全文。避免历史轮（如文末 `# 第 1 轮终局块`）的覆盖表或 CRITICAL 串入终局判据。
 */
export function activeReviewScope(text: unknown): string {
  const raw = textOfStrict(text)
  const lines = raw.split('\n')
  const masked = maskMarkdownLines(raw)
  for (const level of [1, 2]) {
    const hashes = '#'.repeat(level)
    // BUG-1209：轮次标题后允许短括注（第 2 轮（复审））、分隔符后接终局（第 2 轮：终局）、
    // 连续尾词（第 2 轮 终局审查）；只认这些结构后缀，`第 2 轮覆盖表` 不误当轮次块。
    const roundRe = new RegExp(`^${hashes}\\s+(?!#)(?:第\\s*(\\d+)\\s*轮|round\\s*(\\d+))(?:\\s*(?:[（(][^）)\\n]*[）)])?(?:\\s*(?:审查|终局块?|复审|review|block))*(?:\\s*[（(][^）)\\n]*[）)])?(?:\\s*[—–\\-:：]\\s*[^\\n]*)?)?\\s*$`, 'i')
    const boundaryRe = new RegExp(`^#{1,${level}}\\s+`)
    const blocks: Array<{ round: number, text: string }> = []
    for (let i = 0; i < masked.length; i += 1) {
      const maskLine = masked[i] ?? ''
      // 文件首行 `# Review — ...` 可能是含轮次注记的文档总标题，不作分轮切片头
      if (level === 1 && i === 0 && /^#\s+Review\b/i.test(maskLine)) continue
      const m = roundRe.exec(maskLine)
      if (m === null) continue
      const round = Number(m[1] ?? m[2])
      let end = masked.length
      for (let j = i + 1; j < masked.length; j += 1) {
        if (boundaryRe.test(masked[j] ?? '')) { end = j; break }
      }
      blocks.push({ round, text: lines.slice(i, end).join('\n') })
    }
    if (blocks.length >= 2) {
      blocks.sort((a, b) => b.round - a.round)
      const top = blocks[0]
      if (top !== undefined) return top.text
    }
  }
  return raw
}

/** review.md 的 markdown 行（去首尾空白）；文件缺席 = null。 */
function linesOf(bundleDir: string): string[] | null {
  const p = join(bundleDir, 'review.md')
  return existsSync(p) ? readFileSync(p, 'utf8').split('\n') : null
}

function extractCoverageTable(text: unknown): CoverageRow[] | null {
  const lines = maskMarkdownLines(textOfStrict(text))
  // 表头 = 第一列 topic 的 markdown 表；限定在含「覆盖/lens」的标题之后（防误抓别的表）。
  const heading = lines.findIndex(line => /^#{2,4}\s+/.test(line) && /(覆盖|topic\s*[×x]\s*lens)/i.test(line))
  const from = heading === -1 ? 0 : heading
  const at = lines.findIndex((line, i) => i >= from && /^\s*\|/.test(line) && /^\s*\|\s*topic\s*\|/i.test(line))
  if (at === -1) return null
  const rows: CoverageRow[] = []
  for (let i = at; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    if (!/^\s*\|/.test(line)) break
    const cells = line
      .trim()
      .replace(/^\||\|$/g, '')
      .split(/(?<!\\)\|/)
      .map(c => c.replace(/\\\|/g, '|').trim())
    if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue
    rows.push(cells)
  }
  return rows.length > 0 ? rows : null
}

/** 覆盖表：严格取当前生效终局块内的覆盖表，不得回退 r1 旧表（BUG-1113）。 */
export function coverageTableOf(text: unknown): CoverageRow[] | null {
  return extractCoverageTable(activeReviewScope(text))
}

/** 覆盖表问题（无 lens 的 run = []；review 缺席 = []，交付门另判）。 */
export function coverageIssues(bundleDir: string): string[] {
  const topicsPath = join(bundleDir, 'topics.md')
  if (!existsSync(topicsPath)) return []
  const topics = parseTopicsOf(readFileSync(topicsPath, 'utf8'))
  const lensTopics = [...topics.entries()].filter(([, t]) => t.lenses.length > 0)
  if (lensTopics.length === 0) return []
  const lines = linesOf(bundleDir)
  if (lines === null) return ['review.md 缺席——覆盖表无从判（交付门同时判 review 在场）']
  // 实际卡数：topic × lens 的 evidence 计数（BUG-288 / BUG-487）：同时维护全量计数（跨 topic 卡复计）与
  // 单 topic 计数（跨 topic 对账卡单独归集，若 review 脚注显式按文件名声明跨行不落格则两口径皆认）。
  const evidenceDir = join(bundleDir, 'evidence')
  const counts: EvidenceCountMap = new Map()
  const exclusiveCounts: EvidenceCountMap = new Map()
  const crossByKey = new Map<string, string[]>()
  const bump = (map: EvidenceCountMap, key: string, quality: string): void => {
    const bucket = map.get(key) ?? { total: 0, A: 0, B: 0 }
    bucket.total += 1
    if (quality === 'A' || quality === 'B') bucket[quality] += 1
    map.set(key, bucket)
  }
  if (existsSync(evidenceDir)) {
    const seenSourceUrlsByKey = new Map<string, Set<string>>()
    for (const file of readdirSync(evidenceDir).filter(n => isEvidenceCardName(n)).sort()) {
      const raw = readFileSync(join(evidenceDir, file), 'utf8')
      // BUG-916：gap 卡不是有效证据（与 evidence-matrix 同一判据）；只计入真证据卡。
      if (isGapCardText(raw)) continue
      const { fm } = splitFrontmatter(raw)
      if (fm === null) continue
      const lens = scalarOf(fm.lens)
      const quality = scalarOf(fm.quality)
      const normSourceUrl = normalizeEvidenceSourceUrl(scalarOf(fm.source_url))
      const supported = [...new Set([...(fm.supports ?? '').matchAll(/T\d+/g)].map(m => m[0]))]
      const isCross = supported.length >= 2
      const stem = file.replace(/\.md$/, '')
      for (const tid of supported) {
        const key = `${tid}|${lens}`
        const seen = seenSourceUrlsByKey.get(key) ?? new Set<string>()
        seenSourceUrlsByKey.set(key, seen)
        if (normSourceUrl !== '') {
          if (seen.has(normSourceUrl)) continue
          seen.add(normSourceUrl)
        }
        bump(counts, key, quality)
        if (isCross) {
          const list = crossByKey.get(key) ?? []
          list.push(stem)
          crossByKey.set(key, list)
        } else {
          bump(exclusiveCounts, key, quality)
        }
      }
    }
  }
  const activeText = activeReviewScope(lines.join('\n'))
  const activeMaskedLines = maskMarkdownLines(activeText)
  const footnoteAccountsFor = (stems: string[]): boolean => stems.length > 0 && stems.every((stem) => {
    const shortId = /^([a-z]+-\d+)\b/i.exec(stem)?.[1] ?? null
    const idRe = shortId === null ? null : new RegExp(`(?<![A-Za-z0-9-])${shortId}(?![A-Za-z0-9-])`, 'i')
    return activeMaskedLines.some(l => (l.includes(stem) || (idRe !== null && idRe.test(l)))
      && /(?:跨行|不落格|跨\s*topic|脚注|注\s*\d)/i.test(l))
  })
  const rows = coverageTableOf(lines.join('\n'))
  if (rows === null) return ['有 lens 的 run 缺 topic × lens 覆盖表（表头须含 topic 与 lens）']
  const header = rows[0] ?? []
  const lensColumns = header
    .map((h, i) => ({ col: stripDecor(scalarOf(h)), i }))
    .filter(({ col }) => !/^topic$/i.test(col))
  if (lensColumns.length === 0) return ['覆盖表缺少 lens 列（仅含 topic 列无法校验覆盖）']
  const headerColSet = new Set(lensColumns.map(c => c.col))
  const issues: string[] = []
  for (const [id, topic] of lensTopics) {
    for (const reqLens of topic.lenses) {
      if (!headerColSet.has(reqLens)) {
        issues.push(`覆盖表缺 ${id} 声明的 lens 列：${reqLens}`)
      }
    }
    const row = rows.slice(1).find(cells => topicIdOf(cells[0]) === id)
    if (row === undefined) { issues.push(`覆盖表缺 topic ${id} 的行`); continue }
    for (const { col: columnLens, i } of lensColumns) {
      const cell = scalarOf(row[i])
      if (cell === '' || /^[—-]/.test(cell)) {
        if (!/gap|n\/a|不适用/i.test(cell)) issues.push(`${id} 的 lens 格为空/— 但没有 gap/n-a 解释`)
        continue
      }
      // 内联 n/a 或 gap 格（带理由）：与「— + 行内注」同义的无卡声明——不逼人迁就判据表示法（BUG-494 / EXP-073）。
      if (/^(?:n\/a|不适用|gap(?:\s*[:：]|$))/i.test(stripDecor(cell))) continue
      const declared = /(\d+)\s*卡/.exec(cell)?.[1]
      if (declared === undefined && !/evidence\//.test(cell)) {
        issues.push(`${id}/${columnLens} 的格既无「N 卡」计数也无 evidence 引用（无法核）`)
        continue
      }
      if (declared !== undefined) {
        const key = `${id}|${columnLens}`
        const allBucket = counts.get(key) ?? { total: 0, A: 0, B: 0 }
        const crossStems = crossByKey.get(key) ?? []
        const exclBucket = exclusiveCounts.get(key) ?? { total: 0, A: 0, B: 0 }
        const q = /A(\d+)\s*\/\s*B(\d+)/i.exec(cell)
        const matches = (b: EvidenceCountBucket): boolean => Number(declared) === b.total && (q === null || (Number(q[1]) === b.A && Number(q[2]) === b.B))
        const bucket = !matches(allBucket) && footnoteAccountsFor(crossStems) && matches(exclBucket) ? exclBucket : allBucket
        if (Number(declared) !== bucket.total) issues.push(`${id}/${columnLens} 声明 ${declared} 卡，盘上实际 ${bucket.total} 卡`)
        if (q !== null && (Number(q[1]) !== bucket.A || Number(q[2]) !== bucket.B)) {
          issues.push(`${id}/${columnLens} 声明 A${q[1]}/B${q[2]}，盘上实际 A${bucket.A}/B${bucket.B}`)
        }
      }
      for (const m of cell.matchAll(/evidence\/[^\s,，;；)）\]】"'`]+\.md/gi)) {
        const fileName = m[0].slice('evidence/'.length)
        if (!isEvidenceCardName(fileName)) continue
        const p = join(bundleDir, m[0])
        if (!existsSync(p)) { issues.push(`${id} 的覆盖表引用不存在：${m[0]}`); continue }
        const rawCard = readFileSync(p, 'utf8')
        if (isGapCardText(rawCard)) { issues.push(`${id} 的覆盖表引用 ${m[0]} 是 gap 卡，不能计为有效证据覆盖`); continue }
        const { fm } = splitFrontmatter(rawCard)
        const lens = scalarOf(fm?.lens)
        if (lens === '' || lens !== columnLens) issues.push(`${id} 的覆盖表引用 ${m[0]} 的 lens「${lens}」与该列「${columnLens}」不一致`)
      }
    }
  }
  return issues
}

/** 仅从当前终局块的 CRITICAL 节内提取 `- C#` 清单（不跨 MAJOR/MINOR/历史轮）。 */
function criticalSectionLines(activeText: string): string[] {
  const masked = maskMarkdownLines(activeText)
  const out: string[] = []
  let activeLevel = 0
  for (const line of masked) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line)
    if (heading !== null) {
      const level = (heading[1] ?? '').length
      const title = stripDecor(heading[2] ?? '')
      if (level >= 2 && level <= 4 && /^(?:\d+\.\s*)?CRITICAL\b/i.test(title)) {
        activeLevel = level
        continue
      }
      if (activeLevel > 0 && level <= activeLevel) activeLevel = 0
      continue
    }
    if (activeLevel > 0) out.push(line)
  }
  return out
}

/** review 的 CRITICAL 清单 vs readiness：PASS 时未解释的 CRITICAL > 0 = 红。 */
export function severityIssues(bundleDir: string, { readinessPass = false }: { readinessPass?: boolean | undefined } = {}): string[] {
  const lines = linesOf(bundleDir)
  if (lines === null) return []
  const active = activeReviewScope(lines.join('\n'))
  const critLines = criticalSectionLines(active)
  const critical = new Set([...critLines.join('\n').matchAll(/^\s*[-*]\s*(?:\*\*)?(C\d+)\b/gm)].map(m => m[1]))
  if (critical.size === 0 || !readinessPass) return []
  const waiver = new Set()
  for (const line of maskMarkdownLines(active)) {
    const flat = line.replace(/\*\*|__|`/g, '')
    // BUG-1065：resolved-critical 必须锚定行首（允许列表符），防止「尚未 resolved-critical: all」散文豁免全部 CRITICAL。
    const m = /^\s*(?:[-*+]\s+)?resolved-critical\s*[:：]\s*(.+)$/i.exec(flat)
    if (m === null) continue
    // BUG-1187：含延期/否定语义的括注（如「（待下轮修复）」）不得被剥除洗白。
    const rawVal = m[1] ?? ''
    if (/[（(][^）)]*(?:待|未|暂|后续|下轮|延期|忽略|不修复|未解决|部分|拟|todo|pending|defer|later|wontfix|not\s+fixed)[^）)]*[）)]/i.test(rawVal)) continue
    const cleaned = rawVal.replace(/（[^）]*）|\([^)]*\)/g, ' ').replace(/[。.;；]+$/g, '').trim()
    // BUG-873：`all` 是唯一的集合豁免词，必须**整个值**就是 all（括注已剥）；散文里的
    // 「none resolved at all」\`s token 不得被当 waiver 把全部 CRITICAL 洗白。
    if (/^all$/i.test(cleaned)) return []
    for (const part of cleaned.split(/[,，、\s]+/).filter(Boolean)) waiver.add(part)
  }
  const unresolved = [...critical].filter(id => !waiver.has(id))
  return unresolved.length === 0 ? [] : [`review 有未解释的 CRITICAL（${unresolved.join(', ')}）但 readiness=PASS——补 resolved-critical 或改 FAIL`]
}

/** 汇总（交付门消费）。 */
export function reviewContractIssues(bundleDir: string, { readinessPass = false }: { readinessPass?: boolean | undefined } = {}): string[] {
  return [...coverageIssues(bundleDir), ...severityIssues(bundleDir, { readinessPass })]
}
