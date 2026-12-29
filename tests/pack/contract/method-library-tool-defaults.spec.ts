// method-library-tool（host 半）的默认操作回归：`method_library_set_default` 的核对与回执
// 不得用插件名常量冒充方法名（BUG-396）。
//
// 为什么必须直测 tool 的 execute：BUG-396 的症状是「先改盘、再必抛错」——磁盘已经切了默认，
// 工具却回读核对失败。只有把 execute 跑在临时 cwd 上并断言「盘上默认 == 请求名 == 回执名」
// 才能同时抓住三处（核对条件、返回值、默认列表）。
//
// 负例留证 2026-11-23：BUG-396——旧实现两处用模块级 `name`（= 'method-library-tool'）：
//   ① `defaults[0] !== name` 使任何合法 set 都在写盘之后抛「回读未通过」；
//   ② 回执 `name: name` 把方法名报成插件名。
// 红配方：把 execute 里的 `requestedName`/`target` 改回模块级 `name` → 本文件红。
import { test, vi, afterAll } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '../../../vendor/dsh/vendor/cordis/src/index.ts'
import type { ToolDefinition } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import { SessionId } from '../../../vendor/dsh/packages/core/session/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { executeDefinitionFixture } from '../../../vendor/dsh/packages/test-support/tool-testkit/src/index.ts'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '../../../vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts'
import { apply } from '../../../packages/deep-research-pack/src/method-library-tool.ts'
import { mutateMethodLibrary } from '../../../packages/deep-research-pack/src/method-library-io.ts'
import { foldLibrary } from '../../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'

let sharedExecCtx: Context | undefined
afterAll(async () => {
  await sharedExecCtx?.fiber.dispose()
})

async function ensureExecCtx(): Promise<Context> {
  if (sharedExecCtx === undefined) {
    const ctx = new Context()
    await mountAgentLoopTestDependencies(ctx)
    await mountAgentLoopTestHarness(ctx)
    sharedExecCtx = ctx
  }
  return sharedExecCtx
}

const LIBRARY = [
  '## 方案比较（2026-11-20，用户）',
  '- 找来源: 官方',
  '- 怎么核实: 双源',
  '- 报告怎么写: 对比表',
  '- 不承诺: 不做排名',
  '',
  '## 事实核查（2026-11-21，用户）',
  '- 找来源: 一手',
  '- 怎么核实: 逐字',
  '- 报告怎么写: 引用',
  '- 不承诺: 不覆盖全域',
  '',
].join('\n')

/** 注册三个工具并取出 defineTool 定义的 apply 结果（不启动真 ctx）。 */
async function toolDefs(
  config?: { mode: 'method-editor' | 'lead' },
  agentPresets?: { presetForSession?(session: unknown): string | null; composedPreset?(agentCtx: unknown): string | null | undefined },
) {
  const defs = new Map<string, ToolDefinition>()
  const ctx = new Context()
  const projections = {
    register: async () => ({
      stateOf: () => state,
      dispose: async () => {},
    }),
  }
  const tools = {
    register: (def: ToolDefinition) => {
      defs.set(def.name, def)
      return () => {}
    },
  }
  ctx.provide('sessionProjections', projections)
  ctx.provide('tools', tools)
  if (agentPresets !== undefined) ctx.provide('agentPresets', agentPresets)
  await apply(ctx, config)
  return defs
}

interface FakeClaim {
  operationId: string
  action: string
  name?: string
  payloadHash?: string
  requestId: string
  turn: number
  callId: string
}

let state: { methodEditor: boolean; activeTurn: number; pending: null; claims: FakeClaim[] } = {
  methodEditor: true,
  activeTurn: 1,
  pending: null,
  claims: [],
}
function claimFor({ operationId, action, name, payloadHash, callId }: {
  operationId: string
  action: string
  name?: string
  payloadHash?: string
  callId: string
}) {
  state = {
    methodEditor: true,
    activeTurn: 1,
    pending: null,
    claims: [{ operationId, action, ...(name === undefined ? {} : { name }), ...(payloadHash === undefined ? {} : { payloadHash }), requestId: 'r1', turn: 1, callId }],
  }
}

async function runDef(
  def: ToolDefinition,
  args: Record<string, unknown>,
  cwd: string,
  callId: string,
  options: { readonly agentPreset?: string; readonly origin?: 'subagent' } = {},
) {
  const execCtx = await ensureExecCtx()
  const preset = options.agentPreset ?? 'method-editor'
  const handle = await execCtx.agents.create({
    sessionId: SessionId(`ml-def-${callId}`),
    meta: {
      cwd,
      agentPreset: preset,
      ...(options.origin === undefined ? {} : { origin: options.origin }),
    },
  })
  const result = await executeDefinitionFixture(execCtx, def, {
    callId: ToolCallId(callId),
    name: def.name,
    arguments: args,
    agent: handle.agent,
    signal: new AbortController().signal,
  })
  if (result.isError) throw new Error(result.error.message)
  return result.value
}

test('BUG-396 set_default：核对与回执都用请求名，写盘后不误抛；默认列表唯一', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-tool-'))
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY, 'utf8')
    const defs = await toolDefs()
    const setDefault = defs.get('method_library_set_default')
    assert.ok(setDefault !== undefined, '未注册 method_library_set_default')

    claimFor({ operationId: 'op-1', action: 'set-default', name: '事实核查', callId: 'call-1' })
    const value = await runDef(
      setDefault,
      { action: 'set', operationId: 'op-1', name: '事实核查' },
      dir,
      'call-1',
    )
    assert.deepEqual(value, { operationId: 'op-1', action: 'set', name: '事实核查', changed: true, defaults: ['事实核查'] })
    assert.deepEqual(foldLibrary(readFileSync(join(dir, 'method-library.md'), 'utf8')).filter(e => e.isDefault).map(e => e.name), ['事实核查'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('BUG-396 set_default：clear 回执名称为空、默认清零（负控：放宽不得改变 clear 语义）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-tool-'))
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY.replace('## 事实核查（2026-11-21，用户）', '## 事实核查（2026-11-21，用户）〔默认偏好〕'), 'utf8')
    const defs = await toolDefs()
    const setDefault = defs.get('method_library_set_default')!
    claimFor({ operationId: 'op-2', action: 'clear-default', callId: 'call-2' })
    const value = await runDef(
      setDefault,
      { action: 'clear', operationId: 'op-2' },
      dir,
      'call-2',
    )
    assert.deepEqual(value, { operationId: 'op-2', action: 'clear', name: '', changed: true, defaults: [] })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('BUG-396 set_default：未声明的目标名不得写盘（claim 名称不匹配即拒）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-tool-'))
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY, 'utf8')
    const before = readFileSync(join(dir, 'method-library.md'), 'utf8')
    const defs = await toolDefs()
    const setDefault = defs.get('method_library_set_default')!
    claimFor({ operationId: 'op-3', action: 'set-default', name: '方案比较', callId: 'call-3' })
    await assert.rejects(
      async () => await runDef(setDefault, { action: 'set', operationId: 'op-3', name: '事实核查' }, dir, 'call-3'),
      /匹配到当前 UI 操作/,
    )
    assert.equal(readFileSync(join(dir, 'method-library.md'), 'utf8'), before, '被拒的操作不得改盘')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('原生运行留痕：method-library 工具成功记 info、拒写记 warn', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-tool-log-'))
  const ctx = new Context()
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY, 'utf8')
    const logs: Array<{ level: string; m: string }> = []
    const defs = new Map<string, ToolDefinition>()
    vi.spyOn(ctx.logger, 'info').mockImplementation((m: unknown) => { logs.push({ level: 'info', m: String(m) }) })
    vi.spyOn(ctx.logger, 'warn').mockImplementation((m: unknown) => { logs.push({ level: 'warn', m: String(m) }) })
    ctx.provide('sessionProjections', {
      register: async () => ({
        stateOf: () => state,
        dispose: async () => {},
      }),
    })
    ctx.provide('tools', {
      register: (def: ToolDefinition) => {
        defs.set(def.name, def)
        return () => {}
      },
    })
    await apply(ctx)
    const setDefault = defs.get('method_library_set_default')!
    claimFor({ operationId: 'op-log-1', action: 'set-default', name: '方案比较', callId: 'call-log-1' })
    await runDef(setDefault, { action: 'set', operationId: 'op-log-1', name: '方案比较' }, dir, 'call-log-1')
    assert.equal(logs.length, 1)
    const okLog = logs[0]
    assert.ok(okLog !== undefined)
    assert.equal(okLog.level, 'info')
    assert.match(
      okLog.m,
      /^\[deep-research:method-library\] event=tool_ok tool=method_library_set_default op=op-log-1 action=set name=方案比较/,
    )

    logs.length = 0
    await assert.rejects(
      async () => await runDef(setDefault, { action: 'set', operationId: 'op-log-2', name: '事实核查' }, dir, 'call-log-2'),
      /匹配到当前 UI 操作/,
    )
    assert.equal(logs.length, 1)
    const errLog = logs[0]
    assert.ok(errLog !== undefined)
    assert.equal(errLog.level, 'warn')
    assert.match(errLog.m, /^\[deep-research:method-library\] event=tool_error tool=method_library_set_default op=op-log-2 reason=/)
  } finally {
    await ctx.fiber.dispose()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('EXP-025 method_library_upsert：字段含连续空格时写盘与回读核对一致，不先改盘再报错', async () => {
  const { createHash } = await import('node:crypto')
  const dir = mkdtempSync(join(tmpdir(), 'ml-upsert-'))
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY, 'utf8')
    const defs = await toolDefs()
    const upsert = defs.get('method_library_upsert')!
    assert.ok(upsert !== undefined)
    const entryText = [
      '## 空格方法（2026-12-01，用户）',
      '- 找来源: 官方  文档与公告',
      '- 怎么核实: 双源   交叉',
      '- 报告怎么写: 对比表',
      '- 不承诺: 不外推',
    ].join('\n')
    const operationHash = createHash('sha256').update(entryText, 'utf8').digest('hex')
    claimFor({ operationId: 'op-sp-1', action: 'save', name: '空格方法', payloadHash: operationHash, callId: 'call-sp-1' })
    const res = await runDef(
      upsert,
      { entry: entryText, operationId: 'op-sp-1', operationHash, defaultAction: 'preserve' },
      dir,
      'call-sp-1',
    )
    assert.ok(res !== null && typeof res === 'object' && !Array.isArray(res))
    assert.equal(res.action, 'created')
    assert.equal(res.name, '空格方法')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('Goal A mode=lead：save/set_default/remove 共享锁/四字段校验/单默认不变量与写后回读，越权与缺字段必拒', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-lead-tools-'))
  try {
    const defs = await toolDefs({ mode: 'lead' })
    const saveTool = defs.get('lead_method_library_save')
    const defaultTool = defs.get('lead_method_library_set_default')
    const removeTool = defs.get('lead_method_library_remove')
    assert.ok(saveTool !== undefined && defaultTool !== undefined && removeTool !== undefined, 'mode=lead 必须注册三枚窄工具')
    assert.equal(defs.get('method_library_upsert'), undefined, 'mode=lead 不得注册 UI 工具')

    const created = await runDef(saveTool, {
      name: 'SaaS 报价对比',
      source: '双方官网定价页与公开更新日志',
      verify: '同口径对齐按年/按席位价格',
      report: '首屏对比表 + 三条取舍',
      limit: '不做未来涨价预测',
      provenance: '2026-12-13，源自 对话〔默认偏好〕',
      defaultAction: 'set',
    }, dir, 'lead-c1', { agentPreset: 'lead' })
    assert.deepEqual(created, { name: 'SaaS 报价对比', action: 'created', isDefault: true, defaults: ['SaaS 报价对比'] })

    const diskAfterCreate = foldLibrary(readFileSync(join(dir, 'method-library.md'), 'utf8'))
    assert.equal(diskAfterCreate.find(entry => entry.name === 'SaaS 报价对比')?.provenance, '2026-12-13，源自 对话', 'provenance 中的〔默认偏好〕必须干净剥离，不残留碎片文案')

    // 传入 preserve 时即使第二条也不夺走默认；provenance 中的〔默认偏好〕被剥离不污染 heading
    const second = await runDef(saveTool, {
      name: '行业全景快扫',
      source: '官网文档与监管公告',
      verify: '双源交叉',
      report: '分域地图',
      limit: '不覆盖非公开数据',
    }, dir, 'lead-c2', { agentPreset: 'lead' })
    assert.deepEqual(second, { name: '行业全景快扫', action: 'created', isDefault: false, defaults: ['SaaS 报价对比'] })

    // 默认切换只留一条〔默认偏好〕
    const switched = await runDef(
      defaultTool,
      { action: 'set', name: '行业全景快扫' },
      dir,
      'lead-d1',
      { agentPreset: 'lead' },
    )
    assert.deepEqual(switched, { action: 'set', name: '行业全景快扫', changed: true, defaults: ['行业全景快扫'] })
    const diskAfterSwitch = foldLibrary(readFileSync(join(dir, 'method-library.md'), 'utf8'))
    assert.deepEqual(diskAfterSwitch.filter(entry => entry.isDefault).map(entry => entry.name), ['行业全景快扫'])

    // 负控 ①：非 lead preset 与 subagent 全部拒绝且不写盘
    const beforeDenied = readFileSync(join(dir, 'method-library.md'), 'utf8')
    await assert.rejects(
      async () => await runDef(saveTool, {
        name: '越权方法',
        source: 's',
        verify: 'v',
        report: 'r',
        limit: 'l',
      }, dir, 'deny-me', { agentPreset: 'method-editor' }),
      /\[ML_UNAUTHORIZED_PRESET\]/,
    )
    await assert.rejects(
      async () => await runDef(
        defaultTool,
        { action: 'clear' },
        dir,
        'deny-sub',
        { agentPreset: 'lead', origin: 'subagent' },
      ),
      /\[ML_UNAUTHORIZED_PRESET\]/,
    )
    await assert.rejects(
      async () => await runDef(
        removeTool,
        { name: 'SaaS 报价对比' },
        dir,
        'deny-scout',
        { agentPreset: 'scout' },
      ),
      /\[ML_UNAUTHORIZED_PRESET\]/,
    )

    // 负控 ②：非法名称与空/占位四字段拒绝写盘
    await assert.rejects(
      async () => await runDef(saveTool, {
        name: 'bad (v1)',
        source: 's',
        verify: 'v',
        report: 'r',
        limit: 'l',
      }, dir, 'deny-name', { agentPreset: 'lead' }),
      /\[ML_INVALID_NAME\]/,
    )
    await assert.rejects(
      async () => await runDef(saveTool, {
        name: '半成品方法',
        source: '官网',
        verify: '（待定）',
        report: '报告',
        limit: '  ',
      }, dir, 'deny-sec', { agentPreset: 'lead' }),
      /\[ML_INCOMPLETE_SECTIONS\]/,
    )
    assert.equal(readFileSync(join(dir, 'method-library.md'), 'utf8'), beforeDenied, '被拒调用不得改盘')

    // 正常清除默认与删除条目（含缺项报错）
    const cleared = await runDef(defaultTool, { action: 'clear' }, dir, 'lead-clear', { agentPreset: 'lead' })
    assert.deepEqual(cleared, { action: 'clear', name: '', changed: true, defaults: [] })

    const removed = await runDef(removeTool, { name: 'SaaS 报价对比' }, dir, 'lead-rm', { agentPreset: 'lead' })
    assert.deepEqual(removed, { name: 'SaaS 报价对比', removed: true, defaults: [] })

    // 剥离误带字段名前缀（如「找来源：…」或 `- 怎么核实: …`）且只填前缀等价空值必拒
    const prefixed = await runDef(saveTool, {
      name: '前缀剥离测试',
      source: '找来源：仅认官网公告',
      verify: '- 怎么核实: 怎么核实：复算官方表',
      report: '报告怎么写: 决策摘要',
      limit: '不承诺：不做预测',
    }, dir, 'lead-prefix', { agentPreset: 'lead' })
    assert.deepEqual(prefixed, { name: '前缀剥离测试', action: 'created', isDefault: false, defaults: [] })
    const savedPrefixed = foldLibrary(readFileSync(join(dir, 'method-library.md'), 'utf8')).find(entry => entry.name === '前缀剥离测试')
    assert.deepEqual(savedPrefixed?.sections, {
      source: '仅认官网公告',
      verify: '复算官方表',
      report: '决策摘要',
      limit: '不做预测',
    })
    await assert.rejects(
      async () => await runDef(saveTool, {
        name: '空前缀测试',
        source: '找来源：   ',
        verify: '复算',
        report: '摘要',
        limit: '边界',
      }, dir, 'lead-empty-prefix', { agentPreset: 'lead' }),
      /\[ML_INCOMPLETE_SECTIONS\]/,
    )

    await assert.rejects(
      async () => await runDef(removeTool, { name: '不存在方法' }, dir, 'lead-rm-miss', { agentPreset: 'lead' }),
      /\[ML_NOT_FOUND\]/,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-13：BUG-780——buildLeadEntry provenance 未剥 \\p{Cf} 致回读与 fold 错配、
// mutateMethodLibrary 校验在锁外且失败不回滚、default provenance 曾用 UTC 切片；
// 红配方：去掉 stripFormatChars(provenance) 或去掉 mutateMethodLibrary 的锁内 verify 回滚 → 本用例红。
test('BUG-780 lead_method_library_save & mutateMethodLibrary：provenance 剥 Cf、锁内 verify 失败全量回滚、local date 口径', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-bug780-'))
  try {
    const defs = await toolDefs({ mode: 'lead' })
    const saveTool = defs.get('lead_method_library_save')
    assert.ok(saveTool !== undefined)

    // 1) provenance 含 Unicode Cf（零宽空格/BOM/软连字符）：剥离后写盘并回读通过
    const saved = await runDef(saveTool, {
      name: '格式字符测试',
      source: '官网文档',
      verify: '双源交叉',
      report: '首屏摘要',
      limit: '不做预测',
      provenance: '2026\u200B-12-13，\uFEFF源自\u00AD 对话',
    }, dir, 'lead-cf', { agentPreset: 'lead' })
    assert.deepEqual(saved, { name: '格式字符测试', action: 'created', isDefault: false, defaults: [] })
    const entriesAfterCf = foldLibrary(readFileSync(join(dir, 'method-library.md'), 'utf8'))
    assert.equal(entriesAfterCf.find(entry => entry.name === '格式字符测试')?.provenance, '2026-12-13，源自 对话')

    // 2) verify 抛错时已有文件在锁内回滚到修改前内容（不留脏盘）
    const snapshotBefore = readFileSync(join(dir, 'method-library.md'), 'utf8')
    assert.throws(
      () => mutateMethodLibrary(
        dir,
        text => ({ text: `${text}\n## 脏条目（2026-12-13，用户）\n- 找来源: bad\n`, value: 'dirty' }),
        {
          verify: () => { throw new Error('[ML_READBACK_MISMATCH] simulated verify failure') },
        },
      ),
      /ML_READBACK_MISMATCH/,
    )
    assert.equal(readFileSync(join(dir, 'method-library.md'), 'utf8'), snapshotBefore, '已有文件在 verify 失败后必须回滚到 before')

    // 3) verify 抛错时原本不存在的 method-library.md 必须被删回 absent
    const freshDir = join(dir, 'fresh-workspace')
    assert.throws(
      () => mutateMethodLibrary(
        freshDir,
        () => ({ text: '# 团队研究方法库\n\n## 孤儿条目\n- 找来源: a\n', value: 'orphan' }),
        {
          verify: () => { throw new Error('[ML_READBACK_MISMATCH] simulated new-file verify failure') },
        },
      ),
      /ML_READBACK_MISMATCH/,
    )
    assert.equal(existsSync(join(freshDir, 'method-library.md')), false, '原本无库时 verify 失败必须清除新建文件，回到 absent')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-13：BUG-787——method-library 工具的 presentCall 兜底标题曾硬编码中文；
// 红配方：把 presentUpsertCall/presentSetDefaultCall/presentRemoveCall 改回中文 → 本用例红。
test('BUG-787 presentCall 兜底标题为英文（无硬编码中文）', async () => {
  const sampleArgsByTool: Readonly<Record<string, readonly Record<string, unknown>[]>> = {
    method_library_upsert: [{
      entry: '## Demo\n- 找来源: a\n- 怎么核实: b\n- 报告怎么写: c\n- 不承诺: d\n',
      operationId: 'op-1',
      operationHash: 'hash-1',
      defaultAction: 'preserve',
    }],
    method_library_set_default: [
      { action: 'set', operationId: 'op-2', name: 'Demo' },
      { action: 'clear', operationId: 'op-3' },
    ],
    method_library_remove: [{ name: 'Demo', operationId: 'op-4' }],
    lead_method_library_save: [{
      name: 'Demo',
      source: 's',
      verify: 'v',
      report: 'r',
      limit: 'l',
    }],
    lead_method_library_set_default: [
      { action: 'set', name: 'Demo' },
      { action: 'clear' },
    ],
    lead_method_library_remove: [{ name: 'Demo' }],
  }
  for (const mode of ['method-editor', 'lead'] as const) {
    const defs = await toolDefs({ mode })
    for (const [toolName, def] of defs) {
      assert.ok(def.presentCall !== undefined, `${toolName} 缺 presentCall`)
      const cases = sampleArgsByTool[toolName]
      assert.ok(cases !== undefined && cases.length > 0, `测试缺少工具样本参数: ${toolName}`)
      for (const sampleArgs of cases) {
        const res = def.presentCall(sampleArgs)
        assert.ok(res !== undefined && typeof res.title === 'string' && res.title.trim().length > 0, `${toolName} presentCall 返回空`)
        assert.doesNotMatch(res.title, /[\u4e00-\u9fff]/, `${toolName} presentCall 兜底标题不得硬编码中文：${res.title}`)
      }
    }
  }
})

// 负例留证 2026-12-13：BUG-801——requireAuthorizedSession 只读 header.agentPreset，不认运行期
// agentPresets.presetForSession；切到 lead 后 lead 工具仍拒，切离 method-editor 后仍越权。
// 红配方：恢复只读 header → 下方 allow/deny 两组断言红。
test('BUG-801：运行期 presetForSession 覆盖 header 授权，切离后立即失效', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-preset-runtime-'))
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY, 'utf8')
    const allowed = await toolDefs({ mode: 'lead' }, { presetForSession: () => 'lead' })
    const saveTool = allowed.get('lead_method_library_save')
    assert.ok(saveTool !== undefined)
    const value = await runDef(saveTool, {
      name: '运行期切 lead',
      source: '官方页',
      verify: '双源',
      report: '对比表',
      limit: '不外推',
    }, dir, 'c-runtime-lead', { agentPreset: 'scout' })
    assert.equal((value as { name?: string }).name, '运行期切 lead', '运行期 preset=lead 必须放行，即使 header 是 scout')

    const denied = await toolDefs({ mode: 'lead' }, { presetForSession: () => 'scout' })
    const deniedTool = denied.get('lead_method_library_save')
    assert.ok(deniedTool !== undefined)
    await assert.rejects(
      async () => await runDef(deniedTool, {
        name: '运行期切走',
        source: '官方页',
        verify: '双源',
        report: '对比表',
        limit: '不外推',
      }, dir, 'c-runtime-scout', { agentPreset: 'lead' }),
      /\[ML_UNAUTHORIZED_PRESET\]/,
      '运行期已切离 lead 时必须拒绝，即使 header 仍是 lead',
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('V7 M13：lead_method_library_save 支持 6 字段 Meta 写入（summary / whenToUse）并落盘回读验证', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-6field-save-'))
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY, 'utf8')
    const defs = await toolDefs({ mode: 'lead' }, { presetForSession: () => 'lead' })
    const saveTool = defs.get('lead_method_library_save')
    assert.ok(saveTool !== undefined)
    await runDef(saveTool, {
      name: '定价对比六字段',
      summary: '横向拆解云厂商公开报价与附加费',
      whenToUse: '适用 2+ 供应商选型对比；跳过单公司财务审计',
      source: '官网价目表与 SLA 公告',
      verify: '币种、计费单位对齐后复算',
      report: '对比矩阵 + 适用边界',
      limit: '不做价格走势预测',
    }, dir, 'c-six-field', { agentPreset: 'lead' })
    const folded = foldLibrary(readFileSync(join(dir, 'method-library.md'), 'utf8'))
    const saved = folded.find(item => item.name === '定价对比六字段')
    assert.ok(saved !== undefined)
    assert.equal(saved.meta?.summary, '横向拆解云厂商公开报价与附加费')
    assert.equal(saved.meta?.whenToUse, '适用 2+ 供应商选型对比；跳过单公司财务审计')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23：BUG-1111 — requireAuthorizedSession 必须优先调用 agentPresets.composedPreset(agent.ctx)，与守卫/装配同源。
test('BUG-1111 method-library-tool：composedPreset 返回非授权角色时拒绝越权调用', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ml-1111-'))
  try {
    writeFileSync(join(dir, 'method-library.md'), LIBRARY, 'utf8')
    const execCtx = await ensureExecCtx()
    const handle = await execCtx.agents.create({
      sessionId: SessionId('ml-def-c-1111'),
      meta: { cwd: dir, agentPreset: 'lead' },
    })
    const denied = await toolDefs({ mode: 'lead' }, {
      composedPreset: (c: unknown) => (c === handle.agent.ctx ? 'critic' : undefined),
      presetForSession: () => 'lead',
    })
    const saveTool = denied.get('lead_method_library_save')
    assert.ok(saveTool !== undefined)
    const res = await executeDefinitionFixture(execCtx, saveTool, {
      callId: ToolCallId('c-1111'),
      name: saveTool.name,
      arguments: {
        name: '越权保存',
        source: '官方页',
        verify: '双源',
        report: '对比表',
        limit: '不外推',
      },
      agent: handle.agent,
      signal: new AbortController().signal,
    })
    assert.equal(res.isError, true, 'BUG-1111：composedPreset=critic 时即使 presetForSession=lead 也必须拒绝')
    assert.match(res.error.message, /ML_UNAUTHORIZED_PRESET/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
