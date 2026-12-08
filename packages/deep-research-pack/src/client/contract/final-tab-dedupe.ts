/**
 * final-tab-dedupe.ts —— 同一 run 的终稿页签只保留一个（BUG-735）。
 *
 * 文件树点 `final.md` 与包内 `openFinal(final/vN.md)` 的 contentId 不同，宿主按
 * (kind, contentId) 去重不会合并；这里按 run 目录归并，保留 `final.md` 优先或最早的一个。
 * 纯函数，便于 keyless 单测；跨 pane 的刻意对照不在本函数覆盖范围（终稿由版本切换承担）。
 */

/** 右侧栏 openTabs 快照的最小结构（vendor `SidebarRightOpenTab`）。 */
export interface OpenFinalTabLike {
  readonly sessionId: string
  readonly tabId: string
  readonly kind: string
  readonly contentId: string
}

/**
 * 找出同一 run 内重复的终稿页签，返回应关闭的 tabId。
 * @param tabs - openTabs 快照。
 * @param kind - 终稿页签 kind（缺省 research-final）。
 * @returns 应关闭的旧 tabId（每个 run 保留一个）。
 */
export function duplicateFinalTabIds(tabs: readonly OpenFinalTabLike[], kind = 'research-final'): readonly string[] {
  const groups = new Map<string, OpenFinalTabLike[]>()
  for (const tab of tabs) {
    if (tab.kind !== kind) continue
    const path = tab.contentId
    const dirAt = path.indexOf('drt_')
    if (dirAt < 0) continue
    const slug = path.slice(dirAt).split('/')[0] ?? ''
    if (slug === '') continue
    const key = `${tab.sessionId}\u0000${path.slice(0, dirAt)}\u0000${slug}`
    const list = groups.get(key) ?? []
    list.push(tab)
    groups.set(key, list)
  }
  const close: string[] = []
  for (const list of groups.values()) {
    if (list.length <= 1) continue
    const keep = list.find(tab => tab.contentId.endsWith('/final.md')) ?? list[0]
    for (const tab of list) if (tab.tabId !== keep?.tabId) close.push(tab.tabId)
  }
  return close
}
