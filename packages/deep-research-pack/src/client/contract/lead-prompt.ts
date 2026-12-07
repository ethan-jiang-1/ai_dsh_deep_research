// lead-prompt.ts — 管理指令发送（D25 期 1）：steer 优先、失败降级 queue，两态如实回执。
//
// 从 client/index.ts 拆出（2026-11-03 审计 P4）。requestId 铸造 = vendor 同款
// （session.ts beginSubmission：randomUUID as SessionRequestId）；remote 句柄在注入回调内取好。
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { translateZh, type PackTranslate } from '../../lib/shared/i18n.ts'
import { mintUuid } from '../../lib/shared/uuid.ts'
import { errorDetailOf } from '../../lib/shared/error-detail.ts'

export interface LeadPromptRemote {
  prompt(input: unknown, signal: AbortSignal): Promise<{ ok: boolean; error?: unknown }>
}

const NEVER_ABORTED = new AbortController().signal

export function createLeadPrompt(remote: LeadPromptRemote, t: PackTranslate = translateZh) {
  const sendInstruction = async (sessionId: SessionId, text: string): Promise<{ ok: boolean; detail: string }> => {
    const requestId = mintUuid() as import('@deepseek-ai/dsh-api-remotes/client').SessionRequestId
    const base = { requestId, sessionId, content: [{ type: 'text' as const, text }] }
    try {
      const steer = await remote.prompt({ ...base, mode: 'steer' }, NEVER_ABORTED)
      if (steer.ok) return { ok: true, detail: t('leadSent') }
      const queued = await remote.prompt({ ...base, mode: 'queue' }, NEVER_ABORTED)
      return queued.ok ? { ok: true, detail: t('leadSent') } : { ok: false, detail: errorDetailOf(queued.error, t('unknownError')) }
    } catch (cause) {
      return { ok: false, detail: String(cause) }
    }
  }
  return { sendInstruction }
}
