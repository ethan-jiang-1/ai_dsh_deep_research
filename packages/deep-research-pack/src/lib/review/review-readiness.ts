/**
 * review-readiness.ts — `review/` 领域共享零 Zod 公开入口。
 *
 * 私有实现收敛在 `./internal/`：
 *   - `legacy-prose-verdict.ts`：冻结的散文终局判定解析器（仅提交期交叉校验与无 `reviewSha256` 历史包兼容）；
 *   - `readiness-declaration.ts`：`review/readiness.json` v2/v3 解析、终稿/审查字节哈希绑定与五态判定；
 *   - `hitl-decisions.ts`：`question.md` §Decisions 解析、HITL2 肯定式标签与研究类型判定。
 */
export {
  backtickCodeRanges,
  maskReadinessLines,
  terminalReadiness,
  terminalVerdictLine,
  verdictAnalysisOf,
  type VerdictAnalysis,
} from './internal/legacy-prose-verdict.ts'
export {
  parseReadinessDeclaration,
  readinessOfSources,
  resolveReadinessWithFinalBinding,
  reviewVerdictOf,
  sha256HexOfBytes,
  sha256HexOfText,
  verifyReadinessBundleBinding,
  verifyReadinessFinalBinding,
  withReadinessFinalBinding,
  type ReadinessBytesReadResult,
  type ReadinessCounts,
  type ReadinessDeclaration,
  type ReadinessFinalBindingResult,
  type ReadinessReading,
  type ReviewVerdict,
  type ReviewVerdictStates,
} from './internal/readiness-declaration.ts'
export {
  approvalLabelOf,
  decisionsLines,
  isHitl2DecisionMention,
  isHitl2Mention,
  runTypeFromQuestionText,
} from './internal/hitl-decisions.ts'
