/**
 * Host 工具：`claims_submit`、`findings_commit_index`（Lead）与 `leads_commit_index`（Scout）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync, readdirSync, renameSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { ensureSafeBundleSubdir, resolveBundleTarget, validateSafeInt } from '../bundle-target.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from '../../method-library-io.ts'
import {
  logHostTool,
  readAuthorizedToolSession,
  verifySourceProvenanceInSession,
} from '../tool-tx.ts'
import { validateFindingsDocument, validateLeadsDocument } from '../../lib/run/artifact-codec.ts'
import { isGapCardText, parseEvidenceMeta } from '../../lib/run/evidence-matrix.ts'
import { isEvidenceCardName } from '../../lib/run/run-bundle.ts'
import { finalVersionOf } from '../../lib/run/run-delivery.ts'
import { GAP_STATES, parseTopicsReport } from '../../lib/run/topics-schema.ts'
import { scanMarkdownFences } from '../../lib/shared/markdown-mask.ts'
import { isHttpUrl, normalizeClaimForContains, parseClaims, parseVerdicts } from '../../lib/run/verdicts-schema.ts'
import {
  formatToolErrorReason,
  lensIdListOf,
  readSafeExistingText,
  requireTopLevelLeadSession,
  singleLineText,
  type DefineToolFn,
} from './shared.ts'

const CLAIMS_SUBMIT_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    path: { type: 'string', required: true },
    finalRef: { type: 'number', required: true },
    claims: { type: 'number', required: true },
    critical: { type: 'number', required: true },
    replaced: { type: 'boolean', required: true },
  },
} as const

const FINDINGS_INDEX_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    path: { type: 'string', required: true },
    findings: { type: 'number', required: true },
    gaps: {
      type: 'object',
      required: true,
      additionalProperties: false,
      properties: {
        supported: { type: 'number', required: true },
        needs_search: { type: 'number', required: true },
        contradicted: { type: 'number', required: true },
        insufficient: { type: 'number', required: true },
      },
    },
  },
} as const

const LEADS_INDEX_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    path: { type: 'string', required: true },
    leads: { type: 'number', required: true },
    dig: { type: 'number', required: true },
    excluded: { type: 'number', required: true },
  },
} as const

interface ClaimsSubmitOutcome {
  readonly bundle: string
  readonly path: string
  readonly finalRef: number
  readonly claims: number
  readonly critical: number
  readonly replaced: boolean
}

interface FindingsIndexOutcome {
  readonly bundle: string
  readonly path: string
  readonly findings: number
  readonly gaps: { readonly supported: number; readonly needs_search: number; readonly contradicted: number; readonly insufficient: number }
}

interface LeadsIndexOutcome {
  readonly bundle: string
  readonly path: string
  readonly leads: number
  readonly dig: number
  readonly excluded: number
}

/** 注册 Lead 专属 `claims_submit` 工具。 */
export function registerClaimsSubmitTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'claims_submit',
    description: '由顶层 Lead 调用：提交 claim 表并原子写入 review/claims.json。按 v2 严格 Schema（version=2、finalRef、id 唯一、critical、critical_exemption、http(s) urls）校验；若 final/v<N>.md 已冻结则核对该副本，否则校验未冻结工作稿 final.md（且 finalRef === maxFrozen + 1）；并核对 evidence 仅指真实证据卡、claim URL 逐字见于所引证据卡 source_url、topic 在 topics.md 中；finalRef 升版时原子归档旧 review/claims.json 与 verdicts-r*.json 至 review/v<old>/。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
      finalRef: { type: 'number', required: true, description: 'claim 表对应的 final 版本号 N（已冻结时核对 final/v<N>.md，未冻结时须等于 maxFrozen + 1 并核对工作稿 final.md）' },
      critical_exemption: { type: 'string', description: '可选：claim 表零 critical 时的 ≥20 字显式理由（为何没有 critical 结论）' },
      claims: {
        type: 'array',
        required: true,
        description: 'claim 条目（至少一条）：id/text/critical 必填；topics/evidence/urls 可选',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', required: true },
            text: { type: 'string', required: true, description: 'final/v<N>.md（或未冻结工作稿 final.md）里的一句原话（[来源: …] 可带可省略）' },
            critical: { type: 'boolean', required: true },
            topics: { type: 'array', items: { type: 'string' } },
            evidence: { type: 'array', items: { type: 'string' } },
            urls: { type: 'array', items: { type: 'string' } },
          },
        },
      },
    },
    output: {
      schema: CLAIMS_SUBMIT_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已提交 ${value.path}（finalRef=v${value.finalRef}, claims=${value.claims}, critical=${value.critical}, replaced=${String(value.replaced)}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<ClaimsSubmitOutcome> {
      try {
        const { cwd } = requireTopLevelLeadSession(ctx, exec, 'claims_submit')
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')
        const finalRef = validateSafeInt(args.finalRef, 'finalRef', 1, 999, 'RT')
        const claimsRel = `${bundleRelPrefix}review/claims.json`

        const claimRows: Record<string, unknown>[] = []
        for (const item of args.claims) {
          const row: Record<string, unknown> = { id: item.id, text: item.text, critical: item.critical }
          if (item.topics !== undefined) row.topics = [...item.topics]
          if (item.evidence !== undefined) row.evidence = [...item.evidence]
          if (item.urls !== undefined) row.urls = [...item.urls]
          claimRows.push(row)
        }
        const payload: Record<string, unknown> = { version: 2, finalRef, claims: claimRows }
        if (args.critical_exemption !== undefined) payload.critical_exemption = args.critical_exemption
        const serialized = `${JSON.stringify(payload, null, 2)}\n`

        const parsed = parseClaims(serialized)
        if (parsed.value === null || parsed.problems.length > 0) {
          throw new Error(`[RT_INVALID_CLAIMS] claims 表未通过 v2 Schema：${parsed.problems.map(p => p.detail).join('；')}`)
        }
        const parsedClaims = parsed.value
        if (!parsedClaims.claims.some(claim => claim.critical) && parsedClaims.criticalExemption === null) {
          throw new Error('[RT_CLAIMS_NO_CRITICAL] claim 表没有一条 critical 且无 critical_exemption——「全都不关键」通常是表做漏了（覆盖判据只看 critical）')
        }

        const finalDirAbs = join(bundleAbs, 'final')
        const maxFrozenVersion = existsSync(finalDirAbs)
          ? readdirSync(finalDirAbs)
            .map(fileName => finalVersionOf(fileName))
            .filter((v): v is number => v !== null)
            .reduce((max, v) => Math.max(max, v), 0)
          : 0
        const frozenRel = `${bundleRelPrefix}final/v${finalRef}.md`
        const draftRel = `${bundleRelPrefix}final.md`
        const frozenText = readSafeExistingText(cwd, frozenRel)
        let finalRel = frozenRel
        let finalText: string | null
        if (frozenText !== null && frozenText.trim() !== '') {
          finalText = frozenText
        } else {
          if (finalRef !== maxFrozenVersion + 1) {
            throw new Error(
              `[RT_CLAIMS_FINAL_REF_MISMATCH] ${frozenRel} 未冻结时，finalRef 必须等于 maxFrozen + 1（期望 v${maxFrozenVersion + 1}，实际 v${finalRef}）`,
            )
          }
          finalRel = draftRel
          finalText = readSafeExistingText(cwd, draftRel)
        }
        if (finalText === null || finalText.trim() === '') {
          throw new Error(`[RT_CLAIMS_FINAL_MISSING] 缺少非空 ${finalRel}——claim 必须逐字抄自终稿或未冻结工作稿 final.md，不能先提交空壳表`)
        }
        const haystack = normalizeClaimForContains(finalText)
        for (const claim of parsedClaims.claims) {
          const clean = normalizeClaimForContains(claim.text)
          if (clean === '') {
            throw new Error(`[RT_CLAIMS_TEXT_EMPTY] ${claim.id} 的 text 去掉 [来源:] 后为空——空壳 claim 没有可核对的结论`)
          }
          if (!haystack.includes(clean)) {
            throw new Error(`[RT_CLAIMS_NOT_IN_FINAL] ${claim.id} 的 text 不是 ${finalRel} 里的原句（去 [来源:] 与空白归一后仍不匹配）——claim 必须是抄来的，不是编的`)
          }
        }

        const topicsText = readSafeExistingText(cwd, `${bundleRelPrefix}topics.md`)
        const topicIds = topicsText === null ? new Set<string>() : new Set(parseTopicsReport(topicsText).topics.keys())
        for (const claim of parsedClaims.claims) {
          if (claim.evidence.length === 0) {
            throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 缺 evidence/*.md 证据卡引用路径（不允许空数组）`)
          }
          const cardSourceUrls = new Set<string>()
          for (const evidence of claim.evidence) {
            const evMatch = /^evidence\/([^/\\]+)$/i.exec(evidence)
            const evFile = evMatch?.[1]
            if (evFile === undefined || !isEvidenceCardName(evFile)) {
              throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 的 evidence 只允许真实证据卡 evidence/<card>.md（拒绝 ${evidence}）`)
            }
            const abs = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}${evidence}`, { createDir: false })
            if (!existsSync(abs)) {
              throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 的 evidence 指向不存在的证据卡：${evidence}`)
            }
            const cardText = readSafeExistingText(cwd, `${bundleRelPrefix}${evidence}`)
            if (isGapCardText(cardText)) {
              throw new Error(`[RT_CLAIMS_EVIDENCE_MISSING] ${claim.id} 引用了缺口卡 ${evidence}（只允许真实证据卡）`)
            }
            const meta = parseEvidenceMeta(evFile, cardText)
            if (meta?.sourceUrl !== null && meta?.sourceUrl !== undefined && meta.sourceUrl.trim() !== '') {
              cardSourceUrls.add(meta.sourceUrl.trim())
            }
          }
          for (const url of claim.urls) {
            const trimmedUrl = url.trim()
            if (!cardSourceUrls.has(trimmedUrl)) {
              throw new Error(`[RT_CLAIMS_URL_NOT_IN_EVIDENCE] ${claim.id} 的 URL「${trimmedUrl}」未逐字见于所引证据卡的 source_url`)
            }
          }
          if (topicIds.size > 0) {
            for (const topic of claim.topics) {
              if (!topicIds.has(topic)) {
                throw new Error(`[RT_CLAIMS_UNKNOWN_TOPIC] ${claim.id} 的 topic ${topic} 不在 topics.md 中`)
              }
            }
          }
        }

        const reviewDirAbs = join(bundleAbs, 'review')
        const existingClaimsRaw = readSafeExistingText(cwd, claimsRel)
        const existingClaimsParsed = existingClaimsRaw === null ? null : parseClaims(existingClaimsRaw)
        if (existingClaimsRaw !== null && existingClaimsParsed?.value === null) {
          throw new Error(`[RT_INVALID_CLAIMS] 现有 ${claimsRel} 无法解析，拒绝盲覆盖；请先修复或归档损坏文件`)
        }
        const existingFinalRef = existingClaimsParsed?.value?.finalRef ?? null
        const activeVerdictFiles = existsSync(reviewDirAbs)
          ? readdirSync(reviewDirAbs).filter(f => /^verdicts-r[1-9]\d*\.json$/i.test(f)).sort()
          : []

        if (existingFinalRef === null && activeVerdictFiles.length > 0 && finalRef > 1) {
          throw new Error(`[RT_INVALID_CLAIMS] 存在旧 verdicts (${activeVerdictFiles.join(', ')}) 但缺失可读 ${claimsRel}，拒绝跳过归档直接写 v${finalRef}`)
        }
        if (existingFinalRef !== null && finalRef < existingFinalRef) {
          throw new Error(`[RT_CLAIMS_VERSION_REGRESSION] claims finalRef=v${finalRef} 低于现行 v${existingFinalRef}，禁止版本回退`)
        }
        if (
          frozenText !== null
          && frozenText.trim() !== ''
          && existingClaimsRaw !== null
          && existingFinalRef === finalRef
          && activeVerdictFiles.length > 0
        ) {
          throw new Error(
            `[RT_CLAIMS_FROZEN_IMMUTABLE] final/v${finalRef}.md 已冻结且存在 verdicts，禁止原地改写同版 claims.json；请升版至 v${maxFrozenVersion + 1}`,
          )
        }
        if (existingFinalRef !== null && finalRef === existingFinalRef && activeVerdictFiles.length > 0) {
          const newClaimIds = new Set(parsedClaims.claims.map(c => c.id))
          const orphaned = new Set<string>()
          for (const vFile of activeVerdictFiles) {
            const vRaw = readSafeExistingText(cwd, `${bundleRelPrefix}review/${vFile}`)
            const vParsed = vRaw === null ? null : parseVerdicts(vRaw)
            if (vRaw !== null && vParsed?.value === null) {
              throw new Error(`[RT_INVALID_VERDICTS] 现有 review/${vFile} 无法解析，拒绝盲改同版 claims.json`)
            }
            for (const row of vParsed?.value?.verdicts ?? []) {
              if (!newClaimIds.has(row.claim_id)) orphaned.add(row.claim_id)
            }
          }
          if (orphaned.size > 0) {
            throw new Error(
              `[RT_CLAIMS_VERDICT_ORPHAN] 同版 v${finalRef} 已有 verdicts 引用下列 claim_id，禁止静默删改：${[...orphaned].sort().join(', ')}`,
            )
          }
        }

        const priorVersionToArchive = existingFinalRef !== null && finalRef > existingFinalRef ? existingFinalRef : null
        if (priorVersionToArchive !== null) {
          const priorFrozen = readSafeExistingText(cwd, `${bundleRelPrefix}final/v${priorVersionToArchive}.md`)
          if (priorFrozen === null || priorFrozen.trim() === '') {
            throw new Error(
              `[RT_CLAIMS_PRIOR_NOT_FROZEN] 升版至 v${finalRef} 前，旧版 final/v${priorVersionToArchive}.md 必须已冻结`,
            )
          }
          if (finalRef !== priorVersionToArchive + 1) {
            throw new Error(
              `[RT_CLAIMS_FINAL_REF_MISMATCH] claims 升版须逐版递增（当前 v${priorVersionToArchive}，期望 v${priorVersionToArchive + 1}，实际 v${finalRef}）`,
            )
          }
        }

        const replaced = existingClaimsRaw !== null
        ensureSafeBundleSubdir(cwd, bundleAbs, 'review', 'RT_INVALID_REVIEW_DIR', true)
        const movedPairs: Array<{ from: string; to: string }> = []
        let createdArchiveDir: string | null = null
        try {
          if (priorVersionToArchive !== null) {
            const archiveSub = `v${priorVersionToArchive}`
            const archiveRelDir = `${bundleRelPrefix}review/${archiveSub}`
            const archiveDirAbs = join(reviewDirAbs, archiveSub)
            const existedBefore = existsSync(archiveDirAbs)
            ensureSafeBundleSubdir(cwd, reviewDirAbs, archiveSub, 'RT_INVALID_REVIEW_DIR', true)
            if (!existedBefore) createdArchiveDir = archiveDirAbs
            const toArchive = ['claims.json', ...activeVerdictFiles].filter(entryName => existsSync(join(reviewDirAbs, entryName)))
            for (const entryName of toArchive) {
              const dst = safeWorkspaceFilePath(cwd, `${archiveRelDir}/${entryName}`, { createDir: false })
              if (existsSync(dst)) {
                throw new Error(`[RT_CLAIMS_ARCHIVE_EXISTS] 归档目标 ${archiveRelDir}/${entryName} 已存在，拒绝覆写历史审查谱系`)
              }
            }
            for (const entryName of toArchive) {
              const src = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}review/${entryName}`, { createDir: false })
              const dst = safeWorkspaceFilePath(cwd, `${archiveRelDir}/${entryName}`, { createDir: false })
              renameSync(src, dst)
              movedPairs.push({ from: src, to: dst })
            }
          }
          writeWorkspaceFileAtomic(cwd, claimsRel, serialized, { createDir: false })
        } catch (writeError) {
          for (const pair of movedPairs.reverse()) {
            try {
              if (existsSync(pair.to) && !existsSync(pair.from)) renameSync(pair.to, pair.from)
            } catch (rbErr) {
              logHostTool(ctx, 'research-tools', 'warn', `event=claims_rollback_error reason=${formatToolErrorReason(rbErr, 120)}`)
            }
          }
          if (createdArchiveDir !== null) {
            try {
              if (existsSync(createdArchiveDir) && readdirSync(createdArchiveDir).length === 0) {
                rmdirSync(createdArchiveDir)
              }
            } catch (rmErr) {
              logHostTool(ctx, 'research-tools', 'warn', `event=claims_rollback_rmdir_error reason=${formatToolErrorReason(rmErr, 120)}`)
            }
          }
          throw writeError
        }

        const critical = parsedClaims.claims.filter(claim => claim.critical).length
        logHostTool(ctx, 'research-tools', 'info', `event=claims_submit_ok bundle=${bundleLabel} finalRef=${finalRef} claims=${parsedClaims.claims.length} critical=${critical}`)
        return Promise.resolve({
          bundle: bundleLabel,
          path: claimsRel,
          finalRef,
          claims: parsedClaims.claims.length,
          critical,
          replaced,
        })
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=claims_submit_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Submit claim table', kind: 'other' }),
  }))
}

/** 注册 Lead 专属 `findings_commit_index` 工具。 */
export function registerFindingsIndexTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'findings_commit_index',
    description: '由顶层 Lead 调用：提交 findings 控制索引并原子写入 findings.md。每条含 id(F<n>)、title、gap（supported|needs_search|contradicted|insufficient）、evidence（evidence/<id>.md 指针）与可选 lenses/lens_gaps/note；按模板渲染并复用 findings 校验器，拒写非法 gap / 不存在证据 / 未知 lens。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
      findings: {
        type: 'array',
        required: true,
        description: 'findings 索引条目（非空）：每个 F<n> 一条；分析正文写 note 或 findings.md 的 freeform 段',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            id: { type: 'string', required: true },
            title: { type: 'string', required: true },
            gap: { type: 'string', required: true, enum: [...GAP_STATES] },
            evidence: { type: 'array', required: true, items: { type: 'string' } },
            lenses: { type: 'array', items: { type: 'string' } },
            lens_gaps: { type: 'array', items: { type: 'string' } },
            note: { type: 'string' },
          },
        },
      },
    },
    output: {
      schema: FINDINGS_INDEX_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已提交 ${value.path}（findings=${value.findings}, gap: supported=${value.gaps.supported}, needs_search=${value.gaps.needs_search}, contradicted=${value.gaps.contradicted}, insufficient=${value.gaps.insufficient}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<FindingsIndexOutcome> {
      try {
        const { cwd } = requireTopLevelLeadSession(ctx, exec, 'findings_commit_index')
        const { bundleRelPrefix, bundleLabel } = resolveBundleTarget(cwd, args.bundle, 'RT')
        const findingsRel = `${bundleRelPrefix}findings.md`
        if (args.findings.length === 0) {
          throw new Error('[RT_INVALID_FINDINGS] findings 必须是非空数组（每个 F<n> 一条）')
        }
        const topicsText = readSafeExistingText(cwd, `${bundleRelPrefix}topics.md`)
        const topicLenses = topicsText === null
          ? new Set<string>()
          : new Set([...parseTopicsReport(topicsText).topics.values()].flatMap(topic => topic.lenses))

        const gaps = { supported: 0, needs_search: 0, contradicted: 0, insufficient: 0 }
        const seenIds = new Set<string>()
        const blocks: string[] = []
        for (const [i, item] of args.findings.entries()) {
          const where = `findings[${i}]`
          const id = item.id.trim()
          if (!/^F[1-9]\d*$/.test(id)) {
            throw new Error(`[RT_INVALID_FINDINGS] ${where}.id 必须形如 F1（实际 ${JSON.stringify(item.id)}）`)
          }
          if (seenIds.has(id)) throw new Error(`[RT_INVALID_FINDINGS] ${where}.id 重复：${id}`)
          seenIds.add(id)
          const title = singleLineText(item.title)
          if (title === '') throw new Error(`[RT_INVALID_FINDINGS] ${where}.title 必须是非空单行结论`)
          if (!(GAP_STATES).includes(item.gap)) {
            throw new Error(`[RT_INVALID_FINDINGS] ${where}.gap 只允许 ${GAP_STATES.join(' | ')}（实际 ${JSON.stringify(item.gap)}）`)
          }
          const evidence: string[] = []
          for (const rawRef of item.evidence) {
            const ref = rawRef.trim()
            if (ref === '') continue
            const evMatch = /^evidence\/([^/\s\\]+)$/i.exec(ref)
            const evFile = evMatch?.[1]
            if (evFile === undefined || !isEvidenceCardName(evFile)) {
              throw new Error(`[RT_INVALID_FINDINGS] ${where}.evidence 只允许真实证据卡 evidence/<card>.md（拒绝 ${rawRef}）`)
            }
            const abs = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}${ref}`, { createDir: false })
            if (!existsSync(abs)) throw new Error(`[RT_FINDINGS_EVIDENCE_MISSING] ${where} 的支撑证据 ${ref} 不存在`)
            if (item.gap === 'supported') {
              const cardText = readSafeExistingText(cwd, `${bundleRelPrefix}${ref}`)
              if (isGapCardText(cardText)) {
                throw new Error(`[RT_FINDINGS_GAP_CARD_AS_SUPPORTED] ${id} 判 gap: supported 但引用了缺口卡 ${ref}`)
              }
            }
            if (!evidence.includes(ref)) evidence.push(ref)
          }
          if (item.gap === 'supported' && evidence.length === 0) {
            throw new Error(`[RT_FINDINGS_SUPPORTED_NO_EVIDENCE] ${id} 判 gap: supported 但没有任何支撑证据（supported 必须有 ≥1 条 evidence 指针）`)
          }
          const lenses = lensIdListOf(item.lenses, 'lenses', where)
          const lensGaps = lensIdListOf(item.lens_gaps, 'lens_gaps', where)
          const overlap = lenses.filter(lens => lensGaps.includes(lens))
          if (overlap.length > 0) {
            throw new Error(`[RT_FINDINGS_LENS_OVERLAP] ${where} 的 lenses 与 lens_gaps 重叠：${overlap.join(', ')}`)
          }
          if (topicLenses.size > 0) {
            for (const lens of lensGaps) {
              if (!topicLenses.has(lens)) {
                throw new Error(`[RT_FINDINGS_UNKNOWN_LENS_GAP] ${where}.lens_gaps「${lens}」不在 topics.md 的 lenses 集合`)
              }
            }
          }
          gaps[item.gap as keyof typeof gaps] += 1
          blocks.push([
            `## ${id}: ${title}`,
            '',
            `- 支撑证据: ${evidence.length > 0 ? evidence.join(', ') : '无'}`,
            `- lenses: ${lenses.length > 0 ? `[${lenses.join(', ')}]` : '无'}`,
            `- lens_gaps: ${lensGaps.length > 0 ? lensGaps.join(', ') : '无'}`,
            `- gap: ${item.gap}`,
          ].join('\n'))
          const note = item.note === undefined ? '' : singleLineText(item.note)
          if (note !== '') blocks[blocks.length - 1] = `${blocks[blocks.length - 1] ?? ''}\n- 备注: ${note}`
        }
        const rendered = `# Findings — ${bundleLabel}\n\n${blocks.join('\n\n')}\n`
        const problems = validateFindingsDocument(rendered)
        if (problems.length > 0) {
          throw new Error(`[RT_FINDINGS_SCHEMA_FAILED] 生成的 findings.md 未通过既有校验：${problems.join('；')}`)
        }
        writeWorkspaceFileAtomic(cwd, findingsRel, rendered, { createDir: false })
        logHostTool(ctx, 'research-tools', 'info', `event=findings_commit_index_ok bundle=${bundleLabel} findings=${args.findings.length}`)
        return Promise.resolve({ bundle: bundleLabel, path: findingsRel, findings: args.findings.length, gaps })
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=findings_commit_index_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Commit findings index', kind: 'other' }),
  }))
}

const LEAD_SOURCE_TIERS: ReadonlySet<string> = new Set(['primary', 'secondary', 'tertiary', 'weak'])

function extractCoverageSection(existingText: string | null): string | null {
  if (existingText === null || existingText === '') return null
  const normalized = existingText.replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const fences = scanMarkdownFences(normalized)
  const start = lines.findIndex((line, idx) => (
    fences[idx]?.inFence !== true
    && fences[idx]?.isFenceBoundary !== true
    && /^##\s+覆盖记录(?:\s|$|[：:（(—–-])/.test(line)
  ))
  if (start === -1) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (fences[i]?.inFence === true || fences[i]?.isFenceBoundary === true) continue
    if (/^##\s+/.test(lines[i] ?? '')) {
      end = i
      break
    }
  }
  return lines.slice(start, end).join('\n').trimEnd()
}

function formatLeadSourceItem(source: { readonly url: string; readonly grade: string; readonly source_tier?: string }): string {
  const tier = source.source_tier?.trim() ?? ''
  return tier === ''
    ? `${source.url.trim()}（${source.grade}）`
    : `${source.url.trim()}（${source.grade}/${tier}）`
}

/** 注册 Scout 专属 `leads_commit_index` 工具。 */
export function registerLeadsIndexTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'leads_commit_index',
    description: '由 Scout 调用：提交 leads 方向索引并原子写入 leads.md。每条含 direction、status（建议挖深|已排除）、支持来源（url + A–D grade + 可选 source_tier）、关键线索、建议 owner 与可选 retriever/topic/exclusion_reason；建议挖深来源必须已在本会话成功 web_fetch（http/https）或位于目标 bundle 内且已 read（file://），topic 须在 topics.md 中，并保留已有 `## 覆盖记录` 尾节（或由 coverage_note 更新）。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
      coverage_note: { type: 'string', description: '可选：写入或更新 `## 覆盖记录` 尾节正文；省略时保留既有 leads.md 的 `## 覆盖记录` 节' },
      leads: {
        type: 'array',
        required: true,
        description: 'lead 方向单元（非空）：每个方向一条；建议挖深须有已取证支持来源/关键线索/建议 owner',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            direction: { type: 'string', required: true },
            status: { type: 'string', required: true, enum: ['建议挖深', '已排除'] },
            exclusion_reason: { type: 'string', description: 'status=已排除 时必填' },
            sources: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  url: { type: 'string', required: true },
                  grade: { type: 'string', required: true, enum: ['A', 'B', 'C', 'D'] },
                  source_tier: { type: 'string', enum: ['primary', 'secondary', 'tertiary', 'weak'], description: '可选：信源分层' },
                },
              },
            },
            retriever: { type: 'string' },
            clue: { type: 'string' },
            owner: { type: 'string' },
            topic: { type: 'string' },
          },
        },
      },
    },
    output: {
      schema: LEADS_INDEX_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已提交 ${value.path}（leads=${value.leads}, 建议挖深=${value.dig}, 已排除=${value.excluded}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    async execute(args, exec): Promise<LeadsIndexOutcome> {
      try {
        const { cwd, journal } = await readAuthorizedToolSession(ctx, exec, {
          allowedPresets: new Set(['scout']),
          codePrefix: 'RT',
          toolName: 'leads_commit_index',
          unauthorizedMessage: '[RT_UNAUTHORIZED_PRESET] leads_commit_index 只允许 Scout 会话调用',
          missingCwdMessage: '[RT_MISSING_CWD] leads_commit_index 需要带有效 cwd 的 Scout 会话',
        })
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')
        const leadsRel = `${bundleRelPrefix}leads.md`
        if (args.leads.length === 0) {
          throw new Error('[RT_INVALID_LEADS] leads 必须是非空数组（每个方向一条）')
        }
        const topicsText = readSafeExistingText(cwd, `${bundleRelPrefix}topics.md`)
        const topicIds = topicsText === null ? new Set<string>() : new Set(parseTopicsReport(topicsText).topics.keys())
        const existingLeadsText = readSafeExistingText(cwd, leadsRel)

        let dig = 0
        let excluded = 0
        const blocks: string[] = []
        for (const [i, item] of args.leads.entries()) {
          const where = `leads[${i}]`
          const status: string = item.status
          const direction = singleLineText(item.direction)
          if (direction === '') throw new Error(`[RT_INVALID_LEADS] ${where}.direction 必须是非空一句话假设`)
          if (status !== '建议挖深' && status !== '已排除') {
            throw new Error(`[RT_INVALID_LEADS] ${where}.status 只允许「建议挖深」或「已排除」（实际 ${JSON.stringify(status)}）`)
          }
          const sources = item.sources ?? []
          for (const source of sources) {
            if (/[\r\n\0]/.test(source.url)) {
              throw new Error(`[RT_INVALID_LEADS] ${where}.sources.url 不得包含换行或空字节`)
            }
            const rawUrl = source.url.trim()
            if (!isHttpUrl(rawUrl) && !/^file:\/\//i.test(rawUrl)) {
              throw new Error(`[RT_INVALID_LEADS] ${where}.sources 含非 http(s)/file:// URL：${source.url}`)
            }
            if (!/^[ABCD]$/.test(source.grade)) throw new Error(`[RT_INVALID_LEADS] ${where}.sources 的 grade 只允许 A–D`)
            if (source.source_tier !== undefined && !LEAD_SOURCE_TIERS.has(source.source_tier)) {
              throw new Error(`[RT_INVALID_LEADS] ${where}.sources 的 source_tier 非法：${source.source_tier}`)
            }
          }
          if (item.topic !== undefined && /[\r\n\0]/.test(item.topic)) {
            throw new Error(`[RT_INVALID_LEADS] ${where}.topic 不得包含换行或空字节`)
          }
          const rawTopic = item.topic?.trim() ?? ''
          if (rawTopic !== '') {
            const referencedTopics = [...rawTopic.matchAll(/T\d+/g)].map(match => match[0])
            if (referencedTopics.length === 0) {
              throw new Error(`[RT_INVALID_LEADS] ${where}.topic 须含合法 T<n> 编号（实际 ${JSON.stringify(rawTopic)}）`)
            }
            if (topicIds.size > 0) {
              const unknownTopics = referencedTopics.filter(tid => !topicIds.has(tid))
              if (unknownTopics.length > 0) {
                throw new Error(`[RT_LEADS_UNKNOWN_TOPIC] ${where}.topic 引用了 topics.md 中不存在的 topic：${unknownTopics.join(', ')}`)
              }
            }
          }
          const fields: string[] = []
          if (status === '已排除') {
            const reason = singleLineText(item.exclusion_reason ?? '')
            if (reason === '') throw new Error(`[RT_INVALID_LEADS] ${where} status=已排除 时 exclusion_reason 必填`)
            excluded += 1
            fields.push(`- 状态: 已排除（${reason}）`)
          } else {
            dig += 1
            fields.push('- 状态: 建议挖深')
            if (sources.length === 0) throw new Error(`[RT_INVALID_LEADS] ${where} status=建议挖深 时 sources 至少一条（url + A–D grade）`)
            const clue = singleLineText(item.clue ?? '')
            if (clue === '') throw new Error(`[RT_INVALID_LEADS] ${where} status=建议挖深 时 clue 必填`)
            const owner = singleLineText(item.owner ?? '')
            if (owner === '') throw new Error(`[RT_INVALID_LEADS] ${where} status=建议挖深 时 owner 必填`)
            for (const source of sources) {
              try {
                verifySourceProvenanceInSession({
                  cwd,
                  bundleAbs,
                  sourceUrl: source.url,
                  journal,
                  codePrefix: 'RT',
                })
              } catch (err) {
                const msg = err instanceof Error ? err.message : String(err)
                if (msg.includes('[RT_UNFETCHED_SOURCE_URL]')) {
                  throw new Error(
                    `${msg}；若该线索来自工作区 bundle 内已 read 的本地文件，请将 sources[].url 改为 file://${bundleRelPrefix}<bundle内相对路径>，并把未抓取的快照 URL 记在 clue 中`,
                  )
                }
                throw err
              }
            }
            fields.push(`- 支持来源: ${sources.map(formatLeadSourceItem).join('，')}`)
            const retriever = singleLineText(item.retriever ?? '')
            if (retriever !== '') fields.push(`- 检索器: ${retriever}`)
            fields.push(`- 关键线索: ${clue}`)
            fields.push(`- 建议 owner: ${owner}${rawTopic === '' ? '' : `（对应 topic: ${rawTopic}）`}`)
          }
          if (status === '已排除') {
            if (sources.length > 0) fields.push(`- 支持来源: ${sources.map(formatLeadSourceItem).join('，')}`)
            const retriever = singleLineText(item.retriever ?? '')
            if (retriever !== '') fields.push(`- 检索器: ${retriever}`)
            const clue = singleLineText(item.clue ?? '')
            if (clue !== '') fields.push(`- 关键线索: ${clue}`)
            const owner = singleLineText(item.owner ?? '')
            if (owner !== '') fields.push(`- 建议 owner: ${owner}`)
          }
          blocks.push([`## 方向: ${direction}`, '', ...fields].join('\n'))
        }
        const coverageNote = args.coverage_note?.trim() ?? ''
        const coverageTail = coverageNote !== ''
          ? `## 覆盖记录\n\n${coverageNote}`
          : extractCoverageSection(existingLeadsText)
        const bodyParts = [`# Leads — ${bundleLabel}`, ...blocks]
        if (coverageTail !== null && coverageTail !== '') bodyParts.push(coverageTail)
        const rendered = `${bodyParts.join('\n\n')}\n`
        const problems = validateLeadsDocument(rendered)
        if (problems.length > 0) {
          throw new Error(`[RT_LEADS_SCHEMA_FAILED] 生成的 leads.md 未通过既有校验：${problems.join('；')}`)
        }
        writeWorkspaceFileAtomic(cwd, leadsRel, rendered, { createDir: false })
        logHostTool(ctx, 'research-tools', 'info', `event=leads_commit_index_ok bundle=${bundleLabel} leads=${args.leads.length}`)
        return { bundle: bundleLabel, path: leadsRel, leads: args.leads.length, dig, excluded }
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=leads_commit_index_error reason=${formatToolErrorReason(error)}`)
        throw error instanceof Error ? error : new Error(String(error))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Commit leads index', kind: 'other' }),
  }))
}
