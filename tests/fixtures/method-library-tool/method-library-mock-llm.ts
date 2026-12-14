import type { Context } from '@deepseek-ai/cordis'
import { LlmAdapter, ToolCallId, type GenerateOptions, type LlmResolvedModelInfo, type StreamChunk } from '@deepseek-ai/dsh-llm'
import { estimateMessage, estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'

let callNumber = 0
let firstTurnMessageTokens: number | null = null
let firstTurnToolTokens: number | null = null
let capturedFirstTurnRequestJson: string | null = null

/** Drop the captured first request so the next pricing run is measured independently. */
export function resetCapture(): void {
  firstTurnMessageTokens = null
  firstTurnToolTokens = null
  capturedFirstTurnRequestJson = null
}

export function firstTurnInputEstimate(): { readonly messageTokens: number; readonly toolTokens: number } | null {
  return firstTurnMessageTokens === null || firstTurnToolTokens === null
    ? null
    : { messageTokens: firstTurnMessageTokens, toolTokens: firstTurnToolTokens }
}

/** Captured first-request messages serialized (manual-injection evidence). */
export function firstTurnRequestJson(): string | null {
  return capturedFirstTurnRequestJson
}

function textOf(message: GenerateOptions['messages'][number]): string {
  if (message.role !== 'user') return ''
  return message.content.filter((part) => part.type === 'text').map((part) => part.text).join('')
}

function leadStepArgs(step: string): { readonly name: string; readonly args: Record<string, unknown> } {
  if (step === 'save') {
    return {
      name: 'lead_method_library_save',
      args: {
        name: 'SaaS 报价对比',
        source: '双方官网定价页与公开更新日志',
        verify: '同口径对齐按年/按席位价格',
        report: '首屏对比表 + 三条取舍',
        limit: '不做未来涨价预测',
        provenance: '2026-12-13，源自 对话〔默认偏好〕',
        defaultAction: 'set',
      },
    }
  }
  if (step === 'set-default') return { name: 'lead_method_library_set_default', args: { action: 'set', name: 'Retained' } }
  if (step === 'clear-default') return { name: 'lead_method_library_set_default', args: { action: 'clear' } }
  if (step === 'remove') return { name: 'lead_method_library_remove', args: { name: 'SaaS 报价对比' } }
  if (step === 'bare-write') return { name: 'write', args: { file_path: 'method-library.md', content: '# overwritten' } }
  if (step === 'cd-drt') return { name: 'working_directory', args: { cd: 'drt_demo' } }
  if (step === 'write-parent-ml') return { name: 'write', args: { file_path: '../method-library.md', content: '# bypassed' } }
  if (step === 'write-local-ml') return { name: 'write', args: { file_path: 'method-library.md', content: '# bundle local ml\n' } }
  throw new Error(`smoke mock does not support lead step ${step}`)
}

class MethodLibraryMockAdapter extends LlmAdapter {
  override async resolveModel(provider: string, model: string): Promise<LlmResolvedModelInfo> {
    return { provider, id: model, name: model }
  }

  override async *stream(options: GenerateOptions): AsyncIterable<StreamChunk> {
    if (options.purpose === 'session-title') {
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text: 'Method Library smoke' }
      yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Method Library smoke' } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    if (firstTurnMessageTokens === null) {
      firstTurnMessageTokens = options.messages.reduce((total, message) => total + estimateMessage(message), 0)
      firstTurnToolTokens = estimateToolsTokens({ tools: options.tools })
      capturedFirstTurnRequestJson = JSON.stringify(options.messages)
    }
    const last = options.messages.at(-1)
    if (last?.role === 'tool') {
      const text = 'Tool operation completed.'
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    const prompt = options.messages.map(textOf).join('\n')
    if (prompt.includes('【model-experience-pricing】')) {
      const text = '已收到研究请求。'
      yield { type: 'block-start', index: 0, blockType: 'text' }
      yield { type: 'text-delta', index: 0, text }
      yield { type: 'block-end', index: 0, block: { type: 'text', text } }
      yield { type: 'finish', reason: { kind: 'stop' } }
      return
    }
    const latestLeadUser = [...options.messages].reverse().find((m) => m.role === 'user' && /【lead-smoke:([a-z-]+)】/.test(textOf(m)))
    const leadMatch = latestLeadUser === undefined ? null : /【lead-smoke:([a-z-]+)】/.exec(textOf(latestLeadUser))
    let name: string
    let args: Record<string, unknown>
    if (leadMatch?.[1] !== undefined) {
      ({ name, args } = leadStepArgs(leadMatch[1]))
    } else {
      const marker = prompt.split('\n').find((line) => line.startsWith('【方法库操作】'))
      if (marker === undefined) throw new Error('smoke mock received no operation marker')
      const operation: { operationId: string; action: string; name?: string; payloadHash?: string } = JSON.parse(marker.slice('【方法库操作】'.length))
      if (operation.action === 'save' || operation.action === 'save-and-set-default') {
        const entry = /```method-draft\n([\s\S]*?)\n```/.exec(prompt)?.[1]
        if (entry === undefined) throw new Error('smoke mock received no method-draft entry')
        const actualEntry = prompt.includes('【smoke-case】mutate-entry') ? `${entry}\n- 被修改: yes` : entry
        name = 'method_library_upsert'
        args = {
          operationId: operation.operationId,
          operationHash: operation.payloadHash,
          defaultAction: operation.action === 'save-and-set-default' ? 'set' : 'preserve',
          entry: actualEntry,
        }
      } else if (operation.action === 'set-default' || operation.action === 'clear-default') {
        name = 'method_library_set_default'
        args = {
          operationId: operation.operationId,
          action: operation.action === 'set-default' ? 'set' : 'clear',
          ...(operation.action === 'set-default' ? { name: operation.name } : {}),
        }
      } else if (operation.action === 'remove') {
        name = 'method_library_remove'
        args = { operationId: operation.operationId, name: operation.name }
      } else {
        throw new Error(`smoke mock does not support ${operation.action}`)
      }
    }
    const argumentText = JSON.stringify(args)
    const callId = ToolCallId(`method-library-${String(++callNumber)}`)
    yield { type: 'block-start', index: 0, blockType: 'tool-call' }
    yield { type: 'tool-call-delta', index: 0, id: callId, name, argumentsDelta: argumentText }
    yield { type: 'block-end', index: 0, block: { type: 'tool-call', id: callId, name, arguments: argumentText } }
    yield { type: 'finish', reason: { kind: 'tool-calls' } }
  }
}

export const name = 'method-library-mock-llm'
export const inject = ['llm']

export function apply(ctx: Context): void {
  ctx.llm.registerAdapter(['method-library-test'], new MethodLibraryMockAdapter())
}
