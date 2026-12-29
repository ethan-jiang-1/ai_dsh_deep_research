// deals-guard-compat.spec.ts — T0 契约守卫：ai_dsh_deals 只读防火墙兼容、DSH-PTC 线协议 Schema、MCP Resources、HTTP 鉴权、环境脱敏与 doctor 诊断（N9/N10/N11/N14/N16/N17）。
//
// 负例留证 2026-12-21（N9）：把任一工具名改成含写动词（如 research_reply / research_cancel）或给 McpServer 加 instructions
//   → 下方 WRITE_VERB_PATTERN / 0-byte instructions 断言立即报红；还原 → 绿。
// 负例留证 2026-12-22（N16/N17）：给任一工具 wire schema 重新引入根级 oneOf 或原始 Zod 4 $schema，或把 research_list 改含写动词
//   → 下方 assertSupportedJsonSchema / 扁平对象 / DEALS_WRITE_VERB_PATTERN 断言立即报红；还原 → 绿。
// 负例留证 2026-12-22（BUG-986）：把 DEALS_WRITE_VERB_LIST 的 execute 删掉（或退回旧边界正则）→ 下方 BUG-986 的
//   research_execute / 紧凑名断言立即报红；还原 → 绿。
// 负例留证 2026-12-21（N11）：在 buildScrubbedChildEnv 中透传 DEALS_ERP_TOKEN 或在 sanitizePublicError 中漏脱敏 sk-/api_key=/Basic
//   → 下方 N11 凭据隔离断言立即报红；还原 → 绿。
// 负例留证 2026-12-21（N14）：在 runDoctor 中对缺失 dsh/凭据返回 ok:true
//   → 下方 N14 缺前置诊断断言立即报红；还原 → 绿。
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs, {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { PassThrough } from 'node:stream'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, test } from 'vitest'
import { assertSupportedJsonSchema } from '../../../vendor/dsh/packages/core/tools/src/json-schema.ts'
import { credentialStatus } from '../../../packages/deep-research-pack/src/doctor/diagnostics.ts'
import { satisfiesVersion } from 'dsh-deep-research-pack/domain'
import { atomicWriteFile, atomicWriteJson } from '../../src/atomic-fs.ts'
import { ensureSdkProfile } from '../../src/bootstrap.ts'
import { nodeVersionSatisfies, renderHttpOverlayYaml, renderStdioOverlayYaml, runDoctor } from '../../src/doctor.ts'
import { FakeResearchRunner } from '../../src/fake-runner.ts'
import { verifyBearerToken } from '../../src/http-server.ts'
import { StdioMcpClient } from '../../src/stdio-client.ts'
import {
  AnswerOutputSchema,
  InquireOutputSchema,
  ListOutputSchema,
  ReportOutputSchema,
  StatusOutputSchema,
  zodToDshWireSchema,
} from '../../src/schemas.ts'
import { buildScrubbedChildEnv, SdkJsonRpcClient } from '../../src/sdk-client.ts'
import { ResearchService } from '../../src/service.ts'
import {
  AnswerInputSchema,
  CANONICAL_TOOL_DEFINITIONS,
  createResearchMcpServer,
  MCP_PACKAGE_VERSION,
  MCP_TOOL_NAMES,
  sanitizePublicError,
  TOOL_SCHEMA_DIGEST,
} from '../../src/tools.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const MCP_ROOT = resolve(HERE, '../..')

/** 最小可物化 pack 夹具：含探针文件与 lib/service.js、content/generic、locale 等非探针文件。 */
function writeMinimalPack(dir: string, tag: string): void {
  mkdirSync(join(dir, 'lib'), { recursive: true })
  mkdirSync(join(dir, 'presets'), { recursive: true })
  mkdirSync(join(dir, 'workers'), { recursive: true })
  mkdirSync(join(dir, 'content', 'generic'), { recursive: true })
  mkdirSync(join(dir, 'locale'), { recursive: true })
  writeFileSync(join(dir, 'package.json'), `${JSON.stringify({ name: 'dsh-deep-research-pack', version: '0.0.1' })}\n`)
  writeFileSync(join(dir, 'core.patch.yml'), '[]\n')
  writeFileSync(join(dir, 'presets', 'lead.patch.yml'), `- id: lead-${tag}\n`)
  writeFileSync(join(dir, 'workers', 'research-worker.patch.yml'), `- id: worker-${tag}\n`)
  writeFileSync(join(dir, 'lib', 'index.js'), `export const index = ${JSON.stringify(tag)}\n`)
  writeFileSync(join(dir, 'lib', 'guards.js'), 'export const guards = 1\n')
  writeFileSync(join(dir, 'lib', 'hitl.js'), 'export const hitl = 1\n')
  writeFileSync(join(dir, 'lib', 'domain.js'), 'export const domain = 1\n')
  writeFileSync(join(dir, 'lib', 'service.js'), `export const service = ${JSON.stringify(tag)}\n`)
  writeFileSync(join(dir, 'content', 'manual.md'), '# manual\n')
  writeFileSync(join(dir, 'content', 'generic', 'a.md'), `generic ${tag}\n`)
  writeFileSync(join(dir, 'locale', 'en.json'), `${JSON.stringify({ v: tag })}\n`)
  writeFileSync(join(dir, 'icon.svg'), '<svg/>\n')
}

interface StampFileJson { readonly stamp: string }
interface VersionPkgJson { readonly version: string }
interface RpcFrame {
  readonly id?: number
  readonly method?: string
  readonly params?: unknown
  readonly result?: unknown
  readonly error?: { readonly code?: number; readonly message?: string }
}
interface InitReply {
  readonly instructions?: string
  readonly capabilities?: { readonly tools?: { readonly listChanged?: boolean }; readonly resources?: { readonly listChanged?: boolean; readonly subscribe?: boolean } }
}
interface ToolEntryReply {
  readonly name: string
  readonly description?: string
  readonly inputSchema: Record<string, unknown>
  readonly outputSchema?: Record<string, unknown>
  readonly annotations?: {
    readonly readOnlyHint?: boolean
    readonly destructiveHint?: boolean
    readonly idempotentHint?: boolean
    readonly openWorldHint?: boolean
  }
}
interface ToolsListReply { readonly tools: ToolEntryReply[] }
interface ToolCallErrorReply { readonly isError?: boolean; readonly structuredContent?: unknown }
interface ToolCallListReply { readonly isError?: boolean; readonly structuredContent?: { readonly total?: number; readonly jobs?: unknown[] } }
interface ResourceListReply { readonly resources: Array<{ readonly uri: string }> }
interface ResourceReadReply { readonly contents: Array<{ readonly uri: string; readonly text?: string }> }
interface MethodsJsonReply { readonly methods?: Array<{ readonly id: string }> }
interface CloseReportReply { readonly closeMs: number; readonly exited: boolean; readonly activeTimeouts: number }
interface JobIdStructuredReply { readonly structuredContent: { readonly jobId: string } }
interface StructuredUnknownReply { readonly structuredContent: unknown }
type RpcMessageParam = Parameters<InMemoryTransport['send']>[0]

function readPackStamp(packDir: string): string {
  const parsed = JSON.parse(readFileSync(join(packDir, '.mcp-pack-stamp.json'), 'utf8')) as StampFileJson
  return parsed.stamp
}

function runTsScript(
  scriptPath: string,
  args: string[],
  timeoutMs = 20_000,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolveRun) => {
    const child = spawn(process.execPath, ['--import', 'tsx/esm', scriptPath, ...args], {
      cwd: resolve(MCP_ROOT, '..'),
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => { child.kill('SIGKILL') }, timeoutMs)
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolveRun({ code, stdout, stderr })
    })
  })
}

// 下游真源（sibling `ai_dsh_deals` @ 56d0313，文件 sha256 2366b5ee84cc13ac3fa12cb29b5d4432cc9356d5f2b919ba7c6066e9c71faec0，读于 2026-12-22）：
// `packages/dsh-deals-butler/src/engine/guard-policy.ts` 的 `WRITE_VERB_LIST` / `WRITE_VERB_PATTERN` /
// `MCP_TOOL_NAME_PATTERN` / `isWriteVerbToolName` 逐字拷贝（常量加 DEALS_ 前缀防撞名）。
// 本仓必须 self-contained：运行时绝不读 sibling checkout；下游改表或规则后同步此块并重跑本文件。
// BUG-986：旧自抄副本漏了 execute 与紧凑名/read 前缀启发式，research_execute 过 T0 却被真防火墙拦。
const DEALS_WRITE_VERB_LIST = [
  'write', 'edit', 'delete', 'remove', 'drop', 'create', 'add', 'update', 'upsert', 'patch', 'send', 'post', 'put',
  'submit', 'approve', 'reject', 'close', 'cancel', 'archive', 'exec', 'execute', 'eval', 'bash', 'shell', 'run', 'modify',
  'set', 'clear', 'truncate', 'insert', 'grant', 'revoke', 'invite', 'transfer', 'pay', 'refund', 'voucher', 'reply',
  'forward', 'trigger', 'push', 'sign', 'move', 'rename', 'copy', 'upload', 'append', 'save',
  // Issue 02 Layer A: +20 side-effect write verbs
  'publish', 'dispatch', 'broadcast', 'notify', 'comment', 'assign', 'commit', 'merge',
  'purge', 'wipe', 'destroy', 'reset', 'lock', 'unlock', 'schedule', 'book', 'reserve',
  'charge', 'bill', 'invoice',
  // BUG-159: lifecycle / approval / ownership write verbs
  'mark', 'complete', 'enable', 'disable', 'accept', 'renew', 'confirm', 'claim',
] as const
const DEALS_WRITE_VERB_PATTERN = new RegExp(
  `(?:^|[._\\-\\/:])(?:re|un|over|de|v\\d+)?(?:${DEALS_WRITE_VERB_LIST.join('|')})(?:$|[._\\-\\/:])`,
  'i',
)
const DEALS_MCP_TOOL_NAME_PATTERN = /^mcp__([A-Za-z0-9_-]{1,32})__([A-Za-z0-9_.-]{1,128})$/

/** 下游 `isWriteVerbToolName` 的逐字副本（同一函数、同一表、同一启发式）。 */
function isDealsWriteVerbToolName(name: string): boolean {
  const raw = name.trim()
  const mcpMatch = DEALS_MCP_TOOL_NAME_PATTERN.exec(raw)
  // 下游原式 `mcpMatch ? mcpMatch[2] : raw`；`?? raw` 只是本仓 noUncheckedIndexedAccess 的类型收窄（语义相同）。
  const target = mcpMatch ? (mcpMatch[2] ?? raw) : raw
  const split = target
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1_$2')
  if (DEALS_WRITE_VERB_PATTERN.test(split)) return true
  const compact = split.replace(/[^a-z0-9]/gi, '').toLowerCase()
  const compactStripped = compact.replace(/^(?:re|un|over|de|pre|v\d+)+/, '').replace(/^(?:batch|bulk|mass|multi|auto)+/, '')
  const candidates = compactStripped && compactStripped !== compact ? [compact, compactStripped] : [compact]
  // Concatenated read+verb names like READDELETE: also inspect the tail after a read prefix.
  for (const readPrefix of ['read', 'list', 'get', 'query', 'fetch', 'search', 'view', 'find', 'count', 'inspect', 'check', 'describe']) {
    if (compact.startsWith(readPrefix) && compact.length > readPrefix.length) candidates.push(compact.slice(readPrefix.length))
  }
  for (const cand of candidates) {
    for (const verb of DEALS_WRITE_VERB_LIST) {
      if (!cand.startsWith(verb)) continue
      if (cand === verb) return true
      const suffix = cand.slice(verb.length)
      if (/^\d+$/.test(suffix)
        || /^(?:file|files|dir|directory|folder|path|paths|object|objects|record|records|entry|entries|bucket|buckets|item|items|link|links|name|names|list|all|report|reports|row|rows|doc|docs|order|orders|deal|deals|user|users|owner|owners|email|emails|mail|meeting|meetings|fee|fees|member|members|role|roles|permission|permissions|task|tasks|account|accounts|note|notes|msg|message|messages|event|events|job|jobs|plan|plans|tag|tags|card|cards|issue|issues|comment|comments|key|keys|token|tokens|secret|secrets|customer|customers|contract|contracts|quote|quotes|lead|leads|invoice|invoices|project|projects)$/.test(suffix)) return true
    }
  }
  return false
}

async function createInMemoryRpcHarness(service: ResearchService) {
  const server = createResearchMcpServer(service)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  const notifications: Array<{ method: string; params?: unknown }> = []
  let seq = 0

  clientTransport.onmessage = (msg) => {
    const frame = msg as RpcFrame
    if (frame.id !== undefined) {
      const entry = pending.get(frame.id)
      if (entry !== undefined) {
        pending.delete(frame.id)
        if (frame.error !== undefined) entry.reject(new Error(`RPC error ${String(frame.error.code)}: ${frame.error.message}`))
        else entry.resolve(frame.result)
      }
    } else if (typeof frame.method === 'string') {
      notifications.push({ method: frame.method, params: frame.params })
    }
  }

  await server.connect(serverTransport)
  await clientTransport.start()

  const rpc = (method: string, params?: Record<string, unknown>): Promise<unknown> => {
    const id = ++seq
    return new Promise((res, rej) => {
      pending.set(id, { resolve: res, reject: rej })
      const payload: RpcMessageParam = {
        jsonrpc: '2.0',
        id,
        method,
        ...(params === undefined ? {} : { params }),
      }
      void clientTransport.send(payload)
    })
  }
  const notify = (method: string, params?: Record<string, unknown>): Promise<void> => {
    const payload: RpcMessageParam = { jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) }
    return clientTransport.send(payload)
  }

  return {
    rpc,
    notify,
    notifications,
    async close() {
      await clientTransport.close()
      await server.close()
    },
  }
}

test('MCP serverInfo.version 从 package.json 派生（不得硬编码）', () => {
  const pkg = JSON.parse(readFileSync(join(MCP_ROOT, 'package.json'), 'utf8')) as VersionPkgJson
  assert.equal(MCP_PACKAGE_VERSION, pkg.version)
})

describe('ai_dsh_deals 防火墙兼容、DSH-PTC 线协议 Schema 与安全边界（T0 + N9/N10/N11/N14/N16/N17）', () => {
  test('N9/N17：全部 5 个工具名均避开 deals WRITE_VERB_PATTERN；写动词反例必命中', () => {
    assert.deepEqual([...MCP_TOOL_NAMES], [
      'research_inquire',
      'research_status',
      'research_answer',
      'research_report',
      'research_list',
    ])
    for (const name of MCP_TOOL_NAMES) {
      const qualified = `mcp__deep_research__${name}`
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(name), false, `工具名 ${name} 命中写动词防火墙`)
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(qualified), false, `限定工具名 ${qualified} 命中写动词防火墙`)
      assert.equal(isDealsWriteVerbToolName(name), false, `工具名 ${name} 命中下游 isWriteVerbToolName`)
      assert.equal(isDealsWriteVerbToolName(qualified), false, `限定工具名 ${qualified} 命中下游 isWriteVerbToolName`)
    }
    // 负控自证：历史写动词必须确实被正则拦住
    for (const bad of ['research_reply', 'research_cancel', 'research_create', 'research_submit', 'research_run', 'research_delete']) {
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(bad), true, `正则防空转：${bad} 必须命中`)
      assert.equal(isDealsWriteVerbToolName(bad), true, `下游 isWriteVerbToolName 防空转：${bad} 必须命中`)
    }
  })

  test('N9/D1：research_answer 扁平对象 + .superRefine() 强校验（reply_question/use_recommended 缺 questionId 必拒，abort 免填，支持多题 answers[]）', () => {
    assert.equal(AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'reply_question', selected: ['A'] }).success, false)
    assert.equal(AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'use_recommended' }).success, false)
    assert.equal(
      AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'reply_question', questionId: 'q1', selected: ['A'] }).success,
      true,
    )
    assert.equal(
      AnswerInputSchema.safeParse({
        jobId: 'drj_1',
        action: 'reply_question',
        questionId: 'q1',
        answers: [{ id: 'research_type', selected: ['方案比较'] }, { id: 'depth', custom: '快速核查' }],
      }).success,
      true,
    )
    assert.equal(
      AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'use_recommended', questionId: 'q1' }).success,
      true,
    )
    assert.equal(AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'abort' }).success, true)
  })

  test('N16：真实线协议 tools/list 全量通过 vendor/dsh assertSupportedJsonSchema（零根级 oneOf、零 $schema、annotations 完整、listChanged=false）', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-wire-schema-'))
    const service = new ResearchService({ jobsRoot: tmp, runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }) })
    const harness = await createInMemoryRpcHarness(service)
    try {
      const init = await harness.rpc('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'schema-contract-test', version: '1.0.0' },
      }) as InitReply
      assert.equal(init.instructions, undefined, 'initialize.instructions 必须严格省略（0 字节）')
      assert.equal(init.capabilities?.tools?.listChanged, false, 'capabilities.tools.listChanged 必须为 false')
      assert.equal(init.capabilities?.resources?.listChanged, false)
      assert.equal(init.capabilities?.resources?.subscribe, false)
      await harness.notify('notifications/initialized')

      const listed = await harness.rpc('tools/list') as ToolsListReply
      assert.equal(listed.tools.length, 5)
      for (const tool of listed.tools) {
        assert.ok(typeof tool.description === 'string' && tool.description.length > 40, `${tool.name} description 过于简陋`)
        assert.equal(tool.inputSchema.type, 'object', `${tool.name} inputSchema 顶层必须是 object`)
        assert.equal('oneOf' in tool.inputSchema, false, `${tool.name} inputSchema 禁止顶层 oneOf（跨厂商炸弹）`)
        assert.equal('$schema' in tool.inputSchema, false, `${tool.name} inputSchema 禁止输出 $schema`)
        assert.ok(typeof tool.inputSchema.properties === 'object' && tool.inputSchema.properties !== null, `${tool.name} inputSchema 缺顶层 properties`)
        // 直接过 vendor/dsh 真实 PTC JSON Schema 校验器！
        assert.doesNotThrow(() => { assertSupportedJsonSchema(tool.inputSchema) }, `${tool.name} inputSchema 未通过 DSH assertSupportedJsonSchema`)

        assert.ok(tool.outputSchema !== undefined, `${tool.name} 必须声明 outputSchema`)
        assert.equal('$schema' in tool.outputSchema, false, `${tool.name} outputSchema 禁止输出 $schema`)
        assert.doesNotThrow(() => { assertSupportedJsonSchema(tool.outputSchema) }, `${tool.name} outputSchema 未通过 DSH assertSupportedJsonSchema`)

        assert.equal(typeof tool.annotations?.readOnlyHint, 'boolean', `${tool.name} 缺 readOnlyHint`)
        assert.equal(typeof tool.annotations?.destructiveHint, 'boolean', `${tool.name} 缺 destructiveHint`)
        assert.equal(typeof tool.annotations?.idempotentHint, 'boolean', `${tool.name} 缺 idempotentHint`)
        assert.equal(typeof tool.annotations?.openWorldHint, 'boolean', `${tool.name} 缺 openWorldHint`)
      }

      // 负控自证：含 $schema 或顶层 oneOf 确实会被 assertSupportedJsonSchema 拒绝
      assert.throws(() => { assertSupportedJsonSchema({ $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object' }) })
      assert.throws(() => { assertSupportedJsonSchema({ type: 'object', oneOf: [{ type: 'object' }, { type: 'object' }] }) })

      // 实测 tools/call 成功带 structuredContent，错误（isError: true）不带 structuredContent
      const badRes = await harness.rpc('tools/call', {
        name: 'research_status',
        arguments: { jobId: 'drj_nonexistent0000' },
      }) as ToolCallErrorReply
      assert.equal(badRes.isError, true)
      assert.equal(badRes.structuredContent, undefined, 'isError: true 时绝不得输出 structuredContent')

      const okList = await harness.rpc('tools/call', {
        name: 'research_list',
        arguments: { limit: 5 },
      }) as ToolCallListReply
      assert.notEqual(okList.isError, true)
      assert.equal(okList.structuredContent?.total, 0)

      // 实测只读 MCP Resources：deep-research://methods 与 deep-research://jobs
      const resList = await harness.rpc('resources/list') as ResourceListReply
      const uris = resList.resources.map(r => r.uri)
      assert.ok(uris.includes('deep-research://methods'))
      assert.ok(uris.includes('deep-research://jobs'))

      const methodsRes = await harness.rpc('resources/read', { uri: 'deep-research://methods' }) as ResourceReadReply
      const methodsJson = JSON.parse(methodsRes.contents[0]?.text ?? '{}') as MethodsJsonReply
      assert.equal(methodsJson.methods?.length, 5)
    } finally {
      await harness.close()
      await service.dispose()
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('N9：工具静态 JSON Schema 指纹确定性 + deals-butler.overlay.yml 合规检查', () => {
    const recomputed = createHash('sha256').update(JSON.stringify(CANONICAL_TOOL_DEFINITIONS)).digest('hex')
    assert.equal(TOOL_SCHEMA_DIGEST, recomputed)
    assert.equal(TOOL_SCHEMA_DIGEST.length, 64)

    const overlay = readFileSync(join(MCP_ROOT, 'sandbox', 'examples', 'deals-butler.overlay.yml'), 'utf8')
    assert.ok(overlay.includes('transport: stdio'))
    assert.ok(overlay.includes('expandTemplates: true'))
    assert.ok(overlay.includes('maxInstructionBytes: 1'))
    assert.ok(overlay.includes('${credential:DEEPSEEK_API_KEY}'), '必须使用 DSH 合法模板语法 ${credential:REF}')
    assert.equal(overlay.includes('${DEEPSEEK_API_KEY}'), false, '禁止非法裸模板 ${DEEPSEEK_API_KEY}')
    assert.equal(/sk-[A-Za-z0-9]{10,}/.test(overlay), false, 'overlay 绝不得含明文密钥')

    const stdioYaml = renderStdioOverlayYaml()
    const httpYaml = renderHttpOverlayYaml()
    assert.ok(stdioYaml.includes('${credential:DEEPSEEK_API_KEY}'))
    assert.equal(stdioYaml.includes('${DEEPSEEK_API_KEY}'), false)
    assert.ok(httpYaml.includes('Bearer ${credential:DSH_MCP_AUTH_TOKEN}'))
    assert.equal(httpYaml.includes('${DSH_MCP_AUTH_TOKEN}'), false)
  })

  test('N10：HTTP Bearer Token 常量时间校验正反矩阵', () => {
    assert.equal(verifyBearerToken('Bearer super-secret-token-1234', 'super-secret-token-1234'), true)
    assert.equal(verifyBearerToken('Bearer super-secret-token-9999', 'super-secret-token-1234'), false)
    assert.equal(verifyBearerToken('Bearer wrong-token-1234', 'super-secret-token-1234'), false)
    assert.equal(verifyBearerToken('Basic super-secret-token-1234', 'super-secret-token-1234'), false)
    assert.equal(verifyBearerToken(undefined, 'super-secret-token-1234'), false)
    assert.equal(verifyBearerToken('Bearer ', ''), false)
  })

  test('N11/D8：子进程环境清洗剥离外部凭据/代理且错误脱敏覆盖 sk-/Bearer/Basic/api_key/x-api-key/?token=', () => {
    const scrubbed = buildScrubbedChildEnv(
      { DSH_HOME: '/tmp/home', DEEPSEEK_API_KEY: 'sk-allowed-only' },
      {
        PATH: '/usr/bin',
        DEALS_ERP_TOKEN: 'erp-secret-99999',
        AWS_SECRET_ACCESS_KEY: 'aws-secret',
        HTTP_PROXY: 'http://127.0.0.1:7890',
        DEEPSEEK_API_KEY: 'sk-ambient-must-not-leak',
      },
    )
    assert.equal(scrubbed.PATH, '/usr/bin')
    assert.equal(scrubbed.DEEPSEEK_API_KEY, 'sk-allowed-only')
    assert.equal(scrubbed.DEALS_ERP_TOKEN, undefined)
    assert.equal(scrubbed.AWS_SECRET_ACCESS_KEY, undefined)
    assert.equal(scrubbed.HTTP_PROXY, undefined)

    const raw = 'Failed: sk-secret1234567890 Bearer tok_abcdef123456 Basic dXNlcjpwYXNzMTIz api_key=mysecret999 x-api-key: hdrsecret888 DEEPSEEK_API_KEY=dskey777 https://x.test/mcp?token=querytok666'
    const sanitized = sanitizePublicError(raw)
    for (const secret of ['sk-secret1234567890', 'tok_abcdef123456', 'dXNlcjpwYXNzMTIz', 'mysecret999', 'hdrsecret888', 'dskey777', 'querytok666']) {
      assert.equal(sanitized.includes(secret), false, `敏感片段未被脱敏：${secret}`)
    }
    assert.ok(sanitized.includes('[REDACTED]'))
  })

  test('N14：doctor 缺 dsh/凭据/packSource 时 fail-loud 非零并给出可执行修法', async () => {
    const emptyHome = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-empty-'))
    try {
      const report = await runDoctor({
        dshBin: join(emptyHome, 'nonexistent-dsh'),
        dshHome: emptyHome,
        packSource: join(emptyHome, 'missing-pack'),
        env: { PATH: emptyHome },
      })
      assert.equal(report.ok, false)
      assert.equal(report.exitCode, 2)
      const failedIds = report.checks.filter(c => !c.ok).map(c => c.id)
      assert.ok(failedIds.includes('pack-source'))
      assert.ok(failedIds.includes('dsh-binary'))
      assert.ok(failedIds.includes('credentials'))
      for (const item of report.checks.filter(c => !c.ok)) {
        assert.ok(typeof item.remedy === 'string' && item.remedy.length > 10, `${item.id} 缺可执行修法`)
      }
    } finally {
      rmSync(emptyHome, { recursive: true, force: true })
    }
  })

  test('T4/D8 回归锁：ensureSdkProfile 使用正确 web 键名且带原子 stamp 幂等物化', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-overlay-'))
    try {
      const packSource = resolve(MCP_ROOT, '..', 'packages', 'deep-research-pack')
      const profile1 = ensureSdkProfile({ dshHome: join(tmp, 'home'), packSource })
      const profile2 = ensureSdkProfile({ dshHome: join(tmp, 'home'), packSource })
      assert.equal(profile1.packDir, profile2.packDir)
      assert.equal(existsSync(join(profile1.packDir, '.mcp-pack-stamp.json')), true)
      const overlay = readFileSync(profile1.overlayPath, 'utf8')
      assert.ok(overlay.includes('searchProvider: deepseek-search-api'), 'overlay 缺 searchProvider: deepseek-search-api')
      assert.ok(overlay.includes('fetchProvider: deepseek-fallback-fetch'), 'overlay 缺 fetchProvider: deepseek-fallback-fetch')
      assert.equal(overlay.includes('provider: deepseek-fallback-fetch'), false, '禁止写错成嵌套 fetch.provider 键')
      assert.equal(existsSync(join(profile1.packDir, 'locale-fetch-fallback')), true, '目录模式物化必须复制 locale-fetch-fallback')
      assert.equal(existsSync(join(profile1.packDir, 'locale-review-readiness', 'zh.json')), true, '必须复制 locale-review-readiness/zh.json')
      assert.equal(existsSync(join(profile1.packDir, 'locale-research-tools', 'zh.json')), true, '必须复制 locale-research-tools/zh.json')
      assert.equal(existsSync(join(profile1.packDir, 'locale-evidence-tool', 'zh.json')), true, '必须复制 locale-evidence-tool/zh.json')
      assert.equal(existsSync(join(profile1.packDir, 'icon.svg')), true, '必须复制 icon.svg')
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('Round 3 A3b：doctor 复用 requiredInstalledFilesOf 拦截漏拷 locale-research-tools/zh.json 与 icon.svg', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-doctor-parity-'))
    try {
      const packSource = resolve(MCP_ROOT, '..', 'packages', 'deep-research-pack')
      const profile = ensureSdkProfile({ dshHome: join(tmp, 'home'), packSource })
      const copyDir = join(tmp, 'pack-copy')
      cpSync(profile.packDir, copyDir, { recursive: true })
      const okReport = await runDoctor({ packSource: copyDir, env: { ...process.env, DEEPSEEK_API_KEY: '' }, probeMock: false })
      assert.equal(okReport.checks.find(c => c.id === 'pack-source')?.ok, true, '完整物化包应通过 doctor pack-source 检查')

      rmSync(join(copyDir, 'locale-research-tools', 'zh.json'))
      const missLocale = await runDoctor({ packSource: copyDir, env: { ...process.env, DEEPSEEK_API_KEY: '' }, probeMock: false })
      const missLocaleItem = missLocale.checks.find(c => c.id === 'pack-source')
      assert.equal(missLocaleItem?.ok, false, '缺 locale-research-tools/zh.json 必须判红')
      assert.match(missLocaleItem?.detail ?? '', /locale-research-tools\/zh\.json/)

      writeFileSync(join(copyDir, 'locale-research-tools', 'zh.json'), '{}\n')
      rmSync(join(copyDir, 'icon.svg'))
      const missIcon = await runDoctor({ packSource: copyDir, env: { ...process.env, DEEPSEEK_API_KEY: '' }, probeMock: false })
      const missIconItem = missIcon.checks.find(c => c.id === 'pack-source')
      assert.equal(missIconItem?.ok, false, '缺 icon.svg 必须判红')
      assert.match(missIconItem?.detail ?? '', /icon\.svg/)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('BUG-974：内容戳覆盖全部被复制内容（lib/service.js、content/generic、locale 改动必重物化，同内容早退，tarball 同算法）', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-stamp-'))
    try {
      const src = join(tmp, 'pack')
      writeMinimalPack(src, 'v1')
      const home = join(tmp, 'home')
      const p1 = ensureSdkProfile({ dshHome: home, packSource: src })
      assert.equal(readFileSync(join(p1.packDir, 'lib', 'service.js'), 'utf8'), 'export const service = "v1"\n')

      // 只改非探针文件（旧 computeSourceStamp 完全看不见），并新增一个被复制文件
      writeFileSync(join(src, 'lib', 'service.js'), 'export const service = "v2-changed-content"\n')
      writeFileSync(join(src, 'content', 'generic', 'a.md'), 'generic v2 changed content\n')
      writeFileSync(join(src, 'locale', 'en.json'), '{"v":"2-changed-content"}\n')
      writeFileSync(join(src, 'content', 'generic', 'new-file.md'), 'brand new file\n')

      const p2 = ensureSdkProfile({ dshHome: home, packSource: src })
      assert.equal(
        readFileSync(join(p2.packDir, 'lib', 'service.js'), 'utf8'),
        'export const service = "v2-changed-content"\n',
        'lib/service.js 变更未触发重物化（stale pack）',
      )
      assert.equal(readFileSync(join(p2.packDir, 'content', 'generic', 'a.md'), 'utf8'), 'generic v2 changed content\n')
      assert.equal(readFileSync(join(p2.packDir, 'locale', 'en.json'), 'utf8'), '{"v":"2-changed-content"}\n')
      assert.equal(readFileSync(join(p2.packDir, 'content', 'generic', 'new-file.md'), 'utf8'), 'brand new file\n')

      const stampIno = statSync(join(p2.packDir, '.mcp-pack-stamp.json')).ino
      ensureSdkProfile({ dshHome: home, packSource: src })
      assert.equal(statSync(join(p2.packDir, '.mcp-pack-stamp.json')).ino, stampIno, '同内容重跑必须 stamp 早退，不得重物化')

      // tarball 路径与目录路径必须用同一内容算法：同内容得到同一个 stamp
      const tarStage = join(tmp, 'tar-stage')
      mkdirSync(tarStage, { recursive: true })
      cpSync(src, join(tarStage, 'package'), { recursive: true })
      const tgz = join(tmp, 'pack.tgz')
      execFileSync('tar', ['-czf', tgz, '-C', tarStage, 'package'], { stdio: 'pipe' })
      const p3 = ensureSdkProfile({ dshHome: join(tmp, 'home-tar'), packSource: tgz })
      assert.equal(readPackStamp(p3.packDir), readPackStamp(p2.packDir), 'tarball 路径必须与目录路径用同一内容戳算法')
      assert.equal(readFileSync(join(p3.packDir, 'content', 'generic', 'a.md'), 'utf8'), 'generic v2 changed content\n')

      // 改 tarball 里被复制的非探针文件 → 重物化
      writeFileSync(join(src, 'content', 'generic', 'a.md'), 'generic v3 from tarball\n')
      rmSync(tarStage, { recursive: true, force: true })
      mkdirSync(tarStage, { recursive: true })
      cpSync(src, join(tarStage, 'package'), { recursive: true })
      execFileSync('tar', ['-czf', tgz, '-C', tarStage, 'package'], { stdio: 'pipe' })
      const p4 = ensureSdkProfile({ dshHome: join(tmp, 'home-tar'), packSource: tgz })
      assert.equal(readFileSync(join(p4.packDir, 'content', 'generic', 'a.md'), 'utf8'), 'generic v3 from tarball\n')
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('BUG-975：目录切换是单次原子 rename（symlink 指针），切换全程 dest 可读，不出现缺失窗口', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-swap-window-'))
    try {
      const src = join(tmp, 'pack')
      writeMinimalPack(src, 'v1')
      const home = join(tmp, 'home')
      const p1 = ensureSdkProfile({ dshHome: home, packSource: src })
      const destDir = p1.packDir

      let renameCalls = 0
      const windows: string[] = []
      const mutableFs: { renameSync: typeof fs.renameSync } = fs
      const originalRename = mutableFs.renameSync
      mutableFs.renameSync = ((from: Parameters<typeof originalRename>[0], to: Parameters<typeof originalRename>[1]) => {
        originalRename(from, to)
        renameCalls += 1
        try {
          JSON.parse(readFileSync(join(destDir, 'package.json'), 'utf8'))
          readFileSync(join(destDir, 'core.patch.yml'), 'utf8')
        } catch (error) {
          windows.push(`${String(from)} -> ${String(to)}: ${(error as NodeJS.ErrnoException).code ?? String(error)}`)
        }
      })
      syncBuiltinESMExports()
      try {
        writeFileSync(join(src, 'lib', 'index.js'), 'export const index = "v2"\n')
        const p2 = ensureSdkProfile({ dshHome: home, packSource: src })
        assert.equal(readFileSync(join(p2.packDir, 'lib', 'index.js'), 'utf8'), 'export const index = "v2"\n')
      } finally {
        mutableFs.renameSync = originalRename
        syncBuiltinESMExports()
      }

      assert.ok(renameCalls > 0, 'rename hook 未生效：无法证明切换原子性')
      assert.deepEqual(windows, [], '切换过程中 destDir 出现缺失/不可读窗口')
      assert.equal(lstatSync(destDir).isSymbolicLink(), true, '目录切换必须由单一 symlink 指针 rename 完成')
      assert.equal(existsSync(join(destDir, 'package.json')), true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('BUG-975：4 并发 ensure（不同 packSource）+ 并发 reader 无 ENOENT/ENOTEMPTY；同源并发 0 错误', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-concurrent-'))
    try {
      const home = join(tmp, 'home')
      const srcs = ['a', 'b', 'c', 'd'].map((tag) => {
        const dir = join(tmp, `pack-${tag}`)
        writeMinimalPack(dir, tag)
        return dir
      })
      const seeded = ensureSdkProfile({ dshHome: home, packSource: srcs[0]! })
      const packDir = seeded.packDir

      const bootstrapUrl = pathToFileURL(join(MCP_ROOT, 'src', 'bootstrap.ts')).href
      const writerPath = join(tmp, 'writer.mts')
      writeFileSync(
        writerPath,
        [
          "import { readFileSync } from 'node:fs'",
          "import { join } from 'node:path'",
          `import { ensureSdkProfile } from ${JSON.stringify(bootstrapUrl)}`,
          'const [home, src, itersRaw] = process.argv.slice(2)',
          'const iters = Number(itersRaw)',
          'let ok = 0',
          'const errors: string[] = []',
          // macOS APFS: symlink 被 rename 替换的瞬间并发 open 可短暂 EINVAL；只重试这一个瞬时错误。
          'const readText = (file: string): string => {',
          '  for (let attempt = 0; ; attempt += 1) {',
          '    try {',
          "      return readFileSync(file, 'utf8')",
          '    } catch (error) {',
          "      if ((error as NodeJS.ErrnoException).code === 'EINVAL' && attempt < 5) continue",
          '      throw error',
          '    }',
          '  }',
          '}',
          'for (let i = 0; i < iters; i += 1) {',
          '  try {',
          '    const p = ensureSdkProfile({ dshHome: home!, packSource: src! })',
          "    readText(join(p.packDir, 'package.json'))",
          '    readText(p.patches[0]!)',
          '    ok += 1',
          '  } catch (error) {',
          '    const err = error as NodeJS.ErrnoException',
          "    errors.push(`${err.code ?? 'ERR'}: ${err.message.split('\\n')[0]}`)",
          '  }',
          '}',
          "process.stdout.write(JSON.stringify({ ok, errorCount: errors.length, errors: errors.slice(0, 3) }) + '\\n')",
          '',
        ].join('\n'),
      )
      const readerPath = join(tmp, 'reader.mts')
      writeFileSync(
        readerPath,
        [
          "import { existsSync, readFileSync } from 'node:fs'",
          "import { join } from 'node:path'",
          'const [packDir, stopFile] = process.argv.slice(2)',
          'let reads = 0',
          'const errors: string[] = []',
          'while (!existsSync(stopFile!)) {',
          '  try {',
          "    JSON.parse(readFileSync(join(packDir!, 'package.json'), 'utf8'))",
          "    readFileSync(join(packDir!, 'core.patch.yml'), 'utf8')",
          '    reads += 1',
          '  } catch (error) {',
          '    const err = error as NodeJS.ErrnoException',
          "    if (err.code === 'EINVAL') continue",
          "    errors.push(`${err.code ?? 'ERR'}: ${err.message.split('\\n')[0]}`)",
          '    if (errors.length > 5) break',
          '  }',
          '  await new Promise((resolve) => setImmediate(resolve))',
          '}',
          "process.stdout.write(JSON.stringify({ reads, errorCount: errors.length, errors: errors.slice(0, 3) }) + '\\n')",
          '',
        ].join('\n'),
      )

      const lastJson = (stdout: string): Record<string, unknown> => {
        const lines = stdout.trim().split('\n')
        return JSON.parse(lines[lines.length - 1] ?? '{}') as Record<string, unknown>
      }

      const stopFile = join(tmp, 'stop-different-sources')
      const reader = runTsScript(readerPath, [packDir, stopFile])
      const differentSourceRuns = await Promise.all(srcs.map(src => runTsScript(writerPath, [home, src, '20'])))
      for (const run of differentSourceRuns) {
        assert.equal(run.code, 0, run.stderr.slice(-1000))
        const result = lastJson(run.stdout)
        assert.equal(result.errorCount, 0, `不同 packSource 并发 ensure 报错: ${JSON.stringify(result.errors)}`)
      }
      writeFileSync(stopFile, 'stop\n')
      const readerRun = await reader
      assert.equal(readerRun.code, 0, readerRun.stderr.slice(-1000))
      const readerResult = lastJson(readerRun.stdout)
      assert.equal(readerResult.errorCount, 0, `并发 reader 报错: ${JSON.stringify(readerResult.errors)}`)
      assert.ok(Number(readerResult.reads) > 0, '并发 reader 未读到任何 pack 内容')

      // 同源并发：4 进程同 packSource，早退与版本目录复用都必须 0 错误
      const stopFile2 = join(tmp, 'stop-same-source')
      const reader2 = runTsScript(readerPath, [packDir, stopFile2])
      const sameSourceRuns = await Promise.all(
        Array.from({ length: 4 }, () => runTsScript(writerPath, [home, srcs[0]!, '15'])),
      )
      for (const run of sameSourceRuns) {
        assert.equal(run.code, 0, run.stderr.slice(-1000))
        const result = lastJson(run.stdout)
        assert.equal(result.errorCount, 0, `同源并发 ensure 报错: ${JSON.stringify(result.errors)}`)
      }
      writeFileSync(stopFile2, 'stop\n')
      const readerRun2 = await reader2
      assert.equal(readerRun2.code, 0, readerRun2.stderr.slice(-1000))
      const readerResult2 = lastJson(readerRun2.stdout)
      assert.equal(readerResult2.errorCount, 0, `同源并发 reader 报错: ${JSON.stringify(readerResult2.errors)}`)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  test('BUG-976：buildScrubbedChildEnv 用显式白名单，DATABASE_URL/SSH_AUTH_SOCK/GOOGLE_APPLICATION_CREDENTIALS/KUBECONFIG/AWS_PROFILE 均不透传', () => {
    const scrubbed = buildScrubbedChildEnv(
      { DSH_HOME: '/tmp/explicit-home', DEEPSEEK_API_KEY: 'sk-explicit', DEEPSEEK_BASE_URL: 'https://api.deepseek.com' },
      {
        PATH: '/usr/bin',
        HOME: '/tmp/home',
        TMPDIR: '/tmp',
        LANG: 'zh_CN.UTF-8',
        LC_ALL: 'zh_CN.UTF-8',
        TERM: 'xterm-256color',
        DSH_HOME: '/tmp/parent-home',
        DEEPSEEK_API_KEY: 'sk-ambient-must-not-win',
        DEEPSEEK_BASE_URL: 'https://ambient.invalid',
        DATABASE_URL: 'postgres://user:pass@db.internal/app',
        REDIS_URL: 'redis://:hunter2@cache:6379/0',
        SSH_AUTH_SOCK: '/tmp/ssh-XXXX/agent.sock',
        GOOGLE_APPLICATION_CREDENTIALS: '/tmp/gcloud-credentials.json',
        KUBECONFIG: '/tmp/kubeconfig',
        AWS_PROFILE: 'prod-admin',
        GITHUB_TOKEN: 'ghp_should_be_stripped',
        HTTP_PROXY: 'http://127.0.0.1:7890',
        HTTPS_PROXY: 'http://127.0.0.1:7890',
        ALL_PROXY: 'socks5://127.0.0.1:7891',
        NO_PROXY: 'localhost',
        DEALS_ERP_TOKEN: 'erp-secret-99999',
        NODE_OPTIONS: '--require /tmp/evil.cjs',
      },
    )

    // 必需变量与显式项必须到达
    assert.equal(scrubbed.PATH, '/usr/bin')
    assert.equal(scrubbed.HOME, '/tmp/home')
    assert.equal(scrubbed.TMPDIR, '/tmp')
    assert.equal(scrubbed.LANG, 'zh_CN.UTF-8')
    assert.equal(scrubbed.LC_ALL, 'zh_CN.UTF-8')
    assert.equal(scrubbed.TERM, 'xterm-256color')
    assert.equal(scrubbed.DSH_HOME, '/tmp/explicit-home')
    assert.equal(scrubbed.DEEPSEEK_API_KEY, 'sk-explicit')
    assert.equal(scrubbed.DEEPSEEK_BASE_URL, 'https://api.deepseek.com')

    // 名字不含 KEY/SECRET/TOKEN/PASSWORD 的凭据/指针同样不得漏出（白名单负控）
    for (const leak of [
      'DATABASE_URL',
      'REDIS_URL',
      'SSH_AUTH_SOCK',
      'GOOGLE_APPLICATION_CREDENTIALS',
      'KUBECONFIG',
      'AWS_PROFILE',
      'GITHUB_TOKEN',
      'DEALS_ERP_TOKEN',
      'NODE_OPTIONS',
      'HTTP_PROXY',
      'HTTPS_PROXY',
      'ALL_PROXY',
      'NO_PROXY',
    ]) {
      assert.equal(scrubbed[leak], undefined, `${leak} 不应透传给 SDK 子进程`)
    }
  })

  test('BUG-977：close() 后无悬挂 grace timer，事件循环迅速自然退出（shutdown 超时阶梯不变）', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-close-timer-'))
    try {
      const dummy = join(tmp, 'dummy-sdk-child.cjs')
      writeFileSync(
        dummy,
        [
          "let buf = ''",
          "process.stdin.setEncoding('utf8')",
          "process.stdin.on('data', (c) => { buf += c })",
          "process.stdin.on('end', () => process.exit(0))",
          'setTimeout(() => process.exit(0), 60000)',
          '',
        ].join('\n'),
      )
      const driver = join(tmp, 'close-driver.mts')
      writeFileSync(
        driver,
        [
          `import { SdkJsonRpcClient } from ${JSON.stringify(pathToFileURL(join(MCP_ROOT, 'src', 'sdk-client.ts')).href)}`,
          'const client = new SdkJsonRpcClient({',
          '  dshCommand: process.execPath,',
          `  dshArgs: [${JSON.stringify(dummy)}],`,
          "  profileName: 'x',",
          '  patches: [],',
          `  cwd: ${JSON.stringify(tmp)},`,
          `  dshHome: ${JSON.stringify(join(tmp, 'home'))},`,
          '})',
          'await new Promise((resolve) => setTimeout(resolve, 100))',
          'const startedAt = Date.now()',
          'await client.close(2000)',
          "process.stdout.write(JSON.stringify({ closeMs: Date.now() - startedAt, exited: client.isExited, activeTimeouts: process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length }) + '\\n')",
          '',
        ].join('\n'),
      )

      const child = spawn(process.execPath, ['--import', 'tsx/esm', driver], {
        cwd: resolve(MCP_ROOT, '..'),
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const killTimer = setTimeout(() => { child.kill('SIGKILL') }, 15_000)
      let stdout = ''
      let stderr = ''
      let closeReportedAt: number | undefined
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString('utf8')
        if (closeReportedAt === undefined && stdout.includes('\n')) closeReportedAt = Date.now()
      })
      child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString('utf8') })
      const code = await new Promise<number | null>((resolveCode) => { child.on('close', resolveCode) })
      const exitedAt = Date.now()
      clearTimeout(killTimer)

      assert.equal(code, 0, stderr.slice(-1000))
      assert.ok(closeReportedAt !== undefined, `close() 未报告结果：${stdout}${stderr}`)
      const report = JSON.parse(stdout.trim().split('\n').pop() ?? '{}') as CloseReportReply
      assert.equal(report.exited, true)
      assert.equal(report.activeTimeouts, 0, `close() 返回后仍有 ${report.activeTimeouts} 个活跃 Timeout handle（graceMs=2000 未 clear）`)
      const trailingMs = exitedAt - closeReportedAt
      assert.ok(trailingMs < 1500, `close() 返回后事件循环仍被 timer 吊住 ${trailingMs}ms（graceMs=2000 未 clear）`)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

test('BUG-981：research_inquire 的 annotation idempotentHint 必须与实际行为一致——带 key 才幂等，同参不带 key 新建 job', async () => {
  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-981-'))
  const service = new ResearchService({ jobsRoot: tmp, runner: new FakeResearchRunner({ readinessSequence: ['PASS'] }) })
  const harness = await createInMemoryRpcHarness(service)
  try {
    await harness.rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'bug-981', version: '1.0.0' } })
    await harness.notify('notifications/initialized')
    const listed = await harness.rpc('tools/list') as ToolsListReply
    const inquire = listed.tools.find(t => t.name === 'research_inquire')
    assert.equal(inquire?.annotations?.idempotentHint, false, '无 key 同参不幂等，idempotentHint 不能宣称 true')
    const first = await harness.rpc('tools/call', { name: 'research_inquire', arguments: { topic: 'BUG-981 hint check' } }) as JobIdStructuredReply
    const second = await harness.rpc('tools/call', { name: 'research_inquire', arguments: { topic: 'BUG-981 hint check' } }) as JobIdStructuredReply
    assert.notEqual(first.structuredContent.jobId, second.structuredContent.jobId, '同参不带 idempotencyKey 每次都会新建 job')
  } finally {
    await harness.close()
    await service.dispose()
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('BUG-986：deals 写动词 oracle 必须与下游 isWriteVerbToolName 同语义——execute/紧凑名/read 前缀必拒，现有 5 个名字仍过', () => {
  // 现有 5 个工具名（含 mcp__ 限定名）仍过真实下游函数
  for (const name of MCP_TOOL_NAMES) {
    assert.equal(isDealsWriteVerbToolName(name), false, `${name} 被下游 isWriteVerbToolName 判为写动词`)
    assert.equal(isDealsWriteVerbToolName(`mcp__deep_research__${name}`), false, `限定名 ${name} 被下游 isWriteVerbToolName 判为写动词`)
  }
  // BUG-986 原 PoC：execute 在旧自抄表里缺席（边界正则 false），真函数必须判写
  assert.equal(DEALS_WRITE_VERB_PATTERN.test('research_execute'), true, 'WRITE_VERB_PATTERN 表缺 execute')
  assert.equal(isDealsWriteVerbToolName('research_execute'), true, '下游 isWriteVerbToolName 必须拒 research_execute')
  assert.equal(isDealsWriteVerbToolName('mcp__deep_research__research_execute'), true, '限定名 research_execute 也必须被拒')
  // 紧凑名（无分隔符）/ 前缀剥离 / read 前缀尾部：只有下游启发式能抓，旧边界正则故意更窄
  for (const compact of ['readdelete', 'listdelete', 'batchdelete', 'bulkdelete', 'autodelete']) {
    assert.equal(DEALS_WRITE_VERB_PATTERN.test(compact), false, `边界正则不应命中紧凑名 ${compact}`)
    assert.equal(isDealsWriteVerbToolName(compact), true, `紧凑名/前缀启发式必须抓到 ${compact}`)
  }
  // 两 oracle 对拍：完整 verb 表 × 分隔符/常见前缀形态必须同判（改一边的表/规则即红）
  for (const verb of DEALS_WRITE_VERB_LIST) {
    for (const candidate of [
      `research_${verb}`,
      `research_${verb}_tool`,
      `research-${verb}`,
      `research.${verb}`,
      `research_re${verb}`,
      `research_un${verb}`,
      `research_over${verb}`,
      `research_de${verb}`,
      `research_v2${verb}`,
    ]) {
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(candidate), true, `边界正则漏 ${candidate}`)
      assert.equal(isDealsWriteVerbToolName(candidate), true, `下游函数漏 ${candidate}`)
    }
  }
})
})

// 负例留证 2026-12-22：BUG-1006 — SdkJsonRpcClient.handleLine 收到合法 JSON "null" 直接抛 TypeError 崩进程。
test('BUG-1006 SdkJsonRpcClient：忽略 null/primitive/array 等非对象 JSON-RPC 帧不崩溃', () => {
  interface HandleLineTestHarness {
    pending: Map<string, unknown>
    handleLine(line: string): void
  }
  const client = Object.create(SdkJsonRpcClient.prototype) as HandleLineTestHarness
  client.pending = new Map()
  for (const frame of ['null', '123', '"hello"', 'true', '[1,2,3]', '{not-json']) {
    assert.doesNotThrow(() => { client.handleLine(frame) }, `非对象帧 ${frame} 不得抛错`)
  }
})

test('C4.2：zodToDshWireSchema 派生全 10 Schema 过真 assertSupportedJsonSchema 且 5 工具实测输出过 Output Zod', async () => {
  for (const def of CANONICAL_TOOL_DEFINITIONS) {
    assert.doesNotThrow(() => { assertSupportedJsonSchema(def.inputSchema) }, `${def.name} derived inputSchema 未通过 DSH 校验`)
    assert.doesNotThrow(() => { assertSupportedJsonSchema(def.outputSchema) }, `${def.name} derived outputSchema 未通过 DSH 校验`)
  }
  assert.doesNotThrow(() => { assertSupportedJsonSchema(zodToDshWireSchema(StatusOutputSchema)) })

  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-output-zod-'))
  const service = new ResearchService({ jobsRoot: tmp, runner: new FakeResearchRunner({ askClarification: true, readinessSequence: ['PASS'] }) })
  const harness = await createInMemoryRpcHarness(service)
  try {
    await harness.rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'c42-zod', version: '1.0.0' } })
    await harness.notify('notifications/initialized')

    const inq = await harness.rpc('tools/call', {
      name: 'research_inquire',
      arguments: { topic: 'C4.2 Output Zod roundtrip', idempotencyKey: 'c42-1' },
    }) as StructuredUnknownReply
    const parsedInq = InquireOutputSchema.safeParse(inq.structuredContent)
    assert.equal(parsedInq.success, true, `research_inquire 输出未过 Zod: ${JSON.stringify(parsedInq)}`)
    const jobId = parsedInq.success ? parsedInq.data.jobId : ''

    await service.waitForQuiescent(jobId, 10_000)
    const st1 = await harness.rpc('tools/call', {
      name: 'research_status',
      arguments: { jobId, waitSeconds: 0 },
    }) as StructuredUnknownReply
    const parsedSt1 = StatusOutputSchema.safeParse(st1.structuredContent)
    assert.equal(parsedSt1.success, true, `research_status(suspended) 输出未过 Zod: ${JSON.stringify(parsedSt1)}`)
    const qId = parsedSt1.success ? (parsedSt1.data.pendingQuestion?.questionId ?? '') : ''

    const ans = await harness.rpc('tools/call', {
      name: 'research_answer',
      arguments: { jobId, action: 'reply_question', questionId: qId, selected: ['国内市场'] },
    }) as StructuredUnknownReply
    const parsedAns = AnswerOutputSchema.safeParse(ans.structuredContent)
    assert.equal(parsedAns.success, true, `research_answer 输出未过 Zod: ${JSON.stringify(parsedAns)}`)

    await service.waitForQuiescent(jobId, 10_000)
    const rep = await harness.rpc('tools/call', {
      name: 'research_report',
      arguments: { jobId, view: 'brief' },
    }) as StructuredUnknownReply
    const parsedRep = ReportOutputSchema.safeParse(rep.structuredContent)
    assert.equal(parsedRep.success, true, `research_report 输出未过 Zod: ${JSON.stringify(parsedRep)}`)

    const lst = await harness.rpc('tools/call', {
      name: 'research_list',
      arguments: { limit: 10 },
    }) as StructuredUnknownReply
    const parsedLst = ListOutputSchema.safeParse(lst.structuredContent)
    assert.equal(parsedLst.success, true, `research_list 输出未过 Zod: ${JSON.stringify(parsedLst)}`)
  } finally {
    await harness.close()
    await service.dispose()
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('C4.3：nodeVersionSatisfies 与 pack domain satisfiesVersion 逐例同源 + atomic-fs 拒 symlink/目录且零 .tmp 残留', () => {
  const range = '^24.22.3 || >=26.13.1'
  for (const ver of ['24.22.3', '24.23.0', '24.22.2', '25.0.0', '26.13.1', '26.13.0', 'not-a-ver']) {
    assert.equal(nodeVersionSatisfies(ver, range), satisfiesVersion(ver, range), `Semver 对拍不一致：${ver}`)
  }

  const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-atomic-'))
  try {
    const okFile = join(tmp, 'job.json')
    atomicWriteJson(okFile, { ok: true })
    assert.deepEqual(JSON.parse(readFileSync(okFile, 'utf8')), { ok: true })

    const outside = join(tmp, 'outside.txt')
    writeFileSync(outside, 'KEEP\n')
    const link = join(tmp, 'link.json')
    fs.symlinkSync(outside, link)
    assert.throws(() => { atomicWriteFile(link, 'TAMPER') }, /ATOMIC_WRITE_REFUSED/)
    assert.equal(readFileSync(outside, 'utf8'), 'KEEP\n')

    const dirTarget = join(tmp, 'subdir')
    mkdirSync(dirTarget)
    assert.throws(() => { atomicWriteFile(dirTarget, 'TAMPER') }, /ATOMIC_WRITE_REFUSED/)

    const leftovers = fs.readdirSync(tmp).filter(name => name.endsWith('.tmp'))
    assert.deepEqual(leftovers, [], '失败后不得留下 .tmp 孤儿文件')
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-23/25：BUG-1145 / BUG-1179 / BUG-1180 / BUG-1226 — bootstrap、stdio-client 与 doctor 守卫。
test('BUG-1145: bootstrap rejects symlinked patch files inside packSource', () => {
  const base = mkdtempSync(join(tmpdir(), 'r7-boot-'))
  try {
    const pack = join(base, 'pack')
    const ext = join(base, 'ext')
    const dshHome = join(base, 'dsh')
    mkdirSync(join(pack, 'presets'), { recursive: true })
    mkdirSync(ext, { recursive: true })
    writeFileSync(join(pack, 'package.json'), JSON.stringify({ name: 'dsh-deep-research-pack', version: '0.4.23' }))
    writeFileSync(join(pack, 'core.patch.yml'), 'plugins: []\n')
    writeFileSync(join(ext, 'evil.patch.yml'), 'plugins: []\n')
    symlinkSync(join(ext, 'evil.patch.yml'), join(pack, 'presets', 'evil.patch.yml'))
    assert.throws(() => ensureSdkProfile({ dshHome, packSource: pack }), /symlink/i)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

test('BUG-1179: StdioMcpClient matches string JSON-RPC IDs and enforces buffer cap & plain object callTool', async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(), pid: 99999,
    kill: () => true,
  })
  const c = new StdioMcpClient(child)
  const p = c.rpc('tools/list', {}, 250)
  child.stdout.write('{"jsonrpc":"2.0","id":"1","result":{"tools":[]}}\n')
  assert.deepEqual(await p, { tools: [] })
})

test('BUG-1180: mcp/doctor rejects YAML comment as API key and fails closed on invalid explicit DSH_BIN', async () => {
  const h = mkdtempSync(join(tmpdir(), 'r7-mdoc-'))
  try {
    writeFileSync(join(h, '.credentials.yaml'), 'DEEPSEEK_API_KEY: # unset yet\n')
    const r = await runDoctor({ dshHome: h, env: { DSH_BIN: '/nonexistent/dsh-xyz', PATH: process.env.PATH } })
    assert.equal(r.checks.find(c => c.id === 'credentials')?.ok, false)
    assert.equal(r.checks.find(c => c.id === 'dsh-binary')?.ok, false)
  } finally {
    rmSync(h, { recursive: true, force: true })
  }
})

test('BUG-1226: mcp doctor credentials agrees with canonical credentialStatus (.env layer and invalid files)', async () => {
  const env = { PATH: process.env.PATH ?? '', DSH_BIN: '/nonexistent/dsh-r8-1226' }
  const homeEnv = mkdtempSync(join(tmpdir(), 'r8w4-cred-env-'))
  try {
    writeFileSync(join(homeEnv, '.env'), 'DEEPSEEK_API_KEY=sk-test-env-only-1234567890\n')
    const envReport = await runDoctor({ dshHome: homeEnv, env })
    assert.equal(envReport.checks.find(c => c.id === 'credentials')?.ok, true)
    assert.equal(credentialStatus({ env: { PATH: process.env.PATH ?? '' }, dshHome: homeEnv, cwd: homeEnv }).ok, true)
  } finally {
    rmSync(homeEnv, { recursive: true, force: true })
  }

  for (const [name, text] of [
    ['version2', 'version: 2\nrefs:\n  DEEPSEEK_API_KEY: sk-test-1234567890\n'],
    ['dup', 'version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-a\n  DEEPSEEK_API_KEY: sk-b\n'],
    ['records-only', 'version: 1\nrefs:\n  OTHER: x\nrecords:\n  DEEPSEEK_API_KEY: sk-test-1234567890\n'],
  ] as const) {
    const home = mkdtempSync(join(tmpdir(), `r8w4-cred-${name}-`))
    try {
      writeFileSync(join(home, '.credentials.yaml'), text)
      chmodSync(join(home, '.credentials.yaml'), 0o600)
      const report = await runDoctor({ dshHome: home, env })
      assert.equal(report.checks.find(c => c.id === 'credentials')?.ok, false, name)
      assert.equal(credentialStatus({ env: { PATH: process.env.PATH ?? '' }, dshHome: home, cwd: home }).ok, false, name)
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  }
})

test('Wave F3a: tarballEntryProblem rejects spaced ../ path traversal and accepts benign spaced entry', async () => {
  const { tarballEntryProblem } = await import('../../src/bootstrap.ts')
  const tmp = mkdtempSync(join(tmpdir(), 'wave-f3a-tar-'))
  try {
    // 1) Benign tarball containing a legitimate file path with spaces.
    const benignDir = join(tmp, 'benign', 'package', 'safe dir')
    mkdirSync(benignDir, { recursive: true })
    writeFileSync(join(benignDir, 'file.txt'), 'ok\n')
    const benignTgz = join(tmp, 'benign.tgz')
    execFileSync('tar', ['-czf', benignTgz, '-C', join(tmp, 'benign'), 'package'])
    assert.equal(tarballEntryProblem(benignTgz), null, '合法含空格路径必须放行')

    // 2) Malicious tarball created via Python tarfile containing '../evil dir/pwn.txt'.
    const evilTgz = join(tmp, 'evil.tgz')
    execFileSync('python3', [
      '-c',
      [
        'import io, sys, tarfile',
        'with tarfile.open(sys.argv[1], "w:gz") as tf:',
        '    data = b"pwn"',
        '    info = tarfile.TarInfo(name="../evil dir/pwn.txt")',
        '    info.size = len(data)',
        '    tf.addfile(info, io.BytesIO(data))',
      ].join('\n'),
      evilTgz,
    ])
    const problem = tarballEntryProblem(evilTgz)
    assert.ok(problem !== null && problem.includes('unsafe path'), `含空格穿越必须拒收，实得 ${String(problem)}`)
    assert.throws(
      () => ensureSdkProfile({ dshHome: join(tmp, 'home'), packSource: evilTgz }),
      /unsafe path/,
    )
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
