/**
 * reader-gate-core.ts — 门 C 的共享判据核（checks readerGate 与 bundle_freeze_delivery 同源）。
 *
 * 纯文本合同（readable-schema）+ 链接/brief evidenceRef/CRITICAL 复发的机械检查都在这里；
 * 调用方只提供当前文本与存在性面（盘上文件 + 冻结候选文件）。
 */
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { collectBriefEvidenceRefs, parseBriefDocument } from '../lib/run/brief-schema.ts'
import {
  criticalRelapseIssues,
  validateReadableDocument,
  type ReadableValidationResult,
} from '../lib/run/readable-schema.ts'
import { stripBom } from '../lib/shared/text-fold.ts'
import { resolveContainedPath } from './bundle-path.ts'

export interface ReaderGateProblemsInput {
  readonly bundleDir: string
  readonly version: number
  readonly readableText: string
  readonly canonicalText: string
  readonly briefText: string | null
  readonly reviewText?: string | null
  readonly extraPresentPaths?: ReadonlySet<string>
}

export interface ReaderGateProblemsResult {
  readonly rel: string
  readonly baseCheck: ReadableValidationResult
  readonly problems: readonly string[]
}

function stripNonQuantitativeMarkup(text: string): string {
  // 不遮罩围栏代码块（防止把编造数字塞进代码块绕过门 C）；仅剥除 HTML 注释、URL、日期、版本、序数与标签。
  return stripBom(text)
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
    .replace(/(?:19|20)\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日/g, ' ')
    .replace(/(?:19|20)\d{2}\s*[-–—/]\s*(?:19|20)\d{2}/g, ' ')
    .replace(/(?:19|20)\d{2}\s*年/g, ' ')
    .replace(/(?:19|20)\d{2}\s*Q[1-4]\b/gi, ' ')
    .replace(/\b(?:FY|in|since|from|to|until)\s*(?:19|20)\d{2}\b/gi, ' ')
    .replace(/©\s*(?:19|20)\d{2}\b/g, ' ')
    .replace(/(?<![a-z0-9])v\d+(?:\.\d+)*\b/gi, ' ')
    .replace(/^\s*\d+[.)、]\s+/gm, '')
    .replace(/第\s*\d+\s*[章节条轮版问步项页篇]/g, ' ')
    .replace(/§\s*\d+(?:\.\d+)*/g, ' ')
    .replace(/\b[TFCRW]\d+\b/g, ' ')
    .replace(/(?<![a-z0-9])r\d+\b/gi, ' ')
    .replace(/\b16:9\b/g, ' ')
}

function canonicalNumberString(raw: string): string {
  const noComma = raw.replaceAll(',', '')
  if (!noComma.includes('.')) return noComma
  return noComma.replace(/\.?0+$/, '') || '0'
}

export function canonicalNumbersIn(text: string, includeSingleDigit: boolean): Set<string> {
  const cleaned = stripNonQuantitativeMarkup(text)
  const out = new Set<string>()
  const re = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+\.\d+|\d+/g
  for (const match of cleaned.matchAll(re)) {
    const raw = match[0]
    if (!includeSingleDigit && !raw.includes('.') && !raw.includes(',') && raw.length < 2) continue
    out.add(canonicalNumberString(raw))
  }
  return out
}

/** 确定性数字超集校验：读者版出现的量化数字（≥2 位整数、千分位、小数）必须存在于 canonical 正文中（门 C 硬拦截）。 */
export function numericSupersetIssues(readableText: string, canonicalText: string, rel: string): string[] {
  const canonicalNums = canonicalNumbersIn(canonicalText, true)
  const readableNums = canonicalNumbersIn(readableText, false)
  const extra = [...readableNums].filter(n => !canonicalNums.has(n))
  if (extra.length === 0) return []
  return [`${rel} 含 canonical 未出现的量化数字：${extra.slice(0, 8).join('、')}（读者版不得编造或引入 canonical 不存在的数字）`]
}

export function readerGateProblemsOf(input: ReaderGateProblemsInput): ReaderGateProblemsResult {
  const rel = `final/readable-v${input.version}.md`
  const baseCheck = validateReadableDocument(input.readableText, {
    rel,
    expectedCanonical: `final/v${input.version}.md`,
  })
  const problems: string[] = [...baseCheck.problems]
  const present = (path: string): boolean => existsSync(path) || input.extraPresentPaths?.has(path) === true

  for (const match of input.readableText.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const target = match[1]
    if (target === undefined) continue
    if (/^(?:https?:|mailto:|#)/.test(target)) continue
    const clean = (target.split('#')[0] ?? '').split('?')[0] ?? ''
    if (clean === '') continue
    const linked = resolveContainedPath(input.bundleDir, `final/${clean}`)
    if (linked === null || !present(linked)) {
      problems.push(`${rel} 链接不可解析或越出 bundle：${target}（相对 reader 所在 final/ 解析）`)
    }
  }

  problems.push(...criticalRelapseIssues(input.reviewText ?? '', input.readableText, input.canonicalText, rel))
  problems.push(...numericSupersetIssues(input.readableText, input.canonicalText, rel))

  if (input.briefText !== null) {
    const briefRel = `final/brief-v${input.version}.json`
    const parsedBrief = parseBriefDocument(input.briefText)
    if (!parsedBrief.ok) {
      problems.push(`${briefRel} Schema 非法：${parsedBrief.error}`)
    } else {
      for (const ref of collectBriefEvidenceRefs(parsedBrief.value)) {
        const cleanRef = ref.replace(/\\/g, '/').replace(/^\.\//, '').split('#')[0] ?? ''
        const refPath = resolveContainedPath(input.bundleDir, cleanRef)
        if (refPath === null || !present(refPath)) {
          problems.push(`${briefRel} 引用的证据文件不在盘或越出 bundle：${ref}`)
        }
      }
    }
  }
  return { rel, baseCheck, problems }
}

/** 冻结前候选：把即将写出的 final/vN.md、readable-vN.md、brief-vN.json 视作已在场。 */
export function readerGateCandidateProblemsOf(
  input: Omit<ReaderGateProblemsInput, 'extraPresentPaths'>,
): ReaderGateProblemsResult {
  const extraPresentPaths = new Set([
    resolve(input.bundleDir, 'final', `v${input.version}.md`),
    resolve(input.bundleDir, 'final', `readable-v${input.version}.md`),
  ])
  if (input.briefText !== null) {
    extraPresentPaths.add(resolve(input.bundleDir, 'final', `brief-v${input.version}.json`))
  }
  return readerGateProblemsOf({ ...input, extraPresentPaths })
}
