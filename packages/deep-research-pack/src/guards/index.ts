/**
 * guards — 深研工具流水线硬边界插件（DSH 原生 `ctx.tools.guard` + `'tools/post-execute'`）。
 *
 * 将过去纯散文劝说迁入 DSH 不可翻盘单调守卫与写后即时修法：
 *   1. `ctx.tools.guard`（同步单调）：拦 Critic / `claim-verdict` 越权改写 final/evidence，
 *      以及在 `final/vN` / `final/readable-vN` / `review/readiness.json (PASS)` / `§Decisions` 齐备前调用 `present`；
 *   2. post-execute 钩子（仅追加 `additionalContexts`，不篡改 `tool/result` 审计真相）：
 *      对写出的 `evidence/*.md`、`leads.md`、`findings.md`、`review/claims.json` 当步注入精准修法提示。
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { basename, join, resolve, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { PreStepDecision } from '@deepseek-ai/dsh-agent'
import type { Session } from '@deepseek-ai/dsh-session'
import type { PostToolDecision, PreToolDecision, ToolExecution, ToolExecutionResult, ToolGuardDenial } from '@deepseek-ai/dsh-tools'
import { getOptionalHostService, toGuardUserMessage, toSessionEventLikes } from '../host/dsh-seam.ts'
import { isForeignPreset, loadPackPresetIds } from '../host/research-presets.ts'
import { extractApplyPatchOps } from '../lib/events/patch-targets.ts'
import { latestWriteBundleSlugOf, OwnSessionJournal, WRITE_TOOLS, toolWritePathsOf } from '../lib/events/journal-wire.ts'
import { RUN_SLUG } from '../lib/run/bundle.ts'
import { asRecord } from '../lib/shared/text-fold.ts'
import {
  artifactOwnerRestriction,
  inspectWrittenArtifact,
  isAbortToolError,
  isAnyAbsolutePath,
  isClaimsTarget,
  isCriticRestrictedTarget,
  isCriticRole,
  isEvidenceCardTarget,
  isExistingDirectory,
  isFindingsTarget,
  isFrozenFinalTarget,
  isImmutableHtmlTarget,
  isLeadsTarget,
  isMethodEditorRestrictedTarget,
  isOpsArtifactTarget,
  isProtocolTarget,
  isReadinessDeclarationTarget,
  isVerdictsTarget,
  isWorkspaceDefaultsTarget,
  isWorkspaceMethodLibraryTarget,
  normalizeGuardPath,
  validateAskUserGuard,
  validateDerivedViewWriteGuard,
  validatePresentGuard,
  validateSandboxEscalationGuard,
  validateTeamToolGuard,
  validateWorkflowRecipeGuard,
  DEFAULT_WORKFLOW_TIMEOUT_MS,
  FAILURE_STREAK_BLOCK_AT,
  FAILURE_STREAK_WARN_AT,
  ToolFailureStreakTracker,
  type GuardDiskIo,
} from './policy.ts'

export const name = 'deep-research-guards'

export const inject: readonly string[] = ['tools']

/** BUG-856：workflow 只准跑随包固定配方。守卫源模块与打包后的 guards 模块相对 content 路径不同，
 *  两个候选都试；找不到 = 空允许集 = 全部 workflow 调用 fail-closed。 */
const WORKFLOW_RECIPE_SCRIPTS: readonly string[] = (() => {
  for (const url of [new URL('../../content/waves/', import.meta.url), new URL('../content/waves/', import.meta.url)]) {
    try {
      return readdirSync(url).filter(entry => entry.endsWith('.js')).map(entry => readFileSync(new URL(entry, url), 'utf8'))
    } catch { /* @silent-catch: 另一布局的 content 路径候选不存在时继续试下一个；两块都缺则允许集为空 fail-closed */ }
  }
  return []
})()

/** BUG-878：熔断后仍须允许这两个「回话/交付结果」工具，否则子代理 8 次失败后永久砖化无法回报。 */
const FAILURE_STREAK_ESCAPE_TOOLS = new Set(['send_message', 'structured_output'])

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

function isOptionalMethod(value: object, key: string): boolean {
  const member: unknown = Reflect.get(value, key)
  return member === undefined || typeof member === 'function'
}

function isToolRuntimeLike(value: unknown): value is ToolRuntimeLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'guard') === 'function'
}

function isWorkingDirectoryLike(value: unknown): value is WorkingDirectoryLike {
  return typeof value === 'object' && value !== null && isOptionalMethod(value, 'get')
}

function isAgentPresetsLike(value: unknown): value is AgentPresetsLike {
  return typeof value === 'object' && value !== null
    && isOptionalMethod(value, 'composedPreset')
    && isOptionalMethod(value, 'presetForSession')
}

function isSubagentsLike(value: unknown): value is SubagentsLike {
  return typeof value === 'object' && value !== null
    && isOptionalMethod(value, 'rootOf')
    && isOptionalMethod(value, 'namesOf')
}

function isInspectorLike(value: unknown): value is InspectorLike {
  return typeof value === 'object' && value !== null && isOptionalMethod(value, 'publish')
}

function publishGuardHit(
  ctx: Context,
  rule: string,
  exec: Readonly<ToolExecution>,
  id: { readonly preset?: string | null; readonly isSubagent: boolean },
  reason: string,
): void {
  const rawInspector = getOptionalHostService(ctx, 'inspector')
  const inspector = isInspectorLike(rawInspector) ? rawInspector : undefined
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
  | 'READINESS_BARE_WRITE'
  | 'OPS_ARTIFACT_BARE_WRITE'
  | 'VERDICTS_BARE_WRITE'
  | 'FROZEN_FINAL_BARE_WRITE'
  | 'PROTOCOL_BARE_WRITE'
  | 'CLAIMS_BARE_WRITE'
  | 'EVIDENCE_BARE_WRITE'
  | 'LEADS_BARE_WRITE'
  | 'FINDINGS_BARE_WRITE'
  | 'DERIVED_VIEW_BEFORE_PASS'
  | 'METHOD_EDITOR_READONLY'
  | 'CRITIC_READONLY'
  | 'ARTIFACT_OWNER_FORBIDDEN'
  | 'ASK_USER_GUARD_DENIED'
  | 'PRESENT_PREREQ_UNMET'
  | 'WORKFLOW_RECIPE_FORBIDDEN'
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
  if (exec.name === 'str_replace_editor') {
    const args = asRecord(exec.arguments)
    if (args?.command === 'view') return []
  }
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
  sha256Sync(path: string): string | null {
    try {
      return createHash('sha256').update(readFileSync(path)).digest('hex')
    } catch {
      return null
    }
  },
  listDrtBundlesSync(dirPath: string): readonly string[] | null {
    try {
      const baseReal = realpathSync(dirPath)
      const prefix = baseReal.endsWith(sep) ? baseReal : `${baseReal}${sep}`
      const names: string[] = []
      for (const ent of readdirSync(dirPath, { withFileTypes: true })) {
        if (!/^drt_[\w.-]+$/i.test(ent.name)) continue
        const candidate = join(dirPath, ent.name)
        let real: string
        try {
          real = realpathSync(candidate)
        } catch {
          /* @silent-catch: 悬垂 symlink 不是可读 bundle；跳过，不凭名字补一个假身份 */
          continue
        }
        let st
        try {
          st = statSync(real)
        } catch {
          /* @silent-catch: realpath 后仍不可 stat 的条目不是可读 bundle；跳过 */
          continue
        }
        if (!st.isDirectory()) continue
        // symlink 只有在解析后仍落在工作区内才可当 bundle；越界即让枚举整体 fail-closed。
        if (real !== baseReal && !real.startsWith(prefix)) return null
        names.push(ent.name)
      }
      return names.sort()
    } catch {
      return null
    }
  },
}


function sessionCwdOf(ctx: Context, exec: Readonly<ToolExecution>): string | undefined {
  const rawWd = getOptionalHostService(ctx, 'workingDirectory')
  const wd = isWorkingDirectoryLike(rawWd) ? rawWd : undefined
  if (exec.agent !== undefined) {
    const syncDir = wd?.get?.(exec.agent.session)
    const headerCwd: unknown = exec.agent.session.header.cwd
    const validHeaderCwd = typeof headerCwd === 'string' && headerCwd !== '' ? headerCwd : undefined
    if (typeof syncDir === 'string' && syncDir !== '') {
      // BUG-827：workingDirectory.get() 指向已删目录时，0.3.0 工具 ensure() 回退 header.cwd；
      // 守卫侧同步检测存在性并按同一语义回退，阻断 deleted cwd 下的相对路径绕过。
      if (!isExistingDirectory(syncDir) && validHeaderCwd !== undefined && isExistingDirectory(validHeaderCwd)) {
        return validHeaderCwd
      }
      return syncDir
    }
    if (validHeaderCwd !== undefined) return validHeaderCwd
  }
  return undefined
}

function sessionHeaderCwdOf(exec: Readonly<ToolExecution>, fallbackCwd: string | undefined): string | undefined {
  const headerCwd: unknown = exec.agent?.session.header.cwd
  if (typeof headerCwd === 'string' && headerCwd.trim() !== '') return headerCwd
  return fallbackCwd
}

/** 同步 tool guard 不能 await readEvents；只在 ask_user_question 守卫里取最近一次成功写命中的 slug。 */
function sessionWriteBundleSlug(
  exec: Readonly<ToolExecution>,
  workspaceRoot: string | undefined,
  io: GuardDiskIo,
): string | undefined {
  const session = exec.agent?.session
  // oxlint-disable-next-line typescript/no-deprecated -- tool guard is synchronous; readEvents is async.
  if (session === undefined || typeof session.snapshotEvents !== 'function') return undefined
  // oxlint-disable-next-line typescript/no-deprecated -- tool guard is synchronous; readEvents is async.
  const events = toSessionEventLikes(session.snapshotEvents())
  let bundleNames: ReadonlySet<string> | null = null
  if (workspaceRoot !== undefined && typeof io.listDrtBundlesSync === 'function') {
    const listed = io.listDrtBundlesSync(workspaceRoot)
    if (listed !== null) {
      const names = listed.filter((bundleName) => {
        const dir = join(workspaceRoot, bundleName)
        return io.existsSync(join(dir, 'question.md')) || io.existsSync(join(dir, 'run.md'))
      })
      const baseName = basename(workspaceRoot)
      if (
        /^drt_[\w.-]+$/i.test(baseName)
        && (io.existsSync(join(workspaceRoot, 'question.md')) || io.existsSync(join(workspaceRoot, 'run.md')))
      ) names.push(baseName)
      bundleNames = new Set(names)
    }
  }
  return latestWriteBundleSlugOf(OwnSessionJournal.of(events, session.header), RUN_SLUG, {
    ...(workspaceRoot === undefined ? {} : { workspaceRoot }),
    ...(bundleNames === null ? {} : { isBundle: (slug: string) => bundleNames.has(`drt_${slug}`) }),
  })
}

function resolveAgentPreset(ctx: Context, agent: unknown): string | null | undefined {
  if (typeof agent !== 'object' || agent === null) return undefined
  const rawPresets = getOptionalHostService(ctx, 'agentPresets')
  const presets = isAgentPresetsLike(rawPresets) ? rawPresets : undefined
  const agentCtx = Reflect.get(agent, 'ctx') as Context | undefined
  const session = Reflect.get(agent, 'session') as Session | undefined
  const headerPreset: unknown = session?.header.agentPreset
  const nonEmpty = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() !== '' ? v : undefined)
  return nonEmpty(agentCtx !== undefined ? presets?.composedPreset?.(agentCtx) : undefined)
    ?? nonEmpty(session !== undefined ? presets?.presetForSession?.(session) : undefined)
    ?? nonEmpty(headerPreset)
}

function callerIdentity(ctx: Context, exec: Readonly<ToolExecution>): {
  readonly preset?: string | null
  readonly rootPreset?: string | null
  readonly isSubagent: boolean
  readonly teamMemberName?: string
} {
  const agent = exec.agent
  if (agent === undefined) return { isSubagent: false }
  const rawSubagents = getOptionalHostService(ctx, 'subagents')
  const subagents = isSubagentsLike(rawSubagents) ? rawSubagents : undefined
  const headerOrigin: unknown = agent.session.header.origin
  const preset = resolveAgentPreset(ctx, agent)
  let root: unknown = agent
  let selfName: string | undefined
  try {
    if (subagents?.rootOf !== undefined) root = subagents.rootOf(agent)
    selfName = subagents?.namesOf?.(agent)?.self
  } catch {
    /* @silent-catch: 独立恢复的子代理无活跃根时，rootOf/namesOf 抛 UNAUTHORIZED，回退 header.origin 判定 */
  }
  const isSubagent = headerOrigin === 'subagent' || (root !== undefined && root !== agent)
  const rootPreset = isSubagent && root !== agent ? resolveAgentPreset(ctx, root) : undefined
  return {
    ...(preset === undefined ? {} : { preset }),
    ...(rootPreset === undefined ? {} : { rootPreset }),
    isSubagent,
    ...(isSubagent && typeof selfName === 'string' && selfName !== '' ? { teamMemberName: selfName } : {}),
  }
}

function isForeignResearchIdentity(
  id: { readonly preset?: string | null; readonly rootPreset?: string | null; readonly isSubagent: boolean },
  managedPresets: ReadonlySet<string>,
): boolean {
  // 若是显式标注了根会话预设的子代理，优先以根会话归属裁决：
  // 外部根（如 deals）派出的无预设/外部子代理整体短路，研究根（如 lead）派出的未来新角色队友仍受守卫管控。
  if (id.isSubagent && typeof id.rootPreset === 'string' && id.rootPreset.trim() !== '') {
    return !managedPresets.has(id.rootPreset.trim())
  }
  return isForeignPreset(id.preset, managedPresets)
}

function callerIsCritic(ctx: Context, exec: Readonly<ToolExecution>): boolean {
  if (exec.agent === undefined) return false
  const id = callerIdentity(ctx, exec)
  // BUG-857：critic 身份只认 preset；loadedSkills / teamMemberName 不得用于授权判定。
  return isCriticRole(id.preset === undefined ? {} : { preset: id.preset })
}

function makeRemediationContext(text: string) {
  return toGuardUserMessage(randomUUID(), text)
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
  const args = asRecord(exec.arguments) ?? undefined
  const inspectTargetList = (rawTargets: readonly unknown[], completedPaths: Set<string> | null = null): string[] => {
    const seen = new Set<string>()
    const notices: string[] = []
    for (const raw of rawTargets) {
      const target = normalizeGuardPath(raw, cwd)
      if (target === null || seen.has(target)) continue
      if (completedPaths !== null && !completedPaths.has(target)) continue
      seen.add(target)
      const abs = isAnyAbsolutePath(target) ? target : resolve(cwd ?? '.', target)
      const written = io.readTextSync(abs)
      if (written === null) continue
      const notice = inspectWrittenArtifact(target, written, cwd)
      if (notice !== null) notices.push(notice)
    }
    return notices
  }
  if (exec.name === 'apply_patch') {
    const val = asRecord(result.value)
    const rawOps = Array.isArray(val?.operations) ? val.operations : null
    const completedPaths = rawOps !== null
      ? new Set(
        rawOps
          .map((op): string => {
            const rec = asRecord(op)
            if (rec?.status !== 'completed') return ''
            return typeof rec.moveTo === 'string' ? rec.moveTo : typeof rec.path === 'string' ? rec.path : ''
          })
          .filter(Boolean)
          .map(p => normalizeGuardPath(p, cwd) ?? p),
      )
      : null
    const ops = extractApplyPatchOps(args?.input ?? args?.patch)
    return inspectTargetList(ops.filter(op => op.kind !== 'delete').map(op => op.moveTo ?? op.path), completedPaths)
  }

  if (exec.name === 'multiedit') {
    const edits = Array.isArray(args?.edits) ? args.edits : []
    return inspectTargetList(edits.map((edit) => {
      const rec = asRecord(edit)
      return rec?.file_path ?? rec?.path ?? args?.file_path ?? args?.path
    }))
  }

  const target = normalizeGuardPath(exec.name === 'str_replace_editor' ? (args?.path ?? args?.file_path) : args?.file_path, cwd)
  if (target === null) return []
  const valueAfter: unknown = asRecord(result.value)?.after
  let written: string | null = typeof valueAfter === 'string'
    ? valueAfter
    : typeof args?.content === 'string'
      ? args.content
      : typeof args?.file_text === 'string'
        ? args.file_text
        : null
  if (written === null && (exec.name === 'edit' || exec.name === 'str_replace_editor')) {
    const abs = isAnyAbsolutePath(target) ? target : resolve(cwd ?? '.', target)
    written = io.readTextSync(abs)
  }
  if (written === null) return []
  const notice = inspectWrittenArtifact(target, written, cwd)
  return notice === null ? [] : [notice]
}

export function apply(
  ctx: Context,
  deps: { io?: GuardDiskIo; workflowTimeoutMs?: number; managedPresets?: ReadonlySet<string> } = {},
): void {
  const io = deps.io ?? NODE_DISK_IO
  const workflowTimeoutMs = deps.workflowTimeoutMs ?? DEFAULT_WORKFLOW_TIMEOUT_MS
  const managedPresets = deps.managedPresets ?? loadPackPresetIds()
  const isForeignExec = (exec: Readonly<ToolExecution>): boolean => (
    isForeignResearchIdentity(callerIdentity(ctx, exec), managedPresets)
  )
  const failureStreak = new ToolFailureStreakTracker()
  const rawTools = getOptionalHostService(ctx, 'tools')
  if (!isToolRuntimeLike(rawTools)) {
    ctx.logger.warn('deep-research-guards: ctx.tools 不在组合中；跳过运行态工具守卫注册')
    return
  }
  const tools = rawTools

  ctx.effect(() => {
    let disposed = false
    const inFlightByAgent = new WeakMap<object, Set<object>>()
    const waitersByAgent = new WeakMap<object, Set<() => void>>()
    const allWaiters = new Set<() => void>()
    const recordedExecutions = new WeakSet<object>()
    const warnLoggedAt = new WeakMap<object, number>()

    const notifyWaiters = (agent: object | undefined): void => {
      if (agent === undefined) return
      const set = waitersByAgent.get(agent)
      if (set === undefined) return
      for (const wake of [...set]) wake()
    }

    const waitOneInFlight = (agent: object, signal: AbortSignal | undefined): Promise<void> => new Promise((done) => {
      if (disposed || signal?.aborted === true) { done(); return }
      let set = waitersByAgent.get(agent)
      if (set === undefined) {
        set = new Set()
        waitersByAgent.set(agent, set)
      }
      const targetSet = set
      const cleanup = (): void => {
        targetSet.delete(onWake)
        allWaiters.delete(onWake)
        signal?.removeEventListener('abort', onWake)
      }
      const onWake = (): void => {
        cleanup()
        done()
      }
      targetSet.add(onWake)
      allWaiters.add(onWake)
      signal?.addEventListener('abort', onWake, { once: true })
    })

    const priorStreakOnSuccess = new WeakMap<object, number>()
    const isPartialApplyPatch = (exec: Readonly<ToolExecution>, result: Readonly<ToolExecutionResult>): boolean => {
      if (exec.name !== 'apply_patch') return false
      const val = asRecord(result.value)
      if (val?.cancelled === true) return true
      if (Array.isArray(val?.operations)) {
        return val.operations.some(op => asRecord(op)?.status !== 'completed')
      }
      return false
    }
    const recordOutcome = (exec: Readonly<ToolExecution>, result: Readonly<ToolExecutionResult>): void => {
      const agent = exec.agent
      if (agent === undefined) return
      if (recordedExecutions.has(exec)) return
      recordedExecutions.add(exec)
      // BUG-853：caller abort 期间的 tool/result（含 AbortError 与未派发取消）不得计入连败，也不清零既有计数。
      if (exec.signal.aborted && (!result.isError || isAbortToolError(result.error))) return
      if (result.isError) {
        const snap = failureStreak.recordFailure(agent, result.error)
        if (snap.count === FAILURE_STREAK_WARN_AT && warnLoggedAt.get(agent) !== snap.count) {
          warnLoggedAt.set(agent, snap.count)
          ctx.logger.warn(`deep-research-guards: failure streak ${snap.count} (warn=${FAILURE_STREAK_WARN_AT}, block=${FAILURE_STREAK_BLOCK_AT}); next failures may open the circuit`)
        }
      } else if (!isPartialApplyPatch(exec, result)) {
        priorStreakOnSuccess.set(exec, failureStreak.countOf(agent))
        failureStreak.recordSuccess(agent)
        warnLoggedAt.delete(agent)
      }
    }

    const isDisposed = (): boolean => disposed
    const disposePreExecute = ctx.on('tools/pre-execute', (async (
      exec: Readonly<ToolExecution>,
      next: () => Promise<PreToolDecision>,
    ): Promise<PreToolDecision> => {
      if (isForeignExec(exec)) return next()
      const agent = exec.agent
      if (!isDisposed() && agent !== undefined && exec.parent === undefined) {
        // BUG-854：并发批派发下，当 `已记失败 + 在飞根调用 >= 熔断阈值` 时等待在飞调用落地并立即结算计数，
        // 避免同批第 9/10 个调用在 checkGuards 时读到滞后计数而绕过当步熔断（< 阈值全速并发，零串行化）。
        while (!isDisposed() && !exec.signal.aborted) {
          const inFlightCount = inFlightByAgent.get(agent)?.size ?? 0
          if (inFlightCount === 0 || failureStreak.countOf(agent) + inFlightCount < FAILURE_STREAK_BLOCK_AT) break
          await waitOneInFlight(agent, exec.signal)
        }
      }
      return next()
    }))

    const disposeGuard = tools.guard((exec) => {
      const id = callerIdentity(ctx, exec)
      if (isForeignResearchIdentity(id, managedPresets)) return undefined
      const circuitOpen = exec.agent !== undefined && failureStreak.countOf(exec.agent) >= FAILURE_STREAK_BLOCK_AT
      if (circuitOpen && !FAILURE_STREAK_ESCAPE_TOOLS.has(exec.name)) {
        return denyGuard(
          ctx,
          'TOOL_FAILURE_CIRCUIT_OPEN',
          'failure-streak',
          exec,
          id,
          `[guard:failure-streak] 连续工具失败已达到 ${failureStreak.countOf(exec.agent)} 次（阈值 ${FAILURE_STREAK_BLOCK_AT}）；请停止重试，向用户说明阻塞或检查环境后再继续。`,
        )
      }
      const headerDepth = exec.agent?.session.header.delegationDepth
      const optionsDepth = asRecord(asRecord(exec.agent)?.options)?.subagentDepth
      const effectiveDepth = Math.max(
        typeof headerDepth === 'number' && Number.isFinite(headerDepth) ? headerDepth : 0,
        typeof optionsDepth === 'number' && Number.isFinite(optionsDepth) ? optionsDepth : 0,
      )
      const workflowRecipeBlock = validateWorkflowRecipeGuard({
        toolName: exec.name,
        args: asRecord(exec.arguments) ?? undefined,
        allowedScripts: WORKFLOW_RECIPE_SCRIPTS,
        delegationDepth: effectiveDepth,
      })
      if (workflowRecipeBlock !== null) {
        return denyGuard(ctx, 'WORKFLOW_RECIPE_FORBIDDEN', 'workflow-recipe', exec, id, workflowRecipeBlock)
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
      const escalationBlock = validateSandboxEscalationGuard(exec.name, asRecord(exec.arguments) ?? undefined)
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
        if (writeTargets.some(t => isReadinessDeclarationTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'READINESS_BARE_WRITE',
            'readiness-tool-only',
            exec,
            id,
            '[guard:readiness-tool-only] 禁止用 write/edit/apply_patch 直接写入或修改 review/readiness.json；终局声明必须由 Critic 调用专用窄工具 review_submit_readiness 经 Host 计算 final.md 原始字节 SHA-256 后原子落盘。',
          )
        }
        if (writeTargets.some(t => isOpsArtifactTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'OPS_ARTIFACT_BARE_WRITE',
            'ops-artifact-readonly',
            exec,
            id,
            '[guard:ops-artifact-readonly] delivered.json / audit.md / node-gate.md / acceptance.md / manifest.json / protocol-audit.md 由操作侧 run-accept 与审计工具落盘，禁止任何角色用通用写工具手造或篡改。',
          )
        }
        if (writeTargets.some(t => isVerdictsTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'VERDICTS_BARE_WRITE',
            'verdicts-tool-only',
            exec,
            id,
            '[guard:verdicts-tool-only] 禁止用 write/edit/apply_patch 直接写入或修改 review/verdicts*.json；必须由顶层 Lead 调用 review_record_verdicts 从 Critic child 会话无损汇录。',
          )
        }
        if (writeTargets.some(t => isFrozenFinalTarget(t, cwd, workspaceRoot) || isImmutableHtmlTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'FROZEN_FINAL_BARE_WRITE',
            'frozen-final-immutable',
            exec,
            id,
            '[guard:frozen-final-immutable] 禁止用 write/edit/apply_patch 裸写或覆写已冻结的 final/vN.md、final/readable-vN.md、final/brief-vN.json 或 final/report-vN.html；改稿须经 bundle_freeze_delivery 升版冻结或 render_report_html 导出。',
          )
        }
        if (writeTargets.some(t => isProtocolTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'PROTOCOL_BARE_WRITE',
            'protocol-tool-only',
            exec,
            id,
            '[guard:protocol-tool-only] 禁止用 write/edit/apply_patch 直接写入或修改 protocol.json / protocol/vN.json；必须由顶层 Lead 调用 protocol_commit 原子提交。',
          )
        }
        if (writeTargets.some(t => isClaimsTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'CLAIMS_BARE_WRITE',
            'claims-tool-only',
            exec,
            id,
            '[guard:claims-tool-only] 禁止用 write/edit/apply_patch 直接写入或修改 review/claims.json；必须由顶层 Lead 调用 claims_submit 原子提交。',
          )
        }
        if (id.preset === 'method-editor' && writeTargets.some(t => isMethodEditorRestrictedTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'METHOD_EDITOR_READONLY',
            'method-editor-readonly',
            exec,
            id,
            '[guard:method-editor-readonly] Method Editor 仅维护研究方法库，禁止写入任何 drt_<slug>/ 研究 bundle 文件。',
          )
        }
        const isCritic = callerIsCritic(ctx, exec)
        if (isCritic && writeTargets.some(t => isCriticRestrictedTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'CRITIC_READONLY',
            'critic-readonly',
            exec,
            id,
            '[guard:critic-readonly] Critic / claim-verdict 角色在 drt_<slug>/ 内仅允许用通用写工具写 review.md（review/readiness.json 须调用 review_submit_readiness；其余 bundle 工件、计划、证据与终稿均只读）。',
          )
        }
        const isTopLevelLead = id.preset === 'lead' && !id.isSubagent && !isCritic
        for (const target of writeTargets) {
          const violation = artifactOwnerRestriction(target, cwd, { isCritic, isTopLevelLead }, workspaceRoot)
          if (violation !== null) {
            return denyGuard(
              ctx,
              'ARTIFACT_OWNER_FORBIDDEN',
              'artifact-owner',
              exec,
              id,
              violation.owner === 'critic'
                ? `[guard:artifact-owner] ${violation.rel} 归属 owner: critic；非 critic 身份（preset=${id.preset ?? 'unknown'}, subagent=${String(id.isSubagent)}）禁止写入 critic 专属审查/就绪工件。`
                : `[guard:artifact-owner] ${violation.rel} 归属 owner: lead（顶层主编）；非顶层 Lead 身份（preset=${id.preset ?? 'unknown'}, subagent=${String(id.isSubagent)}）禁止写入 Lead 独占研究工件。`,
            )
          }
        }
        for (const target of writeTargets) {
          const derivedBlock = validateDerivedViewWriteGuard(target, cwd, workspaceRoot, io)
          if (derivedBlock !== null) {
            return denyGuard(ctx, 'DERIVED_VIEW_BEFORE_PASS', 'derived-view-before-pass', exec, id, derivedBlock)
          }
        }
        // Wave E2：三支窄工具已具备缺口卡/跨轮同 URL 修订/merge/多行 note 与自动 lens_gaps，正式锁死裸写（豁免 evidence/_failed.md）。
        if (writeTargets.some(t => isEvidenceCardTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'EVIDENCE_BARE_WRITE',
            'evidence-tool-only',
            exec,
            id,
            '[guard:evidence-tool-only] 禁止用通用写工具裸写 evidence/<card>.md；请改用 evidence_write_card（缺口记录传 kind: "gap"；evidence/_failed.md 仍可直接记录失败）。',
          )
        }
        if (writeTargets.some(t => isLeadsTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'LEADS_BARE_WRITE',
            'leads-tool-only',
            exec,
            id,
            '[guard:leads-tool-only] 禁止用通用写工具裸写 leads.md；请改用 leads_commit_index（多 Scout 并行传 mode: "merge"）。',
          )
        }
        if (writeTargets.some(t => isFindingsTarget(t, cwd, workspaceRoot))) {
          return denyGuard(
            ctx,
            'FINDINGS_BARE_WRITE',
            'findings-tool-only',
            exec,
            id,
            '[guard:findings-tool-only] 禁止用通用写工具裸写 findings.md；请改用 findings_commit_index（支持多行 note 与 extra_sections，并自动计算/校验 lens_gaps）。',
          )
        }
      }
      if (exec.name === 'ask_user_question' || exec.name === 'present') {
        const sessionBundleSlug = exec.name === 'ask_user_question'
          ? sessionWriteBundleSlug(exec, workspaceRoot, io)
          : undefined
        const guardInput = {
          args: asRecord(exec.arguments) ?? undefined,
          // BUG-858：tool-present / ask_user_question 用 workingDirectory.ensure() 的会话 cwd 解析相对路径；
          // 守卫须用同一 cwd 解析、再用不可变 workspaceRoot 判 bundle 归属。
          ...(cwd === undefined ? {} : { cwd }),
          ...(workspaceRoot === undefined ? {} : { workspaceRoot }),
          ...(sessionBundleSlug === undefined ? {} : { sessionBundleSlug }),
          io,
        }
        const reason = exec.name === 'ask_user_question'
          ? validateAskUserGuard(guardInput)
          : validatePresentGuard(guardInput)
        if (reason !== null) {
          return exec.name === 'ask_user_question'
            ? denyGuard(ctx, 'ASK_USER_GUARD_DENIED', 'ask-user', exec, id, reason)
            : denyGuard(ctx, 'PRESENT_PREREQ_UNMET', 'present-prereq', exec, id, reason)
        }
        return undefined
      }
      return undefined
    })

    const disposePost = ctx.on(
      'tools/post-execute',
      (async (
        exec: Readonly<ToolExecution>,
        result: Readonly<ToolExecutionResult>,
        next: () => Promise<PostToolDecision>,
      ): Promise<PostToolDecision> => {
        if (isForeignExec(exec)) return next()
        const downstream = await next()
        if (downstream.kind === 'block' && exec.agent !== undefined) {
          // BUG-1009 / BUG-1109：tools/execute 阶段早于 post-execute 结算；使用无条件 restoreAtLeast
          // 防止 guard/abort 抹零或并发下双倍叠加。
          const restored = priorStreakOnSuccess.get(exec)
          if (restored !== undefined) {
            priorStreakOnSuccess.delete(exec)
            failureStreak.restoreAtLeast(exec.agent, restored)
          }
          if (!recordedExecutions.has(exec) || restored !== undefined) {
            recordedExecutions.add(exec)
            if (!exec.signal.aborted && !isAbortToolError(downstream.info)) {
              const snap = failureStreak.recordFailure(exec.agent, downstream.info)
              if (snap.count === FAILURE_STREAK_WARN_AT && warnLoggedAt.get(exec.agent) !== snap.count) {
                warnLoggedAt.set(exec.agent, snap.count)
                ctx.logger.warn(`deep-research-guards: failure streak ${snap.count} (warn=${FAILURE_STREAK_WARN_AT}, block=${FAILURE_STREAK_BLOCK_AT}); next failures may open the circuit`)
              }
            }
          }
          return downstream
        }
        recordOutcome(exec, result)
        if (result.isError) {
          return downstream
        }
        if (
          exec.name !== 'write'
          && exec.name !== 'edit'
          && exec.name !== 'apply_patch'
          && exec.name !== 'str_replace_editor'
          && exec.name !== 'multiedit'
        ) return downstream
        const cwd = sessionCwdOf(ctx, exec)
        const notices = collectPostExecuteNotices(exec, result, cwd, io)
        if (notices.length === 0) return downstream
        return {
          ...downstream,
          additionalContexts: [...notices.map(makeRemediationContext), ...(downstream.additionalContexts ?? [])],
        }
      }),
    )

    const disposePreStep = ctx.on('agent/pre-step', (async (payload, next): Promise<PreStepDecision> => {
      const agent = payload.agent
      const humanSpoke = payload.messages.some((message) => {
        const source: unknown = Reflect.get(message, 'source')
        return typeof source === 'object' && source !== null && Reflect.get(source, 'kind') === 'user'
      })
      if (humanSpoke) {
        failureStreak.reset(agent)
        warnLoggedAt.delete(agent)
      }
      return next()
    }))

    const disposeExecute = ctx.on('tools/execute', (async (
      exec: Readonly<ToolExecution> & { readonly name: string },
      next: () => Promise<ToolExecutionResult>,
    ) => {
      if (isForeignExec(exec)) return next()
      const agent = exec.agent
      let agentSet: Set<object> | undefined
      if (agent !== undefined && exec.parent === undefined) {
        agentSet = inFlightByAgent.get(agent)
        if (agentSet === undefined) {
          agentSet = new Set()
          inFlightByAgent.set(agent, agentSet)
        }
        agentSet.add(exec)
      }
      try {
        let result: ToolExecutionResult
        if (exec.name === 'workflow' && workflowTimeoutMs > 0) {
          const upstream = exec.signal
          const timeoutSignal = AbortSignal.timeout(workflowTimeoutMs)
          Reflect.set(exec, 'signal', AbortSignal.any([upstream, timeoutSignal]))
          try {
            result = await next()
            if (timeoutSignal.aborted && !upstream.aborted) {
              const message = `workflow timed out after ${workflowTimeoutMs}ms`
              result = {
                content: [{ type: 'text', text: `Error: ${message}` }],
                isError: true,
                error: { message, info: { name: 'WorkflowTimeoutError', code: 'WORKFLOW_TIMEOUT' } },
              }
            }
          } finally {
            Reflect.set(exec, 'signal', upstream)
          }
        } else {
          result = await next()
        }
        recordOutcome(exec, result)
        return result
      } catch (error: unknown) {
        if (agent !== undefined && !recordedExecutions.has(exec)) {
          recordedExecutions.add(exec)
          if (!exec.signal.aborted && !isAbortToolError(error)) {
            const snap = failureStreak.recordFailure(agent, error)
            if (snap.count === FAILURE_STREAK_WARN_AT && warnLoggedAt.get(agent) !== snap.count) {
              warnLoggedAt.set(agent, snap.count)
              ctx.logger.warn(`deep-research-guards: failure streak ${snap.count} (warn=${FAILURE_STREAK_WARN_AT}, block=${FAILURE_STREAK_BLOCK_AT}); next failures may open the circuit`)
            }
          }
        }
        throw error
      } finally {
        if (agentSet !== undefined) {
          agentSet.delete(exec)
          notifyWaiters(agent)
        }
      }
    }))

    return () => {
      disposed = true
      for (const wake of [...allWaiters]) wake()
      if (typeof disposeExecute === 'function') disposeExecute()
      if (typeof disposePreStep === 'function') disposePreStep()
      if (typeof disposePost === 'function') disposePost()
      if (typeof disposeGuard === 'function') disposeGuard()
      if (typeof disposePreExecute === 'function') disposePreExecute()
    }
  }, 'deep-research-guards: monotonic guards and post-execute remediation')
}
