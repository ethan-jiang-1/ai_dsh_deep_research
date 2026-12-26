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
