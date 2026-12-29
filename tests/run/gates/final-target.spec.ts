// final-target 回归 —— 终稿页签的纯折算（keyless）：交付事件折叠 + 地址认领 + 读面定表。
// 反证口径：门的形态只认三个终稿位置（根 / archive / _abandoned），其余路径全拒——
// 认宽了就是把 question/evidence/drafts 漏进终稿面。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { draftInProgress } from '../../../packages/deep-research-pack/src/client/contract/delivery-watch.ts'
import {
  decodeDeliveredReceipt,
  deliveryFromReceipt,
  finalAddressOf,
  finalFamilyPathOf,
  finalPathOf,
  finalPathOfWithin,
  finalReadPlan,
  finalTargetOf,
  finalViewOf,
  finalVersionOfPath,
  watchTargetOf,
  isFinalAddress,
  latestFinalDelivery,
  latestPresentedFinalVersion,
  receiptTargetPresenceOf,
  sessionFileOf,
  shouldOpenFinal,
} from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'

const presented = (files: Array<{ path?: string }>, extra: Record<string, unknown> = {}) => ({
  type: 'deliverables/presented',
  data: { turn: 7, callId: 'call-1', files, ...extra },
})

test('finalPathOf：相对/archive/_abandoned 三位置与绝对路径都折成规范相对路径', () => {
  assert.equal(finalPathOf('drt_x/final.md'), 'drt_x/final.md')
  assert.equal(finalPathOf('archive/drt_x/final.md'), 'archive/drt_x/final.md')
  assert.equal(finalPathOf('_abandoned/drt_x/final.md'), '_abandoned/drt_x/final.md')
  assert.equal(finalPathOf('/Users/me/research-workspace/drt_x/final.md'), 'drt_x/final.md')
  assert.equal(finalPathOf('/Users/me/research-workspace/archive/drt_2026-ai-browser/final.md'), 'archive/drt_2026-ai-browser/final.md')
  assert.equal(finalPathOf('./drt_x/final.md'), 'drt_x/final.md')
  assert.equal(finalPathOf('drt_x\\final.md'), 'drt_x/final.md')
})

test('finalPathOf：非终稿路径一律 null（中间过程不因后缀巧合漏进来）', () => {
  assert.equal(finalPathOf('drt_x/question.md'), null)
  assert.equal(finalPathOf('drt_x/evidence/final.md'), null)
  assert.equal(finalPathOf('drt_x/drafts/final.md'), null)
  assert.equal(finalPathOf('notes/final.md'), null)
  assert.equal(finalPathOf('drt_x/final.md.bak'), null)
  assert.equal(finalPathOf('drt_x/final.md/junk'), null)
  assert.equal(finalPathOf(42), null)
  assert.equal(finalPathOf(undefined), null)
  assert.equal(finalPathOf(''), null)
})

test('latestFinalDelivery：取最后一条终稿交付；同一声明里的非终稿文件被跳过', () => {
  const events = [
    presented([{ path: 'drt_a/audit.md' }, { path: 'drt_a/final.md' }], { callId: 'call-a', turn: 3 }),
    presented([{ path: 'drt_b/final.md' }], { callId: 'call-b', turn: 5 }),
  ]
  assert.deepEqual(latestFinalDelivery(events), { path: 'drt_b/final.md', turn: 5, callId: 'call-b' })
})

test('latestPresentedFinalVersion：认 present 点名里的 final/vN.md，最高版；普通 final.md → null', () => {
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_a/final.md' }])]), null)
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_a/final/v2.md' }, { path: 'drt_a/audit.md' }])]), 2)
  assert.equal(
    latestPresentedFinalVersion([presented([{ path: 'drt_a/final/v1.md' }]), presented([{ path: 'archive/drt_a/final/v3.md' }])]),
    3,
  )
})

test('latestFinalDelivery：只有非终稿 present → null（别的交付不点亮终稿）', () => {
  assert.equal(latestFinalDelivery([presented([{ path: 'drt_a/audit.md' }])]), null)
})

test('latestFinalDelivery：畸形 data / 缺 callId / 非 present 事件 fail-soft', () => {
  assert.equal(latestFinalDelivery([{ type: 'deliverables/presented', data: null }]), null)
  assert.equal(latestFinalDelivery([{ type: 'deliverables/presented', data: { files: 'x' } }]), null)
  assert.equal(latestFinalDelivery([{ type: 'tool/call', data: {} }, 'junk', null]), null)
  assert.deepEqual(
    latestFinalDelivery([presented([{ path: 'drt_a/final.md' }], { turn: 'x', callId: 9 })]),
    { path: 'drt_a/final.md', turn: 0, callId: '' },
  )
})

test('finalReadPlan：读面定表恰三条（终稿 / 审查 / 版本目录）+ 地址目标', () => {
  assert.deepEqual(finalReadPlan('drt_x/final.md'), {
    dir: 'drt_x/', final: 'drt_x/final.md', review: 'drt_x/review.md', versions: 'drt_x/final', target: 'final.md',
  })
  assert.deepEqual(finalReadPlan('archive/drt_x/final.md'), {
    dir: 'archive/drt_x/', final: 'archive/drt_x/final.md', review: 'archive/drt_x/review.md', versions: 'archive/drt_x/final', target: 'final.md',
  })
  assert.equal(finalReadPlan('drt_x/question.md'), null)
})

test('地址：会话域解析 + 认领范围（extension 带只接管终稿）', () => {
  const address = finalAddressOf('sess-1', 'archive/drt_x/final.md')
  assert.ok(address.startsWith('dsh-resource://file/session/'))
  assert.deepEqual(sessionFileOf(address), { sessionId: 'sess-1', path: 'archive/drt_x/final.md' })
  assert.equal(isFinalAddress(address), true)
  assert.equal(isFinalAddress(finalAddressOf('sess-1', 'drt_x/final.md')), true)
  assert.equal(isFinalAddress(finalAddressOf('sess-1', '_abandoned/drt_x/final.md')), true)
  assert.equal(isFinalAddress(finalAddressOf('sess-1', 'drt_x/question.md')), false)
  assert.equal(isFinalAddress(finalAddressOf('sess-1', 'drt_x/drafts/final.md')), false)
  assert.equal(isFinalAddress(finalAddressOf('sess-1', 'notes/final.md')), false)
  // 绝对域不认（页签体只经会话文件面读）
  assert.equal(isFinalAddress('dsh-resource://file/absolute/home/me/drt_x/final.md'), false)
  assert.equal(sessionFileOf('dsh-resource://file/absolute/home/me/x.md'), null)
})

test('地址：编码段往返 + 查询串忽略 + 畸形编码 fail-soft', () => {
  const address = finalAddressOf('sess 1', 'drt_x y/final.md')
  assert.deepEqual(sessionFileOf(address), { sessionId: 'sess 1', path: 'drt_x y/final.md' })
  assert.deepEqual(sessionFileOf(`${address}?line=3`), { sessionId: 'sess 1', path: 'drt_x y/final.md' })
  assert.equal(sessionFileOf('dsh-resource://file/session/sess-1/%E0%A4%A'), null)
  assert.equal(sessionFileOf('dsh-resource://file/session/sess-1'), null)
  assert.equal(sessionFileOf('https://example.com/x.md'), null)
})

test('shouldOpenFinal：有交付 + 未开过 + 焦点不在输入框 → 才开（三条缺一不开）', () => {
  const delivery = { path: 'drt_x/final.md', turn: 3, callId: 'call-1' }
  assert.equal(shouldOpenFinal(delivery, new Set(), 's1', false), true)
  assert.equal(shouldOpenFinal(null, new Set(), 's1', false), false)
  assert.equal(shouldOpenFinal(delivery, new Set(), 's1', true), false)
  assert.equal(shouldOpenFinal(delivery, new Set(['s1:call-1']), 's1', false), false)
  // 去重键吃会话：同一 callId 在别的会话里不冲突
  assert.equal(shouldOpenFinal(delivery, new Set(['s2:call-1']), 's1', false), true)
})

test('draftInProgress：空输入框不算在写（会话打开即聚焦 composer 的实测形态）', () => {
  assert.equal(draftInProgress({ tagName: 'TEXTAREA', value: '' }), false)
  assert.equal(draftInProgress({ tagName: 'TEXTAREA', value: '   ' }), false)
  assert.equal(draftInProgress({ tagName: 'TEXTAREA', value: '写到一半的话' }), true)
  assert.equal(draftInProgress({ tagName: 'INPUT', value: 'x' }), true)
  assert.equal(draftInProgress({ tagName: 'BODY' }), false)
  assert.equal(draftInProgress({ tagName: 'DIV', isContentEditable: true, textContent: '' }), false)
  assert.equal(draftInProgress({ tagName: 'DIV', isContentEditable: true, textContent: '草稿' }), true)
  assert.equal(draftInProgress(null), false)
})

// ── 终稿地址族（读者版；2026-10-23）──

test('终稿地址族：final.md / final/vN / final/readable(-vN) 都折成族路径；非族文件仍拒', () => {
  assert.equal(finalPathOf('drt_x/final/v2.md'), 'drt_x/final/v2.md')
  assert.equal(finalPathOf('archive/drt_x/final/readable.md'), 'archive/drt_x/final/readable.md')
  assert.equal(finalPathOf('drt_x/final/readable-v2.md'), 'drt_x/final/readable-v2.md')
  assert.equal(finalPathOf('drt_x/final/v0.md'), null)
  assert.equal(finalPathOf('drt_x/final/readable-final.md'), null)
  assert.equal(finalPathOf('drt_x/final/other.md'), null)
  assert.equal(finalPathOf('drt_x/drafts/readable-v1.md'), null)
})

test('终稿族读面：同一 bundle 的 final.md/review.md/final/ 不变；地址目标单独作为版本身份', () => {
  for (const [path, target] of [
    ['drt_x/final.md', 'final.md'],
    ['drt_x/final/v2.md', 'final/v2.md'],
    ['drt_x/final/readable.md', 'final/readable.md'],
    ['drt_x/final/readable-v2.md', 'final/readable-v2.md'],
  ] as const) {
    assert.deepEqual(finalReadPlan(path), {
      dir: 'drt_x/', final: 'drt_x/final.md', review: 'drt_x/review.md', versions: 'drt_x/final', target,
    }, path)
  }
  assert.deepEqual(finalReadPlan('archive/drt_x/final/readable-v2.md'), {
    dir: 'archive/drt_x/', final: 'archive/drt_x/final.md', review: 'archive/drt_x/review.md', versions: 'archive/drt_x/final', target: 'final/readable-v2.md',
  })
})

// 负例留证 2026-11-22：BUG-356——旧 finalReadPlan 让所有地址都回 final.md，版本账最高号 v2 顶替已交付 v1。
// 红配方：把 finalTargetOf 的 pinned 分支改回 latestRunVersion（或让 audit 恒为 final.md）→ 下列断言红。
test('BUG-356 地址目标优先：v1 地址 + v2 账 → 仍读 v1；同版本 reader 才展示', () => {
  const v1 = finalReadPlan('drt_x/final/v1.md')
  assert.ok(v1 !== null)
  assert.deepEqual(finalTargetOf(v1, ['v1.md', 'v2.md']), {
    version: 1, audit: 'final/v1.md', reader: null, fallback: false,
  })
  assert.deepEqual(finalTargetOf(v1, ['v1.md', 'v2.md', 'readable-v1.md']), {
    version: 1, audit: 'final/v1.md', reader: 'final/readable-v1.md', fallback: false,
  })
  assert.deepEqual(finalTargetOf(v1, ['v1.md', 'v2.md', 'readable-v2.md']), {
    version: 1, audit: 'final/v1.md', reader: null, fallback: false,
  }, 'v2 的读者版不得冒充 v1（卡判据）')
  // 地址目标缺失也返回 target（调用方走失败态），不返回替代版本。
  assert.deepEqual(finalTargetOf(v1, ['v2.md']), {
    version: 1, audit: 'final/v1.md', reader: null, fallback: false,
  })
})

test('BUG-356 reader 地址：同版本 audit + reader；缺同版本 reader → 只读 audit', () => {
  const readableV1 = finalReadPlan('drt_x/final/readable-v1.md')
  assert.ok(readableV1 !== null)
  assert.deepEqual(finalTargetOf(readableV1, ['v1.md', 'v2.md', 'readable-v1.md']), {
    version: 1, audit: 'final/v1.md', reader: 'final/readable-v1.md', fallback: false,
  })
  assert.deepEqual(finalTargetOf(readableV1, ['v1.md', 'v2.md']), {
    version: 1, audit: 'final/v1.md', reader: 'final/readable-v1.md', fallback: false,
  }, '地址点名的 reader 即便不在账上也按地址读；缺失由读取层报失败')
})

test('BUG-356 通用地址才回退：final.md / readable.md → 最新版本或工作稿', () => {
  const generic = finalReadPlan('drt_x/final.md')
  assert.ok(generic !== null)
  assert.deepEqual(finalTargetOf(generic, ['v1.md', 'v2.md']), {
    version: 2, audit: 'final/v2.md', reader: null, fallback: true,
  })
  assert.deepEqual(finalTargetOf(generic, ['v1.md', 'v2.md', 'readable-v2.md']), {
    version: 2, audit: 'final/v2.md', reader: 'final/readable-v2.md', fallback: true,
  })
  assert.deepEqual(finalTargetOf(generic, []), {
    version: null, audit: 'final.md', reader: null, fallback: true,
  }, '无版本账 → 当前工作稿（既有行为不回退）')
  const genericReader = finalReadPlan('drt_x/final/readable.md')
  assert.ok(genericReader !== null)
  assert.deepEqual(finalTargetOf(genericReader, ['v1.md', 'readable.md']), {
    version: 1, audit: 'final/v1.md', reader: 'final/readable.md', fallback: true,
  })
})

test('交付监听：present 同时带 reader 与 vN → 优先 open reader；只带 vN → open vN', () => {
  assert.deepEqual(
    latestFinalDelivery([presented([{ path: 'drt_x/final/v2.md' }, { path: 'drt_x/final/readable-v2.md' }], { callId: 'c2' })]),
    { path: 'drt_x/final/readable-v2.md', turn: 7, callId: 'c2' },
  )
  assert.deepEqual(
    latestFinalDelivery([presented([{ path: 'drt_x/final/v2.md' }])]),
    { path: 'drt_x/final/v2.md', turn: 7, callId: 'call-1' },
  )
})

test('present 版本：从 reader 的 readable-vN 也能读出 N；readable.md（工作件）不算版本', () => {
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_x/final/readable-v2.md' }])]), 2)
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_x/final/readable.md' }])]), null)
})

test('地址认领：终稿族三位置 + final/ 下 vN/readable 都认；drafts 与别的 final 仍拒', () => {
  for (const path of ['drt_x/final.md', 'drt_x/final/v1.md', 'drt_x/final/readable.md', 'drt_x/final/readable-v1.md']) {
    assert.equal(isFinalAddress(finalAddressOf('sess-1', path)), true, path)
  }
  assert.equal(isFinalAddress(finalAddressOf('sess-1', 'drt_x/drafts/readable-v1.md')), false)
  assert.equal(isFinalAddress(finalAddressOf('sess-1', 'notes/final/v1.md')), false)
  assert.equal(isFinalAddress(finalAddressOf('sess-1', 'drt_x/final/readable-final.md')), false)
})

// 负例留证 2026-11-12：BUG-101——非终稿族 notes/final/v9.md 被当交付版本；
// BUG-103——全历史 max 与最后一条 present 错位。还原法 = 去掉 finalPathOf 过滤 / 改回 max。
test('BUG-101/103 latestPresentedFinalVersion：只认终稿族，且以最后一条含版本的 present 为准', () => {
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'notes/final/v9.md' }])]), null)
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_x/final/v2.md' }]), presented([{ path: 'drt_x/final/v1.md' }])]), 1)
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_x/final/v1.md' }]), presented([{ path: 'drt_x/final/v2.md' }])]), 2)
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_x/final/v1.md' }, { path: 'drt_x/final/v3.md' }])]), 3)
})

// 负例留证 2026-11-13：BUG-116——v2 后 present 无版本 final.md 仍保留 v2；
// BUG-122——notes/drt_x/final.md 被当终稿族。还原法 = 不重置 latest / 后缀直接提取。
test('BUG-116/122 最后一条终稿 present 无版本 → null；嵌套 notes/drafts 不认终稿', () => {
  assert.equal(latestPresentedFinalVersion([presented([{ path: 'drt_x/final/v2.md' }]), presented([{ path: 'drt_x/final.md' }])]), null)
  assert.equal(finalPathOf('notes/drt_x/final.md'), null)
  assert.equal(finalPathOf('drafts/drt_x/final/v2.md'), null)
  assert.equal(finalPathOf('/tmp/notes/drt_x/final.md'), null)
  assert.equal(finalPathOf('drt_x/final.md'), 'drt_x/final.md')
  assert.equal(finalPathOf('archive/drt_x/final.md'), 'archive/drt_x/final.md')
})

test('finalFamilyPathOf：drt_ 必须落在路径段边界，父目录含 drt_ 子串不得折成另一个 run', () => {
  assert.equal(finalFamilyPathOf('/ws/projects/my_drt_workspace/drt_alpha/final/v1.md'), 'drt_alpha/final/v1.md')
  assert.equal(finalFamilyPathOf('/ws/projects/my_drt_workspace/final.md'), null, '父目录 drt_workspace 不得折成 drt_workspace run')
  assert.equal(finalFamilyPathOf('/ws/foo_drt_x/final/v1.md'), null, 'foo_drt_x 不得折成 drt_x')
  assert.equal(finalFamilyPathOf('/ws/notdrt_x/final.md'), null, 'notdrt_x 不得折成 drt_x')
  assert.equal(finalFamilyPathOf('/ws/drt_x/final/brief.json'), 'drt_x/final/brief.json')
})

// 负例留证 2026-11-13：BUG-129——绝对路径根被丢弃，跨 workspace 同 slug 被别名。还原法 = 不含根校验。
test('BUG-129 finalPathOfWithin：绝对路径必须落在 cwd 内，跨 workspace/.. 返回 null', () => {
  const cwd = '/Users/me/research-workspace'
  assert.equal(finalPathOfWithin('/Users/me/research-workspace/drt_x/final.md', cwd), 'drt_x/final.md')
  assert.equal(finalPathOfWithin('/Users/me/research-workspace/archive/drt_x/final.md', cwd), 'archive/drt_x/final.md')
  assert.equal(finalPathOfWithin('/tmp/other-workspace/drt_x/final.md', cwd), null)
  assert.equal(finalPathOfWithin('/Users/me/research-workspace/../other/drt_x/final.md', cwd), null)
  assert.equal(latestFinalDelivery([presented([{ path: '/tmp/other-workspace/drt_x/final.md' }])], cwd), null)
  assert.equal(latestPresentedFinalVersion([presented([{ path: '/tmp/other-workspace/drt_x/final/v9.md' }])], cwd), null)
})

// 负例留证 2026-11-13：D51——会话窗口不含旧 present 时，交付态从窗口读成「未交付」；
// 持久回执 delivered.json 是同一事实。红配方：删掉 deliveryFromReceipt 的兜底接线（只留 present 事件）。
test('deliveryFromReceipt：只认工具回执（version/slug/acceptedAt/gate.PASS），手写形状不冒充', () => {
  // 真实生产者形状：run-accept 的 slug = bundle 目录名（drt_x），驾驶舱传裸 x（BUG-352）。
  const canonical = (over = {}) => ({ version: 1, slug: 'drt_x', acceptedAt: '2026-11-21T00:00:00Z', gate: { status: 'PASS', exit: 0 }, present: { path: 'drt_x/final/v2.md', callId: 'p1', version: 2 }, final: { version: 2 }, ...over })
  assert.deepEqual(deliveryFromReceipt(canonical()), { path: 'drt_x/final/v2.md', turn: 0, callId: 'p1' })
  // 缺 present.path 时用 slug + final.version 合成
  assert.equal(deliveryFromReceipt(canonical({ present: null, final: { version: 3 } }), 'x')?.path, 'drt_x/final/v3.md')
  assert.equal(deliveryFromReceipt(canonical(), 'drt_x')?.path, 'drt_x/final/v2.md', '带前缀的调用方同样归一')
  // BUG-345 现场（lead 手写的 install-only 形态）：不是回执。
  assert.equal(deliveryFromReceipt({ schema: 1, run: 'drt_x', delivered_at: '2026-11-20T22:05:00+08:00', final_copy: 'final/v1.md', presented: ['drt_x/final/v1.md'] }), null)
  // 仿制品：缺 gate / 缺 acceptedAt / slug 不符 → 不冒充。
  assert.equal(deliveryFromReceipt(canonical({ gate: undefined })), null)
  assert.equal(deliveryFromReceipt(canonical({ acceptedAt: '' })), null)
  assert.equal(deliveryFromReceipt(canonical(), 'other'), null)
  assert.equal(deliveryFromReceipt(null), null)
})

// 负例留证 2026-12-03：BUG-512——去掉 final-target.ts decodeDeliveredReceipt 的定位指针检查后，noLocator.ok 返回 true !== false（exit 1）。
test('BUG-512：decodeDeliveredReceipt 拒绝无定位指针回执，且 templates/run/delivered.json 可原样解码', async () => {
  const { readFileSync } = await import('node:fs')
  const path = await import('node:path')
  const noLocator = { version: 1, slug: 'drt_x', acceptedAt: '2026-12-03T00:00:00Z', gate: { status: 'PASS' } }
  assert.equal(decodeDeliveredReceipt(noLocator).ok, false, '缺少 present/final 定位字段的回执不能一边 ok 一边让 deliveryFromReceipt 返回 null')
  assert.equal(deliveryFromReceipt(noLocator, 'x'), null)

  const tplPath = path.join(process.cwd(), 'packages/deep-research-pack/content/templates/run/delivered.json')
  const tpl: unknown = JSON.parse(readFileSync(tplPath, 'utf8'))
  assert.equal(decodeDeliveredReceipt(tpl).ok, true, 'templates/run/delivered.json 必须能通过 decodeDeliveredReceipt')
  assert.ok(deliveryFromReceipt(tpl) !== null, 'templates/run/delivered.json 必须能产出非空 delivery')
})

test('finalVersionOfPath：版本族路径才取版本', () => {
  assert.equal(finalVersionOfPath('drt_x/final/v2.md'), 2)
  assert.equal(finalVersionOfPath('drt_x/final/readable-v2.md'), 2)
  assert.equal(finalVersionOfPath('drt_x/final.md'), null)
  assert.equal(finalVersionOfPath('drt_x/notes/v9.md'), null)
  assert.equal(finalVersionOfPath(undefined), null)
})


// 负例留证 2026-11-22：BUG-364/365/368——空/读失败读者版静默回退、空正文空白渲染。
// 红配方：把 finalViewOf 的 reader/body 互补分支删掉（或永远 view=requested）→ 下列矩阵红。
test('BUG-364/365/368 finalViewOf：互补回退可见 + 双坏失败态', () => {
  assert.deepEqual(finalViewOf({ body: 'ok', reader: 'empty', requested: 'reader' }), { view: 'audit', notice: 'readerEmpty', failure: null })
  assert.deepEqual(finalViewOf({ body: 'ok', reader: 'unreadable', requested: 'reader' }), { view: 'audit', notice: 'readerUnreadable', failure: null })
  assert.deepEqual(finalViewOf({ body: 'ok', reader: 'absent', requested: 'reader' }), { view: 'audit', notice: null, failure: null })
  assert.deepEqual(finalViewOf({ body: 'empty', reader: 'absent', requested: 'reader' }), { view: 'empty', notice: null, failure: 'empty' })
  assert.deepEqual(finalViewOf({ body: 'empty', reader: 'ok', requested: 'reader' }), { view: 'reader', notice: 'auditEmpty', failure: null })
  assert.deepEqual(finalViewOf({ body: 'ok', reader: 'ok', requested: 'audit' }), { view: 'audit', notice: null, failure: null })
  assert.deepEqual(finalViewOf({ body: 'unreadable', reader: 'ok', requested: 'audit' }), { view: 'reader', notice: 'auditUnreadable', failure: null })
  assert.deepEqual(finalViewOf({ body: 'absent', reader: 'ok', requested: 'reader' }), { view: 'reader', notice: 'auditMissing', failure: null })
  assert.deepEqual(finalViewOf({ body: 'empty', reader: 'empty', requested: 'reader' }), { view: 'empty', notice: null, failure: 'empty' })
  assert.deepEqual(finalViewOf({ body: 'unreadable', reader: 'empty', requested: 'audit' }), { view: 'unreadable', notice: null, failure: 'unreadable' })
  assert.deepEqual(finalViewOf({ body: 'absent', reader: 'unreadable', requested: 'reader' }), { view: 'unreadable', notice: null, failure: 'missing' })
})

test('finalViewOf 不变量：view=reader → reader ok；view=audit → body ok；无失败 → 至少一版 ok；提示与视图互补', () => {
  const states = ['ok', 'absent', 'unreadable', 'empty', 'invalid'] as const
  for (const body of states) {
    for (const reader of states) {
      for (const requested of ['reader', 'audit'] as const) {
        const d = finalViewOf({ body, reader, requested })
        const label = `body=${body} reader=${reader} req=${requested}`
        if (d.view === 'reader') assert.equal(reader, 'ok', label)
        if (d.view === 'audit') assert.equal(body, 'ok', label)
        if (d.failure === null) assert.ok(body === 'ok' || reader === 'ok', label)
        if (d.notice === 'readerEmpty' || d.notice === 'readerUnreadable') assert.equal(d.view, 'audit', label)
        if (d.notice === 'auditEmpty' || d.notice === 'auditUnreadable' || d.notice === 'auditMissing') assert.equal(d.view, 'reader', label)
        if (d.failure === 'empty') assert.equal(body, 'empty', label)
      }
    }
  }
})

// 负例留证 2026-11-23：BUG-371——watcher 只盯 audit，reader/draft 更新不触发 stale。
// 红配方：把 watchTargetOf 恒返回 audit → 本组红。
test('BUG-371 watchTargetOf：盯当前显示件（reader/audit/draft）', () => {
  const names = { audit: 'final/v1.md', readerName: 'final/readable-v1.md', draft: 'final.md' }
  assert.equal(watchTargetOf({ view: 'reader', body: 'ok', reader: 'ok', ...names }), 'final/readable-v1.md')
  assert.equal(watchTargetOf({ view: 'audit', body: 'ok', reader: 'ok', ...names }), 'final/v1.md')
  assert.equal(watchTargetOf({ view: 'draft', body: 'ok', reader: 'ok', ...names }), 'final.md')
  assert.equal(watchTargetOf({ view: 'reader', body: 'ok', reader: 'empty', ...names }), 'final/v1.md')
  assert.equal(watchTargetOf({ view: 'reader', body: 'empty', reader: 'ok', ...names }), 'final/readable-v1.md')
  assert.equal(watchTargetOf({ view: 'reader', body: 'absent', reader: 'absent', ...names, readerName: null }), 'final/v1.md')
})

// 负例留证 2026-12-05：BUG-624——finalPathOfWithin 只检 target 在 cwd 下却未用 cwd 相对路径再过 finalPathOf，
// 导致工作区内嵌套目录 /ws/backups/drt_x/final/v1.md、/ws/notes/sub/drt_x/final/v1.md 被错绑为根 drt_x/final/v1.md。
// 红配方：finalPathOfWithin 对 cwd 内绝对路径直接返回尾匹配 relative → 两嵌套例返回 drt_x/final/... 红。
test('BUG-624 finalPathOfWithin：工作区内嵌套子目录 backups/drt_x 与 notes/sub/drt_x 必须返回 null', () => {
  const cwd = '/Users/me/ws'
  assert.equal(finalPathOf('backups/drt_x/final/v1.md'), null)
  assert.equal(finalPathOfWithin('/Users/me/ws/backups/drt_x/final/v1.md', cwd), null)
  assert.equal(finalPathOfWithin('/Users/me/ws/notes/sub/drt_x/final/v1.md', cwd), null)
  assert.equal(latestPresentedFinalVersion([presented([{ path: '/Users/me/ws/backups/drt_x/final/v9.md' }])], cwd), null)
  assert.equal(finalPathOfWithin('/Users/me/ws/drt_x/final/v1.md', cwd), 'drt_x/final/v1.md')
  assert.equal(finalPathOfWithin('/Users/me/ws/archive/drt_x/final/v1.md', cwd), 'archive/drt_x/final/v1.md')
})

// 负例留证 2026-12-13：BUG-799——deliveryFromReceipt 只核回执顶层 slug，present.path 可指向
// drt_evil/ 或 ../secrets.txt，probeFinalAvailability 用别的 run 终稿伪证本 run 已就绪。
// 红配方：删掉 decode/delivery 的 path 归属校验 → 下方跨 bundle/穿越断言变非 null。
test('BUG-799：present.path 必须属于同 slug 终稿族；跨 bundle/穿越拒绝，archive 与 brief 合法', () => {
  const canonical = (path: string, version = 9) => ({
    version: 1 as const,
    slug: 'alpha',
    acceptedAt: '2026-12-13T00:00:00Z',
    gate: { status: 'PASS' as const },
    present: { path, version },
  })
  assert.equal(deliveryFromReceipt(canonical('drt_evil/final/v9.md'), 'alpha'), null, '跨 bundle 终稿不得冒充')
  assert.equal(deliveryFromReceipt(canonical('../secrets.txt'), 'alpha'), null, '路径穿越不得冒充')
  assert.equal(decodeDeliveredReceipt(canonical('drt_evil/final/v9.md')).ok, false)
  assert.equal(deliveryFromReceipt(canonical('archive/drt_alpha/final/v1.md', 1), 'alpha')?.path, 'archive/drt_alpha/final/v1.md')
  assert.equal(deliveryFromReceipt(canonical('/ws/drt_alpha/final/v2.md', 2), 'alpha'), null, 'BUG-1139：delivered.json 拒绝绝对路径')
  assert.equal(deliveryFromReceipt(canonical('drt_alpha/final/brief-v2.json', 2), 'alpha')?.path, 'drt_alpha/final/brief-v2.json')
  assert.equal(deliveryFromReceipt(canonical('drt_beta/final/v1.md', 1), 'alpha'), null, '不同 slug 明确拒绝')
})

// 负例留证 2026-12-20：BUG-879——finalPathOfWithin 只看 normalizedRaw.startsWith('/')，
// Windows `C:\...\drt_x\final\v1.md` 被当相对路径 → finalPathOf 拒（null），全部 Windows 交付失效。
test('BUG-879 finalPathOfWithin/finalPathOf 接受 Windows 盘符绝对路径并按 cwd 限制', () => {
  const cwd = 'C:\\Users\\me\\ws'
  assert.equal(finalPathOfWithin('C:\\Users\\me\\ws\\drt_x\\final\\v1.md', cwd), 'drt_x/final/v1.md')
  assert.equal(finalPathOfWithin('C:\\Users\\me\\ws\\archive\\drt_x\\final.md', cwd), 'archive/drt_x/final.md')
  assert.equal(finalPathOfWithin('C:\\Users\\me\\other\\drt_x\\final\\v1.md', cwd), null, '另一 cwd 不得别名')
  assert.equal(finalPathOfWithin('C:\\Users\\me\\ws\\drt_x\\final\\v1.md', undefined), null, '无 cwd 不猜')
  assert.equal(finalPathOfWithin('/Users/me/ws/drt_x/final/v1.md', '/Users/me/ws'), 'drt_x/final/v1.md', 'POSIX 负控不变')
  assert.equal(finalPathOf('C:\\Users\\me\\ws\\drt_x\\final\\v1.md'), 'drt_x/final/v1.md', 'finalPathOf 绝对盘符也要按终稿族后缀认')
})

// 负例留证 2026-12-21：BUG-899——finalPathOfWithin 只判未剥 ./ 的绝对路径，`./` 前缀绝对路径走 finalPathOf
// 的后缀提取 → 跨 workspace 同 slug 别名成当前 cwd 的 bundle。
test('BUG-899 finalPathOfWithin：./ 前缀的绝对路径也必须走 cwd containment', () => {
  const cwd = '/Users/me/research-workspace'
  assert.equal(finalPathOfWithin('.//other/ws/drt_x/final/v1.md', cwd), null)
  assert.equal(finalPathOfWithin('./drt_x/final/v1.md', cwd), 'drt_x/final/v1.md')
  assert.equal(finalPathOfWithin('.//Users/me/research-workspace/drt_x/final/v1.md', cwd), 'drt_x/final/v1.md')
})

// 负例留证 2026-12-21：BUG-905——finalPathOfWithin 的 Windows containment 大小写敏感。
test('BUG-905 finalPathOfWithin：Windows cwd containment 大小写不敏感', () => {
  assert.equal(finalPathOfWithin('C:\\ws\\drt_x\\final\\v1.md', 'c:\\ws'), 'drt_x/final/v1.md')
  assert.equal(finalPathOfWithin('C:\\WS\\drt_x\\final\\v1.md', 'C:\\ws'), 'drt_x/final/v1.md')
  assert.equal(finalPathOfWithin('C:\\ws\\drt_x\\final\\v1.md', 'C:\\ws'), 'drt_x/final/v1.md')
})

// 负例留证 2026-12-22：BUG-1002 — decodeDeliveredReceipt / deliveryFromReceipt 接受 ../etc slug 与非法 present.version。
test('BUG-1002 decodeDeliveredReceipt / deliveryFromReceipt：拒绝穿越 slug 与非法 present.version', () => {
  const traversal = { version: 1, slug: '../etc', acceptedAt: '2026-01-01', gate: { status: 'PASS' }, final: { version: 1 } }
  assert.equal(decodeDeliveredReceipt(traversal).ok, false)
  assert.equal(deliveryFromReceipt(traversal), null)

  for (const badVersion of [-1, 0, 1.5, 1e100]) {
    const receipt = { version: 1, slug: 'foo', acceptedAt: '2026-01-01', gate: { status: 'PASS' }, present: { version: badVersion }, final: { version: 1 } }
    assert.equal(decodeDeliveredReceipt(receipt).ok, false, `present.version=${String(badVersion)} 必须拒收`)
    assert.equal(deliveryFromReceipt(receipt), null, `deliveryFromReceipt 不得接受 ${String(badVersion)}`)
  }
  const good = { version: 1, slug: 'demo-1', acceptedAt: '2026-01-01', gate: { status: 'PASS' }, present: { version: 2 }, final: { version: 2 } }
  assert.equal(decodeDeliveredReceipt(good).ok, true)
  assert.equal(deliveryFromReceipt(good)?.path, 'drt_demo-1/final/v2.md')
})

// 负例留证 2026-12-22：BUG-1041 — finalPathOf / finalPathOfWithin / isFinalAddress 路径边界一致性。
test('BUG-1041 final-target：拒绝 backups/ 与 %2F 编码分隔符，支持根 cwd 与 .. 折叠', () => {
  assert.equal(finalPathOf('/ws/backups/drt_x/final/v1.md'), null, 'backups/ 非束容器须拒绝')
  assert.equal(finalPathOf('/ws/fixtures/drt_x/final/v1.md'), null, 'fixtures/ 非束容器须拒绝')
  assert.equal(finalPathOfWithin('/drt_x/final/v1.md', '/'), 'drt_x/final/v1.md', '根 cwd / 下不得双斜杠失配')
  assert.equal(isFinalAddress('dsh-resource://file/session/s1/archive%2Fdrt_x/final.md'), false, '段内 %2F 编码分隔符不得误认领')
  assert.equal(isFinalAddress('dsh-resource://file/session/s1/drt_x/final.md'), true)
})

// 负例留证 2026-12-23：BUG-1092 — sessionId 不得含 %2f/%5c 编码分隔符或解码后路径分隔符。
test('BUG-1092 sessionFileOf & parseEvidenceAddress：拒绝 sessionId 中的 %2f/%5c 与 ..', async () => {
  const { parseEvidenceAddress } = await import('../../../packages/deep-research-pack/src/lib/run/evidence-card.ts')
  for (const badId of ['a%2Fb', 'a%5Cb', '..', '.', 'a%00b']) {
    assert.equal(sessionFileOf(`dsh-resource://file/session/${badId}/drt_x/final.md`), null, `sessionFileOf 必须拒绝 ${badId}`)
    assert.equal(parseEvidenceAddress(`dsh-resource://file/session/${badId}/drt_x/evidence/e1.md`), null, `parseEvidenceAddress 必须拒绝 ${badId}`)
  }
})

// 负例留证 2026-12-23：BUG-1139 — 交付回执拒绝 <slug> 占位符、工作区外绝对路径与 %00。
test('BUG-1139: delivered receipt rejects <slug> placeholder, out-of-workspace absolute path, and %00', async () => {
  const { decodeDeliveredReceiptWithOptions } = await import('../../../packages/deep-research-pack/src/lib/run/run-delivery.ts')
  const tmpl = { version: 1, slug: '<slug>', acceptedAt: '2026-01-01', gate: { status: 'PASS' }, final: { version: 1 } }
  assert.equal(decodeDeliveredReceipt(tmpl).ok, false)
  assert.equal(deliveryFromReceipt(tmpl), null)
  assert.equal(decodeDeliveredReceiptWithOptions(tmpl, { allowTemplate: true }).ok, true)
  assert.equal(decodeDeliveredReceipt({
    version: 1, slug: 'foo', acceptedAt: '2026-01-01', gate: { status: 'PASS' },
    present: { path: '/etc/evil/drt_foo/final/v1.md' },
  }).ok, false)
  assert.equal(sessionFileOf('dsh-resource://file/session/s1/drt_a/final%00.md'), null)
})

test('receiptTargetPresenceOf：统一判定根 final.md、账本版本、readable-vN 与不可读未知态', () => {
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'drt_demo/final.md',
    declaredVersion: null,
    hasRootFinal: true,
    finalDirState: 'absent',
    finalFileNames: [],
  }), 'present')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'drt_demo/final.md',
    declaredVersion: null,
    hasRootFinal: false,
    finalDirState: 'ok',
    finalFileNames: ['v1.md'],
  }), 'missing')
  assert.equal(receiptTargetPresenceOf({
    slug: 'drt_demo',
    declaredPath: 'drt_demo/final/readable-v2.md',
    declaredVersion: 2,
    hasRootFinal: true,
    finalDirState: 'ok',
    finalFileNames: new Set(['v2.md', 'readable-v2.md']),
  }), 'present')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'drt_demo/final/readable-v2.md',
    declaredVersion: 2,
    hasRootFinal: true,
    finalDirState: 'ok',
    finalFileNames: ['v2.md'],
  }), 'missing')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'drt_demo/final/v2.md',
    declaredVersion: 2,
    hasRootFinal: false,
    finalDirState: 'ok',
    finalFileNames: ['readable-v2.md'],
  }), 'missing')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'drt_demo/final/v2.md',
    declaredVersion: 2,
    hasRootFinal: true,
    finalDirState: 'unreadable',
    finalFileNames: [],
  }), 'unknown')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: null,
    declaredVersion: null,
    hasRootFinal: false,
    finalDirState: 'ok',
    finalFileNames: [],
  }), 'untargeted')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'drt_demo/final.md',
    declaredVersion: 2,
    hasRootFinal: true,
    finalDirState: 'ok',
    finalFileNames: ['v1.md'],
  }), 'missing')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'final/v2.md',
    declaredVersion: null,
    hasRootFinal: false,
    finalDirState: 'ok',
    finalFileNames: ['v2.md'],
  }), 'present')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: '/ws/final/drt_demo/final.md',
    declaredVersion: null,
    hasRootFinal: true,
    finalDirState: 'ok',
    finalFileNames: [],
  }), 'present')
  assert.equal(receiptTargetPresenceOf({
    slug: 'demo',
    declaredPath: 'foo_drt_demo/final.md',
    declaredVersion: null,
    hasRootFinal: true,
    finalDirState: 'ok',
    finalFileNames: [],
  }), 'untargeted')
})
