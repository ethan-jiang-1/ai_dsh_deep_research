// run-receipt 回归 — 交付回执（delivered/manifest/acceptance）的纯生成、present 选择与哈希校验。
// 回执是 ops 生成物：必须无绝对路径（否则自己踩 D28 卫生门）、manifest 不自我引用、接受旧 bundle
// 只写 acceptance 不补新契约文件。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import {
  READ_ORDER, buildDelivered, buildManifest, corpusRootLabel, pickPresented, receiptProblems,
  manualEvidenceOf, renderAcceptance, repairReceiptPaths, shouldWriteReceipts, sha256Of, sha256Text, withManualEvidence,
} from '../../../checks/lib/shared/run-receipt.ts'
import { freezesInLogs, scanWitnessLogs } from '../../../checks/lib/shared/node-gate-session-gates.ts'
import { hygieneOf } from '../../../checks/lib/gates/schema-scan-core.ts'

interface ParsedReceipt {
  present: {
    path: string | null
    unportable?: boolean
  }
}

interface ManifestFileEntry {
  path: string
  role: string
  sha256: string | null
}


const marked = (body: string) => `<!-- manual-walkthrough:start -->\n${body}\n<!-- manual-walkthrough:end -->`

const makeRoot = () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-receipt-'))
  return { base, dir, cleanup: () => {
    if (dirname(dir) !== base || !basename(dir).startsWith('dsh-receipt-')) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  } }
}

const writeBundle = (root: string, { legacy = false }: { legacy?: boolean } = {}) => {
  const b = join(root, 'drt_x')
  mkdirSync(join(b, 'final'), { recursive: true })
  mkdirSync(join(b, 'evidence'), { recursive: true })
  if (!legacy) writeFileSync(join(b, 'run.md'), '# Run\n- contract: 2026-10-23\n- phase: accepted\n- next: none\n')
  writeFileSync(join(b, 'question.md'), '# Q\n')
  writeFileSync(join(b, 'final.md'), '# Final\n')
  writeFileSync(join(b, 'final', 'v1.md'), '# v1\n')
  writeFileSync(join(b, 'final', 'v2.md'), '# v2\n')
  writeFileSync(join(b, 'audit.md'), '# Audit — drt_x\n\nCRITICAL 0 / MAJOR 1\n')
  writeFileSync(join(b, 'evidence', 'e1.md'), '# E\n')
  return b
}

test('pickPresented：取最新版本化 present，不被先出现的旧版本抢走', () => {
  const events = [
    { path: 'drt_x/final/v1.md', version: 1, callId: 'p1', time: 100 },
    { path: 'drt_x/final.md', version: null, callId: 'p2', time: 200 },
    { path: 'drt_x/final/v2.md', version: 2, callId: 'p3', time: 300 },
  ]
  const p = pickPresented(events)
  assert.ok(p !== null)
  assert.equal(p.path, 'drt_x/final/v2.md')
  assert.equal(p.version, 2)
  assert.equal(p.callId, 'p3')
  assert.equal(pickPresented([]), null)
})

test('corpusRootLabel：$DSH_HOME 下写可复算形式；自定义根不泄绝对路径', () => {
  assert.equal(corpusRootLabel('/h/sessions', { home: '/h' }), '$DSH_HOME/sessions')
  assert.equal(corpusRootLabel('/h/sessions/g1', { home: '/h' }), '$DSH_HOME/sessions/g1')
  const custom = corpusRootLabel('/somewhere/else/sessions', { home: '/h' })
  assert.equal(custom.startsWith('/'), false, `不得写裸绝对路径：${custom}`)
  assert.ok(custom.includes('sessions'))
  assert.equal(corpusRootLabel('/h/sessions', { home: null }), 'sessions')
})

test('receiptProblems：哈希匹配 → 无问题；篡改 final/audit → 各自报红；坏 JSON → 报红', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    // 2026-11-24（BUG-425）：回执 schema 是合同的一部分（version/slug/acceptedAt/gate.status），
    // 门禁复用 pack 解码器后，这份夹具必须给出完整回执——旧夹具缺 acceptedAt/gate 属「schema 外」。
    const delivered = {
      version: 1,
      slug: 'drt_x',
      acceptedAt: '2026-11-24T00:00:00Z',
      gate: { status: 'PASS', exit: 0 },
      final: { version: 2, sha256: sha256Of(join(b, 'final', 'v2.md')) },
      audit: { critical: 0, sha256: sha256Of(join(b, 'audit.md')) },
    }
    writeFileSync(join(b, 'delivered.json'), JSON.stringify(delivered, null, 2))
    assert.deepEqual(receiptProblems(b).problems, [])

    writeFileSync(join(b, 'final', 'v2.md'), '# v2 改了\n')
    assert.ok(receiptProblems(b).problems.some(p => /final|哈希/.test(p)))

    writeFileSync(join(b, 'final', 'v2.md'), '# v2\n')
    writeFileSync(join(b, 'audit.md'), '# Audit — drt_x\n\nCRITICAL 1 / MAJOR 0\n')
    assert.ok(receiptProblems(b).problems.some(p => /audit|哈希/.test(p)))

    writeFileSync(join(b, 'delivered.json'), '{not json')
    assert.ok(receiptProblems(b).problems.some(p => /不可解析|JSON/.test(p)))
  } finally { cleanup() }
})

test('buildDelivered/buildManifest/renderAcceptance：回执无绝对路径，manifest 不自我引用', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    const stamp = '2026-10-23T10:00:00.000Z'
    const delivered = buildDelivered({
      slug: 'drt_x', bundleDir: b, corpusRoot: '$DSH_HOME/sessions', acceptedAt: stamp,
      presented: [{ path: 'drt_x/final/v1.md', version: 1, callId: 'p1', time: 1 }, { path: 'drt_x/final/v2.md', version: 2, callId: 'p3', time: 3 }],
    })
    // 写盘序 = 真实 CLI 序：delivered 先落，manifest 才把它列进文件表。
    writeFileSync(join(b, 'delivered.json'), JSON.stringify(delivered, null, 2))
    const manifest = buildManifest({ slug: 'drt_x', bundleDir: b, contract: '2026-10-23', generatedAt: stamp })
    writeFileSync(join(b, 'manifest.json'), JSON.stringify(manifest, null, 2))
    writeFileSync(join(b, 'acceptance.md'), renderAcceptance({
      slug: 'drt_x', stamp, critical: 0, finalVersion: 2,
      present: { path: 'drt_x/final/v2.md' }, corpusRoot: '$DSH_HOME/sessions',
    }))

    assert.equal(delivered.final.version, 2)
    assert.ok(delivered.present !== null)
    assert.equal(delivered.present.path, 'drt_x/final/v2.md', '回执记最新版本化 present，不记 v1')
    assert.equal(delivered.sessions, '$DSH_HOME/sessions')
    assert.equal(manifest.contract, '2026-10-23')
    assert.equal(manifest.readOrder[0], 'run.md')
    assert.equal(manifest.files.some(f => f.path === 'manifest.json'), false)
    assert.equal(manifest.files.some(f => f.path === 'acceptance.md'), false, 'acceptance 在 manifest 之后生成，不自我列入')
    assert.ok(manifest.files.some(f => f.path === 'delivered.json' && f.role === 'delivery-receipt'))

    // 回执四件 + bundle 内容必须过 D28 卫生（生成物不得自带绝对路径）
    assert.deepEqual(hygieneOf(b).filter(c => c.includes('绝对路径')), [])
    const raw = ['delivered.json', 'manifest.json', 'acceptance.md']
      .map(f => readFileSync(join(b, f), 'utf8')).join('\n')
    assert.equal(raw.includes(dir), false, '回执不得写入临时根绝对路径')
  } finally { cleanup() }
})

test('buildDelivered：present 是绝对路径（vendor 真实语义）→ 归一化为 drt_<slug>/ 相对标签', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    const delivered = buildDelivered({
      slug: 'drt_x', bundleDir: b, corpusRoot: '$DSH_HOME/sessions', acceptedAt: '2026-10-23T10:00:00.000Z',
      presented: [
        { path: join(b, 'final', 'v1.md'), version: 1, callId: 'p1', time: 1 },
        { path: join(b, 'final', 'v2.md'), version: 2, callId: 'p3', time: 3 },
      ],
    })
    assert.ok(delivered.present !== null)
    assert.equal(delivered.present.path, 'drt_x/final/v2.md', '绝对 present 必须归一化为工作区相对标签')
    assert.equal(delivered.present.unportable, undefined, 'bundle 内 present 不得标 unportable')
    assert.equal(JSON.stringify(delivered).includes(b), false, '回执不得自带临时根绝对路径')
  } finally { cleanup() }
})

test('buildDelivered：present 在 bundle 外 → path null + unportable（交付侧必须拒收）', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    const delivered = buildDelivered({
      slug: 'drt_x', bundleDir: b, corpusRoot: '$DSH_HOME/sessions', acceptedAt: '2026-10-23T10:00:00.000Z',
      presented: [{ path: join(dir, 'elsewhere', 'report.md'), version: 1, callId: 'p1', time: 1 }],
    })
    assert.ok(delivered.present !== null)
    assert.equal(delivered.present.path, null, 'bundle 外路径不得进回执')
    assert.equal(delivered.present.unportable, true, '必须显式标 unportable，交给调用方拒收')
  } finally { cleanup() }
})

test('repairReceiptPaths：旧回执的 bundle 内绝对 present → 相对标签，并清掉可再生的 acceptance/node-gate', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'delivered.json'), JSON.stringify({
      version: 1, slug: 'drt_x', present: { path: join(b, 'final', 'v2.md'), callId: 'p1', version: 2 },
    }, null, 2) + '\n')
    writeFileSync(join(b, 'acceptance.md'), '# Acceptance\n\n/Users/alice/...\n')
    writeFileSync(join(b, 'node-gate.md'), '# Gate\n\n/Users/alice/...\n')
    const r = repairReceiptPaths(b)
    assert.equal(r.ok, true)
    const receipt = JSON.parse(readFileSync(join(b, 'delivered.json'), 'utf8')) as ParsedReceipt
    assert.equal(receipt.present.path, 'drt_x/final/v2.md')
    assert.equal(existsSync(join(b, 'acceptance.md')), false)
    assert.equal(existsSync(join(b, 'node-gate.md')), false)
    assert.equal(readFileSync(join(b, 'delivered.json'), 'utf8').includes(dir), false)
    const again = repairReceiptPaths(b)
    assert.equal(again.ok, true)
    assert.deepEqual(again.actions, [])
  } finally { cleanup() }
})

test('repairReceiptPaths：bundle 外绝对 present → path null + unportable（不伪造可移植性）', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'delivered.json'), JSON.stringify({
      version: 1, slug: 'drt_x', present: { path: join(dir, 'elsewhere', 'drt_x', 'final', 'v2.md'), callId: 'p1', version: 2 },
    }, null, 2) + '\n')
    const r = repairReceiptPaths(b)
    assert.equal(r.ok, true)
    const receipt = JSON.parse(readFileSync(join(b, 'delivered.json'), 'utf8')) as ParsedReceipt
    assert.equal(receipt.present.path, null)
    assert.equal(receipt.present.unportable, true)
  } finally { cleanup() }
})

test('repairReceiptPaths：坏 delivered.json 不删任何文件（fail-loud、零修改）', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'delivered.json'), '{broken')
    writeFileSync(join(b, 'acceptance.md'), '# Acceptance\n')
    writeFileSync(join(b, 'node-gate.md'), '# Gate\n')
    const r = repairReceiptPaths(b)
    assert.equal(r.ok, false)
    assert.ok(r.reason !== undefined)
    assert.match(r.reason, /JSON|解析/)
    assert.equal(readFileSync(join(b, 'delivered.json'), 'utf8'), '{broken')
    assert.equal(existsSync(join(b, 'acceptance.md')), true, '坏回执时不得顺手删可再生产物')
    assert.equal(existsSync(join(b, 'node-gate.md')), true)
  } finally { cleanup() }
})

test('buildManifest：extra 在落盘前登记 delivered.json（先文本哈希、后写盘的时序形态）', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    const deliveredText = JSON.stringify({ version: 1, slug: 'drt_x' }, null, 2) + '\n'
    const manifest = buildManifest({
      slug: 'drt_x', bundleDir: b, contract: '2026-10-23', generatedAt: '2026-10-23T10:00:00.000Z',
      extra: [{ path: 'delivered.json', role: 'delivery-receipt', sha256: sha256Text(deliveredText) }],
    })
    const entry = manifest.files.find(f => f.path === 'delivered.json')
    assert.equal(entry?.role, 'delivery-receipt')
    assert.equal(entry?.sha256, sha256Text(deliveredText))
  } finally { cleanup() }
})

test('shouldWriteReceipts：有 run.md 才写新契约回执；旧 bundle 只留 acceptance', () => {
  const a = makeRoot()
  const b = makeRoot()
  try {
    assert.equal(shouldWriteReceipts(writeBundle(a.dir)), true)
    assert.equal(shouldWriteReceipts(writeBundle(b.dir, { legacy: true })), false)
  } finally { a.cleanup(); b.cleanup() }
})

test('READ_ORDER 首项是 run.md（读序与手册逐字一致的单点）', () => {
  assert.equal(READ_ORDER[0], 'run.md')
  assert.ok(READ_ORDER.includes('journal.md（尾部 3–5 条）'))
})

test('deliveryGate 消费回执：哈希匹配不红；present 后改 final/vN → RED', async () => {
  const { deliveryGate } = await import('../../../checks/lib/gates/node-gate-delivery-gate.ts')
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'review.md'), 'readiness: PASS\n')
    writeFileSync(join(b, 'audit.md'), [
      '# Evidence Audit — drt_x', '', '## 概要', '',
      '| 检查 | 结果 |', '|---|---|', '| 发现 | CRITICAL 0 · MAJOR 1 · INFO 0 |', '',
      '## CRITICAL', '', '（无）', '',
    ].join('\n'))
    const delivered = buildDelivered({
      slug: 'drt_x', bundleDir: b, corpusRoot: '$DSH_HOME/sessions', acceptedAt: '2026-10-23T10:00:00.000Z',
      presented: [{ path: 'drt_x/final/v2.md', version: 2, callId: 'p3', time: 3 }],
    })
    writeFileSync(join(b, 'delivered.json'), JSON.stringify(delivered, null, 2))
    assert.equal(deliveryGate(b).status, 'PASS')
    writeFileSync(join(b, 'final', 'v2.md'), '# 交付后被改\n')
    const red = deliveryGate(b)
    assert.equal(red.status, 'RED')
    assert.match(red.detail, /回执|哈希/)
  } finally { cleanup() }
})

test('reader 绑定：manifest 记 reader-final 角色，delivered 记 readable 哈希，篡改 → 红', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'final', 'readable-v2.md'), '# Reader v2\n')
    const stamp = '2026-10-23T10:00:00.000Z'
    const delivered = buildDelivered({
      slug: 'drt_x', bundleDir: b, corpusRoot: '$DSH_HOME/sessions', acceptedAt: stamp,
      presented: [{ path: 'drt_x/final/v2.md', version: 2, callId: 'p3', time: 3 }],
    })
    assert.deepEqual(delivered.readable, {
      path: 'final/readable-v2.md',
      sha256: sha256Of(join(b, 'final', 'readable-v2.md')),
    })
    writeFileSync(join(b, 'delivered.json'), JSON.stringify(delivered, null, 2))
    const manifest = buildManifest({ slug: 'drt_x', bundleDir: b, contract: '2026-10-23', generatedAt: stamp })
    assert.ok(manifest.files.some(f => f.path === 'final/readable-v2.md' && f.role === 'reader-final'))
    assert.deepEqual(receiptProblems(b).problems, [])

    writeFileSync(join(b, 'final', 'readable-v2.md'), '# Reader changed\n')
    assert.ok(receiptProblems(b).problems.some(p => /readable-v2\.md.*哈希|读者版被改/.test(p)))
  } finally { cleanup() }
})

test('manifest 带 schema 与有效契约日期：新形态取 created，不让快照丢版本/时间', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = join(dir, 'drt_s')
    mkdirSync(b, { recursive: true })
    writeFileSync(join(b, 'run.md'), '# Run\n- schema: 2\n- created: 2026-10-28\n- phase: delivery\n- next: none\n')
    const manifest = buildManifest({ slug: 'drt_s', bundleDir: b, contract: '2026-10-28', schema: 2, generatedAt: '2026-10-28T00:00:00.000Z' })
    assert.equal(manifest.schema, 2)
    assert.equal(manifest.contract, '2026-10-28')
    const legacy = buildManifest({ slug: 'drt_s', bundleDir: b, contract: '2026-10-23', generatedAt: '2026-10-23T00:00:00.000Z' })
    assert.equal(legacy.schema, null, '未传 schema（旧形态）→ null，不冒充整数契约')
  } finally { cleanup() }
})

// 负例留证 2026-11-11：BUG-062——修复前 --repair 把 acceptance.md 当纯可再生产物删除，
// run-accept 重跑也无条件覆盖；人工走查（L4 ③④ 唯一载体）静默丢失。还原法 = 删掉
// manualEvidenceOf / withManualEvidence 与 repair 的保留分支。
test('BUG-062 repairReceiptPaths：含人工走查节时只保留该节，不删除', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'delivered.json'), JSON.stringify({
      version: 1, slug: 'drt_x', present: { path: join(b, 'final', 'v2.md'), callId: 'p1', version: 2 },
    }, null, 2) + '\n')
    writeFileSync(join(b, 'acceptance.md'), '# Acceptance\n\n/Users/alice/secret\n\n## 人工走查\n\n- ③ HITL 之间无 ask（记录人：ops）\n- ④ 中断后恢复（记录人：ops）\n')
    const r = repairReceiptPaths(b)
    assert.equal(r.ok, true)
    assert.equal(existsSync(join(b, 'acceptance.md')), true, '人工走查载体不得被删')
    const kept = readFileSync(join(b, 'acceptance.md'), 'utf8')
    assert.match(kept, /③ HITL 之间无 ask/)
    assert.match(kept, /④ 中断后恢复/)
    assert.equal(kept.includes('/Users/alice/secret'), false, '旧机械回执的本机路径仍被清掉')
    assert.ok(r.actions.some(a => a.includes('保留人工走查')), r.actions.join('；'))
  } finally { cleanup() }
})

test('BUG-062 withManualEvidence：重跑验收把旧人工节拼回新回执；无人工节时原样', () => {
  const generated = '# Acceptance\n\n## 检查\n\n- PASS\n'
  const existing = '# Acceptance\n\n## 人工走查\n\n- ③ 已走查\n'
  const merged = withManualEvidence(generated, existing)
  assert.ok(merged.includes('## 检查'))
  assert.ok(merged.includes('## 人工走查'))
  assert.ok(merged.includes('③ 已走查'))
  assert.equal(withManualEvidence(generated, '# Acceptance\n'), generated)
  assert.equal(manualEvidenceOf(existing), marked('## 人工走查\n\n- ③ 已走查'))
  assert.equal(manualEvidenceOf('# Acceptance\n\n## 人工走查\n'), null, '空节不算证据')
})

// 负例留证 2026-11-12：BUG-078——相对 `..` present 修复前被原样保留（ok=true/actions=[]）；
// 修复后必须 null + unportable（回执不指向 bundle 外）。还原法 = portableBundlePath 相对分支原样返回。
test('BUG-078 repairReceiptPaths：相对 `..` present → null + unportable，不保留外部指针', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'delivered.json'), JSON.stringify({
      version: 1, slug: 'drt_x', present: { path: '../other/final/v1.md', callId: 'p1', version: 1 },
    }, null, 2) + '\n')
    const r = repairReceiptPaths(b)
    assert.equal(r.ok, true)
    const receipt = JSON.parse(readFileSync(join(b, 'delivered.json'), 'utf8')) as ParsedReceipt
    assert.equal(receipt.present.path, null)
    assert.equal(receipt.present.unportable, true)
    assert.ok(r.actions.some(a => a.includes('present')), r.actions.join('；'))
  } finally { cleanup() }
})

// 负例留证 2026-11-13：BUG-145——人工走查内含 ## 标题被当节尾，重跑/repair 静默丢整节/尾部。
// 还原法 = manualEvidenceOf 在任意 /^##\s/ 处截断。
test('BUG-145 人工走查内含二级标题：完整保留到 EOF（或已知节前）', () => {
  const inside = '## 人工走查\n\n## 检查记录\n\n已核。'
  assert.equal(manualEvidenceOf(inside), marked('## 人工走查\n\n## 检查记录\n\n已核。'))
  const tail = '## 人工走查\n\n### 检查\n\n- 项1\n\n## 附注\n\n其它。'
  assert.equal(manualEvidenceOf(tail), marked('## 人工走查\n\n### 检查\n\n- 项1\n\n## 附注\n\n其它。'))
  assert.match(withManualEvidence('# Acceptance\n\nmech\n', inside), /## 检查记录\n\n已核。/)
  assert.match(withManualEvidence('# Acceptance\n\nmech\n', tail), /## 附注\n\n其它。/)
})

// 负例留证 2026-11-13：BUG-154——manifest 角色表漏协议件、review//waves/ 证据不入清单。
test('BUG-154 manifest：protocol 角色 + review/waves/protocol 目录带 sha256 入清单', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'protocol.json'), '{}\n')
    writeFileSync(join(b, 'protocol-audit.md'), '# audit\n')
    mkdirSync(join(b, 'review'), { recursive: true })
    writeFileSync(join(b, 'review', 'claims.json'), '[]\n')
    writeFileSync(join(b, 'review', 'verdicts-r1.json'), '[]\n')
    mkdirSync(join(b, 'waves'), { recursive: true })
    writeFileSync(join(b, 'review', 'readiness.json'), '{"version":2,"readiness":"PASS","counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0}}\n')
    writeFileSync(join(b, 'waves', 'w1.json'), '{}\n')
    mkdirSync(join(b, 'protocol'), { recursive: true })
    writeFileSync(join(b, 'protocol', 'v1.json'), '{}\n')
    const manifest = buildManifest({ slug: 'x', bundleDir: b, contract: '2026-11-13', generatedAt: '2026-11-13T00:00:00+08:00' })
    const files = manifest.files as ManifestFileEntry[]
    const roleOf = (path: string): string | undefined => files.find(f => f.path === path)?.role
    assert.equal(roleOf('protocol.json'), 'protocol')
    assert.equal(roleOf('protocol-audit.md'), 'protocol-audit')
    assert.equal(roleOf('review/claims.json'), 'review-claims')
    assert.equal(roleOf('review/readiness.json'), 'review-readiness')
    assert.equal(roleOf('review/verdicts-r1.json'), 'review-verdicts')
    assert.equal(roleOf('waves/w1.json'), 'wave-report')
    assert.equal(roleOf('protocol/v1.json'), 'protocol-snapshot')
  } finally { cleanup() }
})

// 负例留证 2026-11-13：BUG-155——人工节的 ## 检查/清单/回执/读者版 被误当回执节截断。
// 负例留证 2026-11-13：D51——人工走查的节边界必须是显式标记；标题猜测（含变体）是 BUG-145/155 的类。
// 红配方：把 manualEvidenceOf 退回「找 ## 人工走查 标题取到文件尾」→ 有标记时会把标记后的生成文本一并吞掉。
test('人工走查：标记界定边界；不成对/变体标题不猜', () => {
  const generatedTail = '\n\n## 检查\n\n| node-gate | PASS |\n'
  const text = `# Acceptance\n\n${marked('## 人工走查\n\n## 清单\n\n已核。')}${generatedTail}`
  assert.equal(manualEvidenceOf(text), marked('## 人工走查\n\n## 清单\n\n已核。'))
  assert.equal(manualEvidenceOf('<!-- manual-walkthrough:start -->\n## 人工走查\n\n无尾标记\n'), null, '不成对标记不猜节尾')
  assert.equal(manualEvidenceOf('## 检查\n\n- ③ 已走查\n'), null, '变体标题不识别（fail-closed）')
  assert.equal(manualEvidenceOf('> 人工走查写在 `<!-- manual-walkthrough:start -->` 之间\n'), null, '正文提及标记不算（必须独立成行）')
  // 新回执已有标记块时替换，不追加第二份
  const merged = withManualEvidence(`# Acceptance\n\n${marked('## 人工走查\n\n- 旧')}\n`, `# Acceptance\n\n${marked('## 人工走查\n\n- 新')}\n`)
  assert.equal(merged.match(/manual-walkthrough:start/g)?.length, 1)
  assert.match(merged, /- 新/)
  assert.doesNotMatch(merged, /- 旧/)
})

test('BUG-155 人工走查的通用 ## 标题仍完整保留', () => {
  for (const title of ['检查', '清单', '回执', '读者版']) {
    const text = `## 人工走查\n\n## ${title}\n\n已核。`
    assert.equal(manualEvidenceOf(text), marked(text), title)
  }
})

// 负例留证 2026-11-24：BUG-425——`receiptProblems` 只对哈希类字段对账，对身份/自述裁决类字段
// （version / slug / gate.status）完全不看：一份 schema 非法的回执照样「交付件齐」。
// 红配方：删掉 receiptProblems 里的 decodeDeliveredReceipt 调用（回到只比哈希）。
test('BUG-425：schema 非法回执（version/slug/gate.status）→ RED，且不比驾驶舱更宽松', async () => {
  const { decodeDeliveredReceipt, deliveryFromReceipt } = await import('../../../packages/deep-research-pack/src/lib/run/run-delivery.ts')
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    const base = {
      version: 1,
      slug: 'drt_x',
      acceptedAt: '2026-11-24T00:00:00Z',
      gate: { status: 'PASS', exit: 0 },
      final: { version: 2, sha256: sha256Of(join(b, 'final', 'v2.md')) },
      audit: { critical: 0, sha256: sha256Of(join(b, 'audit.md')) },
    }
    const variants = {
      '基线合法': base,
      'version=2': { ...base, version: 2 },
      'gate.status=FAIL': { ...base, gate: { status: 'FAIL', exit: 1 } },
      'slug 不符': { ...base, slug: 'drt_other' },
      '缺 acceptedAt': { ...base, acceptedAt: undefined },
    }
    for (const [label, receipt] of Object.entries(variants)) {
      writeFileSync(join(b, 'delivered.json'), JSON.stringify(receipt, null, 2))
      const problems = receiptProblems(b).problems
      // 驾驶舱侧：schema 由 decode 判；slug 归属由 deliveryFromReceipt(receipt, slug) 判。
      const cockpitOk = decodeDeliveredReceipt(receipt).ok && deliveryFromReceipt(receipt, 'drt_x') !== null
      if (label === '基线合法') {
        assert.deepEqual(problems, [], label)
        assert.equal(decodeDeliveredReceipt(receipt).ok, true, label)
        continue
      }
      assert.ok(problems.length > 0, `${label} 必须报红（实际无问题）`)
      // 门禁不得比驾驶舱更宽松：驾驶舱判非法 → 门禁必须也判红。
      assert.equal(cockpitOk, false, `${label}: 驾驶舱判合法？判据分叉`)
    }
  } finally {
    cleanup()
  }
})

// 负例留证 2026-12-20：BUG-864——修复前 receiptProblems 只在 sha 是 string 时比对：final.sha256:null、
// 删 readable/audit.sha256、删 final 段都 0 problem（篡改终稿也过），decodeDeliveredReceipt 的
// placeholderPath 还让 `../../etc/passwd<a>` 原样成为 delivery.path。
// 修复后 sha 必填并被对账；placeholder 仅限 templates/run/delivered.json 的 drt_<slug>/final/vN.md。
test('BUG-864：回执 sha256 必填（null/缺字段/缺段）→ 红；合法回执与模板占位仍绿', async () => {
  const { decodeDeliveredReceipt, deliveryFromReceipt } = await import('../../../packages/deep-research-pack/src/lib/run/run-delivery.ts')
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'final', 'readable-v2.md'), '# Reader v2\n')
    const base = {
      version: 1,
      slug: 'drt_x',
      acceptedAt: '2026-12-20T00:00:00Z',
      gate: { status: 'PASS', exit: 0 },
      final: { version: 2, sha256: sha256Of(join(b, 'final', 'v2.md')) },
      readable: { path: 'final/readable-v2.md', sha256: sha256Of(join(b, 'final', 'readable-v2.md')) },
      audit: { critical: 0, sha256: sha256Of(join(b, 'audit.md')) },
    }
    const write = (receipt: unknown): void => { writeFileSync(join(b, 'delivered.json'), JSON.stringify(receipt)) }
    write(base)
    assert.deepEqual(receiptProblems(b).problems, [])

    write({ ...base, final: { ...base.final, sha256: null } })
    assert.ok(receiptProblems(b).problems.some(p => /final.*sha256|缺 sha256/.test(p)), 'final.sha256=null 必须 red')
    write({ ...base, readable: { path: 'final/readable-v2.md' } })
    assert.ok(receiptProblems(b).problems.some(p => /readable.*sha256|缺 sha256/.test(p)), 'readable 缺 sha256 必须 red')
    write({ ...base, audit: { critical: 0 } })
    assert.ok(receiptProblems(b).problems.some(p => /audit.*sha256|缺 sha256/.test(p)), 'audit 缺 sha256 必须 red')
    write({ ...base, final: undefined, present: { path: 'drt_x/final/v2.md', version: 2 } })
    assert.ok(receiptProblems(b).problems.some(p => /final 回执段/.test(p)), '缺 final 段必须 red（present 仍可定位时也必须报）')
    write(base)
    writeFileSync(join(b, 'final', 'v2.md'), '# v2 被改\n')
    assert.ok(receiptProblems(b).problems.some(p => /final.*哈希|sha256/.test(p)), '篡改 final 必须 red')

    // 占位：非法角括号路径必须被 decode 拒，模板那一枚占位仍可 decode（BUG-512 负控）。
    const broken = {
      version: 1, slug: 'drt_x', acceptedAt: '2026-12-20T00:00:00Z', gate: { status: 'PASS' },
      present: { path: '../../etc/passwd<a>', version: 1 }, final: { version: 1 },
    }
    assert.equal(decodeDeliveredReceipt(broken).ok, false, '含 <...> 的越界 present.path 必须被 decode 拒')
    assert.equal(deliveryFromReceipt(broken), null)
    const template: unknown = JSON.parse(readFileSync(join(process.cwd(), 'packages', 'deep-research-pack', 'content', 'templates', 'run', 'delivered.json'), 'utf8'))
    assert.equal(decodeDeliveredReceipt(template).ok, true, 'delivered.json 模板占位必须仍可 decode')
    assert.ok(deliveryFromReceipt(template) !== null, '模板占位必须仍产出 delivery（BUG-512 负控）')
  } finally {
    cleanup()
  }
})

test('Wave D：bundle_freeze_delivery 冻结见证 → final.freezeCallId + readable.sha256 对账与负控', async () => {
  const { decodeDeliveredReceipt } = await import('../../../packages/deep-research-pack/src/lib/run/run-delivery.ts')
  const { dir, cleanup } = makeRoot()
  try {
    const b = writeBundle(dir)
    writeFileSync(join(b, 'final', 'readable-v2.md'), '# Reader v2\n')
    const finalSha = sha256Of(join(b, 'final', 'v2.md'))!
    const readerSha = sha256Of(join(b, 'final', 'readable-v2.md'))!
    const sessions = join(dir, 'sessions')
    const logPath = join(sessions, 's1', 'session.v4.jsonl')
    mkdirSync(dirname(logPath), { recursive: true })
    const t0 = Date.parse('2026-12-29T10:00:00Z')
    const events = [
      { type: 'session', version: 4, id: 's1', cwd: dir, delegationDepth: 0, agentPreset: 'lead', seq: 0, time: t0 },
      { type: 'tool/call', seq: 1, time: t0 + 1000, data: { turn: 1, callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: 'drt_x/question.md', content: '# Q' }) } },
      { type: 'tool/call', seq: 2, time: t0 + 2000, data: { turn: 1, callId: 'frz-2', name: 'bundle_freeze_delivery', arguments: JSON.stringify({ bundle: 'drt_x', version: 2 }) } },
      {
        type: 'tool/result',
        seq: 3,
        time: t0 + 3000,
        data: {
          turn: 1,
          step: 1,
          meta: { bundle: 'drt_x', version: 2, freezeCallId: 'frz-2', finalSha256: finalSha, readableSha256: readerSha },
          message: { role: 'tool', toolCallId: 'frz-2', content: [{ type: 'text', text: 'ok' }], isError: false },
        },
      },
      { type: 'tool/call', seq: 4, time: t0 + 4000, data: { turn: 1, callId: 'frz-err', name: 'bundle_freeze_delivery', arguments: JSON.stringify({ bundle: 'drt_x', version: 2 }) } },
      {
        type: 'tool/result',
        seq: 5,
        time: t0 + 5000,
        data: {
          turn: 1,
          step: 1,
          meta: { bundle: 'drt_x', version: 2, freezeCallId: 'frz-err', finalSha256: 'deadbeef' },
          message: { role: 'tool', toolCallId: 'frz-err', content: [{ type: 'text', text: 'err' }], isError: true },
        },
      },
      { type: 'deliverables/presented', seq: 6, time: t0 + 6000, data: { turn: 1, callId: 'p1', files: [{ path: join(b, 'final', 'v2.md') }] } },
    ]
    writeFileSync(logPath, `${events.map(e => JSON.stringify(e)).join('\n')}\n`)
    const scan = scanWitnessLogs(sessions, 'drt_x', { readLog: p => readFileSync(p, 'utf8'), contract: '2026-10-23', workspaceRoot: dir })
    assert.equal(scan.freezes.length, 1, '失败的 bundle_freeze_delivery 不得进入见证')
    assert.equal(scan.freezes[0]?.callId, 'frz-2')
    assert.equal(scan.freezes[0]?.finalSha256, finalSha)
    assert.equal(scan.freezes[0]?.readableSha256, readerSha)
    assert.equal(freezesInLogs(sessions, 'drt_x', p => readFileSync(p, 'utf8'), { contract: '2026-10-23' }).status, 'FOUND')

    const delivered = buildDelivered({
      slug: 'drt_x',
      bundleDir: b,
      corpusRoot: '$DSH_HOME/sessions',
      acceptedAt: '2026-12-29T10:01:00Z',
      presented: scan.presented,
      freezes: scan.freezes,
    })
    assert.equal(delivered.final.freezeCallId, 'frz-2')
    assert.equal(delivered.readable?.sha256, readerSha)
    writeFileSync(join(b, 'delivered.json'), JSON.stringify(delivered, null, 2))
    assert.deepEqual(receiptProblems(b).problems, [])
    assert.equal(decodeDeliveredReceipt(delivered).ok, true)

    // 负控 1：空 freezeCallId 必须同时被 receiptProblems 与 decodeDeliveredReceipt 拒绝
    writeFileSync(join(b, 'delivered.json'), JSON.stringify({ ...delivered, final: { ...delivered.final, freezeCallId: '   ' } }))
    assert.ok(receiptProblems(b).problems.some(p => /freezeCallId/.test(p)))
    assert.equal(decodeDeliveredReceipt({ ...delivered, final: { ...delivered.final, freezeCallId: '' } }).ok, false)

    // 负控 2：篡改 readable-v2.md 必须被 receiptProblems 拒绝
    writeFileSync(join(b, 'delivered.json'), JSON.stringify(delivered))
    writeFileSync(join(b, 'final', 'readable-v2.md'), '# Reader v2 TAMPERED\n')
    assert.ok(receiptProblems(b).problems.some(p => /readable-v2\.md.*哈希|sha256/.test(p)))
  } finally {
    cleanup()
  }
})
