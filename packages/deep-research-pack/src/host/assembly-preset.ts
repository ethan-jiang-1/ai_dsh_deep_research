/**
 * host/assembly-preset.ts — Host 侧 assembly 上下文预设与子代理身份解析单一正本（BUG-784）。
 *
 * 复用 `getOptionalHostService(ctx, 'agentPresets')`，依次尝试：
 *   1. `agentPresets.composedPreset(agent.ctx)`
 *   2. `agentPresets.presetForSession(agent.session)`
 *   3. `agent.session.header.agentPreset`
 * 并读取 `agent.session.header.origin === 'subagent'`，供 `content/index.ts` 与 `defaults/index.ts` 共用，
 * 避免各自手写弱解析分叉（零 type escape，兼容精简测试替身与完整 Cordis 宿主）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { getOptionalHostService } from './dsh-seam.ts'

export interface AssemblyCaller {
  readonly preset: string | undefined
  readonly isSubagent: boolean
}

function propOf(obj: unknown, key: string): unknown {
  if (typeof obj !== 'object' || obj === null) return undefined
  return Reflect.get(obj, key)
}

function callMethod(service: unknown, method: string, arg: unknown): unknown {
  if (arg === undefined || typeof service !== 'object' || service === null) return undefined
  const fn: unknown = Reflect.get(service, method)
  if (typeof fn !== 'function') return undefined
  return (fn as (input: unknown) => unknown).call(service, arg)
}

/** 解析当前 systemPrompt assembly 回调关联的 agent preset 与 subagent 标记。 */
export function resolveAssemblyCaller(ctx: Context, assembleContext: unknown): AssemblyCaller {
  const agent = propOf(assembleContext, 'agent')
  if (agent === undefined || agent === null) return { preset: undefined, isSubagent: false }
  const session = propOf(agent, 'session')
  const header = propOf(session, 'header')
  const origin = propOf(header, 'origin')
  const isSubagent = origin === 'subagent'

  const presets = getOptionalHostService(ctx, 'agentPresets')
  const fromComposed = callMethod(presets, 'composedPreset', propOf(agent, 'ctx'))
  if (typeof fromComposed === 'string' && fromComposed !== '') {
    return { preset: fromComposed, isSubagent }
  }
  const fromSession = callMethod(presets, 'presetForSession', session)
  if (typeof fromSession === 'string' && fromSession !== '') {
    return { preset: fromSession, isSubagent }
  }
  const headerPreset = propOf(header, 'agentPreset')
  return {
    preset: typeof headerPreset === 'string' && headerPreset !== '' ? headerPreset : undefined,
    isSubagent,
  }
}

/** 仅返回组装目标的 preset 名（供只区分 preset 的宿主行使用）。 */
export function resolveAssemblyPreset(ctx: Context, assembleContext: unknown): string | undefined {
  return resolveAssemblyCaller(ctx, assembleContext).preset
}
