/**
 * deck-html.ts —— 从受审计的 `BriefDocument` 确定性生成零外链、双模独立 HTML 简报 / 16:9 演示稿。
 *
 * 特性：
 *   1. 零外部依赖（纯内联 CSS/SVG/JS），离线双击即开；
 *   2. 兼容无脚本静态沙箱（长页简报模式默认完整可见）；
 *   3. 浏览器打开可一键切换「长页简报 ↔ 16:9 演示模式（键盘 ←/→/Space/1-5）」与打印 PDF；
 *   4. 所有模型字段严格 HTML 转义，绝不引入脚本注入。
 */
import type { BriefDocument, BriefBlindspotStatus, BriefTrend } from './brief-schema.ts'

/** 将柱状进度条百分比钳制到 `[0, 100]`（未提供或非有限数默认 50）。 */
export function clampBarPct(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 50
  return Math.min(100, Math.max(0, value))
}

function safeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
}

export interface DeckHtmlLabels {
  readonly lang: 'zh-CN' | 'en'
  readonly modeBrief: string
  readonly modeSlides: string
  readonly printLabel: string
  readonly prevSlide: string
  readonly nextSlide: string
  readonly slideOf: string
  readonly sectionThesis: string
  readonly sectionTensions: string
  readonly sectionComparisons: string
  readonly sectionDecisions: string
  readonly sectionBoundaries: string
  readonly mythLabel: string
  readonly realityLabel: string
  readonly triggerLabel: string
  readonly verifiedLabel: string
  readonly roundsLabel: string
  readonly prioritiesLabel: string
  readonly statusUnavailable: string
  readonly statusIncommensurable: string
  readonly statusSingleSource: string
  readonly statusUntested: string
  readonly footerNote: string
  readonly entityCol?: string
  readonly metricCol?: string
  readonly trapCol?: string
  readonly tierBreakdownLabel?: string
}

export const DEFAULT_DECK_LABELS: DeckHtmlLabels = {
  lang: 'en',
  modeBrief: 'Brief',
  modeSlides: '16:9 Slides',
  printLabel: 'Print / PDF',
  prevSlide: 'Prev',
  nextSlide: 'Next',
  slideOf: '{current} / {total}',
  sectionThesis: 'Core Verdict & Key Anchors',
  sectionTensions: 'Myth vs Evidence',
  sectionComparisons: 'Aligned Landscape & Traps',
  sectionDecisions: 'Decisions & Flip Triggers',
  sectionBoundaries: 'Audit Credibility & Blindspots',
  mythLabel: 'Common Assumption',
  realityLabel: 'Verified Finding',
  triggerLabel: 'What Flips This',
  verifiedLabel: 'Verified Evidence Cards',
  roundsLabel: 'Adversarial Review Rounds',
  prioritiesLabel: 'Next Version Priorities',
  statusUnavailable: 'Unavailable / Blocked',
  statusIncommensurable: 'Incommensurable',
  statusSingleSource: 'Single Source',
  statusUntested: 'Untested Lens',
  footerNote: 'Generated from verified research brief data; numbers trace to canonical evidence.',
  entityCol: 'Entity',
  metricCol: 'Metric',
  trapCol: 'Trap / Note',
  tierBreakdownLabel: 'Breakdown',
}

export function slideNumber(index: number): string {
  return String(index).padStart(2, '0')
}

/** Normalize matrix comparison header & row cell widths so omitted `columns` or short `cells` stay column-aligned. */
export function alignComparisonTable(
  comp: {
    readonly columns?: readonly string[] | undefined
    readonly rows: readonly { readonly cells?: readonly string[] | undefined; readonly metricValue: string }[]
  },
  defaultMetricCol: string,
): {
  readonly columns: readonly string[]
  readonly padRow: (row: { readonly cells?: readonly string[] | undefined; readonly metricValue: string }) => readonly string[]
} {
  const maxRowLen = comp.rows.reduce((max, row) => Math.max(max, (row.cells ?? [row.metricValue]).length), 0)
  const rawCols = comp.columns ?? []
  const colCount = Math.max(rawCols.length, maxRowLen, 1)
  const columns = rawCols.length >= colCount
    ? rawCols
    : [
      ...rawCols,
      ...Array.from({ length: colCount - rawCols.length }, (_, idx) => (rawCols.length === 0 && idx === 0 ? defaultMetricCol : '—')),
    ]
  return {
    columns,
    padRow: (row) => {
      const base = row.cells ?? [row.metricValue]
      if (base.length >= columns.length) return base
      return [...base, ...Array.from({ length: columns.length - base.length }, () => '—')]
    },
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function trendClass(trend: BriefTrend | undefined): string {
  if (trend === 'up') return 'trend-up'
  if (trend === 'down') return 'trend-down'
  if (trend === 'warn') return 'trend-warn'
  return 'trend-flat'
}

function statusLabel(status: BriefBlindspotStatus, labels: DeckHtmlLabels): string {
  switch (status) {
    case 'incommensurable': return labels.statusIncommensurable
    case 'single_source': return labels.statusSingleSource
    case 'untested': return labels.statusUntested
    case 'unavailable': return labels.statusUnavailable
  }
}

export function renderDeckHtml(brief: BriefDocument, labels: DeckHtmlLabels = DEFAULT_DECK_LABELS): string {
  const slides: string[] = []

  // Slide 1: Thesis + KPI Anchors
  const kpiCards = brief.kpis.map((kpi) => {
    const tierBadge = kpi.tier ? `<span class="badge tier-${escapeHtml(kpi.tier)}">${escapeHtml(kpi.tier)}</span>` : ''
    const refTag = kpi.evidenceRef ? `<span class="ref-tag">${escapeHtml(kpi.evidenceRef)}</span>` : ''
    const deltaHtml = kpi.delta
      ? `<span class="kpi-delta ${trendClass(kpi.trend)}">${escapeHtml(kpi.delta)}</span>`
      : ''
    return `
      <article class="kpi-card">
        <div class="kpi-top">
          <span class="kpi-label">${escapeHtml(kpi.label)}</span>
          ${tierBadge}
        </div>
        <div class="kpi-value-row">
          <strong class="kpi-value">${escapeHtml(kpi.value)}</strong>
          ${deltaHtml}
        </div>
        <p class="kpi-context">${escapeHtml(kpi.context)}</p>
        ${refTag ? `<div class="kpi-foot">${refTag}</div>` : ''}
      </article>`
  }).join('\n')

  slides.push(`
    <section class="slide active" data-slide="1">
      <header class="slide-head">
        <span class="eyebrow">01 · ${escapeHtml(labels.sectionThesis)}</span>
        <h1>${escapeHtml(brief.title)}</h1>
        ${brief.subtitle ? `<p class="subtitle">${escapeHtml(brief.subtitle)}</p>` : ''}
      </header>
      <div class="thesis-hero stance-${escapeHtml(brief.thesis.stance)}">
        <div class="thesis-headline">${escapeHtml(brief.thesis.headline)}</div>
        <p class="thesis-verdict">${escapeHtml(brief.thesis.verdict)}</p>
        ${brief.thesis.confidenceNote ? `<div class="confidence-note">${escapeHtml(brief.thesis.confidenceNote)}</div>` : ''}
      </div>
      <div class="kpi-grid">${kpiCards}</div>
    </section>`)

  // Slide 2: Myth vs Evidence Tensions (if any)
  if (brief.tensions.length > 0) {
    const tensionCards = brief.tensions.map(t => `
      <article class="tension-card">
        <h3>${escapeHtml(t.title)}</h3>
        <div class="tension-pair">
          <div class="box-myth">
            <span class="pill myth">${escapeHtml(labels.mythLabel)}</span>
            <p>${escapeHtml(t.myth)}</p>
          </div>
          <div class="box-reality">
            <span class="pill reality">${escapeHtml(labels.realityLabel)}</span>
            <p>${escapeHtml(t.reality)}</p>
          </div>
        </div>
        ${t.impact ? `<div class="tension-impact">${escapeHtml(t.impact)}</div>` : ''}
        ${t.evidenceRef ? `<div class="card-ref">${escapeHtml(t.evidenceRef)}</div>` : ''}
      </article>`).join('\n')

    slides.push(`
      <section class="slide" data-slide="${String(slides.length + 1)}">
        <header class="slide-head">
          <span class="eyebrow">${slideNumber(slides.length + 1)} · ${escapeHtml(labels.sectionTensions)}</span>
          <h2>${escapeHtml(labels.sectionTensions)}</h2>
        </header>
        <div class="tension-grid">${tensionCards}</div>
      </section>`)
  }

  // Slide 3..N: Comparisons (each comparison block or combined cleanly)
  for (const comp of brief.comparisons) {
    const isBars = comp.kind === 'bars' || comp.kind === 'stages'
    const entityCol = labels.entityCol ?? DEFAULT_DECK_LABELS.entityCol ?? 'Entity'
    const metricCol = labels.metricCol ?? DEFAULT_DECK_LABELS.metricCol ?? 'Metric'
    const trapCol = labels.trapCol ?? DEFAULT_DECK_LABELS.trapCol ?? 'Watchout'
    const aligned = isBars ? null : alignComparisonTable(comp, metricCol)
    const colsHtml = aligned !== null
      ? `<thead><tr><th>${escapeHtml(entityCol)}</th>${aligned.columns.map(c => `<th>${escapeHtml(c)}</th>`).join('')}<th>${escapeHtml(trapCol)}</th></tr></thead>`
      : ''

    const bodyHtml = aligned === null
      ? `<div class="bars-list">${comp.rows.map((row) => {
        const pct = clampBarPct(row.barPct)
        const tone = row.barTone ?? 'accent'
        return `
            <div class="bar-row">
              <div class="bar-meta">
                <span class="bar-name">${escapeHtml(row.name)}</span>
                ${row.tag ? `<span class="row-tag">${escapeHtml(row.tag)}</span>` : ''}
                ${row.tier ? `<span class="badge tier-${escapeHtml(row.tier)}">${escapeHtml(row.tier)}</span>` : ''}
                <span class="bar-val">${escapeHtml(row.metricValue)}</span>
              </div>
              <div class="bar-track"><div class="bar-fill tone-${escapeHtml(tone)}" style="width:${String(pct)}%"></div></div>
              ${row.trap ? `<div class="trap-pill">${escapeHtml(row.trap)}</div>` : ''}
            </div>`
      }).join('\n')}</div>`
      : `<div class="table-wrap"><table class="matrix-table">${colsHtml}<tbody>${comp.rows.map((row) => {
        const cells = aligned.padRow(row).map(c => `<td>${escapeHtml(c)}</td>`).join('')
        const trapCell = row.trap
          ? `<span class="trap-pill">${escapeHtml(row.trap)}</span>`
          : (row.tag ? `<span class="row-tag">${escapeHtml(row.tag)}</span>` : '—')
        const tierTag = row.tier ? `<span class="badge tier-${escapeHtml(row.tier)}">${escapeHtml(row.tier)}</span>` : ''
        return `<tr><td class="entity-cell"><strong>${escapeHtml(row.name)}</strong> ${tierTag}</td>${cells}<td>${trapCell}</td></tr>`
      }).join('\n')}</tbody></table></div>`

    slides.push(`
      <section class="slide" data-slide="${String(slides.length + 1)}">
        <header class="slide-head">
          <span class="eyebrow">${slideNumber(slides.length + 1)} · ${escapeHtml(labels.sectionComparisons)}</span>
          <h2>${escapeHtml(comp.title)}</h2>
          ${comp.subtitle ? `<p class="subtitle">${escapeHtml(comp.subtitle)}</p>` : ''}
        </header>
        ${bodyHtml}
      </section>`)
  }

  // Decisions & Flip Triggers
  if (brief.decisions.length > 0) {
    const decisionCards = brief.decisions.map(d => `
      <article class="decision-card priority-${escapeHtml(d.priority ?? 'medium')}">
        <div class="decision-action">${escapeHtml(d.action)}</div>
        <p class="decision-rationale">${escapeHtml(d.rationale)}</p>
        <div class="flip-box">
          <span class="flip-label">${escapeHtml(labels.triggerLabel)}</span>
          <span class="flip-text">${escapeHtml(d.triggerToFlip)}</span>
        </div>
        ${d.evidenceRef ? `<div class="card-ref">${escapeHtml(d.evidenceRef)}</div>` : ''}
      </article>`).join('\n')

    slides.push(`
      <section class="slide" data-slide="${String(slides.length + 1)}">
        <header class="slide-head">
          <span class="eyebrow">${slideNumber(slides.length + 1)} · ${escapeHtml(labels.sectionDecisions)}</span>
          <h2>${escapeHtml(labels.sectionDecisions)}</h2>
        </header>
        <div class="decision-grid">${decisionCards}</div>
      </section>`)
  }

  // Boundaries & Credibility Panel
  const blindspotCards = brief.boundaries.blindspots.map(b => `
    <article class="blindspot-card status-${escapeHtml(b.status)}">
      <div class="blindspot-head">
        <strong>${escapeHtml(b.topic)}</strong>
        <span class="status-pill">${escapeHtml(statusLabel(b.status, labels))}</span>
      </div>
      <div class="blindspot-reason">${escapeHtml(b.reason)}</div>
      ${b.detail ? `<p class="blindspot-detail">${escapeHtml(b.detail)}</p>` : ''}
    </article>`).join('\n')

  const prioritiesHtml = brief.boundaries.nextPriorities && brief.boundaries.nextPriorities.length > 0
    ? `<div class="priorities-box"><strong>${escapeHtml(labels.prioritiesLabel)}</strong><ul>${brief.boundaries.nextPriorities.map(p => `<li>${escapeHtml(p)}</li>`).join('')}</ul></div>`
    : ''

  const tierBreakdownLabel = labels.tierBreakdownLabel ?? DEFAULT_DECK_LABELS.tierBreakdownLabel ?? ''
  slides.push(`
    <section class="slide" data-slide="${String(slides.length + 1)}">
      <header class="slide-head">
        <span class="eyebrow">${slideNumber(slides.length + 1)} · ${escapeHtml(labels.sectionBoundaries)}</span>
        <h2>${escapeHtml(labels.sectionBoundaries)}</h2>
      </header>
      <div class="audit-strip">
        <div class="audit-stat"><span>${escapeHtml(labels.verifiedLabel)}</span><strong>${String(brief.boundaries.verifiedCount)}</strong></div>
        ${brief.boundaries.reviewRounds !== undefined ? `<div class="audit-stat"><span>${escapeHtml(labels.roundsLabel)}</span><strong>${String(brief.boundaries.reviewRounds)}</strong></div>` : ''}
        ${brief.boundaries.tierBreakdown ? `<div class="audit-stat wide"><span>${escapeHtml(tierBreakdownLabel)}</span><strong>${escapeHtml(brief.boundaries.tierBreakdown)}</strong></div>` : ''}
      </div>
      <div class="blindspot-grid">${blindspotCards}</div>
      ${prioritiesHtml}
    </section>`)

  const totalSlides = slides.length
  return `<!DOCTYPE html>
<html lang="${escapeHtml(labels.lang)}" data-mode="brief">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(brief.title)}</title>
<style>
  :root {
    --bg: #0b0f17;
    --surface: #121826;
    --surface-2: #182032;
    --border: rgba(148, 163, 184, 0.18);
    --text: #eef2ff;
    --muted: #94a3b8;
    --accent: #60a5fa;
    --positive: #34d399;
    --warning: #fbbf24;
    --danger: #f87171;
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-2: #f1f5f9;
      --border: rgba(15, 23, 42, 0.12);
      --text: #0f172a;
      --muted: #475569;
      --accent: #2563eb;
      --positive: #059669;
      --warning: #d97706;
      --danger: #dc2626;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    line-height: 1.55;
    -webkit-font-smoothing: antialiased;
  }
  .topbar {
    position: sticky; top: 0; z-index: 20;
    display: flex; align-items: center; gap: 10px;
    padding: 10px 20px;
    background: color-mix(in srgb, var(--bg) 88%, transparent);
    backdrop-filter: blur(10px);
    border-bottom: 1px solid var(--border);
    font-size: 13px;
  }
  .topbar-title { font-weight: 600; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .btn {
    border: 1px solid var(--border);
    background: var(--surface);
    color: var(--text);
    padding: 5px 12px;
    border-radius: 999px;
    cursor: pointer;
    font-size: 12px;
    font-weight: 500;
  }
  .btn.active { background: var(--accent); color: #fff; border-color: var(--accent); }
  .slide-nav { display: none; align-items: center; gap: 8px; }
  html[data-mode="slides"] .slide-nav { display: flex; }
  .deck { max-width: 1120px; margin: 0 auto; padding: 24px 20px 64px; display: flex; flex-direction: column; gap: 28px; }
  html[data-mode="slides"] .deck {
    min-height: calc(100vh - 54px);
    justify-content: center;
    padding: 20px;
  }
  .slide {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 16px;
    padding: 28px 32px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.14);
  }
  html[data-mode="slides"] .slide { display: none; min-height: 560px; }
  html[data-mode="slides"] .slide.active { display: block; }
  .eyebrow { font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent); font-weight: 700; }
  .slide-head h1 { margin: 6px 0 6px; font-size: 26px; line-height: 1.25; }
  .slide-head h2 { margin: 6px 0 6px; font-size: 21px; line-height: 1.3; }
  .subtitle { margin: 0 0 18px; color: var(--muted); font-size: 13.5px; }
  .thesis-hero {
    margin: 16px 0 22px;
    padding: 18px 22px;
    border-radius: 12px;
    background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
    border-left: 4px solid var(--accent);
  }
  .thesis-headline { font-size: 20px; font-weight: 700; line-height: 1.35; margin-bottom: 8px; }
  .thesis-verdict { margin: 0; font-size: 14.5px; color: var(--text); }
  .confidence-note { margin-top: 10px; font-size: 12.5px; color: var(--muted); }
  .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 14px; }
  .kpi-card, .tension-card, .decision-card, .blindspot-card {
    background: var(--surface-2);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 14px 16px;
  }
  .kpi-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
  .kpi-label { font-size: 12.5px; color: var(--muted); font-weight: 600; }
  .kpi-value-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 6px; }
  .kpi-value { font-size: 24px; font-variant-numeric: tabular-nums; letter-spacing: -0.02em; }
  .kpi-delta { font-size: 12px; font-weight: 700; padding: 2px 7px; border-radius: 999px; }
  .trend-up { color: var(--positive); background: color-mix(in srgb, var(--positive) 14%, transparent); }
  .trend-down { color: var(--danger); background: color-mix(in srgb, var(--danger) 14%, transparent); }
  .trend-warn { color: var(--warning); background: color-mix(in srgb, var(--warning) 16%, transparent); }
  .trend-flat { color: var(--muted); background: color-mix(in srgb, var(--muted) 14%, transparent); }
  .kpi-context { margin: 0; font-size: 12.5px; color: var(--muted); }
  .kpi-foot, .card-ref { margin-top: 8px; font-size: 11px; color: var(--muted); font-family: ui-monospace, monospace; }
  .badge { font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 6px; border: 1px solid var(--border); }
  .tier-A { color: var(--positive); border-color: color-mix(in srgb, var(--positive) 45%, transparent); }
  .tier-B { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 45%, transparent); }
  .tier-C { color: var(--warning); border-color: color-mix(in srgb, var(--warning) 45%, transparent); }
  .tier-D { color: var(--danger); border-color: color-mix(in srgb, var(--danger) 45%, transparent); }
  .tension-grid, .decision-grid, .blindspot-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 14px; }
  .tension-card h3 { margin: 0 0 10px; font-size: 15px; }
  .tension-pair { display: grid; gap: 8px; }
  .box-myth, .box-reality { padding: 10px 12px; border-radius: 8px; font-size: 13px; }
  .box-myth { background: color-mix(in srgb, var(--danger) 8%, var(--surface)); border: 1px solid color-mix(in srgb, var(--danger) 25%, transparent); }
  .box-reality { background: color-mix(in srgb, var(--positive) 8%, var(--surface)); border: 1px solid color-mix(in srgb, var(--positive) 25%, transparent); }
  .box-myth p, .box-reality p { margin: 4px 0 0; }
  .pill { display: inline-block; font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 999px; }
  .pill.myth { color: var(--danger); }
  .pill.reality { color: var(--positive); }
  .tension-impact { margin-top: 8px; font-size: 12.5px; color: var(--muted); }
  .bars-list { display: grid; gap: 12px; }
  .bar-row { background: var(--surface-2); padding: 12px 14px; border-radius: 10px; border: 1px solid var(--border); }
  .bar-meta { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; flex-wrap: wrap; }
  .bar-name { font-weight: 600; font-size: 13.5px; }
  .bar-val { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 700; font-size: 13.5px; }
  .bar-track { height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--muted) 18%, transparent); overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 999px; }
  .tone-accent { background: var(--accent); }
  .tone-positive { background: var(--positive); }
  .tone-warning { background: var(--warning); }
  .tone-danger { background: var(--danger); }
  .tone-neutral { background: var(--muted); }
  .table-wrap { overflow-x: auto; }
  .matrix-table { width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }
  .matrix-table th, .matrix-table td { text-align: left; padding: 9px 10px; border-bottom: 1px solid var(--border); vertical-align: top; }
  .matrix-table th { color: var(--muted); font-size: 11.5px; text-transform: uppercase; letter-spacing: 0.04em; }
  .trap-pill { display: inline-block; margin-top: 6px; font-size: 11.5px; padding: 2px 8px; border-radius: 6px; color: var(--warning); background: color-mix(in srgb, var(--warning) 14%, transparent); }
  .row-tag { font-size: 11px; color: var(--muted); padding: 1px 6px; border-radius: 6px; border: 1px solid var(--border); }
  .decision-action { font-size: 15px; font-weight: 700; margin-bottom: 6px; }
  .decision-rationale { margin: 0 0 10px; font-size: 13px; color: var(--muted); }
  .flip-box { padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--warning) 10%, var(--surface)); font-size: 12.5px; }
  .flip-label { font-weight: 700; color: var(--warning); margin-right: 6px; }
  .audit-strip { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
  .audit-stat { background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px; min-width: 160px; }
  .audit-stat.wide { flex: 1; }
  .audit-stat span { display: block; font-size: 11.5px; color: var(--muted); }
  .audit-stat strong { font-size: 17px; }
  .blindspot-head { display: flex; justify-content: space-between; gap: 8px; align-items: center; margin-bottom: 4px; }
  .status-pill { font-size: 11px; padding: 1px 7px; border-radius: 999px; border: 1px solid var(--border); color: var(--warning); }
  .blindspot-reason { font-size: 13px; font-weight: 600; margin-bottom: 4px; }
  .blindspot-detail { margin: 0; font-size: 12.5px; color: var(--muted); }
  .priorities-box { margin-top: 16px; padding: 12px 16px; border-radius: 10px; background: var(--surface-2); font-size: 13px; }
  .priorities-box ul { margin: 6px 0 0; padding-left: 18px; }
  .deck-footer { text-align: center; font-size: 11.5px; color: var(--muted); padding-bottom: 24px; }
  @media print {
    :root {
      --bg: #ffffff;
      --surface: #ffffff;
      --surface-2: #f1f5f9;
      --border: rgba(15, 23, 42, 0.22);
      --text: #0f172a;
      --muted: #334155;
      --accent: #1d4ed8;
      --positive: #047857;
      --warning: #b45309;
      --danger: #b91c1c;
    }
    body { background: #ffffff; color: #0f172a; }
    .topbar { display: none !important; }
    .slide { display: block !important; page-break-after: always; break-after: page; box-shadow: none; border-color: rgba(15, 23, 42, 0.22); }
    .slide:last-child { page-break-after: auto; break-after: auto; }
  }
</style>
</head>
<body>
  <div class="topbar">
    <span class="topbar-title">${escapeHtml(brief.title)}</span>
    <button type="button" class="btn active" id="btn-brief">${escapeHtml(labels.modeBrief)}</button>
    <button type="button" class="btn" id="btn-slides">${escapeHtml(labels.modeSlides)}</button>
    <div class="slide-nav">
      <button type="button" class="btn" id="btn-prev">${escapeHtml(labels.prevSlide)}</button>
      <span id="slide-counter">1 / ${String(totalSlides)}</span>
      <button type="button" class="btn" id="btn-next">${escapeHtml(labels.nextSlide)}</button>
    </div>
    <button type="button" class="btn" id="btn-print">${escapeHtml(labels.printLabel)}</button>
  </div>
  <main class="deck">${slides.join('\n')}</main>
  <footer class="deck-footer">${escapeHtml(labels.footerNote)}</footer>
  <script>
    (() => {
      const root = document.documentElement;
      const slides = [...document.querySelectorAll('.slide')];
      const total = slides.length;
      let idx = 0;
      const btnBrief = document.getElementById('btn-brief');
      const btnSlides = document.getElementById('btn-slides');
      const btnPrev = document.getElementById('btn-prev');
      const btnNext = document.getElementById('btn-next');
      const btnPrint = document.getElementById('btn-print');
      const counter = document.getElementById('slide-counter');
      const tpl = ${safeJsonForHtmlScript(labels.slideOf)};
      const show = (next) => {
        idx = Math.max(0, Math.min(total - 1, next));
        slides.forEach((s, i) => s.classList.toggle('active', i === idx));
        if (counter) counter.textContent = tpl.replace('{current}', String(idx + 1)).replace('{total}', String(total));
      };
      const setMode = (mode) => {
        root.setAttribute('data-mode', mode);
        btnBrief?.classList.toggle('active', mode === 'brief');
        btnSlides?.classList.toggle('active', mode === 'slides');
        show(idx);
      };
      btnBrief?.addEventListener('click', () => setMode('brief'));
      btnSlides?.addEventListener('click', () => setMode('slides'));
      btnPrev?.addEventListener('click', () => show(idx - 1));
      btnNext?.addEventListener('click', () => show(idx + 1));
      btnPrint?.addEventListener('click', () => window.print());
      window.addEventListener('keydown', (e) => {
        if (root.getAttribute('data-mode') !== 'slides') return;
        if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); show(idx + 1); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); show(idx - 1); }
        else if (e.key === 'Escape') setMode('brief');
      });
    })();
  </script>
</body>
</html>`
}
