/**
 * guards — 深研工具流水线硬边界插件（DSH 原生 `ctx.tools.guard` + `'tools/post-execute'`）。
 *
 * 将过去纯散文劝说迁入 DSH 不可翻盘单调守卫与写后即时修法：
 *   1. `ctx.tools.guard`（同步单调）：拦 Critic / `claim-verdict` 越权改写 final/evidence，
 *      以及在 `final/vN` / `final/readable-vN` / `review/readiness.json (PASS)` / `§Decisions` 齐备前调用 `present`；
 *   2. post-execute 钩子（仅追加 `additionalContexts`，不篡改 `tool/result` 审计真相）：
 *      对写出的 `evidence/*.md`、`leads.md`、`findings.md`、`review/claims.json` 当步注入精准修法提示。
 */
import { existsSync, readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Session, UserMessage } from '@deepseek-ai/dsh-session'
import type { PostToolDecision, ToolExecution, ToolExecutionResult, ToolGuardDenial } from '@deepseek-ai/dsh-tools'
import { getOptionalHostService } from '../host/dsh-seam.ts'
import { extractApplyPatchOps } from '../lib/events/patch-targets.ts'
import { WRITE_TOOLS, toolWritePathsOf } from '../lib/events/journal-wire.ts'
import {
  inspectWrittenArtifact,
  isCriticRestrictedTarget,
  isCriticRole,
  isMethodEditorRestrictedTarget,
  isWorkspaceDefaultsTarget,
  isWorkspaceMethodLibraryTarget,
  normalizeGuardPath,
  validatePresentGuard,
  validateSandboxEscalationGuard,
  validateTeamToolGuard,
  DEFAULT_WORKFLOW_TIMEOUT_MS,
  FAILURE_STREAK_BLOCK_AT,
  FAILURE_STREAK_WARN_AT,
  ToolFailureStreakTracker,
  type GuardDiskIo,
} from './policy.ts'

export const name = 'deep-research-guards'

export const inject: readonly string[] = ['tools']

interface ToolRuntimeLike {
  guard(fn: (exec: Readonly<ToolExecution>) => string | ToolGuardDenial | undefined): () => void
}

interface WorkingDirectoryLike {
  get?(session: Session): string
}

interface AgentPresetsLike {
  composedPreset?(ctx: Context): string | undefined
  presetForSession?(session: Session): string | null
}

interface SubagentsLike {
  rootOf?(agent: unknown): unknown
  namesOf?(agent: unknown): { readonly self?: string; readonly parent?: string } | undefined
}

interface InspectorLike {
  publish?(topic: string, payload: Readonly<Record<string, unknown>>): void
}

function publishGuardHit(
  ctx: Context,
  rule: string,
  exec: Readonly<ToolExecution>,
  id: { readonly preset?: string | null; readonly isSubagent: boolean },
  reason: string,
): void {
  const inspector = getOptionalHostService(ctx, 'inspector') as InspectorLike | undefined
  if (typeof inspector?.publish !== 'function') return
  try {
    inspector.publish('deep-research:guard', {
      rule,
      tool: exec.name,
      preset: id.preset ?? null,
      isSubagent: id.isSubagent,
      reason: reason.slice(0, 240),
    })
  } catch {
    /* @silent-catch: inspector 仅作调试态可选遥测；发送失败绝不得干扰单调守卫拒绝 */
  }
}

type GuardErrorCode =
  | 'TEAM_TOOL_FORBIDDEN'
  | 'SANDBOX_ESCALATION_FORBIDDEN'
  | 'LEAD_METHOD_LIBRARY_BARE_WRITE'
  | 'METHOD_LIBRARY_BARE_WRITE'
  | 'WORKSPACE_DEFAULTS_BARE_WRITE'
  | 'METHOD_EDITOR_READONLY'
  | 'CRITIC_READONLY'
  | 'PRESENT_PREREQ_UNMET'
  | 'TOOL_FAILURE_CIRCUIT_OPEN'

function denyGuard(
  ctx: Context,
  code: GuardErrorCode,
  rule: string,
  exec: Readonly<ToolExecution>,
  id: { readonly preset?: string | null; readonly isSubagent: boolean },
  reason: string,
): ToolGuardDenial {
  publishGuardHit(ctx, rule, exec, id, reason)
  return {
    reason,
    info: {
      name: 'DeepResearchGuardError',
      code,
    },
  }
}

function writeTargetsForExec(exec: Readonly<ToolExecution>): string[] {
  if (!WRITE_TOOLS.has(exec.name)) return []
  // 用 WRITE_TOOLS 单一正本决定「哪些工具算写」，再用 journal-wire 的路径提取正本
  // 保留原始拼写（守卫要同时看 `drt_` 词法身份与物理落点，目录 symlink 双向）。
  return [...toolWritePathsOf(exec.name, exec.arguments)]
}

const NODE_DISK_IO: GuardDiskIo = {
  existsSync,
  readTextSync(path: string): string | null {
    try {
      return readFileSync(path, 'utf8')
    } catch {
      return null
    }
  },
}

function loadedSkillsOfSession(session: Session | undefined): string[] {
  if (session === undefined || typeof session.deriveMessages !== 'function') return []
  const names: string[] = []
  for (const msg of session.deriveMessages()) {
    if (msg.role === 'user') {
      const src = msg.source as { kind?: unknown; name?: unknown } | undefined
      if (src?.kind === 'skill-invocation' && typeof src.name === 'string' && src.name.trim() !== '') {
        names.push(src.name.trim())
      }
      continue
    }
    if (msg.role !== 'assistant') continue
    for (const block of msg.content) {
      if (block.type !== 'tool-call' || block.name !== 'skill') continue
      let args: Record<string, unknown> | undefined
      try { args = JSON.parse(block.arguments) as Record<string, unknown> } catch { args = undefined }
      const skillName = args?.name
      if (typeof skillName === 'string' && skillName.trim() !== '') names.push(skillName.trim())
    }
  }
  return names
}

function sessionCwdOf(ctx: Context, exec: Readonly<ToolExecution>): string | undefined {
  const wd = getOptionalHostService(ctx, 'workingDirectory') as WorkingDirectoryLike | undefined
  if (exec.agent !== undefined) {
    const syncDir = wd?.get?.(exec.agent.session)
    if (typeof syncDir === 'string' && syncDir !== '') return syncDir
    const headerCwd: unknown = exec.agent.session.header.cwd
    if (typeof headerCwd === 'string' && headerCwd !== '') return headerCwd
  }
  return undefined
}

function sessionHeaderCwdOf(exec: Readonly<ToolExecution>, fallbackCwd: string | undefined): string | undefined {
  const headerCwd: unknown = exec.agent?.session.header.cwd
  if (typeof headerCwd === 'string' && headerCwd.trim() !== '') return headerCwd
  return fallbackCwd
}

function callerIdentity(ctx: Context, exec: Readonly<ToolExecution>): {
  readonly preset?: string | null
  readonly isSubagent: boolean
  readonly teamMemberName?: string
} {
  const agent = exec.agent
  if (agent === undefined) return { isSubagent: false }
  const presets = getOptionalHostService(ctx, 'agentPresets') as AgentPresetsLike | undefined
  const subagents = getOptionalHostService(ctx, 'subagents') as SubagentsLike | undefined
  const headerPreset: unknown = agent.session.header.agentPreset
  const headerOrigin: unknown = agent.session.header.origin
  const preset = presets?.composedPreset?.(agent.ctx)
    ?? presets?.presetForSession?.(agent.session)
    ?? (typeof headerPreset === 'string' ? headerPreset : undefined)
  let root: unknown = agent
  let selfName: string | undefined
  try {
    if (subagents?.rootOf !== undefined) root = subagents.rootOf(agent)
    selfName = subagents?.namesOf?.(agent)?.self
  } catch {
    /* @silent-catch: 独立恢复的子代理无活跃根时，rootOf/namesOf 抛 UNAUTHORIZED，回退 header.origin 判定 */
  }
  const isSubagent = headerOrigin === 'subagent' || (root !== undefined && root !== agent)
  return {
    ...(preset === undefined ? {} : { preset }),
    isSubagent,
    ...(isSubagent && typeof selfName === 'string' && selfName !== '' ? { teamMemberName: selfName } : {}),
  }
}

function callerIsCritic(ctx: Context, exec: Readonly<ToolExecution>): boolean {
  const agent = exec.agent
  if (agent === undefined) return false
  const id = callerIdentity(ctx, exec)
  return isCriticRole({
    ...(id.preset === undefined ? {} : { preset: id.preset }),
    ...(id.teamMemberName === undefined ? {} : { teamMemberName: id.teamMemberName }),
    loadedSkills: loadedSkillsOfSession(agent.session),
  })
}

function makeRemediationContext(text: string): UserMessage {
  return {
    id: randomUUID() as unknown as UserMessage['id'],
    role: 'user',
    content: [{ type: 'text', text }],
    // @deepseek-ai/dsh-llm 属 dsh-session 传递依赖，DSH UI 按 merge-extensible sum type 透传未知 producer kind。
    source: { kind: 'deep-research-guard' } as unknown as UserMessage['source'],
  }
}

function methodLibraryBareWriteMessage(preset: string | null | undefined): string {
  if (preset === 'lead') {
    return '[guard:method-library-tool-only] Lead 禁止用 write/edit/apply_patch 直接修改工作区根 method-library.md；请改用专用窄工具 lead_method_library_save / lead_method_library_set_default / lead_method_library_remove。'
  }
  if (preset === 'method-editor') {
    return '[guard:method-library-tool-only] Method Editor 禁止用 write/edit/apply_patch 直接修改工作区根 method-library.md；请改用专用工具 method_library_upsert / method_library_set_default / method_library_remove。'
  }
  return '[guard:method-library-tool-only] 禁止用 write/edit/apply_patch 直接修改工作区根 method-library.md；研究角色与 worker 无权改动用户方法库，请保持其由专用方法管理工具受控写入。'
}

function collectPostExecuteNotices(
  exec: Readonly<ToolExecution>,
  result: Readonly<ToolExecutionResult>,
  cwd: string | undefined,
  io: GuardDiskIo,
): string[] {
  const args = exec.arguments as Record<string, unknown> | undefined
  if (exec.name === 'apply_patch') {
    const ops = extractApplyPatchOps(args?.input ?? args?.patch)
    const seen = new Set<string>()
    const notices: string[] = []
    for (const op of ops) {
      if (op.kind === 'delete') continue
      const target = normalizeGuardPath(op.moveTo ?? op.path, cwd)
      if (target === null || seen.has(target)) continue
      seen.add(target)
      const abs = target.startsWith('/') ? target : resolve(cwd ?? '.', target)
      const written = io.readTextSync(abs)
      if (written === null) continue
      const notice = inspectWrittenArtifact(target, written, cwd)
      if (notice !== null) notices.push(notice)
    }
    return notices
  }

  const target = normalizeGuardPath(args?.file_path, cwd)
  if (target === null) return []
  const valueAfter = (result.value as { after?: unknown } | undefined)?.after
  let written: string | null = typeof valueAfter === 'string'
    ? valueAfter
    : typeof args?.content === 'string'
      ? args.content
      : null
  if (written === null && exec.name === 'edit') {
    const abs = target.startsWith('/') ? target : resolve(cwd ?? '.', target)
    written = io.readTextSync(abs)
  }
  if (written === null) return []
  const notice = inspectWrittenArtifact(target, written, cwd)
  return notice === null ? [] : [notice]
}

export function apply(ctx: Context, deps: { io?: GuardDiskIo; workflowTimeoutMs?: number } = {}): void {
  const io = deps.io ?? NODE_DISK_IO
  const workflowTimeoutMs = deps.workflowTimeoutMs ?? DEFAULT_WORKFLOW_TIMEOUT_MS
  const failureStreak = new ToolFailureStreakTracker()
  const tools = (ctx as unknown as { tools?: ToolRuntimeLike }).tools
  if (tools === undefined) {
    ctx.logger.warn('deep-research-guards: ctx.tools 不在组合中；跳过运行态工具守卫注册')
    return
  }

  ctx.effect(() => {
    const disposeGuard = tools.guard((exec) => {
      const id = callerIdentity(ctx, exec)
      if (exec.agent !== undefined && failureStreak.countOf(exec.agent) >= FAILURE_STREAK_BLOCK_AT) {
        return denyGuard(
          ctx,
          'TOOL_FAILURE_CIRCUIT_OPEN',
          'failure-streak',
          exec,
          id,
          `[guard:failure-streak] 连续工具失败已达到 ${failureStreak.countOf(exec.agent)} 次（阈值 ${FAILURE_STREAK_BLOCK_AT}）；请停止重试，向用户说明阻塞或检查环境后再继续。`,
        )
      }
      const teamBlock = validateTeamToolGuard({
        toolName: exec.name,
        ...(id.preset === undefined ? {} : { preset: id.preset }),
        isSubagent: id.isSubagent,
      })
      if (teamBlock !== null) {
        return denyGuard(ctx, 'TEAM_TOOL_FORBIDDEN', 'team-tool', exec, id, teamBlock)
      }

      // 沙箱升级不是研究角色的路径（BUG-505）：产物一律住 run 工作区，升级 = 把围栏换成宿主全权。
      const escalationBlock = validateSandboxEscalationGuard(exec.name, exec.arguments as Record<string, unknown> | undefined)
      if (escalationBlock !== null) {
        return denyGuard(ctx, 'SANDBOX_ESCALATION_FORBIDDEN', 'sandbox-escalation', exec, id, escalationBlock)
      }

      const cwd = sessionCwdOf(ctx, exec)
      const workspaceRoot = sessionHeaderCwdOf(exec, cwd)
      const writeTargets = writeTargetsForExec(exec)
      if (writeTargets.length > 0) {
        if (writeTargets.some(t => isWorkspaceMethodLibraryTarget(t, workspaceRoot, cwd))) {
          return denyGuard(
            ctx,
            id.preset === 'lead' ? 'LEAD_METHOD_LIBRARY_BARE_WRITE' : 'METHOD_LIBRARY_BARE_WRITE',
            'method-library-bare-write',
            exec,
            id,
            methodLibraryBareWriteMessage(id.preset),
          )
        }
        if (writeTargets.some(t => isWorkspaceDefaultsTarget(t, workspaceRoot, cwd))) {
          return denyGuard(
            ctx,
            'WORKSPACE_DEFAULTS_BARE_WRITE',
            'workspace-defaults-bare-write',
            exec,
            id,
            '[guard:research-defaults-command-only] 禁止用 write/edit/apply_patch 直接修改工作区根 research-defaults.json；项目研究默认文件仅限 /research-defaults 命令或研究默认面板加锁写入。',
          )
        }
        if (id.preset === 'method-editor' && writeTargets.some(t => isMethodEditorRestrictedTarget(t, cwd))) {
          return denyGuard(
            ctx,
            'METHOD_EDITOR_READONLY',
            'method-editor-readonly',
            exec,
            id,
            '[guard:method-editor-readonly] Method Editor 仅维护研究方法库，禁止写入任何 drt_<slug>/ 研究 bundle 文件。',
          )
        }
        if (callerIsCritic(ctx, exec) && writeTargets.some(t => isCriticRestrictedTarget(t, cwd))) {
          return denyGuard(
            ctx,
            'CRITIC_READONLY',
            'critic-readonly',
            exec,
            id,
            '[guard:critic-readonly] Critic / claim-verdict 角色在 drt_<slug>/ 内仅允许写入 review.md 或 review/readiness.json（其余 bundle 工件、计划、证据与终稿均只读）。',
          )
        }
      }
      if (exec.name === 'present') {
        const reason = validatePresentGuard({
          args: exec.arguments as Record<string, unknown> | undefined,
          // present 的目标按工作区根解析；workingDirectory 可能已 cd 进 bundle。
          ...(workspaceRoot === undefined ? (cwd === undefined ? {} : { cwd }) : { cwd: workspaceRoot }),
          io,
        })
        if (reason !== null) {
          return denyGuard(ctx, 'PRESENT_PREREQ_UNMET', 'present-prereq', exec, id, reason)
        }
        return undefined
      }
      return undefined
    })

    const disposePost = ctx.on(
      'tools/post-execute' as never,
      (async (
        exec: Readonly<ToolExecution>,
        result: Readonly<ToolExecutionResult>,
        next: () => Promise<PostToolDecision>,
      ): Promise<PostToolDecision> => {
        const downstream = await next()
        let failureSnapshot: ReturnType<typeof failureStreak.recordFailure> | null = null
        if (result.isError) {
          failureSnapshot = failureStreak.recordFailure(exec.agent, result.error)
        } else {
          failureStreak.recordSuccess(exec.agent)
        }
        if (result.isError || downstream.kind === 'block') {
          if (failureSnapshot !== null && failureSnapshot.count === FAILURE_STREAK_WARN_AT) {
            ctx.logger.warn(`deep-research-guards: failure streak ${failureSnapshot.count} (warn=${FAILURE_STREAK_WARN_AT}, block=${FAILURE_STREAK_BLOCK_AT}); next failures may open the circuit`)
          }
          return downstream
        }
        if (exec.name !== 'write' && exec.name !== 'edit' && exec.name !== 'apply_patch') return downstream
        const cwd = sessionCwdOf(ctx, exec)
        const notices = collectPostExecuteNotices(exec, result, cwd, io)
        if (notices.length === 0) return downstream
        return {
          ...downstream,
          additionalContexts: [...notices.map(makeRemediationContext), ...(downstream.additionalContexts ?? [])],
        }
      }) as never,
    )

    const disposePreStep = ctx.on('agent/pre-step' as never, (async (
      payload: { readonly agent?: unknown; readonly messages?: readonly unknown[] },
      next: () => Promise<unknown>,
    ) => {
      const agent = payload.agent
      if (typeof agent === 'object' && agent !== null && Array.isArray(payload.messages)) {
        const humanSpoke = payload.messages.some((message) => {
          if (typeof message !== 'object' || message === null) return false
          const source: unknown = Reflect.get(message, 'source')
          return typeof source === 'object' && source !== null && Reflect.get(source, 'kind') === 'user'
        })
        if (humanSpoke) failureStreak.reset(agent)
      }
      return next()
    }) as never)

    const disposeExecute = ctx.on('tools/execute' as never, (async (
      exec: Readonly<ToolExecution> & { readonly name: string },
      next: () => Promise<ToolExecutionResult>,
    ) => {
      if (exec.name !== 'workflow' || workflowTimeoutMs <= 0) return next()
      const upstream = exec.signal
      const timeoutSignal = AbortSignal.timeout(workflowTimeoutMs)
      Reflect.set(exec, 'signal', AbortSignal.any([upstream, timeoutSignal]))
      try {
        const result = await next()
        if (timeoutSignal.aborted && !upstream.aborted) {
          const message = `workflow timed out after ${workflowTimeoutMs}ms`
          return {
            content: [{ type: 'text', text: `Error: ${message}` }],
            isError: true,
            error: { message, info: { name: 'WorkflowTimeoutError', code: 'WORKFLOW_TIMEOUT' } },
          }
        }
        return result
      } finally {
        Reflect.set(exec, 'signal', upstream)
      }
    }) as never)

    return () => {
      if (typeof disposeExecute === 'function') disposeExecute()
      if (typeof disposePreStep === 'function') disposePreStep()
      if (typeof disposePost === 'function') disposePost()
      if (typeof disposeGuard === 'function') disposeGuard()
    }
  }, 'deep-research-guards: monotonic guards and post-execute remediation')
}
