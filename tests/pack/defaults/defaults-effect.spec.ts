// defaults-effect.spec.ts — host 行注册合同：context 名/order/插值 + 命令名/描述 + effect 回收。
//
// 判据（issue A3/A6）：`research:defaults` 在 order 206、interpolate false；`/research-defaults`
// 的 handler 从 agent.session.header.cwd 取 workspace；两个注册都走 ctx.effect，可回收。
//
// 红证：把 context 名改成 research:manual、order 改回 500、去掉 interpolate:false、或把命令
// 注册移出 effect → 红。
import { test, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../../../packages/deep-research-pack/src/defaults/index.ts'
import { resetDefaultsSectionCache } from '../../../packages/deep-research-pack/src/defaults/context.ts'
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

test('context 注册：research:defaults / order 206 / interpolate false；text 从 agent cwd 读文件', () => {
  const cwd = workspace()
  writeFileSync(join(cwd, DEFAULTS_FILE), JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  writeFileSync(join(cwd, 'method-library.md'), '## 格局调研（2026-11-12，源自 对话）〔默认偏好〕\n- 找来源: a\n')
  resetDefaultsSectionCache()
  const { ctx, contexts } = mount()
  apply(ctx)
  assert.equal(contexts.length, 1)
  const context = contexts[0]
  assert.ok(context !== undefined)
  assert.equal(context.name, 'research:defaults')
  assert.equal(context.order, 206)
  assert.equal(context.interpolate, false)
  const text = context.text({ agent: { session: { header: { cwd } } } })
  assert.match(text, /格局调研/)
  assert.match(text, /effort|deep/)
  assert.match(text, /未列出的维度.*= 自动/)
  // 无 agent/cwd 不贡献
  assert.equal(context.text({}), '')
  assert.equal(context.text({ agent: {} }), '')
})

test('无文件：context 返回空串；方法默认单独存在时仍有段', () => {
  const empty = workspace()
  resetDefaultsSectionCache()
  const first = mount()
  apply(first.ctx)
  const firstContext = first.contexts[0]
  assert.ok(firstContext !== undefined)
  assert.equal(firstContext.text({ agent: { session: { header: { cwd: empty } } } }), '')

  const methodOnly = workspace()
  writeFileSync(join(methodOnly, 'method-library.md'), '## 格局调研〔默认偏好〕\n- 找来源: a\n')
  resetDefaultsSectionCache()
  const second = mount()
  apply(second.ctx)
  const secondContext = second.contexts[0]
  assert.ok(secondContext !== undefined)
  const text = secondContext.text({ agent: { session: { header: { cwd: methodOnly } } } })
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
  assert.equal(contexts.length, 1)
  assert.equal(commandsRegistered.length, 0)
})

test('两个 workspace 不串：context 段按 cwd 隔离（cache 键含 cwd）', () => {
  const first = workspace()
  const second = workspace()
  // 同字节长度的两份文件 + 同一 mtime/size：只靠 stamp 的 cache 会把第二份读成第一份。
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
  const textOf = (cwd: string) => registeredContext.text({ agent: { session: { header: { cwd } } } })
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
  assert.equal(contexts.length, 1)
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

  // show 成功不刷屏
  const shown = handler(inv('show'))
  assert.equal(shown.kind, 'success')
  assert.equal(logs.length, 0)

  // set 成功记 info
  const ok = handler(inv('set {"patch":{"effort":"deep"}}'))
  assert.equal(ok.kind, 'success')
  assert.equal(logs.length, 1)
  const okLog = logs[0]
  assert.ok(okLog !== undefined)
  assert.equal(okLog.level, 'info')
  assert.match(okLog.m, /^\[deep-research:defaults\] event=command_ok op=set detail=ok revision=1/)

  // 坏参数拒收记 warn
  logs.length = 0
  const bad = handler(inv('set {"effort":"deep"}'))
  assert.equal(bad.kind, 'error')
  assert.equal(logs.length, 1)
  const badLog = logs[0]
  assert.ok(badLog !== undefined)
  assert.equal(badLog.level, 'warn')
  assert.match(badLog.m, /^\[deep-research:defaults\] event=command_error op=set detail=error /)
})

test('EXP-026 defaultsSectionFor：symlink 指向工作区外的文件不得读入 system prompt', async () => {
  const { symlinkSync } = await import('node:fs')
  const { defaultsSectionFor } = await import('../../../packages/deep-research-pack/src/defaults/context.ts')
  const dir = workspace()
  const outside = workspace()
  const secretDefaults = join(outside, 'secret-defaults.json')
  writeFileSync(secretDefaults, JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  symlinkSync(secretDefaults, join(dir, 'research-defaults.json'))
  resetDefaultsSectionCache()
  const sec = defaultsSectionFor(dir)
  assert.equal(sec.text, '', 'symlink 指向工作区外时不得注入 prompt')
  assert.ok(sec.readError !== undefined, 'symlink 被拒须返回 readError')

  const dir2 = workspace()
  const secretLib = join(outside, 'secret-lib.md')
  writeFileSync(secretLib, '## Secret（2026-12-01，用户）〔默认偏好〕\n- 找来源: a\n')
  symlinkSync(secretLib, join(dir2, 'method-library.md'))
  resetDefaultsSectionCache()
  const sec2 = defaultsSectionFor(dir2)
  assert.doesNotMatch(sec2.text, /Secret/, 'symlink 的 method-library.md 不得读出默认方法名')
  assert.match(sec2.readError ?? '', /^read method-library\.md:/, 'method-library.md 读失败必须上报 readError，不得静默吞错')
})

test('Goal A（D6）：method-library.md 坏态（symlink/目录）触发 logger.warn 且不破坏有效 research-defaults.json；健康库零告警', async () => {
  const { mkdirSync, symlinkSync } = await import('node:fs')
  const { defaultsSectionFor } = await import('../../../packages/deep-research-pack/src/defaults/context.ts')

  const outside = workspace()
  const secretLib = join(outside, 'secret-lib.md')
  writeFileSync(secretLib, '## 偷渡（2026-12-01，用户）〔默认偏好〕\n- 找来源: a\n')

  // 1. research-defaults.json 有效 + method-library.md 为 symlink → 保留有效 defaults 并记 warn
  const partialDir = workspace()
  writeFileSync(join(partialDir, DEFAULTS_FILE), JSON.stringify({ schema: 1, revision: 1, effort: 'deep' }))
  symlinkSync(secretLib, join(partialDir, 'method-library.md'))
  resetDefaultsSectionCache()
  const partialLogs: string[] = []
  const h1 = mount()
  h1.rawCtx.logger = stubAs<DefaultsContext['logger']>({ warn: (m: string) => { partialLogs.push(m) }, info() {} })
  apply(h1.ctx)
  const partialText = h1.contexts[0]!.text({ agent: { session: { header: { cwd: partialDir } } } })
  assert.match(partialText, /effort|deep/, 'method-library.md 损坏时仍须保留有效 research-defaults.json 注入')
  assert.doesNotMatch(partialText, /偷渡/)
  assert.equal(partialLogs.length, 1)
  assert.match(partialLogs[0] ?? '', /方法库默认不可用.*read method-library\.md.*其余项目默认仍注入/)

  // 2. 无 research-defaults.json + method-library.md 是目录 → 空注入 + 非静默 warn
  const dirAsLib = workspace()
  mkdirSync(join(dirAsLib, 'method-library.md'))
  resetDefaultsSectionCache()
  const fullLogs: string[] = []
  const h2 = mount()
  h2.rawCtx.logger = stubAs<DefaultsContext['logger']>({ warn: (m: string) => { fullLogs.push(m) }, info() {} })
  apply(h2.ctx)
  assert.equal(h2.contexts[0]!.text({ agent: { session: { header: { cwd: dirAsLib } } } }), '')
  assert.equal(fullLogs.length, 1)
  assert.match(fullLogs[0] ?? '', /项目默认不可用.*read method-library\.md/)

  // 3. 负控：健康 method-library.md readError=undefined 且零告警
  const healthyDir = workspace()
  writeFileSync(join(healthyDir, 'method-library.md'), '## 正常（2026-12-13，对话）〔默认偏好〕\n- 找来源: 官网\n- 怎么核实: 双源\n- 报告怎么写: 对比\n- 不承诺: 不预测\n')
  resetDefaultsSectionCache()
  const healthySec = defaultsSectionFor(healthyDir)
  assert.equal(healthySec.readError, undefined)
  assert.match(healthySec.text, /正常/)
})
