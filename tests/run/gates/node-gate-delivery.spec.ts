// node-gate-delivery —— 交付相关门：门②/③/④、门A、终局 readiness、D28/读者版边界。
// 反证记录随用例（先红后绿）；路径/审计摘要助手 = node-gate-helpers.mjs。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { basename, dirname, join } from 'node:path'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { gateBundle } from '../../../checks/lib/gates/node-gate-core.ts'
import { deliveryGate } from '../../../checks/lib/gates/node-gate-delivery-gate.ts'
import { decisionsLines } from '../../../checks/lib/shared/node-gate-contracts.ts'
import { hitl2RowGate } from '../../../checks/lib/shared/node-gate-session-gates.ts'
import { bundle, sessions, newContractSession, PRE_CONTRACT_DATES, structuredAudit, withCompleteBundle } from './node-gate-helpers.ts'
import { auditCriticalCount } from '../../../checks/lib/shared/node-gate-contracts.ts'

const V = (name: string, date: string) => gateBundle(bundle(name), '', { versionDate: date }).gates.version
const A = (name: string, date: string) => gateBundle(bundle(name), '', { auditDate: date }).gates.delivery


test('门③反证：final/ 在场而 §Decisions 无 HITL2 拍板行 → RED（G8 形态）', () => {
  const r = gateBundle(bundle('fixture-hitl2-missing'), sessions('s-hitl2-missing'))
  assert.equal(r.gates.hitl2Row.status, 'RED', '版本记账在场却无拍板行，必须红')
  assert.equal(r.gates.present.status, 'PASS', '隔离性：门②不因门③红而连坐')
  assert.equal(r.red, true)
})

test('门②反证：final + readiness PASS 在场而日志无 present、无操作侧标注 → RED', () => {
  const r = gateBundle(bundle('fixture-present-missing'), sessions('s-present-missing'))
  assert.equal(r.gates.present.status, 'RED', '静默缺席必须红')
  assert.equal(r.gates.hitl2Row.status, 'UNATTESTED', '隔离性：门③不因门②红而连坐（旧场无结构化证据 = UNATTESTED）')
  assert.equal(r.red, true)
})

test('合规形态（新契约）：事件链 + present 指向最新版本 → 双绿', () => {
  withCompleteBundle((dir) => {
    // 契约纪元取 2026-10-20：门②/③/门A 适用，门C（reader，2026-10-23 起）按断代豁免——
    // 本用例只证门②/③ 的事件链合规，不把 reader 合同拖进来。
    writeFileSync(join(dir, 'run.md'), '# Run\n\n- contract: 2026-10-20\n- phase: delivery\n')
    const r = gateBundle(dir, newContractSession(dir, 'fixture-complete'))
    assert.equal(r.gates.hitl2Row.status, 'PASS', JSON.stringify(r.gates.hitl2Row))
    assert.equal(r.gates.present.status, 'PASS', JSON.stringify(r.gates.present))
    assert.equal(r.red, false)
  })
})

test('通道死恢复路径：操作侧补齐显式记账 → PASS-RELAY 放行带注（显性化不静默）', () => {
  const r = gateBundle(bundle('fixture-relay'), sessions('s-relay'), PRE_CONTRACT_DATES)
  assert.equal(r.gates.present.status, 'PASS-RELAY', '显式记账的操作侧补齐不是违规')
  assert.equal(r.gates.hitl2Row.status, 'UNATTESTED')
  assert.equal(r.red, false)
})

test('未到交付段：无 final.md、无 final/ → 双 N/A（无对象显式标注，不静默跳过）', () => {
  const r = gateBundle(bundle('fixture-early'), sessions('s-relay'), PRE_CONTRACT_DATES)
  assert.equal(r.gates.hitl2Row.status, 'N/A')
  assert.equal(r.gates.present.status, 'N/A')
  assert.equal(r.red, false)
})

test('question.md 失踪而 final/ 在场 → fail-loud RED（不静默跳过）', () => {
  const r = gateBundle(bundle('fixture-no-question'), sessions('s-relay'))
  assert.equal(r.gates.hitl2Row.status, 'RED')
  assert.equal(r.red, true)
})

test('decisionsLines：只取 §Decisions 节，遇下一个 ## 停', () => {
  const text = '# Q\n\n## Decisions（append-only，最新在上）\n\n- HITL2 定稿\n- HITL1 定稿\n\n## 背景与动机\n\n- 不该被算进来\n'
  const lines = decisionsLines(text)
  assert.equal(lines.length, 2)
  assert.ok(lines.every(l => l.includes('HITL')))
})

// ── 门 L（leads 交接门，v2；RFC 2026-09-28-wave0-leads-polish）────────────────
// 断代判据随测试注入日期（夹具 mtime 随检出时间漂，不可作断代依据——同 schema-scan 成例）。

test('门④ 健康：v2 在场 + §Decisions v2 行 + v1.md 索引登记 → PASS', () => {
  const g = V('fixture-version-healthy', '2026-10-04')
  assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
})

test('门④ 反证：final/v2.md 在场而 §Decisions 无 v2 行（kimi 契约前形态）→ RED', () => {
  const g = V('fixture-version-missing-decision', '2026-10-04')
  assert.equal(g.status, 'RED')
  assert.match(g.detail, /§Decisions/)
})

test('门④ 反证：final/v2.md 在场而 v1.md 索引未登记 → RED', () => {
  const g = V('fixture-version-missing-index', '2026-10-04')
  assert.equal(g.status, 'RED')
  assert.match(g.detail, /登记|索引/)
})

test('门④ 无对象：final/ 仅 v1 记账（无扩张 rerun）→ N/A 显式', () => {
  const g = V('fixture-version-v1only', '2026-10-04')
  assert.equal(g.status, 'N/A')
  assert.match(g.detail, /v1|无扩张/)
})

test('门④ 断代：契约前交付日 → PRE-CONTRACT 不计红（kimi 09-26 形态）', () => {
  const g = V('fixture-version-missing-decision', '2026-10-02')
  assert.equal(g.status, 'PRE-CONTRACT')
  // 门A 同步注入契约前日期：本夹具 review FAIL + final/ 记账在场 = 门A A1 交叉形态，
  // 不注入则夹具 mtime 漂移会让 r.red 断言不可复现（断代注入纪律——同 schema-scan 成例）。
  const r = gateBundle(bundle('fixture-version-missing-decision'), '', { versionDate: '2026-10-02', auditDate: '2026-10-02' })
  assert.equal(r.red, false, '契约前不计红（run bundle 是交付记录，不改历史）')
})

test('门④ 隔离性：门④ RED 不连坐门③（HITL2 行在场 → 门③ PASS）', () => {
  const r = gateBundle(bundle('fixture-version-missing-decision'), '', { versionDate: '2026-10-04' })
  assert.equal(r.gates.version.status, 'RED')
  assert.equal(r.gates.hitl2Row.status, 'UNATTESTED', '门③不因门④红而连坐（旧场无结构化证据）')
})

test('门A反证：交付前置达成（readiness PASS + final.md）而 audit.md 缺席 → RED（7 bundle 实测形态）', () => {
  const g = A('fixture-audit-missing', '2026-10-08')
  assert.equal(g.status, 'RED', '交付判据含审计 CRITICAL=0——audit.md 载体缺席必须红')
  assert.match(g.detail, /audit\.md/)
  assert.match(g.detail, /evidence-audit/)
})

test('门A反证：交付前置达成而 final/v1.md 版本记账缺席 → RED（geometry-coaching 实测形态）', () => {
  const g = A('fixture-audit-missing-v1', '2026-10-08')
  assert.equal(g.status, 'RED', '版本记账是 NODES 第 8 行交付判据之首')
  assert.match(g.detail, /v1\.md/)
})

test('门A交叉反证：final/ 记账在场 × readiness FAIL → RED（交付越过审查前置——NODES 第 6 行）', () => {
  const g = A('fixture-audit-skip-review', '2026-10-08')
  assert.equal(g.status, 'RED', '审查未过而版本已记账 = 绕过审查前置的交付')
  assert.match(g.detail, /readiness 非 PASS/)
  // 隔离性：门②（review 非 PASS → 无对象）不因此连坐
  const r = gateBundle(bundle('fixture-audit-skip-review'), '', { auditDate: '2026-10-08' })
  assert.equal(r.gates.present.status, 'N/A', '门② 无对象如实呈现')
})

test('门A附条件形态：readiness PASS（附条件）→ PASS 但带 WARN 注记（显性化不静默，不机械红——HITL2 裁决权威在用户）', () => {
  const g = A('fixture-audit-conditional', '2026-10-08')
  assert.equal(g.status, 'PASS', '附条件是 critic 判断——机械红越权；防的是被读作无条件 PASS')
  assert.match(g.detail, /附条件/, '条件性必须显性化（WARN 注记）')
})

test('门A合规：真实 evidence-audit 摘要 + 空 CRITICAL 章节 → PASS', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'audit.md'), structuredAudit('fixture-complete'))
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
  })
})

test('门A反证：有效零 CRITICAL 报告标题属于另一 bundle → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'audit.md'), structuredAudit('another-bundle'))
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
    assert.match(g.detail, /bundle|目录|标识/i)
  })
})

test('门A反证：fixture 微缩 stub 不构成正式操作侧审计 → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'audit.md'), '# Audit — fixture\n\nCRITICAL = 0\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
    assert.match(g.detail, /报告格式无效/)
  })
})

test('门A反证：真实报告摘要 CRITICAL 非零 → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'audit.md'), structuredAudit('fixture-complete', 2, '- **evidence/a.md** [未溯源] bad URL\n- **evidence/b.md** [未溯源] other URL'))
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
    assert.match(g.detail, /CRITICAL.*2|2.*CRITICAL/)
  })
})

test('门A反证：审计摘要缺少显式 CRITICAL 计数 → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'audit.md'), '# Evidence Audit — fixture-complete\n\n## 概要\n\n| 检查 | 结果 |\n|---|---|\n| 发现 | 无发现 |\n\n## CRITICAL（伪造链接 / 溯源断链）\n\n（无）\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
    assert.match(g.detail, /CRITICAL/)
  })
})

test('门A反证：审计摘要与 CRITICAL 章节内容不一致 → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'audit.md'), structuredAudit('fixture-complete', 0, '- **evidence/a.md** [未溯源] bad URL'))
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
    assert.match(g.detail, /CRITICAL|审计/)
  })
})

test('门A反证：缺少 CRITICAL 章节的报告 → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'audit.md'), '# Evidence Audit — fixture-complete\n\n## 概要\n\n| 检查 | 结果 |\n|---|---|\n| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |\n\n## MAJOR\n\n（无）\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
    assert.match(g.detail, /CRITICAL/)
  })
})

test('node-gate 终局 readiness：早期 PASS 后终局 FAIL → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: PASS\n\n第一轮通过。\n\n## readiness: FAIL\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
    assert.match(g.detail, /readiness 非 PASS/)
  })
})

test('node-gate 终局 readiness：早期 FAIL 后终局 PASS → PASS', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: FAIL\n\n已按意见修订。\n\n## readiness: PASS\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
  })
})

test('node-gate 终局 readiness：历史行内 PASS 不取代终局 FAIL → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: FAIL\n\n历史记录：第一轮曾有 `readiness: PASS`。\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
  })
})

test('node-gate 终局 readiness：PASS 注记说明 prior FAIL 已修复 → PASS', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: FAIL\n\n## readiness: PASS (prior FAIL fixed)\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
  })
})

test('node-gate 终局 readiness：空模板不构成 PASS → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: PASS | FAIL\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
  })
})

test('node-gate 终局 readiness：最终 PASS 的附条件注记仍显性保留', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: FAIL\n\n## readiness: PASS（条件=先修 M1）\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
    assert.match(g.detail, /附条件 PASS/)
  })
})

// 负例留证 2026-11-13：D51——整行包裹的句子是引用/承诺，不是判定行；判定要独立成行。
// 红配方：把 stripVerdictDecor 的散文前缀放宽加回（2026-10-16 的短标签/标题文字）→ 本例误读成 PASS。
test('node-gate 终局 readiness：整行包裹的引用不构成判定 → 沿用上一行 FAIL', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: FAIL\n\n**`readiness: PASS` 维持不变，且效力范围已按 `final/final.md` 实体复核完毕。**\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
  })
  // 判定独立成行（手册形态）仍 PASS
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: FAIL\n\n## readiness（终局）: PASS\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
  })
})

test('node-gate 终局 readiness（窄放宽）：承诺句/表格单元仍不夺权 → RED', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '**readiness: FAIL**（首轮）\n\n**复评判据**：修复后我将重新抓取并给出 `readiness: PASS`。**在此之前行使 veto。**\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
  })
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'review.md'), '## readiness: FAIL\n\n| —— **结论** —— | **readiness: PASS** |\n')
    const g = gateBundle(dir, sessions('s-complete'), { auditDate: '2026-10-08' }).gates.delivery
    assert.equal(g.status, 'RED', JSON.stringify(g.detail))
  })
})

test('门A合规：readiness PASS + v1 记账 + audit.md → PASS', () => {
  const g = A('fixture-complete', '2026-10-08')
  assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
})

test('门A断代：契约前交付日 → 违约如实报告计 PRE-CONTRACT 不计红（存量由对账步处置）', () => {
  const g = A('fixture-audit-missing', '2026-10-07')
  assert.equal(g.status, 'PRE-CONTRACT', 'run bundle 是交付记录，不改历史')
  // r.red 隔离证明用 A1 形态夹具（其余门全 N/A/PASS；门①注入契约前日期后 PRE-CONTRACT）——
  // fixture-audit-missing 会连坐门②（era-free）与门①（无会话），不用于红灯聚合断言。
  const r = gateBundle(bundle('fixture-audit-skip-review'), '', { auditDate: '2026-10-07', hitlDate: '2026-10-01' })
  assert.equal(r.gates.delivery.status, 'PRE-CONTRACT')
  assert.equal(r.red, false, 'PRE-CONTRACT 不计入红灯（对账步承接，不机械翻旧账）')
})

test('门A无对象：final.md 缺席 → N/A（bundle 未到交付段，显式标注不静默）', () => {
  const g = A('fixture-early', '2026-10-08')
  assert.equal(g.status, 'N/A')
})

test('门A 豁免形态：quick_factual 无 review.md（编制豁免）而已交付（记账+审计在场）→ PASS 不假红', () => {
  // deepseek-api-pricing 实测形态：quick_factual 编制豁免 review.md（schema-scan CONDITIONAL 同语义），
  // 豁免型缺席不得被 A1 判"交付越过审查"——门不重复裁判豁免已在别处成立的事实。
  const g = A('fixture-audit-quickfactual-delivered', '2026-10-08')
  assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
  assert.match(g.detail, /豁免/)
})

test('门A 豁免反证：非 quick_factual 而记账在场、review.md 缺席 → RED（审查缺席的交付——非豁免形态）', () => {
  // fixture-audit-missing-v1 无 review 但也无记账；此处需要"记账在场 + review 缺席 + 非豁免"形态：
  // 复用 fixture-audit-skip-review 不行（它 review 在场且 FAIL）。构造 = fixture-audit-quickfactual
  // 的镜像——quick_factual 标记剔除即得（本仓 runType 判据 = question.md 类型标记缺席 = other）。
  const g = A('fixture-audit-noreview-delivered', '2026-10-08')
  assert.equal(g.status, 'RED')
  assert.match(g.detail, /review\.md 缺席/)
})

// ── 端到端实测暴露的两处门禁判据缺口（BUG-038/039，2026-10-18）────────────────────────
// 负例留证 2026-10-18：BUG-038（门L 分级判据不容忍 `**A**` 加粗 → 对已分级条目假红）与
//   BUG-039（门③ 不认代理代答 provenance 行；门A 不认「未决项升级到用户裁决」这条既定路径）。
//   红配方（038）：把门L 的分级判据改回 `/[(（]\s*[ABCD]\b/`（不剥强调）→ 本文件 bold-grade 例红。
//   红配方（039）：删掉 isHitl2Mention 的「代理模拟」分支 → 本文件代理行例红；
//     删掉门A 的 escalationNoted/escalationAdjudicated 判据 → escalation 例红。
test('门A升级路径：readiness FAIL + 未决项升级记账 + HITL2 拍板行 → 不判"越过审查前置"（BUG-039）', () => {
  const g = A('fixture-escalation-adjudicated', '2026-10-08')
  assert.notEqual(g.status, 'RED', '按既定处置（未决项升级到用户裁决）走的交付不该被判越过前置')
  assert.doesNotMatch(g.detail, /越过审查前置/)
})

// ── 门④ × D28：新 run 的 final/vN 是**不可变交付副本**，跨版本登记不再写进 v1（写进去 = 交付后
// 改交付物）。跨版本事实住 question.md §Decisions；v1 索引判据只对旧 epoch 保留。──
test('门④ D28：新 run 的 v1 是忠实副本（未登记 v2）→ 不因缺索引红；§Decisions 登记即 PASS', () => {
  const g = V('fixture-version-fresh-copy', '2026-10-24')
  assert.equal(g.status, 'PASS', JSON.stringify(g.detail))
})

test('门③ 不把 final/readable.md 当版本记账（读者版工作件不触发交付段）', () => {
  const tempBase = realpathSync(tmpdir())
  const tempRoot = mkdtempSync(join(tempBase, 'node-gate-reader-only-'))
  try {
    const b = join(tempRoot, 'bundle')
    mkdirSync(join(b, 'final'), { recursive: true })
    writeFileSync(join(b, 'run.md'), '# Run\n- contract: 2026-10-23\n- phase: review\n- next: none\n')
    writeFileSync(join(b, 'question.md'), '# Q\n\n## Decisions\n- 2026-10-23 代答声明：后续 HITL2 由代理模拟作答\n')
    writeFileSync(join(b, 'final', 'readable.md'), '# Reader\n')
    const r = hitl2RowGate(b, join(tempRoot, 'sessions'))
    assert.equal(r.gate.status, 'N/A', '只有 readable.md 时门③无对象，不得把读者版当版本记账')
  } finally {
    if (dirname(tempRoot) === tempBase && basename(tempRoot).startsWith('node-gate-reader-only-')) rmSync(tempRoot, { recursive: true, force: true })
  }
})

test('EXP-040 deliveryGate：review.md 写「无未决项」或 readiness.json 损坏时不得豁免审查未过交付', () => {
  const tempBase = realpathSync(tmpdir())
  const tempRoot = mkdtempSync(join(tempBase, 'node-gate-esc-'))
  try {
    const b = join(tempRoot, 'drt_esc')
    mkdirSync(join(b, 'final'), { recursive: true })
    mkdirSync(join(b, 'review'), { recursive: true })
    writeFileSync(join(b, 'run.md'), '# Run\n- schema: 2\n- created: 2026-12-01\n- phase: delivery\n- delivered: v1\n')
    writeFileSync(join(b, 'question.md'), '# Q\n- 研究类型: comparison\n\n## Decisions\n- HITL2：用户拍板交付\n')
    writeFileSync(join(b, 'audit.md'), '# Audit\n\nCRITICAL: 0\n')
    writeFileSync(join(b, 'final.md'), '# Final\n')
    writeFileSync(join(b, 'final', 'v1.md'), '# v1\n')
    writeFileSync(join(b, 'final', 'readable-v1.md'), '# r1\n')
    writeFileSync(join(b, 'review.md'), '# Review\n- 无未决项（仅版本建议）\n## readiness: FAIL\n')
    writeFileSync(join(b, 'review', 'readiness.json'), JSON.stringify({
      version: 2, round: 1, readiness: 'FAIL', conditional: false,
      counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
    }))
    const g1 = deliveryGate(b, undefined, { requireReview: true })
    assert.equal(g1.status, 'RED')
    assert.match(g1.detail, /越过审查前置/, '「无未决项」不得触发 A1 升级路径豁免')

    writeFileSync(join(b, 'review.md'), '# Review\n- 未决项 1 条按上限升级到本次审阅，由用户裁决。\n## readiness: FAIL\n')
    writeFileSync(join(b, 'review', 'readiness.json'), '{broken json')
    const g2 = deliveryGate(b, undefined, { requireReview: true })
    assert.equal(g2.status, 'RED')
    assert.match(g2.detail, /越过审查前置/, 'readiness.json 损坏时即使出现升级字样也不得放行 A1')
  } finally {
    if (dirname(tempRoot) === tempBase && basename(tempRoot).startsWith('node-gate-esc-')) rmSync(tempRoot, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-13：BUG-805——auditCriticalCount 的标题正则写死 `[a-z0-9_-]`，合法含点号
// slug（`drt_gpt-5.2-eval`）被截成 `drt_gpt-5` → 误报 bundle 标识不符。红配方：把 `.` 从
// `[a-z0-9._-]` 字符集删掉 → 本例 valid 变 false。
test('BUG-805：auditCriticalCount 接受含点号的合法 bundle slug', () => {
  const dotted = 'drt_gpt-5.2-eval'
  assert.deepEqual(auditCriticalCount(structuredAudit(dotted), dotted), { valid: true, count: 0 })
  assert.deepEqual(auditCriticalCount(structuredAudit(dotted), 'drt_other'), {
    valid: false,
    reason: `audit.md 报告 bundle 标识与目录不符（标题 ${dotted}；目录 drt_other）`,
  })
})

// 负例留证 2026-12-20：BUG-873——deliveryGate 的 escalation 豁免扫整个 question.md；模板正文
// 「- 交互契约：仅 HITL1 与 HITL2 两点交互」就被 isHitl2Mention 当 HITL2 拍板行 → FAIL review
// 的交付判 PASS。修复后只认 ## Decisions 内的 HITL2 记录。
test('BUG-873 deliveryGate escalation：只认 ## Decisions 的 HITL2，模板 HITL2 提及不豁免', () => {
  withCompleteBundle((dir) => {
    writeFileSync(join(dir, 'question.md'), '# Q\n- 研究类型: comparison\n\n- 交互契约：仅 HITL1 与 HITL2 两点交互\n\n## Decisions（append-only，最新在上）\n\n- 2026-09-28 HITL1 定稿（fixture）\n')
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## readiness: FAIL\n- 未决项 1 条按上限升级到本次审阅，由用户裁决。\n')
    mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({ version: 2, readiness: 'FAIL', conditional: false, counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }))
    const g = deliveryGate(dir, '2026-10-08')
    assert.equal(g.status, 'RED')
    assert.match(g.detail, /越过审查前置/, '模板里的 HITL2 描述不得触发 escalation 豁免')
  })
})

// 负例留证 2026-12-21：BUG-912——auditCriticalCount 裸扫 text.split 未走 maskMarkdownLines；
// 整份结构化 audit 包进代码围栏仍 valid:true / CRITICAL=0。红配方：开头改回 text.split(/\r?\n/)。
test('BUG-912：整份结构化 audit.md 被围栏包裹 → invalid；正常报告内嵌示例围栏仍 valid', () => {
  const slug = 'drt_demo'
  const report = structuredAudit(slug)
  const fenced = auditCriticalCount('```md\n' + report + '\n```\n', slug)
  assert.equal(fenced.valid, false, '整份报告只是代码示例 → 不得判为结构化报告')
  assert.ok(!fenced.valid && fenced.reason.length > 0, 'invalid 必须带拒收理由')

  assert.deepEqual(auditCriticalCount(report, slug), { valid: true, count: 0 }, '负控：正常报告 valid / count 0')

  const withExample = report.replace('## MAJOR（契约不符 / 转写不符）', '```md\n## 示例\n示例\n```\n\n## MAJOR（契约不符 / 转写不符）')
  assert.deepEqual(auditCriticalCount(withExample, slug), { valid: true, count: 0 }, '正常报告中的示例围栏不得误红')
})

// 负例留证 2026-12-26：M1.1 路径 β — deliveryGate 内容哈希绑定（v3 永不豁免；v2 按契约日断代）。
// 2026-12-27 修复：v2 legacy 断代只看交付文件 mtime，run.md created 回拨不再豁免。
test('M1.1 deliveryGate：v3 哈希绑定绿/失配永不豁免 RED + v2 历史按交付日断代 vs 契约期 RED', () => {
  withCompleteBundle((dir) => {
    const v1Text = '# Final Report v1\n\nVerified claim.\n'
    const v1Sha = createHash('sha256').update(Buffer.from(v1Text, 'utf8')).digest('hex')
    writeFileSync(join(dir, 'final.md'), v1Text)
    writeFileSync(join(dir, 'final', 'v1.md'), v1Text)
    writeFileSync(join(dir, 'review.md'), '# Review\n\nreadiness: PASS\n')
    mkdirSync(join(dir, 'review'), { recursive: true })

    // 1) v3 绑定匹配 → PASS
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({
      version: 3,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-12-26T00:00:00Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
      finalSha256: v1Sha,
      finalRef: 1,
    }))
    const gBound = deliveryGate(dir, '2026-12-26')
    assert.equal(gBound.status, 'PASS', JSON.stringify(gBound))

    // 2) v3 审后改 1 字节 → 即使注入极早日期（2026-10-01）也永不豁免，必 RED
    writeFileSync(join(dir, 'final', 'v1.md'), `${v1Text} `)
    const gTamper = deliveryGate(dir, '2026-10-01')
    assert.equal(gTamper.status, 'RED', 'v3 内容哈希失配永不豁免')
    assert.match(gTamper.detail, /内容哈希/)

    // 3) v2 声明：交付日早于 READINESS_BINDING_CONTRACT_DATE → PRE-CONTRACT；晚于等于 → RED
    writeFileSync(join(dir, 'final', 'v1.md'), v1Text)
    writeFileSync(join(dir, 'run.md'), '# Run\n\n- schema: 2\n- created: 2026-11-28\n- phase: accepted\n')
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({
      version: 2,
      readiness: 'PASS',
      conditional: false,
      round: 1,
      at: '2026-11-28T10:00:00Z',
      counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 1 },
    }))
    // created 写旧日期，但夹具 final.md 的 mtime 是当前时间：不得凭可编辑的 created 取得豁免。
    const gCreatedBackdate = deliveryGate(dir)
    assert.equal(gCreatedBackdate.status, 'RED', JSON.stringify(gCreatedBackdate))
    assert.match(gCreatedBackdate.detail, /v2|review_submit_readiness/)
    // 显式 asOf 仅作历史断代测试注入，等价于旧交付文件的 mtime。
    const gLegacyPre = deliveryGate(dir, '2026-11-28')
    assert.equal(gLegacyPre.status, 'PRE-CONTRACT', JSON.stringify(gLegacyPre))

    writeFileSync(join(dir, 'run.md'), '# Run\n\n- schema: 2\n- created: 2026-12-26\n- phase: accepted\n')
    const gLegacyRed = deliveryGate(dir, '2026-12-26')
    assert.equal(gLegacyRed.status, 'RED', JSON.stringify(gLegacyRed))
    assert.match(gLegacyRed.detail, /v2|review_submit_readiness/)
  })
})

// 负例留证 2026-12-23：BUG-1185 / BUG-1212 — 终轮升级句否定/肯定边界。
test('BUG-1185: deliveryGate escalationNoted checks final round only and rejects 不要/不按上限升级', () => {
  const dir = mkdtempSync(join(tmpdir(), 'r7-1185-'))
  try {
    const name = basename(dir)
    mkdirSync(join(dir, 'final'), { recursive: true })
    writeFileSync(join(dir, 'final.md'), '# Final\n')
    writeFileSync(join(dir, 'final', 'v1.md'), '# v1\n')
    writeFileSync(join(dir, 'audit.md'), [
      `# Evidence Audit — ${name}`, '## 概要', '| 检查 | 结果 |', '| --- | --- |',
      '| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |', '## CRITICAL', '（无）',
    ].join('\n'))
    writeFileSync(join(dir, 'question.md'), '# Q\n\n## Decisions\n- HITL2：用户拍板继续\n')
    writeFileSync(join(dir, 'review.md'), [
      '# 第 1 轮审查', '审查未决项已按上限升级到本次审阅', 'readiness: FAIL', '',
      '# 第 2 轮审查', '本轮不要按上限升级到审阅，请先补证据。', 'readiness: FAIL',
    ].join('\n'))
    const res = deliveryGate(dir)
    assert.equal(res.status, 'RED')
    assert.ok(res.detail.includes('越过审查前置'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('BUG-1212: a genuine escalation sentence with 尚未解决/未经确认/不得不 stays escalation-adjudicated', () => {
  const makeBundle = (reviewLine: string): string => {
    const dir = mkdtempSync(join(tmpdir(), 'r8w2-del-'))
    mkdirSync(join(dir, 'final'), { recursive: true }); mkdirSync(join(dir, 'review'), { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- schema: 2\n- created: 2026-12-01\n- phase: delivery\n- delivered: v1\n')
    writeFileSync(join(dir, 'question.md'), '# Q\n- 研究类型: comparison\n\n## Decisions\n- HITL2：用户拍板交付\n')
    writeFileSync(join(dir, 'audit.md'), `# Evidence Audit — ${basename(dir)}（2026-10-08T00:00:00.000Z）\n\n## 概要\n\n| 检查 | 结果 |\n|---|---|\n| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |\n\n## CRITICAL（伪造链接 / 溯源断链）\n\n（无）\n\n## MAJOR（契约不符 / 转写不符）\n\n（无）\n`)
    writeFileSync(join(dir, 'final.md'), '# Final\n'); writeFileSync(join(dir, 'final', 'v1.md'), '# v1\n'); writeFileSync(join(dir, 'final', 'readable-v1.md'), '# r1\n')
    writeFileSync(join(dir, 'review.md'), `# Review\n- ${reviewLine}\n## readiness: FAIL\n`)
    writeFileSync(join(dir, 'review', 'readiness.json'), JSON.stringify({ version: 2, round: 1, readiness: 'FAIL', conditional: false, counts: { critical: 1, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 } }))
    return dir
  }
  for (const line of [
    '未决项 1 条按上限升级到本次审阅，由用户裁决。',
    '未决项 1 条，尚未解决，按上限升级到本次审阅，由用户裁决。',
    '未决项 1 条，未经确认，按上限升级到本次审阅，由用户裁决。',
    '未决项 1 条，不得不按上限升级到本次审阅，由用户裁决。',
  ]) {
    const dir = makeBundle(line)
    try {
      const g = deliveryGate(dir, undefined, { requireReview: true })
      assert.equal(g.detail.includes('越过审查前置'), false, line)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }
})

// 负例留证 2026-12-25：BUG-1216 / BUG-1217 — run-accept 缺值参数与互斥选项拦截。
test('BUG-1216 / BUG-1217: run-accept --sessions missing value and --repair --no-write mutual exclusion', async () => {
  const { runAcceptArgProblem } = await import('../../../checks/lib/gates/run-accept-args.ts')
  const { readFileSync } = await import('node:fs')
  const pathMod = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const src = readFileSync(pathMod.resolve(dirname(fileURLToPath(import.meta.url)), '../../../checks/run-gates/run-accept.ts'), 'utf8')
  assert.ok(runAcceptArgProblem(['drt_x', '--sessions'])?.includes('需要一个值'))
  assert.equal(runAcceptArgProblem(['drt_x', '--sessions', 'dir']), null)
  assert.ok(runAcceptArgProblem(['drt_repairnowrite', '--repair', '--no-write'])?.includes('互斥'))
  assert.equal(runAcceptArgProblem(['drt_repairnowrite', '--repair']), null)
  assert.ok(src.includes('const argProblem = runAcceptArgProblem(argv)'))
  assert.ok(src.includes('if (argProblem !== null)'))
  assert.ok(src.indexOf('const argProblem = runAcceptArgProblem(argv)') < src.indexOf("if (flag('--repair'))"))
})
