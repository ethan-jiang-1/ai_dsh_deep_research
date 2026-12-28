// 方法库写库工具卡的标题取值回归（BUG-400）。
//
// 病症：`method_library_remove` 的入参是 `{ name }`（没有 entry 正文），旧卡片只从
// `args.entry` 里正则取标题 → 名称恒为空 → 回执退化成字面量「方法条目」。
//
// 负例留证 2026-11-23：BUG-400——把卡片对 remove 的名称来源改回 `args.entry` → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { PartialArguments } from '@deepseek-ai/dsh-util-values'
import { MethodLibraryToolCard } from '../../../../packages/deep-research-pack/src/client/method-library/MethodLibraryToolCard.tsx'
import { en, zh } from '../../../../packages/deep-research-pack/src/client/locales.ts'
import { makeTranslator } from '../../client-dom-helpers.ts'
import { makeGlobalStandardProps, makeSessionId, makeSessionStandardProps } from '../../client-fixture-helpers.ts'

type ToolCardProps = Parameters<typeof MethodLibraryToolCard>[0]
type TranslateFn = ToolCardProps['t']
type ResultCardProps = Extract<ToolCardProps, { phase: 'result' }>
type StartCardProps = Extract<ToolCardProps, { phase: 'start' }>
type ResultBlock = ResultCardProps['block']
type ResultCall = NonNullable<ResultBlock['call']>
type StartBlock = StartCardProps['block']

function makeToolCardBase(toolName: string, translator: TranslateFn) {
  const sid = makeSessionId('s-tool')
  return {
    ...makeGlobalStandardProps(),
    ...makeSessionStandardProps(sid),
    useDisclosure: () => ({ expanded: false, setExpanded: () => {}, toggle: () => {} }),
    callId: 'c-tool-1',
    toolName,
    openFile: () => {},
    loadImage: async () => '',
    t: translator,
  }
}

function makeStartBlock(argsRaw: string): StartBlock {
  return {
    phase: 'start',
    callId: 'c-tool-1',
    name: 'method_library',
    argsRaw,
    args: PartialArguments.fromText(argsRaw),
    turn: 1,
    step: 1,
    time: 1_000,
    subCalls: [],
  }
}

function makeResultBlock(opts: {
  readonly call: ResultCall
  readonly isError?: boolean
  readonly error?: { name: string; code: string; reason?: string }
}): ResultBlock {
  return {
    kind: 'tool-result',
    seq: 1,
    time: 1_000,
    callId: 'c-tool-1',
    name: opts.call.name,
    args: PartialArguments.fromText(opts.call.argsRaw),
    call: opts.call,
    callTime: 900,
    content: [],
    isError: opts.isError ?? false,
    ...(opts.error !== undefined ? { error: opts.error } : {}),
    subCalls: [],
  }
}

const translateOf = (table: Record<string, string>): TranslateFn => {
  const base = makeTranslator(table)
  return (key, params) => {
    if (!params) return base(key)
    const narrowed: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(params)) {
      narrowed[k] = typeof v === 'string' || typeof v === 'number' ? v : String(v)
    }
    return base(key, narrowed)
  }
}

const t = translateOf(zh)
const tEn = translateOf(en)
const render = (toolName: string, argsRaw: string, settled: boolean, translator: TranslateFn = t): string => renderToStaticMarkup(
  createElement(
    MethodLibraryToolCard,
    settled
      ? {
        ...makeToolCardBase(toolName, translator),
        phase: 'result',
        block: makeResultBlock({ call: { name: toolName, argsRaw } }),
      } satisfies ResultCardProps
      : {
        ...makeToolCardBase(toolName, translator),
        phase: 'start',
        block: makeStartBlock(argsRaw),
      } satisfies StartCardProps,
  ),
)

test('BUG-400 删除卡：名称取自 args.name（不依赖 entry 正文）', () => {
  const markup = render('method_library_remove', JSON.stringify({ name: '方案比较' }), true)
  assert.match(markup, /已从库删除：方案比较/)
  assert.doesNotMatch(markup, /方法条目/)
})

test('BUG-400 删除卡：运行态也带名称；缺 name 时才回退占位（负控）', () => {
  assert.match(render('method_library_remove', JSON.stringify({ name: '事实核查' }), false), /正在删除方法…/)
  assert.match(render('method_library_remove', '{}', true), /已从库删除：方法条目/)
})

test('BUG-400 保存卡：名称仍取自 entry 标题（负控：不得改成读 args.name）', () => {
  const entry = '## 领域地图（2026-11-23，用户）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  assert.match(render('method_library_upsert', JSON.stringify({ entry }), true), /已写入库：领域地图/)
})

// 负例留证 2026-11-24：BUG-411——运行态（block 无 kind）时入参是**流式截断前缀**，
// parseArgsObject 按设计返回 null，旧兜底 `action === 'set' ? 'set' : 'clear'` 把未知当 clear，
// 于是「设为默认」在运行窗口显示成「正在清除默认偏好…」。
// 红配方：把三态判定改回二元兜底（或删掉容错字段读取）。
test('BUG-411 运行态截断前缀：按可提取的 action 显示正确动词（不把 set 说成 clear）', () => {
  const setRunning = render('method_library_set_default', '{"action":"set","name":"名称B"', false)
  assert.match(setRunning, /正在设定默认偏好/)
  assert.doesNotMatch(setRunning, /清除/)

  const clearRunning = render('method_library_set_default', '{"action":"clear"', false)
  assert.match(clearRunning, /正在清除默认偏好/)

  // 参数还没到（连 action 都读不到）→ 中性文案，不冒充任何方向。
  const unknown = render('method_library_set_default', '{"operationId":"op', false)
  assert.doesNotMatch(unknown, /清除/)
  assert.doesNotMatch(unknown, /设定/)
  assert.match(unknown, /默认偏好/)
})

// 负控：完整入参（运行态已知 action）与结算态都不受容错读取影响。
test('BUG-411 负控：完整入参运行态 / 结算态文案不变', () => {
  assert.match(render('method_library_set_default', JSON.stringify({ action: 'set', name: '名称B' }), false), /正在设定默认偏好/)
  assert.match(render('method_library_set_default', JSON.stringify({ action: 'clear' }), false), /正在清除默认偏好/)
  assert.match(render('method_library_set_default', JSON.stringify({ action: 'set', name: '名称B' }), true), /已设默认：名称B/)
})

// 负例留证 2026-11-24：BUG-431——`stopped`（vendor 崩溃恢复码）在卡片上被渲染成「失败」；
// 它表达的是「结果未知」，动作可能已生效——必须给中性文案，不能写成失败。
// 红配方：把 stopped 分支删回 failure 文案（toolSaveFailed 等）。
test('BUG-431 工具卡：stopped 显示「结果未知」而不是失败', () => {
  const stoppedBlock = makeResultBlock({
    isError: true,
    error: { name: 'Error', code: 'TOOL_OUTCOME_UNKNOWN' },
    call: {
      name: 'method_library_remove',
      argsRaw: JSON.stringify({ name: '方案比较' }),
    },
  })
  const markup = renderToStaticMarkup(createElement(
    MethodLibraryToolCard,
    {
      ...makeToolCardBase('method_library_remove', t),
      phase: 'result',
      block: stoppedBlock,
    } satisfies ResultCardProps,
  ))
  assert.match(markup, /结果未知/, 'stopped 必须是中性「结果未知」')
  assert.doesNotMatch(markup, /失败/, '不得把「未知」写成「失败」')
})

// 负例留证 2026-11-28：BUG-481——结算态 defaultAction === null 时二元三目落入 toolDefaultClearDone，
// 伪报「已清除默认偏好」；且 set 缺 name 时输出残缺冒号「已设默认：」。
// 红配方：把 ok 分支改回 `defaultAction === 'set' ? 'toolDefaultSetDone' : 'toolDefaultClearDone'`。
test('BUG-481 默认偏好工具卡结算态三态：未知 action 渲染中性完成文案，空 name 回退占位符', () => {
  const unknownDone = render('method_library_set_default', '{}', true)
  assert.match(unknownDone, /已更新默认偏好/, '未知 action 结算态应渲染中性文案 toolDefaultDone')
  assert.doesNotMatch(unknownDone, /清除/, '未知 action 结算态不得伪报已清除默认偏好')

  const setNoName = render('method_library_set_default', JSON.stringify({ action: 'set' }), true)
  assert.match(setNoName, /已设默认：方法条目/, 'set 缺 name 时应回退 methodEntries 占位符')

  const clearDone = render('method_library_set_default', JSON.stringify({ action: 'clear' }), true)
  assert.match(clearDone, /已清除默认偏好/)
})

// 负例留证 2026-12-04：BUG-576——MethodLibraryToolCard 自写 /^##\s+(.+?)(?:（|〔|\n|$)/m 漏掉英文半角 `(date)` 注记，
// 导致英文条目卡标题把 `(2026-12-03, user)` 一并塞进名称。
// 红配方：把 parseMethodHeading 换回仅认全角括号的正则 → 本用例红。
test('BUG-576 保存卡：英文半角括号注记标题只提取规范方法名（与 parseMethodHeading 对齐）', () => {
  const entry = '## Domain Map (2026-12-03, user)\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n'
  const markup = render('method_library_upsert', JSON.stringify({ entry }), true)
  assert.match(markup, /已写入库：Domain Map/)
  assert.doesNotMatch(markup, /2026-12-03/, '半角来源注记不得混入工具卡显示名称')
})

// 负例留证 2026-12-13：BUG-787——lead_method_library_* 三枚工具未接入 MethodLibraryToolCard，
// 运行态与结算态走原生 generic 卡且缺 defaultAction='set' 反馈与 i18n；
// 红配方：把 MethodLibraryToolCard 的 removing/defaulting/leadSaving 改回只认 method_library_* → 下方断言全红。
test('BUG-787 lead_method_library_*：中英双语、流式 args.name 截断前缀与 defaultAction=set 回执', () => {
  const leadSaveRunningZh = render('lead_method_library_save', '{"name":"SaaS 对比","sou', false, t)
  assert.match(leadSaveRunningZh, /正在写入方法库…/)

  const leadSaveOkZh = render('lead_method_library_save', JSON.stringify({ name: 'SaaS 对比', defaultAction: 'preserve' }), true, t)
  assert.match(leadSaveOkZh, /已写入库：SaaS 对比/)

  const leadSaveDefaultOkZh = render('lead_method_library_save', JSON.stringify({ name: 'SaaS 对比', defaultAction: 'set' }), true, t)
  assert.match(leadSaveDefaultOkZh, /已写入并设默认：SaaS 对比/)

  const leadSaveDefaultOkEn = render('lead_method_library_save', JSON.stringify({ name: 'SaaS Compare', defaultAction: 'set' }), true, tEn)
  assert.match(leadSaveDefaultOkEn, /Saved and set as default: SaaS Compare/)

  const leadDefaultSetOkZh = render('lead_method_library_set_default', JSON.stringify({ action: 'set', name: 'SaaS 对比' }), true, t)
  assert.match(leadDefaultSetOkZh, /已设默认：SaaS 对比/)

  const leadDefaultClearOkEn = render('lead_method_library_set_default', JSON.stringify({ action: 'clear' }), true, tEn)
  assert.match(leadDefaultClearOkEn, /Default preference cleared/)

  const leadRemoveOkEn = render('lead_method_library_remove', JSON.stringify({ name: 'Old Method' }), true, tEn)
  assert.match(leadRemoveOkEn, /Deleted from library: Old Method/)

  const uiSaveDefaultOkZh = render('method_library_upsert', JSON.stringify({
    entry: '## Alpha（2026-12-13，用户）\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n',
    defaultAction: 'set',
  }), true, t)
  assert.match(uiSaveDefaultOkZh, /已写入并设默认：Alpha/)

  const stoppedZh = renderToStaticMarkup(createElement(
    MethodLibraryToolCard,
    {
      ...makeToolCardBase('lead_method_library_save', t),
      phase: 'result',
      block: makeResultBlock({
        isError: true,
        error: { name: 'Error', code: 'TOOL_OUTCOME_UNKNOWN' },
        call: { name: 'lead_method_library_save', argsRaw: '{}' },
      }),
    } satisfies ResultCardProps,
  ))
  assert.match(stoppedZh, /结果未知/)

  const errorEn = renderToStaticMarkup(createElement(
    MethodLibraryToolCard,
    {
      ...makeToolCardBase('lead_method_library_remove', tEn),
      phase: 'result',
      block: makeResultBlock({
        isError: true,
        call: { name: 'lead_method_library_remove', argsRaw: '{"name":"X"}' },
      }),
    } satisfies ResultCardProps,
  ))
  assert.match(errorEn, /Method deletion failed/)
})
