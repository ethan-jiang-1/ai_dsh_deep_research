/**
 * Host 可选命令注册器：给不需要强制依赖 commands 服务的 host 行复用。
 *
 * 为什么在此：`commands` 在 headless 组合可能缺席——用 `ctx.inject(['commands'], …)` 的
 * optional 语义注册；缺命令面时注入照常，行不 fail-mount。归一结构形状与可选判据只此一份，
 * 避免 `/research-defaults` 与 `/research-repair-receipt` 复制同一段 Reflect 样板。
 */
import type { Context } from '@deepseek-ai/cordis'

export interface OptionalCommandInvocationLike {
  readonly rawInput: string
  readonly agent?: {
    readonly session?: { readonly header?: { readonly cwd?: string } }
  }
}

export interface OptionalCommandResultLike {
  readonly kind: string
  readonly text: string
}

export interface OptionalCommandDefinitionLike {
  readonly name: string
  readonly description: string
  readonly input?: { readonly hint?: string }
  readonly handler: (invocation: OptionalCommandInvocationLike) => OptionalCommandResultLike | Promise<OptionalCommandResultLike>
}

interface CommandsLike {
  register(definition: OptionalCommandDefinitionLike): (() => void) | void
}

function isCommandsLike(value: unknown): value is CommandsLike {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'register') === 'function'
}

/**
 * 以可缺席的方式注册一条 host 命令（缺 commands 服务时不报错）。
 * @param ctx - host context。
 * @param definition - 命令面。
 * @param scopeLabel - effect 标签（用于诊断/卸载）。
 */
export function registerOptionalCommand(ctx: Context, definition: OptionalCommandDefinitionLike, scopeLabel: string): void {
  const injectFn: unknown = Reflect.get(ctx, 'inject')
  if (typeof injectFn !== 'function') return
  Reflect.apply(injectFn, ctx, [['commands'], (scoped: unknown): void => {
    if (typeof scoped !== 'object' || scoped === null) return
    const commands: unknown = Reflect.get(scoped, 'commands')
    const effectFn: unknown = Reflect.get(scoped, 'effect')
    if (!isCommandsLike(commands) || typeof effectFn !== 'function') return
    Reflect.apply(effectFn, scoped, [() => {
      const dispose = commands.register(definition)
      return () => { if (typeof dispose === 'function') dispose() }
    }, scopeLabel])
  }])
}
