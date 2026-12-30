/**
 * directory-browse-wiring.ts —— `browse` 能力目录选择弹窗的装配（BUG-644）。
 *
 * 从 `client/index.ts` 拆出：入口只留「有 browse 原语就装配，没有就退回 native-only」一句话，
 * 覆盖层注册与 `chooseWorkspace` 的握手段住本模块。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { clientDirectoryBrowseOf } from '../contract/dsh-seam.ts'
import { createDirectoryBrowseStore, type DirectoryBrowseFace } from '../contract/directory-browse.ts'
import { DirectoryBrowseDialog } from './internal/DirectoryBrowseDialog.tsx'
import { RESEARCH_DIRECTORY_BROWSE_ID, RESEARCH_SHELL_OVERLAY_SLOT } from '../contract/keys.ts'

export interface DirectoryBrowseWiring {
  /** 交给 `createWorkspaceBoot` 的 browse 回退面；宿主没有 browse 原语时缺省。 */
  readonly browse?: {
    readonly pick: () => Promise<string | null>
    readonly canFallbackOnTimeout: () => Promise<boolean>
  }
  /** 宿主提供的 browse 原语面（缺省 = null）。 */
  readonly face: DirectoryBrowseFace | null
}

/**
 * 装配包内目录浏览弹窗（`shell.overlay` 列表槽）。
 * @param scoped - 已注入 `slots` / `uiWorkspace` / `locale` 的客户端上下文。
 * @param effectLabel - `scoped.effect` 的生命周期标签（卸载时一并撤掉弹窗注册）。
 * @returns 给 boot 的 browse 回退面与宿主原语面。
 */
export function createDirectoryBrowse(scoped: ClientContext, effectLabel: string): DirectoryBrowseWiring {
  const face = clientDirectoryBrowseOf(scoped)
  if (face === null) return { face: null }
  const store = createDirectoryBrowseStore()
  scoped.effect(() => scoped.slots.inject(RESEARCH_SHELL_OVERLAY_SLOT, () => scoped.slots.register({
    name: RESEARCH_SHELL_OVERLAY_SLOT,
    id: RESEARCH_DIRECTORY_BROWSE_ID,
    order: 40,
    locale: 'deepResearchPack',
    inject: () => ({ store, face }),
  }, DirectoryBrowseDialog)), effectLabel)
  return {
    face,
    browse: {
      pick: () => store.open(),
      canFallbackOnTimeout: async () => {
        try {
          const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(2000) : undefined
          await face.listDirectory(undefined, signal)
          return true
        } catch {
          // probe failure means host does not serve browse capability; fall back to timeout error
          return false
        }
      },
    },
  }
}
