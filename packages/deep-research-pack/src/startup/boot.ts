/**
 * boot — 产品 Host 启动工作区登记与 Lead 会话准备动作本体。
 * 由 `startup/index.ts` 的 `ctx.effect` 驱动；支持 AbortSignal 取消在途异步步骤。
 */
import type { Context } from '@deepseek-ai/cordis'
import { existsSync, realpathSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getOptionalHostService } from '../host/dsh-seam.ts'
import { readSettings, resolveStartupWorkspace, workspaceProblemForEnv, writeSettings } from './settings.ts'
import { workspaceTitleFor } from '../lib/workspace/workspace-title.ts'

/** 解析包根目录：构建态 `lib/startup.js` 位于包根下一层，未构建直跑位于两层深处。 */
function resolvePackRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url))
  const oneUp = join(here, '..')
  return existsSync(join(oneUp, 'package.json')) ? oneUp : join(here, '..', '..')
}

const PACK_ROOT = resolvePackRoot()

/** 结构类型：服务由 web-app 组合提供，不把 DSH 服务包拉成运行时 import。 */
interface WorkspaceRegistryLike {
  create(path: string, title?: string): Promise<{ id: string; defaultEnvironmentId: string }>
  get(id: string): { id: string; defaultEnvironmentId: string } | undefined
  environments: { mainDirectory(id: string): string }
}

interface SessionControllerLike {
  create(input: {
    workspaceId?: string
    cwd?: string
    sessionId?: string
    agentPreset?: string
  }): Promise<{ sessionId: string }>
}

function isWorkspaceRegistryLike(value: unknown): value is WorkspaceRegistryLike {
  if (typeof value !== 'object' || value === null) return false
  const environments: unknown = Reflect.get(value, 'environments')
  return typeof Reflect.get(value, 'create') === 'function'
    && typeof Reflect.get(value, 'get') === 'function'
    && typeof environments === 'object' && environments !== null
    && typeof Reflect.get(environments, 'mainDirectory') === 'function'
}

function sameDirectory(left: string, right: string): boolean {
  try {
    return realpathSync(left) === realpathSync(right)
  } catch {
    return resolve(left) === resolve(right)
  }
}

function isSessionControllerLike(value: unknown): value is SessionControllerLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'create') === 'function'
}

/**
 * 执行产品启动动作：读设置/环境解析工作区 → 登记工作区 → best-effort 建或复用 Lead 会话。
 * @param ctx - Cordis host plugin context。
 * @param signal - 生命周期取消信号。
 */
export async function runStartup(ctx: Context, signal: AbortSignal): Promise<void> {
  const cancelled = (): boolean => signal.aborted
  const previous = readSettings(process.env)
  const resolved = resolveStartupWorkspace(process.env, { packRoot: PACK_ROOT })
  const envConfigured = (process.env.DEEP_RESEARCH_WORKSPACE?.trim() ?? '') !== ''
  const rawRegistry = getOptionalHostService(ctx, 'workspaceRegistry')
  if (!isWorkspaceRegistryLike(rawRegistry)) {
    ctx.logger.warn('deep-research: workspaceRegistry 不在组合中；跳过工作区登记')
    return
  }
  const registry = rawRegistry
  if (cancelled()) return
  let canonicalPath: string | undefined
  let workspaceId: string | undefined

  // workspaceId 优先：用户可能把主目录改过，或同目录存在多个 workspace。只有显式 env 覆盖到
  // 另一目录时才放弃已保存的身份；env 与保存的当前主目录相同时仍保留身份，避免路径重排在 v3 丢归属。
  const savedWorkspaceId = previous.ok ? previous.value.workspaceId : undefined
  if (savedWorkspaceId !== undefined) {
    try {
      const saved = registry.get(savedWorkspaceId)
      const savedDirectory = saved === undefined ? undefined : registry.environments.mainDirectory(saved.defaultEnvironmentId)
      const savedProblem = savedDirectory === undefined
        ? '环境主目录不可读'
        : workspaceProblemForEnv(savedDirectory, process.env, { packRoot: PACK_ROOT })
      const envPointsHere = resolved !== null && resolved.problem === null && savedDirectory !== undefined
        && sameDirectory(savedDirectory, resolved.path)
      if (saved !== undefined && savedDirectory !== undefined && savedProblem === null
        && (!envConfigured || envPointsHere)) {
        workspaceId = saved.id
        canonicalPath = savedDirectory
        ctx.logger.info(`deep-research: workspace restored: ${canonicalPath}`)
      }
    } catch (error) {
      ctx.logger.warn(`deep-research: 已保存工作区不可恢复（${savedWorkspaceId}：${error instanceof Error ? error.message : String(error)}）；回落路径解析`)
    }
  }

  if (workspaceId === undefined || canonicalPath === undefined) {
    if (resolved === null) {
      ctx.logger.info('deep-research: 未配置工作区；等待首屏 onboarding 询问')
      return
    }
    if (resolved.problem !== null) {
      ctx.logger.warn(`deep-research: 工作区不可用（${resolved.problem}）；跳过登记`)
      return
    }
    const title = workspaceTitleFor(basename(resolved.path))
    try {
      const workspace = await registry.create(resolved.path, title)
      workspaceId = workspace.id
      canonicalPath = registry.environments.mainDirectory(workspace.defaultEnvironmentId)
      ctx.logger.info(`deep-research: workspace registered: ${canonicalPath}`)
    } catch (error) {
      ctx.logger.warn(`deep-research: 工作区登记失败（${error instanceof Error ? error.message : String(error)}）；继续启动`)
      return
    }
  }
  if (cancelled()) return

  // 会话创建是 best-effort：webserver 在挂载期 listen，Host 建会话不保证早于首个请求；
  // 失败/竞态都不影响产品可用（client 可用首选 blank 或 onboarding 兜底）。
  // 可选服务：用 ctx.get 读取；直接属性访问会触发 Cordis 的 inject 守卫（"without inject"）。
  const rawSessions = getOptionalHostService(ctx, 'sessionController')
  if (!isSessionControllerLike(rawSessions) || cancelled()) return
  const sessions = rawSessions
  // 只复用同一工作区的会话：跨工作区的 sessionId 会让 controller 重新建会话（或撞身份）。
  const savedSessionId = previous.ok && (
    previous.value.workspaceId !== undefined
      ? previous.value.workspaceId === workspaceId
      : previous.value.workspace === canonicalPath || previous.value.workspace === resolved?.path
  )
    ? previous.value.sessionId
    : undefined
  try {
    const created = await sessions.create({
      workspaceId,
      agentPreset: 'lead',
      ...(savedSessionId === undefined ? {} : { sessionId: savedSessionId }),
    })
    // BUG-881：await 期间被 dispose/取消就不能再写 settings（否则 HMR 重挂会把已取消会话记成 last-used）。
    if (cancelled()) return
    // 记录 last-used workspace + sessionId：env 仍是下一次启动的覆盖源，这里只让“同一工作区”
    // 的下一次启动能复用会话，不再每次 mint 一个新的 blank Lead 会话。
    // BUG-802：临时 env 覆盖到**另一个**工作区时不得覆写持久设置——单次试用不改变用户默认。
    const previousWorkspace = previous.ok ? previous.value.workspace : undefined
    const previousWorkspaceId = previous.ok ? previous.value.workspaceId : undefined
    const envOverridesOtherWorkspace = envConfigured && previous.ok && (
      previousWorkspaceId !== undefined
        ? previousWorkspaceId !== workspaceId
        : previousWorkspace !== canonicalPath && previousWorkspace !== resolved?.path
    )
    if (envOverridesOtherWorkspace) {
      ctx.logger.info('deep-research: DEEP_RESEARCH_WORKSPACE 覆盖其他工作区；保留持久设置不变')
    } else {
      try {
        writeSettings({ workspaceId, workspace: canonicalPath, sessionId: created.sessionId })
      } catch (error) {
        ctx.logger.warn(`deep-research: 会话已建，但设置写入失败（${error instanceof Error ? error.message : String(error)}）；下次启动可能新建会话`)
      }
    }
    ctx.logger.info(`deep-research: session ready: ${created.sessionId}`)
  } catch (error) {
    ctx.logger.warn(`deep-research: 会话创建失败（${error instanceof Error ? error.message : String(error)}）；继续启动`)
  }
}
