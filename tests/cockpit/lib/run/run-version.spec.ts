// tests/cockpit/lib/run/run-version.spec.ts —— rerun 版本面的 keyless 契约。
// 家 = packages/deep-research-pack/src/lib/run/run-version.ts；夹具 = tests/fixtures/run-rerun/。
// 钉住：① 版本只从盘上事实推（plan 头 `图版本：vN`、重写记录、plan/vN、final/vN、present 见证），
// 不从散文猜；② 头/记录不一致要报，不 picking 一个装作没冲突；③ 无声明版本说「未声明」；
// ④ 交付版本按版本账推定要标「推定」（present 不携带版本号）；⑤ 快照编号 >= 当前版本 = 异常。
//
// 夹具留证 2026-10-23：BUG-043 同族（观察面把数据缺失说成状态）——run-rerun 夹具把
// 「v1 已交付 / v2 在飞 / final.md 工作稿」三件同时摆在盘上；若版本面退回「final.md 在场 =
// 已交付」，本文件与 client-load 的交付断言一起变红。

import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isRerunPendingDelivery, runVersionFaceOf } from '../../../../packages/deep-research-pack/src/lib/run/run-version.ts'

const fixture = (name: string): string => readFileSync(new URL(`../../../fixtures/run-rerun/${name}`, import.meta.url), 'utf8')

const baseFacts = () => ({
  planText: fixture('plan.md'),
  planSnapshotNames: ['v1.md'],
  finalFileNames: ['v1.md'],
  questionText: fixture('question.md'),
  delivered: true,
  hitlPending: true,
  draftPresent: true,
})

test('v1 已交付 + v2 证据扩张 rerun 在飞 → 三态一行说清，不把工作稿说成已交付', () => {
  const face = runVersionFaceOf(baseFacts())
  assert.equal(face.currentPlanVersion, 2)
  assert.equal(face.recordedPlanVersion, 2)
  assert.equal(face.versionConflicted, false)
  assert.deepEqual(face.planSnapshots, [1])
  assert.deepEqual(face.snapshotAnomaly, [])
  assert.equal(face.deliveredFinalVersion, 1)
  assert.equal(face.deliveryVersionAmbiguous, false)
  assert.equal(face.rerun?.version, 2)
  assert.equal(face.rerun?.kind, 'evidence-expansion')
  assert.equal(face.state, 'pending-hitl2')
  assert.equal(face.label, 'v1 已交付 · v2 证据扩张 rerun · 当前工作稿 · HITL2 待审')
})

test('已交付且无 rerun、无工作稿 → 只说 v1 已交付', () => {
  const face = runVersionFaceOf({ ...baseFacts(), questionText: '# Q\n', draftPresent: false, hitlPending: false })
  assert.equal(face.rerun, null)
  assert.equal(face.state, 'delivered')
  assert.equal(face.label, 'v1 已交付')
})

test('声明了 rerun 但还没交付 → 未交付 + rerun 在飞，不出现“已交付”', () => {
  const face = runVersionFaceOf({ ...baseFacts(), finalFileNames: [], delivered: false, hitlPending: false })
  assert.equal(face.deliveredFinalVersion, null)
  assert.equal(face.state, 'rerun-in-progress')
  assert.equal(face.label, '未交付 · v2 证据扩张 rerun · 当前工作稿')
  assert.doesNotMatch(face.label, /已交付/)
})

test('HITL2 待审优先级最高：rerun 未交付也先说等你拍板', () => {
  const face = runVersionFaceOf({ ...baseFacts(), finalFileNames: [], delivered: false })
  assert.equal(face.state, 'pending-hitl2')
  assert.match(face.label, /HITL2 待审$/)
})

test('plan 头与重写记录版本不一致 → 两个都报，不静默取一个', () => {
  const planText = '# Plan\n\n> 图版本：v6（旧）\n\n## 重写记录\n\n- 2026-10-22 / 图版本 v7 / 动作=加节点\n'
  const face = runVersionFaceOf({ ...baseFacts(), planText, planSnapshotNames: [] })
  assert.equal(face.currentPlanVersion, 6)
  assert.equal(face.recordedPlanVersion, 7)
  assert.equal(face.versionConflicted, true)
  assert.match(face.label, /版本声明不一致（头 v6 \/ 记录 v7）/)
})

test('模板样板里的 `图版本：v1` 不夺权：头部取真正的声明（最后一条），记录接收斜杠形态', () => {
  const planText = [
    '# Plan',
    '',
    '> 供 byId 解析但不画图；图版本：v1（每次重写递增）——重写前先落快照。',
    '',
    '**图版本：v2**（2026-10-23 重写）',
    '',
    '## 重写记录',
    '',
    '- 2026-10-23 / v2 / 加 W2.1 / 原因=补证',
    '- 2026-10-22 / v1 / 立项建图 / 无重写',
  ].join('\n')
  const face = runVersionFaceOf({ ...baseFacts(), planText, questionText: '# Q\n', planSnapshotNames: ['v1.md'] })
  assert.equal(face.currentPlanVersion, 2)
  assert.equal(face.recordedPlanVersion, 2)
  assert.equal(face.versionConflicted, false)
  assert.deepEqual(face.planSnapshots, [1])
})

test('没有机器可读版本行 → 说未声明，不从标题或快照反推', () => {
  const planText = '# Plan — 只有 H1 的 plan v2\n\n| id | deps |\n|---|---|\n| W1.1 | — |\n'
  const face = runVersionFaceOf({ ...baseFacts(), planText, questionText: '# Q\n', planSnapshotNames: [] })
  assert.equal(face.currentPlanVersion, null)
  assert.equal(face.recordedPlanVersion, null)
  assert.match(face.label, /plan 版本未声明/)
  // H1 里的 "plan v2" 不得被当成版本。
  assert.doesNotMatch(face.label, /v2 证据扩张/)
})

test('快照编号 ≥ 当前版本 → 异常，不当旧图用', () => {
  const face = runVersionFaceOf({ ...baseFacts(), planSnapshotNames: ['v1.md', 'v3.md'] })
  assert.deepEqual(face.planSnapshots, [1, 3])
  assert.deepEqual(face.snapshotAnomaly, [3])
  assert.match(face.label, /plan\/v3 快照编号异常/)
})

test('版本账 v2 但 present 只点名 final.md → 交付的是哪版未记载，不拿版本账冒充', () => {
  const face = runVersionFaceOf({ ...baseFacts(), finalFileNames: ['v1.md', 'v2.md'], questionText: '# Q\n', hitlPending: false })
  assert.equal(face.deliveredFinalVersion, null)
  assert.equal(face.deliveryVersionAmbiguous, true)
  assert.equal(face.label, '已交付（版本未记载；版本账 v2） · 当前工作稿')
  assert.doesNotMatch(face.label, /v2 已交付/)
})

test('present 点名 final/v3.md → 交付版本说准（不需要推定）', () => {
  const face = runVersionFaceOf({
    ...baseFacts(),
    finalFileNames: ['v1.md', 'v2.md', 'v3.md'],
    deliveredVersion: 3,
    questionText: '# Q\n',
    hitlPending: false,
  })
  assert.equal(face.deliveredFinalVersion, 3)
  assert.equal(face.deliveryVersionAmbiguous, false)
  assert.equal(face.label, 'v3 已交付 · 当前工作稿')
})

test('表述修订声明：版本号不冒充证据扩张', () => {
  const face = runVersionFaceOf({
    ...baseFacts(),
    questionText: '# Q\n\n> rerun: v2 · polish · 2026-10-22 · 触发：措辞修订\n',
    finalFileNames: [],
    delivered: false,
    hitlPending: false,
    draftPresent: false,
  })
  assert.equal(face.rerun?.kind, 'polish')
  assert.match(face.label, /表述修订 rerun/)
})

test('版本账在但 present 不在 journal 窗口 → 说“交付未见证”，不说未交付', () => {
  const face = runVersionFaceOf({ ...baseFacts(), questionText: '# Q\n', delivered: false, hitlPending: false, draftPresent: false })
  assert.equal(face.ledgerFinalVersion, 1)
  assert.equal(face.deliveredFinalVersion, null)
  assert.equal(face.label, 'v1 版本账 · 交付未见证')
  assert.doesNotMatch(face.label, /已交付|未交付/)
})

test('模板里的 rerun 示例行不是声明：无真实日期/带占位符一律不算', () => {
  const template = '# Q\n\n<!-- 示例：\n> rerun: v2 · evidence-expansion · YYYY-MM-DD · 触发：<一句话>\n-->\n'
  assert.equal(runVersionFaceOf({ ...baseFacts(), questionText: template, finalFileNames: [] }).rerun, null)
  const placeholder = '# Q\n\n> rerun: v2 · evidence-expansion · 2026-10-23 · 触发：<一句话>\n'
  assert.equal(runVersionFaceOf({ ...baseFacts(), questionText: placeholder }).rerun, null)
  const real = '# Q\n\n> rerun: v2 · evidence-expansion · 2026-10-23 · 触发：补证\n'
  assert.equal(runVersionFaceOf({ ...baseFacts(), questionText: real }).rerun?.version, 2)
})

test('fail-soft：全空输入不 throw，如实未交付且无版本', () => {
  const face = runVersionFaceOf({})
  assert.equal(face.currentPlanVersion, null)
  assert.equal(face.planSnapshots.length, 0)
  assert.equal(face.ledgerFinalVersion, 0)
  assert.equal(face.deliveredFinalVersion, null)
  assert.equal(face.rerun, null)
  assert.equal(face.state, 'none')
  assert.equal(face.label, '未交付')
})

// 负例留证 2026-11-12：BUG-101——presented=false 时 deliveredVersion 仍渲染「已交付」。
// 还原法 = deliveredFinalVersion 无条件取 explicitDelivered。
test('BUG-101 没有 present（delivered=false）→ 不认 deliveredVersion/label 已交付', () => {
  const face = runVersionFaceOf({ delivered: false, deliveredVersion: 9, finalFileNames: ['v1.md'], planText: '图版本：v2' })
  assert.equal(face.deliveredFinalVersion, null)
  assert.doesNotMatch(face.label, /已交付 v9/)
})

// 负例留证 2026-11-12：BUG-102 / BUG-112——正文版本引用/普通斜杠 bullet 不得制造头版本或冲突。
// 还原法 = planVersionsOf 全文取最后一条 / recorded 恢复无上下文斜杠分支。
test('BUG-102 / BUG-112 头部 v2 + 正文旧版引用 v1 → current=2；普通 `- 参考 / v1 /` 不产生 recorded', () => {
  const text = ['# Plan', '', '图版本：v2', '', '## 备注', '旧版图版本：v1 已废弃', '- 参考 / v1 / 旧方案示例', ''].join('\n')
  const face = runVersionFaceOf({ delivered: false, finalFileNames: [], planText: text })
  assert.equal(face.currentPlanVersion, 2)
  assert.equal(face.recordedPlanVersion, null)
  assert.equal(face.versionConflicted, false)
  const realRecord = ['# Plan', '', '图版本：v3', '', '- 2026-11-12 / v1 / 重写记录', ''].join('\n')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: realRecord }).recordedPlanVersion, 1)
})

// 负例留证 2026-11-12：BUG-105——`polish-extra` 被 \b 截成 polish。还原法 = 恢复 \b。
test('BUG-105 rerun kind 必须有分隔符/行尾边界，后缀不截断', () => {
  const base = (kind: string): string => ['# Q', '', `> rerun: v2 · ${kind} 2026-11-12`, ''].join('\n')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: '', questionText: base('polish') }).rerun?.kind, 'polish')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: '', questionText: base('structural') }).rerun?.kind, 'structural')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: '', questionText: base('evidence-expansion') }).rerun?.kind, 'evidence-expansion')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: '', questionText: base('polish-extra') }).rerun, null)
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: '', questionText: base('structural-extra') }).rerun, null)
})

// 负例留证 2026-11-13：BUG-125——无 ## 时 run-version 也取 last。
test('BUG-125 无 ## 的 plan：头部 v2 + 正文旧 v1 → current=2', () => {
  const text = ['# Plan', '', '图版本：v2', '', '旧版图版本：v1 已废弃', ''].join('\n')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: text }).currentPlanVersion, 2)
})

// 负例留证 2026-12-04：BUG-572——run-version.ts 只认 `图版本：vN` 漏掉英文 `plan_version: vN`（plan-index 已支持）。
test('BUG-572 runVersionFaceOf：识别英文头声明 plan_version: vN（并与正文旧版隔离）', () => {
  const text = ['# Plan', '', 'plan_version: v3', '', '## Notes', 'plan_version: v1 deprecated', ''].join('\n')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: text }).currentPlanVersion, 3)
})

// 负例留证 2026-12-05：BUG-620——rerunDeclarationOf 只取首条 > rerun: 行且拒绝一切含 `<` 的触发原因（如 P99 < 100ms），
// 将进行中的 v3 重跑与含比较符的重跑误判为 delivered。
// 红配方：改回单次 .exec() 或 rest.includes('<') → 两例均错判 state='delivered' 红。
test('BUG-620 runVersionFaceOf：多轮 > rerun: 取最高版本，且支持触发原因中的数学 <（不误当模板占位符）', () => {
  const qMulti = [
    '# Question — demo',
    '',
    '<!-- > rerun: v99 · structural · 2026-01-01 · 触发：<占位示例> -->',
    '> rerun: v2 · evidence-expansion · 2026-12-01 · 触发：首轮补证据',
    '> rerun: v3 · evidence-expansion · 2026-12-04 · 触发：再补第二轮证据',
  ].join('\n')
  const face1 = runVersionFaceOf({
    planText: '图版本：v3',
    finalFileNames: ['v1.md', 'v2.md'],
    questionText: qMulti,
    delivered: true,
    deliveredVersion: 2,
    draftPresent: true,
  })
  assert.equal(face1.rerun?.version, 3, '多轮 > rerun: 必须命中最新版本 v3（且跳过 HTML 注释）')
  assert.notEqual(face1.state, 'delivered', 'v3 重跑在飞不得误判为 v2 已交付')

  const qLess = [
    '# Question — demo',
    '',
    '> rerun: v2 · evidence-expansion · 2026-12-04 · 触发：补充 P99 < 100ms 基准测试',
  ].join('\n')
  const face2 = runVersionFaceOf({
    planText: '图版本：v2',
    finalFileNames: ['v1.md'],
    questionText: qLess,
    delivered: true,
    deliveredVersion: 1,
    draftPresent: true,
  })
  assert.equal(face2.rerun?.version, 2, '触发原因含 `< 100ms` 比较符不得被整行丢弃')
  assert.notEqual(face2.state, 'delivered')

  // 负控：真正的模板占位符 <YYYY-MM-DD> / <trigger> 仍须拒绝
  const qTpl = ['# Q', '', '> rerun: v2 · polish · 2026-12-04 · <trigger>'].join('\n')
  assert.equal(runVersionFaceOf({ delivered: false, finalFileNames: [], planText: '', questionText: qTpl }).rerun, null)
})

// 负例留证 2026-12-21：BUG-927——RERUN_DECLARATION_RE 有 /i 但 kind 未归一化，`Polish` 进大小写敏感字典 → 标签字面 undefined。
// 红配方：去掉 match[2].toLowerCase() → kind 保留 Polish，label 出现 undefined 红。
test('BUG-927 runVersionFaceOf：rerun kind 大小写归一为小写枚举，标签不出现 undefined', () => {
  const q = (kind: string): string => ['# Q', '', `> rerun: v2 · ${kind} · 2026-12-20 · 修订表述`, ''].join('\n')
  for (const kind of ['Polish', 'POLISH']) {
    const face = runVersionFaceOf({
      planText: '# Plan\n\n> 图版本：v2\n',
      questionText: q(kind),
      finalFileNames: ['v1.md'],
      delivered: true,
      deliveredVersion: 1,
      hitlPending: false,
    })
    assert.equal(face.rerun?.kind, 'polish')
    assert.match(face.label, /表述修订 rerun/)
    assert.equal(face.label.includes('undefined'), false)
  }
  const lower = runVersionFaceOf({
    planText: '# Plan\n\n> 图版本：v2\n',
    questionText: q('polish'),
    finalFileNames: ['v1.md'],
    delivered: true,
    deliveredVersion: 1,
    hitlPending: false,
  })
  assert.equal(lower.rerun?.kind, 'polish', '小写负控保持现状')
  const unknown = runVersionFaceOf({ planText: '', finalFileNames: [], questionText: q('polish-extra') })
  assert.equal(unknown.rerun, null, '未知 kind 不构成声明')
  assert.equal(unknown.label.includes('undefined'), false)
})

// 负例留证 2026-12-22：BUG-1042 — run-version.ts 须遮罩代码围栏，围栏内 > rerun: 与 图版本：不得篡改真实状态。
test('BUG-1042 run-version：围栏内的 rerun 声明与图版本引用不得生效', () => {
  assert.equal(
    isRerunPendingDelivery('```markdown\n> rerun: v2 · evidence-expansion · 2026-10-01\n```\n', 1),
    false,
    '围栏内 > rerun: 不得判 pending',
  )
  const face = runVersionFaceOf({
    delivered: false,
    finalFileNames: [],
    planText: '# Plan\n\n图版本：v2\n\n```markdown\n图版本：v9\n```\n',
  })
  assert.equal(face.currentPlanVersion, 2, '围栏内 图版本：v9 不得覆盖正文 v2')
  // 正控：正文真实 rerun 仍有效
  assert.equal(
    isRerunPendingDelivery('> rerun: v2 · evidence-expansion · 2026-10-01\n', 1),
    true,
  )
})
