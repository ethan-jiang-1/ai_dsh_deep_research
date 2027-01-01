/**
 * Host 半：Critic 专属终局声明窄工具 `review_submit_readiness`（M1.1 路径 β）。
 *
 * 仅挂载于 `presets/critic.patch.yml`（绝不进根 `cordis.patch.yml`，防 BUG-860 跨预设泄漏）。
 * 写盘前完成全套硬校验（零脏盘）：
 *   1. 调用方 preset 必须为 `critic`（经 `resolveAssemblyCaller` 唯一身份解析链）；
 *   2. 定位唯一合法 `drt_<slug>` bundle，全路径过 `safeWorkspaceFilePath` 拒越界 / symlink / hardlink；
 *   3. `review.md` 必须存在且非空，且其终局判定不得与 `args.readiness` 矛盾或自身互斥；
 *   4. `PASS` 要求 `counts.critical === 0 && counts.unverified === 0` 且 `final.md` 存在非空；
 *   5. 由 Host 计算 `final.md` 原始字节 SHA-256、读取可选 `review/claims.json` `finalRef`、填 UTC `at`，
 *      通过 `parseReadinessDeclaration` 自检后经 `writeWorkspaceFileAtomic` 原子落盘 v3 `review/readiness.json`。
 */
import type { Context } from '@deepseek-ai/cordis'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { ensureSafeBundleSubdir, resolveBundleTarget, validateSafeInt } from './host/bundle-target.ts'
import { claimCoverageProblemsForBundle, NODE_CLAIM_COVERAGE_IO } from './host/claim-coverage.ts'
import { logHostTool, requireAuthorizedToolCaller } from './host/tool-tx.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from './method-library-io.ts'
import { parseReadinessDeclaration, verdictAnalysisOf, type ReadinessCounts } from './lib/review/review-readiness.ts'
import { reviewContractIssues } from './host/review-contract.ts'
import { decodeClaims } from './lib/run/claims-verdicts.ts'
import { parseStrictJson } from './lib/shared/json-strict.ts'

/** Cordis 插件名。 */
export const name = 'review-readiness-tool'

/** Top-level inject 仅声明 tools 服务。 */
export const inject = ['tools'] as const

const MAX_REVIEW_ROUND = 999_999
const CRITIC_PRESETS: ReadonlySet<string> = new Set(['critic'])

interface ReadinessSubmitOutcome {
  readonly bundle: string
  readonly version: 3
  readonly readiness: 'PASS' | 'FAIL'
  readonly conditional: boolean
  readonly round: number
  readonly at: string
  readonly counts: ReadinessCounts
  readonly finalSha256?: string
  readonly reviewSha256: string
  readonly finalRef?: number
}

function requireCriticSession(ctx: Context, exec: ToolRunContext): { readonly cwd: string } {
  const { cwd } = requireAuthorizedToolCaller(ctx, exec, {
    allowedPresets: CRITIC_PRESETS,
    codePrefix: 'RR',
    toolName: 'review_submit_readiness',
    unauthorizedMessage: '[RR_UNAUTHORIZED_PRESET] review_submit_readiness 只允许 Critic 预设会话调用',
    missingCwdMessage: '[RR_MISSING_CWD] review_submit_readiness 需要带有效 cwd 的会话',
  })
  return { cwd }
}

function readOptionalClaimsFinalRef(cwd: string, bundleRelPrefix: string): number | undefined {
  const claimsRel = `${bundleRelPrefix}review/claims.json`
  const claimsPath = safeWorkspaceFilePath(cwd, claimsRel, { createDir: false })
  if (!existsSync(claimsPath)) return undefined
  const rawText = readFileSync(claimsPath, 'utf8')
  const strict = parseStrictJson(rawText)
  if (!strict.ok) return undefined
  const decoded = decodeClaims(strict.value)
  if (!decoded.ok || typeof decoded.value.finalRef !== 'number') return undefined
  return decoded.value.finalRef
}

const READINESS_OUTPUT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    bundle: { type: 'string', required: true },
    version: { type: 'number', required: true },
    readiness: { type: 'string', required: true, enum: ['PASS', 'FAIL'] },
    conditional: { type: 'boolean', required: true },
    round: { type: 'number', required: true },
    at: { type: 'string', required: true },
    counts: {
      type: 'object',
      required: true,
      additionalProperties: false,
      properties: {
        critical: { type: 'number', required: true },
        major: { type: 'number', required: true },
        minor: { type: 'number', required: true },
        unverified: { type: 'number', required: true },
        rechecked_urls: { type: 'number', required: true },
      },
    },
    finalSha256: { type: 'string' },
    reviewSha256: { type: 'string', required: true },
    finalRef: { type: 'number' },
  },
} as const

/**
 * 注册 Critic 专属终局声明写盘工具 `review_submit_readiness`。
 * @param ctx - host context。
 */
export function apply(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'review_submit_readiness',
    description: '由 Critic 在写完 review.md 后调用：校验 review.md 判定一致性、由 Host 计算 final.md 原始字节 SHA-256 与当前 UTC 时间并原子写入 v3 review/readiness.json。禁止用 write/edit/apply_patch 直接写 review/readiness.json，也不要运行 date 命令。',
    parameters: {
      bundle: { type: 'string', description: '目标 bundle 目录相对路径（例如 drt_<slug>）；工作区仅有唯一 drt_* 目录或 cwd 即 bundle 时可省略' },
      readiness: { type: 'string', required: true, enum: ['PASS', 'FAIL'], description: '本轮终局审查结论：PASS（零 CRITICAL 且零 unverified）或 FAIL' },
      conditional: { type: 'boolean', description: '仅在 PASS 附条件时传 true；默认 false' },
      round: { type: 'number', required: true, description: '本次审查轮次（正整数，如 1、2、3）' },
      counts: {
        type: 'object',
        required: true,
        additionalProperties: false,
        description: '本轮审查五项非负整数统计，须与 review.md 清单一致',
        properties: {
          critical: { type: 'number', required: true, description: 'CRITICAL 条数（PASS 时必须为 0）' },
          major: { type: 'number', required: true, description: 'MAJOR 条数' },
          minor: { type: 'number', required: true, description: 'MINOR 条数' },
          unverified: { type: 'number', required: true, description: '仍未回证条数（PASS 时必须为 0）' },
          rechecked_urls: { type: 'number', required: true, description: '本轮独立重核的 URL 数' },
        },
      },
    },
    output: {
      schema: READINESS_OUTPUT_SCHEMA,
      render: (_args, value) => [{
        type: 'text',
        text: `已提交 ${value.bundle}/review/readiness.json (v3, readiness=${value.readiness}, round=${value.round}${value.finalSha256 === undefined ? '' : `, finalSha256=${value.finalSha256.slice(0, 12)}…`})`,
      }],
      presentationMeta: (_args, value) => ({ ...value }),
    },
    execute(args, exec): Promise<ReadinessSubmitOutcome> {
      try {
        const { cwd } = requireCriticSession(ctx, exec)
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle, 'RR')

        const round = validateSafeInt(args.round, 'round', 1, MAX_REVIEW_ROUND, 'RR')
        const counts: ReadinessCounts = {
          critical: validateSafeInt(args.counts.critical, 'counts.critical', 0, MAX_REVIEW_ROUND, 'RR'),
          major: validateSafeInt(args.counts.major, 'counts.major', 0, MAX_REVIEW_ROUND, 'RR'),
          minor: validateSafeInt(args.counts.minor, 'counts.minor', 0, MAX_REVIEW_ROUND, 'RR'),
          unverified: validateSafeInt(args.counts.unverified, 'counts.unverified', 0, MAX_REVIEW_ROUND, 'RR'),
          rechecked_urls: validateSafeInt(args.counts.rechecked_urls, 'counts.rechecked_urls', 0, MAX_REVIEW_ROUND, 'RR'),
        }
        const conditional = args.conditional === true
        if (args.readiness === 'PASS' && (counts.critical !== 0 || counts.unverified !== 0)) {
          throw new Error(
            `[RR_INVALID_COUNTS] readiness=PASS 要求 counts.critical=0 且 counts.unverified=0（当前 critical=${counts.critical}, unverified=${counts.unverified}）`,
          )
        }

        // 1. 校验 review.md 存在、非空且判定行不与本次提交矛盾；计算原始字节 SHA-256（防 BUG-1254 裂脑）
        const reviewPath = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}review.md`, { createDir: false })
        if (!existsSync(reviewPath)) {
          throw new Error(`[RR_MISSING_REVIEW] 必须先写出非空的 ${bundleLabel}/review.md 再调用 review_submit_readiness`)
        }
        const reviewBytes = readFileSync(reviewPath)
        const reviewText = reviewBytes.toString('utf8')
        if (reviewText.trim() === '') {
          throw new Error(`[RR_MISSING_REVIEW] ${bundleLabel}/review.md 为空，拒绝提交 readiness.json`)
        }
        const reviewSha256 = createHash('sha256').update(reviewBytes).digest('hex')
        const analysis = verdictAnalysisOf(reviewText)
        if (analysis.ambiguous) {
          throw new Error('[RR_REVIEW_AMBIGUOUS] review.md 存在互斥的裸写判定行，请保留唯一终局判定行后再提交')
        }
        if (analysis.value === null) {
          throw new Error('[RR_MISSING_VERDICT] review.md 没有可解析的终局判定行（须写 `readiness: PASS` 或 `readiness: FAIL`）；请先补终局判定再提交')
        }
        if (analysis.value !== args.readiness) {
          throw new Error(`[RR_REVIEW_MISMATCH] review.md 终局判定为 ${analysis.value}，与提交参数 ${args.readiness} 不一致——请先统一 review.md`)
        }
        // 与 node-gate 共用同一份审查合同：覆盖表/CRITICAL 解释在 readiness 落盘前就拒，
        // 不再让 Critic 先签发 PASS、再由交付门事后拒绝（BUG F08 的根因）。
        const reviewContract = reviewContractIssues(bundleAbs, { readinessPass: args.readiness === 'PASS' })
        if (reviewContract.length > 0) {
          throw new Error(
            `[RR_REVIEW_CONTRACT] review.md 未满足审查合同：${reviewContract.join('；')}；请补齐 topic × lens 覆盖表与 CRITICAL 解释后再提交`,
          )
        }

        // 2. 校验并计算 final.md 原始字节 SHA-256（PASS 必填；FAIL 若 final.md 在盘且非空也记录）
        const finalPath = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}final.md`, { createDir: false })
        let finalSha256: string | undefined
        if (existsSync(finalPath)) {
          const rawBytes = readFileSync(finalPath)
          if (rawBytes.toString('utf8').trim() !== '') {
            finalSha256 = createHash('sha256').update(rawBytes).digest('hex')
          }
        }
        if (args.readiness === 'PASS' && finalSha256 === undefined) {
          throw new Error(`[RR_MISSING_FINAL] readiness=PASS 要求 ${bundleLabel}/final.md 在盘且非空以绑定内容哈希`)
        }
        if (args.readiness === 'PASS') {
          const questionPath = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}question.md`, { createDir: false })
          const qText = existsSync(questionPath) ? readFileSync(questionPath, 'utf8') : null
          const claimCoverage = claimCoverageProblemsForBundle({
            bundleAbs,
            qText,
            readinessPass: true,
            currentContractHint: true,
            io: NODE_CLAIM_COVERAGE_IO,
          })
          if (claimCoverage.required && claimCoverage.problems.length > 0) {
            const protocolConflict = claimCoverage.problems.find(problem => problem.code === 'protocol-conflict')
            if (protocolConflict !== undefined) {
              throw new Error(`[RR_PROTOCOL_CONFLICT] ${protocolConflict.detail}`)
            }
            throw new Error(
              `[RR_CLAIM_VERDICTS_UNMET] readiness=PASS 前 claim 覆盖未通过（verdict-audit）：${claimCoverage.problems.map(problem => problem.detail).join('；')}；请先由 Lead 调用 review_record_verdicts 补齐当前轮 verdicts`,
            )
          }
        }

        // 3. 可选读取 review/claims.json 的 finalRef
        const finalRef = readOptionalClaimsFinalRef(cwd, bundleRelPrefix)
        const at = new Date().toISOString()

        const payload: {
          readonly version: 3
          readonly readiness: 'PASS' | 'FAIL'
          readonly conditional: boolean
          readonly round: number
          readonly at: string
          readonly counts: ReadinessCounts
          readonly finalSha256?: string
          readonly reviewSha256: string
          readonly finalRef?: number
        } = {
          version: 3,
          readiness: args.readiness,
          conditional,
          round,
          at,
          counts,
          ...(finalSha256 === undefined ? {} : { finalSha256 }),
          reviewSha256,
          ...(finalRef === undefined ? {} : { finalRef }),
        }
        const serialized = `${JSON.stringify(payload, null, 2)}\n`
        const selfCheck = parseReadinessDeclaration(serialized)
        if (!selfCheck.ok) {
          throw new Error(`[RR_SELF_CHECK_FAILED] 生成的 v3 readiness.json 未通过自检：${selfCheck.detail}`)
        }

        ensureSafeBundleSubdir(cwd, bundleAbs, 'review', 'RR_INVALID_REVIEW_DIR', true)
        writeWorkspaceFileAtomic(cwd, `${bundleRelPrefix}review/readiness.json`, serialized, { createDir: false })

        logHostTool(
          ctx,
          'review-readiness',
          'info',
          `event=tool_ok bundle=${bundleLabel} readiness=${args.readiness} round=${round} sha=${finalSha256?.slice(0, 12) ?? 'none'}`,
        )
        return Promise.resolve({
          bundle: bundleLabel,
          ...payload,
        })
      } catch (error) {
        const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
        logHostTool(ctx, 'review-readiness', 'warn', `event=tool_error reason=${reason}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Submit review readiness', kind: 'other' }),
  }))
}
