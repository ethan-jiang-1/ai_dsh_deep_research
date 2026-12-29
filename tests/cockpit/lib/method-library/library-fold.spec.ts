// 负例留证 2026-11-12：BUG-081（名称含全角括号被当 provenance）
// 负例留证 2026-11-12：BUG-082（默认判定裸子串）
// 负例留证 2026-11-12：BUG-083（tab heading 读写口径不一致）
// 负例留证 2026-11-12：BUG-085（marker/provenance 反序复制条目）
// 负例留证 2026-11-12：BUG-093（四字段 bullet/缩进/全角冒号变体读空）
// 方法库折算回归（library-fold）——「研究配置」页签数据面（D25 期 1 + detail-ux 期 1.5）。
// 四字段新格式 + 旧格式兼容 + 解析容错 + 指令生成（管理动词正本 = research-brief skill；
// 面板只生成不直写）。红证：模块缺席/断言松绑即红（node --test 直接可验）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { foldLibrary, instructionOf, editInstruction, createInstruction, saveInstruction, renderLibraryEntry, flattenSectionValue, summaryOfEntry, SUMMARY_MAX_LENGTH, SECTION_LABELS, libraryReadStateOf, methodNameIssue, parseMethodHeading, type LibraryEntry, type ParsedMethodHeading } from '../../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import { upsertMethodEntry, clearDefaultMethodEntry, setDefaultMethodEntry, removeMethodEntry } from '../../../../packages/deep-research-pack/src/lib/method-library/method-library-write.ts'
import { findDefaultMethod } from '../../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { SELFTEST_LIBRARY } from '../../../../checks/lib/test-infra/selftest-library.ts'
import { locateSessionStrategy, SHOW_MORE_SESSIONS_PATTERN } from '../../../../checks/lib/shared/web-ui-nav.ts'
import { METHOD_PRESETS_SKILL_PATH, methodPresetsFromSkillFile, patternMethodMappingFromSkill, baselineDisciplinesFromSkill } from '../../../../checks/lib/test-infra/method-presets.ts'
// 数据面正本 = lib/config-tables.ts（2026-10-27 卫生轮：常量从 700 行视图里搬出，测试直接 import，
// 不再用 ts.createSourceFile 扒 TSX 源码——旧做法会为"视图重构"造出与业务无关的红）
import { BASELINE_DISCIPLINES, BUILTIN_PREFERENCES, DEMO_ENTRY, PATTERN_METHOD_RULES, SECTIONS } from '../../../../packages/deep-research-pack/src/lib/shared/config-tables.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
// 解析器 = checks/lib/test-infra/method-presets.ts（与 client-load.entry 共用的唯一解析入口；防第四份
// 手写副本漂移——总卡发现 14）。本文件只负责"客户端常量 ↔ skill 表 ↔ 期望"三方对钉。
const METHOD_PRESETS_SKILL = join(ROOT, METHOD_PRESETS_SKILL_PATH)
const METHOD_LIBRARY_GUIDE = join(ROOT, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'references', 'method-library-guide.md')
// COPY_PINS 文案正本现全量住 locales/zh.ts + zh-fold.ts（ResearchConfigTab 已于 V5.5 退役）。

// Expected projection is deliberately independent from the client constant and parsed from the canonical skill.
const EXPECTED_BUILTIN_PREFERENCES = [
  {
    name: '事实核查',
    summary: '核准具体事实/数字/状态的对象、时点与口径',
    sections: {
      source: '官方/原始来源优先，第三方只作线索',
      verify: '逐字转写核对；关键来源独立重抓；单源结论显式标注',
      report: '快答首屏：答案+口径+依据+限制',
      limit: '不做领域覆盖；"快"由深度决定',
    },
  },
  {
    name: '领域地图',
    summary: '摸清谁在做什么、到哪一步',
    sections: {
      source: '广度优先铺方向，多类来源交叉定位阵营',
      verify: '覆盖对账：每个子域至少一条可核来源；盲点显式标注',
      report: '地图式：分节定位+关系+时效边界',
      limit: '不把未覆盖说成不存在',
    },
  },
  {
    name: '主张核查',
    summary: '查证一个说法是真是假',
    sections: {
      source: '对称检索：正反同权重；追原始出处',
      verify: '反例权重最高；判定四态（成立/部分/不成立/证据不足）',
      report: '判定+证据强度分级+最强反证单列',
      limit: '不预设真伪；不做只找赞同的检索',
    },
  },
  {
    name: '方案比较',
    summary: '把几个选项放在同一标准下比',
    sections: {
      source: '各选项同维度查证；厂商资料与实际使用反馈并重',
      verify: '口径对齐才可比；价值权衡与事实分开',
      report: '维度化对比+适用情境+取舍说明',
      limit: '不替用户决定偏好；无场景不推唯一答案',
    },
  },
  {
    name: '时间线与信号',
    summary: '按官方节点排时间线，用预列指标判断走到哪了',
    sections: {
      source: '官方变更点（release notes／changelog／公告／生效日）为骨，媒体报道为肉；每个节点必须落在官方出处上',
      verify: '每节点带日期与出处；「现状」标注截至时刻；先列可观察指标与阈值，再下趋势判断；趋势与事实分句',
      report: '首屏仍走既有骨架（六段或快速缩略）；正文按时间线组织（节点＋日期＋出处）→ 现状截点 → 指标读数表 → 趋势判断（显式标「判断」）→ 覆盖边界',
      limit: '不做无时间窗的预测；不把趋势判断写成事实',
    },
  },
]

// canonical 解析 = checks/lib/test-infra/method-presets.ts（表头/行列数/防空集 fail-loud；与
// client-load.entry 共用同一入口）——本文件不再自带第二份 Markdown 表解析器。




test('内置研究偏好与 research-brief 方法预设表逐字段一致', () => {
  const canonical = methodPresetsFromSkillFile(METHOD_PRESETS_SKILL)
  assert.deepEqual(BUILTIN_PREFERENCES, canonical, '客户端内置偏好必须逐字段投影 canonical skill 表')
  assert.deepEqual(canonical, EXPECTED_BUILTIN_PREFERENCES, 'canonical skill 方法预设表发生了需显式审视的内容变化')

})


test('显示名一致性：客户端 SECTIONS 标签 ↔ lib SECTION_LABELS 逐字逐序一致', () => {
  assert.deepEqual(SECTIONS, SECTION_LABELS.map(({ key, label }) => ({ key, label })),
    '面板显示标签必须与库格式/指令载荷同名（发现 13：曾漂移为「找什么资料／明确不承诺」）')
})




test('推荐映射 / 六条底线 = skill 投影（同钉）', () => {
  const skillText = readFileSync(METHOD_PRESETS_SKILL, 'utf8')
  assert.deepEqual(PATTERN_METHOD_RULES, patternMethodMappingFromSkill(skillText),
    '面板「什么时候用它」与推荐规则说明位的取值必须逐字投影 skill 的判型→打法映射表')
  assert.deepEqual(BASELINE_DISCIPLINES, baselineDisciplinesFromSkill(skillText),
    '面板「任何打法都改不掉」一行必须逐字投影 skill 的共同底线句（防第二份手抄清单）')
})


test('领域示范：四字段逐字 = research-brief/references/method-library-guide.md「领域示范」节（厚条目体例投影）', () => {
  const guideText = readFileSync(METHOD_LIBRARY_GUIDE, 'utf8')
  const demo = DEMO_ENTRY
  assert.ok(guideText.includes(`## ${demo.name}（`), `method-library-guide 里必须有「## ${demo.name}（…）」条目`)
  for (const key of ['source', 'verify', 'report', 'limit'] as const) {
    assert.ok(guideText.includes(demo.sections[key]!), `领域示范的 ${key} 必须逐字出现在 method-library-guide 的领域示范节`)
  }
  assert.ok(demo.sections.limit!.includes('不构成投资建议'), '不承诺字段必须写明不构成投资建议（核实结论要求）')
})

test('libraryReadStateOf：「无结果」与「失败」分家（文件不在 / 在而读不回 / 目录不可达 / 正常）', () => {
  const F = [{ type: 'file', name: 'method-library.md' }]
  assert.equal(libraryReadStateOf('# 库\n', F, 'method-library.md'), 'ok')
  assert.equal(libraryReadStateOf('', [], 'method-library.md'), 'absent', '文件不在 = 新工作区的正常空态（不是失败）')
  assert.equal(libraryReadStateOf(null, F, 'method-library.md'), 'unreadable', '在而读不回 = 如实报读不到，不冒充"正在读取"')
  assert.equal(libraryReadStateOf(null, null, 'method-library.md'), 'unreadable', '目录面不可达 = unreadable')
  assert.equal(libraryReadStateOf('# 库\n', [{ type: 'dir', name: 'method-library.md' }], 'method-library.md'), 'absent', '同名目录不算文件')
})

test('summaryOfEntry：剥 markdown 源标记 + 截断（发现 11：** 字面星号与长条目不截断）', () => {
  const [bold] = foldLibrary('## 加粗条目（2026-10-18）\n- 找来源: 只钻一遍**官方**来源，`retrieved_at` 必填\n')
  assert.equal(summaryOfEntry(bold!), '只钻一遍官方来源，retrieved_at 必填')
  const long = foldLibrary(`## 长条目（2026-10-18）\n- 找来源: ${'甲'.repeat(100)}\n`)
  const summary = summaryOfEntry(long[0]!)
  assert.ok(summary !== null)
  assert.equal(summary.length, SUMMARY_MAX_LENGTH + 1, '超长摘要必须截断到 SUMMARY_MAX_LENGTH + 省略号')
  assert.ok(summary.endsWith('…'), '截断必须补省略号（不在字中间装作完整句）')
  // 边界注记：只剥 `**` 与反引号（源文件标记），不解析其他 markdown——卡片是纯文本节点。
  const [onlyBold] = foldLibrary('## 只剩标记（2026-10-18）\n- 找来源: **\n')
  assert.equal(summaryOfEntry(onlyBold!), null, '剥完为空 → null（不编造空串）')
  assert.equal(summaryOfEntry(foldLibrary('## 空条目（2026-10-18）\n')[0]!), null)
})

const v2 = [
  '# 用户方法库（Lead 维护；仅用户显式要求时写入）',
  '',
  '## 只看官方来源（2026-10-12，源自 drt_demo）',
  '- 找来源: 官方/原始来源优先，第三方只作线索',
  '- 怎么核实: 关键来源独立重抓；单源结论显式标注',
  '- 报告怎么写: 答案+口径+依据+限制',
  '- 不承诺: 不做领域覆盖',
  '',
  '## 实惠优先〔默认偏好〕（2026-10-12，源自对话）',
  '- 找来源: 厂商定价页与真实使用反馈并重',
  '- 怎么核实: 口径对齐才可比',
  '- 报告怎么写: 维度化对比+取舍说明',
  '- 不承诺: 不替用户决定偏好',
].join('\n')

const legacy = [
  '## 只看官方来源（2026-10-12，源自 drt_demo）',
  '- 调查要求: 官方/原始来源优先，第三方只作线索',
  '- 适用说明: 核查类问题最稳',
].join('\n')

test('foldLibrary：四字段新格式 → sections 齐 + 名称剥〔〕/（）+ 默认标注 + 来源注记', () => {
  const entries = foldLibrary(v2)
  assert.equal(entries.length, 2)
  assert.equal(entries[0]!.name, '只看官方来源')
  assert.equal(entries[0]!.provenance, '2026-10-12，源自 drt_demo')
  assert.equal(entries[0]!.isDefault, false)
  assert.deepEqual(entries[0]!.sections, {
    source: '官方/原始来源优先，第三方只作线索',
    verify: '关键来源独立重抓；单源结论显式标注',
    report: '答案+口径+依据+限制',
    limit: '不做领域覆盖',
  })
  assert.equal(entries[1]!.name, '实惠优先')
  assert.equal(entries[1]!.isDefault, true)
  assert.equal(entries[1]!.legacyText, null)
})

test('foldLibrary：旧格式兼容 → legacyText 在、sections 全 null（不编造）', () => {
  const entries = foldLibrary(legacy)
  assert.equal(entries.length, 1)
  assert.equal(entries[0]!.sections.source, null)
  assert.equal(entries[0]!.legacyText, '- 调查要求: 官方/原始来源优先，第三方只作线索\n- 适用说明: 核查类问题最稳')
})

test('foldLibrary：null / 空白 / 无条目 / 只有名字 → 容错不抛', () => {
  assert.deepEqual(foldLibrary(null), [])
  assert.deepEqual(foldLibrary('   \n  '), [])
  assert.deepEqual(foldLibrary('# 只有标题\n散文一段'), [])
  const bare = foldLibrary('## 只有名字（2026-10-12）\n')
  assert.equal(bare[0]!.name, '只有名字')
  assert.equal(bare[0]!.sections.source, null)
})

// 负例留证 2026-10-13：BUG-025——旧实现编辑流硬编码 legacyText: null 并发空载荷；
// 保留 legacyText 时纯旧条目发剥前缀整段载荷，新旧混居条目分区优先、legacyText 不丢失。
// 红配方：editInstruction 忽略 legacyText 分支 → 旧格式与混居断言红。
test('editInstruction：新格式整条四字段；旧格式整段载荷（BUG-025）', () => {
  const [e0] = foldLibrary(v2)
  assert.equal(editInstruction(e0!),
    '把研究偏好「只看官方来源」改为：找来源=官方/原始来源优先，第三方只作线索；怎么核实=关键来源独立重抓；单源结论显式标注；报告怎么写=答案+口径+依据+限制；不承诺=不做领域覆盖')
  const [l0] = foldLibrary(legacy)
  assert.equal(editInstruction(l0!), '把研究偏好「只看官方来源」改为：官方/原始来源优先，第三方只作线索；核查类问题最稳')
})

test('createInstruction：基于内置新建（名称 + 四字段 + 来源标注）', () => {
  const [e0] = foldLibrary(v2)
  assert.equal(createInstruction('我的地图', e0!.sections, '领域地图'),
    '新建研究偏好「我的地图」——找来源：官方/原始来源优先，第三方只作线索；怎么核实：关键来源独立重抓；单源结论显式标注；报告怎么写：答案+口径+依据+限制；不承诺：不做领域覆盖（基于内置「领域地图」调整）')
})

test('instructionOf：三个简单动词逐字（正本 = skill 管理动词）', () => {
  assert.equal(instructionOf('use-now', '只看官方来源'), '本次研究请按我保存的研究偏好「只看官方来源」来做')
  assert.equal(instructionOf('set-default', '实惠优先'), '把研究偏好「实惠优先」设为以后的默认')
  assert.equal(instructionOf('remove', '实惠优先'), '删掉研究偏好「实惠优先」')
})

// ── 自测例电池（2026-10-13 用户委托自测轮）──例库单一正本 = checks/lib/test-infra/selftest-library.ts
//（与 client-load.entry 自测工作区共用，防形态漂移）。判读原则：canonical 形态 =
// research-brief skill「用户方法库」节的 Lead 写入形态；偏离形态按「如实投影不编造」钉行为
//（标「边界注记」），不静默纠正。lib 层契约由本电池钉住；组件层 legacy 渲染缺陷 = BUG-025
//（修复后由 smoke 自测工作区块对账）。
const battery = () => foldLibrary(SELFTEST_LIBRARY)

test('电池·全量四字段：sections 齐 + 来源注记', () => {
  const [e] = battery()
  assert.equal(e!.name, '全量四字段')
  assert.equal(e!.provenance, '2026-10-13，源自自测')
  assert.deepEqual(e!.sections, { source: '官方域优先', verify: '独立重抓', report: '分节呈现', limit: '不做预测' })
  assert.equal(e!.legacyText, null)
})

test('电池·部分字段：缺席为 null；〔默认偏好〕标注与来源注记并存', () => {
  const e = battery()[1]!
  assert.equal(e.name, '部分字段')
  assert.equal(e.isDefault, true)
  assert.equal(e.provenance, '2026-10-13')
  assert.deepEqual(e.sections, { source: '第三方多源交叉', verify: null, report: null, limit: '不做绝对排名' })
  assert.equal(editInstruction(e), '把研究偏好「部分字段」改为：找来源=第三方多源交叉；不承诺=不做绝对排名')
})

test('电池·空值分区："- 找来源:" 无内容 → null（不编造空串）', () => {
  const e = battery()[2]!
  assert.deepEqual(e.sections, { source: null, verify: '逐字转写', report: null, limit: null })
  assert.equal(editInstruction(e), '把研究偏好「空值分区」改为：怎么核实=逐字转写')
})

test('电池·旧格式（含 - 默认偏好: 行）：legacyText 整段收集；指令剥前缀分号连接', () => {
  const e = battery()[3]!
  assert.equal(e.sections.source, null)
  assert.equal(e.legacyText, '- 调查要求: 广度优先铺方向\n- 适用说明: 地图类问题适用\n- 默认偏好: 曾是默认')
  assert.equal(editInstruction(e), '把研究偏好「旧格式条目」改为：广度优先铺方向；地图类问题适用；曾是默认')
})

test('电池·新旧混居：分区胜出进指令、旧文留在 legacyText——边界注记：混合态非 canonical，Lead 迁移以四字段为准（旧文不混发）', () => {
  const e = battery()[4]!
  assert.equal(e.sections.source, '新字段在场')
  assert.equal(e.legacyText, '- 调查要求: 旧文残留')
  assert.equal(editInstruction(e), '把研究偏好「混合条目」改为：找来源=新字段在场')
})

test('电池·括号名：首个（起截为 provenance——边界注记：canonical 名不含括号，异常名按截断形如实投影，不抛不纠正', () => {
  const e = battery()[5]!
  assert.equal(e.name, '名称')
  assert.equal(e.provenance, '带')
})

test('电池·重名：如实两条不去重（去重归 Lead——JSDoc 契约）', () => {
  const entries = battery()
  const dup = entries.filter(e => e.name === '同名条目')
  assert.equal(dup.length, 2)
  assert.deepEqual(dup.map(e => e.sections.source), ['第一条', '第二条'])
})

test('电池·空条目：四分区全 null + legacyText null；editInstruction → 空载荷——边界注记：语义 = 清空该条（"改为："收尾）', () => {
  const e = battery().find(x => x.name === '空条目')!
  assert.deepEqual(e.sections, { source: null, verify: null, report: null, limit: null })
  assert.equal(e.legacyText, null)
  assert.equal(editInstruction(e), '把研究偏好「空条目」改为：')
})

test('电池·杂项行：未知字段行忽略；全角冒号行按 BUG-093 读出；### 非条目、其后分区行归上一条', () => {
  const e = battery().find(x => x.name === '杂项行条目')!
  assert.deepEqual(e.sections, { source: '全角冒号不匹配', verify: '三级标题后的行归上一条', report: null, limit: null })
  assert.equal(e.legacyText, null)
})

test('电池·旧格式续行：非前缀行续入 legacyText；载荷剥前缀后分号连接', () => {
  const e = battery().find(x => x.name === '旧格式续行')!
  assert.equal(e.legacyText, '- 调查要求: 首行\n续行内容一\n续行内容二')
  assert.equal(editInstruction(e), '把研究偏好「旧格式续行」改为：首行；续行内容一；续行内容二')
})

test('电池·CRLF+缩进：\\r 被 trimEnd 消化（分区仍匹配）；前导空格分区行不匹配——边界注记：canonical 写入为顶格', () => {
  const e = battery().find(x => x.name === '缩进行条目')!
  assert.deepEqual(e.sections, { source: '前导空格行', verify: '尾随空格行', report: null, limit: null })
})

test('电池·指令族与容错：部分字段 createInstruction 只载非 null；乱输入不抛、无条目不编造', () => {
  assert.equal(createInstruction('新条目', { source: 'A', verify: null, report: 'C', limit: null }, '方案比较'),
    '新建研究偏好「新条目」——找来源：A；报告怎么写：C（基于内置「方案比较」调整）')
  // 2026-11-24 编码等价批（BUG-414）：裸 CR 也是合法行分隔符——`## x\r- 找来源: y` 现在是一条
  // 真条目（旧期望把它列进「乱输入」是因为 split('\n') 盲区，不是「不编造」）。
  for (const weird of ['', '##', '## ', '##名无空格', '####### 深', '- 找来源: 孤行无条目']) {
    assert.deepEqual(foldLibrary(weird), [], `容错输入不编造条目：${JSON.stringify(weird)}`)
  }
  assert.equal(foldLibrary('## x\r- 找来源: y').length, 1, 'CR 行分隔 = 合法条目（与 LF/CRLF 同判）')
  assert.equal(battery().length, 12)
})

// ── 文案关键句的静态钉（2026-10-18 零上下文探针后加）─────────────────────────────
// 为什么住这里而不是冒烟：探针点出的三处高风险错读（"保存"像是已生效、"来源链"与"找来源"混同、
// 改动是否影响在跑的这场）都是**静态 JSX 文案**；而冒烟的真浏览器断言本轮受侧栏会话行不渲染
// 影响（见 BUG-035）会整块静默跳过——静态钉保证这几句无论环境如何都在。
// 边界：它证"文案在场且没被删"，不证"渲染出来长什么样"（渲染面归 client-load.entry）。
const COPY_PINS = [
  '一条「同题默认偏好」＝一套方法', // 术语一句话表（V7 M5 锁定词表收敛）
  '都是给 Lead 发一条指令', // 指令 vs 回执 的机制一句
  '改动影响的是', // 影响范围：之后的研究 vs 正在跑的这场
  '交给 Lead 新建', // 「保存」类按钮必须写明是发给 Lead（最危险一条）
  '面板不直接改文件', // 与上句配对，禁止读成"已保存"
  '「基于此自定义」新建的副本同样受这六条约束', // 自定义不能突破底线
  '「来源链」管的是', // 来源链 ≠ 找来源
  'readiness = critic 在 review.md 给的终局判定', // 唯一英文词有解释
]

test('面板关键文案静态钉：术语表/影响范围/底线区别/按钮语义在场（探针三处高风险错读）', async () => {
  // 文案已迁到 locales/zh.ts 与 zh-fold.ts（BUG-055 双语化）：直接 import 字典对象校验（零源码正则）。
  const { zh: zhDict } = await import('../../../../packages/deep-research-pack/src/client/locales/zh.ts')
  const { zhFold } = await import('../../../../packages/deep-research-pack/src/client/locales/zh-fold.ts')
  const source = [...Object.values(zhDict), ...Object.values(zhFold)].join('\n')
  const missing = COPY_PINS.filter(pin => !source.includes(pin))
  assert.deepEqual(missing, [], `以下关键文案不在场（删改即红——它们是零上下文探针点出的防错读句）：${missing.join('、')}`)
})

// 负例留证 2026-10-18：BUG-035（侧栏懒渲染下"扫不到会话"被误判成实例老化/需重启）。
//   红配方一：把 locateSessionStrategy 的 `if (!triedSearch && …) return 'search'` 改成
//             `if (false) return 'search'`（即"扫不到就放弃"）→ 本文件该例如实报红（已实测）。
//   红配方二（端到端）：删掉 tools/channel/hitl-answer.ts 里 revealTargetRow 末尾的 searchSessionByTitle
//             兜底 → 对一条不在侧栏列表的挂起会话，工具复现"侧栏没有目标会话行"。
test('侧栏定位策略：扫不到且手上有标题 → 必须走搜索（BUG-035 的 keyless 钉）', () => {
  assert.equal(locateSessionStrategy({ foundByScan: true }), 'accept')
  assert.equal(locateSessionStrategy({ foundByExpand: true }), 'accept')
  assert.equal(locateSessionStrategy({ title: '某会话' }), 'search', '扫行/展开都没命中 → 走搜索，不许直接判"不存在"')
  assert.equal(locateSessionStrategy({ title: '某会话', triedSearch: true }), 'give-up', '搜索也试过才可放弃')
  assert.equal(locateSessionStrategy({}), 'give-up', '无标题可搜 → 如实放弃')
  assert.equal(locateSessionStrategy({ title: '   ' }), 'give-up', '空标题不算可搜')
})

// 侧栏导航常量钉（2026-10-21 web-ui-nav 收拢）：「Show N more sessions」按钮文本模式是
// lib 内部 getByText 与 cdp-probe CDP evaluate 字符串共用的唯一正本（纯常量——regex source
// 字符串形态，JSON.stringify(RegExp) 会丢 source，故不是 RegExp 实例；策略不双写）。
// 反证：把常量改成无数字形态（'Show more sessions'）或丢了 `\\d` 转义 → 本例如实红。
test('侧栏导航常量：Show N more 文本模式唯一正本（regex source 字符串）', () => {
  assert.equal(SHOW_MORE_SESSIONS_PATTERN, 'Show \\d+ more sessions|展开其余 \\d+ 个会话')
  const rx = new RegExp(SHOW_MORE_SESSIONS_PATTERN)
  assert.match('Show 12 more sessions', rx)
  assert.match('展开其余 12 个会话', rx, 'zh UI 的同一按钮必须命中')
  assert.doesNotMatch('Show more sessions', rx, '无数字形态不是分页按钮')
  assert.doesNotMatch('显示 12 more sessions', rx)
})

test('saveInstruction：新建/更新用同一四字段载荷，编辑改名带原名称', () => {
  const sections = { source: '官方域优先', verify: '逐字 + 独立重抓', report: '先结论再口径', limit: '不承诺投资建议' }
  const create = saveInstruction('投研尽调', sections)
  assert.match(create, /^新建研究偏好「投研尽调」——/)
  assert.match(create, /找来源：官方域优先/)
  assert.match(create, /不承诺：不承诺投资建议/)
  const update = saveInstruction('投研尽调 v2', sections, '投研尽调')
  assert.match(update, /^更新研究偏好「投研尽调 v2」（原「投研尽调」）——/)
})

test('renderLibraryEntry：四字段/来源/默认标注可 round-trip 回 foldLibrary', () => {
  const entry = {
    name: '投研尽调',
    provenance: '2026-10-21，用户',
    isDefault: true,
    sections: { source: '官方域优先', verify: '逐字 + 独立重抓', report: '先结论再口径', limit: '不承诺投资建议' },
  }
  const rendered = renderLibraryEntry(entry)
  assert.match(rendered, /^## 投研尽调（2026-10-21，用户）〔默认偏好〕/)
  assert.match(rendered, /- 找来源: 官方域优先/)
  const [folded] = foldLibrary(rendered)
  assert.equal(folded!.name, '投研尽调')
  assert.equal(folded!.provenance, '2026-10-21，用户')
  assert.equal(folded!.isDefault, true)
  assert.deepEqual(folded!.sections, entry.sections)
})

test('renderLibraryEntry：多行字段压成一行，内容不丢（库格式一行一字段）', () => {
  assert.equal(flattenSectionValue('官方页\n第二行'), '官方页 第二行')
  assert.equal(flattenSectionValue('a\r\n\r\nb'), 'a b')
  const entry = {
    name: '多行测试',
    provenance: null,
    isDefault: false,
    sections: { source: '官方页\n第二行', verify: 'a\r\nb', report: 'c', limit: 'd' },
  }
  const rendered = renderLibraryEntry(entry)
  assert.equal(rendered.split('\n').filter(line => line.startsWith('- 找来源: ')).length, 1)
  const [folded] = foldLibrary(rendered)
  assert.equal(folded!.sections.source, '官方页 第二行')
  assert.equal(folded!.sections.verify, 'a b')
  assert.equal(folded!.sections.report, 'c')
  assert.equal(folded!.sections.limit, 'd')
})


const libEntry = (name: string): LibraryEntry => ({ name, provenance: null, isDefault: false, sections: { source: '官方', verify: '双源', report: '结论先行', limit: '无' }, legacyText: null })
// 负例留证 2026-11-12：BUG-081/082/083/093——fold 的标题/默认/四字段解析变体。
// 还原法：名称校验删除、isDefault 退回 includes('默认偏好')、四字段退回 startsWith('- …:')。
test('BUG-081 名称含全角括号：校验明确拒绝（不再被 fold 当 provenance）', () => {
  assert.match(methodNameIssue('事实核查（变体）')!, /全角括号/)
  assert.equal(methodNameIssue('事实核查'), null)
  assert.throws(() => upsertMethodEntry('', { ...libEntry('事实核查（变体）') }), /不合法/)
})

test('BUG-082 默认判定：只认精确〔默认偏好〕，provenance 含词不误判', () => {
  assert.equal(foldLibrary('## 事实核查（我的默认偏好库，2026-10-12）\n- 找来源: 官方\n')[0]!.isDefault, false)
  assert.equal(foldLibrary('## 事实核查（2026-10-12）〔默认偏好〕\n- 找来源: 官方\n')[0]!.isDefault, true)
})

test('BUG-083 heading 空白：tab heading 的 clear/set 与 fold 同口径', () => {
  const lib = '# 库\n\n##\t目标（2026-10-12）〔默认偏好〕\n- 找来源: 官方\n- 怎么核实: 双源\n- 报告怎么写: 结论先行\n- 不承诺: 无\n'
  assert.equal(foldLibrary(lib)[0]!.isDefault, true)
  const cleared = clearDefaultMethodEntry(lib)
  assert.equal(cleared.changed, true)
  assert.equal(foldLibrary(cleared.text)[0]!.isDefault, false)
  const set = setDefaultMethodEntry('# 库\n\n##\t目标（2026-10-12）\n', '目标')
  assert.equal(foldLibrary(set.text)[0]!.isDefault, true)
})

test('BUG-085 provenance/默认标记反序：upsert 走 updated，不复制同名条目', () => {
  const lib = '# 库\n\n## 目标〔默认偏好〕（2026-10-12）\n- 找来源: 官方\n'
  const result = upsertMethodEntry(lib, { ...libEntry('目标'), sections: { source: '官方', verify: '双源', report: '结论先行', limit: '无' } })
  assert.equal(result.action, 'updated')
  assert.equal(foldLibrary(result.text).filter(item => item.name === '目标').length, 1)
})

test('BUG-093 四字段 bullet/缩进/全角冒号变体都读出', () => {
  const [e] = foldLibrary('## 目标（2026-10-12）\n* 找来源：官方\n+ 怎么核实: 双源\n  - 报告怎么写：结论先行\n- 不承诺: 无\n')
  assert.deepEqual(e!.sections, { source: '官方', verify: '双源', report: '结论先行', limit: '无' })
})


// 负例留证 2026-11-13：BUG-123——provenance 里的〔默认偏好〕被误判默认；
// BUG-124——heading 段间空格使 upsert 复制同名。还原法 = isDefault 看整条 title / 段间无 \s*。
test('BUG-123 默认标记只认括号外：provenance 内同形文字不算', () => {
  assert.equal(foldLibrary('## 方法（〔默认偏好〕）\n- 找来源: 官方\n')[0]!.isDefault, false)
  assert.equal(foldLibrary('## 方法（来源）〔默认偏好〕\n- 找来源: 官方\n')[0]!.isDefault, true)
  const rendered = renderLibraryEntry({ name: '方法', provenance: '〔默认偏好〕', sections: { source: '官方', verify: '双源', report: '结论先行', limit: '无' } })
  assert.equal(foldLibrary(rendered)[0]!.isDefault, false)
})

test('BUG-124 heading 段间空格：同名 upsert 仍走 updated，不复制', () => {
  const lib = '# 库\n\n## 方法 （来源） 〔默认偏好〕\n- 找来源: 官方\n'
  assert.equal(foldLibrary(lib)[0]!.name, '方法')
  const result = upsertMethodEntry(lib, libEntry('方法'))
  assert.equal(result.action, 'updated')
  assert.equal(foldLibrary(result.text).filter(item => item.name === '方法').length, 1)
})

// 负例留证 2026-11-13：BUG-127（半角括号 provenance/default）、BUG-128（U+3000 全角空格）。
// 还原法 = 只看全角括号 / 空白类退回 [ \t]*。
test('BUG-127 半角括号与全角同义：provenance 剥出，括号内标记不算默认', () => {
  const half = foldLibrary('## 方法(来源)〔默认偏好〕\n- 找来源: a\n')[0]!
  assert.equal(half.name, '方法')
  assert.equal(half.provenance, '来源')
  assert.equal(half.isDefault, true)
  const inner = foldLibrary('## 假默认(来源〔默认偏好〕)\n- 找来源: a\n')[0]!
  assert.equal(inner.name, '假默认')
  assert.equal(inner.isDefault, false)
  const lib = '# 库\n\n## 假默认(来源〔默认偏好〕)\n\n- 找来源: a\n\n## 真默认（来源）〔默认偏好〕\n\n- 找来源: b\n'
  assert.equal(findDefaultMethod(lib), '真默认')
})

test('BUG-128 全角空格 U+3000：upsert 仍匹配同一标题，不复制', () => {
  for (const lib of ['# 库\n\n## 方法\u3000（来源）\n\n- 找来源: a\n', '# 库\n\n## 方法（来源）\u3000〔默认偏好〕\n\n- 找来源: a\n']) {
    const result = upsertMethodEntry(lib, libEntry('方法'))
    assert.equal(result.action, 'updated', lib)
    assert.equal(foldLibrary(result.text).filter(item => item.name === '方法').length, 1)
  }
})

test('BUG-127 半角 heading 的 upsert 也命中 updated', () => {
  const result = upsertMethodEntry('# 库\n\n## 方法(来源)\n\n- 找来源: a\n', libEntry('方法'))
  assert.equal(result.action, 'updated')
})

// 负例留证 2026-11-13：BUG-138——标题带未识别尾部文本时 upsert 新建、remove 删不掉幽灵。
// 还原法 = target.length===0 直接 created / remove 只按标题正则。
test('BUG-138 未识别尾部标题：编辑 fail-loud，删除按 fold 名称可寻址', () => {
  const lib = '# 库\n\n## 方法（来源）[草稿]\n\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  assert.throws(() => upsertMethodEntry(lib, libEntry('方法')), /标题格式不可识别/)
  const removed = removeMethodEntry(lib, '方法')
  assert.equal(removed.removed, true)
  assert.equal(foldLibrary(removed.text).some(entry => entry.name === '方法'), false)
})

// 负例留证 2026-11-27：BUG-456——methodNameIssue 放行前导 # 与换行符，写入 `## # ...` 污染二级标题解析。
// 红配方：从 methodNameIssueKind 移除 leading-hash 或 newline 判定 → 本例红。
test('BUG-456 methodNameIssue：同时拦截前导 #、换行符、括号与不可见格式字符', () => {
  assert.ok(methodNameIssue('# 含井号非法名称') !== null, '前导 # 必须拦截')
  assert.ok(methodNameIssue('  ## 二级') !== null, '前导空白 + # 必须拦截')
  assert.ok(methodNameIssue('多行\n名称') !== null, '换行符必须拦截')
  assert.ok(methodNameIssue('测试 (v1)') !== null, '半角括号必须拦截')
  assert.equal(methodNameIssue('C# 编译器方法'), null, '中间包含 # 的正常名称允许')
})

// 负例留证 2026-12-13：BUG-782——官方示例条目 DEMO_ENTRY.name、zh.builtinDemoName 与 method-library-guide.md:30
// 曾写成「投研尽调（示范）」，落入 parseMethodHeading 的双括号规则导致 wellFormed=false；
// 红配方：把 DEMO_ENTRY.name / guide 示范标题改回含中文全角括号 → 本用例红。
test('BUG-782 官方示例方法名与示范标题遵守 method-library heading 语法（同源 zh/en/guide）', () => {
  assert.equal(DEMO_ENTRY.name, '投研尽调-示范')
  assert.equal(methodNameIssue(DEMO_ENTRY.name), null, 'DEMO_ENTRY.name 必须合法，不得触发括号拦截')
  assert.equal(zh.builtinDemoName, '投研尽调-示范')
  assert.equal(en.builtinDemoName, 'Investment due diligence - example')

  const guide = readFileSync(METHOD_LIBRARY_GUIDE, 'utf8')
  const demoLineMatch = /^`##\s+投研尽调[^`\n]+`/m.exec(guide)
  assert.ok(demoLineMatch !== null, 'method-library-guide.md 必须包含示范 heading 行')
  const headingLine = demoLineMatch[0].slice(1, -1)
  const parsed = parseMethodHeading(headingLine)
  assert.ok(parsed !== null && parsed.wellFormed, `示范 heading 必须 wellFormed=true，实际: ${headingLine}`)
  assert.equal(parsed.name, '投研尽调-示范')

  // 负控：双括号旧写法仍被判 malformed 且 name 被 reject
  const badParsed = parseMethodHeading('## 投研尽调（示范）（2026-10-18，源自外部核实）')
  assert.equal(badParsed?.wellFormed, false, '双括号旧示范 heading 必须仍被判 wellFormed=false')
  assert.ok(methodNameIssue('投研尽调（示范）') !== null, '含中文括号的方法名必须继续拦截')
})

test('V7 6 字段 Meta Format 解析、渲染与老 4 字段 100% 兼容', () => {
  const md = [
    '# 方法库',
    '',
    '## 云服务竞品定价对比（2026-12-15，对话）〔默认偏好〕',
    '- 一句话：横向比对多家云厂商的公开定价与隐藏费用',
    '- 何时用：适用 2+ 供应商竞品对比或选型采购；不用于单一企业财报尽调',
    '- 找来源：官方价目表与 SLA 公告优先',
    '- 怎么核实：单位/币种/计费口径对齐后重算',
    '- 报告怎么写：对比矩阵 + 适用情境 + 避坑清单',
    '- 不承诺：不做价格走势预测',
    '',
    '## 老四字段兼容条目（2026-10-18，用户）',
    '- 找来源: 官方文档优先',
    '- 怎么核实: 双源互证',
    '- 报告怎么写: 结论先行',
    '- 不承诺: 不猜测未披露数据',
  ].join('\r\n')

  const entries = foldLibrary(md)
  assert.equal(entries.length, 2)
  assert.equal(entries[0]?.meta?.summary, '横向比对多家云厂商的公开定价与隐藏费用')
  assert.equal(entries[0]?.meta?.whenToUse, '适用 2+ 供应商竞品对比或选型采购；不用于单一企业财报尽调')
  assert.equal(entries[0]?.sections.source, '官方价目表与 SLA 公告优先')
  assert.equal(summaryOfEntry(entries[0], 36), '横向比对多家云厂商的公开定价与隐藏费用')

  const rendered = renderLibraryEntry(entries[0])
  assert.match(rendered, /- 一句话: 横向比对多家云厂商的公开定价与隐藏费用/)
  assert.match(rendered, /- 何时用: 适用 2\+ 供应商竞品对比或选型采购；不用于单一企业财报尽调/)
  assert.match(rendered, /- 找来源: 官方价目表与 SLA 公告优先/)

  assert.equal(entries[1]?.meta?.summary ?? null, null)
  assert.equal(entries[1]?.meta?.whenToUse ?? null, null)
  assert.equal(entries[1]?.sections.source, '官方文档优先')
  assert.equal(summaryOfEntry(entries[1]), '官方文档优先')
})

// 负例留证 2026-12-22：BUG-1030 — 跨字段 HTML 注释被 Pass 2 剥除吞掉下一字段 verify: null。
test('BUG-1030 foldLibrary：字段内 HTML 注释不得吞掉相邻字段或静默丢失文本', () => {
  const lib = '## A\n- 找来源: check <!-- note\n- 怎么核实: end --> docs\n- 报告怎么写: r\n- 不承诺: l\n'
  const entry = foldLibrary(lib)[0]
  assert.equal(entry?.sections.verify, 'end --> docs', '跨行 <!-- 不得吞掉下一字段 verify')
  assert.equal(entry?.sections.report, 'r')
  assert.equal(entry?.sections.limit, 'l')

  const inline = foldLibrary('## B\n- 找来源: keep <!-- note --> docs\n- 怎么核实: v\n- 报告怎么写: r\n- 不承诺: l\n')[0]
  assert.equal(inline?.sections.source, 'keep <!-- note --> docs', '字段内 HTML 注释须原样保留')
})

// ── 方法库 heading 单一 codec 与同源矩阵（自 library-heading-codec.spec.ts 与 library-heading-consistency.spec.ts 零流失并入） ──
//
// 负例留证 2026-11-13：BUG-128——全角空格/U+3000 让 upsert 判 created（编辑一次多一条同名）。
// 红配方：把 parseMethodHeading 的段间空白退回 `[ \t]` → 下方 U+3000 例的 fold 与写路径分叉。
const codecEntry = (name: string): LibraryEntry => ({
  name,
  sections: { source: '找 A', verify: '核 B', report: '写 C', limit: '不承诺 D' },
  provenance: '2026-11-13，用户',
  isDefault: false,
  legacyText: null,
})

const codecVariants: ReadonlyArray<readonly [string, ParsedMethodHeading]> = [
  ['## 方法（来源）', { name: '方法', provenance: '来源', isDefault: false, wellFormed: true }],
  ['## 方法(来源)', { name: '方法', provenance: '来源', isDefault: false, wellFormed: true }],
  ['## 方法　（来源）', { name: '方法', provenance: '来源', isDefault: false, wellFormed: true }],
  ['## 方法 （来源） 〔默认偏好〕', { name: '方法', provenance: '来源', isDefault: true, wellFormed: true }],
  ['## 方法〔默认偏好〕（来源）', { name: '方法', provenance: '来源', isDefault: true, wellFormed: true }],
  ['##\t方法（来源）', { name: '方法', provenance: '来源', isDefault: false, wellFormed: true }],
  ['## 方法', { name: '方法', provenance: null, isDefault: false, wellFormed: true }],
  ['## 方法（来源〔默认偏好〕）', { name: '方法', provenance: '来源〔默认偏好〕', isDefault: false, wellFormed: true }],
  ['## 方法（来源）备注', { name: '方法', provenance: '来源', isDefault: false, wellFormed: false }],
]

test('不变①：codec 与 fold 对同一 heading 同判（名称/来源/默认）', () => {
  for (const [line, want] of codecVariants) {
    const parsed = parseMethodHeading(line)
    assert.deepEqual(parsed, want, line)
    const folded = foldLibrary(`${line}\n\n- 找来源: A\n- 怎么核实: B\n- 报告怎么写: C\n- 不承诺: D\n`)[0]
    assert.equal(folded?.name, want.name, line)
    assert.equal(folded?.provenance, want.provenance, line)
    assert.equal(folded?.isDefault, want.isDefault, line)
  }
})

test('不变②：wellFormed 的 heading 编辑是更新而非新建（全部变体）', () => {
  for (const [line, want] of codecVariants.filter(([, v]) => v.wellFormed)) {
    const library = `# 方法库\n\n${line}\n\n- 找来源: 旧\n- 怎么核实: 旧\n- 报告怎么写: 旧\n- 不承诺: 旧\n`
    const r = upsertMethodEntry(library, codecEntry(want.name))
    assert.equal(r.action, 'updated', `${line} → ${r.action}`)
    assert.equal(foldLibrary(r.text).filter(e => e.name === want.name).length, 1, line)
  }
})

test('不变③：非法尾缀两侧同判——编辑拒写，删除可按名寻址', () => {
  const malformed = '## 方法（来源）备注'
  const library = `# 方法库\n\n${malformed}\n\n- 找来源: 旧\n- 怎么核实: 旧\n- 报告怎么写: 旧\n- 不承诺: 旧\n`
  assert.throws(() => upsertMethodEntry(library, codecEntry('方法')), /不可识别|规范化/, '非法尾缀不得被静默改写')
  const removed = removeMethodEntry(library, '方法')
  assert.equal(removed.removed, true)
  assert.equal(removed.text.includes('备注'), false)
})

test('不变④：默认标记只认段——provenance 内的同形文字不被清/不被计数', () => {
  const library = '# 方法库\n\n## 方法（来源〔默认偏好〕）\n\n- 找来源: A\n- 怎么核实: B\n- 报告怎么写: C\n- 不承诺: D\n\n## 另一条〔默认偏好〕\n\n- 找来源: A\n- 怎么核实: B\n- 报告怎么写: C\n- 不承诺: D\n'
  const cleared = clearDefaultMethodEntry(library)
  assert.equal(cleared.changed, true)
  assert.match(cleared.text, /方法（来源〔默认偏好〕）/, 'provenance 内的同形文字必须原样保留')
  assert.doesNotMatch(cleared.text, /另一条〔默认偏好〕/)
})

test('不变⑤：setDefault 只改目标段并保留 provenance 内同形文字', () => {
  const library = '# 方法库\n\n## 方法（来源〔默认偏好〕）\n\n- 找来源: A\n- 怎么核实: B\n- 报告怎么写: C\n- 不承诺: D\n'
  const r = setDefaultMethodEntry(library, '方法')
  assert.match(r.text, /## 方法（来源〔默认偏好〕）〔默认偏好〕/)
  const folded = foldLibrary(r.text)[0]
  assert.equal(folded?.isDefault, true)
  assert.equal(folded?.provenance, '来源〔默认偏好〕')
})

// 负例留证 2026-11-13：把 `parseMethodHeading` 的半角括号分支去掉 → 本文件 `(来源)` 组红；
// 把 `matchingHeadingLines` 的 `wellFormed` 过滤去掉 → 后缀组红；还原 → 绿。
const HEADING_BRACKET = ['（来源）', '(来源)'] // 127：全角 / 半角
const HEADING_ORDER = ['{p}〔默认偏好〕', '〔默认偏好〕{p}'] // 085：provenance 与默认标记的顺序
const HEADING_GAP = ['', ' ', '\t', '\u3000', '  '] // 124/128：无空白、半角、制表、全角、双空格
const HEADING_SUFFIX = ['', ' [草稿]'] // 138：未识别后缀
const HEADING_BODY = '\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
const CONSISTENCY_HEADINGS: Array<{ text: string; malformed: boolean }> = []
for (const bracket of HEADING_BRACKET) {
  for (const order of HEADING_ORDER) {
    for (const gap of HEADING_GAP) {
      for (const suffix of HEADING_SUFFIX) {
        CONSISTENCY_HEADINGS.push({
          text: `## 方法${gap}${order.replace('{p}', bracket)}${suffix}`,
          malformed: suffix !== '',
        })
      }
    }
  }
}

test('同源：每个标题变体在 fold 与 upsert 里都是同一个条目', () => {
  assert.equal(CONSISTENCY_HEADINGS.length, 40, '矩阵维度被改动——先确认是有意的')
  for (const { text, malformed } of CONSISTENCY_HEADINGS) {
    const lib = `${text}${HEADING_BODY}`
    const folded = foldLibrary(lib)
    assert.equal(folded.length, 1, `fold 应只认一个条目：${JSON.stringify(text)}`)
    const first = folded[0]!
    assert.equal(first.name, '方法', `fold 名称错：${JSON.stringify(text)}`)
    assert.equal(first.provenance, '来源', `fold provenance 错：${JSON.stringify(text)}`)
    assert.equal(first.isDefault, true, `fold 默认标记错：${JSON.stringify(text)}`)
    assert.equal(first.sections.source, 'a', `fold 分区错：${JSON.stringify(text)}`)

    if (malformed) {
      assert.equal(parseMethodHeading(text)?.wellFormed, false, `未识别后缀应标灰：${JSON.stringify(text)}`)
      assert.throws(
        () => upsertMethodEntry(lib, first),
        /不可识别/,
        `未识别后缀必须 fail-loud，不得新建幽灵条目：${JSON.stringify(text)}`,
      )
      continue
    }

    const { text: next, action } = upsertMethodEntry(lib, first)
    assert.equal(action, 'updated', `同一标题再写一次被判为新条目：${JSON.stringify(text)}`)
    const after = foldLibrary(next)
    assert.equal(after.length, 1, `upsert 复制了条目：${JSON.stringify(text)}`)
    const afterFirst = after[0]!
    assert.equal(afterFirst.name, '方法', `upsert 后名称漂移：${JSON.stringify(text)}`)
    assert.equal(afterFirst.provenance, '来源', `upsert 后 provenance 漂移：${JSON.stringify(text)}`)
    assert.equal(afterFirst.isDefault, true, `upsert 后默认标记漂移：${JSON.stringify(text)}`)
    assert.equal(afterFirst.sections.report, 'c', `upsert 后分区漂移：${JSON.stringify(text)}`)
  }
})

test('负控：未识别后缀不会被 fold 当作可改写行', () => {
  const head = '## 方法（来源）[草稿]'
  const lib = `${head}${HEADING_BODY}`
  const folded = foldLibrary(lib)
  assert.equal(folded.length, 1)
  assert.equal(parseMethodHeading(head)?.wellFormed, false)
  assert.throws(() => upsertMethodEntry(lib, folded[0]!), /不可识别/)
})

// 负例留证 2026-11-14：BUG-167——旧实现下 ZWSP/软连字符等 \p{Cf} 留在 name 里，
// `foldLibrary` 读出 `方法\u200B`，`upsert('方法')` 判 created → 两条视觉同名。
// 还原法 = 去掉 parseMethodHeading 的格式字符剥离 / methodNameIssue 的 Cf 拒绝。
test('身份归一：Unicode 格式字符不制造同名幽灵条目（BUG-167）', () => {
  const sections = { source: 'a', verify: 'b', report: 'c', limit: 'd' }
  const entry = { name: '方法', provenance: null, isDefault: false, sections, legacyText: null }
  for (const ch of ['\u200B', '\u00AD', '\u2060', '\u200E', '\u180E']) {
    const lib = `## 方法${ch}（来源）${HEADING_BODY}`
    assert.equal(foldLibrary(lib)[0]?.name, '方法', `fold 名称应剥掉 ${JSON.stringify(ch)}`)
    const { text, action } = upsertMethodEntry(lib, entry)
    assert.equal(action, 'updated', `${JSON.stringify(ch)} 不应造新条目`)
    assert.equal(foldLibrary(text).length, 1, `${JSON.stringify(ch)} upsert 后条目数`)
    assert.throws(
      () => upsertMethodEntry(lib, { ...entry, name: `方法${ch}` }),
      /不可见|格式|字符/,
      `${JSON.stringify(ch)} 的写入路径应 fail-loud，不得静默新建`,
    )
  }
})

// 负例留证 2026-11-14：BUG-180——段循环把第二个 `（…）` / 未知 `〔…〕` / 第二个默认标记
// 当作合法段消费；upsert 重写标题时静默丢段。红配方：删掉 provenanceSeen/defaultSeen/else
// 分支 → 下方四例 wellFormed 变 true、upsert 不再抛错。
test('段身份：重复/未知段必须不可改写，写路径 fail-loud 不丢段（BUG-180）', () => {
  const sections = { source: 's', verify: 'v', report: 'r', limit: 'l' }
  const entry = { name: '方法', provenance: '新来源', isDefault: false, sections, legacyText: null }
  for (const head of [
    '## 方法（来源1）（来源2）',
    '## 方法（来源）〔草稿〕',
    '## 方法〔草稿〕',
    '## 方法〔默认偏好〕〔草稿〕',
    '## 方法〔默认偏好〕〔默认偏好〕',
  ]) {
    assert.equal(parseMethodHeading(head)?.wellFormed, false, `应判不可改写：${head}`)
    const lib = `${head}${HEADING_BODY}`
    assert.throws(() => upsertMethodEntry(lib, entry), /不可识别|规范化|重名/, `${head} 不得静默重写`)
    assert.equal(foldLibrary(lib)[0]?.name, '方法', `${head} 的名称仍可读（只拒绝改写）`)
  }
  // 正例：首个 provenance + 唯一默认标记仍可改写，不丢段。
  const good = `## 方法（来源1）〔默认偏好〕${HEADING_BODY}`
  assert.equal(parseMethodHeading('## 方法（来源1）〔默认偏好〕')?.wellFormed, true)
  const result = upsertMethodEntry(good, entry)
  assert.equal(result.action, 'updated')
  assert.equal(result.text.split('\n')[0], '## 方法（新来源）〔默认偏好〕')
})
