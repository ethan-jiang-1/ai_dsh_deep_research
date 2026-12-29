/**
 * domain-projection.ts — 宿主独占领域投影与辅助实现（从 `domain.ts` 抽离，仅经 `domain.ts` 对外暴露）。
 */
import type {
  BuiltinMethodEntry,
  DomainArtifactState,
  DomainBriefSummary,
  DomainBundleProgress,
  DomainBundleStage,
  DomainClaimsAuditSummary,
  DomainEffortBand,
  DomainEvidenceCardSample,
  DomainEvidenceMatrixSummary,
  DomainOutputShape,
  DomainReviewVerdict,
  DomainRunHealth,
  DomainRunHitlKind,
  DomainRunPhase,
  DomainRunProjection,
  DomainRunTracker,
  DomainRunType,
  DomainSourceRead,
  PreferredFinalFiles,
} from '../domain-types.ts'
import {
  applyResearchRunEvent,
  initialResearchRunState,
  projectResearchRunView,
  type ResearchRunProjectionState,
} from '../lib/events/research-projection.ts'
import { builtinWhenToUse } from '../lib/method-library/method-index.ts'
import { parseBriefDocument as parseBriefInternal } from '../lib/run/brief-schema.ts'
import {
  briefVersionOf as briefVersionInternal,
  finalVersionOf as finalVersionInternal,
  readableVersionOf as readableVersionInternal,
} from '../lib/run/bundle.ts'
import {
  decodeClaims as decodeClaimsInternal,
  decodeVerdicts as decodeVerdictsInternal,
  joinClaimsVerdicts as joinClaimsVerdictsInternal,
  type VerdictRecord,
} from '../lib/run/claims-verdicts.ts'
import {
  foldEvidenceMatrix as foldEvidenceMatrixInternal,
  sourceTierBreakdownOf as sourceTierBreakdownInternal,
} from '../lib/run/evidence-matrix.ts'
import {
  advanceRunHealthState,
  finalizeRunHealthState,
  initialRunHealthState,
  runHealthOf as runHealthInternal,
  type RunHealth,
  type RunHealthState,
} from '../lib/run/health.ts'
import { BUILTIN_PREFERENCES as BUILTIN_PREFERENCES_RAW } from '../lib/shared/config-tables.ts'
import { parseStrictJson } from '../lib/shared/json-strict.ts'
import { maskMarkdownLines as maskMarkdownLinesInternal } from '../lib/shared/markdown-mask.ts'
import {
  DEFAULTS_SCHEMA,
  serializeDefaults as serializeDefaultsInternal,
} from '../lib/workspace/research-defaults.ts'

const METHOD_META_BY_NAME: Readonly<Record<string, { readonly id: string; readonly aliases: readonly string[] }>> = {
  事实核查: { id: 'quick_factual', aliases: ['quick_factual', 'fact_check', 'factual', 'quick', '事实核查', '快速事实核查', '快查'] },
  领域地图: { id: 'landscape', aliases: ['landscape', 'exploratory_map', 'landscape_map', 'survey', '领域地图', '全景梳理', '生态图谱'] },
  主张核查: { id: 'claim_verification', aliases: ['claim_verification', 'claim_check', 'verification', '主张核查', '断言验证', '真伪核查'] },
  方案比较: { id: 'comparison', aliases: ['comparison', 'compare', 'due_diligence', 'evaluation', '方案比较', '对比调研', '选型对比', '尽调评估'] },
  时间线与信号: { id: 'timeline', aliases: ['timeline', 'signals', 'tracking', '事态跟踪', '时间线与信号', '时间线', '进展跟踪'] },
}

export const BUILTIN_METHODS_VALUE: readonly BuiltinMethodEntry[] = BUILTIN_PREFERENCES_RAW.map((pref) => {
  const meta = METHOD_META_BY_NAME[pref.name]
  return {
    id: meta?.id ?? pref.name,
    name: pref.name,
    summary: pref.summary,
    whenToUse: builtinWhenToUse(pref.name),
    aliases: meta?.aliases ?? [pref.name],
    sections: {
      source: pref.sections.source ?? '',
      verify: pref.sections.verify ?? '',
      report: pref.sections.report ?? '',
      limit: pref.sections.limit ?? '',
    },
  }
})

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function buildMethodOptionMatchersImpl(preference: string): readonly RegExp[] {
  const trimmed = preference.trim()
  if (trimmed === '') return []
  const lowered = trimmed.toLowerCase()
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  for (const method of BUILTIN_METHODS_VALUE) {
    const matched = method.id.toLowerCase() === lowered
      || method.name.toLowerCase() === lowered
      || method.aliases.some(alias => alias.toLowerCase() === lowered || lowered.includes(alias.toLowerCase()))
    if (!matched) continue
    for (const token of [method.name, method.id, ...method.aliases]) {
      out.push(new RegExp(escapeRegex(token), 'i'))
    }
  }
  return out
}

export function normalizeEffortBandImpl(depth: string | undefined): DomainEffortBand | undefined {
  if (typeof depth !== 'string') return undefined
  const lowered = depth.trim().toLowerCase()
  if (lowered === '') return undefined
  if (/^(?:quick|fast|brief|light|rapid|快|快速|快查|轻度|速览)/.test(lowered) || lowered.includes('快速')) return 'quick'
  if (/^(?:deep|thorough|exhaustive|comprehensive|深|深度|详尽|全面)/.test(lowered) || lowered.includes('深度')) return 'deep'
  if (/^(?:standard|normal|balanced|medium|标|标准|常规|均衡)/.test(lowered) || lowered.includes('标准')) return 'standard'
  return undefined
}

export function buildDepthOptionMatchersImpl(depth: string): readonly RegExp[] {
  const trimmed = depth.trim()
  if (trimmed === '') return []
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  const band = normalizeEffortBandImpl(trimmed)
  if (band === 'quick') out.push(/quick|fast|brief|快速|快查|轻度/i)
  else if (band === 'standard') out.push(/standard|balanced|medium|标准|常规/i)
  else if (band === 'deep') out.push(/deep|thorough|comprehensive|深度|详尽/i)
  return out
}

export function buildLanguageOptionMatchersImpl(language: string): readonly RegExp[] {
  const trimmed = language.trim()
  if (trimmed === '') return []
  const lowered = trimmed.toLowerCase()
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  if (/^(?:zh|zh-cn|zh-hans|cn|chinese|中文|简体中文|汉语)$/i.test(lowered)) {
    out.push(/中文|汉语|chinese|\bzh\b/i)
  } else if (/^(?:en|en-us|en-gb|english|英文|英语)$/i.test(lowered)) {
    out.push(/english|英文|英语|\ben\b/i)
  } else if (/^(?:bilingual|zh-en|中英|双语)$/i.test(lowered)) {
    out.push(/双语|中英|bilingual/i)
  }
  return out
}

export function buildAudienceOptionMatchersImpl(audience: string): readonly RegExp[] {
  const trimmed = audience.trim()
  if (trimmed === '') return []
  const out: RegExp[] = [new RegExp(escapeRegex(trimmed), 'i')]
  const lowered = trimmed.toLowerCase()
  if (/exec|boss|ceo|leader|决策|管理层|高管|老板/.test(lowered)) {
    out.push(/决策|管理层|高管|老板|executive|leadership/i)
  } else if (/eng|tech|dev|architect|工程|技术|研发|架构/.test(lowered)) {
    out.push(/工程|技术|研发|架构|engineer|technical/i)
  }
  return out
}

export function serializeResearchDefaultsImpl(input: {
  readonly effort?: DomainEffortBand
  readonly audience?: string
  readonly shape?: DomainOutputShape
  readonly updatedAt?: string
}): string | null {
  const audience = typeof input.audience === 'string' && input.audience.trim() !== ''
    ? input.audience.replace(/[\r\n]+/g, ' ').trim().slice(0, 200)
    : undefined
  const hasOutput = input.shape !== undefined || audience !== undefined
  if (input.effort === undefined && !hasOutput) return null
  return serializeDefaultsInternal({
    schema: DEFAULTS_SCHEMA,
    revision: 1,
    ...(input.updatedAt !== undefined ? { updatedAt: input.updatedAt } : {}),
    ...(input.effort !== undefined ? { effort: input.effort } : {}),
    ...(hasOutput
      ? {
        output: {
          ...(input.shape !== undefined ? { shape: input.shape } : {}),
          ...(audience !== undefined ? { audience } : {}),
        },
      }
      : {}),
  })
}

export function decodeClaimsAndVerdictsImpl(input: {
  readonly claimsText: string | null | undefined
  readonly verdictsTexts: readonly string[]
}): DomainClaimsAuditSummary {
  const parseJson = (text: string | null | undefined): { readonly state: DomainArtifactState; readonly parsed: unknown } => {
    if (text === null || text === undefined) return { state: 'absent', parsed: null }
    const clean = text.replace(/^\uFEFF/, '')
    if (clean.trim() === '') return { state: 'empty', parsed: null }
    const strict = parseStrictJson(text)
    if (!strict.ok) return { state: 'invalid', parsed: null }
    return { state: 'ok', parsed: strict.value }
  }

  const rawClaims = parseJson(input.claimsText)
  let claimsArt: Parameters<typeof joinClaimsVerdictsInternal>[0]
  if (rawClaims.state !== 'ok') {
    claimsArt = { state: rawClaims.state, text: input.claimsText ?? null, value: null }
  } else {
    const decoded = decodeClaimsInternal(rawClaims.parsed)
    claimsArt = decoded.ok
      ? { state: 'ok', text: input.claimsText ?? null, value: decoded.value }
      : { state: 'invalid', text: input.claimsText ?? null, value: null }
  }

  let verdictsArt: Parameters<typeof joinClaimsVerdictsInternal>[1]
  if (input.verdictsTexts.length === 0) {
    verdictsArt = { state: 'absent', text: null, value: null }
  } else {
    const merged = new Map<string, VerdictRecord>()
    let badState: DomainArtifactState | null = null
    let latestVersion: number | null = null
    let latestRound: number | null = null
    let latestText: string | null = null
    for (const rawText of input.verdictsTexts) {
      const rawV = parseJson(rawText)
      if (rawV.state !== 'ok') {
        badState ??= rawV.state
        continue
      }
      const decoded = decodeVerdictsInternal(rawV.parsed)
      if (!decoded.ok) {
        badState ??= 'invalid'
        continue
      }
      latestVersion = decoded.value.version ?? latestVersion
      latestRound = decoded.value.round ?? latestRound
      latestText = rawText
      for (const item of decoded.value.verdicts) merged.set(item.claimId, item)
    }
    verdictsArt = badState !== null
      ? { state: badState, text: latestText, value: null }
      : { state: 'ok', text: latestText, value: { version: latestVersion, round: latestRound, verdicts: [...merged.values()] } }
  }

  const joined = joinClaimsVerdictsInternal(claimsArt, verdictsArt)
  return {
    claimsState: joined.claimsState,
    verdictsState: joined.verdictsState,
    counts: { ...joined.counts },
  }
}

export function foldEvidenceSummaryImpl(input: {
  readonly topicsState: DomainArtifactState
  readonly topicsText: string | null
  readonly evidenceState: DomainSourceRead
  readonly cards: readonly DomainEvidenceCardSample[]
}): DomainEvidenceMatrixSummary {
  const matrix = foldEvidenceMatrixInternal(input)
  const tierBreakdown = sourceTierBreakdownInternal(matrix.byTier)
  return {
    state: matrix.state,
    validCards: matrix.validCards,
    invalidCards: matrix.invalidCards,
    emptyCards: matrix.emptyCards,
    unreadableCards: matrix.unreadableCards,
    gapCards: matrix.gapCards,
    uniquePublishers: matrix.uniquePublishers,
    byTier: { ...matrix.byTier },
    byQuality: { ...matrix.byQuality },
    primaryPct: tierBreakdown.primaryPct,
    cards: matrix.cards ?? [],
  }
}

export function parseBriefSummaryImpl(
  rawText: string,
): { readonly ok: true; readonly value: DomainBriefSummary } | { readonly ok: false; readonly error: string } {
  const parsed = parseBriefInternal(rawText)
  if (!parsed.ok) return parsed
  return {
    ok: true,
    value: {
      title: parsed.value.title,
      subtitle: parsed.value.subtitle,
      headline: parsed.value.thesis.headline,
      verdict: parsed.value.thesis.verdict,
      stance: parsed.value.thesis.stance,
      ...(parsed.value.thesis.confidenceNote !== undefined ? { confidenceNote: parsed.value.thesis.confidenceNote } : {}),
    },
  }
}

export function selectPreferredFinalFilesImpl(
  finalDirFiles: readonly string[],
  hasRootFinalMd: boolean,
): PreferredFinalFiles {
  let latestFinalVersion: number | null = null
  let latestReaderVersion: number | null = null
  let latestBriefVersion: number | null = null
  let hasUnversionedReadable = false
  let hasUnversionedBrief = false

  for (const name of finalDirFiles) {
    const fv = finalVersionInternal(name)
    if (fv !== null && (latestFinalVersion === null || fv > latestFinalVersion)) latestFinalVersion = fv
    const rv = readableVersionInternal(name)
    if (rv !== null && (latestReaderVersion === null || rv > latestReaderVersion)) latestReaderVersion = rv
    const bv = briefVersionInternal(name)
    if (bv !== null && (latestBriefVersion === null || bv > latestBriefVersion)) latestBriefVersion = bv
    if (name === 'readable.md') hasUnversionedReadable = true
    if (name === 'brief.json') hasUnversionedBrief = true
  }

  const audit = latestFinalVersion !== null
    ? `final/v${latestFinalVersion}.md`
    : (hasRootFinalMd ? 'final.md' : null)
  const sameVersionReader = latestFinalVersion !== null && finalDirFiles.includes(`readable-v${latestFinalVersion}.md`)
    ? `final/readable-v${latestFinalVersion}.md`
    : null
  const reader = latestFinalVersion !== null
    ? (sameVersionReader ?? (hasUnversionedReadable ? 'final/readable.md' : null))
    : (latestReaderVersion !== null
      ? `final/readable-v${latestReaderVersion}.md`
      : (hasUnversionedReadable ? 'final/readable.md' : null))

  let brief: string | null = null
  if (latestFinalVersion !== null) {
    if (finalDirFiles.includes(`brief-v${latestFinalVersion}.json`)) {
      brief = `final/brief-v${latestFinalVersion}.json`
    } else if (hasUnversionedBrief) {
      brief = 'final/brief.json'
    }
  } else if (latestBriefVersion !== null) {
    brief = `final/brief-v${latestBriefVersion}.json`
  } else if (hasUnversionedBrief) {
    brief = 'final/brief.json'
  }

  let preferred: string | null = null
  if (latestFinalVersion !== null) {
    preferred = sameVersionReader ?? `final/v${latestFinalVersion}.md`
  } else if (latestReaderVersion !== null) {
    preferred = `final/readable-v${latestReaderVersion}.md`
  } else if (hasUnversionedReadable) {
    preferred = 'final/readable.md'
  } else if (hasRootFinalMd) {
    preferred = 'final.md'
  }

  return {
    preferred,
    audit,
    reader,
    brief,
    latestFinalVersion,
    latestReaderVersion,
  }
}

function domainRunHealthOf(health: RunHealth): DomainRunHealth {
  return {
    lastActivityAt: health.lastActivityAt,
    lastTurnError: health.lastTurnError,
    quietMs: health.quietMs,
    stalled: health.stalled,
    blockedByGuard: health.blockedByGuard ?? null,
    guardMessage: health.guardMessage ?? null,
  }
}

export function createRunTrackerImpl(header?: {
  readonly createdAt?: number
  readonly cwd?: string
}): DomainRunTracker {
  let state: ResearchRunProjectionState = initialResearchRunState(header)
  let healthState: RunHealthState = initialRunHealthState()
  return {
    push(event: unknown): DomainRunProjection {
      state = applyResearchRunEvent(state, event)
      healthState = advanceRunHealthState(healthState, event)
      return projectResearchRunView(state)
    },
    view(): DomainRunProjection {
      return projectResearchRunView(state)
    },
    health(now?: number): DomainRunHealth {
      return domainRunHealthOf(finalizeRunHealthState(healthState, now === undefined ? {} : { now }))
    },
  }
}

export function evaluateRunHealthImpl(events: readonly unknown[], now?: number): DomainRunHealth {
  return domainRunHealthOf(runHealthInternal(events, now === undefined ? {} : { now }))
}

export function projectBundleProgressImpl(input: {
  readonly slug: string | null
  readonly runType: DomainRunType
  readonly hasQuestion: boolean
  readonly hasPlanOrTopics: boolean
  readonly hasFindings: boolean
  readonly hasFinalDraft: boolean
  readonly hasReadable: boolean
  readonly hasReviewArtifact: boolean
  readonly evidenceCount: number
  readonly gapCount: number
  readonly reviewVerdict: DomainReviewVerdict
  readonly livePhase?: DomainRunPhase | null
  readonly liveHitlKind?: DomainRunHitlKind | null
  readonly delivered?: boolean
  readonly guardBlock?: 'circuit_open' | 'present_prereq' | null
  readonly guardMessage?: string | null
}): DomainBundleProgress {
  let stage: DomainBundleStage = 'initializing'
  if (input.delivered === true || input.livePhase === 'delivered') {
    stage = 'delivered'
  } else if (input.livePhase === 'hitl_pending' && input.liveHitlKind === 'hitl2') {
    stage = 'hitl2_pending'
  } else if (input.hasReadable && (input.reviewVerdict === 'pass' || input.runType === 'quick_factual')) {
    stage = 'reader_prep'
  } else if (input.hasReviewArtifact || input.reviewVerdict !== 'absent') {
    stage = 'review'
  } else if (input.hasFinalDraft || input.hasFindings) {
    stage = 'synthesis'
  } else if (input.evidenceCount > 0 || input.gapCount > 0) {
    stage = input.evidenceCount >= 3 ? 'evidence_mining' : 'scouting'
  } else if (input.hasPlanOrTopics) {
    stage = 'planning'
  } else if (input.hasQuestion || input.livePhase === 'intake' || (input.livePhase === 'hitl_pending' && input.liveHitlKind === 'hitl1')) {
    stage = 'intake'
  } else if (input.slug !== null) {
    stage = 'planning'
  }

  return {
    stage,
    slug: input.slug,
    runType: input.runType,
    evidenceCount: input.evidenceCount,
    gapCount: input.gapCount,
    reviewVerdict: input.reviewVerdict,
    guardBlock: input.guardBlock ?? null,
    guardMessage: input.guardMessage ?? null,
  }
}

const CJK_TITLE_BOUNDARY = '(?=$|[^\\p{L}\\p{N}_])'

const SUMMARY_SECTION_RE = new RegExp(
  '^#{2,3}\\s*(?:一句话结论|核心结论|直接结论|结论|决策摘要|执行摘要|摘要|概要|直接回答|答案|关键结论|总结'
  + `|Executive\\s+Summary|Summary|Conclusion|Key\\s+Takeaways|Direct\\s+Answer|Bottom\\s+Line|TL;?DR|Answer|Verdict)${CJK_TITLE_BOUNDARY}`,
  'iu',
)

const READER_META_LINE_RE = new RegExp(
  '^(?:>\\s*)?(?:\\*+)?(?:读者版|Reader(?:\\s+edition|\\s+version)?)\\s*[·•:|：]'
  + '|对应\\s*canonical\\s*[:：]|以\\s*canonical\\s*为准',
  'i',
)

const SUMMARY_META_LINE_RE = new RegExp(
  '^>\\s*(?:设计|研究类型|方法|口径|时点|状态|版本|生成|读者版|来源'
  + `|Scope|Method|Status|Version|Generated|Reader)${CJK_TITLE_BOUNDARY}`,
  'iu',
)

function cleanParagraph(text: string, maxChars = 420): string {
  const compact = text
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^[>\-*+]+\s+/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (compact.length <= maxChars) return compact
  return `${compact.slice(0, maxChars - 1).trimEnd()}…`
}

function extractSectionSummary(markdown: string | null | undefined, maxChars = 420): string | null {
  if (typeof markdown !== 'string' || markdown.trim() === '') return null
  const lines = maskMarkdownLinesInternal(markdown.replace(/^\uFEFF/, ''))
  for (let i = 0; i < lines.length; i += 1) {
    const line = (lines[i] ?? '').trim()
    if (!SUMMARY_SECTION_RE.test(line)) continue
    const collected: string[] = []
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = (lines[j] ?? '').trim()
      if (/^#{1,3}\s/.test(next)) break
      if (next === '' || next === '---') {
        if (collected.length > 0 && collected.join(' ').length >= 60) break
        continue
      }
      if (/^\|.*\|$/.test(next)) continue
      collected.push(next)
      if (collected.join(' ').length >= maxChars) break
    }
    const candidate = cleanParagraph(collected.join(' '), maxChars)
    if (candidate.length >= 16) return candidate
  }

  let startLine = 0
  if ((lines[0] ?? '').trim() === '---') {
    const endFm = lines.findIndex((l, idx) => idx > 0 && l.trim() === '---')
    if (endFm > 0) startLine = endFm + 1
  }
  const paragraphs: string[] = []
  let current: string[] = []
  for (let i = startLine; i < lines.length; i += 1) {
    const trimmed = (lines[i] ?? '').trim()
    if (trimmed === '' || trimmed === '---') {
      if (current.length > 0) {
        paragraphs.push(current.join(' '))
        current = []
      }
      continue
    }
    if (/^#\s+/.test(trimmed)) continue
    if (/^#{2,6}\s+/.test(trimmed)) {
      if (current.length > 0) {
        paragraphs.push(current.join(' '))
        current = []
      }
      continue
    }
    if (SUMMARY_META_LINE_RE.test(trimmed)) continue
    if (READER_META_LINE_RE.test(trimmed)) continue
    if (/^\|.*\|$/.test(trimmed)) continue
    current.push(trimmed)
    if (current.join(' ').length >= maxChars) {
      paragraphs.push(current.join(' '))
      break
    }
  }
  if (current.length > 0) paragraphs.push(current.join(' '))
  for (const para of paragraphs) {
    const cleaned = cleanParagraph(para, maxChars)
    if (cleaned.length >= 16) return cleaned
  }
  return null
}

export function extractExecutiveSummaryImpl(input: {
  readonly briefText?: string | null
  readonly readableText?: string | null
  readonly finalText?: string | null
  readonly findingsText?: string | null
  readonly fallbackText?: string | null
  readonly maxChars?: number
}): string {
  const maxChars = Math.max(80, input.maxChars ?? 420)
  if (typeof input.briefText === 'string' && input.briefText.trim() !== '') {
    const brief = parseBriefInternal(input.briefText)
    if (brief.ok) {
      const combined = brief.value.thesis.verdict && brief.value.thesis.verdict !== brief.value.thesis.headline
        ? `${brief.value.thesis.headline} — ${brief.value.thesis.verdict}`
        : brief.value.thesis.headline
      return cleanParagraph(combined, maxChars)
    }
  }
  const fromReadable = extractSectionSummary(input.readableText, maxChars)
  if (fromReadable !== null) return fromReadable
  const fromFinal = extractSectionSummary(input.finalText, maxChars)
  if (fromFinal !== null) return fromFinal
  const fromFindings = extractSectionSummary(input.findingsText, maxChars)
  if (fromFindings !== null) return fromFindings
  if (typeof input.fallbackText === 'string' && input.fallbackText.trim() !== '') {
    const cleaned = cleanParagraph(input.fallbackText, maxChars)
    if (cleaned.length > 0) return cleaned
  }
  return 'Research report available.'
}
