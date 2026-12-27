// tools/record/render-overlay.ts — 从 pack 渲染源码域 overlay（生成物，勿手改；`--check` 供 CLI 校验）。
//
// 渲染与新鲜度校验正本 = checks/lib/shared/overlay-freshness.ts（纯 fs，零子进程，供 verify 门禁与行为探针共用）。
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { OVERLAY_REL_PATH, renderResearchOverlay } from '../../checks/lib/shared/overlay-freshness.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const OUT = join(ROOT, OVERLAY_REL_PATH)
const rendered = renderResearchOverlay(ROOT)

if (process.argv.includes('--check')) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : ''
  if (current !== rendered) {
    console.error('overlay-fresh: tools/record/research.overlay.yml 与 pack 渲染结果不一致——跑 `node tools/record/render-overlay.ts` 重生成')
    process.exit(1)
  }
  console.log('overlay-fresh: tools/record/research.overlay.yml 与 pack 一致')
  process.exit(0)
}
writeFileSync(OUT, rendered)
console.log(`已渲染 ${OUT}（${rendered.split('\n').length} 行）`)
