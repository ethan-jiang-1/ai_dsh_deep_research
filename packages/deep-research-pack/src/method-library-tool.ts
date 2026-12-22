/**
 * Host 半：方法库写库工具（D25 2026-10-28 扩展；Goal A 2026-12-13 补全 `lead` 窄工具分支）。
 *
 * 双模式均共享 `mutateMethodLibrary`（flock 文件锁）、`foldLibrary` 四字段编解码、唯一默认不变量与写后回读：
 *   - `mode: 'method-editor'`（默认）：需 UI SessionProjection claim + payload SHA-256 校验，暴露 `method_library_*`；
 *   - `mode: 'lead'`：不注册 UI projection，暴露免 UI-claim 的 `lead_method_library_*` 窄工具，仅允许 `lead` preset 调用。
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { createHash } from 'node:crypto'
import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import {
  methodLibraryOperationProjection,
  hasMethodLibraryClaim,
  type MethodLibraryOperationState,
} from './lib/method-library/method-library-commands.ts'
import type {} from '@deepseek-ai/dsh-session-projection/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/types'
import { mutateMethodLibrary } from './method-library-io.ts'
import { getOptionalHostService } from './host/dsh-seam.ts'
import { asRecord } from './lib/shared/text-fold.ts'
import {
  flattenSectionValue,
  foldLibrary,
  methodNameIssue,
  META_LABELS,
  SECTION_LABELS,
  stripFormatChars,
  type LibraryEntry,
  type LibraryMeta,
  type LibrarySections,
} from './lib/method-library/library-fold.ts'
import {
  clearDefaultMethodEntry,
  removeMethodEntry,
  removePreservesSurvivors,
  setDefaultMethodEntry,
  upsertMethodEntry,
} from './lib/method-library/method-library-write.ts'

/** `method-library-tool` 的运行模式配置。 */
export interface Config {
  /** 挂载模式：`method-editor` 走 UI claim 校验；`lead` 暴露主对话显式动词窄写库工具。 */
  mode: 'method-editor' | 'lead'
}

/** `method-library-tool` 的配置 Schema（供 Loader 与 `--dump-config-schema` 校验）。 */
export const Config: z<Config> = z.object({
  mode: z.union(['method-editor', 'lead'] as const).default('method-editor'),
})

/** Cordis 插件名。 */
export const name = 'method-library-tool'

/** Top-level inject declares tools only; method-editor waits for sessionProjections inside apply() (BUG-783). */
export const inject = ['tools'] as const

interface ToolLoggerLike {
  info?(msg: string): void
  warn?(msg: string): void
}

interface UpsertOutcome {
  readonly name: string
  readonly action: 'created' | 'updated'
  readonly isDefault: boolean
  readonly defaults: string[]
}

interface SetDefaultOutcome {
  readonly action: 'set' | 'clear'
  readonly name: string
  readonly changed: boolean
  readonly defaults: string[]
}

interface RemoveOutcome {
  readonly name: string
  readonly removed: boolean
  readonly defaults: string[]
}

function digestText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function logMethodTool(ctx: Context, level: 'info' | 'warn', message: string): void {
  const logger = (ctx as unknown as { logger?: ToolLoggerLike }).logger
  if (logger === undefined) return
  const line = `[deep-research:method-library] ${message}`
  if (level === 'warn') logger.warn?.(line)
  else logger.info?.(line)
}

function readOperationState<S>(
  projection: { stateOf(session: S): MethodLibraryOperationState | undefined },
  session: S,
): MethodLibraryOperationState | undefined {
  return projection.stateOf(session)
}

function withMethodToolTrace<T>(
  ctx: Context,
  tool: string,
  operationId: string,
  fn: () => Promise<T>,
  summarizeOk: (value: T) => string,
): Promise<T> {
  try {
    return fn().then((value) => {
      logMethodTool(ctx, 'info', `event=tool_ok tool=${tool} op=${operationId} ${summarizeOk(value)}`)
      return value
    }, (error: unknown) => {
      const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
      logMethodTool(ctx, 'warn', `event=tool_error tool=${tool} op=${operationId} reason=${reason}`)
      throw error
    })
  } catch (error) {
    const reason = (error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').slice(0, 180)
    logMethodTool(ctx, 'warn', `event=tool_error tool=${tool} op=${operationId} reason=${reason}`)
    throw error
  }
}

function requireAuthorizedSession(
  ctx: Context,
  exec: ToolRunContext,
  requiredPreset: 'method-editor' | 'lead',
  toolName: string,
): { readonly session: NonNullable<ToolRunContext['agent']>['session']; readonly cwd: string } {
  const session = exec.agent?.session
  const isUnauthorizedSubagent = requiredPreset === 'lead' && session?.header.origin === 'subagent'
  // 运行期 `agent-preset/selected` 才是有效预设；header 只是创建时快照（BUG-801）。
  const presets = asRecord(getOptionalHostService(ctx, 'agentPresets'))
  const presetForSession = presets?.['presetForSession']
  const resolvedPreset: unknown = typeof presetForSession === 'function'
    ? Reflect.apply(presetForSession, presets, [session])
    : undefined
  const runtimePreset = session === undefined
    ? undefined
    : (typeof resolvedPreset === 'string' && resolvedPreset !== '' ? resolvedPreset : session.header.agentPreset)
  if (session === undefined || runtimePreset !== requiredPreset || isUnauthorizedSubagent) {
    const roleLabel = requiredPreset === 'method-editor' ? 'Method Editor' : 'Lead'
    throw new Error(`[ML_UNAUTHORIZED_PRESET] ${toolName} 只允许 ${roleLabel} owning session`)
  }
  const cwd = session.header.cwd
  if (typeof cwd !== 'string' || cwd.trim() === '') {
    throw new Error(`[ML_MISSING_CWD] ${toolName} 需要 owning agent session（没有 cwd）`)
  }
  return { session, cwd }
}

function executeUpsertEntry(
  cwd: string,
  parsed: LibraryEntry,
  defaultAction: 'preserve' | 'set',
): UpsertOutcome {
  const expectedSection = (value: string | null): string | null => (value === null ? null : flattenSectionValue(value))
  let outcomeName = parsed.name
  let outcomeAction: 'created' | 'updated' = 'created'
  let outcomeDefault = false
  let outcomeDefaults: string[] = []
  mutateMethodLibrary(cwd, (text) => {
    const priorEntries = foldLibrary(text)
    const priorDefaults = priorEntries.filter(entry => entry.isDefault).map(entry => entry.name)
    const priorNames = priorEntries.map(entry => entry.name)
    const result = upsertMethodEntry(text, parsed, { defaultAction })
    return { text: result.text, value: { result, priorEntries, priorDefaults, priorNames } }
  }, {
    verify: ({ after, value }) => {
      const { result, priorEntries, priorDefaults, priorNames } = value
      const savedEntries = foldLibrary(after)
      const savedMatches = savedEntries.filter(entry => entry.name === result.name)
      const saved = savedMatches[0]
      const defaults = savedEntries.filter(entry => entry.isDefault)
      const priorTarget = priorEntries.find(entry => entry.name === result.name)
      const expectedDefault = defaultAction === 'set' || priorTarget?.isDefault === true
      const expectedDefaults = defaultAction === 'set' ? [result.name] : priorDefaults
      const priorSurvivors = priorEntries
        .filter(entry => entry.name !== result.name)
        .map(entry => ({ ...entry, isDefault: expectedDefaults.includes(entry.name) }))
      const actualSurvivors = savedEntries.filter(entry => entry.name !== result.name)
      if (savedMatches.length !== 1 || saved === undefined
        || priorNames.filter(n => n !== result.name).length !== actualSurvivors.length
        || JSON.stringify(actualSurvivors) !== JSON.stringify(priorSurvivors)
        || JSON.stringify(defaults.map(entry => entry.name)) !== JSON.stringify(expectedDefaults)
        || saved.provenance !== parsed.provenance
        || (saved.meta?.summary ?? null) !== expectedSection(parsed.meta?.summary ?? null)
        || (saved.meta?.whenToUse ?? null) !== expectedSection(parsed.meta?.whenToUse ?? null)
        || saved.sections.source !== expectedSection(parsed.sections.source)
        || saved.sections.verify !== expectedSection(parsed.sections.verify)
        || saved.sections.report !== expectedSection(parsed.sections.report)
        || saved.sections.limit !== expectedSection(parsed.sections.limit)
        || saved.legacyText !== parsed.legacyText
        || saved.isDefault !== expectedDefault) {
        throw new Error(`[ML_READBACK_MISMATCH] 写入后方法「${result.name}」回读核对失败`)
      }
      outcomeName = result.name
      outcomeAction = result.action
      outcomeDefault = saved.isDefault
      outcomeDefaults = defaults.map(entry => entry.name)
    },
  })
  return {
    name: outcomeName,
    action: outcomeAction,
    isDefault: outcomeDefault,
    defaults: outcomeDefaults,
  }
}

function executeSetDefault(
  cwd: string,
  action: 'set' | 'clear',
  requestedName: string | undefined,
): SetDefaultOutcome {
  const trimmedName = requestedName?.trim().normalize('NFC')
  if (action === 'set') {
    if (trimmedName === undefined || trimmedName === '') {
      throw new Error('[ML_MISSING_NAME] 设默认需要方法名称')
    }
    const nameErr = methodNameIssue(trimmedName)
    if (nameErr !== null) throw new Error(`[ML_INVALID_NAME] ${nameErr}`)
  }
  // 回读与回执都只认请求名，不与模块级插件名 `name` 混淆（BUG-396）。
  const target = action === 'set' ? (trimmedName ?? '') : ''
  let outcomeDefaults: string[] = []
  const mutated = mutateMethodLibrary(cwd, (text) => {
    const result = action === 'set'
      ? setDefaultMethodEntry(text, trimmedName ?? '')
      : clearDefaultMethodEntry(text)
    return { text: result.text, value: result }
  }, {
    verify: ({ after }) => {
      const defaults = foldLibrary(after).filter(entry => entry.isDefault).map(entry => entry.name)
      if (defaults.length > 1 || (action === 'set' && (defaults.length !== 1 || defaults[0] !== target))
        || (action === 'clear' && defaults.length !== 0)) {
        throw new Error('[ML_READBACK_MISMATCH] 默认操作回读未通过：库默认标记不符合操作结果')
      }
      outcomeDefaults = defaults
    },
  })
  return {
    action,
    name: target,
    changed: mutated.after !== mutated.before,
    defaults: outcomeDefaults,
  }
}

function executeRemoveEntry(cwd: string, rawName: string): RemoveOutcome {
  const target = rawName.trim().normalize('NFC')
  if (target === '') throw new Error('[ML_MISSING_NAME] 删除方法需要名称')
  const nameErr = methodNameIssue(target)
  if (nameErr !== null) throw new Error(`[ML_INVALID_NAME] ${nameErr}`)
  let outcomeDefaults: string[] = []
  mutateMethodLibrary(cwd, (text) => {
    const priorDefaults = foldLibrary(text).filter(entry => entry.isDefault && entry.name !== target).map(entry => entry.name)
    const result = removeMethodEntry(text, target)
    if (!result.removed) throw new Error(`[ML_NOT_FOUND] 库里没有「${target}」`)
    return { text: result.text, value: priorDefaults }
  }, {
    verify: ({ before, after, value: priorDefaults }) => {
      const entries = foldLibrary(after)
      const remains = entries.some(entry => entry.name === target)
      const defaults = entries.filter(entry => entry.isDefault).map(entry => entry.name)
      // BUG-880：只核「目标名不在」会漏掉存活条目被边界切错污染——必须折叠全等（用 before）。
      const survivorsOk = removePreservesSurvivors(before, after, target)
      if (remains || !survivorsOk || JSON.stringify(defaults) !== JSON.stringify(priorDefaults)) {
        throw new Error(`[ML_READBACK_MISMATCH] 删除后方法「${target}」回读核对失败`)
      }
      outcomeDefaults = defaults
    },
  })
  return { name: target, removed: true, defaults: outcomeDefaults }
}

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 剥掉调用方误填的「字段名：」前缀（如 `找来源：…` 或 `- 找来源: …`），避免写盘重复成 `找来源: 找来源：…`。 */
function stripSectionLabelPrefix(label: string, raw: string): string {
  const prefixRe = new RegExp(`^(?:[-*+]\\s*)?${escapeRegExp(label)}\\s*[:：]\\s*`)
  let current = flattenSectionValue(raw)
  while (prefixRe.test(current)) {
    current = current.replace(prefixRe, '').trim()
  }
  return current
}

function formatLocalYmd(now: Date = new Date()): string {
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function buildLeadEntry(args: {
  readonly name: string
  readonly summary?: string | undefined
  readonly whenToUse?: string | undefined
  readonly source: string
  readonly verify: string
  readonly report: string
  readonly limit: string
  readonly provenance?: string | undefined
}): LibraryEntry {
  const trimmedName = args.name.trim().normalize('NFC')
  if (trimmedName === '') throw new Error('[ML_MISSING_NAME] 方法保存需要名称')
  const nameErr = methodNameIssue(trimmedName)
  if (nameErr !== null) throw new Error(`[ML_INVALID_NAME] ${nameErr}`)
  const normalizeOptionalMeta = (label: string, raw: string | undefined): string | null => {
    if (raw === undefined) return null
    const stripped = stripSectionLabelPrefix(label, raw)
    return stripped === '' || stripped === '（待定）' || stripped === '(待定)' ? null : stripped
  }
  const meta: LibraryMeta = {
    summary: normalizeOptionalMeta(META_LABELS[0]?.label ?? '一句话', args.summary),
    whenToUse: normalizeOptionalMeta(META_LABELS[1]?.label ?? '何时用', args.whenToUse),
  }
  const normalizedSections: LibrarySections = {
    source: stripSectionLabelPrefix('找来源', args.source),
    verify: stripSectionLabelPrefix('怎么核实', args.verify),
    report: stripSectionLabelPrefix('报告怎么写', args.report),
    limit: stripSectionLabelPrefix('不承诺', args.limit),
  }
  const missing = SECTION_LABELS.filter(({ key }) => {
    const val = normalizedSections[key]
    return val === null || val === '' || val === '（待定）' || val === '(待定)'
  })
  if (missing.length > 0) {
    throw new Error(`[ML_INCOMPLETE_SECTIONS] 方法条目「${trimmedName}」四字段必须全部具体且非空，缺项：${missing.map(({ label }) => label).join('、')}`)
  }
  const today = formatLocalYmd()
  const sanitizedProv = args.provenance === undefined
    ? ''
    : stripFormatChars(flattenSectionValue(args.provenance))
      .replace(/〔\s*默认偏好\s*〕/g, '')
      .replace(/[（）()〔〕]/g, '')
      .trim()
  const provenance = sanitizedProv !== '' ? sanitizedProv : `${today}，源自 对话`
  return {
    name: trimmedName,
    provenance,
    isDefault: false,
    meta,
    sections: normalizedSections,
    legacyText: null,
  }
}

const OP_ID_OUTPUT_PROP = { operationId: { type: 'string', required: true } } as const

const UPSERT_OUTPUT_PROPS = {
  name: { type: 'string', required: true },
  action: { type: 'string', required: true, enum: ['created', 'updated'] },
  isDefault: { type: 'boolean', required: true },
  defaults: { type: 'array', required: true, items: { type: 'string' } },
} as const

const SET_DEFAULT_OUTPUT_PROPS = {
  action: { type: 'string', required: true, enum: ['set', 'clear'] },
  name: { type: 'string', required: true },
  changed: { type: 'boolean', required: true },
  defaults: { type: 'array', required: true, items: { type: 'string' } },
} as const

const REMOVE_OUTPUT_PROPS = {
  name: { type: 'string', required: true },
  removed: { type: 'boolean', required: true },
  defaults: { type: 'array', required: true, items: { type: 'string' } },
} as const

const renderUpsertResult = (_args: unknown, value: UpsertOutcome) => [{
  type: 'text' as const,
  text: `已写入库：${value.name}（${value.action === 'created' ? '新建' : '更新'}${value.isDefault ? '，已设为默认' : ''}）`,
}]

const renderSetDefaultResult = (_args: unknown, value: SetDefaultOutcome) => [{
  type: 'text' as const,
  text: value.action === 'set' ? `已设默认：${value.name}` : '已清除默认偏好',
}]

const renderRemoveResult = (_args: unknown, value: RemoveOutcome) => [{
  type: 'text' as const,
  text: `已删除库：${value.name}`,
}]

const presentMetaIdentity = <T extends Record<string, unknown>>(_args: unknown, value: T): T => value
const presentUpsertCall = () => ({ card: 'generic' as const, title: 'Write method library', kind: 'other' as const })
const presentSetDefaultCall = (args: { readonly action: 'set' | 'clear' }) => ({
  card: 'generic' as const,
  title: args.action === 'set' ? 'Set default method' : 'Clear default method',
  kind: 'other' as const,
})
const presentRemoveCall = () => ({ card: 'generic' as const, title: 'Remove method library entry', kind: 'other' as const })
const formatSetDefaultLog = (val: SetDefaultOutcome): string => `action=${val.action} name=${val.name || 'none'} changed=${String(val.changed)}`
const formatUpsertLog = (val: UpsertOutcome): string => `action=${val.action} name=${val.name} isDefault=${String(val.isDefault)}`
const formatRemoveLog = (val: RemoveOutcome): string => `action=remove name=${val.name}`

async function registerMethodEditorTools(ctx: Context): Promise<void> {
  const operationProjection = await ctx.sessionProjections.register(methodLibraryOperationProjection)
  ctx.effect(() => () => operationProjection.dispose(), 'method-library-tool: operation projection lifecycle')
  ctx.tools.register(defineTool({
    name: 'method_library_upsert',
    description: '把一条研究方法条目写入当前工作区的 method-library.md（同名覆盖；新建或更新）。只在方法库页的保存动作里调用。entry 必须是完整库条目 Markdown：`## 名称（日期，来源）` + 路由头两行（- 一句话: / - 何时用:，新条目建议齐全）+ 四行执行体（- 找来源: / - 怎么核实: / - 报告怎么写: / - 不承诺:）；四执行行都必须有内容。',
    parameters: {
      entry: { type: 'string', required: true, description: '完整库条目 Markdown（标题 + 可选路由头 + 四执行行）；其中的〔默认偏好〕不会授权改变默认状态' },
      operationId: { type: 'string', required: true, description: '当前方法库 UI 命令 id' },
      operationHash: { type: 'string', required: true, description: '对应完整 entry 文本的 SHA-256 十六进制摘要' },
      defaultAction: { type: 'string', required: true, enum: ['preserve', 'set'], description: 'preserve（普通保存）保持库级默认状态；set（仅「保存并设为默认」）切换全库唯一默认' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { ...OP_ID_OUTPUT_PROP, ...UPSERT_OUTPUT_PROPS },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `已写入库：${value.name}（${value.action === 'created' ? '新建' : '更新'}）`,
      }],
      presentationMeta: presentMetaIdentity,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'method_library_upsert', args.operationId, () => {
        const { session, cwd } = requireAuthorizedSession(ctx, exec, 'method-editor', 'method_library_upsert')
        if (digestText(args.entry) !== args.operationHash) throw new Error('[ML_HASH_MISMATCH] 方法条目内容摘要不匹配，拒绝写入')
        const operationState = readOperationState(operationProjection, session)
        if (operationState === undefined || !hasMethodLibraryClaim(operationState, {
          operationId: args.operationId,
          action: args.defaultAction === 'set' ? 'save-and-set-default' : 'save',
          name: foldLibrary(args.entry)[0]?.name,
          payloadHash: args.operationHash,
          callId: exec.callId,
        })) {
          throw new Error('[ML_CLAIM_MISMATCH] 方法库写入没有匹配到当前 UI 操作，拒绝写入')
        }
        const entries = foldLibrary(args.entry)
        const parsed = entries[0]
        if (entries.length !== 1 || parsed === undefined) throw new Error('[ML_INVALID_ENTRY] entry 必须且只能包含一条可解析的库条目')
        const outcome = executeUpsertEntry(cwd, parsed, args.defaultAction)
        return Promise.resolve({ operationId: args.operationId, ...outcome })
      }, formatUpsertLog)
    },
    presentCall: presentUpsertCall,
  }))
  ctx.tools.register(defineTool({
    name: 'method_library_set_default',
    description: '仅执行方法库页明确发出的默认操作。`set` 将指定条目设为全库唯一默认，`clear` 清除所有默认标记并允许零默认。调用必须匹配当前 Method Editor UI 命令。',
    parameters: {
      action: { type: 'string', required: true, enum: ['set', 'clear'], description: '由当前 UI 操作指定的显式默认变更' },
      operationId: { type: 'string', required: true, description: '当前方法库 UI 命令 id，由 Host Session 投影校验' },
      name: { type: 'string', description: 'action=set 时必填的唯一条目名称；clear 时省略' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { ...OP_ID_OUTPUT_PROP, ...SET_DEFAULT_OUTPUT_PROPS },
      },
      render: renderSetDefaultResult,
      presentationMeta: presentMetaIdentity,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'method_library_set_default', args.operationId, () => {
        const { session, cwd } = requireAuthorizedSession(ctx, exec, 'method-editor', 'method_library_set_default')
        const requestedName = args.action === 'set' ? args.name : undefined
        const state = readOperationState(operationProjection, session)
        if (state === undefined || !hasMethodLibraryClaim(state, {
          operationId: args.operationId,
          action: args.action === 'set' ? 'set-default' : 'clear-default',
          name: requestedName,
          callId: exec.callId,
        })) throw new Error('[ML_CLAIM_MISMATCH] 默认操作没有匹配到当前 UI 操作，拒绝修改')
        const outcome = executeSetDefault(cwd, args.action, requestedName)
        return Promise.resolve({ operationId: args.operationId, ...outcome })
      }, formatSetDefaultLog)
    },
    presentCall: presentSetDefaultCall,
  }))
  ctx.tools.register(defineTool({
    name: 'method_library_remove',
    description: '从当前工作区的 method-library.md 删除一条同名方法条目。只在方法库页的删除动作里调用；删除后如实回复「已删除：<名称>」。',
    parameters: {
      name: { type: 'string', required: true, description: '要删除的条目名' },
      operationId: { type: 'string', required: true, description: '来自当前方法库 UI 命令的 operation id；Host 必须校验本 session 的命令投影' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { ...OP_ID_OUTPUT_PROP, ...REMOVE_OUTPUT_PROPS },
      },
      render: renderRemoveResult,
      presentationMeta: presentMetaIdentity,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'method_library_remove', args.operationId, () => {
        const { session, cwd } = requireAuthorizedSession(ctx, exec, 'method-editor', 'method_library_remove')
        const operationState = readOperationState(operationProjection, session)
        if (operationState === undefined || !hasMethodLibraryClaim(operationState, {
          operationId: args.operationId,
          action: 'remove',
          name: args.name,
          callId: exec.callId,
        })) throw new Error('[ML_CLAIM_MISMATCH] 方法库删除没有匹配到当前 UI 操作，拒绝删除')
        const outcome = executeRemoveEntry(cwd, args.name)
        return Promise.resolve({ operationId: args.operationId, ...outcome })
      }, formatRemoveLog)
    },
    presentCall: presentRemoveCall,
  }))
}

function registerLeadTools(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'lead_method_library_save',
    description: '由 Lead 在用户显式要求「记住/保存/更新/另存为」方法时调用：以文件锁写入当前工作区根 method-library.md（同名覆盖）。禁止用通用 write/edit/apply_patch 裸改工作区根 method-library.md；请一并填写 Tier 1 路由头（summary 一句话 ≤36 字与 whenToUse 何时用触发/排除条件）及必填四字段（source/verify/report/limit）。',
    parameters: {
      name: { type: 'string', required: true, description: '方法名称（不含括号、〔〕或 # 开头）' },
      summary: { type: 'string', description: '一句话（建议 ≤36 字）：定位这种方法干什么（勿重复字段名前缀）' },
      whenToUse: { type: 'string', description: '何时用：触发题型/场景与不适用边界，供开题 Top-3 动态召回（勿重复字段名前缀）' },
      source: { type: 'string', required: true, description: '找来源：一手源顺位、排查渠道与禁单独支撑来源（仅填策略正文，勿重复字段名前缀）' },
      verify: { type: 'string', required: true, description: '怎么核实：交叉验证、冲突裁决与复算规则（仅填策略正文，勿重复字段名前缀）' },
      report: { type: 'string', required: true, description: '报告怎么写：目标读者、结构骨架与篇幅形态（仅填策略正文，勿重复字段名前缀）' },
      limit: { type: 'string', required: true, description: '不承诺：至少一条明确方法边界（仅填策略正文，勿重复字段名前缀）' },
      provenance: { type: 'string', description: '可选来源注记（默认「<YYYY-MM-DD>，源自 对话」）' },
      defaultAction: { type: 'string', enum: ['preserve', 'set'], description: 'preserve（默认）保留既有默认状态；set 保存并设为全库唯一默认' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { ...UPSERT_OUTPUT_PROPS },
      },
      render: renderUpsertResult,
      presentationMeta: presentMetaIdentity,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'lead_method_library_save', String(exec.callId), () => {
        const { cwd } = requireAuthorizedSession(ctx, exec, 'lead', 'lead_method_library_save')
        const entry = buildLeadEntry({
          name: args.name,
          ...(args.summary === undefined ? {} : { summary: args.summary }),
          ...(args.whenToUse === undefined ? {} : { whenToUse: args.whenToUse }),
          source: args.source,
          verify: args.verify,
          report: args.report,
          limit: args.limit,
          ...(args.provenance === undefined ? {} : { provenance: args.provenance }),
        })
        const defaultAction = args.defaultAction === 'set' ? 'set' : 'preserve'
        return Promise.resolve(executeUpsertEntry(cwd, entry, defaultAction))
      }, formatUpsertLog)
    },
    presentCall: presentUpsertCall,
  }))
  ctx.tools.register(defineTool({
    name: 'lead_method_library_set_default',
    description: '由 Lead 在用户显式要求设默认/取消默认时调用：`set` 将已有条目设为唯一默认，`clear` 清除所有默认标记。',
    parameters: {
      action: { type: 'string', required: true, enum: ['set', 'clear'], description: 'set（设为默认）或 clear（清除默认）' },
      name: { type: 'string', description: 'action=set 时必填的已有条目名称' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { ...SET_DEFAULT_OUTPUT_PROPS },
      },
      render: renderSetDefaultResult,
      presentationMeta: presentMetaIdentity,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'lead_method_library_set_default', String(exec.callId), () => {
        const { cwd } = requireAuthorizedSession(ctx, exec, 'lead', 'lead_method_library_set_default')
        return Promise.resolve(executeSetDefault(cwd, args.action, args.name))
      }, formatSetDefaultLog)
    },
    presentCall: presentSetDefaultCall,
  }))
  ctx.tools.register(defineTool({
    name: 'lead_method_library_remove',
    description: '由 Lead 在用户显式要求删除条目时调用：按文件锁安全移除当前工作区根 method-library.md 的同名条目。',
    parameters: {
      name: { type: 'string', required: true, description: '要删除的条目名称' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { ...REMOVE_OUTPUT_PROPS },
      },
      render: renderRemoveResult,
      presentationMeta: presentMetaIdentity,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'lead_method_library_remove', String(exec.callId), () => {
        const { cwd } = requireAuthorizedSession(ctx, exec, 'lead', 'lead_method_library_remove')
        return Promise.resolve(executeRemoveEntry(cwd, args.name))
      }, formatRemoveLog)
    },
    presentCall: presentRemoveCall,
  }))
}

/**
 * 注册工作区方法库写盘工具：
 * - `mode: 'method-editor'` 注册带 UI claim 校验的 `method_library_*`（默认）；
 * - `mode: 'lead'` 注册免 UI claim 的 `lead_method_library_*`。
 * @param ctx - host context。
 * @param config - 插件运行模式配置（缺省按 `method-editor`）。
 */
export async function apply(ctx: Context, config: Partial<Config> = {}): Promise<void> {
  if (config.mode === 'lead') {
    registerLeadTools(ctx)
    return
  }
  const fiber = ctx.inject(['tools', 'sessionProjections'], async (scoped) => {
    await registerMethodEditorTools(scoped)
  })
  if (ctx.get('sessionProjections') !== undefined) {
    await fiber.await()
  }
}
