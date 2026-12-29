/**
 * Host 工具：`bundle_preflight`（Critic 前只读确定性体检，允许 `lead` 与 `critic`）。
 *
 * 将过去 3 场真实大 run 消耗 56.3% 审查轮次的机械同步错拦截在 Critic 之前：
 *   1. `final.md` 引用锚点体检：`[来源: evidence/<card>.md]` 存在性、误引缺口卡、引用句数字锚点核对；
 *   2. 跨文件漂移：`final/readable.md`（双语门 C + 数字超集 + CRITICAL 复发）与 `findings.md`（结构/证据/`lens_gaps` 差集）；
 *   3. 僵尸 TODO 与过去日期扫描：末节 `下一版/后续/待办/优先项/Next Steps/TODO` 中早于本地今日的日期与已入盘文档重复待抓；
 *   4. 自动 `topic × lens` 覆盖矩阵（复用 `foldEvidenceMatrix`）：未覆盖格、缺口卡、独立域与单源告警。
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { ensureSafeBundleSubdir, resolveBundleTarget } from '../bundle-target.ts'
import { logHostTool, requireAuthorizedToolCaller } from '../tool-tx.ts'
import { safeWorkspaceFilePath } from '../../method-library-io.ts'
import {
  foldEvidenceMatrix,
  isGapCardText,
  parseEvidenceMeta,
  type EvidenceCardSample,
} from '../../lib/run/evidence-matrix.ts'
import { parseFindingsOf, validateFindingsDocument } from '../../lib/run/findings-schema.ts'
import { criticalRelapseIssues, validateReadableDocument } from '../../lib/run/readable-schema.ts'
import { isEvidenceCardName } from '../../lib/run/run-bundle.ts'
import { parseTopicsReport, type TopicState } from '../../lib/run/topics-schema.ts'
import { canonicalNumbersIn, numericSupersetIssues } from '../reader-gate-core.ts'
import { maskMarkdownLines } from '../../lib/shared/markdown-mask.ts'
import { formatToolErrorReason, readSafeExistingText, type DefineToolFn } from './shared.ts'

const PREFLIGHT_ALLOWED_PRESETS: ReadonlySet<string> = new Set(['lead', 'critic'])
const CITATION_TAG_RE = /\[(?:来源|source)\s*[:：]\s*([^\]]+)\]/gi
const EVIDENCE_FILE_RE = /evidence\/([^\s,，;；)）\]】"'`]+\.md)/gi
const TRAILING_TODO_HEADING_RE = /^#{2,3}\s*(?:下一版|后续|待办|优先项|Next\s+Steps|TODO|Follow[- ]?ups?)/i
const ISO_DATE_GLOBAL_RE = /\b((?:19|20)\d{2}-\d{2}-\d{2})\b/g
const CN_DATE_GLOBAL_RE = /((?:19|20)\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/g
const TODO_FETCH_VERB_RE = /(?:补抓|补充|拿到|获取|抓取|查阅|核实|核查|取得|下载|fetch|obtain|retrieve|collect|check)/i
const AFFIRMATIVE_REFUTE_RE = /(?:未见|无证据|缺失|缺口|待补|无法验证|不足以|\b(?:no evidence|missing|unverified|gap|not disclosed|insufficient)\b)/i

interface MatrixSummary {
  readonly validCards: number
  readonly gapCards: number
  readonly uniquePublishers: number
  uncoveredCells: string[]
}

interface PreflightOutcome {
  readonly bundle: string
  readonly status: 'CLEAN' | 'ISSUES'
  errors: string[]
  warnings: string[]
  readonly matrixSummary: MatrixSummary
}

const PREFLIGHT_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    status: { type: 'string', required: true },
    errors: { type: 'array', required: true, items: { type: 'string' } },
    warnings: { type: 'array', required: true, items: { type: 'string' } },
    matrixSummary: {
      type: 'object',
      required: true,
      additionalProperties: false,
      properties: {
        validCards: { type: 'number', required: true },
        gapCards: { type: 'number', required: true },
        uniquePublishers: { type: 'number', required: true },
        uncoveredCells: { type: 'array', required: true, items: { type: 'string' } },
      },
    },
  },
} as const

function localTodayIso(): string {
  const now = new Date()
  const y = String(now.getFullYear())
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function inspectFinalCitations(
  finalText: string,
  cardsByName: ReadonlyMap<string, string>,
  errors: string[],
  warnings: string[],
): void {
  const lines = maskMarkdownLines(finalText)
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const citedInLine: string[] = []
    for (const tag of line.matchAll(CITATION_TAG_RE)) {
      const body = tag[1] ?? ''
      for (const match of body.matchAll(EVIDENCE_FILE_RE)) {
        const card = match[1]
        if (card !== undefined) citedInLine.push(card)
      }
    }
    if (citedInLine.length === 0) continue
    const existingCited: string[] = []
    const proseWithoutTags = line.replace(CITATION_TAG_RE, ' ')
    for (const card of [...new Set(citedInLine)]) {
      const cardText = cardsByName.get(card)
      if (cardText === undefined) {
        errors.push(`final.md:${i + 1} 引用了不存在的证据卡 evidence/${card}`)
        continue
      }
      if (isGapCardText(cardText) && !AFFIRMATIVE_REFUTE_RE.test(proseWithoutTags)) {
        warnings.push(`final.md:${i + 1} 在肯定句中引用了缺口卡 evidence/${card}，请确认未将缺口当支撑`)
      }
      existingCited.push(cardText)
    }
    if (existingCited.length > 0) {
      const unionNums = canonicalNumbersIn(existingCited.join('\n'), true)
      const sentenceNums = canonicalNumbersIn(proseWithoutTags, false)
      const unanchored = [...sentenceNums].filter(num => !unionNums.has(num))
      if (unanchored.length > 0) {
        warnings.push(`final.md:${i + 1} 含所引证据卡未出现的数字 ${unanchored.slice(0, 6).join('、')}`)
      }
    }
  }
}

function inspectZombieTodos(
  finalText: string,
  cardsByName: ReadonlyMap<string, string>,
  todayIso: string,
  warnings: string[],
): void {
  const lines = maskMarkdownLines(finalText)
  const docTokens = new Set<string>()
  for (const [name, text] of cardsByName.entries()) {
    const stem = name.replace(/\.md$/i, '').toLowerCase()
    if (stem.length >= 4) docTokens.add(stem)
    const meta = parseEvidenceMeta(name, text)
    if (meta?.title !== null && meta?.title !== undefined) {
      for (const word of meta.title.toLowerCase().split(/[\s/()（）:：、,，]+/)) {
        if (word.length >= 4 && !/^(?:report|data|page|docs|note|http|https|official)$/.test(word)) {
          docTokens.add(word)
        }
      }
    }
  }
  let inTodo = false
  let todoLevel = 0
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    const heading = /^(#{1,6})\s+/.exec(line)
    if (heading?.[1] !== undefined) {
      const level = heading[1].length
      if (TRAILING_TODO_HEADING_RE.test(line)) {
        inTodo = true
        todoLevel = level
      } else if (inTodo && level <= todoLevel) {
        inTodo = false
      }
      continue
    }
    if (!inTodo || line.trim() === '') continue
    for (const m of line.matchAll(ISO_DATE_GLOBAL_RE)) {
      const dateStr = m[1]
      if (dateStr !== undefined && dateStr < todayIso) {
        warnings.push(`final.md:${i + 1} 后续待办含已过期日期 ${dateStr}（早于今日 ${todayIso}）`)
      }
    }
    for (const m of line.matchAll(CN_DATE_GLOBAL_RE)) {
      const y = m[1]
      const mo = (m[2] ?? '').padStart(2, '0')
      const da = (m[3] ?? '').padStart(2, '0')
      if (y !== undefined) {
        const iso = `${y}-${mo}-${da}`
        if (iso < todayIso) {
          warnings.push(`final.md:${i + 1} 后续待办含已过期日期 ${iso}（早于今日 ${todayIso}）`)
        }
      }
    }
    if (TODO_FETCH_VERB_RE.test(line)) {
      const lower = line.toLowerCase()
      const hit = [...docTokens].find(token => lower.includes(token))
      if (hit !== undefined) {
        warnings.push(`final.md:${i + 1} 待办仍要求获取「${hit}」，但 evidence/ 中可能已有相关卡片，请核实是否僵尸 TODO`)
      }
    }
  }
}

function inspectFindingsDrift(
  findingsText: string,
  topicsText: string | null,
  cardsByName: ReadonlyMap<string, string>,
  errors: string[],
): void {
  for (const issue of validateFindingsDocument(findingsText)) {
    errors.push(`findings.md: ${issue}`)
  }
  const topicsReport = topicsText === null ? null : parseTopicsReport(topicsText)
  if (topicsReport !== null) {
    if (topicsReport.duplicates.length > 0) {
      errors.push(`topics.md 存在重复 topic：${topicsReport.duplicates.join(', ')}`)
    }
    if (topicsReport.lensUnparsable.length > 0) {
      errors.push(`topics.md 存在无法解析的 lenses 行：${topicsReport.lensUnparsable.join(' | ')}`)
    }
  }
  const topicsMap: ReadonlyMap<string, TopicState> = topicsReport === null
    ? new Map<string, TopicState>()
    : topicsReport.topics
  const hasTopicLenses = [...topicsMap.values()].some(t => t.lenses.length > 0)
  for (const block of parseFindingsOf(findingsText)) {
    const citedTopicIds = new Set<string>()
    const evidenceLenses = new Set<string>()
    for (const ref of block.evidence) {
      const cardName = ref.replace(/^evidence\//i, '')
      const cardText = cardsByName.get(cardName)
      if (cardText === undefined) {
        errors.push(`findings.md ${block.id} 引用不存在的证据 ${ref}`)
        continue
      }
      if (block.gap === 'supported' && isGapCardText(cardText)) {
        errors.push(`findings.md ${block.id} 判 supported 但引用了缺口卡 ${ref}`)
      }
      const meta = parseEvidenceMeta(cardName, cardText)
      if (meta !== null) {
        if (topicsMap.size > 0) {
          const unknownTopics = meta.supports.filter(tid => !topicsMap.has(tid))
          if (unknownTopics.length > 0) {
            errors.push(`findings.md ${block.id} 引用的证据 ${ref} 含 topics.md 未声明的 topic：${unknownTopics.join(', ')}`)
          }
        }
        for (const tid of meta.supports) citedTopicIds.add(tid)
        if (meta.lens !== null && meta.lens !== '') evidenceLenses.add(meta.lens)
      }
    }
    if (hasTopicLenses && block.evidence.length > 0) {
      const scopedTopicLenses = new Set<string>()
      for (const tid of citedTopicIds) {
        const t = topicsMap.get(tid)
        for (const lens of t?.lenses ?? []) scopedTopicLenses.add(lens)
      }
      if (scopedTopicLenses.size > 0) {
        const expected = [...scopedTopicLenses].filter(l => !evidenceLenses.has(l)).sort()
        const actual = [...block.lensGaps].sort()
        if (JSON.stringify(expected) !== JSON.stringify(actual)) {
          errors.push(
            `findings.md ${block.id} lens_gaps 漂移（期望 {${expected.join('/') || '无'}}，实写 {${actual.join('/') || '无'}}）`,
          )
        }
      }
    }
  }
}

/** 注册只读体检工具 `bundle_preflight`（供 `lead` 与 `critic` 使用）。 */
export function registerPreflightTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'bundle_preflight',
    description:
      '只读 Critic 前确定性体检：扫描 final.md 引用存在性/缺口卡/句内数字锚点、'
      + 'final/readable.md 与 findings.md 跨文件漂移、末节过期日期与僵尸 TODO，'
      + '并从 evidence/*.md 自动汇总 topic × lens 覆盖矩阵。',
    parameters: {
      bundle: {
        type: 'string',
        description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略',
      },
    },
    output: {
      schema: PREFLIGHT_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `preflight ${value.bundle}: ${value.status}（errors=${value.errors.length}, warnings=${value.warnings.length}, `
          + `validCards=${value.matrixSummary.validCards}, gapCards=${value.matrixSummary.gapCards}, `
          + `uncovered=${value.matrixSummary.uncoveredCells.length}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<PreflightOutcome> {
      try {
        const { cwd } = requireAuthorizedToolCaller(ctx, exec, {
          allowedPresets: PREFLIGHT_ALLOWED_PRESETS,
          codePrefix: 'PF',
          toolName: 'bundle_preflight',
          unauthorizedMessage: '[PF_UNAUTHORIZED_PRESET] bundle_preflight 仅允许 lead 或 critic 调用',
        })
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'PF')
        const errors: string[] = []
        const warnings: string[] = []

        const topicsText = readSafeExistingText(cwd, `${bundleRelPrefix}topics.md`)
        const finalText = readSafeExistingText(cwd, `${bundleRelPrefix}final.md`)
        const readableText = readSafeExistingText(cwd, `${bundleRelPrefix}final/readable.md`)
        const reviewText = readSafeExistingText(cwd, `${bundleRelPrefix}review.md`)
        const findingsText = readSafeExistingText(cwd, `${bundleRelPrefix}findings.md`)

        const evDirAbs = ensureSafeBundleSubdir(cwd, bundleAbs, 'evidence', 'PF_INVALID_EVIDENCE_DIR', false)
        const cardsByName = new Map<string, string>()
        const samples: EvidenceCardSample[] = []
        if (existsSync(evDirAbs)) {
          for (const file of readdirSync(evDirAbs).sort()) {
            if (!isEvidenceCardName(file)) continue
            const cardAbs = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}evidence/${file}`, { createDir: false })
            const text = readFileSync(cardAbs, 'utf8')
            cardsByName.set(file, text)
            samples.push({ name: file, state: text.trim() === '' ? 'empty' : 'ok', text })
          }
        }

        const matrix = foldEvidenceMatrix({
          topicsState: topicsText === null ? 'absent' : (topicsText.trim() === '' ? 'empty' : 'ok'),
          topicsText,
          evidenceState: existsSync(evDirAbs) ? 'ok' : 'absent',
          cards: samples,
        })
        const uncoveredCells: string[] = []
        for (const topic of matrix.topics) {
          const row = matrix.cells[topic.id] ?? {}
          for (const lens of topic.lenses) {
            if ((row[lens] ?? 0) === 0) uncoveredCells.push(`${topic.id}×${lens}`)
          }
        }
        if (matrix.validCards > 0 && matrix.uniquePublishers < 2) {
          warnings.push(`证据池仅含 ${matrix.uniquePublishers} 个独立域名，存在单源集中风险`)
        }
        if (matrix.invalidCards > 0) {
          warnings.push(`evidence/ 存在 ${matrix.invalidCards} 张无法解析 frontmatter 的异常卡片`)
        }

        if (finalText !== null) {
          inspectFinalCitations(finalText, cardsByName, errors, warnings)
          inspectZombieTodos(finalText, cardsByName, localTodayIso(), warnings)
        }
        if (readableText !== null) {
          const schemaCheck = validateReadableDocument(readableText, {
            rel: 'final/readable.md',
            expectedCanonical: 'final.md',
          })
          for (const p of schemaCheck.problems) errors.push(p)
          if (finalText === null) {
            errors.push('存在 final/readable.md 但缺少对应的 final.md（无法校验数字超集与门 C）')
          } else {
            for (const n of numericSupersetIssues(readableText, finalText, 'final/readable.md')) errors.push(n)
            for (const c of criticalRelapseIssues(reviewText ?? '', readableText, finalText, 'final/readable.md')) errors.push(c)
          }
        }
        if (findingsText !== null) {
          inspectFindingsDrift(findingsText, topicsText, cardsByName, errors)
        }

        const status = errors.length === 0 && warnings.length === 0 ? 'CLEAN' : 'ISSUES'
        logHostTool(
          ctx,
          'research-tools',
          'info',
          `event=bundle_preflight_ok bundle=${bundleLabel} status=${status} errors=${errors.length} warnings=${warnings.length}`,
        )
        return Promise.resolve({
          bundle: bundleLabel,
          status,
          errors,
          warnings,
          matrixSummary: {
            validCards: matrix.validCards,
            gapCards: matrix.gapCards,
            uniquePublishers: matrix.uniquePublishers,
            uncoveredCells,
          },
        })
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=bundle_preflight_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Preflight research bundle', kind: 'other' }),
  }))
}
