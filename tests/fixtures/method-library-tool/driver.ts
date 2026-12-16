import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { installFailLoud, loadEnv, resolveConfigPath } from '@deepseek-ai/dsh-app-boot'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-api-session-controller/types'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import { estimateMessage, estimateToolsTokens } from '@deepseek-ai/dsh-token-meter/estimate'
import { firstTurnInputEstimate, firstTurnRequestJson, resetCapture } from './method-library-mock-llm.ts'
import { bootProductionProfile } from '../../../vendor/dsh/packages/test-support/loader-smoke/tests/fixtures/production-profile.ts'
import { methodLibraryCommandText } from '../../../packages/deep-research-pack/src/lib/method-library/method-library-operation.ts'

const NAME = 'method-library-tool-loader-smoke'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const [rawPatchPath] = process.argv.slice(2)
if (rawPatchPath === undefined) throw new Error(`${NAME}: expected test patch path`)
const patchPath = resolveConfigPath(rawPatchPath, undefined)
const LIBRARY_PATH = join(process.cwd(), 'method-library.md')
const initialLibrary = [
  '## Original（2026-10-28，对话）〔默认偏好〕',
  '- 找来源: original-source',
  '- 怎么核实: original-verify',
  '- 报告怎么写: original-report',
  '- 不承诺: original-limit',
  '',
  '## Retained',
  '- 找来源: retained-source',
  '- 怎么核实: retained-verify',
  '- 报告怎么写: retained-report',
  '- 不承诺: retained-limit',
  '',
].join('\n')

type Action = 'save' | 'save-and-set-default' | 'set-default' | 'clear-default' | 'remove'

let checkCount = 0

function assert(condition: unknown, message: string): asserts condition {
  checkCount += 1
  if (!condition) throw new Error(`${NAME}: ${message}`)
}

function readLibrary(): string {
  return readFileSync(LIBRARY_PATH, 'utf8')
}

async function runAgent(ctx: Context, input: {
  readonly action: Action
  readonly name?: string
  readonly entry?: string
  readonly ownerRpc: boolean
  readonly mutateEntry?: boolean
}): Promise<readonly SessionEvent[]> {
  const { agent, dispose } = await ctx.agents.create({
    sessionId: brandString<SessionId>(`method-library-smoke-${randomUUID()}`),
    meta: { cwd: process.cwd(), agentPreset: 'method-editor' },
    agentOptions: { provider: 'method-library-test', model: 'method-library-test' },
    setup: async (agentCtx) => { await ctx.agentPresets.mount(agentCtx, 'method-editor') },
  })
  const events: SessionEvent[] = []
  const stop = ctx.on('session/event', (session, event) => {
    if (session === agent.session) events.push(event)
  })
  const operationId = randomUUID()
  const payloadHash = input.entry === undefined ? undefined : await hash(input.entry)
  const command = {
    operationId,
    action: input.action,
    ...(input.name === undefined ? {} : { name: input.name }),
    ...(payloadHash === undefined ? {} : { payloadHash }),
  }
  const prompt = [
    methodLibraryCommandText(command),
    input.entry === undefined ? `执行操作 ${input.action} ${input.name ?? ''}`
      : `保存 entry，operationHash=${payloadHash}，defaultAction=${input.action === 'save-and-set-default' ? 'set' : 'preserve'}。\n\`\`\`method-draft\n${input.entry}\n\`\`\``,
    ...(input.mutateEntry === true ? ['【smoke-case】mutate-entry'] : []),
  ].join('\n')
  const requestId = brandString<'session-request-id'>(`request-${randomUUID()}`)
  const message = createUserMessage({
    content: [{ type: 'text', text: prompt }],
    source: input.ownerRpc ? { kind: 'user', rpcId: requestId } : { kind: 'user' },
  })
  try {
    agent.followup(message)
    await agent.whenIdle()
    await ctx.sessions.flush(agent.session)
    assertAllCalledToolsAreInHeader(events, 'method-editor runAgent')
    return events
  } finally {
    stop()
    await dispose()
  }
}

interface RolePricing {
  readonly role: string
  readonly messageTokens: number
  readonly toolTokens: number
  readonly total: number
  readonly toolNames: readonly string[]
  readonly requestJson: string
}

/** 价格一个 preset 的真实组装首请求（吸收 model-experience.e2e 的唯一断言）。 */
async function priceRole(ctx: Context, role: string): Promise<RolePricing> {
  resetCapture()
  const { agent, dispose } = await ctx.agents.create({
    sessionId: brandString<SessionId>(`model-experience-${role}-${randomUUID()}`),
    meta: { cwd: process.cwd(), agentPreset: role },
    agentOptions: { provider: 'method-library-test', model: 'method-library-test' },
    setup: async (agentCtx) => { await ctx.agentPresets.mount(agentCtx, role) },
  })
  const events: SessionEvent[] = []
  const stop = ctx.on('session/event', (session, event) => {
    if (session === agent.session) events.push(event)
  })
  const message = createUserMessage({
    content: [{ type: 'text', text: `【model-experience-pricing】探针首请求计价（preset=${role}）。` }],
    source: { kind: 'user' },
  })
  try {
    agent.followup(message)
    await agent.whenIdle()
    await ctx.sessions.flush(agent.session)
  } finally {
    stop()
    await dispose()
  }
  const captured = firstTurnInputEstimate()
  assert(captured !== null, `mock LLM did not capture the first ${role} request`)
  const requestJson = firstTurnRequestJson()
  assert(requestJson !== null, `mock LLM did not capture the first ${role} request messages`)
  const header = events.find((event) => event.type === 'request/header')
  const tools = header?.type === 'request/header' ? header.data.header.tools ?? [] : []
  const headerToolTokens = estimateToolsTokens({ tools })
  assert(headerToolTokens === captured.toolTokens, `${role}: captured tool tokens disagree with request/header tools`)
  return {
    role,
    messageTokens: captured.messageTokens,
    toolTokens: captured.toolTokens,
    total: captured.messageTokens + captured.toolTokens,
    toolNames: tools.map((tool) => tool.name),
    requestJson,
  }
}

async function hash(text: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function eventToolText(event: SessionEvent): string {
  if (event.type !== 'tool/result') return ''
  return event.data.message.content.filter((part) => part.type === 'text').map((part) => part.text).join('\n')
}

/** 夹具内断言（BUG-847 类守卫）：mock 发出的每个工具名必须出现在组装请求的 tools 头里。
 *  0.3.0 删/改了模型工具面（如 working_directory）；夹具仍按旧名驱动 = AgentLoop unknown-tool
 *  假红。这条断言让「已删/改名工具名残留在驱动面」在运行时必红，且红因直指残留清单。 */
function assertAllCalledToolsAreInHeader(events: readonly SessionEvent[], label: string): void {
  const headerToolNames = new Set(
    events.filter((event) => event.type === 'request/header')
      .flatMap((event) => (event.data.header.tools ?? []).map((tool) => tool.name)),
  )
  const calledNames = [...new Set(events.filter((event) => event.type === 'tool/call').map((event) => event.data.name))]
  const unknown = calledNames.filter((name) => !headerToolNames.has(name))
  assert(unknown.length === 0, `${label}: mock emitted tool names absent from the assembled request header (0.3.0 removed/renamed tool residue): ${unknown.join(', ')}`)
}

async function runLeadSequence(ctx: Context): Promise<void> {
  mkdirSync(join(process.cwd(), 'drt_demo'), { recursive: true })
  const { agent, dispose } = await ctx.agents.create({
    sessionId: brandString<SessionId>(`lead-library-smoke-${randomUUID()}`),
    meta: { cwd: process.cwd(), agentPreset: 'lead' },
    agentOptions: { provider: 'method-library-test', model: 'method-library-test' },
    setup: async (agentCtx) => { await ctx.agentPresets.mount(agentCtx, 'lead') },
  })
  const events: SessionEvent[] = []
  const stop = ctx.on('session/event', (session, event) => {
    if (session === agent.session) events.push(event)
  })
  const sendLeadStep = async (step: string): Promise<readonly SessionEvent[]> => {
    const startIdx = events.length
    const message = createUserMessage({
      content: [{ type: 'text', text: `【lead-smoke:${step}】` }],
      source: { kind: 'user', rpcId: brandString<'session-request-id'>(`lead-req-${randomUUID()}`) },
    })
    agent.followup(message)
    await agent.whenIdle()
    await ctx.sessions.flush(agent.session)
    return events.slice(startIdx)
  }
  try {
    const savedEvents = await sendLeadStep('save')
    const leadHeader = savedEvents.find((event) => event.type === 'request/header')
    const leadTools = leadHeader?.type === 'request/header' ? (leadHeader.data.header.tools ?? []).map((t) => t.name) : []
    assert(leadTools.includes('lead_method_library_save') && leadTools.includes('lead_method_library_set_default') && leadTools.includes('lead_method_library_remove'), 'Lead request omitted lead_method_library_* tools')
    assert(!leadTools.includes('method_library_upsert') && !leadTools.includes('method_library_set_default') && !leadTools.includes('method_library_remove'), 'Lead request leaked Method Editor tools')
    assert(savedEvents.some((event) => event.type === 'tool/result' && !event.data.message.isError), 'lead_method_library_save failed in real AgentLoop')
    let persisted = readLibrary()
    assert(persisted.includes('## SaaS 报价对比（2026-12-13，源自 对话）〔默认偏好〕'), `lead save did not strip 〔默认偏好〕 cleanly or set unique default: ${persisted}`)

    const bareEvents = await sendLeadStep('bare-write')
    assert(bareEvents.some((event) => event.type === 'tool/result' && event.data.message.isError && eventToolText(event).includes('[guard:method-library-tool-only]')), 'Lead bare write on workspace root method-library.md was not blocked by R1 guard in AgentLoop')
    assert(readLibrary() === persisted, 'blocked bare write altered root method-library.md')

    // 0.3.0 删除了模型可用的 working_directory 工具（vendor tool-fs 零命中）：目录变更只由 Host
    // 操作走 WorkingDirectoryService.set（commit = workspace-root/change 事件）。cd 进 bundle 改为
    // Host 侧移动——R1 的 cwd 绕过回归（../method-library.md 必须被拦）在 0.3.0 语义下继续成立。
    const moved = await ctx.workingDirectory.set(agent, join(process.cwd(), 'drt_demo'))
    assert(moved.endsWith('drt_demo'), `Host move into drt_demo failed (got ${moved})`)

    const bypassEvents = await sendLeadStep('write-parent-ml')
    assert(bypassEvents.some((event) => event.type === 'tool/result' && event.data.message.isError && eventToolText(event).includes('[guard:method-library-tool-only]')), 'Lead ../method-library.md write after cd=drt_demo bypassed R1 guard')
    assert(readLibrary() === persisted, 'blocked ../method-library.md altered root method-library.md')

    const bundleWriteEvents = await sendLeadStep('write-local-ml')
    assert(bundleWriteEvents.some((event) => event.type === 'tool/result' && !event.data.message.isError), 'Lead write to drt_demo/method-library.md after cd=drt_demo was falsely blocked')
    assert(existsSync(join(process.cwd(), 'drt_demo', 'method-library.md')), 'bundle-local method-library.md was not written to drt_demo/')

    await sendLeadStep('set-default')
    persisted = readLibrary()
    assert(persisted.includes('## Retained') && persisted.includes('〔默认偏好〕') && !persisted.includes('## SaaS 报价对比（2026-12-13，源自 对话）〔默认偏好〕'), `lead_method_library_set_default set failed: ${persisted}`)

    await sendLeadStep('clear-default')
    assert(!readLibrary().includes('〔默认偏好〕'), 'lead_method_library_set_default clear left a marker')

    await sendLeadStep('remove')
    persisted = readLibrary()
    assert(!persisted.includes('## SaaS 报价对比') && persisted.includes('## Retained') && persisted.includes('## New Method'), `lead_method_library_remove failed or altered unrelated entries: ${persisted}`)
    assertAllCalledToolsAreInHeader(events, 'lead sequence')
  } finally {
    stop()
    await dispose()
  }
}

async function main(): Promise<void> {
  const uninstallFailLoud = installFailLoud(NAME)
  let ctx: Context | undefined
  try {
    loadEnv(NAME)
    writeFileSync(LIBRARY_PATH, initialLibrary, 'utf8')
    const roleIds = readdirSync(join(PACK, 'presets'))
      .filter((file) => file.endsWith('.patch.yml'))
      .map((file) => file.replace(/\.patch\.yml$/, ''))
      .sort()
    const workerIds = readdirSync(join(PACK, 'workers'))
      .filter((file) => file.endsWith('.patch.yml'))
      .map((file) => file.replace(/\.patch\.yml$/, ''))
      .sort()
    const presetPatch = (role: string) => join(PACK, 'presets', `${role}.patch.yml`)
    const workerPatch = (name: string) => join(PACK, 'workers', `${name}.patch.yml`)
    ctx = await bootProductionProfile({
      binName: NAME,
      profile: 'headless',
      overlayPaths: [patchPath, ...roleIds.map(presetPatch), ...workerIds.map(workerPatch)],
    })
    const entry = [
      '## New Method（2026-10-29，对话）',
      '- 找来源: new-source',
      '- 怎么核实: new-verify',
      '- 报告怎么写: new-report',
      '- 不承诺: new-limit',
    ].join('\n')

    const saved = await runAgent(ctx, { action: 'save-and-set-default', name: 'New Method', entry, ownerRpc: true })
    let persisted = readLibrary()
    assert(persisted.includes('## New Method（2026-10-29，对话）〔默认偏好〕'), 'save-and-set-default did not persist the new unique default')
    assert(!persisted.includes('## Original（2026-10-28，对话）〔默认偏好〕'), 'save-and-set-default left the old default marker')
    assert(persisted.includes('## Retained'), 'save-and-set-default changed an unrelated entry')
    assert(saved.some((event) => event.type === 'tool/result' && event.data.meta !== undefined && !event.data.message.isError), 'successful Host tool result omitted structured presentation metadata')
    const requestHeader = saved.find((event) => event.type === 'request/header')
    const modelTools = requestHeader?.type === 'request/header' ? requestHeader.data.header.tools ?? [] : []
    const upsertSchema = modelTools.find((tool) => tool.name === 'method_library_upsert')
    assert(modelTools.some((tool) => tool.name === 'method_library_set_default'), 'Method Editor request omitted the explicit default tool')
    assert(modelTools.some((tool) => tool.name === 'method_library_remove'), 'Method Editor request omitted the remove tool')
    assert(upsertSchema !== undefined && JSON.stringify(upsertSchema.parameters).includes('operationHash'), 'Method Editor request omitted payload-binding schema')
    const operationMarker = saved.find((event) => event.type === 'user/message' && event.data.content.some((part) => part.type === 'text' && part.text.startsWith('【方法库操作】')))
    assert(operationMarker?.type === 'user/message' && 'rpcId' in operationMarker.data.source, 'model-visible operation request omitted its durable owner request id')
    assert(saved.some((event) => event.type === 'user/message' && JSON.stringify(event.data.source).includes('rpcId')), 'owning operation request was not durable in Session history')
    const currentToolTokens = estimateToolsTokens({ tools: modelTools })
    const originalTools = modelTools.filter((tool) => !['method_library_upsert', 'method_library_set_default', 'method_library_remove'].includes(tool.name))
    const previousMethodTools = [
      {
        name: 'method_library_upsert',
        description: '把一条研究方法条目写入当前工作区的 method-library.md（同名覆盖；新建或更新）。只在方法库页的保存动作里调用。entry 必须是完整库条目 Markdown：`## 名称（日期，来源）` + 四行（- 找来源: / - 怎么核实: / - 报告怎么写: / - 不承诺:）；四行都必须有内容。',
        parameters: { entry: { type: 'string', required: true, description: '完整库条目 Markdown（标题 + 四行）' } },
      },
      {
        name: 'method_library_remove',
        description: '从当前工作区的 method-library.md 删除一条同名方法条目。只在方法库页的删除动作里调用；删除后如实回复「已删除：<名称>」。',
        parameters: { name: { type: 'string', required: true, description: '要删除的条目名' } },
      },
    ]
    const previousToolTokens = estimateToolsTokens({ tools: [...originalTools, ...previousMethodTools] })
    const firstTurn = firstTurnInputEstimate()
    assert(firstTurn !== null, 'mock LLM did not capture its first Method Editor request')
    const currentFirstTurnTokens = firstTurn.messageTokens + firstTurn.toolTokens
    const previousSchemaFirstTurnTokens = firstTurn.messageTokens + previousToolTokens

    const beforeRejected = persisted
    const rejectedHash = await runAgent(ctx, {
      action: 'save', name: 'Tampered', entry: entry.replace('New Method', 'Tampered'), ownerRpc: true, mutateEntry: true,
    })
    persisted = readLibrary()
    assert(persisted === beforeRejected, 'Host tool wrote an entry whose content digest did not match its command')
    assert(rejectedHash.some((event) => event.type === 'tool/result' && event.data.message.isError === true), 'Host did not reject a changed entry payload')

    const rejectedOwner = await runAgent(ctx, { action: 'remove', name: 'Retained', ownerRpc: false })
    assert(readLibrary().includes('## Retained'), 'a message without the owning Remote request id authorized a write')
    assert(rejectedOwner.some((event) => event.type === 'tool/result' && event.data.message.isError === true), 'Host did not reject a command without an owner request id')

    const changedDefault = await runAgent(ctx, { action: 'set-default', name: 'Original', ownerRpc: true })
    persisted = readLibrary()
    assert(persisted.includes('## Original（2026-10-28，对话）〔默认偏好〕'), 'standalone set-default did not mark its unique target')
    assert(!persisted.includes('## New Method（2026-10-29，对话）〔默认偏好〕'), 'standalone set-default left multiple markers')
    assert(changedDefault.some((event) => event.type === 'tool/result' && event.data.meta !== undefined && !event.data.message.isError), 'set-default omitted structured metadata')

    await runAgent(ctx, { action: 'remove', name: 'Original', ownerRpc: true })
    persisted = readLibrary()
    assert(!persisted.includes('## Original'), 'remove left its target in the library')
    assert(!persisted.includes('〔默认偏好〕'), 'removing the default promoted another entry')
    assert(persisted.includes('## Retained') && persisted.includes('## New Method'), 'remove deleted an unrelated entry')

    const defaultedAgain = await runAgent(ctx, { action: 'set-default', name: 'New Method', ownerRpc: true })
    assert(defaultedAgain.some((event) => event.type === 'tool/result' && event.data.meta !== undefined && !event.data.message.isError), 'set-default did not return metadata after removal')
    await runAgent(ctx, { action: 'clear-default', ownerRpc: true })
    persisted = readLibrary()
    assert(!persisted.includes('〔默认偏好〕'), 'clear-default left a marker')

    const editorChecks = checkCount
    await runLeadSequence(ctx)
    const leadChecks = checkCount - editorChecks

    // 吸收原 model-experience.e2e：对全部 preset 逐角色捕获真实组装首请求并计价。
    const allRoles: RolePricing[] = []
    for (const id of roleIds) {
      allRoles.push(await priceRole(ctx, id))
    }
    for (const pricing of allRoles) {
      assert(pricing.total > 0, `${pricing.role}: first-request estimate must be positive`)
      assert(pricing.toolNames.length > 0, `${pricing.role}: role request carried no tools`)
    }
    const manual = readFileSync(join(PACK, 'content/manual.md'), 'utf8')
    const manualTokens = estimateMessage({ role: 'user', content: [{ type: 'text', text: manual }] })
    assert(manualTokens > 0, 'manual.md token estimate must be positive')
    const manualMarker = manual.split('\n')[0]
    for (const pricing of allRoles) {
      if (pricing.role === 'method-editor') {
        assert(!pricing.requestJson.includes(manualMarker), `${pricing.role} first request must not inject the 17 KB research manual`)
      } else {
        assert(pricing.requestJson.includes(manualMarker), `${pricing.role} first request did not actually inject the research manual (D40)`)
      }
    }
    const leadPricing = allRoles.find((pricing) => pricing.role === 'lead')
    assert(leadPricing !== undefined, 'lead role missing from presets/')

    process.stdout.write(`${JSON.stringify({
      type: 'method-library-tool.e2e',
      checks: checkCount,
      editorChecks,
      leadChecks,
      methodToolSchemaTokenEstimate: { before: previousToolTokens, after: currentToolTokens, delta: currentToolTokens - previousToolTokens },
      firstTurnInputTokenEstimate: { before: previousSchemaFirstTurnTokens, after: currentFirstTurnTokens, messageTokens: firstTurn.messageTokens, delta: currentFirstTurnTokens - previousSchemaFirstTurnTokens },
      modelExperience: {
        roles: allRoles.map(({ requestJson: _omit, ...summary }) => summary),
        manualTokens,
        manualShareOfLeadMessages: Number((manualTokens / leadPricing.messageTokens).toFixed(3)),
      },
      finalLibrary: readLibrary(),
    })}\n`)
  } finally {
    await ctx?.fiber.dispose()
    uninstallFailLoud()
  }
}

await main()
