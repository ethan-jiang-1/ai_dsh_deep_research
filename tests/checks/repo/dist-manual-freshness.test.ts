// dist-manual-freshness.test.ts — dist-manual-version 的正文新鲜度纯判据（BUG-922 锚点缺席空跑 / BUG-923 源手册缺席静默跳过）。
//
// 负例留证 2026-12-21：BUG-922——修前 distManualBodyProblem 在 '## 一、' 锚点缺席时 indexOf -1 →
// slice(-1) 只比最后一个字符（两侧同为 '\n'）→ 返回 null（PASS）；修后锚点缺席必须 fail-loud。
//
// 负例留证 2026-12-21：BUG-923——修前 sourceText=null 时直接 return null（门禁的 existsSync 分支
// 静默跳过正文比较）→ 源手册被删仍 PASS；修后 sourceText=null 必须 fail-loud 并点名缺席文件。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DIST_MANUAL_BODY_MARKER,
  distManualBodyProblem,
  renderDistManualBody,
} from '../../../checks/lib/repo/dist-manual-body.ts'

const values = {
  version: '0.3.5',
  tarballName: 'dsh-deep-research-pack-0.3.5.tgz',
  dshEngine: '>=0.3.0',
  nodeEngine: '^24.22.3 || >=26.13.1',
}

const source = `${DIST_MANUAL_BODY_MARKER}这是什么\n\n版本 {{version}}，安装包 \`{{tarballName}}\`\n引擎 {{dshEngine}} / {{nodeEngine}}\n`
const manual = renderDistManualBody(source, values)

test('dist-manual 正文判据负控：源手册与生成手册一致时通过（占位符已按当前身份渲染）', () => {
  assert.equal(distManualBodyProblem(source, manual, values), null)
  assert.ok(manual.includes(values.version), '占位符渲染没生效——负控夹具失效')
})

test('BUG-922 dist-manual 正文锚点缺席必须 fail-loud（indexOf -1 不许 slice(-1) 空跑）', () => {
  const renamedSource = source.replace(DIST_MANUAL_BODY_MARKER, '## 1. 这是什么')
  const renamedManual = manual.replace(DIST_MANUAL_BODY_MARKER, '## 1. 这是什么')
  const both = distManualBodyProblem(renamedSource, renamedManual, values)
  assert.notEqual(both, null, '两侧锚点都改名时正文比较不得静默通过')
  assert.match(both ?? '', /锚点/)
  assert.notEqual(distManualBodyProblem(renamedSource, manual, values), null, '只有源侧缺锚点也必须红')
  assert.notEqual(distManualBodyProblem(source, renamedManual, values), null, '只有生成物缺锚点也必须红')
  // 控制：锚点在时正文漂移仍红
  assert.match(distManualBodyProblem(source, `${manual}DRIFT\n`, values) ?? '', /不一致/)
})

test('BUG-923 dist-manual 源手册缺席必须 fail-loud（不许静默跳过正文比较）', () => {
  const problem = distManualBodyProblem(null, manual, values)
  assert.notEqual(problem, null, '源手册缺席时不得 PASS')
  assert.match(problem ?? '', /product-manual\.md/)
  // 负控：源手册在场且一致 → null；在场但漂移 → 原因
  assert.equal(distManualBodyProblem(source, manual, values), null)
  assert.notEqual(distManualBodyProblem(source, `${manual}DRIFT\n`, values), null)
})

// 盘面负控（让本资产以真实 tracked 文件为 oracle，而非只自证纯函数）：真实 product-manual.md 与
// _dist/安装手册.md 在包清单声明的当前版本/引擎下必须正文一致；不一致说明忘了 export-dist。
test('dist-manual 盘面负控：真实源手册与 _dist/安装手册.md 正文一致（当前 pack 版本）', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const pkg = JSON.parse(readFileSync(join(root, 'packages', 'deep-research-pack', 'package.json'), 'utf8')) as {
    readonly version: string
    readonly engines?: { readonly dsh?: string; readonly node?: string }
  }
  const realSource = readFileSync(join(root, 'tools', 'release', 'product-manual.md'), 'utf8')
  const realManual = readFileSync(join(root, '_dist', '安装手册.md'), 'utf8')
  const problem = distManualBodyProblem(realSource, realManual, {
    version: pkg.version,
    tarballName: `dsh-deep-research-pack-${pkg.version}.tgz`,
    dshEngine: pkg.engines?.dsh ?? '',
    nodeEngine: pkg.engines?.node ?? '',
  })
  assert.equal(problem, null, `真实源手册与导出手册漂移：${problem ?? ''}`)
})
