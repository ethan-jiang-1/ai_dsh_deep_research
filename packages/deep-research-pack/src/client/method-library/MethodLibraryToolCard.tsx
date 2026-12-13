/**
 * 方法库写库工具卡：`method_library_upsert` / `method_library_remove` / `method_library_set_default`
 * 在对话流里以 DSH 原生 DisclosureRow + StateDot 显示一句人话，不暴露原始工具参数。
 */
import type { ReactNode } from 'react'
import { DisclosureRow, StateDot, type StateDotState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { cardStateOf, parseArgsObject, stringFieldOfArgsRaw } from '../../lib/events/tool-card.ts'
import { parseMethodHeading } from '../../lib/method-library/library-fold.ts'
import { asRecord, linesOf } from '../../lib/shared/text-fold.ts'
import {
  LEAD_METHOD_LIBRARY_REMOVE,
  LEAD_METHOD_LIBRARY_SAVE,
  LEAD_METHOD_LIBRARY_SET_DEFAULT,
  METHOD_LIBRARY_DEFAULT,
  METHOD_LIBRARY_REMOVE,
} from '../contract/keys.ts'
import css from './MethodLibraryToolCard.module.css'

type MethodLibraryToolCardProps = ToolCallViewProps & PropsLocale<'deepResearchPack'>

const DOT_STATE: Record<string, StateDotState | undefined> = {
  running: 'ongoing',
  ok: 'done',
  error: 'error',
  stopped: 'warning',
}

/**
 * 方法库写库卡。
 * @param props - toolview 槽 props。
 * @returns 卡片。
 */
export function MethodLibraryToolCard(props: MethodLibraryToolCardProps): ReactNode {
  const state = cardStateOf(props.block)
  const settled = 'kind' in props.block
  const source = settled ? props.block.call : props.block
  const argsRaw = (source !== null && 'argsRaw' in source ? source.argsRaw : undefined) ?? ''
  const args = asRecord(parseArgsObject(argsRaw))
  const entry = typeof args?.entry === 'string' ? args.entry : ''
  const removing = props.toolName === METHOD_LIBRARY_REMOVE || props.toolName === LEAD_METHOD_LIBRARY_REMOVE
  const defaulting = props.toolName === METHOD_LIBRARY_DEFAULT || props.toolName === LEAD_METHOD_LIBRARY_SET_DEFAULT
  const leadSaving = props.toolName === LEAD_METHOD_LIBRARY_SAVE
  // 名称来源按工具契约取：remove / set_default / lead_method_library_save 的入参带 `{ name }`（没有 entry 正文），
  // 只有 method_library_upsert 的 entry 才带 `## 标题`——运行态入参是流式前缀时从原文尽力提取（BUG-400 / BUG-411 / BUG-787）。
  const nameField = typeof args?.name === 'string' ? args.name.trim() : (stringFieldOfArgsRaw(argsRaw, 'name') ?? '')
  const headingName = entry === ''
    ? ''
    : linesOf(entry).reduce<string>((found, line) => (found !== '' ? found : parseMethodHeading(line)?.name ?? ''), '')
  const name = removing || defaulting || leadSaving ? nameField : headingName
  // 动作三态：只有真读到 set/clear 才指方向；读不到 = 未知（中性文案），绝不冒充一个方向。
  const rawAction = args?.action === 'set' || args?.action === 'clear' ? args.action : stringFieldOfArgsRaw(argsRaw, 'action')
  const defaultAction: 'set' | 'clear' | null = rawAction === 'set' ? 'set' : rawAction === 'clear' ? 'clear' : null
  const rawSaveDefault = args?.defaultAction === 'set' || args?.defaultAction === 'preserve'
    ? args.defaultAction
    : stringFieldOfArgsRaw(argsRaw, 'defaultAction')
  const saveAsDefault = rawSaveDefault === 'set'
  const target = name === '' ? props.t('methodEntries') : name
  const label = state === 'running'
    ? removing ? props.t('toolRemoveRunning') : defaulting
      ? props.t(defaultAction === 'set' ? 'toolDefaultSetRunning' : defaultAction === 'clear' ? 'toolDefaultClearRunning' : 'toolDefaultRunning')
      : props.t('toolSaveRunning')
    : state === 'ok' ? removing ? props.t('toolRemoveDone', { name: target }) : defaulting
      ? defaultAction === 'set'
        ? props.t('toolDefaultSetDone', { name: target })
        : defaultAction === 'clear'
          ? props.t('toolDefaultClearDone')
          : props.t('toolDefaultDone')
      : props.t(saveAsDefault ? 'toolSaveAndDefaultDone' : 'toolSaveDone', { name: target })
      : state === 'stopped'
        ? props.t('toolOutcomeUnknown')
        : removing ? props.t('toolRemoveFailed') : defaulting ? props.t('toolDefaultFailed') : props.t('toolSaveFailed')
  return (
    <div data-method-library-tool="" className={css.card}>
      <DisclosureRow
        icon={<StateDot state={DOT_STATE[state] ?? 'warning'} />}
        title={label}
        open={false}
        expandable={false}
        running={state === 'running'}
        onToggle={() => {}}
      />
    </div>
  )
}
