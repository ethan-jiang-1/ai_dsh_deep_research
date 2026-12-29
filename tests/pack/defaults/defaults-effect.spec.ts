// defaults-effect.spec.ts — host 行注册合同：context 名/order/插值 + 命令名/描述 + effect 回收。
//
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { presetRoles, workerPresets } from '../../../checks/lib/shared/roles.ts'
import { apply } from '../../../packages/deep-research-pack/src/defaults/index.ts'
import { defaultsSectionFor, methodIndexSectionFor, resetDefaultsSectionCache } from '../../../packages/deep-research-pack/src/defaults/context.ts'
import { DEFAULTS_FILE } from '../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts'
function stubAs<T>(partial: Partial<T>): T {
  return partial as T
}
type DefaultsContext = Parameters<typeof apply>[0]
interface FakeContextInput {
  name: string
  order: number
  interpolate: boolean
  text: (input: unknown) => string
}
interface FakeCommand {
  name: string
  description: string
  handler: (input: { rawInput: string; agent?: { session?: { header?: { cwd?: string } } } }) => { kind: string; text: string }
}
const dirs: string[] = []
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})
function workspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'research-defaults-effect-'))
  dirs.push(dir)
  return dir
}
function mount({ commands = true, defer = false } = {}) {
  const contexts: FakeContextInput[] = []
  const commandsRegistered: FakeCommand[] = []
  const disposers: Array<() => void> = []
  let pendingInject: (() => void) | null = null
  const rawCtx: Partial<DefaultsContext> = {
    effect: stubAs<DefaultsContext['effect']>((fn: () => unknown) => {
      const dispose: unknown = fn()
      if (typeof dispose === 'function') disposers.push(dispose as () => void)
      return stubAs<ReturnType<DefaultsContext['effect']>>({})
    }),
    logger: stubAs<DefaultsContext['logger']>({ warn(_m: string) {}, info(_m: string) {} }),
    systemPrompt: stubAs<DefaultsContext['systemPrompt']>({
      context: stubAs<DefaultsContext['systemPrompt']['context']>((input: FakeContextInput) => {
        contexts.push(input)
        return () => {}
      }),
    }),
    get: stubAs<DefaultsContext['get']>((name: string) => {
      if (name === 'commands') throw new Error('apply must use ctx.inject, not ctx.get(commands)')
      return undefined
    }),
    inject: stubAs<DefaultsContext['inject']>((
      names: string[],
      callback: (c: {
        commands: { register: (def: FakeCommand) => () => void }
        effect: (fn: () => unknown) => unknown
      }) => void,
    ) => {
      if (!commands || !names.includes('commands')) return
      const scopedCommands = {
        register(definition: FakeCommand) {
          commandsRegistered.push(definition)
          return () => {}
        },
      }
      const invoke = () =>{  callback({
        commands: scopedCommands,
        effect(fn) {
          const dispose = fn()
          if (typeof dispose === 'function') disposers.push(dispose as () => void)
          return dispose
        },
      }) }
      if (defer) { pendingInject = invoke; return }
      invoke()
    }),
  }
  return { ctx: stubAs<DefaultsContext>(rawCtx), rawCtx, contexts, commandsRegistered, disposers, flushCommands: () => pendingInject?.() }
}
test('context 注册：research:defaults (206) 与 research:method-index (207) / interpolate false；text 从 agent cwd 读文件', () => {
  const cwd = workspace()
  writeFileSync(join(cwd, DEFAULTS_FILE), JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  writeFileSync(join(cwd, 'method-library.md'), '## 格局调研（2026-11-12，源自 对话）〔默认偏好〕\n- 找来源: a\n')
  resetDefaultsSectionCache()
  const { ctx, contexts } = mount()
  apply(ctx)
  assert.equal(contexts.length, 2)
  const context = contexts.find(item => item.name === 'research:defaults')
  const indexContext = contexts.find(item => item.name === 'research:method-index')
  assert.ok(context !== undefined)
  assert.ok(indexContext !== undefined)
  assert.equal(context.order, 206)
  assert.equal(context.interpolate, false)
  assert.equal(indexContext.order, 207)
  assert.equal(indexContext.interpolate, false)
  const text = context.text({ agent: { session: { header: { cwd, agentPreset: 'lead' } } } })
  assert.match(text, /格局调研/)
  assert.match(text, /effort|deep/)
  assert.match(text, /未列出的维度.*= 自动/)
  const indexText = indexContext.text({ agent: { session: { header: { cwd, agentPreset: 'lead' } } } })
  assert.match(indexText, /统一方法索引（Tier 1，共 6 条/)
  assert.match(indexText, /格局调研\[工作区 · 同题默认偏好\]/)
  assert.equal(context.text({}), '')
  assert.equal(context.text({ agent: {} }), '')
  assert.equal(indexContext.text({}), '')
})
test('无文件：context 返回空串；方法默认单独存在时仍有段', () => {
  const empty = workspace()
  resetDefaultsSectionCache()
  const first = mount()
  apply(first.ctx)
  const firstContext = first.contexts[0]
  assert.ok(firstContext !== undefined)
  assert.equal(firstContext.text({ agent: { session: { header: { cwd: empty, agentPreset: 'lead' } } } }), '')
  const methodOnly = workspace()
  writeFileSync(join(methodOnly, 'method-library.md'), '## 格局调研〔默认偏好〕\n- 找来源: a\n')
  resetDefaultsSectionCache()
  const second = mount()
  apply(second.ctx)
  const secondContext = second.contexts[0]
  assert.ok(secondContext !== undefined)
  const text = secondContext.text({ agent: { session: { header: { cwd: methodOnly, agentPreset: 'lead' } } } })
  assert.match(text, /格局调研/)
  assert.match(text, /未列出的维度.*= 自动/)
})
test('命令注册：/research-defaults；handler 从 agent cwd 写文件；effect disposer 可回收', () => {
  const cwd = workspace()
  const { ctx, commandsRegistered, disposers } = mount()
  apply(ctx)
  assert.equal(commandsRegistered.length, 1)
  const command = commandsRegistered[0]
  assert.ok(command !== undefined)
  assert.equal(command.name, 'research-defaults')
  assert.equal(command.description, 'Project research defaults', 'BUG-553：Host 描述须为纯英文真值，客户侧按 locale 本地化')
  const result = command.handler({
    rawInput: 'set {"patch":{"effort":"deep"}}',
    agent: { session: { header: { cwd } } },
  })
  assert.equal(result.kind, 'success', result.text)
  assert.equal(existsSync(join(cwd, DEFAULTS_FILE)), true)
  const noCwd = command.handler({ rawInput: 'show', agent: {} })
  assert.equal(noCwd.kind, 'error')
  assert.equal(noCwd.text, 'error no-workspace')
  for (const dispose of disposers) dispose()
})
test('commands 缺席：只注册 context，不注册命令，不 fail', () => {
  const { ctx, contexts, commandsRegistered } = mount({ commands: false })
  apply(ctx)
  assert.equal(contexts.length, 2)
  assert.equal(commandsRegistered.length, 0)
})
test('两个 workspace 不串：context 段按 cwd 隔离（cache 键含 cwd）', () => {
  const first = workspace()
  const second = workspace()
  const one = JSON.stringify({ schema: 1, revision: 1, source: { families: ['official'] } })
  const two = JSON.stringify({ schema: 1, revision: 1, source: { families: ['academic'] } })
  assert.equal(one.length, two.length, '夹具必须同长，cache 才可能误命中')
  const firstFile = join(first, DEFAULTS_FILE)
  const secondFile = join(second, DEFAULTS_FILE)
  writeFileSync(firstFile, one)
  writeFileSync(secondFile, two)
  const stamp = new Date('2026-11-12T21:00:00.000Z')
  utimesSync(firstFile, stamp, stamp)
  utimesSync(secondFile, stamp, stamp)
  resetDefaultsSectionCache()
  const { ctx, contexts } = mount()
  apply(ctx)
  const registeredContext = contexts[0]
  assert.ok(registeredContext !== undefined)
  const textOf = (cwd: string) => registeredContext.text({ agent: { session: { header: { cwd, agentPreset: 'lead' } } } })
  const a = textOf(first)
  const b = textOf(second)
  assert.match(a, /official/)
  assert.match(b, /academic/)
  assert.doesNotMatch(a, /academic/)
  assert.doesNotMatch(b, /official/)
})
test('commands 晚到：ctx.inject 等待 service 出现后再注册（禁止 ctx.get）', () => {
  const { ctx, contexts, commandsRegistered, flushCommands } = mount({ defer: true })
  apply(ctx)
  assert.equal(contexts.length, 2)
  assert.equal(commandsRegistered.length, 0, 'commands 未出现前不应注册')
  flushCommands()
  assert.equal(commandsRegistered.length, 1)
  const deferredCommand = commandsRegistered[0]
  assert.ok(deferredCommand !== undefined)
  assert.equal(deferredCommand.name, 'research-defaults')
})
test('原生运行留痕：/research-defaults 写入记 info、拒收记 warn、正常 show 保持静默', () => {
  const dir = workspace()
  const logs: Array<{ level: string; m: string }> = []
  const { ctx, rawCtx, commandsRegistered } = mount()
  rawCtx.logger = stubAs<DefaultsContext['logger']>({
    info: (m: string) => { logs.push({ level: 'info', m }) },
    warn: (m: string) => { logs.push({ level: 'warn', m }) },
  })
  apply(ctx)
  const cmd = commandsRegistered[0]
  assert.ok(cmd !== undefined)
  const handler = cmd.handler
  const inv = (rawInput: string) => ({ rawInput, agent: { session: { header: { cwd: dir } } } })
  const shown = handler(inv('show'))
  assert.equal(shown.kind, 'success')
  assert.equal(logs.length, 0)
  const ok = handler(inv('set {"patch":{"effort":"deep"}}'))
  assert.equal(ok.kind, 'success')
  assert.equal(logs.length, 1)
  const okLog = logs[0]
  assert.ok(okLog !== undefined)
  assert.equal(okLog.level, 'info')
  assert.match(okLog.m, /^\[deep-research:defaults\] event=command_ok op=set detail=ok revision=1/)
  logs.length = 0
  const bad = handler(inv('set {"effort":"deep"}'))
  assert.equal(bad.kind, 'error')
  assert.equal(logs.length, 1)
  const badLog = logs[0]
  assert.ok(badLog !== undefined)
  assert.equal(badLog.level, 'warn')
  assert.match(badLog.m, /^\[deep-research:defaults\] event=command_error op=set detail=error /)
})
test('EXP-026 defaultsSectionFor：symlink 指向工作区外的文件不得泄露内容，只 fail-loud 上报诊断', () => {
  const dir = workspace()
  const outside = workspace()
  const secretDefaults = join(outside, 'secret-defaults.json')
  writeFileSync(secretDefaults, JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  symlinkSync(secretDefaults, join(dir, 'research-defaults.json'))
  resetDefaultsSectionCache()
  const sec = defaultsSectionFor(dir)
  assert.doesNotMatch(sec.text, /deep/, 'symlink 指向工作区外时不得注入文件内容')
  assert.match(sec.text, /配置异常诊断.*unsafe/, 'symlink 被拒须向 Lead fail-loud 暴露诊断')
  assert.ok(sec.readError !== undefined, 'symlink 被拒须返回 readError')
  const dir2 = workspace()
  const secretLib = join(outside, 'secret-lib.md')
  writeFileSync(secretLib, '## Secret（2026-12-01，用户）〔默认偏好〕\n- 找来源: a\n')
  symlinkSync(secretLib, join(dir2, 'method-library.md'))
  resetDefaultsSectionCache()
  const sec2 = defaultsSectionFor(dir2)
  assert.doesNotMatch(sec2.text, /Secret/, 'symlink 的 method-library.md 不得读出默认方法名')
  assert.match(sec2.text, /配置异常诊断.*read method-library\.md/)
  assert.match(sec2.readError ?? '', /^read method-library\.md:/, 'method-library.md 读失败必须上报 readError，不得静默吞错')
})
test('Goal A（D6）：method-library.md 坏态（symlink/目录）触发 logger.warn + fail-loud 诊断且不破坏有效 research-defaults.json；健康库零告警', () => {
  const outside = workspace()
  const secretLib = join(outside, 'secret-lib.md')
  writeFileSync(secretLib, '## 偷渡（2026-12-01，用户）〔默认偏好〕\n- 找来源: a\n')
  const partialDir = workspace()
  writeFileSync(join(partialDir, DEFAULTS_FILE), JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  symlinkSync(secretLib, join(partialDir, 'method-library.md'))
  resetDefaultsSectionCache()
  const partialLogs: string[] = []
  const h1 = mount()
  h1.rawCtx.logger = stubAs<DefaultsContext['logger']>({ warn: (m: string) => { partialLogs.push(m) }, info() {} })
  apply(h1.ctx)
  const partialText = h1.contexts[0]!.text({ agent: { session: { header: { cwd: partialDir, agentPreset: 'lead' } } } })
  assert.match(partialText, /effort|deep/, 'method-library.md 损坏时仍须保留有效 research-defaults.json 注入')
  assert.match(partialText, /配置异常诊断.*read method-library\.md/)
  assert.doesNotMatch(partialText, /偷渡/)
  assert.equal(partialLogs.length, 1)
  assert.match(partialLogs[0] ?? '', /方法库默认不可用.*read method-library\.md.*其余项目默认仍注入/)
  const dirAsLib = workspace()
  mkdirSync(join(dirAsLib, 'method-library.md'))
  resetDefaultsSectionCache()
  const fullLogs: string[] = []
  const h2 = mount()
  h2.rawCtx.logger = stubAs<DefaultsContext['logger']>({ warn: (m: string) => { fullLogs.push(m) }, info() {} })
  apply(h2.ctx)
  const dirAsLibText = h2.contexts[0]!.text({ agent: { session: { header: { cwd: dirAsLib, agentPreset: 'lead' } } } })
  assert.match(dirAsLibText, /配置异常诊断.*read method-library\.md/, 'M7：读方法库失败须注入 1 行诊断，绝不静默返回空串')
  assert.equal(fullLogs.length, 1)
  assert.match(fullLogs[0] ?? '', /方法库默认不可用.*read method-library\.md/)
  const healthyDir = workspace()
  writeFileSync(join(healthyDir, 'method-library.md'), '## 正常（2026-12-13，对话）〔默认偏好〕\n- 找来源: 官网\n- 怎么核实: 双源\n- 报告怎么写: 对比\n- 不承诺: 不预测\n')
  resetDefaultsSectionCache()
  const healthySec = defaultsSectionFor(healthyDir)
  assert.equal(healthySec.readError, undefined)
  assert.match(healthySec.text, /正常/)
})
// 负例留证 2026-12-13：BUG-784——research:defaults systemPrompt.context 回调未按组装 preset 过滤，
test('BUG-784 defaults：仅 top-level lead 接收 research:defaults，其余 preset、subagent 与未知 preset 均返回空串', () => {
  const cwd = workspace()
  writeFileSync(join(cwd, DEFAULTS_FILE), JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  writeFileSync(join(cwd, 'method-library.md'), '## 默认方法（2026-12-13，对话）〔默认偏好〕\n- 找来源: 官网\n')
  resetDefaultsSectionCache()
  const presetOverride = { current: '' }
  const h = mount()
  const baseGet = h.rawCtx.get
  h.rawCtx.get = stubAs<DefaultsContext['get']>((name: string) => {
    if (name === 'agentPresets') {
      return {
        composedPreset: () => (presetOverride.current === '' ? undefined : presetOverride.current),
        presetForSession: () => undefined,
      }
    }
    return (baseGet as (n: string) => unknown)(name)
  })
  apply(h.ctx)
  const registered = h.contexts[0]!
  const leadText = registered.text({ agent: { session: { header: { cwd, agentPreset: 'lead' } } } })
  assert.match(leadText, /## 本项目研究默认/)
  assert.match(leadText, /HITL1 三问仍照发/)
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
  const nonLeadPresets = [...presetRoles(repoRoot), ...workerPresets(repoRoot)].filter(role => role !== 'lead')
  for (const preset of nonLeadPresets) {
    assert.equal(
      registered.text({ agent: { session: { header: { cwd, agentPreset: preset } } } }),
      '',
      `preset=${preset} 不得注入 Lead HITL1 research:defaults`,
    )
  }
  assert.equal(
    registered.text({ agent: { session: { header: { cwd, agentPreset: 'lead', origin: 'subagent' } } } }),
    '',
    'subagent 不得注入 Lead HITL1 research:defaults',
  )
  assert.equal(registered.text({ agent: { session: { header: { cwd } } } }), '')
  presetOverride.current = 'critic'
  assert.equal(registered.text({ agent: { ctx: {}, session: { header: { cwd, agentPreset: 'lead' } } } }), '')
})
// 负例留证 2026-12-13：BUG-785——defaultsSectionFor 对多〔默认偏好〕冲突静默单选第一条、
test('BUG-785 defaultsSectionFor：多默认冲突显式告警不偷选首项、坏 JSON 保留库默认、原子换 inode 即时失效缓存', () => {
  const conflictDir = workspace()
  writeFileSync(
    join(conflictDir, 'method-library.md'),
    [
      '## 方法甲（2026-12-13，用户）〔默认偏好〕',
      '- 找来源: A',
      '',
      '## 方法乙（2026-12-13，用户）〔默认偏好〕',
      '- 找来源: B',
    ].join('\n'),
  )
  resetDefaultsSectionCache()
  const conflictSec = defaultsSectionFor(conflictDir)
  assert.ok(conflictSec.readError !== undefined && /multiple default|conflict/i.test(conflictSec.readError), '多默认冲突必须上报 readError')
  assert.doesNotMatch(conflictSec.text, /方法: 库默认「方法甲」/, '多默认冲突时不得静默猜第一项当库默认')
  assert.match(conflictSec.text, /冲突.*方法甲.*方法乙/, 'prompt 须显式提示多默认冲突')
  for (const badJson of ['{corrupt json', JSON.stringify([1, 2, 3]), JSON.stringify({ schema: 99, revision: 1 })]) {
    const partialCorruptDir = workspace()
    writeFileSync(join(partialCorruptDir, DEFAULTS_FILE), badJson)
    writeFileSync(join(partialCorruptDir, 'method-library.md'), '## 合法库默认（2026-12-13，对话）〔默认偏好〕\n- 找来源: 一手\n')
    resetDefaultsSectionCache()
    const sec = defaultsSectionFor(partialCorruptDir)
    assert.ok(sec.readError !== undefined && /invalid research-defaults\.json/.test(sec.readError))
    assert.match(sec.text, /方法: 库默认「合法库默认」/, 'research-defaults.json 损坏时仍须保留有效 method-library.md 默认')
    assert.match(sec.text, /已忽略/)
  }
  const onlyBadDir = workspace()
  writeFileSync(join(onlyBadDir, DEFAULTS_FILE), '{bad')
  resetDefaultsSectionCache()
  const onlyBad = defaultsSectionFor(onlyBadDir)
  assert.match(onlyBad.text, /配置异常诊断.*invalid research-defaults\.json/)
  assert.equal(onlyBad.readError, `invalid ${DEFAULTS_FILE}`)
  const unknownKeyDir = workspace()
  writeFileSync(join(unknownKeyDir, DEFAULTS_FILE), JSON.stringify({ schema: 1, revision: 1, strayField: 'x' }))
  resetDefaultsSectionCache()
  const unknownSec = defaultsSectionFor(unknownKeyDir)
  assert.match(unknownSec.text, /unknown fields in research-defaults\.json \(strayField\)/)
  assert.match(unknownSec.readError ?? '', /unknown fields in research-defaults\.json/)
  const atomicDir = workspace()
  const liveFile = join(atomicDir, DEFAULTS_FILE)
  const tmpNext = join(atomicDir, '.tmp-next.json')
  const firstPayload = JSON.stringify({ schema: 1, revision: 1, source: { families: ['official'] } })
  const secondPayload = JSON.stringify({ schema: 1, revision: 1, source: { families: ['academic'] } })
  assert.equal(firstPayload.length, secondPayload.length)
  const sameStamp = new Date('2026-12-13T12:00:00.000Z')
  writeFileSync(liveFile, firstPayload)
  utimesSync(liveFile, sameStamp, sameStamp)
  resetDefaultsSectionCache()
  assert.match(defaultsSectionFor(atomicDir).text, /official/)
  writeFileSync(tmpNext, secondPayload)
  renameSync(tmpNext, liveFile)
  utimesSync(liveFile, sameStamp, sameStamp)
  const refreshed = defaultsSectionFor(atomicDir)
  assert.match(refreshed.text, /academic/, '同 size + 同 mtimeMs 但新 inode/ctime 替换必须穿透缓存')
  assert.doesNotMatch(refreshed.text, /official/)
  mkdirSync(join(atomicDir, 'empty'), { recursive: true })
  assert.equal(defaultsSectionFor(join(atomicDir, 'empty')).text, '')
})
// 负例留证 V7 M6：协议锁定（writeSlug !== null）后再次改动工作区默认文件不得串扰已开跑会话。
test('M6 协议快照隔离：协议未锁时注入 research:defaults 与 research:method-index，写入 drt_<slug> 锁定后两者均停止重注', async () => {
  const cwd = workspace()
  writeFileSync(join(cwd, DEFAULTS_FILE), JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  writeFileSync(join(cwd, 'method-library.md'), '## 竞争分析（2026-12-15，对话）\n- 一句话: 比对竞争格局\n- 何时用: 竞品格局分析\n- 找来源: 官网\n- 怎么核实: 交叉\n- 报告怎么写: 矩阵\n- 不承诺: 不预测\n')
  resetDefaultsSectionCache()
  const registered: Array<{ readonly name?: string; readonly text: (context: unknown) => string }> = []
  const ctx = {
    logger: { warn: () => {}, info: () => {} },
    systemPrompt: {
      context(input: { readonly name?: string; readonly text: (context: unknown) => string }) {
        registered.push(input)
        return () => {}
      },
    },
    effect(fn: () => void) { fn() },
    inject() {},
  }
  apply(ctx as never)
  const defaultsCtx = registered.find(item => item.name === 'research:defaults')
  const indexCtx = registered.find(item => item.name === 'research:method-index')
  assert.ok(defaultsCtx !== undefined && indexCtx !== undefined)
  const preEvent = {
    agent: {
      session: {
        header: { cwd, agentPreset: 'lead' },
        snapshotEvents: () => [
          { type: 'tool/call', data: { name: 'skill', arguments: { name: 'research-brief' } } },
        ],
      },
    },
  }
  assert.match(defaultsCtx.text(preEvent), /deep/)
  assert.match(indexCtx.text(preEvent), /竞争分析.*比对竞争格局.*竞品格局分析/)
  const postEvent = {
    agent: {
      session: {
        header: { cwd, agentPreset: 'lead' },
        snapshotEvents: () => [
          { type: 'tool/call', data: { name: 'write', arguments: { path: 'drt_market-scan/protocol.json' } } },
        ],
      },
    },
  }
  assert.equal(defaultsCtx.text(postEvent), '', 'M6：协议锁定后不得再向运行中会话重注动态开题默认')
  assert.equal(indexCtx.text(postEvent), '', 'M13/M6：协议锁定后停止重注 Tier 1 方法索引')
  const brokenDir = workspace()
  mkdirSync(join(brokenDir, 'method-library.md'))
  resetDefaultsSectionCache()
  const idx = methodIndexSectionFor(brokenDir)
  assert.equal(idx.count, 5)
  assert.ok(idx.readError !== undefined)
  assert.match(idx.text, /读取失败/)
})
