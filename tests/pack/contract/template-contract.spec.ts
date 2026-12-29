// template-contract — 模板里“机器/流程真正消费”的键（keyless，key 级）。
//
// 负例留证 2026-11-18：BUG-251 / BUG-252 / BUG-253 / BUG-277——把模板 quality 改成 Z、gap 改成 maybe、
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { templateText } from '../template-files-helpers.ts'
import { EVIDENCE_FIELDS, QUALITY_VALUES, TIER_VALUES } from '../../../checks/lib/gates/evidence-audit-core.ts'
import { GAP_STATES, LENS_IDS, SCOPE_ROLES } from '../../../checks/lib/gates/findings-core.ts'
import { PLAN_KINDS, planGate } from '../../../checks/lib/gates/plan-gate.ts'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
const CONTRACTS = {
  'question.md': [
    { pattern: /^-\s*研究类型\s*[:：]/m, why: 'runType 的类型判定与 quick_factual 豁免' },
    { pattern: /^##\s*Decisions/m, why: 'schema-scan 的节点1 / 版本记账' },
  ],
  'topics.md': [
    { pattern: /^-\s*must_answer\s*[:：]\s*$/m, why: '仪表盘 must_answer 解析' },
    { pattern: /^-\s*scope_role\s*[:：]/m, why: '门 L 的 primary/comparison 覆盖判据' },
  ],
  'leads.md': [
    { pattern: /^-\s*状态\s*[:：]/m, why: '门 L 的状态行（建议挖深/已排除）' },
    { pattern: /^-\s*支持来源\s*[:：]/m, why: '门 L 的 A–D 分级判据' },
    { pattern: /^-\s*关键线索\s*[:：]/m, why: '门 L 的关键线索行' },
    { pattern: /^-\s*建议\s*owner\s*[:：]/m, why: '门 L 的 owner/topic 覆盖判据' },
  ],
  'findings.md': [
    { pattern: /^##\s*F\d+\s*[:：]/m, why: '仪表盘 findings 解析' },
    { pattern: /^-\s*gap\s*[:：]\s*\S+/m, why: 'gap 四态与补搜判据' },
    { pattern: /^-\s*lenses\s*[:：]/m, why: 'lens 覆盖解析（findings-core）' },
    { pattern: /^-\s*lens_gaps\s*[:：]/m, why: 'lens 缺口解析（findings-core）' },
  ],
  'evidence-entry.md': EVIDENCE_FIELDS.map(key => ({ pattern: new RegExp(`^(?:-\\s*)?${key}\\s*[:：]`, 'm'), why: `evidence 八字段审计消费 ${key}` })),
}
for (const [file, contracts] of Object.entries(CONTRACTS)) {
  test(`${file}：解析器/门禁消费的键在场`, () => {
    const text = templateText(file)
    for (const { pattern, why } of contracts) {
      assert.match(text, pattern, `${file} 缺被消费的键（${why}）——模板是 schema 实例，缺键会让门禁/解析器失明`)
    }
  })
}
test('模板值域 = 审计/门禁闭集（BUG-251/252/253）', () => {
  const evidence = templateText('evidence-entry.md')
  const quality = /^(?:-\s*)?quality\s*[:：]\s*(\S+)/m.exec(evidence)?.[1] ?? ''
  const tier = /^(?:-\s*)?source_tier\s*[:：]\s*(\S+)/m.exec(evidence)?.[1] ?? ''
  assert.ok(QUALITY_VALUES.includes(quality), `evidence 模板 quality=${quality} 必须在 {${QUALITY_VALUES.join('/')}}`)
  assert.ok(TIER_VALUES.includes(tier), `evidence 模板 source_tier=${tier} 必须在 {${TIER_VALUES.join('/')}}`)
  const findings = templateText('findings.md')
  const gaps = [...findings.matchAll(/^-\s*gap\s*[:：]\s*(\S+)/gm)].map(m => m[1])
  assert.ok(gaps.length > 0, 'findings 模板必须有 gap 行')
  for (const gap of gaps) {
    assert.ok(gap !== undefined)
    assert.ok(GAP_STATES.includes(gap), `findings 模板 gap=${gap} 必须在四态内（注释里的枚举不是消费者）`)
  }
  const topics = templateText('topics.md')
  const roles = [...topics.matchAll(/^-\s*scope_role\s*[:：]\s*(\S+)/gm)].map(m => m[1])
  assert.ok(roles.length > 0, 'topics 模板必须有 scope_role 行')
  for (const role of roles) {
    assert.ok(role !== undefined)
    assert.ok(SCOPE_ROLES.includes(role), `topics 模板 scope_role=${role} 必须在四值内`)
  }
})
test('LENS_IDS = content/lenses/*.md 的 id 集合（BUG-277 单一正本）', () => {
  const dir = join(fileURLToPath(new URL('../../../packages/deep-research-pack/content/lenses', import.meta.url)))
  const ids = readdirSync(dir)
    .filter(n => n.endsWith('.md'))
    .map(n => /^id:\s*(\S+)/m.exec(readFileSync(join(dir, n), 'utf8'))?.[1])
    .filter((id): id is string => typeof id === 'string' && id !== '')
    .sort()
  assert.deepEqual([...LENS_IDS].sort(), ids)
})
// 负例留证 2026-11-28：BUG-465——templates/run/plan.md 注释混写 stage 词 `scan/dive/check` 诱导非法 kind，
test('BUG-465：plan.md 模板与 research-planning skill 的 kind/state 枚举与 plan-gate 双向一致', () => {
  const planTpl = templateText('plan.md')
  for (const kind of PLAN_KINDS) {
    assert.ok(planTpl.includes(kind), `templates/run/plan.md 必须明示合法 kind「${kind}」`)
  }
  assert.match(planTpl, /cross-check\s*→\s*check/, 'templates/run/plan.md 必须明示 check 是派生 stage（由 cross-check 派生），不得误导为 kind')
  assert.match(planTpl, /待派发\/进行中\/完成\/阻塞/, 'templates/run/plan.md 必须明示 ## 剩余工作 四值闭集')
  const instantiated = planTpl
    .replace(/<[^>]+>/g, '示例占位')
    .replace(/\|\s*—\s*\|\s*完成\s*\|/, '| W1.1 | 待派发 |')
  const dir = mkdtempSync(join(tmpdir(), 'plan-tpl-465-'))
  try {
    writeFileSync(join(dir, 'plan.md'), instantiated)
    const r = planGate(dir)
    assert.equal(r.status, 'PASS', `实例化后的 plan.md 模板必须过 planGate：${r.detail}`)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  const skillPath = join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md', import.meta.url)))
  const skillText = readFileSync(skillPath, 'utf8')
  const kindLine = /^-\s*`kind`[^\n]*(?:\n\s+[^\n]+)*/m.exec(skillText)?.[0] ?? ''
  assert.ok(kindLine !== '', 'research-planning/SKILL.md 必须含 kind 枚举说明')
  const enumPart = kindLine.split('（')[0]
  assert.ok(enumPart !== undefined)
  const mentioned = [...enumPart.matchAll(/`([a-z-]+)`/g)].map(m => m[1]).filter((t): t is string => t !== undefined && t !== 'kind')
  for (const k of mentioned) {
    assert.ok(PLAN_KINDS.includes(k), `research-planning/SKILL.md 列出的 kind「${k}」不在 PLAN_KINDS（${PLAN_KINDS.join('/')}）`)
  }
  for (const k of PLAN_KINDS) {
    assert.ok(mentioned.includes(k), `research-planning/SKILL.md 漏列合法 kind「${k}」`)
  }
})
// 负例留证 2026-12-01：BUG-496——findings 模板 lens_gaps 占位符「topic × lens 未覆盖的 id」二义，
test('BUG-496：findings 模板 lens_gaps 占位符 = lens id 值域（取自 topics.lenses），无「topic × lens」诱导', () => {
  const tpl = templateText('findings.md')
  assert.match(tpl, /lens_gaps: \[<lens id/, 'templates/run/findings.md 的 lens_gaps 占位符必须写 lens id 值域')
  assert.doesNotMatch(tpl, /topic × lens 未覆盖的 id/, '占位符不得再用「topic × lens」展示形态诱导叙述串')
  const skill = readFileSync(join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md', import.meta.url))), 'utf8')
  assert.match(skill, /值域 = topics\.md 该 topic 的 lenses 闭集/, 'synthesis §1 必须钉 lens/lens_gaps 值域')
})
// 负例留证 2026-12-01：BUG-497——protocol deviations 的 dimension/authority 闭集只住审计侧，
test('BUG-497：synthesis §5④ 明示 deviations 两枚举闭集（dimension/authority）', () => {
  const skill = readFileSync(join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md', import.meta.url))), 'utf8')
  assert.match(skill, /dimension` ∈ `method\/source_scope\/effort\/output\/gates/, 'deviations.dimension 枚举必须在模型面')
  assert.match(skill, /authority` ∈ `user\/library\/method\/type_default\/system\/lead/, 'deviations.authority 枚举必须在模型面')
})
// 负例留证 2026-12-01：BUG-504——「最新轮必须覆盖全部 critical」的合同只住审计侧
test('BUG-504：synthesis §5 要求最新轮覆盖全部 critical 并经 review_record_verdicts 硬验', () => {
  const skill = readFileSync(join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/synthesis/SKILL.md', import.meta.url))), 'utf8')
  assert.match(skill, /review_record_verdicts/, 'synthesis §5 必须通过 review_record_verdicts 落盘裁决')
  assert.match(skill, /最新轮须覆盖全部 critical claim/, 'synthesis §5 必须写明轮覆盖范围')
  assert.match(skill, /改稿后重审重记新轮/, 'synthesis §5 必须写清改稿后重记新轮义务')
})
// 负例留证 2026-12-01：BUG-508——静默区禁令只有「不要播报」的负向约束，真模型仍以状态句
test('BUG-508：静默自主区给可执行下一步（派发后写 journal、对话零可见文本）', () => {
  const lead = readFileSync(join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead.patch.yml', import.meta.url))), 'utf8')
  assert.match(lead, /每次派发后的\*\*唯一动作\*\*是用 write\/edit 在 `journal\.md` 追加一行派发记录/, 'lead persona 必须给可执行动作')
  assert.match(lead, /对话里零可见文本/, 'lead persona 必须钉零可见文本')
  const skill = readFileSync(join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/research-planning/SKILL.md', import.meta.url))), 'utf8')
  assert.match(skill, /\*\*可执行的下一步（2026-12-01，BUG-508）\*\*/, 'research-planning §5 必须给同一可执行下一步')
  assert.match(skill, /这是这条路径上唯一允许产生的"输出"/, '必须写明唯一允许的输出')
})
// 负例留证 2026-12-01：BUG-503——reader-final §11 首段模板只写 final/vN 形态，pre-HITL2 工作稿
test('BUG-503：reader-final §11 首段工作稿指 final.md，冻结时由 bundle_freeze_delivery 改写为 final/vN.md', () => {
  const skill = readFileSync(join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/reader-final/SKILL.md', import.meta.url))), 'utf8')
  assert.match(skill, /> 读者版 · 对应 canonical: final\.md · 以 canonical 为准/, '工作稿首段必须指 final.md')
  assert.match(skill, /bundle_freeze_delivery.*final\/vN\.md/, '冻结交付件首段指针必须交由 bundle_freeze_delivery 自动改写为 final/vN.md')
})
// 负例留证 2026-11-28：BUG-486——protocol.json 的 source_scope.families 含 `web`/`local` 但
test('BUG-486：question-patterns 显式分隔 source_scope.families（含 web/local）与 8 枚内置 content/lenses/*.md', () => {
  const qpPath = join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/question-patterns/SKILL.md', import.meta.url)))
  const qpText = readFileSync(qpPath, 'utf8')
  assert.match(qpText, /families.*web.*local|web.*local.*不是\s*lens/i, 'question-patterns 必须显式说明 web/local 属于来源族 families 而非 content/lenses/*.md 透镜文件')
  const lensesDir = join(fileURLToPath(new URL('../../../packages/deep-research-pack/content/lenses', import.meta.url)))
  const diskIds = new Set(readdirSync(lensesDir).filter(n => n.endsWith('.md')).map(n => n.replace(/\.md$/, '')))
  assert.equal(diskIds.has('web'), false, 'content/lenses/ 不得假冒存在 web.md')
  assert.equal(diskIds.has('local'), false, 'content/lenses/ 不得假冒存在 local.md')
  const tableRows = [...qpText.matchAll(/^\|\s*`([a-z-]+)`\s*\|/gm)].map(m => m[1])
  assert.ok(tableRows.length === diskIds.size, `question-patterns lens 表行数(${tableRows.length}) 必须等于盘上 lenses 数(${diskIds.size})`)
  for (const id of tableRows) {
    assert.ok(id !== undefined)
    assert.ok(diskIds.has(id), `question-patterns 引用了不存在的 lens 文件：${id}.md`)
  }
})
// 负例留证 2026-11-28：BUG-489——research-brief 未约束 protocol.output.sections 自定义节名须与交付语言 H2 对齐，
test('BUG-489：research-brief 显式约定 protocol.output.sections 仅用 6 内置键或交付语言 H2 节名', () => {
  const rbPath = join(fileURLToPath(new URL('../../../packages/deep-research-pack/presets/lead/skills/research-brief/SKILL.md', import.meta.url)))
  const rbText = readFileSync(rbPath, 'utf8')
  assert.match(rbText, /output\.sections/, 'research-brief 必须显式点名 protocol.output.sections 的填写口径')
  assert.match(rbText, /decision.*options.*criteria.*tradeoffs.*risks.*coverage/, 'research-brief 必须列齐 6 个内置标准键')
  assert.match(rbText, /交付语言.*H2|与.*final.*H2.*对齐/, 'research-brief 必须要求自定义章节直接写交付语言 H2 节名')
})
