/**
 * contract/hub-types — 方法库面板离页守卫状态契约。
 *
 * 供 contract/rightbar-nav、method-library 与 research-hub 共享，切断跨域直接 import。
 */

export type MethodLibraryLeaveStatus = 'allow' | 'blocked-saving' | 'confirm-discard'
