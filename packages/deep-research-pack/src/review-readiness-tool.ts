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
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { basename, join, sep } from 'node:path'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import { resolveAssemblyCaller } from './host/assembly-preset.ts'
import { safeWorkspaceFilePath, writeWorkspaceFileAtomic } from './method-library-io.ts'
import { parseReadinessDeclaration, verdictAnalysisOf, type ReadinessCounts } from './lib/review/review-readiness.ts'
import { decodeClaims } from './lib/run/claims-verdicts.ts'
import { parseStrictJson } from './lib/shared/json-strict.ts'

/** Cordis 插件名。 */
export const name = 'review-readiness-tool'

/** Top-level inject 仅声明 tools 服务。 */
export const inject = ['tools'] as const

const MAX_REVIEW_ROUND = 999_999
const DRT_SEGMENT_RE = /^drt_[A-Za-z0-9._-]+$/

interface ReadinessSubmitOutcome {
  readonly bundle: string
  readonly version: 3
  readonly readiness: 'PASS' | 'FAIL'
  readonly conditional: boolean
  readonly round: number
  readonly at: string
  readonly counts: ReadinessCounts
  readonly finalSha256?: string
  readonly finalRef?: number
}

function logReadinessTool(ctx: Context, level: 'info' | 'warn', message: string): void {
  const rawLogger: unknown = Reflect.get(ctx, 'logger')
  if (typeof rawLogger !== 'object' || rawLogger === null) return
  const line = `[deep-research:review-readiness] ${message}`
  const method: unknown = Reflect.get(rawLogger, level)
  if (typeof method === 'function') Reflect.apply(method, rawLogger, [line])
}

function requireCriticSession(
  ctx: Context,
  exec: ToolRunContext,
): { readonly cwd: string } {
  const session = exec.agent?.session
  const caller = session === undefined ? undefined : resolveAssemblyCaller(ctx, exec)
  if (session === undefined || caller?.preset !== 'critic') {
    throw new Error('[RR_UNAUTHORIZED_PRESET] review_submit_readiness 只允许 Critic 预设会话调用')
  }
  const cwd = session.header.cwd
  if (typeof cwd !== 'string' || cwd.trim() === '') {
    throw new Error('[RR_MISSING_CWD] review_submit_readiness 需要带有效 cwd 的会话')
  }
  return { cwd }
}

/**
 * 解析目标 bundle 相对工作区路径（或空串表示 cwd 本身即 `drt_<slug>`）：
 * 显式传入 `bundle` 时要求路径段包含合法 `drt_<slug>` 且无穿越/越界；
 * 省略时若 `cwd` 本身是 `drt_*` 则直用，否则扫描 `cwd` 下唯一顶层 `drt_*` 目录（零个或多个均 fail-closed）。
 */
function resolveBundleTarget(cwd: string, rawBundle: string | undefined): {
  readonly bundleRelPrefix: string
  readonly bundleLabel: string
  readonly bundleAbs: string
} {
  const baseReal = realpathSync(cwd)
  const validateDirContained = (absDir: string, label: string): void => {
    let st
    try {
      st = lstatSync(absDir)
    } catch {
      throw new Error(`[RR_BUNDLE_NOT_FOUND] 找不到研究 bundle 目录：${label}`)
    }
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new Error(`[RR_INVALID_BUNDLE] bundle 路径必须是普通目录（禁止 symlink）：${label}`)
    }
    const realDir = realpathSync(absDir)
    if (realDir !== baseReal && !realDir.startsWith(`${baseReal}${sep}`)) {
      throw new Error(`[RR_BUNDLE_ESCAPE] bundle 目录解析到工作区外，拒绝写入：${label}`)
    }
  }

  const trimmed = rawBundle?.trim().replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
  if (trimmed !== undefined && trimmed !== '') {
    if (trimmed.startsWith('/') || /^[A-Za-z]:/.test(trimmed) || trimmed.includes('\0')) {
      throw new Error(`[RR_INVALID_BUNDLE] bundle 必须是相对工作区路径（例如 drt_<slug>）：${trimmed}`)
    }
    const segments = trimmed.split('/')
    if (segments.some(seg => seg === '' || seg === '.' || seg === '..')) {
      throw new Error(`[RR_INVALID_BUNDLE] bundle 路径含非法段：${trimmed}`)
    }
    const lastSeg = segments.at(-1) ?? ''
    if (!DRT_SEGMENT_RE.test(lastSeg)) {
      throw new Error(`[RR_INVALID_BUNDLE] bundle 目录名必须以 drt_ 开头：${trimmed}`)
    }
    // 若 cwd 本身正是同名 bundle 目录，允许传入该目录名以兼容模型习惯。
    if (segments.length === 1 && basename(baseReal) === lastSeg && !existsSync(join(cwd, trimmed))) {
      return { bundleRelPrefix: '', bundleLabel: lastSeg, bundleAbs: cwd }
    }
    const bundleAbs = join(cwd, trimmed)
    validateDirContained(bundleAbs, trimmed)
    return { bundleRelPrefix: `${trimmed}/`, bundleLabel: trimmed, bundleAbs }
  }

  const cwdName = basename(baseReal)
  if (DRT_SEGMENT_RE.test(cwdName)) {
    return { bundleRelPrefix: '', bundleLabel: cwdName, bundleAbs: cwd }
  }
  const drtDirs = readdirSync(cwd, { withFileTypes: true })
    .filter(ent => ent.isDirectory() && !ent.isSymbolicLink() && DRT_SEGMENT_RE.test(ent.name))
    .map(ent => ent.name)
    .sort()
  if (drtDirs.length === 1 && drtDirs[0] !== undefined) {
    const only = drtDirs[0]
    const bundleAbs = join(cwd, only)
    validateDirContained(bundleAbs, only)
    return { bundleRelPrefix: `${only}/`, bundleLabel: only, bundleAbs }
  }
  if (drtDirs.length === 0) {
    throw new Error('[RR_BUNDLE_NOT_FOUND] 工作区根未找到 drt_<slug> 目录，请显式传入 bundle 参数')
  }
  throw new Error(`[RR_BUNDLE_AMBIGUOUS] 工作区存在多个 drt_* 目录（${drtDirs.join(', ')}），请显式传入 bundle 参数`)
}

function validateSafeInt(value: unknown, field: string, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`[RR_INVALID_ARGS] ${field} 必须是 ${min}–${max} 的安全整数`)
  }
  return value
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

function ensureSafeReviewDir(cwd: string, bundleAbs: string): void {
  const reviewDir = join(bundleAbs, 'review')
  if (existsSync(reviewDir)) {
    const st = lstatSync(reviewDir)
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new Error('[RR_INVALID_REVIEW_DIR] review/ 必须是普通目录（禁止 symlink 或文件占位）')
    }
    const baseReal = realpathSync(cwd)
    const dirReal = realpathSync(reviewDir)
    if (dirReal !== baseReal && !dirReal.startsWith(`${baseReal}${sep}`)) {
      throw new Error('[RR_INVALID_REVIEW_DIR] review/ 解析到工作区外，拒绝写入')
    }
    return
  }
  mkdirSync(reviewDir, { recursive: true })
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
        const { bundleRelPrefix, bundleLabel, bundleAbs } = resolveBundleTarget(cwd, args.bundle)

        const round = validateSafeInt(args.round, 'round', 1, MAX_REVIEW_ROUND)
        const counts: ReadinessCounts = {
          critical: validateSafeInt(args.counts.critical, 'counts.critical', 0, MAX_REVIEW_ROUND),
          major: validateSafeInt(args.counts.major, 'counts.major', 0, MAX_REVIEW_ROUND),
          minor: validateSafeInt(args.counts.minor, 'counts.minor', 0, MAX_REVIEW_ROUND),
          unverified: validateSafeInt(args.counts.unverified, 'counts.unverified', 0, MAX_REVIEW_ROUND),
          rechecked_urls: validateSafeInt(args.counts.rechecked_urls, 'counts.rechecked_urls', 0, MAX_REVIEW_ROUND),
        }
        const conditional = args.conditional === true
        if (args.readiness === 'PASS' && (counts.critical !== 0 || counts.unverified !== 0)) {
          throw new Error(
            `[RR_INVALID_COUNTS] readiness=PASS 要求 counts.critical=0 且 counts.unverified=0（当前 critical=${counts.critical}, unverified=${counts.unverified}）`,
          )
        }

        // 1. 校验 review.md 存在、非空且判定行不与本次提交矛盾
        const reviewPath = safeWorkspaceFilePath(cwd, `${bundleRelPrefix}review.md`, { createDir: false })
        if (!existsSync(reviewPath)) {
          throw new Error(`[RR_MISSING_REVIEW] 必须先写出非空的 ${bundleLabel}/review.md 再调用 review_submit_readiness`)
        }
        const reviewText = readFileSync(reviewPath, 'utf8')
        if (reviewText.trim() === '') {
          throw new Error(`[RR_MISSING_REVIEW] ${bundleLabel}/review.md 为空，拒绝提交 readiness.json`)
        }
        const analysis = verdictAnalysisOf(reviewText)
        if (analysis.ambiguous) {
          throw new Error('[RR_REVIEW_AMBIGUOUS] review.md 存在互斥的裸写判定行，请保留唯一终局判定行后再提交')
        }
        if (analysis.value !== null && analysis.value !== args.readiness) {
          throw new Error(`[RR_REVIEW_MISMATCH] review.md 终局判定为 ${analysis.value}，与提交参数 ${args.readiness} 不一致——请先统一 review.md`)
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
          readonly finalRef?: number
        } = {
          version: 3,
          readiness: args.readiness,
          conditional,
          round,
          at,
          counts,
          ...(finalSha256 === undefined ? {} : { finalSha256 }),
          ...(finalRef === undefined ? {} : { finalRef }),
        }
        const serialized = `${JSON.stringify(payload, null, 2)}\n`
        const selfCheck = parseReadinessDeclaration(serialized)
        if (!selfCheck.ok) {
          throw new Error(`[RR_SELF_CHECK_FAILED] 生成的 v3 readiness.json 未通过自检：${selfCheck.detail}`)
        }

        ensureSafeReviewDir(cwd, bundleAbs)
        writeWorkspaceFileAtomic(cwd, `${bundleRelPrefix}review/readiness.json`, serialized, { createDir: false })

        logReadinessTool(
          ctx,
          'info',
          `event=tool_ok bundle=${bundleLabel} readiness=${args.readiness} round=${round} sha=${finalSha256?.slice(0, 12) ?? 'none'}`,
        )
        return Promise.resolve({
          bundle: bundleLabel,
          ...payload,
        })
      } catch (error) {
        const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
        logReadinessTool(ctx, 'warn', `event=tool_error reason=${reason}`)
        return Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
    },
    presentCall: () => ({ card: 'generic', title: 'Submit review readiness', kind: 'other' }),
  }))
}
