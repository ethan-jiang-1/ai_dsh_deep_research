/**
 * guards/policy.ts — 深研运行态工具流水线的纯判据公开门面（keyless 可直测，零 DSH 运行时依赖）。
 *
 * 私有实现收敛在 `./internal/`（`failure-streak`、`path-matcher`、`role-ownership`、`gate-guards`、`post-write-audit`）；
 * 本文件保持 100% 自包含公开类型签名的显式委托导出，避免发布物 `lib/types/guards/policy.d.ts` 泄漏 `./internal/`。
 */
import {
  DEFAULT_WORKFLOW_TIMEOUT_MS as DEFAULT_WORKFLOW_TIMEOUT_MS_VAL,
  FAILURE_STREAK_BLOCK_AT as FAILURE_STREAK_BLOCK_AT_VAL,
  FAILURE_STREAK_WARN_AT as FAILURE_STREAK_WARN_AT_VAL,
  ToolFailureStreakTracker as InternalFailureStreakTracker,
  isAbortToolError as isAbortToolErrorImpl,
  isDeepResearchGuardError as isDeepResearchGuardErrorImpl,
} from './internal/failure-streak.ts'
import {
  expandGuardHome as expandGuardHomeImpl,
  isAnyAbsolutePath as isAnyAbsolutePathImpl,
  isExistingDirectory as isExistingDirectoryImpl,
  normalizeGuardPath as normalizeGuardPathImpl,
} from './internal/path-matcher.ts'
import {
  artifactOwnerRestriction as artifactOwnerRestrictionImpl,
  extractApplyPatchTargets as extractApplyPatchTargetsImpl,
  isClaimsTarget as isClaimsTargetImpl,
  isCriticRestrictedTarget as isCriticRestrictedTargetImpl,
  isCriticRole as isCriticRoleImpl,
  isEvidenceCardTarget as isEvidenceCardTargetImpl,
  isFindingsTarget as isFindingsTargetImpl,
  isFrozenFinalTarget as isFrozenFinalTargetImpl,
  isImmutableHtmlTarget as isImmutableHtmlTargetImpl,
  isLeadsTarget as isLeadsTargetImpl,
  isMethodEditorRestrictedTarget as isMethodEditorRestrictedTargetImpl,
  isOpsArtifactTarget as isOpsArtifactTargetImpl,
  isProtocolTarget as isProtocolTargetImpl,
  isReadinessDeclarationTarget as isReadinessDeclarationTargetImpl,
  isVerdictsTarget as isVerdictsTargetImpl,
  isWorkspaceConfigTarget as isWorkspaceConfigTargetImpl,
  isWorkspaceDefaultsTarget as isWorkspaceDefaultsTargetImpl,
  isWorkspaceMethodLibraryTarget as isWorkspaceMethodLibraryTargetImpl,
  validateSandboxEscalationGuard as validateSandboxEscalationGuardImpl,
  validateTeamToolGuard as validateTeamToolGuardImpl,
  validateWorkflowRecipeGuard as validateWorkflowRecipeGuardImpl,
} from './internal/role-ownership.ts'
import {
  validateAskUserGuard as validateAskUserGuardImpl,
  validateDerivedViewWriteGuard as validateDerivedViewWriteGuardImpl,
  validatePresentGuard as validatePresentGuardImpl,
} from './internal/gate-guards.ts'
import { inspectWrittenArtifact as inspectWrittenArtifactImpl } from './internal/post-write-audit.ts'

export interface GuardDiskIo {
  existsSync(path: string): boolean
  readTextSync(path: string): string | null
  sha256Sync?(path: string): string | null
  listDrtBundlesSync?(dirPath: string): readonly string[] | null
}

/** 默认 workflow 总 wall-clock 预算（`tools/execute` 包装；可由调用方注入更小值用于测试）。 */
export const DEFAULT_WORKFLOW_TIMEOUT_MS = DEFAULT_WORKFLOW_TIMEOUT_MS_VAL

/** 连续工具失败的告警/熔断阈值（非同参失败统一计数；guard 自身拒绝不计数）。 */
export const FAILURE_STREAK_WARN_AT = FAILURE_STREAK_WARN_AT_VAL
export const FAILURE_STREAK_BLOCK_AT = FAILURE_STREAK_BLOCK_AT_VAL

/** 工具失败熔断状态快照。 */
export interface ToolFailureStreakSnapshot {
  readonly count: number
  readonly level: 'none' | 'warn' | 'block'
  readonly blocked: boolean
}

/** 识别本包自己的单调守卫错误（不得把守卫拒绝计入连败，避免自锁）。 */
export function isDeepResearchGuardError(error: unknown): boolean {
  return isDeepResearchGuardErrorImpl(error)
}

/** 识别 caller abort / 取消类结果（BUG-853）。 */
export function isAbortToolError(error: unknown): boolean {
  return isAbortToolErrorImpl(error)
}

/** 按 Agent（WeakMap）隔离的连续工具失败追踪器：成功/人类消息清零，warn=4/block=8。 */
export class ToolFailureStreakTracker {
  private readonly inner: InternalFailureStreakTracker

  constructor(
    warnAt: number = FAILURE_STREAK_WARN_AT,
    blockAt: number = FAILURE_STREAK_BLOCK_AT,
  ) {
    this.inner = new InternalFailureStreakTracker(warnAt, blockAt)
  }

  countOf(agent: object | undefined): number {
    return this.inner.countOf(agent)
  }

  recordFailure(agent: object | undefined, error: unknown): ToolFailureStreakSnapshot {
    return this.inner.recordFailure(agent, error)
  }

  restoreAtLeast(agent: object | undefined, minCount: number): void {
    this.inner.restoreAtLeast(agent, minCount)
  }

  recordSuccess(agent: object | undefined): void {
    this.inner.recordSuccess(agent)
  }

  reset(agent: object | undefined): void {
    this.inner.reset(agent)
  }
}

export const isAnyAbsolutePath = (value: string): boolean => isAnyAbsolutePathImpl(value)

export function expandGuardHome(raw: string): string {
  return expandGuardHomeImpl(raw)
}

export function normalizeGuardPath(raw: unknown, cwd?: string): string | null {
  return normalizeGuardPathImpl(raw, cwd)
}

export function validateWorkflowRecipeGuard(input: {
  readonly toolName: string
  readonly args: Record<string, unknown> | undefined
  readonly allowedScripts: readonly string[]
  readonly delegationDepth?: number | undefined
}): string | null {
  return validateWorkflowRecipeGuardImpl(input)
}

export function isCriticRole(input: {
  readonly preset?: string | null
}): boolean {
  return isCriticRoleImpl(input)
}

export function isReadinessDeclarationTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isReadinessDeclarationTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isOpsArtifactTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isOpsArtifactTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isVerdictsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isVerdictsTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isFrozenFinalTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isFrozenFinalTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isProtocolTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isProtocolTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isClaimsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isClaimsTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isEvidenceCardTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isEvidenceCardTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isLeadsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isLeadsTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isFindingsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isFindingsTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isImmutableHtmlTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isImmutableHtmlTargetImpl(pathStr, cwd, workspaceRoot)
}

export function validateDerivedViewWriteGuard(
  pathStr: string,
  cwd: string | undefined,
  workspaceRoot: string | undefined,
  io: GuardDiskIo,
): string | null {
  return validateDerivedViewWriteGuardImpl(pathStr, cwd, workspaceRoot, io)
}

export function isCriticRestrictedTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isCriticRestrictedTargetImpl(pathStr, cwd, workspaceRoot)
}

export function artifactOwnerRestriction(
  pathStr: string,
  cwd: string | undefined,
  caller: { readonly isCritic: boolean; readonly isTopLevelLead: boolean },
  workspaceRoot?: string,
): { readonly owner: 'critic' | 'lead'; readonly rel: string } | null {
  return artifactOwnerRestrictionImpl(pathStr, cwd, caller, workspaceRoot)
}

export function validateTeamToolGuard(input: {
  readonly toolName: string
  readonly preset?: string | null
  readonly isSubagent?: boolean
}): string | null {
  return validateTeamToolGuardImpl(input)
}

export function extractApplyPatchTargets(patchText: unknown): string[] {
  return extractApplyPatchTargetsImpl(patchText)
}

export function validateSandboxEscalationGuard(toolName: string, args: Record<string, unknown> | undefined): string | null {
  return validateSandboxEscalationGuardImpl(toolName, args)
}

export function isMethodEditorRestrictedTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return isMethodEditorRestrictedTargetImpl(pathStr, cwd, workspaceRoot)
}

export function isExistingDirectory(dirPath: string): boolean {
  return isExistingDirectoryImpl(dirPath)
}

export function isWorkspaceConfigTarget(
  pathStr: string,
  fileName: string,
  workspaceRoot?: string,
  workingDir: string | undefined = workspaceRoot,
): boolean {
  return isWorkspaceConfigTargetImpl(pathStr, fileName, workspaceRoot, workingDir)
}

export function isWorkspaceMethodLibraryTarget(
  pathStr: string,
  workspaceRoot?: string,
  workingDir: string | undefined = workspaceRoot,
): boolean {
  return isWorkspaceMethodLibraryTargetImpl(pathStr, workspaceRoot, workingDir)
}

export function isWorkspaceDefaultsTarget(
  pathStr: string,
  workspaceRoot?: string,
  workingDir: string | undefined = workspaceRoot,
): boolean {
  return isWorkspaceDefaultsTargetImpl(pathStr, workspaceRoot, workingDir)
}

export function validatePresentGuard(input: {
  readonly args: Record<string, unknown> | undefined
  readonly cwd?: string
  readonly workspaceRoot?: string
  readonly io: GuardDiskIo
}): string | null {
  return validatePresentGuardImpl(input)
}

export function validateAskUserGuard(input: {
  readonly args: Record<string, unknown> | undefined
  readonly cwd?: string
  readonly workspaceRoot?: string
  readonly sessionBundleSlug?: string
  readonly io: GuardDiskIo
}): string | null {
  return validateAskUserGuardImpl(input)
}

export function inspectWrittenArtifact(pathStr: string, content: string, cwd?: string): string | null {
  return inspectWrittenArtifactImpl(pathStr, content, cwd)
}
