// readiness-declaration.spec.ts — 结构化审查声明（D51）：门禁以 review/readiness.json 为准。
//
// 为什么存在：review.md 的判定行是散文，措辞变体修不完（BUG-046/074/141/150）。声明件由 critic
// 写入，门禁读结构；散文只做交叉核对（不一致 = 红）。要求条件 = review/ 目录在场（D44 结构化审查面）；
// 无 review/ 的旧场回退散文判据。
//
// 负例留证 2026-11-13：BUG-150——「用有限词表/启发式在散文里猜判定」的类。
// 红配方：把 readinessOfBundle 的声明读取删掉、退回 readinessOf(review.md) → 「散文 PASS + 声明 FAIL」
// 与「review/ 在场但声明缺席」两例都不会红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
import { readinessOfBundle } from '../../../checks/lib/shared/node-gate-contracts.ts'
import {
  decisionsLines,
  parseReadinessDeclaration,
  readinessOfSources,
  reviewVerdictOf,
  runTypeFromQuestionText,
  sha256HexOfText,
  verdictAnalysisOf,
  verifyReadinessFinalBinding,
  withReadinessFinalBinding,
} from '../../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { deliveryGate } from '../../../checks/lib/gates/node-gate-delivery-gate.ts'
import { withCompleteBundle } from './node-gate-helpers.ts'

/** @param {string} reviewText @param {string|object|undefined} [declaration] 声明件文本或对象；undefined = 缺席。 */
const makeBundle = (reviewText: string, declaration?: string | Record<string, unknown>  ) => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-readiness-'))
  writeFileSync(join(dir, 'review.md'), reviewText)
  if (declaration !== undefined) {
    mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'review', 'readiness.json'), typeof declaration === 'string' ? declaration : JSON.stringify(declaration))
  } else {
    mkdirSync(join(dir, 'review'), { recursive: true })
  }
  return { dir, cleanup: () => {
    if (dirname(dir) !== base || !basename(dir).startsWith('dsh-readiness-')) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  } }
}

test('v3 reviewSha256：匹配时跳过冻结散文解析；失配立即判 mismatch/conflict（防 BUG-1254 裂脑）', async () => {
  const originalReview = '## readiness（终局）: PASS\n'
  const reviewSha256 = await sha256HexOfText(originalReview)
  const finalSha256 = await sha256HexOfText('# 终稿\n正文\n')
  const decl = JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 2,
    at: '2026-12-30T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    finalSha256,
    reviewSha256,
  })

  // 1. 哈希匹配 → source=declaration 且跳过散文解析（即使文本含互斥行也不误触发 ambiguous）
  const matched = readinessOfSources({
    reviewText: 'readiness: PASS；readiness: FAIL\n',
    declarationText: decl,
    hasReviewDir: true,
    actualReviewSha256: reviewSha256,
  })
  assert.equal(matched.pass, true)
  assert.equal(matched.source, 'declaration')

  // 2. 哈希失配（签发后改动 review.md）→ 即使散文仍写 PASS 也必须判 mismatch/conflict
  const tampered = readinessOfSources({
    reviewText: originalReview,
    declarationText: decl,
    hasReviewDir: true,
    actualReviewSha256: await sha256HexOfText(`${originalReview}\npost-sign edit\n`),
  })
  assert.equal(tampered.pass, false)
  assert.equal(tampered.source, 'mismatch')
  assert.equal(reviewVerdictOf(tampered), 'conflict')

  // 3. 缺 review.md（actualReviewSha256=null）→ 必须 mismatch
  const missingReview = readinessOfSources({
    reviewText: '',
    declarationText: decl,
    hasReviewDir: true,
    actualReviewSha256: null,
  })
  assert.equal(missingReview.pass, false)
  assert.equal(missingReview.source, 'mismatch')

  // 4. 历史 v3 无 reviewSha256 → 回退散文对账
  const legacyDecl = JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 1,
    at: '2026-12-29T00:00:00.000Z',
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
    finalSha256,
  })
  const legacyMismatch = readinessOfSources({
    reviewText: '## readiness（终局）: FAIL\n',
    declarationText: legacyDecl,
    hasReviewDir: true,
    actualReviewSha256: reviewSha256,
  })
  assert.equal(legacyMismatch.pass, false)
  assert.equal(legacyMismatch.source, 'mismatch')

  // 5. readinessOfBundle 实盘绑定
  const { dir, cleanup } = makeBundle(originalReview, decl)
  try {
    assert.equal(readinessOfBundle(dir).pass, true)
    writeFileSync(join(dir, 'review.md'), `${originalReview}\ntampered\n`)
    const after = readinessOfBundle(dir)
    assert.equal(after.pass, false)
    assert.equal(after.source, 'mismatch')
  } finally { cleanup() }
})

test('声明 PASS + 散文无判定 → PASS（声明是权威，散文缺席不否决）', () => {
  const { dir, cleanup } = makeBundle('## 审查\n\n（散文没有判定行）\n', { version: 2, readiness: 'PASS', counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } })
  try {
    const r = readinessOfBundle(dir)
    assert.equal(r.pass, true)
    assert.equal(r.source, 'declaration')
  } finally { cleanup() }
})

test('声明 PASS + 散文 PASS → PASS；conditional 从声明读', () => {
  const { dir, cleanup } = makeBundle('## readiness（终局）: PASS\n', { version: 2, readiness: 'PASS', conditional: true, counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } })
  try {
    const r = readinessOfBundle(dir)
    assert.equal(r.pass, true)
    assert.equal(r.conditional, true)
  } finally { cleanup() }
})

test('声明 PASS + 散文 FAIL → 不一致，fail-closed', () => {
  const { dir, cleanup } = makeBundle('## readiness（终局）: FAIL\n', { version: 2, readiness: 'PASS', counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } })
  try {
    const r = readinessOfBundle(dir)
    assert.equal(r.pass, false)
    assert.equal(r.source, 'mismatch')
    assert.ok(r.detail !== undefined)
    assert.match(r.detail, /不一致/)
  } finally { cleanup() }
})

test('review/ 在场但声明缺席 → fail-closed（不退回散文）', () => {
  const { dir, cleanup } = makeBundle('## readiness（终局）: PASS\n')
  try {
    const r = readinessOfBundle(dir)
    assert.equal(r.pass, false)
    assert.equal(r.source, 'missing')
  } finally { cleanup() }
})

test('无 review/ 的旧场 → 散文回退（迁移期路径）', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-readiness-legacy-'))
  writeFileSync(join(dir, 'review.md'), '## readiness（终局）: PASS\n')
  try {
    const r = readinessOfBundle(dir)
    assert.equal(r.pass, true)
    assert.equal(r.source, 'prose')
  } finally {
    if (dirname(dir) === base && basename(dir).startsWith('dsh-readiness-legacy-')) rmSync(dir, { recursive: true, force: true })
  }
})

test('非法声明：坏 JSON / 未知键 / 错版本 / 错值 → fail-closed', () => {
  for (const declaration of [
    '{not json',
    { version: 2, readiness: 'PASS', counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 }, extra: 1 },
    { version: 2, readiness: 'PASS' },  // 缺 counts
    { version: 2, readiness: 'pending', counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } },
    { version: 2, readiness: 'PASS', conditional: 'yes', counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } },
  ]) {
    const { dir, cleanup } = makeBundle('## readiness（终局）: PASS\n', declaration)
    try {
      const r = readinessOfBundle(dir)
      assert.equal(r.pass, false, JSON.stringify(declaration))
      assert.equal(r.source, 'invalid', JSON.stringify(declaration))
    } finally { cleanup() }
  }
})

// 负例留证 2026-12-01：BUG-492——critic 终局声明在五键契约外补「自认为该有」的核对字段
// （真实 run drt_gaming-gpu-flagship-pick 实抓形态：critical[]/major[] 明细 + coverage_ok/claims_ok
// 布尔 + reviewed_at）→ 门② invalid fail-closed。红配方：把 readinessOfSources 的未知键判据
// 删掉（只认缺键不认多余键）→ 本例变绿即判据被放宽。
test('BUG-492：五键契约外加自创核对键（明细数组/布尔/时间戳）→ invalid fail-closed', () => {
  const declaration = {
    version: 2,
    readiness: 'PASS',
    conditional: false,
    round: 3,
    at: '2026-12-01T00:02:52+08:00',
    counts: { critical: 0, major: 0, minor: 13, unverified: 0, rechecked_urls: 1 },
    critical: [],
    major: [],
    coverage_ok: true,
    claims_ok: true,
    reviewed_at: '2026-12-01T00:02:52+08:00',
  }
  const { dir, cleanup } = makeBundle('## readiness（终局）: PASS\n', declaration)
  try {
    const r = readinessOfBundle(dir)
    assert.equal(r.pass, false, '自创键 = 不合法声明，不得放行')
    assert.equal(r.source, 'invalid')
  } finally { cleanup() }
})

test('共享判据：驾驶舱与门禁同一函数——声明 PASS + 无散文判定 → PASS', () => {
  const r = readinessOfSources({ reviewText: '## 审查\n无判定行\n', declarationText: JSON.stringify({ version: 2, readiness: 'PASS', conditional: true, counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }), hasReviewDir: true })
  assert.equal(r.pass, true)
  assert.equal(r.source, 'declaration')
  assert.equal(r.conditional, true)
})

test('门A 集成：散文 PASS + 声明 FAIL 的 bundle 不得判绿（mismatch 传导）', () => {
  withCompleteBundle((dir) => {
    // fixture-complete 的 review.md 为 PASS；声明写 FAIL → 不一致
    mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({ version: 2, readiness: 'FAIL', counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }))
    const g = deliveryGate(dir, '2026-10-08')
    assert.equal(g.status, 'RED', JSON.stringify(g))
  })
})

// 负例留证 2026-11-13：fresh-agent 审计抓到——「散文互斥」被当成「散文缺席」，声明 PASS 直接放行。
// 红配方：readinessOfSources 不区分 ambiguous / null（退回 terminalVerdictLine 单值）→ 本组第一例变绿。
test('D51 负例：散文互斥 + 声明 PASS → 仍红（互斥不是缺席）', () => {
  const r = readinessOfSources({
    reviewText: 'readiness: PASS；readiness: FAIL',
    declarationText: JSON.stringify({ version: 2, readiness: 'PASS', counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }),
    hasReviewDir: true,
  })
  assert.equal(r.pass, false)
  assert.equal(r.source, 'ambiguous')
})

// 契约夹具：critic skill 须指向 review_submit_readiness 窄工具，禁手写 JSON / 误跑 date -Iseconds（M1.1 路径 β）。
test('critic skill 指向 review_submit_readiness 窄工具且不再让无 bash 角色跑 date -Iseconds', () => {
  const skill = readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'presets', 'critic', 'skills', 'adversarial-review', 'SKILL.md'), 'utf8')
  assert.match(skill, /review_submit_readiness/, 'adversarial-review skill 必须指向 review_submit_readiness')
  assert.doesNotMatch(skill, /date\s+-Iseconds/, '无 bash 的 Critic 不得被要求运行 date -Iseconds')
})
// 负例留证 2026-11-13：JSON.parse 对重复键静默取末值（FAIL→PASS 的假绿）。
// 红配方：删掉 parseReadinessDeclaration 的重复键检测 → 本例如期 PASS。
test('D51 负例：声明重复键 → fail-closed（不取末值）', () => {
  const parsed = parseReadinessDeclaration('{"version":2,"readiness":"FAIL","readiness":"PASS","counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0}}')
  assert.equal(parsed.ok, false)
  assert.match(parsed.detail, /重复键/)
})

// 负例留证 2026-11-21：BUG-347——无 review 面（无目录、无 review.md）时 readinessOfSources 曾折成
// prose/FAIL，驾驶舱因此对活跃 run 显示「审查未过」；absent 必须是 pass=null。
test('BUG-347：无 review 面 = absent（pass=null）；review.md 无终局行仍 FAIL', () => {
  const absent = readinessOfSources({ reviewText: null, declarationText: null, hasReviewDir: false })
  assert.equal(absent.pass, null)
  assert.equal(absent.source, 'absent')
  const broken = readinessOfSources({ reviewText: '# Review\n\n没有判定\n', declarationText: null, hasReviewDir: false })
  assert.equal(broken.pass, false)
  assert.equal(broken.source, 'prose')
})

// 负例留证 2026-11-23：BUG-394——键名写成 JSON 合法 Unicode 转义（"\u0072eadiness"）时，旧的字面
// 正则重复键检测看不见它，JSON.parse 静默取末值（PASS 放行）。红配方：把解码型 key 扫描退回字面正则。
test('BUG-394 负例：\\uXXXX 转义键构造的重复键同样 fail-closed（顶层与 counts 子层）', () => {
  const escapedTop = '{"version":2,"\\u0072eadiness":"PASS","readiness":"FAIL","conditional":false,"counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0}}'
  const top = parseReadinessDeclaration(escapedTop)
  assert.equal(top.ok, false)
  assert.match(top.detail, /重复键/)

  const escapedSub = '{"version":2,"readiness":"PASS","counts":{"critical":0,"\\u006dajor":1,"major":2,"minor":0,"unverified":0,"rechecked_urls":0}}'
  const sub = parseReadinessDeclaration(escapedSub)
  assert.equal(sub.ok, false)
  assert.match(sub.detail, /重复键/)
})

// 负例留证 2026-11-23：BUG-394 负控——放宽解码后不得开始误伤：转义但唯一的非键名字符串不算重复键。
// （BUG-991 后 at 必须是合法 ISO 时刻，旧的“字符串值里塞 note”样例不再合法，改用合法 at 保留唯一转义键负控。）
test('BUG-394 负控：唯一的转义字符串不得误判重复键', () => {
  const validAt = '{"version":2,"readiness":"PASS","conditional":false,"counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0},"at":"2026-12-22T00:00:00Z"}'
  const ok = parseReadinessDeclaration(validAt)
  assert.equal(ok.ok, true, ok.ok ? '' : ok.detail)

  const escapedUnique = '{"version":2,"\\u0072eadiness":"PASS","counts":{"critical":0,"major":0,"minor":0,"unverified":0,"rechecked_urls":0}}'
  const unique = parseReadinessDeclaration(escapedUnique)
  assert.equal(unique.ok, true, unique.ok ? '' : unique.detail)
  assert.equal(unique.value.readiness, 'PASS')
})

test('EXP-071 critic.patch.yml：处方须指向 review_submit_readiness 窄工具与 v3（不教模型写已废 version=1/裸写）', () => {
  const yml = readFileSync(join(ROOT, 'packages', 'deep-research-pack', 'presets', 'critic.patch.yml'), 'utf8')
  assert.doesNotMatch(yml, /version=1/, 'critic.patch.yml 不得继续处方被门禁拒收的 readiness version=1')
  assert.match(yml, /review_submit_readiness/, 'critic.patch.yml 须明确处方调用 review_submit_readiness')
  assert.match(yml, /v3/, 'critic.patch.yml 须声明 v3 内容绑定')
})

// 负例留证 2026-12-20：BUG-872——修复前 parseReadinessDeclaration 只验计数是整数，不验
// PASS ⇒ critical=0 && unverified=0，于是带 critical 4/unverified 5 的 PASS 通过 present 与 deliveryGate。
test('BUG-872：PASS 带非零 critical/unverified → 声明 invalid + deliveryGate RED', () => {
  const bad = { version: 2, readiness: 'PASS', conditional: false, counts: { critical: 4, major: 2, minor: 0, unverified: 5, rechecked_urls: 0 } }
  const parsed = parseReadinessDeclaration(JSON.stringify(bad))
  assert.equal(parsed.ok, false, 'PASS 带 critical/unverified 必须 invalid')
  if (!parsed.ok) assert.match(parsed.detail, /critical|unverified|PASS/)
  const r = readinessOfSources({ reviewText: '## readiness（终局）: PASS\n', declarationText: JSON.stringify(bad), hasReviewDir: true })
  assert.equal(r.pass, false)
  assert.equal(r.source, 'invalid')
  withCompleteBundle((dir) => {
    mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify(bad))
    assert.equal(deliveryGate(dir, '2026-10-08').status, 'RED')
  })
  const good = { ...bad, counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }
  assert.equal(parseReadinessDeclaration(JSON.stringify(good)).ok, true, '合法全零 PASS 负控必须通过')
})

// 负例留证 2026-12-22：BUG-991——round 只查 Number.isInteger 且 ≥1 会放行 1e100 / 2^53；
// at 只查非空字符串会放行 'banana' / '2026-99-99'（并原样进 MCP readinessDetails）。
// 红配方：把 round 判据退回 Number.isInteger(round) && round >= 1、at 退回非空字符串 → 本例负控放行即红。
test('BUG-991：readiness 的 round 须为有界安全整数、at 须为真实 ISO 时刻（1e100 / 2^53 / banana / 2026-99-99 全拒）', () => {
  const base = {
    version: 2,
    readiness: 'PASS',
    conditional: false,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  }
  for (const round of [1e100, Number.MAX_SAFE_INTEGER + 1, 1_000_000, 0, -1, 1.5, '3', null]) {
    const parsed = parseReadinessDeclaration(JSON.stringify({ ...base, round }))
    assert.equal(parsed.ok, false, `round=${String(round)} 必须 invalid`)
    if (!parsed.ok) assert.match(parsed.detail, /round/)
  }
  for (const at of ['banana', '2026-99-99', '  2026-99-99  ', '2026-02-30T00:00:00Z', '2026-12-22T25:00:00Z', '', 42]) {
    const parsed = parseReadinessDeclaration(JSON.stringify({ ...base, at }))
    assert.equal(parsed.ok, false, `at=${JSON.stringify(at)} 必须 invalid`)
    if (!parsed.ok) assert.match(parsed.detail, /at/)
  }

  // 正控：安全整数 round 与真实 ISO 时刻（Z / 带偏移 / 无秒 / 仅日期）均仍合法
  const good = parseReadinessDeclaration(JSON.stringify({ ...base, round: 2, at: '2026-12-22T06:00:00+08:00' }))
  assert.equal(good.ok, true, good.ok ? '' : good.detail)
  for (const at of ['2026-12-22T06:00:00Z', '2026-12-22T06:00+08:00', '2026-12-22']) {
    assert.equal(parseReadinessDeclaration(JSON.stringify({ ...base, at })).ok, true, `合法 at ${at} 必须通过`)
  }
})

// 负例留证 2026-12-22：BUG-996 — maskMarkdownLines 未剥 UTF-8 BOM 导致第 1 行围栏/注释/标题锚点全失效。
test('BUG-996 maskMarkdownLines：前导 UTF-8 BOM 不得穿透围栏/注释/标题锚点', () => {
  const fencedPass = readinessOfSources({
    reviewText: '\uFEFF```\nreadiness: PASS\n```\n',
    declarationText: null,
    hasReviewDir: false,
  })
  assert.equal(fencedPass.pass, false, 'BOM+围栏内的 readiness: PASS 不得 fail-open')
  assert.deepEqual(
    decisionsLines('\uFEFF## Decisions\n- HITL2 定稿\n'),
    ['- HITL2 定稿'],
    'BOM+Decisions 标题必须被正常识别',
  )
  assert.equal(
    runTypeFromQuestionText('\uFEFF```\n研究类型: quick_factual\n```\n研究类型: other\n'),
    'other',
    'BOM+围栏内的研究类型示例不得劫持正文',
  )
  // 互补正控：BOM + 非围栏真实 FAIL 仍判 FAIL
  const realFail = readinessOfSources({
    reviewText: '\uFEFFreadiness: FAIL\n',
    declarationText: null,
    hasReviewDir: false,
  })
  assert.equal(realFail.pass, false)
})

// 负例留证 2026-12-22：BUG-1037 — counts 放行非安全整数、ROUND_HEADING 空模板误判 PASS、Research Type 标题缺 /i。
test('BUG-1037 review-readiness：counts 须为安全整数、ROUND_HEADING 空模板不得判 PASS、Research Type 大小写无关', () => {
  const base = {
    version: 2,
    readiness: 'PASS',
    conditional: false,
    counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  }
  assert.equal(
    parseReadinessDeclaration(JSON.stringify({ ...base, counts: { ...base.counts, major: 1e100 } })).ok,
    false,
    'counts.major=1e100 必须拒绝',
  )
  assert.equal(
    parseReadinessDeclaration(JSON.stringify({ ...base, counts: { ...base.counts, rechecked_urls: 9007199254740992 } })).ok,
    false,
    'counts.rechecked_urls=2^53 必须拒绝',
  )
  const tpl = verdictAnalysisOf('# 第 1 轮：readiness: PASS | FAIL')
  assert.equal(tpl.value, null, 'ROUND_HEADING 空模板不得判 PASS')
  assert.equal(tpl.ambiguous, false)
  assert.equal(runTypeFromQuestionText('## Research Type\nquick_factual\n'), 'quick_factual', '## Research Type 须大小写无关')
  // 正控
  assert.equal(parseReadinessDeclaration(JSON.stringify(base)).ok, true)
  assert.equal(verdictAnalysisOf('# 第 1 轮：readiness: PASS').value, 'PASS')
})

// 负例留证 2026-12-26：M1.1 路径 β — v3 内容哈希绑定与 verifyReadinessFinalBinding 六分支。
test('M1.1 v3 声明与 verifyReadinessFinalBinding：正反例、v2 兼容与六分支判据', () => {
  const validHash = 'a'.repeat(64)
  const otherHash = 'b'.repeat(64)
  const countsZero = { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 2 }

  // 1) v3 PASS 合法形态
  const v3Pass = parseReadinessDeclaration(JSON.stringify({
    version: 3,
    readiness: 'PASS',
    conditional: false,
    round: 2,
    at: '2026-12-26T12:00:00.000Z',
    counts: countsZero,
    finalSha256: validHash,
    finalRef: 1,
  }))
  assert.equal(v3Pass.ok, true, v3Pass.ok ? '' : v3Pass.detail)
  if (!v3Pass.ok) throw new Error('unreachable')
  assert.equal(v3Pass.value.version, 3)
  assert.equal(v3Pass.value.finalSha256, validHash)
  assert.equal(v3Pass.value.finalRef, 1)

  // 2) v3 FAIL 可省略 finalSha256（无 final.md 时也可落盘 FAIL），也可携带合法 finalSha256
  const v3Fail = parseReadinessDeclaration(JSON.stringify({
    version: 3,
    readiness: 'FAIL',
    conditional: false,
    round: 1,
    at: '2026-12-26T12:00:00Z',
    counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
  }))
  assert.equal(v3Fail.ok, true, v3Fail.ok ? '' : v3Fail.detail)

  // 3) v3 非法形态：PASS 缺 finalSha256 / 大写或短 hex / 缺 round / 缺 at / 未知键 / BUG-872 / 非法 finalRef
  const badV3Cases = [
    { version: 3, readiness: 'PASS', round: 1, at: '2026-12-26T12:00:00Z', counts: countsZero },
    { version: 3, readiness: 'PASS', round: 1, at: '2026-12-26T12:00:00Z', counts: countsZero, finalSha256: 'A'.repeat(64) },
    { version: 3, readiness: 'PASS', round: 1, at: '2026-12-26T12:00:00Z', counts: countsZero, finalSha256: 'deadbeef' },
    { version: 3, readiness: 'PASS', at: '2026-12-26T12:00:00Z', counts: countsZero, finalSha256: validHash },
    { version: 3, readiness: 'PASS', round: 1, counts: countsZero, finalSha256: validHash },
    { version: 3, readiness: 'PASS', round: 1, at: '2026-12-26T12:00:00Z', counts: countsZero, finalSha256: validHash, finalRef: 0 },
    { version: 3, readiness: 'PASS', round: 1, at: '2026-12-26T12:00:00Z', counts: countsZero, finalSha256: validHash, extra: true },
    { version: 3, readiness: 'PASS', round: 1, at: '2026-12-26T12:00:00Z', counts: { ...countsZero, critical: 1 }, finalSha256: validHash },
    // v2 不得偷带 finalSha256
    { version: 2, readiness: 'PASS', counts: countsZero, finalSha256: validHash },
  ]
  for (const bad of badV3Cases) {
    const res = parseReadinessDeclaration(JSON.stringify(bad))
    assert.equal(res.ok, false, `非法声明必须拒收: ${JSON.stringify(bad)}`)
  }

  // 4) verifyReadinessFinalBinding 六分支
  const bound = verifyReadinessFinalBinding({
    declaration: v3Pass.value,
    actualFinalSha256: validHash,
    targetLabel: 'final/v1.md',
    targetVersion: 1,
  })
  assert.equal(bound.ok, true)
  if (bound.ok) assert.equal(bound.status, 'bound')

  assert.equal(v3Fail.ok, true)
  if (v3Fail.ok) {
    const na = verifyReadinessFinalBinding({ declaration: v3Fail.value, actualFinalSha256: null })
    assert.equal(na.ok, true)
    if (na.ok) assert.equal(na.status, 'not_applicable')
  }

  const v2Pass = parseReadinessDeclaration(JSON.stringify({ version: 2, readiness: 'PASS', counts: countsZero }))
  assert.equal(v2Pass.ok, true)
  if (v2Pass.ok) {
    const legacy = verifyReadinessFinalBinding({ declaration: v2Pass.value, actualFinalSha256: validHash })
    assert.equal(legacy.ok, false)
    if (!legacy.ok) assert.equal(legacy.reason, 'legacy_unbound')
  }

  const unreadable = verifyReadinessFinalBinding({ declaration: v3Pass.value, actualFinalSha256: null, targetLabel: 'final/v1.md' })
  assert.equal(unreadable.ok, false)
  if (!unreadable.ok) assert.equal(unreadable.reason, 'final_unreadable')

  const mismatch = verifyReadinessFinalBinding({ declaration: v3Pass.value, actualFinalSha256: otherHash, targetLabel: 'final/v1.md' })
  assert.equal(mismatch.ok, false)
  if (!mismatch.ok) assert.equal(mismatch.reason, 'hash_mismatch')

  const verMismatch = verifyReadinessFinalBinding({
    declaration: v3Pass.value,
    actualFinalSha256: validHash,
    targetLabel: 'final/v2.md',
    targetVersion: 2,
  })
  assert.equal(verMismatch.ok, false)
  if (!verMismatch.ok) assert.equal(verMismatch.reason, 'version_mismatch')
})

// 负例留证 2026-12-27：BUG-1264 —— 客户端共享阅读判据也要把 v3 PASS 绑定到 final.md 哈希；
// 失配必须 conflict，v2 历史声明不套 v3 判据。
test('BUG-1264 withReadinessFinalBinding：v3 哈希失配降级 conflict，v2 保持原判据', async () => {
  const counts = { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 }
  const draft = '# Final\n\nBound text.\n'
  const sha = await sha256HexOfText(draft)
  const v3 = { version: 3, readiness: 'PASS', conditional: false, round: 1, at: '2026-12-27T00:00:00.000Z', counts, finalSha256: sha, finalRef: 1 }
  const parsed = parseReadinessDeclaration(JSON.stringify(v3))
  assert.equal(parsed.ok, true)
  if (!parsed.ok) return
  const reading = readinessOfSources({ reviewText: '# Review\nreadiness: PASS\n', declarationText: JSON.stringify(v3), hasReviewDir: true })
  assert.equal(reviewVerdictOf(reading), 'pass')
  assert.equal(reviewVerdictOf(withReadinessFinalBinding({ reading, declaration: parsed.value, actualFinalSha256: sha })), 'pass')
  const bad = withReadinessFinalBinding({ reading, declaration: parsed.value, actualFinalSha256: await sha256HexOfText(`${draft} `) })
  assert.equal(bad.pass, false)
  assert.equal(reviewVerdictOf(bad), 'conflict')

  const v2 = { version: 2, readiness: 'PASS', conditional: false, counts }
  const parsedV2 = parseReadinessDeclaration(JSON.stringify(v2))
  assert.equal(parsedV2.ok, true)
  if (!parsedV2.ok) return
  const readingV2 = readinessOfSources({ reviewText: '# Review\nreadiness: PASS\n', declarationText: JSON.stringify(v2), hasReviewDir: true })
  assert.equal(withReadinessFinalBinding({ reading: readingV2, declaration: parsedV2.value, actualFinalSha256: null }), readingV2)
})
