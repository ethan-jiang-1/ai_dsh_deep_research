// prevention-negative-corpus.spec.ts — 一批“合法形状、恶意语义”的 judge 输入样本。
//
// 来源：2026-12-20 classics 探索批复盘 C1。每条不是再造一个实现，而是打真实评价入口；负控
// 要求“攻击必须红且点名原因”，正常样本必须绿。新增攻击类请先加到对应真实 evaluator 的语料行，
// 不要把整族断言拆成互不相识的单 bug 测试。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseReadinessDeclaration, readinessOfSources, reviewVerdictOf } from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { decodeDeliveredReceipt } from '../../../packages/deep-research-pack/src/lib/run/final-target.ts'
import { receiptProblems, sha256Of } from '../../../checks/lib/shared/run-receipt.ts'
import { stripCitations, parseSessionFacts } from '../../../checks/lib/gates/verdict-audit-core.ts'
import { checkEvidenceThreshold, type ProtocolDoc } from '../../../checks/lib/gates/protocol-audit-core.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PROTOCOL_TEMPLATE = join(ROOT, 'packages', 'deep-research-pack', 'content', 'templates', 'run', 'protocol.json')

test('prevention judge corpus：PASS 自述与 counts/审查结论互斥时不得判绿', () => {
  const contradictory = JSON.stringify({
    version: 2, readiness: 'PASS', conditional: false,
    counts: { critical: 4, major: 2, minor: 0, unverified: 5, rechecked_urls: 0 },
  })
  const parsed = parseReadinessDeclaration(contradictory)
  assert.equal(parsed.ok, false, 'PASS + 非零 critical/unverified 必须 invalid')
  const reading = readinessOfSources({ reviewText: '## readiness: PASS\n', declarationText: contradictory, hasReviewDir: true })
  assert.equal(reading.pass, false)
  assert.equal(reading.source, 'invalid', '不得静默接受自相矛盾的声明')

  const cleanJson = JSON.stringify({
    version: 2, readiness: 'PASS', conditional: false,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  })
  const clean = parseReadinessDeclaration(cleanJson)
  assert.equal(clean.ok, true, '负控：全零 PASS 仍合法')
  const cleanReading = readinessOfSources({ reviewText: '## readiness: PASS\n', declarationText: cleanJson, hasReviewDir: true })
  assert.equal(cleanReading.pass, true, '负控：散文与声明一致的 PASS 必须真')
  assert.equal(reviewVerdictOf(cleanReading), 'pass')
  const mismatchReading = readinessOfSources({
    reviewText: '## readiness: PASS\n',
    declarationText: JSON.stringify({ ...JSON.parse(cleanJson), readiness: 'FAIL' }),
    hasReviewDir: true,
  })
  assert.equal(mismatchReading.source, 'mismatch', '声明与散文相冲必须由 readinessOfSources 真实算出')
  assert.equal(reviewVerdictOf(mismatchReading), 'conflict', '声明与散文相冲 → conflict，而不是任取一边')
})

test('prevention judge corpus：回执哈希自述缺失 / 越界占位符不得自证交付', () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-prevention-judge-'))
  try {
    const bundle = join(root, 'drt_x')
    mkdirSync(join(bundle, 'final'), { recursive: true })
    const finalPath = join(bundle, 'final', 'v2.md')
    const auditPath = join(bundle, 'audit.md')
    writeFileSync(finalPath, '# v2\n')
    writeFileSync(auditPath, '# audit\n')
    const receipt = {
      version: 1, slug: 'drt_x', acceptedAt: '2026-12-20T00:00:00Z',
      gate: { status: 'PASS', exit: 0 },
      final: { version: 2, sha256: sha256Of(finalPath) },
      audit: { critical: 0, sha256: sha256Of(auditPath) },
      present: { path: 'drt_x/final/v2.md', version: 2, callId: 'c1' },
    }
    writeFileSync(join(bundle, 'delivered.json'), JSON.stringify(receipt))
    assert.deepEqual(receiptProblems(bundle).problems, [], '负控：哈希齐全的合法回执仍绿')

    writeFileSync(join(bundle, 'delivered.json'), JSON.stringify({ ...receipt, final: { ...receipt.final, sha256: null } }))
    assert.ok(receiptProblems(bundle).problems.some(p => /sha256|哈希/.test(p)), 'final.sha256=null 必须红')
    writeFileSync(finalPath, '# v2 被改\n')
    writeFileSync(join(bundle, 'delivered.json'), JSON.stringify(receipt))
    assert.ok(receiptProblems(bundle).problems.some(p => /sha256|哈希/.test(p)), '终稿被改必须红')

    const placeholder = { ...receipt, present: { path: '../../etc/passwd<a>', version: 1, callId: 'c1' } }
    assert.equal(decodeDeliveredReceipt(placeholder).ok, false, '圆括号占位符不得把路径校验短路')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('prevention judge corpus：证据阈值的合法结构化偏差只降 warning，异维/换路径不得借道', () => {
  const template = JSON.parse(readFileSync(PROTOCOL_TEMPLATE, 'utf8')) as ProtocolDoc
  const protocol: ProtocolDoc = {
    ...template,
    gates: { ...template.gates, evidence_threshold: 'A' },
  }
  const evidence = [{ file: 'evidence/e1.md', quality: 'B' }]
  const critical = ['evidence/e1.md']

  assert.equal(checkEvidenceThreshold(protocol, evidence, 'other', critical)[0]?.level, 'red', '无偏差低质必须红')
  assert.deepEqual(checkEvidenceThreshold(protocol, [{ file: 'evidence/e1.md', quality: 'A' }], 'other', critical), [],
    '负控：达到证据阈值 A 的样本必须无 finding')

  const validWaiver: ProtocolDoc = {
    ...protocol,
    deviations: [{
      dimension: 'gates.evidence_threshold', from: 'A', to: 'B',
      why: '接受 evidence/e1.md 的 B 级作为关键证据（用户批准）', authority: 'user',
    }],
  }
  assert.equal(checkEvidenceThreshold(validWaiver, evidence, 'other', critical)[0]?.level, 'warning',
    '结构化且维度正确的偏差必须让人看见（warning），不能因旧 string-only 死代码永远红')

  const wrongDimensionWaiver: ProtocolDoc = {
    ...protocol,
    deviations: [{
      dimension: 'effort.waves_max', from: 6, to: 1,
      why: '点名 evidence/e1.md 但维度不是 gates', authority: 'user',
    }],
  }
  assert.equal(checkEvidenceThreshold(wrongDimensionWaiver, evidence, 'other', critical)[0]?.level, 'red',
    '非 gates 维度即使正文提到同一路径也不得豁免阈值门')
})

test('prevention judge corpus：中英全角引用同剥 + selected 事件既是当前 preset 也是写绑事实', () => {
  assert.equal(stripCitations('AI grew 20% in 2025'), 'AI grew 20% in 2025', '负控：无引用文本不变')
  assert.equal(stripCitations('AI grew 20% [来源：evidence/e1.md] in 2025'), 'AI grew 20% in 2025')
  assert.equal(stripCitations('AI grew 20% [Source: evidence/e1.md] in 2025'), 'AI grew 20% in 2025')
  const text = [
    JSON.stringify({ type: 'session', version: 4, id: 'c1', cwd: '/w', parentSession: 'lead-1', delegationDepth: 1 }),
    JSON.stringify({ type: 'agent-preset/selected', seq: 0, data: { agentPreset: 'critic' } }),
    JSON.stringify({ type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ file_path: '/w/drt_demo/run.md', content: 'x' }) } }),
  ].join('\n')
  const emptyFacts = parseSessionFacts('')
  assert.equal(emptyFacts.preset, null, '负控：无事件不得捏造 preset')
  assert.deepEqual(emptyFacts.boundSlugs, [])
  const facts = parseSessionFacts(text)
  assert.equal(facts.preset, 'critic', 'durable header 缺 preset 时不得丢掉已选 preset')
  assert.deepEqual(facts.boundSlugs, ['demo'], '写路径中的 bundle slug 必须可读作归属')
})
