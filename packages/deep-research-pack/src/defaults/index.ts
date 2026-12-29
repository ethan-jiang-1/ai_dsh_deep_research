/**
 * defaults — 项目研究默认的 Host 行：`research:defaults` prompt context + `/research-defaults` 命令。
 *
 * 为什么一个行同时做两件：读（注入）与写（命令）共用同一 workspace 文件与同一共享 schema；
 * 分成两行只会多一个 bundle row 和一份装配。`systemPrompt` 必选；`commands` 可选（headless
 * 组合没有命令面时注入仍工作，行不 fail-mount）。
 *
 * 边界：只读 `<cwd>/research-defaults.json` + `<cwd>/method-library.md`；只写前者；不碰
 * method-library.md；方法默认仍归方法库（D25/D37）。命令是唯一写路径，结果 code-like。
 */
import type { Context } from '@deepseek-ai/cordis'
import { isSessionProtocolLocked } from '../lib/events/research-projection.ts'
import { asRecord } from '../lib/shared/text-fold.ts'
import { resolveAssemblyCaller } from '../host/assembly-preset.ts'
import { getOptionalHostService } from '../host/dsh-seam.ts'
import { formatDefaultsCommandLog, runDefaultsCommand, type CommandResultLike } from './command.ts'
import { defaultsSectionFor, methodIndexSectionFor } from './context.ts'

/** Cordis 插件名。 */
export const name = 'deep-research-defaults'

/** prompt 注册必选；命令面可选（见头注）。 */
export const inject: readonly string[] = ['systemPrompt']

interface SystemPromptLike {
  context(input: {
    name: string
    order: number
    interpolate?: boolean
    text: (context: unknown) => string
  }): (() => void) | undefined
}

interface AgentLike {
  readonly session?: {
    readonly header?: { readonly cwd?: string; readonly createdAt?: unknown }
    readonly snapshotEvents?: () => readonly unknown[]
  }
}

interface CommandInvocationLike {
  readonly rawInput: string
  readonly agent?: AgentLike
}

interface CommandDefinitionLike {
  readonly name: string
  readonly description: string
  readonly input?: { readonly hint?: string }
  readonly handler: (invocation: CommandInvocationLike) => CommandResultLike | Promise<CommandResultLike>
}

interface CommandsLike {
  register(definition: CommandDefinitionLike): (() => void) | void
}

function isSystemPromptLike(value: unknown): value is SystemPromptLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'context') === 'function'
}

function isCommandsLike(value: unknown): value is CommandsLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'register') === 'function'
}

function registerOptionalCommands(ctx: Context): void {
  const injectFn: unknown = Reflect.get(ctx, 'inject')
  if (typeof injectFn !== 'function') return
  Reflect.apply(injectFn, ctx, [['commands'], (scoped: unknown): void => {
    if (typeof scoped !== 'object' || scoped === null) return
    const commands: unknown = Reflect.get(scoped, 'commands')
    const effectFn: unknown = Reflect.get(scoped, 'effect')
    if (!isCommandsLike(commands) || typeof effectFn !== 'function') return
    Reflect.apply(effectFn, scoped, [() => {
      const dispose = commands.register({
        name: 'research-defaults',
        description: 'Project research defaults',
        input: { hint: 'show | set <json> | unset <field[,field]> [revision=N] | clear [revision=N]' },
        handler: (invocation) => {
          const result = runDefaultsCommand({
            cwd: invocation.agent?.session?.header?.cwd,
            rawInput: invocation.rawInput,
          })
          const trace = formatDefaultsCommandLog(invocation.rawInput, result)
          if (trace !== null) {
            if (trace.level === 'warn') ctx.logger.warn(trace.line)
            else ctx.logger.info(trace.line)
          }
          return result
        },
      })
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    }, 'deep-research-defaults: /research-defaults command'])
  }])
}

function resolvePreCommitCwd(ctx: Context, context: unknown): string | null {
  const caller = resolveAssemblyCaller(ctx, context)
  if (caller.preset !== 'lead' || caller.isSubagent) return null
  const agent = asRecord(asRecord(context)?.agent)
  const session = asRecord(agent?.session)
  const header = asRecord(session?.header)
  const cwd = typeof header?.cwd === 'string' ? header.cwd : undefined
  if (cwd === undefined || cwd.trim() === '') return null
  const snapshotEvents = session?.snapshotEvents
  if (typeof snapshotEvents === 'function') {
    const events: unknown = Reflect.apply(snapshotEvents, session, [])
    if (Array.isArray(events) && isSessionProtocolLocked(events, { createdAt: header?.createdAt, cwd })) return null
  }
  return cwd
}

/**
 * Host 行 body。
 * @param ctx - Host context。
 */
export function apply(ctx: Context): void {
  /** 同一个坏文件只记一次 warn（作用域绑定本次挂载，避免跨重载共享模块静态状态）。 */
  let lastDiagnostic = ''
  const warnOnce = (reason: string, injectedPartial: boolean): void => {
    const key = `${injectedPartial ? 'partial' : 'none'}:${reason}`
    if (key === lastDiagnostic) return
    lastDiagnostic = key
    if (!injectedPartial) {
      ctx.logger.warn(`deep-research: 项目默认不可用（${reason}）；本次不注入`)
      return
    }
    const label = reason.startsWith('invalid ') || reason.startsWith('unsafe ') || reason.startsWith('read research-defaults')
      ? '项目默认文件不可用'
      : reason.includes('conflict')
        ? '方法库存在多默认冲突'
        : '方法库默认不可用'
    ctx.logger.warn(`deep-research: ${label}（${reason}）；其余项目默认仍注入`)
  }
  const rawSystemPrompt = getOptionalHostService(ctx, 'systemPrompt')
  if (!isSystemPromptLike(rawSystemPrompt)) {
    ctx.logger.warn('deep-research: systemPrompt 不在组合中；跳过项目默认注入')
  } else {
    const systemPrompt = rawSystemPrompt
    // registrations are effects：HMR/dispose 时撤销 context，避免重名注册抛。
    ctx.effect(() => {
      const dispose = systemPrompt.context({
        name: 'research:defaults',
        order: 206,
        interpolate: false,
        text: (context) => {
          const cwd = resolvePreCommitCwd(ctx, context)
          if (cwd === null) return ''
          const section = defaultsSectionFor(cwd)
          if (section.readError !== undefined) warnOnce(section.readError, section.text !== '')
          return section.text
        },
      })
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    }, 'deep-research-defaults: research defaults context')
    ctx.effect(() => {
      const dispose = systemPrompt.context({
        name: 'research:method-index',
        order: 207,
        interpolate: false,
        text: (context) => {
          const cwd = resolvePreCommitCwd(ctx, context)
          if (cwd === null) return ''
          const section = methodIndexSectionFor(cwd)
          if (section.readError !== undefined) warnOnce(section.readError, section.text !== '')
          return section.text
        },
      })
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    }, 'deep-research-defaults: research method-index context')
  }

  // 可选命令面：headless/无 UI 组合没有 commands 服务时，只注入、不注册命令。
  // 用 ctx.inject（而不是 ctx.get）等待服务出现：Loader 不保证 commands 在 pack 行之前 mount；
  // ctx.get 在 apply 时可能拿到 undefined，命令就永远不会注册。
  registerOptionalCommands(ctx)

}
