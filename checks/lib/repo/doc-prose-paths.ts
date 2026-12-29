// doc-prose-paths.ts — 散文路径枚举的薄壳（枚举正本 = doc-surface.ts）。
//
// 为什么留这层：BUG-204 的判据与测试钉在这条 API 上（`prosePathTokens`），而「哪些形态算散文、
// 不要再在本文件里加提取正则（那会让「形态」重新变成两份事实，正是 BUG-211 的根因）。
// 保留而非删除的显式决定：已归档 BUG-204 的 guard-ledger 条目指向本模块的直测；
import { scanDocument } from './doc-surface.ts'
export function prosePathTokens(text: string): Array<{ line: number; path: string }> {
  return scanDocument(text)
    .filter(token => token.kind === 'path' && (token.form === 'prose' || token.form === 'table'))
    .map((token) => {
      if (typeof token.path !== 'string') throw new TypeError('doc-prose-paths: path token 缺 path（scanDocument 形状漂移）')
      return { line: token.line, path: token.path }
    })
}
