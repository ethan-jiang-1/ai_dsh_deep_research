/**
 * Host 工具：`bundle_freeze_delivery`（原子冻结 `final/vN.md`、修正首段指针写 `readable-vN.md` 及可选 `brief-vN.json`）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { ensureSafeBundleSubdir, resolveBundleTarget, validateSafeInt } from '../bundle-target.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from '../../method-library-io.ts'
import { commitFrozenFiles, logHostTool, type FreezeTransactionFile } from '../tool-tx.ts'
import { readerGateCandidateProblemsOf } from '../reader-gate-core.ts'
import type { ClaimCoverageIo } from '../claim-coverage.ts'
import { evaluateDeliveryPrereqs, type DeliveryPrereqCode } from '../delivery-prereq.ts'
import { parseBriefDocument } from '../../lib/run/brief-schema.ts'
import { finalVersionOf } from '../../lib/run/run-delivery.ts'
import { formatToolErrorReason, readSafeExistingText, readSafeExistingUtf8, requireTopLevelLeadSession, type DefineToolFn } from './shared.ts'

const CANONICAL_HEADER_POINTER_RE = /(对应\s*canonical\s*[:：]\s*|(?<![\w-])canonical\s*[:：]\s*)final\.md\b/i

interface PresentFileSpec {
  path: string
  description: string
}

interface FreezeDeliveryOutcome {
  readonly bundle: string
  readonly version: number
  readonly freezeCallId: string
  readonly finalSha256: string
  readonly readableSha256?: string
  frozenFiles: string[]
  presentFiles: PresentFileSpec[]
}

const FREEZE_ERROR_TAG: Readonly<Record<DeliveryPrereqCode, string>> = {
  missing_question: 'RT_MISSING_QUESTION',
  missing_hitl2: 'RT_MISSING_HITL2',
  missing_review: 'RT_MISSING_REVIEW',
  readiness_unmet: 'RT_READINESS_UNMET',
  invalid_claims: 'RT_INVALID_CLAIMS',
  claim_verdicts_unmet: 'RT_CLAIM_VERDICTS_UNMET',
}

const FREEZE_DELIVERY_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    version: { type: 'number', required: true },
    freezeCallId: { type: 'string', required: true },
    finalSha256: { type: 'string', required: true },
    readableSha256: { type: 'string' },
    frozenFiles: { type: 'array', required: true, items: { type: 'string' } },
    presentFiles: {
      type: 'array',
      required: true,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          path: { type: 'string', required: true },
          description: { type: 'string', required: true },
        },
      },
    },
  },
} as const

function relWithinCwd(cwd: string, absPath: string): string {
  const rel = relative(cwd, absPath).replaceAll('\\', '/')
  if (rel === '' || rel === '..' || rel.startsWith('../') || isAbsolute(rel)) {
    throw new Error(`${absPath} 解析到工作区外，拒绝读写`)
  }
  return rel
}

function assertParentSegmentsNoSymlink(cwd: string, rel: string): void {
  let cursor = cwd
  for (const seg of rel.split('/').slice(0, -1)) {
    if (seg === '' || seg === '.') continue
    cursor = join(cursor, seg)
    try {
      if (lstatSync(cursor).isSymbolicLink()) {
        throw new Error(`${rel} 父目录含 symlink，拒绝读写`)
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') break
      throw err
    }
  }
}

function safeClaimCoverageIo(cwd: string): ClaimCoverageIo {
  return {
    existsSync(absPath: string): boolean {
      const rel = relWithinCwd(cwd, absPath)
      assertParentSegmentsNoSymlink(cwd, rel)
      let st
      try {
        st = lstatSync(absPath)
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          safeWorkspaceFilePath(cwd, rel, { createDir: false })
          return false
        }
        throw err
      }
      if (st.isSymbolicLink()) {
        throw new Error(`${rel} 是 symlink，拒绝读写（工作区文件必须是普通文件）`)
      }
      if (st.isDirectory()) {
        const base = realpathSync(cwd)
        const real = realpathSync(absPath)
        if (real !== base && !real.startsWith(`${base}${sep}`)) {
          throw new Error(`${rel} 解析到工作区外，拒绝读写`)
        }
        return true
      }
      if (st.isFile()) {
        safeWorkspaceFilePath(cwd, rel, { createDir: false })
        return true
      }
      throw new Error(`${rel} 不是普通文件，拒绝读写`)
    },
    readTextSync(absPath: string): string | null {
      const rel = relWithinCwd(cwd, absPath)
      assertParentSegmentsNoSymlink(cwd, rel)
      const safe = safeWorkspaceFilePath(cwd, rel, { createDir: false })
      if (!existsSync(safe)) return null
      return readFileSync(safe, 'utf8')
    },
  }
}

function normalizeReadableCanonicalPointer(text: string, version: number): string {
  return text.replace(CANONICAL_HEADER_POINTER_RE, `$1final/v${version}.md`)
}

/** 注册 Lead 专属 `bundle_freeze_delivery` 工具。 */
export function registerFreezeTool(ctx: Context, defineTool: DefineToolFn): void {
  ctx.tools.register(defineTool({
    name: 'bundle_freeze_delivery',
    description: '由顶层 Lead 在用户 HITL2 定稿并回写 question.md §Decisions 后调用：核验交付前置（含 v3 内容哈希绑定与门 C），原子冻结复制 final/vN.md、自动修正首段指针写 final/readable-vN.md 及可选 final/brief-vN.json，返回读者版首位的 presentFiles。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
      version: { type: 'number', description: '可选目标版本号 N（正整数）；省略时自动取现有最高 final/v*.md + 1（无则 1）' },
    },
    output: {
      schema: FREEZE_DELIVERY_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已冻结 ${value.bundle} v${value.version}（sha256=${value.finalSha256.slice(0, 12)}…，files=${value.frozenFiles.join(', ')}）`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<FreezeDeliveryOutcome> {
      try {
        const { cwd } = requireTopLevelLeadSession(ctx, exec, 'bundle_freeze_delivery')
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RT')

        const finalDirAbs = ensureSafeBundleSubdir(cwd, bundleAbs, 'final', 'RT_INVALID_FINAL_DIR', false)
        const existingVersions = existsSync(finalDirAbs)
          ? readdirSync(finalDirAbs)
            .map(entryName => finalVersionOf(entryName))
            .filter((v): v is number => v !== null)
          : []
        const version = args.version === undefined
          ? (existingVersions.length > 0 ? Math.max(...existingVersions) + 1 : 1)
          : validateSafeInt(args.version, 'version', 1, 999, 'RT')

        const targetFinalRel = `${bundleRelPrefix}final/v${version}.md`
        const targetReadableRel = `${bundleRelPrefix}final/readable-v${version}.md`
        const targetBriefRel = `${bundleRelPrefix}final/brief-v${version}.json`
        for (const rel of [targetFinalRel, targetReadableRel, targetBriefRel]) {
          if (existsSync(safeWorkspaceFilePath(cwd, rel, { createDir: false }))) {
            throw new Error(`[RT_VERSION_EXISTS] ${rel} 已存在，禁止覆写已冻结的不可变交付版本 v${version}`)
          }
        }

        const qText = readSafeExistingText(cwd, `${bundleRelPrefix}question.md`)
        if (qText === null || qText.trim() === '') {
          throw new Error(`[RT_MISSING_QUESTION] 缺少非空 ${bundleLabel}/question.md`)
        }

        const finalPath = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}final.md`, { createDir: false })
        if (!existsSync(finalPath)) {
          throw new Error(`[RT_MISSING_FINAL] 缺少工作稿 ${bundleLabel}/final.md`)
        }
        const finalBytes = readFileSync(finalPath)
        const finalText = finalBytes.toString('utf8')
        if (!Buffer.from(finalText, 'utf8').equals(finalBytes)) {
          throw new Error(`[RT_INVALID_ENCODING] ${bundleLabel}/final.md 不是合法 UTF-8；拒绝把字节哈希与字符串重编码混用后冻结`)
        }
        if (finalText.trim() === '') {
          throw new Error(`[RT_MISSING_FINAL] 工作稿 ${bundleLabel}/final.md 为空`)
        }
        const finalSha256 = createHash('sha256').update(finalBytes).digest('hex')

        let normalizedReadable: string | null = null
        const briefText = readSafeExistingUtf8(cwd, `${bundleRelPrefix}final/brief.json`, `${bundleLabel}/final/brief.json`)
        if (briefText !== null) {
          const parsedBrief = parseBriefDocument(briefText.charCodeAt(0) === 0xfeff ? briefText.slice(1) : briefText)
          if (!parsedBrief.ok) {
            throw new Error(`[RT_INVALID_BRIEF] final/brief.json 校验失败：${parsedBrief.error}`)
          }
        }
        const prereq = evaluateDeliveryPrereqs({
          bundleAbs,
          targetVersion: version,
          targetLabel: `final/v${version}.md`,
          qText,
          resolveTargetSha256: () => finalSha256,
          io: safeClaimCoverageIo(cwd),
        })
        const firstProblem = prereq.problems[0]
        if (firstProblem !== undefined) {
          const tag = FREEZE_ERROR_TAG[firstProblem.code]
          const detail = firstProblem.code === 'claim_verdicts_unmet'
            ? `交付前 claim 覆盖未通过（verdict-audit）：${firstProblem.detail}；请先调用 review_record_verdicts 补齐当前轮 verdicts`
            : firstProblem.detail
          throw new Error(`[${tag}] ${detail}`)
        }
        if (!prereq.isQuick) {
          const reviewText = readSafeExistingText(cwd, `${bundleRelPrefix}review.md`) ?? ''
          const readableText = readSafeExistingUtf8(cwd, `${bundleRelPrefix}final/readable.md`, `${bundleLabel}/final/readable.md`)
          if (readableText === null || readableText.trim() === '') {
            throw new Error(`[RT_MISSING_READABLE] 非 quick_factual 交付缺少非空 ${bundleLabel}/final/readable.md`)
          }
          normalizedReadable = normalizeReadableCanonicalPointer(readableText, version)
          const gateC = readerGateCandidateProblemsOf({
            bundleDir: bundleAbs,
            version,
            readableText: normalizedReadable,
            canonicalText: finalText,
            briefText,
            reviewText,
          })
          if (gateC.problems.length > 0) {
            throw new Error(`[RT_READABLE_GATE_FAILED] 读者版未通过门 C 校验：${gateC.problems.join('；')}`)
          }
        }

        ensureSafeBundleSubdir(cwd, bundleAbs, 'final', 'RT_INVALID_FINAL_DIR', true)
        const frozenFiles: string[] = []
        const presentFiles: PresentFileSpec[] = []
        const freezeFiles: FreezeTransactionFile[] = []
        const freezeNonce = randomUUID()
        const tempRelFor = (targetRel: string): string =>
          `${dirname(targetRel)}/.${basename(targetRel)}.freeze-${freezeNonce}.tmp`

        if (normalizedReadable !== null) {
          frozenFiles.push(targetReadableRel)
          presentFiles.push({ path: targetReadableRel, description: '读者版（先读）' })
          freezeFiles.push({
            targetRel: targetReadableRel,
            tempRel: tempRelFor(targetReadableRel),
            content: normalizedReadable,
          })
        }

        frozenFiles.push(targetFinalRel)
        presentFiles.push({
          path: targetFinalRel,
          description: prereq.isQuick ? '快答终稿（canonical）' : '审计源（canonical）',
        })
        freezeFiles.push({ targetRel: targetFinalRel, tempRel: tempRelFor(targetFinalRel), content: finalText })

        if (briefText !== null) {
          frozenFiles.push(targetBriefRel)
          presentFiles.push({ path: targetBriefRel, description: '视觉简报与 16:9 演示（可选）' })
          freezeFiles.push({ targetRel: targetBriefRel, tempRel: tempRelFor(targetBriefRel), content: briefText })
        }

        const freezeCallId = typeof exec.callId === 'string' || typeof exec.callId === 'number'
          ? String(exec.callId).trim()
          : ''
        if (freezeCallId === '') {
          throw new Error('[RT_MISSING_CALL_ID] bundle_freeze_delivery 需要非空工具 callId 才能绑定冻结回执')
        }
        const absOf = (rel: string): string => safeWorkspaceFilePath(cwd, rel, { createDir: false })
        commitFrozenFiles(freezeFiles, {
          writeTemp: (rel, content) => { writeWorkspaceFileAtomic(cwd, rel, content, { createDir: false }) },
          rename: (from, to) => { renameSync(absOf(from), absOf(to)) },
          remove: (rel) => { rmSync(absOf(rel), { force: true }) },
        })

        const readableSha256 = normalizedReadable === null
          ? undefined
          : createHash('sha256').update(Buffer.from(normalizedReadable, 'utf8')).digest('hex')
        logHostTool(ctx, 'research-tools', 'info', `event=freeze_delivery_ok bundle=${bundleLabel} version=${version} callId=${freezeCallId} files=${frozenFiles.length}`)
        return Promise.resolve({
          bundle: bundleLabel,
          version,
          freezeCallId,
          finalSha256,
          ...(readableSha256 === undefined ? {} : { readableSha256 }),
          frozenFiles,
          presentFiles,
        })
      } catch (error) {
        logHostTool(ctx, 'research-tools', 'warn', `event=freeze_delivery_error reason=${formatToolErrorReason(error)}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Freeze delivery copies', kind: 'other' }),
  }))
}
