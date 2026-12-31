/**
 * Host 共享：交付前 claim-verdict 覆盖前置（present / freeze / readiness 共用）。
 *
 * 新契约 run 的 `review/claims.json` 与最新一轮 `review/verdicts-r<N>.json` 是 claim 级
 * 交付判据的唯一事实源；已批准且 Decisions/投影匹配的 `protocol.gates` 的
 * full/claims/none 策略决定要求哪一层。
 * 这里只做文件级覆盖校验，会话身份与原文一致性仍由离线 `verdict-audit` 负责。
 * 协议策略只做 approval status / approval_basis / Decisions+投影/快照的最低证据检查；
 * 不替代 `protocol-audit` 的 `design_sha256` 全量批准链。所有调用方必须先过本函数，失败时不得写盘。
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { contractEpochFromText, runSchemaFromText } from './bundle-date.ts'
import { resolveEffectiveRunPolicy } from './run-policy.ts'
import { parseReadinessDeclaration, runTypeFromQuestionText } from '../lib/review/review-readiness.ts'
import {
  claimPolicyOf,
  decisionsProtocolVersionOf,
  protocolGatePolicyOf,
  protocolVersionIn,
  sectionOf,
  validateProtocol,
} from '../lib/run/protocol-schema.ts'
import {
  MAX_ROUNDS,
  claimTableProblems,
  claimVerdictCoverageProblems,
  requiresClaimCoverage,
  type AuditProblem,
} from '../lib/run/verdicts-schema.ts'
import { parseStrictJson } from '../lib/shared/json-strict.ts'
import { asRecord } from '../lib/shared/text-fold.ts'

/** 只读文件面；guard 的内存 IO 与 Host 真实 fs 都满足。 */
export interface ClaimCoverageIo {
  existsSync(path: string): boolean
  readTextSync(path: string): string | null
  /** 可选原始字节 SHA-256（缺省时由调用方退回文本哈希；不可读返回 null）。 */
  sha256Sync?(path: string): string | null
}

/** Host 侧真实 fs 适配；读失败返回 null，交给校验层 fail-closed。 */
export const NODE_CLAIM_COVERAGE_IO: ClaimCoverageIo = {
  existsSync,
  readTextSync(path: string): string | null {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return null
    }
  },
  sha256Sync(path: string): string | null {
    try {
      return createHash('sha256').update(readFileSync(path)).digest('hex')
    } catch {
      return null
    }
  },
}

export interface ClaimCoverageForBundleInput {
  readonly bundleAbs: string
  readonly qText: string | null | undefined
  readonly readinessPass?: boolean | null
  /** 调用方正在写 v3（review_submit_readiness）：即使 run.md 被删/无 schema，也按现行契约。 */
  readonly currentContractHint?: boolean
  readonly io?: ClaimCoverageIo
}

function hasV3Readiness(io: ClaimCoverageIo, bundleAbs: string): boolean {
  const path = join(bundleAbs, 'review', 'readiness.json')
  if (!io.existsSync(path)) return false
  const text = io.readTextSync(path)
  if (text === null) return false
  const parsed = parseReadinessDeclaration(text)
  return parsed.ok && parsed.value.version === 3
}

/** 已批准的 protocol.gates 决定 claim 策略；无效/缺席/未批准一律回退 full（fail-closed）。 */
function claimPolicyForBundle(
  io: ClaimCoverageIo,
  bundleAbs: string,
  type: string | null,
  questionText: string | null | undefined,
): 'none' | 'claims' | 'full' {
  const path = join(bundleAbs, 'protocol.json')
  if (!io.existsSync(path)) return 'full'
  const text = io.readTextSync(path)
  if (text === null) return 'full'
  const parsed = parseStrictJson(text)
  if (!parsed.ok) return 'full'
  const protocol = asRecord(parsed.value)
  if (protocol === null || protocol.status !== 'approved') return 'full'
  if (validateProtocol(protocol, type ?? '').some(finding => finding.level === 'red')) return 'full'
  if (protocol.approval_basis !== 'card' && protocol.approval_basis !== 'revision') return 'full'
  if (decisionsProtocolVersionOf(questionText) !== protocol.version) return 'full'
  const projection = sectionOf(questionText, /^##\s*Protocol/m)
  if (projection === null || protocolVersionIn(projection) !== protocol.version) return 'full'
  if (typeof protocol.version === 'number' && protocol.version > 1) {
    for (let k = 1; k < protocol.version; k += 1) {
      const snapshotPath = join(bundleAbs, 'protocol', `v${k}.json`)
      if (!io.existsSync(snapshotPath)) return 'full'
      const snapshotText = io.readTextSync(snapshotPath)
      if (snapshotText === null) return 'full'
      const snapshot = parseStrictJson(snapshotText)
      if (!snapshot.ok) return 'full'
      const snapshotRecord = asRecord(snapshot.value)
      if (snapshotRecord === null || snapshotRecord.version !== k) return 'full'
    }
  }
  if (protocolGatePolicyOf(protocol) === null) return 'full'
  return claimPolicyOf(protocol.gates)
}

/**
 * 判断当前 bundle 是否强制 claim 覆盖，并在强制时返回文件级覆盖问题。
 * schema 在场 / 已有 v3 readiness / 正在写 v3 即现行契约；无 schema 的旧形态才按
 * `contract:` 日期断代。已批准协议决定 full / claims / none。
 * 交付前调用方只看 `problems`；`required=false` 表示旧场或协议未派生 claim 义务。
 */
export function claimCoverageProblemsForBundle(input: ClaimCoverageForBundleInput): {
  readonly required: boolean
  readonly problems: AuditProblem[]
} {
  const io = input.io ?? NODE_CLAIM_COVERAGE_IO
  const runPath = join(input.bundleAbs, 'run.md')
  const runExists = io.existsSync(runPath)
  const runText = runExists ? io.readTextSync(runPath) : null
  if (runExists && runText === null) {
    return {
      required: true,
      problems: [{ code: 'run-unreadable', detail: 'run.md 在盘但不可读——无法判断 claim 覆盖契约，fail-closed' }],
    }
  }
  const currentContract = input.currentContractHint === true || hasV3Readiness(io, input.bundleAbs)
  const legacy = !runExists && !currentContract
  const schemaPresent = (runText !== null && runSchemaFromText(runText) !== null) || currentContract
  const epoch = legacy || schemaPresent ? null : contractEpochFromText(runText)
  const runPolicy = resolveEffectiveRunPolicy({ bundleAbs: input.bundleAbs, qText: input.qText, io })
  if (runPolicy.conflict !== null) {
    return {
      required: true,
      problems: [{ code: 'protocol-conflict', detail: runPolicy.conflict.detail }],
    }
  }
  const rawType = runTypeFromQuestionText(input.qText)
  let policy: 'none' | 'claims' | 'full'
  if (runPolicy.isQuick && runPolicy.review !== null) {
    // anchored quick 的 gates 就是义务单源：claim_verification=on 不能再被 quick 类型吞掉。
    policy = runPolicy.review.claimPolicy
    if (policy === 'none') return { required: false, problems: [] }
  } else {
    const type = !runPolicy.isQuick && rawType === 'quick_factual' ? 'other' : rawType
    const required = requiresClaimCoverage({ legacy, schemaPresent, type, epoch })
    if (!required) return { required: false, problems: [] }
    policy = claimPolicyForBundle(io, input.bundleAbs, type, input.qText)
    if (policy === 'none') return { required: false, problems: [] }
  }

  const claimsPath = join(input.bundleAbs, 'review', 'claims.json')
  const claimsText = io.existsSync(claimsPath) ? io.readTextSync(claimsPath) : null
  const rounds: Array<{ round: number; text: string }> = []
  for (let round = 1; round <= MAX_ROUNDS + 1; round += 1) {
    const path = join(input.bundleAbs, 'review', `verdicts-r${round}.json`)
    if (!io.existsSync(path)) continue
    rounds.push({ round, text: io.readTextSync(path) ?? '' })
  }
  return {
    required: true,
    problems: policy === 'claims'
      ? claimTableProblems({ claimsText, rounds })
      : claimVerdictCoverageProblems({
        claimsText,
        rounds,
        readinessPass: input.readinessPass ?? null,
      }),
  }
}
