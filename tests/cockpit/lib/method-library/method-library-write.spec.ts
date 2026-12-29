// 方法库 upsert 回归（keyless）：保存闭环的写盘纯函数——同名覆盖、库头/其它条目保留、默认唯一。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { foldLibrary, type LibraryEntry, type LibrarySections } from '../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import { upsertMethodEntry } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts'

interface EntryOverrides {
  readonly provenance?: string | null
  readonly sections?: Partial<LibrarySections>
  readonly legacyText?: string | null
}

const entry = (name: string, overrides: EntryOverrides = {}): LibraryEntry => ({
  name,
  provenance: '2026-10-28，对话',
  isDefault: false,
  sections: {
    source: `${name} 的找来源`,
    verify: `${name} 的怎么核实`,
    report: `${name} 的报告怎么写`,
    limit: `${name} 的不承诺`,
    ...overrides.sections,
  },
  legacyText: overrides.legacyText ?? null,
})

test('空库 → 新建：标题 + 四行 + provenance', () => {
  const result = upsertMethodEntry('', entry('机房选型'))
  assert.equal(result.action, 'created')
  assert.match(result.text, /^## 机房选型（2026-10-28，对话）\n- 找来源: 机房选型 的找来源\n- 怎么核实:/)
  const parsed = foldLibrary(result.text)
  assert.equal(parsed[0]?.sections.limit, '机房选型 的不承诺')
})

test('同名 → 更新整段，其它条目与库头不动', () => {
  const existing = '# 方法库\n\n## 旧条目\n- 找来源: 旧\n- 怎么核实: 旧\n- 报告怎么写: 旧\n- 不承诺: 旧\n\n## 机房选型\n- 找来源: 旧来源\n- 怎么核实: 旧核实\n- 报告怎么写: 旧报告\n- 不承诺: 旧不承诺\n'
  const result = upsertMethodEntry(existing, entry('机房选型'))
  assert.equal(result.action, 'updated')
  assert.match(result.text, /^# 方法库/)
  assert.match(result.text, /## 旧条目\n- 找来源: 旧/)
  assert.match(result.text, /## 机房选型（2026-10-28，对话）\n- 找来源: 机房选型 的找来源/)
  assert.equal((result.text.match(/## 机房选型/g) ?? []).length, 1)
})

test('同名更新保留旧格式正文（legacyText 追加在四行后）', () => {
  const result = upsertMethodEntry('', entry('机房选型', { legacyText: '- 调查要求: 旧正文' }))
  assert.match(result.text, /- 不承诺: 机房选型 的不承诺\n- 调查要求: 旧正文/)
})

test('默认偏好全库唯一：新条目设默认时清掉其它条目的〔默认偏好〕', () => {
  const existing = '## 旧条目（2026-10-27，对话）〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const result = upsertMethodEntry(existing, entry('新条目'), { defaultAction: 'set' })
  assert.match(result.text, /## 旧条目（2026-10-27，对话）\n/)
  assert.doesNotMatch(result.text, /旧条目[^\n]*〔默认偏好〕/)
  assert.match(result.text, /## 新条目（2026-10-28，对话）〔默认偏好〕/)
})

test('普通内容更新保留目标条目已有的默认标记，忽略 coach 条目携带的默认 flag', () => {
  const existing = '## 机房选型〔默认偏好〕\n- 找来源: 旧来源\n- 怎么核实: 旧核实\n- 报告怎么写: 旧报告\n- 不承诺: 旧不承诺\n'
  const result = upsertMethodEntry(existing, { ...entry('机房选型'), isDefault: false })
  assert.match(result.text, /^## 机房选型（2026-10-28，对话）〔默认偏好〕/m)
  assert.equal((result.text.match(/〔默认偏好〕/g) ?? []).length, 1)
})

test('普通新建忽略 coach 条目携带的默认 flag', () => {
  const result = upsertMethodEntry('', { ...entry('新方法'), isDefault: true })
  assert.doesNotMatch(result.text, /〔默认偏好〕/)
})

test('显式 save-and-set upsert 新建条目并将其设为唯一默认', () => {
  const library = '## 旧条目〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const result = upsertMethodEntry(library, { ...entry('新条目'), isDefault: false }, { defaultAction: 'set' })
  assert.doesNotMatch(result.text, /## 旧条目〔默认偏好〕/)
  assert.match(result.text, /## 新条目（2026-10-28，对话）〔默认偏好〕/)
  assert.equal((result.text.match(/〔默认偏好〕/g) ?? []).length, 1)
})

test('设默认操作只翻转唯一标记并拒绝重名目标', async () => {
  const { setDefaultMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const library = '## 旧条目〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n\n## 目标\n- 找来源: e\n- 怎么核实: f\n- 报告怎么写: g\n- 不承诺: h\n'
  const result = setDefaultMethodEntry(library, '目标')
  assert.match(result.text, /## 旧条目\n/)
  assert.match(result.text, /## 目标〔默认偏好〕\n/)
  assert.equal((result.text.match(/〔默认偏好〕/g) ?? []).length, 1)
  assert.throws(() => setDefaultMethodEntry(`${library}\n## 目标\n- 找来源: x`, '目标'), /重名/)
})

test('普通保存拒绝修补默认标记已重复的库', () => {
  const library = '## 一〔默认偏好〕\n- 找来源: a\n\n## 二〔默认偏好〕\n- 找来源: b\n'
  assert.throws(() => upsertMethodEntry(library, entry('三')), /多个默认偏好/)
})

test('清除默认操作允许库中零个默认标记', async () => {
  const { clearDefaultMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const library = '## 一〔默认偏好〕\n- 找来源: a\n\n## 二〔默认偏好〕\n- 找来源: b\n'
  const result = clearDefaultMethodEntry(library)
  assert.doesNotMatch(result.text, /〔默认偏好〕/)
  assert.equal(result.changed, true)
  assert.equal(clearDefaultMethodEntry(result.text).changed, false)
})

test('缺字段 → fail-loud，不写半截条目', () => {
  assert.throws(() => upsertMethodEntry('', { ...entry('残条目'), sections: { source: 'a', verify: null, report: 'c', limit: 'd' } }), /缺字段：怎么核实/)
  assert.throws(() => upsertMethodEntry('', { ...entry(''), sections: entry('x').sections }), /缺名称/)
})

test('追加到有尾部空行/无换行的库也不粘连', () => {
  const result = upsertMethodEntry('## 旧条目\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d', entry('新条目'))
  assert.match(result.text, /- 不承诺: d\n\n## 新条目/)
  assert.equal(foldLibrary(result.text).length, 2)
})

test('remove：重复名称拒绝选择首条', async () => {
  const { removeMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const duplicated = '## 重名\n- 找来源: a\n\n## 重名\n- 找来源: b\n'
  assert.throws(() => removeMethodEntry(duplicated, '重名'), /重名/)
})

test('remove：同名整段删除，库头与其它条目保留', async () => {
  const { removeMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const library = '# 方法库\n\n## 旧条目\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n\n## 要删的\n- 找来源: 1\n- 怎么核实: 2\n- 报告怎么写: 3\n- 不承诺: 4\n'
  const result = removeMethodEntry(library, '要删的')
  assert.equal(result.removed, true)
  assert.match(result.text, /^# 方法库/)
  assert.match(result.text, /## 旧条目/)
  assert.equal(result.text.includes('要删的'), false)
  assert.equal(removeMethodEntry(result.text, '不存在').removed, false)
})

test('EXP-024 BOM 与 CRLF：含 UTF-8 BOM 的 method-library.md 原地更新/设默认/删除不得复制出重名条目', async () => {
  const { removeMethodEntry, setDefaultMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const bomLib = '\uFEFF## 首条（2026-12-01，用户）\r\n- 找来源: a\r\n- 怎么核实: b\r\n- 报告怎么写: c\r\n- 不承诺: d\r\n'
  const updated = upsertMethodEntry(bomLib, entry('首条', { provenance: '2026-12-01，用户' }))
  assert.equal(updated.action, 'updated', 'BOM 首行必须识别为已有条目 updated 而非 created')
  assert.equal(foldLibrary(updated.text).length, 1, 'BOM 库更新后不得产生重名条目')
  const def = setDefaultMethodEntry(bomLib, '首条')
  assert.equal(foldLibrary(def.text)[0]?.isDefault, true)
  const del = removeMethodEntry(bomLib, '首条')
  assert.equal(del.removed, true)
  assert.equal(foldLibrary(del.text).length, 0)
})

// 负例留证 2026-12-05：BUG-597——provenance 括号内包含 `〔默认偏好〕` 子串时，upsertMethodEntry 误判旧条目为默认并写出双默认。
// 红配方：将 parseMethodHeading(line)?.isDefault 改回 line.includes('〔默认偏好〕') → 本例红。
test('BUG-597 upsertMethodEntry：来源含〔默认偏好〕子串的普通条目不得被误设为默认产生双默认', () => {
  const lib = [
    '## 方法B（2026-12-01，用户）〔默认偏好〕',
    '- 找来源: b1', '- 怎么核实: b2', '- 报告怎么写: b3', '- 不承诺: b4',
    '',
    '## 方法A（参考〔默认偏好〕调整）',
    '- 找来源: a1', '- 怎么核实: a2', '- 报告怎么写: a3', '- 不承诺: a4',
  ].join('\n')
  const res = upsertMethodEntry(lib, entry('方法A', { provenance: '参考〔默认偏好〕调整' }), { defaultAction: 'preserve' })
  const defaults = foldLibrary(res.text).filter(item => item.isDefault).map(item => item.name)
  assert.deepEqual(defaults, ['方法B'], `provenance 含〔默认偏好〕不得污染默认标记: ${JSON.stringify(defaults)}`)
})

// 负例留证 2026-12-05：BUG-619——旧默认标题含非规范尾段时，setDefaultMethodEntry/clearDefaultMethodEntry 跳过不清除，留下双默认。
// 红配方：setDefaultText/clearDefaultMethodEntry 继续跳过 !parsed.wellFormed 行 → 本例红。
test('BUG-619 setDefault/clearDefault：旧默认标题含非规范尾段时仍须正确剥除旧默认标记，维持单默认不变量', async () => {
  const { setDefaultMethodEntry, clearDefaultMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const lib = [
    '## 方法B〔默认偏好〕〔备注〕',
    '- 找来源: b1', '- 怎么核实: b2', '- 报告怎么写: b3', '- 不承诺: b4',
    '',
    '## 方法A',
    '- 找来源: a1', '- 怎么核实: a2', '- 报告怎么写: a3', '- 不承诺: a4',
  ].join('\n')
  const setRes = setDefaultMethodEntry(lib, '方法A')
  const setDefaults = foldLibrary(setRes.text).filter(item => item.isDefault).map(item => item.name)
  assert.deepEqual(setDefaults, ['方法A'], `切默认后全库只能有方法A一个默认: ${setRes.text}`)
  assert.match(setRes.text, /## 方法B〔备注〕/, '非默认其它括注应原样保留')

  const cleared = clearDefaultMethodEntry(lib)
  assert.equal(cleared.changed, true)
  assert.deepEqual(foldLibrary(cleared.text).filter(item => item.isDefault), [], '清除默认必须一并清掉非规范标题上的默认标记')
})

test('V7 6 字段 upsertMethodEntry 写入 - 一句话 与 - 何时用 且折叠完整回读', () => {
  const res = upsertMethodEntry('', {
    ...entry('定价拆解'),
    meta: { summary: '核准产品报价与隐藏约束', whenToUse: '适用多厂商比价；不用于宏观预测' },
  })
  assert.match(res.text, /- 一句话: 核准产品报价与隐藏约束/)
  assert.match(res.text, /- 何时用: 适用多厂商比价；不用于宏观预测/)
  const folded = foldLibrary(res.text)
  assert.equal(folded[0]?.meta?.summary, '核准产品报价与隐藏约束')
  assert.equal(folded[0]?.meta?.whenToUse, '适用多厂商比价；不用于宏观预测')
})

test('V7 新老混居方法库往返：更新老 4 字段条目或删除兄弟条目时保留其他条目的 Tier 1 路由头', async () => {
  const { removeMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const mixed = [
    '## 新六字段法（2026-12-15，对话）〔默认偏好〕',
    '- 一句话: 快速核查厂商定价',
    '- 何时用: 多厂商选型；不用于单源传闻',
    '- 找来源: 官方价目页',
    '- 怎么核实: 同单位折算',
    '- 报告怎么写: 对比表',
    '- 不承诺: 不预测折扣',
    '',
    '## 老四字段法（2026-10-18，用户）',
    '- 找来源: 官网公告',
    '- 怎么核实: 双源核对',
    '- 报告怎么写: 结论简报',
    '- 不承诺: 不猜测未公开数据',
    '',
    '## 待删条目（2026-11-01，用户）',
    '- 找来源: 公开年报',
    '- 怎么核实: 原文对照',
    '- 报告怎么写: 要点列表',
    '- 不承诺: 不估算未披露拆分',
  ].join('\n')

  const afterUpsert = upsertMethodEntry(mixed, {
    ...entry('老四字段法', { provenance: '2026-10-18，用户' }),
  })
  const afterDelete = removeMethodEntry(afterUpsert.text, '待删条目').text
  const items = foldLibrary(afterDelete)
  assert.equal(items.length, 2)
  assert.equal(items[0]?.name, '新六字段法')
  assert.equal(items[0]?.meta?.summary, '快速核查厂商定价')
  assert.equal(items[0]?.meta?.whenToUse, '多厂商选型；不用于单源传闻')
  assert.equal(items[1]?.name, '老四字段法')
  assert.equal(items[1]?.sections.source, '老四字段法 的找来源')
})

// 负例留证 2026-12-20：BUG-880——removeMethodEntry/upsertMethodEntry 用 `/^##\s/m` 切边界，
// 遇到 parseMethodHeading(null) 的「## （补充说明）」夹层提前截断：删 Beta 后 Beta 尾部字段嫁接到 Alpha。
// verify 只查「被删名不在」不看存活条目，故假绿。修复后边界用 parseMethodHeading 同源 + 存活折叠全等。
test('BUG-880 删除/覆盖边界与 parseMethodHeading 同源：## （补充说明） 夹层不污染 Alpha', async () => {
  const { removeMethodEntry, removePreservesSurvivors } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const lib = [
    '## Alpha',
    '- 找来源: alpha-source',
    '- 怎么核实: alpha-verify',
    '- 报告怎么写: alpha-report',
    '- 不承诺: alpha-limit',
    '',
    '## Beta',
    '- 找来源: beta-source',
    '## （补充说明）',
    '- 怎么核实: peer-reviewed only',
    '- 报告怎么写: full report',
    '- 不承诺: no preprints',
    '',
  ].join('\n')
  const before = foldLibrary(lib)
  const alpha = before.find(item => item.name === 'Alpha')
  const removed = removeMethodEntry(lib, 'Beta')
  assert.equal(removed.removed, true)
  assert.deepEqual(foldLibrary(removed.text), before.filter(item => item.name !== 'Beta'), '删除 Beta 不得改动 Alpha 的任何字段')
  assert.equal(foldLibrary(removed.text).find(item => item.name === 'Alpha')?.sections.verify, 'alpha-verify')
  assert.equal(removed.text.includes('补充说明'), false, '夹层与 Beta 尾部字段必须随 Beta 一起删')
  assert.equal(removePreservesSurvivors(lib, removed.text, 'Beta'), true)
  const corrupted = removed.text.replace('- 怎么核实: alpha-verify', '- 怎么核实: peer-reviewed only')
  assert.equal(removePreservesSurvivors(lib, corrupted, 'Beta'), false, '存活字段被改写时 verify 必须报红')
  assert.equal(removePreservesSurvivors(lib, lib, 'Beta'), false, 'Beta 还在时不得算幸存全等')

  const updated = upsertMethodEntry(lib, entry('Beta'), { defaultAction: 'preserve' })
  const afterBeta = foldLibrary(updated.text).find(item => item.name === 'Beta')
  assert.equal(afterBeta?.sections.verify, 'Beta 的怎么核实', '覆盖 Beta 后旧夹层尾部不得回写覆盖新字段')
  assert.equal(updated.text.includes('补充说明'), false)
  assert.equal(foldLibrary(updated.text).length, 2)
  assert.equal(alpha?.sections.source, 'alpha-source')
})

// 负例留证 2026-12-20：BUG-880——parseMethodHeading 先剥 \p{Cf} 认 `〔默\u200b认偏好〕` 为默认，
// stripDefaultMarkerFromHeading 却在原串字面替换失败 → clearDefault 抛「仍残留默认标记」永久锁死。
test('BUG-880 Cf 默认标记：clearDefault 可清掉含零宽字符的默认标注，setDefault 不再被锁死', async () => {
  const { clearDefaultMethodEntry, setDefaultMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const lib = [
    '## 方法A〔默\u200b认偏好〕〔备注〕',
    '- 找来源: a1', '- 怎么核实: a2', '- 报告怎么写: a3', '- 不承诺: a4',
    '',
    '## 方法B',
    '- 找来源: b1', '- 怎么核实: b2', '- 报告怎么写: b3', '- 不承诺: b4',
    '',
  ].join('\n')
  assert.equal(foldLibrary(lib).find(item => item.name === '方法A')?.isDefault, true)
  const cleared = clearDefaultMethodEntry(lib)
  assert.equal(cleared.changed, true, '含 Cf 的默认标记必须被识别并清掉')
  assert.deepEqual(foldLibrary(cleared.text).filter(item => item.isDefault), [])
  assert.ok(cleared.text.includes('〔备注〕'), '非默认尾注不得被删')
  const set = setDefaultMethodEntry(lib, '方法B')
  assert.deepEqual(foldLibrary(set.text).filter(item => item.isDefault).map(item => item.name), ['方法B'])
})

// 负例留证 2026-12-21：BUG-933——setDefaultMethodEntry 只数 well-formed 同名标题，1 合法 + 1 畸形同名被放行，产出 2 条同名条目。
// 红配方：把重复判定退回 matches.length > 1 且仅在 0 合法时才查 folded → 本例 ACCEPTED 红。
test('BUG-933 setDefaultMethodEntry：1 合法 + 1 畸形同名须按重名拒绝，唯一合法与缺名仍按原行为', async () => {
  const { setDefaultMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const dup = [
    '## Alpha（2026-01-01）trailing-junk',
    '- 找来源: a', '- 怎么核实: b', '- 报告怎么写: c', '- 不承诺: d',
    '',
    '## Alpha（2026-01-01）',
    '- 找来源: a', '- 怎么核实: b', '- 报告怎么写: c', '- 不承诺: d',
    '',
  ].join('\n')
  assert.throws(() => setDefaultMethodEntry(dup, 'Alpha'), /重名/)
  const unique = '## Beta（2026-01-01）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  assert.match(setDefaultMethodEntry(unique, 'Beta').text, /## Beta（2026-01-01）〔默认偏好〕/)
  assert.throws(() => setDefaultMethodEntry(unique, 'Missing'), /没有「Missing」/)
})

// 负例留证 2026-12-22：BUG-1028 — upsertMethodEntry 用未遮罩行重算 isDefault，含 HTML 注释的默认条目丢默认。
test('BUG-1028 upsertMethodEntry：HTML 注释隔开的默认条目 preserve 更新后保留 isDefault', () => {
  const lib = '## Alpha（2026-12-22）<!-- note -->〔默认偏好〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  assert.equal(foldLibrary(lib)[0]?.isDefault, true)
  const out = upsertMethodEntry(lib, entry('Alpha'), { defaultAction: 'preserve' })
  assert.equal(out.action, 'updated')
  assert.equal(foldLibrary(out.text)[0]?.isDefault, true, 'preserve 更新后 isDefault 须仍为 true')
})

// 负例留证 2026-12-22：BUG-1029 — clearDefaultMethodEntry 遇注释内默认标记死锁且误删 provenance 括号内标记。
test('BUG-1029 clearDefaultMethodEntry：清除含注释默认标记不死锁，且保留 provenance 括号内标记', async () => {
  const { clearDefaultMethodEntry } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const commented = '## Alpha（2026-12-22）〔默认<!-- -->偏好〕〔备注〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const clearedComment = clearDefaultMethodEntry(commented)
  assert.equal(clearedComment.changed, true)
  assert.equal(foldLibrary(clearedComment.text)[0]?.isDefault, false)

  const inProv = '## Alpha（a〔默认偏好〕）〔默认偏好〕〔备注〕\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const clearedProv = clearDefaultMethodEntry(inProv)
  assert.equal(foldLibrary(clearedProv.text)[0]?.isDefault, false)
  assert.equal(foldLibrary(clearedProv.text)[0]?.provenance, 'a〔默认偏好〕', 'provenance 内标记须原样保留')
})

// 负例留证 2026-12-22：BUG-1033 — upsertMethodEntry 不得压扁无关条目代码块内的连续空行。
test('BUG-1033 upsertMethodEntry：仅收敛拼接缝空行，保留无关条目代码块内连续空行', () => {
  const lib = [
    '## Alpha（2026-12-22）',
    '- 找来源: old', '- 怎么核实: b', '- 报告怎么写: c', '- 不承诺: d',
    '',
    '## Beta（2026-12-22）',
    '- 找来源: b1', '- 怎么核实: b2', '- 报告怎么写: b3', '- 不承诺: b4',
    '```txt',
    'line1',
    '',
    '',
    'line2',
    '```',
    '',
  ].join('\n')
  const out = upsertMethodEntry(lib, entry('Alpha'), { defaultAction: 'preserve' })
  assert.ok(out.text.includes('line1\n\n\nline2'), '无关条目 Beta 代码块内的连续空行须原样保留')
})

// 负例留证 2026-12-22：BUG-1035 — 方法名缺少 Unicode NFC 归一化，允许 Café(NFC) 与 Cafe\u0301(NFD) 同名共存。
test('BUG-1035 upsertMethodEntry & foldLibrary：NFC 与 NFD 等价方法名归入同一条目', () => {
  const lib = '## Caf\u00e9（2026-12-22）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const res = upsertMethodEntry(lib, entry('Cafe\u0301'), { defaultAction: 'preserve' })
  assert.equal(res.action, 'updated', 'NFD Cafe\\u0301 须命中已有 NFC Café')
  assert.equal(foldLibrary(res.text).length, 1, '不得因 NFC/NFD 差异创建重复条目')
})

// 负例留证 2026-12-23：BUG-1087 / BUG-1090 — removePreservesSurvivors NFC 归一 + parseMethodLibraryCommand 拒重复键与 NFC。
test('BUG-1090 / BUG-1087 method-library：NFD removePreservesSurvivors 通过且 command 解析拒重复键', async () => {
  const { removePreservesSurvivors } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts')
  const { parseMethodLibraryCommand, parseJsonRecord } = await import('../../../../packages/deep-research-pack/src/lib/method-library/method-library-operation.ts')
  const libNfc = '## Caf\u00e9（2026-12-23）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  assert.equal(removePreservesSurvivors(libNfc, '', 'Cafe\u0301'), true, 'NFD 删除名必须匹配 NFC 条目')
  assert.equal(parseMethodLibraryCommand('【方法库操作】{"operationId":"1234567890123456","action":"remove","name":"good","name":"evil"}'), null, '重复键 command 必须拒收')
  assert.equal(parseJsonRecord('{"name":"good","name":"evil"}'), null, '重复键 JSON 记录必须拒收')
  const nfdCmd = parseMethodLibraryCommand('【方法库操作】{"operationId":"1234567890123456","action":"remove","name":"Cafe\\u0301"}')
  assert.equal(nfdCmd?.name, 'Caf\u00e9', 'command.name 须归一到 NFC')
})

// 负例留证 2026-12-23：BUG-1135 — upsertMethodEntry 拒收注入默认标记、标题或隐形格式符的 provenance。
test('BUG-1135: upsertMethodEntry rejects provenance that injects default mark or headings', () => {
  assert.throws(() => upsertMethodEntry('', {
    name: 'Test',
    provenance: '2026-01-01）〔默认偏好〕\n## Injected\n- 找来源: evil',
    isDefault: false,
    sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
    legacyText: null,
  }, { defaultAction: 'preserve' }))
  assert.throws(() => upsertMethodEntry('', {
    name: 'Test',
    provenance: 'bad\u200bprov',
    isDefault: false,
    sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
    legacyText: null,
  }, { defaultAction: 'preserve' }))
  const ok = upsertMethodEntry('', {
    name: 'Clean',
    provenance: '2026-12-23',
    isDefault: false,
    sections: { source: 'a', verify: 'b', report: 'c', limit: 'd' },
    legacyText: null,
  }, { defaultAction: 'preserve' })
  assert.deepEqual(foldLibrary(ok.text).map(e => ({ name: e.name, provenance: e.provenance, isDefault: e.isDefault })), [
    { name: 'Clean', provenance: '2026-12-23', isDefault: false },
  ])
})
