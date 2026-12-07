/**
 * 浏览器半 = **研究驾驶舱（Research Cockpit）** —— 观察面 client 套件的唯一对外入口。
 *
 * 分层纪律：完整三层装配实现（domain wiring）住 `apply.ts`；本文件仅保留声明合并、`inject` 与极简 `apply(ctx)`。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { DeepResearchPackLocaleKey } from './locales.ts'
import { applyClient } from './apply.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    deepResearchPack: DeepResearchPackLocaleKey
  }
}

export const inject = [
  'slots', 'layout', 'sidebarRightTabs', 'sidebarRight', 'remote', 'remote.session', 'remote.workspaceFiles',
  'remote.commands', 'sessions', 'workspaces', 'uiWorkspace', 'uiConversation', 'locale',
]

/**
 * 挂载研究驾驶舱客户端插件。
 * @param ctx - Cordis client plugin context.
 */
export function apply(ctx: ClientContext): void {
  applyClient(ctx, inject)
}
