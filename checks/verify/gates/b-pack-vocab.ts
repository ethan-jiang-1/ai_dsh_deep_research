// b-pack-vocab.ts — Domain B · V7 客户端中文词典禁止词门禁。
import { findBannedClientVocab } from '../../lib/repo/client-vocab.ts'
import { fail, isGateActive, trackedFiles } from '../context.ts'

/**
 * ── client-vocab（禁止用户可见客户端中文词典出现 V7 已退役禁用词）──
 * 正本 = `checks/lib/repo/client-vocab.ts`（零外部依赖词法扫描）；覆盖 tracked locale 词典（zh*.ts / en*.ts）与组件模板（src/client 下全部 .tsx）；
 * 反证：在 `packages/deep-research-pack/src/client/locales/zh-cockpit.ts` 词条写入「研究工作台」→ `pnpm verify --only=client-vocab` 必红；
 * gates.e2e 常驻案例 = `client-vocab-banned-zh`。
 */
export function runClientVocab(): void {
  const gate = 'client-vocab'
  if (!isGateActive(gate)) return

  const localeFiles = trackedFiles({
    gate,
    glob: 'packages/deep-research-pack/src/client/locales/*.ts',
    emptyMsg: '防空语料：未扫描到任何 client 词典——范围被收窄或 git ls-files 失效，fail-loud',
  })
  if (localeFiles === null) return

  const uiFiles = trackedFiles({
    gate,
    glob: 'packages/deep-research-pack/src/client/**/*.tsx',
  })
  if (uiFiles === null) return

  for (const { rel, text } of [...localeFiles, ...uiFiles]) {
    const hits = findBannedClientVocab(text, rel)
    for (const hit of hits) {
      fail(
        gate,
        `${rel}:${hit.line}:${hit.column}: 禁止出现 V7 已退役词汇「${hit.term}」（词条：${hit.snippet}）——请按 V7 术语表替换`,
      )
    }
  }
}
