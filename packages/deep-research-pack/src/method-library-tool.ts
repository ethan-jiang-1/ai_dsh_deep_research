/**
 * Host 半：方法库写库工具（D25 2026-10-28 扩展）。只给方法编辑 preset 用：
 * `method_library_upsert` 把一条完整库条目写进当前会话 cwd 的 `method-library.md`（同名覆盖）。
 * 面板仍永不直写；这是业务写入的唯一路径。纯折算住 `method-library-write 折算件`（keyless 测）。
 */
import type { Context } from '@deepseek-ai/cordis'
import { createHash } from 'node:crypto'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  methodLibraryOperationProjection,
  hasMethodLibraryClaim,
  type MethodLibraryOperationState,
} from './lib/method-library/method-library-commands.ts'
import type {} from '@deepseek-ai/dsh-session-projection/types'
import type {} from '@deepseek-ai/dsh-api-session-controller/types'
import { mutateMethodLibrary } from './method-library-io.ts'
import { flattenSectionValue, foldLibrary } from './lib/method-library/library-fold.ts'
import { clearDefaultMethodEntry, removeMethodEntry, setDefaultMethodEntry, upsertMethodEntry } from './lib/method-library/method-library-write.ts'

function digestText(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

interface ToolLoggerLike {
  info?(msg: string): void
  warn?(msg: string): void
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

/** Cordis 插件名。 */
export const name = 'method-library-tool'

/** Writes are authorized only after the Agent Session projection claims a Method Editor UI command. */
export const inject = ['tools', 'sessionProjections']

/**
 * 注册 `method_library_upsert`：唯一写 `method-library.md` 的工具。
 * @param ctx - host context。
 */
export async function apply(ctx: Context): Promise<void> {
  const operationProjection = await ctx.sessionProjections.register(methodLibraryOperationProjection)
  ctx.effect(() => () => operationProjection.dispose(), 'method-library-tool: operation projection lifecycle')
  ctx.tools.register(defineTool({
    name: 'method_library_upsert',
    description: '把一条研究方法条目写入当前工作区的 method-library.md（同名覆盖；新建或更新）。只在方法库页的保存动作里调用。entry 必须是完整库条目 Markdown：`## 名称（日期，来源）` + 四行（- 找来源: / - 怎么核实: / - 报告怎么写: / - 不承诺:）；四行都必须有内容。',
    parameters: {
      entry: { type: 'string', required: true, description: '完整库条目 Markdown（标题 + 四行）；其中的〔默认偏好〕不会授权改变默认状态' },
      operationId: { type: 'string', required: true, description: '当前方法库 UI 命令 id' },
      operationHash: { type: 'string', required: true, description: '对应完整 entry 文本的 SHA-256 十六进制摘要' },
      defaultAction: { type: 'string', required: true, enum: ['preserve', 'set'], description: 'preserve（普通保存）保持库级默认状态；set（仅「保存并设为默认」）切换全库唯一默认' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          operationId: { type: 'string', required: true },
          name: { type: 'string', required: true },
          action: { type: 'string', required: true, enum: ['created', 'updated'] },
          isDefault: { type: 'boolean', required: true },
          defaults: { type: 'array', required: true, items: { type: 'string' } },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `已写入库：${value.name}（${value.action === 'created' ? '新建' : '更新'}）`,
      }],
      presentationMeta: (_args, value) => value,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'method_library_upsert', args.operationId, () => {
        const agent = exec.agent
        const session = agent?.session
        if (session === undefined || session.header.agentPreset !== 'method-editor') {
          throw new Error('[ML_UNAUTHORIZED_PRESET] method_library_upsert 只允许 Method Editor owning session')
        }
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
        const cwd = session.header.cwd
        if (cwd === undefined) throw new Error('[ML_MISSING_CWD] method_library_upsert 需要 owning agent session（没有 cwd）')
        const entries = foldLibrary(args.entry)
        const parsed = entries[0]
        if (entries.length !== 1 || parsed === undefined) throw new Error('[ML_INVALID_ENTRY] entry 必须且只能包含一条可解析的库条目')
        const mutated = mutateMethodLibrary(cwd, (text) => {
          const priorEntries = foldLibrary(text)
          const priorDefaults = priorEntries.filter(entry => entry.isDefault).map(entry => entry.name)
          const priorNames = priorEntries.map(entry => entry.name)
          const result = upsertMethodEntry(text, parsed, { defaultAction: args.defaultAction })
          return { text: result.text, value: { result, priorEntries, priorDefaults, priorNames } }
        })
        const { result, priorEntries, priorDefaults, priorNames } = mutated.value
        const persisted = mutated.after
        const savedEntries = foldLibrary(persisted)
        const savedMatches = savedEntries.filter(entry => entry.name === result.name)
        const saved = savedMatches[0]
        const defaults = savedEntries.filter(entry => entry.isDefault)
        const priorTarget = priorEntries.find(entry => entry.name === result.name)
        const expectedDefault = args.defaultAction === 'set' || priorTarget?.isDefault === true
        const expectedDefaults = args.defaultAction === 'set' ? [result.name] : priorDefaults
        const actualNames = savedEntries.map(entry => entry.name)
        const expectedSection = (value: string | null): string | null => (value === null ? null : flattenSectionValue(value))
        if (savedMatches.length !== 1 || saved === undefined
          || (result.action === 'created' && priorNames.some(priorName => !actualNames.includes(priorName)))
          || JSON.stringify(defaults.map(entry => entry.name)) !== JSON.stringify(expectedDefaults)
          || saved.provenance !== parsed.provenance
          || saved.sections.source !== expectedSection(parsed.sections.source)
          || saved.sections.verify !== expectedSection(parsed.sections.verify)
          || saved.sections.report !== expectedSection(parsed.sections.report)
          || saved.sections.limit !== expectedSection(parsed.sections.limit)
          || saved.legacyText !== parsed.legacyText
          || saved.isDefault !== expectedDefault) {
          throw new Error(`[ML_READBACK_MISMATCH] 写入后方法「${result.name}」回读核对失败`)
        }
        return Promise.resolve({
          operationId: args.operationId,
          name: result.name,
          action: result.action,
          isDefault: saved.isDefault,
          defaults: defaults.map(entry => entry.name),
        })
      }, val => `action=${val.action} name=${val.name} isDefault=${String(val.isDefault)}`)
    },
    presentCall: () => ({ card: 'generic', title: '写入方法库', kind: 'other' }),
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
        type: 'object', additionalProperties: false,
        properties: {
          operationId: { type: 'string', required: true },
          action: { type: 'string', required: true, enum: ['set', 'clear'] },
          name: { type: 'string', required: true },
          changed: { type: 'boolean', required: true },
          defaults: { type: 'array', required: true, items: { type: 'string' } },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.action === 'set' ? `已设默认：${value.name}` : '已清除默认偏好' }],
      presentationMeta: (_args, value) => value,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'method_library_set_default', args.operationId, () => {
        const session = exec.agent?.session
        if (session === undefined || session.header.agentPreset !== 'method-editor') {
          throw new Error('[ML_UNAUTHORIZED_PRESET] method_library_set_default 只允许 Method Editor owning session')
        }
        const requestedName = args.action === 'set' ? args.name : undefined
        const state = readOperationState(operationProjection, session)
        if (state === undefined || !hasMethodLibraryClaim(state, {
          operationId: args.operationId,
          action: args.action === 'set' ? 'set-default' : 'clear-default',
          name: requestedName,
          callId: exec.callId,
        })) throw new Error('[ML_CLAIM_MISMATCH] 默认操作没有匹配到当前 UI 操作，拒绝修改')
        if (args.action === 'set' && (requestedName === undefined || requestedName.trim() === '')) throw new Error('[ML_MISSING_NAME] 设默认需要方法名称')
        const cwd = session.header.cwd
        if (cwd === undefined) throw new Error('[ML_MISSING_CWD] 默认操作需要 owning agent session（没有 cwd）')
        const mutated = mutateMethodLibrary(cwd, (text) => {
          const result = args.action === 'set'
            ? setDefaultMethodEntry(text, requestedName ?? '')
            : clearDefaultMethodEntry(text)
          return { text: result.text, value: result }
        })
        const persisted = mutated.after
        const defaults = foldLibrary(persisted).filter(entry => entry.isDefault).map(entry => entry.name)
        // 回读与回执都只认**请求名**：模块级 `name` 是本插件的名字（'method-library-tool'），
        // 曾把它当方法名比较/回传，导致合法 set 在写盘之后必抛「回读未通过」（BUG-396）。
        const target = args.action === 'set' ? (requestedName ?? '') : ''
        if (defaults.length > 1 || (args.action === 'set' && (defaults.length !== 1 || defaults[0] !== target))
          || (args.action === 'clear' && defaults.length !== 0)) {
          throw new Error('[ML_READBACK_MISMATCH] 默认操作回读未通过：库默认标记不符合操作结果')
        }
        return Promise.resolve({
          operationId: args.operationId,
          action: args.action,
          name: target,
          changed: persisted !== mutated.before,
          defaults,
        })
      }, val => `action=${val.action} name=${val.name || 'none'} changed=${String(val.changed)}`)
    },
    presentCall: args => ({ card: 'generic', title: args.action === 'set' ? '设定方法默认' : '清除方法默认', kind: 'other' }),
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
        properties: {
          operationId: { type: 'string', required: true },
          name: { type: 'string', required: true },
          removed: { type: 'boolean', required: true },
          defaults: { type: 'array', required: true, items: { type: 'string' } },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `已删除库：${value.name}` }],
      presentationMeta: (_args, value) => value,
    },
    execute(args, exec) {
      return withMethodToolTrace(ctx, 'method_library_remove', args.operationId, () => {
        const agent = exec.agent
        const session = agent?.session
        if (session === undefined || session.header.agentPreset !== 'method-editor') {
          throw new Error('[ML_UNAUTHORIZED_PRESET] method_library_remove 只允许 Method Editor owning session')
        }
        const operationState = readOperationState(operationProjection, session)
        if (operationState === undefined || !hasMethodLibraryClaim(operationState, {
          operationId: args.operationId,
          action: 'remove',
          name: args.name,
          callId: exec.callId,
        })) throw new Error('[ML_CLAIM_MISMATCH] 方法库删除没有匹配到当前 UI 操作，拒绝删除')
        const cwd = session.header.cwd
        if (cwd === undefined) throw new Error('[ML_MISSING_CWD] method_library_remove 需要 owning agent session（没有 cwd）')
        let priorDefaults: string[] = []
        const mutated = mutateMethodLibrary(cwd, (text) => {
          priorDefaults = foldLibrary(text).filter(entry => entry.isDefault && entry.name !== args.name).map(entry => entry.name)
          const result = removeMethodEntry(text, args.name)
          if (!result.removed) throw new Error(`[ML_NOT_FOUND] 库里没有「${args.name}」`)
          return { text: result.text, value: result }
        })
        const entries = foldLibrary(mutated.after)
        const remains = entries.some(entry => entry.name === args.name)
        const defaults = entries.filter(entry => entry.isDefault).map(entry => entry.name)
        if (remains || JSON.stringify(defaults) !== JSON.stringify(priorDefaults)) throw new Error(`[ML_READBACK_MISMATCH] 删除后方法「${args.name}」回读核对失败`)
        return Promise.resolve({ operationId: args.operationId, name: args.name, removed: true, defaults })
      }, val => `action=remove name=${val.name}`)
    },
    presentCall: () => ({ card: 'generic', title: '删除方法库条目', kind: 'other' }),
  }))
}
