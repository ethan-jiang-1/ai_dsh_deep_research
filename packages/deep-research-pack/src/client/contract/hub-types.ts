/**
 * contract/hub-types — Hub 页签标识、外部切页请求与方法库离页守卫状态契约。
 *
 * 供 contract/rightbar-nav、start-and-chrome 与 research-hub 共享，切断跨域直接 import。
 */

export type HubTab = 'runs' | 'methods' | 'defaults'

export interface HubTabRequest {
  readonly get: () => HubTab | null
  readonly clear: () => void
  readonly subscribe: (listener: () => void) => () => void
}

export type MethodLibraryLeaveStatus = 'allow' | 'blocked-saving' | 'confirm-discard'
