// html-views.spec.ts — V6.1 R1：final/ 内 HTML 视图载体的类型发现纯函数 + artifact policy 登记。
//
// 负例留证 2026-12-10：终稿页签视图模型无 html 位——lead 交付后补写的 report-v1.html
// 完全不可见（issue 2026-12-10-v61-final-file-surfacing；研究题 final-file-surfacing）。
// 红配方：删 src/client/research-final/html-views.ts；或从 artifactPolicyOf 移除 final/*.html 条目
// （readArtifact 对 brief.json 同款 json-only 校验会退回 invalid）。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'vitest'
import assert from 'node:assert/strict'

// 负例留证 2026-12-20：BUG-886——发现用 i 的 endsWith 收任意 .html，policy 却只认 ASCII 大写的
// /^final\/[A-Za-z0-9_.-]+\.html$/，中文/大写合规文件名发现后被判 invalid。改为同一个 isHtmlViewFileName。
test('BUG-886 盘面正本：final/*.html 读取策略含非 ASCII/大写，与发现同源', async () => {
  const { artifactPolicyOf, isHtmlViewFileName } = await import('../../../../packages/deep-research-pack/src/lib/run/artifact-read.ts')
  // 源级同源守卫：发现 filter 必须复用 policy 的同一 helper，不再出现两套命名语法。
  const viewsSource = readFileSync(fileURLToPath(new URL('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts', import.meta.url)), 'utf8')
  assert.match(viewsSource, /names\.filter\(isHtmlViewFileName\)/, 'htmlViewNamesOf 必须复用 isHtmlViewFileName')
  assert.equal(isHtmlViewFileName('报告-v1.html'), true)
  assert.equal(isHtmlViewFileName('Report.HTML'), true)
  assert.deepEqual(artifactPolicyOf('final/报告-v1.html'), { nonEmpty: true, json: false })
  assert.deepEqual(artifactPolicyOf('final/Report.HTML'), { nonEmpty: true, json: false })
  assert.equal(artifactPolicyOf('final/../evil.html'), null, '仍拒绝路径穿越')
})

test('V6.1 R1 artifactPolicyOf：final/*.html 登记（非空、非 JSON）', async () => {
  const { artifactPolicyOf } = await import('../../../../packages/deep-research-pack/src/lib/run/artifact-read.ts')
  assert.deepEqual(artifactPolicyOf('final/report-v1.html'), { nonEmpty: true, json: false }, '本例惯例 report-vN.html 必须登记')
  assert.deepEqual(artifactPolicyOf('final/report-v2.html'), { nonEmpty: true, json: false })
  assert.deepEqual(artifactPolicyOf('final/brief-v1.html'), { nonEmpty: true, json: false }, '任意 final/*.html 泛化登记')
  assert.equal(artifactPolicyOf('final/sub/page.html'), null, '非 final 直属文件不登记（fail-loud 保留）')
  assert.equal(artifactPolicyOf('evidence/x.html'), null)
})

test('V6.1 R1 htmlViewNamesOf：发现 final/ 内任意 *.html；版本序最新在前；非 html 排除', async () => {
  const { htmlViewNamesOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  assert.deepEqual(
    htmlViewNamesOf(['v1.md', 'readable-v1.md', 'brief.json', 'report-v1.html', 'report-v2.html', 'readme.txt']),
    ['report-v2.html', 'report-v1.html'],
    '按版本号新的在前（v2 > v1）',
  )
  assert.deepEqual(htmlViewNamesOf(['visual.html', 'v1.md']), ['visual.html'], '无版本号的 html 也算载体（按名排序兜底）')
  assert.deepEqual(htmlViewNamesOf(['v1.md', 'brief.json']), [], '无 html → 空数组')
  assert.deepEqual(htmlViewNamesOf([]), [])
})

// 负例留证 2026-12-20：BUG-886——brief-status 恒取 htmlViews[0]，切换 v1 仍读 v2 的 HTML。
test('BUG-886 htmlViewNameForVersion：同版本优先，无同版本回退最新', async () => {
  const { htmlViewNameForVersion } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  const names = ['v1.md', 'v2.md', 'report-v1.html', 'report-v2.html', '附注.html']
  assert.equal(htmlViewNameForVersion(names, 1), 'report-v1.html')
  assert.equal(htmlViewNameForVersion(names, 2), 'report-v2.html')
  assert.equal(htmlViewNameForVersion(names, 3), 'report-v2.html', '无同版本回退最新')
  assert.equal(htmlViewNameForVersion(names, null), 'report-v2.html')
  assert.equal(htmlViewNameForVersion(['v1.md'], 1), null)
})

test('V6.1 R1 finalViewSetSignature：视图集合签名（类型级变化检测的事实底座）', async () => {
  const { finalViewSetSignatureOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  const base = ['v1.md', 'readable-v1.md', 'brief.json']
  const sig1 = finalViewSetSignatureOf(base)
  assert.equal(typeof sig1, 'string')
  // 同集合 → 同签名（顺序无关）
  assert.equal(finalViewSetSignatureOf([...base].reverse()), sig1)
  // 新增 html → 签名变（类型级变化）
  assert.notEqual(finalViewSetSignatureOf([...base, 'report-v1.html']), sig1)
  // 新版本文件 → 签名变
  assert.notEqual(finalViewSetSignatureOf([...base, 'v2.md']), sig1)
  // brief 移除 → 签名变
  assert.notEqual(finalViewSetSignatureOf(['v1.md', 'readable-v1.md']), sig1)
  // 空 → 稳定
  assert.equal(finalViewSetSignatureOf([]), finalViewSetSignatureOf([]))
})

// 负例留证 2026-12-25：BUG-1229 — 同版本 HTML 视图排序/签名/择优顺序无关且确定。
test('BUG-1229: same-version HTML views sort/signature/selection are deterministic and order-independent', async () => {
  const { finalViewSetSignatureOf, htmlViewNameForVersion, htmlViewNamesOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/html-views.ts')
  const a = ['report-v1.html', 'dashboard-v1.html']
  const b = [...a].reverse()
  assert.deepEqual(htmlViewNamesOf(a), ['dashboard-v1.html', 'report-v1.html'])
  assert.deepEqual(htmlViewNamesOf(b), htmlViewNamesOf(a))
  assert.equal(finalViewSetSignatureOf(a), finalViewSetSignatureOf(b))
  assert.equal(htmlViewNameForVersion(a, 1), 'dashboard-v1.html')
  assert.equal(htmlViewNameForVersion(b, 1), 'dashboard-v1.html')
})
