/**
 * brief-schema.ts —— 结构化视觉简报（`final/brief.json` / `final/brief-vN.json`）契约与校验。
 *
 * 设计目的：将复杂研究的反常识判断、KPI 锚点、口径陷阱矩阵、阶段分层、决策翻转开关
 * 与诚实盲区拆成可机检、可溯源的 JSON 视图模型；事实源仍在 `final/vN.md` 与 `evidence/*.md`。
 */

import { parseStrictJson } from '../shared/json-strict.ts'

function parseStringArray(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') return null
    out.push(item)
  }
  return out
}

export const BRIEF_SCHEMA_VERSION = 1 as const
export const FINAL_BRIEF_NAME = 'brief.json'
const FINAL_BRIEF_VERSION_RE = /^brief-v([1-9]\d{0,5})\.json$/

export type BriefEvidenceTier = 'A' | 'B' | 'C' | 'D'
export type BriefThesisStance = 'split' | 'positive' | 'negative' | 'mixed' | 'inconclusive'
export type BriefTrend = 'up' | 'down' | 'flat' | 'warn'
export type BriefBarTone = 'accent' | 'positive' | 'warning' | 'danger' | 'neutral'
export type BriefBlindspotStatus = 'unavailable' | 'incommensurable' | 'single_source' | 'untested'

export interface BriefThesis {
  readonly headline: string
  readonly verdict: string
  readonly stance: BriefThesisStance
  readonly confidenceNote?: string
}

export interface BriefKpi {
  readonly label: string
  readonly value: string
  readonly delta?: string
  readonly trend?: BriefTrend
  readonly context: string
  readonly tier?: BriefEvidenceTier
  readonly evidenceRef?: string
}

export interface BriefTension {
  readonly title: string
  readonly myth: string
  readonly reality: string
  readonly impact: string
  readonly evidenceRef?: string
}

export interface BriefComparisonRow {
  readonly name: string
  readonly tag?: string
  readonly metricLabel?: string
  readonly metricValue: string
  readonly barPct?: number
  readonly barTone?: BriefBarTone
  readonly cells?: readonly string[]
  readonly trap?: string
  readonly tier?: BriefEvidenceTier
  readonly evidenceRef?: string
}

export interface BriefComparison {
  readonly title: string
  readonly subtitle?: string
  readonly kind: 'entities' | 'bars' | 'stages'
  readonly columns?: readonly string[]
  readonly rows: readonly BriefComparisonRow[]
}

export interface BriefDecision {
  readonly action: string
  readonly rationale: string
  readonly priority?: 'high' | 'medium' | 'watch'
  readonly triggerToFlip: string
  readonly evidenceRef?: string
}

export interface BriefBlindspot {
  readonly topic: string
  readonly status: BriefBlindspotStatus
  readonly reason: string
  readonly detail: string
}

export interface BriefBoundaries {
  readonly verifiedCount: number
  readonly reviewRounds?: number
  readonly tierBreakdown?: string
  readonly blindspots: readonly BriefBlindspot[]
  readonly nextPriorities?: readonly string[]
}

export interface BriefDocument {
  readonly schemaVersion: 1
  readonly title: string
  readonly subtitle: string
  readonly thesis: BriefThesis
  readonly kpis: readonly BriefKpi[]
  readonly tensions: readonly BriefTension[]
  readonly comparisons: readonly BriefComparison[]
  readonly decisions: readonly BriefDecision[]
  readonly boundaries: BriefBoundaries
}

export function briefVersionOf(name: string): number | null {
  const match = FINAL_BRIEF_VERSION_RE.exec(name)
  return match?.[1] === undefined ? null : Number(match[1])
}

function isPlainRecord(raw: unknown): raw is Record<string, unknown> {
  return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
}

function nonEmptyString(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  return trimmed === '' ? null : trimmed
}

function optionalString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const trimmed = raw.trim()
  return trimmed === '' ? undefined : trimmed
}

function parseTier(raw: unknown): BriefEvidenceTier | undefined {
  return raw === 'A' || raw === 'B' || raw === 'C' || raw === 'D' ? raw : undefined
}

function parseStance(raw: unknown): BriefThesisStance | undefined {
  return raw === 'split' || raw === 'positive' || raw === 'negative' || raw === 'mixed' || raw === 'inconclusive'
    ? raw
    : undefined
}

function parseTrend(raw: unknown): BriefTrend | undefined {
  return raw === 'up' || raw === 'down' || raw === 'flat' || raw === 'warn' ? raw : undefined
}

function parseBarTone(raw: unknown): BriefBarTone | undefined {
  return raw === 'accent' || raw === 'positive' || raw === 'warning' || raw === 'danger' || raw === 'neutral'
    ? raw
    : undefined
}

function parseBlindspotStatus(raw: unknown): BriefBlindspotStatus | undefined {
  return raw === 'unavailable' || raw === 'incommensurable' || raw === 'single_source' || raw === 'untested'
    ? raw
    : undefined
}

/** 严格解码 `brief.json` / `brief-vN.json`；任何字段损坏即返回显式错误，不静默降级成半残对象。 */
export function parseBriefDocument(
  rawText: string,
): { readonly ok: true; readonly value: BriefDocument } | { readonly ok: false; readonly error: string } {
  const strict = parseStrictJson(rawText)
  if (!strict.ok) {
    return {
      ok: false,
      error: strict.reason === 'duplicate_key' ? strict.detail : `invalid json: ${strict.detail}`,
    }
  }
  const parsed = strict.value
  if (!isPlainRecord(parsed)) return { ok: false, error: 'root must be a JSON object' }
  if (parsed.schemaVersion !== BRIEF_SCHEMA_VERSION) {
    return { ok: false, error: `schemaVersion must be ${String(BRIEF_SCHEMA_VERSION)}` }
  }
  const title = nonEmptyString(parsed.title)
  if (title === null) return { ok: false, error: 'missing title' }
  const subtitle = nonEmptyString(parsed.subtitle) ?? ''
  if (!isPlainRecord(parsed.thesis)) return { ok: false, error: 'missing thesis' }
  const headline = nonEmptyString(parsed.thesis.headline)
  const verdict = nonEmptyString(parsed.thesis.verdict)
  if (headline === null || verdict === null) return { ok: false, error: 'thesis requires headline and verdict' }
  const stance = parsed.thesis.stance === undefined ? 'mixed' : parseStance(parsed.thesis.stance)
  if (stance === undefined) {
    return { ok: false, error: 'thesis.stance must be one of split | positive | negative | mixed | inconclusive' }
  }

  if (!Array.isArray(parsed.kpis)) return { ok: false, error: 'kpis must be an array' }
  const kpis: BriefKpi[] = []
  for (const [index, item] of parsed.kpis.entries()) {
    if (!isPlainRecord(item)) return { ok: false, error: 'kpi item must be an object' }
    const label = nonEmptyString(item.label)
    const value = nonEmptyString(item.value)
    const context = nonEmptyString(item.context) ?? ''
    if (label === null || value === null) return { ok: false, error: 'kpi requires label and value' }
    const delta = optionalString(item.delta)
    const trend = parseTrend(item.trend)
    if (item.trend !== undefined && trend === undefined) {
      return { ok: false, error: `kpis[${String(index)}].trend must be one of up | down | flat | warn` }
    }
    const tier = parseTier(item.tier)
    if (item.tier !== undefined && tier === undefined) {
      return { ok: false, error: `kpis[${String(index)}].tier must be one of A | B | C | D` }
    }
    const evidenceRef = optionalString(item.evidenceRef)
    kpis.push({
      label,
      value,
      context,
      ...(delta === undefined ? {} : { delta }),
      ...(trend === undefined ? {} : { trend }),
      ...(tier === undefined ? {} : { tier }),
      ...(evidenceRef === undefined ? {} : { evidenceRef }),
    })
  }

  const tensions: BriefTension[] = []
  if (parsed.tensions !== undefined && !Array.isArray(parsed.tensions)) {
    return { ok: false, error: 'tensions must be an array' }
  }
  if (Array.isArray(parsed.tensions)) {
    for (const item of parsed.tensions) {
      if (!isPlainRecord(item)) return { ok: false, error: 'tension item must be an object' }
      const tTitle = nonEmptyString(item.title)
      const myth = nonEmptyString(item.myth)
      const reality = nonEmptyString(item.reality)
      const impact = nonEmptyString(item.impact) ?? ''
      if (tTitle === null || myth === null || reality === null) {
        return { ok: false, error: 'tension requires title, myth, and reality' }
      }
      const evidenceRef = optionalString(item.evidenceRef)
      tensions.push({
        title: tTitle,
        myth,
        reality,
        impact,
        ...(evidenceRef === undefined ? {} : { evidenceRef }),
      })
    }
  }

  const comparisons: BriefComparison[] = []
  if (parsed.comparisons !== undefined && !Array.isArray(parsed.comparisons)) {
    return { ok: false, error: 'comparisons must be an array' }
  }
  if (Array.isArray(parsed.comparisons)) {
    for (const [index, item] of parsed.comparisons.entries()) {
      if (!isPlainRecord(item)) return { ok: false, error: 'comparison item must be an object' }
      const cTitle = nonEmptyString(item.title)
      const kind = item.kind === undefined
        ? 'entities'
        : (item.kind === 'entities' || item.kind === 'bars' || item.kind === 'stages' ? item.kind : undefined)
      if (kind === undefined) {
        return { ok: false, error: `comparisons[${String(index)}].kind must be one of entities | bars | stages` }
      }
      if (cTitle === null || !Array.isArray(item.rows)) {
        return { ok: false, error: 'comparison requires title and rows[]' }
      }
      const rows: BriefComparisonRow[] = []
      for (const [rowIndex, r] of item.rows.entries()) {
        if (!isPlainRecord(r)) return { ok: false, error: 'comparison row must be an object' }
        const name = nonEmptyString(r.name)
        const metricValue = nonEmptyString(r.metricValue) ?? ''
        if (name === null) return { ok: false, error: 'comparison row requires name' }
        const tag = optionalString(r.tag)
        const metricLabel = optionalString(r.metricLabel)
        let barPct: number | undefined
        if (r.barPct !== undefined) {
          if (typeof r.barPct !== 'number' || !Number.isFinite(r.barPct) || r.barPct < 0 || r.barPct > 100) {
            return { ok: false, error: `comparisons[${String(index)}].rows[${String(rowIndex)}].barPct must be a number in 0..100` }
          }
          barPct = r.barPct
        }
        const barTone = parseBarTone(r.barTone)
        if (r.barTone !== undefined && barTone === undefined) {
          return { ok: false, error: `comparisons[${String(index)}].rows[${String(rowIndex)}].barTone must be one of accent | positive | warning | danger | neutral` }
        }
        let cells: string[] | undefined
        if (r.cells !== undefined) {
          const parsedCells = parseStringArray(r.cells)
          if (parsedCells === null) {
            return { ok: false, error: `comparisons[${String(index)}].rows[${String(rowIndex)}].cells must be an array of strings` }
          }
          cells = parsedCells
        }
        const trap = optionalString(r.trap)
        const tier = parseTier(r.tier)
        if (r.tier !== undefined && tier === undefined) {
          return { ok: false, error: `comparisons[${String(index)}].rows[${String(rowIndex)}].tier must be one of A | B | C | D` }
        }
        const evidenceRef = optionalString(r.evidenceRef)
        rows.push({
          name,
          metricValue,
          ...(tag === undefined ? {} : { tag }),
          ...(metricLabel === undefined ? {} : { metricLabel }),
          ...(barPct === undefined ? {} : { barPct }),
          ...(barTone === undefined ? {} : { barTone }),
          ...(cells === undefined ? {} : { cells }),
          ...(trap === undefined ? {} : { trap }),
          ...(tier === undefined ? {} : { tier }),
          ...(evidenceRef === undefined ? {} : { evidenceRef }),
        })
      }
      const cSub = optionalString(item.subtitle)
      let columns: string[] | undefined
      if (item.columns !== undefined) {
        const parsedColumns = parseStringArray(item.columns)
        if (parsedColumns === null) {
          return { ok: false, error: `comparisons[${String(index)}].columns must be an array of strings` }
        }
        columns = parsedColumns
      }
      comparisons.push({
        title: cTitle,
        kind,
        rows,
        ...(cSub === undefined ? {} : { subtitle: cSub }),
        ...(columns === undefined ? {} : { columns }),
      })
    }
  }

  const decisions: BriefDecision[] = []
  if (parsed.decisions !== undefined && !Array.isArray(parsed.decisions)) {
    return { ok: false, error: 'decisions must be an array' }
  }
  if (Array.isArray(parsed.decisions)) {
    for (const [index, item] of parsed.decisions.entries()) {
      if (!isPlainRecord(item)) return { ok: false, error: 'decision item must be an object' }
      const action = nonEmptyString(item.action)
      const rationale = nonEmptyString(item.rationale)
      const triggerToFlip = nonEmptyString(item.triggerToFlip)
      if (action === null || rationale === null || triggerToFlip === null) {
        return { ok: false, error: 'decision requires action, rationale, and triggerToFlip' }
      }
      const priority = item.priority === undefined
        ? undefined
        : (item.priority === 'high' || item.priority === 'medium' || item.priority === 'watch' ? item.priority : undefined)
      if (item.priority !== undefined && priority === undefined) {
        return { ok: false, error: `decisions[${String(index)}].priority must be one of high | medium | watch` }
      }
      const evidenceRef = optionalString(item.evidenceRef)
      decisions.push({
        action,
        rationale,
        triggerToFlip,
        ...(priority === undefined ? {} : { priority }),
        ...(evidenceRef === undefined ? {} : { evidenceRef }),
      })
    }
  }

  if (!isPlainRecord(parsed.boundaries)) return { ok: false, error: 'missing boundaries' }
  let verifiedCount = 0
  if (parsed.boundaries.verifiedCount !== undefined) {
    if (typeof parsed.boundaries.verifiedCount !== 'number' || !Number.isSafeInteger(parsed.boundaries.verifiedCount) || parsed.boundaries.verifiedCount < 0) {
      return { ok: false, error: 'boundaries.verifiedCount must be a non-negative safe integer' }
    }
    verifiedCount = parsed.boundaries.verifiedCount
  }
  let reviewRounds: number | undefined
  if (parsed.boundaries.reviewRounds !== undefined) {
    if (typeof parsed.boundaries.reviewRounds !== 'number' || !Number.isSafeInteger(parsed.boundaries.reviewRounds) || parsed.boundaries.reviewRounds < 0) {
      return { ok: false, error: 'boundaries.reviewRounds must be a non-negative safe integer' }
    }
    reviewRounds = parsed.boundaries.reviewRounds
  }
  const tierBreakdown = optionalString(parsed.boundaries.tierBreakdown)
  const blindspots: BriefBlindspot[] = []
  if (parsed.boundaries.blindspots !== undefined && !Array.isArray(parsed.boundaries.blindspots)) {
    return { ok: false, error: 'boundaries.blindspots must be an array' }
  }
  if (Array.isArray(parsed.boundaries.blindspots)) {
    for (const [index, b] of parsed.boundaries.blindspots.entries()) {
      if (!isPlainRecord(b)) return { ok: false, error: 'blindspot item must be an object' }
      const topic = nonEmptyString(b.topic)
      const reason = nonEmptyString(b.reason)
      const detail = nonEmptyString(b.detail) ?? ''
      if (topic === null || reason === null) return { ok: false, error: 'blindspot requires topic and reason' }
      const status = b.status === undefined ? 'unavailable' : parseBlindspotStatus(b.status)
      if (status === undefined) {
        return { ok: false, error: `boundaries.blindspots[${String(index)}].status must be one of unavailable | incommensurable | single_source | untested` }
      }
      blindspots.push({
        topic,
        status,
        reason,
        detail,
      })
    }
  }
  let nextPriorities: string[] | undefined
  if (parsed.boundaries.nextPriorities !== undefined) {
    const parsedPriorities = parseStringArray(parsed.boundaries.nextPriorities)
    if (parsedPriorities === null) {
      return { ok: false, error: 'boundaries.nextPriorities must be an array of strings' }
    }
    nextPriorities = parsedPriorities.filter(s => s.trim() !== '')
  }

  const confidenceNote = optionalString(parsed.thesis.confidenceNote)

  return {
    ok: true,
    value: {
      schemaVersion: BRIEF_SCHEMA_VERSION,
      title,
      subtitle,
      thesis: {
        headline,
        verdict,
        stance,
        ...(confidenceNote === undefined ? {} : { confidenceNote }),
      },
      kpis,
      tensions,
      comparisons,
      decisions,
      boundaries: {
        verifiedCount,
        ...(reviewRounds === undefined ? {} : { reviewRounds }),
        ...(tierBreakdown === undefined ? {} : { tierBreakdown }),
        blindspots,
        ...(nextPriorities === undefined ? {} : { nextPriorities }),
      },
    },
  }
}

/** 收集简报内全部显式声明的 `evidenceRef`（供溯源跳转与门禁核查复用）。 */
export function collectBriefEvidenceRefs(brief: BriefDocument): string[] {
  const refs = new Set<string>()
  for (const kpi of brief.kpis) if (kpi.evidenceRef) refs.add(kpi.evidenceRef)
  for (const tension of brief.tensions) if (tension.evidenceRef) refs.add(tension.evidenceRef)
  for (const comp of brief.comparisons) {
    for (const row of comp.rows) if (row.evidenceRef) refs.add(row.evidenceRef)
  }
  for (const decision of brief.decisions) if (decision.evidenceRef) refs.add(decision.evidenceRef)
  return [...refs]
}
