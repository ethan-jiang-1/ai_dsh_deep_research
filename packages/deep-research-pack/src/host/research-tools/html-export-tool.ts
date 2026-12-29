/**
 * Host 工具：`render_report_html`（仅顶层 Lead，交付 PASS + HITL2 冻结后确定性生成零 JS 静态 HTML）。
 *
 * 硬约束：
 *   1. 调用 `evaluateDeliveryPrereqs` 验证目标冻结版本 `final/vN.md` 已通过 PASS、哈希绑定与 HITL2；
 *   2. 目标 `final/report-vN.html` 已存在则拒覆写（`[RT_HTML_VERSION_EXISTS]`）；
 *   3. 严格 HTML 转义、零 `<script>`、零 `on*=` 事件属性、零 `javascript:`/`data:`/`vbscript:` 链接，
 *      产出打印友好的自包含静态 HTML。
 */
import type { Context } from '@deepseek-ai/cordis'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { ensureSafeBundleSubdir, resolveBundleTarget, validateSafeInt } from '../bundle-target.ts'
import { evaluateDeliveryPrereqs } from '../delivery-prereq.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from '../../method-library-io.ts'
import { parseBriefDocument, type BriefDocument } from '../../lib/run/brief-schema.ts'
import { isCjkDominant } from '../../lib/run/readable-schema.ts'
import { finalVersionOf } from '../../lib/run/run-delivery.ts'
import { logHostTool } from '../tool-tx.ts'
import {
  formatToolErrorReason,
  readSafeExistingText,
  readSafeExistingUtf8,
  requireTopLevelLeadSession,
  safeClaimCoverageIo,
  type DefineToolFn,
} from './shared.ts'

interface HtmlExportOutcome {
  readonly bundle: string
  readonly version: number
  readonly path: string
  readonly sha256: string
  readonly bytes: number
}

const HTML_EXPORT_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    version: { type: 'number', required: true },
    path: { type: 'string', required: true },
    sha256: { type: 'string', required: true },
    bytes: { type: 'number', required: true },
  },
} as const

function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&#39;')
}

function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim()
  if (trimmed === '') return null
  if (/^(?:javascript|vbscript|data):/i.test(trimmed)) return null
  if (/^(?:https?:\/\/|mailto:|#|\.\.?\/|[a-z0-9._-]+\.(?:md|html|json)(?:#.*)?$)/i.test(trimmed)) {
    return trimmed
  }
  return null
}

function renderInlineMarkdown(text: string): string {
  const tokenRegex = /(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g
  let out = ''
  let last = 0
  for (const match of text.matchAll(tokenRegex)) {
    const start = match.index
    if (start > last) out += escapeHtml(text.slice(last, start))
    const tok = match[0]
    if (tok.startsWith('`') && tok.endsWith('`')) {
      out += `<code>${escapeHtml(tok.slice(1, -1))}</code>`
    } else if (tok.startsWith('**') && tok.endsWith('**')) {
      out += `<strong>${escapeHtml(tok.slice(2, -2))}</strong>`
    } else {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(tok)
      if (linkMatch !== null) {
        const label = escapeHtml(linkMatch[1] ?? '')
        const href = sanitizeHref(linkMatch[2] ?? '')
        out += href === null ? label : `<a href="${escapeHtml(href)}">${label}</a>`
      } else {
        out += escapeHtml(tok)
      }
    }
    last = start + tok.length
  }
  if (last < text.length) out += escapeHtml(text.slice(last))
  return out
}

function renderMarkdownBlock(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  let inCode = false
  let codeLines: string[] = []
  let inList = false
  let tableRows: string[][] = []

  const flushList = (): void => {
    if (inList) { out.push('</ul>'); inList = false }
  }
  const flushTable = (): void => {
    if (tableRows.length === 0) return
    const header = tableRows[0] ?? []
    const body = tableRows.slice(1).filter(row => !row.every(c => /^:?-{3,}:?$/.test(c.trim())))
    out.push('<table><thead><tr>' + header.map(c => `<th>${renderInlineMarkdown(c.trim())}</th>`).join('') + '</tr></thead>')
    if (body.length > 0) {
      out.push('<tbody>')
      for (const row of body) {
        out.push('<tr>' + row.map(c => `<td>${renderInlineMarkdown(c.trim())}</td>`).join('') + '</tr>')
      }
      out.push('</tbody>')
    }
    out.push('</table>')
    tableRows = []
  }

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushList()
      flushTable()
      if (!inCode) {
        inCode = true
        codeLines = []
      } else {
        out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`)
        inCode = false
      }
      continue
    }
    if (inCode) {
      codeLines.push(line)
      continue
    }
    const trimmed = line.trim()
    if (trimmed === '') {
      flushList()
      flushTable()
      continue
    }
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flushList()
      tableRows.push(trimmed.slice(1, -1).split('|'))
      continue
    }
    flushTable()
    const heading = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (heading?.[1] !== undefined && heading[2] !== undefined) {
      flushList()
      const level = heading[1].length
      out.push(`<h${level}>${renderInlineMarkdown(heading[2])}</h${level}>`)
      continue
    }
    if (trimmed.startsWith('>')) {
      flushList()
      out.push(`<blockquote>${renderInlineMarkdown(trimmed.replace(/^>\s*/, ''))}</blockquote>`)
      continue
    }
    const listItem = /^[-*]\s+(.+)$/.exec(trimmed)
    if (listItem?.[1] !== undefined) {
      if (!inList) { out.push('<ul>'); inList = true }
      out.push(`<li>${renderInlineMarkdown(listItem[1])}</li>`)
      continue
    }
    flushList()
    out.push(`<p>${renderInlineMarkdown(trimmed)}</p>`)
  }
  if (inCode) out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`)
  flushList()
  flushTable()
  return out.join('\n')
}

function renderBriefSection(brief: BriefDocument): string {
  const parts: string[] = ['<section class="brief"><h2>Executive Brief Snapshot</h2>']
  parts.push(`<p class="thesis"><strong>${escapeHtml(brief.thesis.headline)}</strong> — ${escapeHtml(brief.thesis.verdict)}</p>`)
  if (brief.kpis.length > 0) {
    parts.push('<div class="kpi-grid">')
    for (const kpi of brief.kpis) {
      parts.push(
        `<div class="kpi"><div class="kpi-label">${escapeHtml(kpi.label)}</div>`
        + `<div class="kpi-value">${escapeHtml(kpi.value)}</div>`
        + `<div class="kpi-ctx">${escapeHtml(kpi.context)}</div></div>`,
      )
    }
    parts.push('</div>')
  }
  if (brief.decisions.length > 0) {
    parts.push('<h3>Decisions</h3><ul>')
    for (const dec of brief.decisions) {
      parts.push(
        `<li><strong>${escapeHtml(dec.action)}</strong>: ${escapeHtml(dec.rationale)}`
        + ` (flip: ${escapeHtml(dec.triggerToFlip)})</li>`,
      )
    }
    parts.push('</ul>')
  }
  parts.push('</section>')
  return parts.join('\n')
}

const STATIC_CSS = [
  'body{font-family:system-ui,-apple-system,sans-serif;max-width:860px;margin:2rem auto;padding:0 1.25rem;line-height:1.65;color:#111827}',
  'h1,h2,h3,h4{line-height:1.3;margin-top:1.5em}h1{border-bottom:2px solid #e5e7eb;padding-bottom:.3em}',
  'blockquote{border-left:3px solid #9ca3af;margin:1em 0;padding:.25em 1em;color:#374151;background:#f9fafb}',
  'table{border-collapse:collapse;width:100%;margin:1em 0}th,td{border:1px solid #d1d5db;padding:.45em .65em;text-align:left}',
  'th{background:#f3f4f6}pre{background:#f3f4f6;padding:.75em;overflow-x:auto;border-radius:6px}',
  'code{font-family:ui-monospace,monospace;font-size:.92em}.kpi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.75rem}',
  '.kpi{border:1px solid #e5e7eb;border-radius:8px;padding:.75rem}.kpi-value{font-size:1.3rem;font-weight:700}.kpi-ctx{font-size:.85rem;color:#4b5563}',
  '.meta{font-size:.85rem;color:#4b5563;margin-bottom:1.5rem}@media print{body{max-width:none;margin:0;padding:0}.kpi{break-inside:avoid}}',
].join('\n')

function buildStaticHtml(input: {
  readonly title: string
  readonly bundleLabel: string
  readonly version: number
  readonly finalSha256: string
  readonly readerMd: string | null
  readonly canonicalMd: string
  readonly brief: BriefDocument | null
}): string {
  const lang = isCjkDominant(input.readerMd ?? input.canonicalMd) ? 'zh-CN' : 'en'
  const sections: string[] = [
    '<!doctype html>',
    `<html lang="${lang}">`,
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(input.title)}</title>`,
    `<style>${STATIC_CSS}</style>`,
    '</head>',
    '<body>',
    `<header><h1>${escapeHtml(input.title)}</h1>`,
    `<p class="meta">Bundle: ${escapeHtml(input.bundleLabel)} · Version: v${input.version} `
      + `· SHA-256: <code>${escapeHtml(input.finalSha256.slice(0, 16))}</code></p></header>`,
  ]
  if (input.brief !== null) sections.push(renderBriefSection(input.brief))
  if (input.readerMd !== null) {
    sections.push('<section class="reader">', renderMarkdownBlock(input.readerMd), '</section><hr>')
  }
  sections.push('<section class="canonical">', renderMarkdownBlock(input.canonicalMd), '</section>')
  sections.push('</body>', '</html>', '')
  return sections.join('\n')
}

/** 注册 Lead 专属 `render_report_html` 确定性静态 HTML 导出工具。 */
export function registerHtmlExportTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'render_report_html',
    description:
      '由顶层 Lead 在 Critic PASS、HITL2 定稿且 final/vN.md 已冻结后调用：'
      + '确定性渲染零 JS、严格转义防 XSS、打印友好的静态 HTML 至 final/report-vN.html。',
    parameters: {
      bundle: {
        type: 'string',
        description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略',
      },
      version: { type: 'number', description: '可选冻结版本号 N（省略则取最高 final/v*.md）' },
      title: { type: 'string', description: '可选 HTML 标题' },
    },
    output: {
      schema: HTML_EXPORT_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已导出静态 HTML ${value.path}（v${value.version}, bytes=${value.bytes}, sha256=${value.sha256.slice(0, 12)}…）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<HtmlExportOutcome> {
      try {
        const { cwd } = requireTopLevelLeadSession(ctx, exec, 'render_report_html')
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')
        const finalDirAbs = ensureSafeBundleSubdir(cwd, bundleAbs, 'final', 'RT_INVALID_FINAL_DIR', false)
        const existingVersions = existsSync(finalDirAbs)
          ? readdirSync(finalDirAbs).map(finalVersionOf).filter((v): v is number => v !== null)
          : []
        if (existingVersions.length === 0 && args.version === undefined) {
          throw new Error('[RT_NO_FROZEN_VERSION] 尚未冻结 final/vN.md；请先调用 bundle_freeze_delivery')
        }
        const version = args.version === undefined
          ? Math.max(...existingVersions)
          : validateSafeInt(args.version, 'version', 1, 999, 'RT')
        const finalRel = `${bundleRelPrefix}final/v${version}.md`
        const finalAbs = safeWorkspaceFilePath(cwd, finalRel, { createDir: false })
        if (!existsSync(finalAbs)) {
          throw new Error(`[RT_MISSING_FROZEN_FINAL] 找不到 ${finalRel}；请先冻结该版本`)
        }
        const outRel = `${bundleRelPrefix}final/report-v${version}.html`
        const outAbs = safeWorkspaceFilePath(cwd, outRel, { createDir: false })
        if (existsSync(outAbs)) {
          throw new Error(`[RT_HTML_VERSION_EXISTS] ${outRel} 已存在，禁止覆写已导出的 HTML 交付件`)
        }

        const finalBytes = readFileSync(finalAbs)
        const canonicalMd = finalBytes.toString('utf8')
        if (!Buffer.from(canonicalMd, 'utf8').equals(finalBytes)) {
          throw new Error(`[RT_INVALID_ENCODING] ${finalRel} 不是合法 UTF-8；拒绝把字节与字符串重编码混用后导出 HTML`)
        }
        const finalSha256 = createHash('sha256').update(finalBytes).digest('hex')
        const qText = readSafeExistingText(cwd, `${bundleRelPrefix}question.md`)
        const prereq = evaluateDeliveryPrereqs({
          bundleAbs,
          targetVersion: version,
          targetLabel: `final/v${version}.md`,
          qText,
          resolveTargetSha256: () => finalSha256,
          io: safeClaimCoverageIo(cwd),
        })
        if (prereq.problems.length > 0) {
          throw new Error(`[RT_HTML_PREREQ_UNMET] 未满足导出前置（须 PASS 且已 HITL2）：${prereq.problems.map(p => p.detail).join('；')}`)
        }

        const readerMd = readSafeExistingUtf8(cwd, `${bundleRelPrefix}final/readable-v${version}.md`, `final/readable-v${version}.md`)
        const briefText = readSafeExistingUtf8(cwd, `${bundleRelPrefix}final/brief-v${version}.json`, `final/brief-v${version}.json`)
        let brief: BriefDocument | null = null
        if (briefText !== null) {
          const parsedBrief = parseBriefDocument(briefText.charCodeAt(0) === 0xfeff ? briefText.slice(1) : briefText)
          if (!parsedBrief.ok) {
            throw new Error(`[RT_INVALID_BRIEF] final/brief-v${version}.json Schema 非法：${parsedBrief.error}`)
          }
          brief = parsedBrief.value
        }

        const title = args.title?.trim() || brief?.title || `${bundleLabel} — v${version}`
        const html = buildStaticHtml({
          title,
          bundleLabel,
          version,
          finalSha256,
          readerMd,
          canonicalMd,
          brief,
        })
        writeWorkspaceFileAtomic(cwd, outRel, html, { createDir: false })
        const outBytes = Buffer.byteLength(html, 'utf8')
        const sha256 = createHash('sha256').update(html, 'utf8').digest('hex')
        logHostTool(ctx, 'research-tools', 'info', `event=render_report_html_ok bundle=${bundleLabel} version=${version} bytes=${outBytes}`)
        return Promise.resolve({ bundle: bundleLabel, version, path: outRel, sha256, bytes: outBytes })
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=render_report_html_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Render static report HTML', kind: 'other' }),
  }))
}
