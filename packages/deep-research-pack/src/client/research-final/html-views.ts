/**
 * html-views.ts —— V6.1 R1：final/ 内 HTML 视图载体的类型发现与视图集合签名。
 *
 * 事实底座 = `final/` 目录 listing（文件名全集）；视图载体按类型映射——
 * html 文件（`*.html`）是一等视图（终稿页签内嵌渲染 + 新窗打开），不再对 lead
 * 手写的可视化成品视而不见（issue 2026-12-10-v61-final-file-surfacing）。
 * 内容读取走 artifact-read 的 policy 登记（`final/*.html` = 非空文本）。
 */
import { isHtmlViewFileName } from '../../lib/run/bundle.ts'

/** html 版本号 `report-vN.html` / `vN.html` → N；无版本号 → null。 */
export function htmlVersionOf(name: string): number | null {
  const match = /(?:^|-)v([1-9]\d{0,5})\.html$/i.exec(name)
  return match?.[1] === undefined ? null : Number(match[1])
}

/** 静态可读 HTML 优先于依赖脚本翻页的 deck/slides 幻灯片（沙箱禁用脚本时体验更诚实）。 */
function htmlViewRank(name: string): number {
  if (/^report(?:-v\d+)?\.html$/i.test(name)) return 0
  if (/^reader(?:-v\d+)?\.html$/i.test(name)) return 1
  if (/^full(?:-v\d+)?\.html$/i.test(name)) return 2
  if (/^v\d+\.html$/i.test(name)) return 3
  if (/^index\.html$/i.test(name)) return 4
  if (/^(?:deck|slides?)(?:-v\d+)?\.html$/i.test(name)) return 6
  return 5
}

/** 检测 HTML 文本是否包含 `<script>` 标签（用于提示安全沙箱禁用交互脚本）。 */
export function htmlContainsScript(html: string): boolean {
  return /<script\b/i.test(html)
}

/**
 * final/ 目录条目中的 HTML 视图载体（任意 `*.html`），版本序新的在前；同版本静态 report 优先于 deck，最终按名兜底。
 * @param names - `final/` 目录内的文件名全集（不含路径前缀）。
 */
export function htmlViewNamesOf(names: readonly string[]): readonly string[] {
  const html = names.filter(isHtmlViewFileName)
  const byNewest = (a: string, b: string): number => {
    const va = htmlVersionOf(a)
    const vb = htmlVersionOf(b)
    if (va !== null && vb !== null && va !== vb) return vb - va
    if (va !== null && vb === null) return -1
    if (va === null && vb !== null) return 1
    const ra = htmlViewRank(a)
    const rb = htmlViewRank(b)
    if (ra !== rb) return ra - rb
    // BUG-1229：同版本同级（或都无版本）按名 tie-break，保持顺序无关且确定。
    return a < b ? -1 : a > b ? 1 : 0
  }
  return [...html].sort(byNewest)
}

/**
 * 视图集合签名：html 载体 + 版本账 + brief 在场的稳定指纹。
 * 「类型级变化」（新增视图载体/新版本/brief 出现或移除）= 签名变化 → 自动重载；
 * 内容修订（已有文件 mtime 变化）不改签名 → 走 stale 提示。顺序无关。
 */
export function finalViewSetSignatureOf(names: readonly string[]): string {
  const html = htmlViewNamesOf(names).join(',')
  const versions = [...new Set(names.map(finalVersionTokenOf))].filter(v => v !== '').sort().join(',')
  const brief = names.some(name => /^brief(?:-v[1-9]\d{0,5})?\.json$/i.test(name)) ? 'brief' : '-'
  return `h:${html}|v:${versions}|b:${brief}`
}

export type RefreshAction = 'load' | 'stale' | 'none'

/**
 * V6.1 R3 刷新两级语义：类型级变化（新增视图载体/新版本/brief 出现）自动载入——
 * 「补上的文件要能呈现」；内容修订在读者面前只提示不打断，不在读直接载入。
 */
export function refreshActionOf(input: {
  readonly typeChanged: boolean
  readonly contentChanged: boolean
  readonly visible: boolean
}): RefreshAction {
  if (input.typeChanged) return 'load'
  if (input.contentChanged) return input.visible ? 'stale' : 'load'
  return 'none'
}

/** 内容修订的提示文件名：封顶 2 个 + 计数（可懂但不淹没）。 */
export function changedWatchedNames(
  watched: readonly { readonly name: string; readonly changed: boolean }[],
): readonly string[] {
  const changed = watched.filter(w => w.changed).map(w => w.name)
  if (changed.length <= 2) return changed
  return [...changed.slice(0, 2), `＋${changed.length - 2}`]
}

function finalVersionTokenOf(name: string): string {
  const match = /-?v([1-9]\d{0,5})\.(?:md|json)$/.exec(name)
  return match?.[1] === undefined ? '' : match[1]
}

/**
 * 当前版本的 HTML 视图：优先同版本（`report-vN.html`），没有同版本才回退最新一个（无版本 html 同样兜底）。
 * @param names - `final/` 目录内文件名全集。
 * @param version - 当前目标终稿版本（`finalTargetOf(...).version`）；null = 通用地址/未选版本。
 */
export function htmlViewNameForVersion(names: readonly string[], version: number | null): string | null {
  const views = htmlViewNamesOf(names)
  if (views.length === 0) return null
  if (version !== null) {
    const exact = views.find(name => htmlVersionOf(name) === version)
    if (exact !== undefined) return exact
  }
  return views[0] ?? null
}
