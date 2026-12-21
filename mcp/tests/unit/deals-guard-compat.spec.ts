// deals-guard-compat.spec.ts — T0 契约守卫：ai_dsh_deals 只读防火墙兼容、DSH-PTC 线协议 Schema、MCP Resources、HTTP 鉴权、环境脱敏与 doctor 诊断（N9/N10/N11/N14/N16/N17）。
//
// 负例留证 2026-12-21（N9）：把任一工具名改成含写动词（如 research_reply / research_cancel）或给 McpServer 加 instructions
//   → 下方 WRITE_VERB_PATTERN / 0-byte instructions 断言立即报红；还原 → 绿。
// 负例留证 2026-12-22（N16/N17）：给任一工具 wire schema 重新引入根级 oneOf 或原始 Zod 4 $schema，或把 research_list 改含写动词
//   → 下方 assertSupportedJsonSchema / 扁平对象 / DEALS_WRITE_VERB_PATTERN 断言立即报红；还原 → 绿。
// 负例留证 2026-12-21（N11）：在 buildScrubbedChildEnv 中透传 DEALS_ERP_TOKEN 或在 sanitizePublicError 中漏脱敏 sk-/api_key=/Basic
//   → 下方 N11 凭据隔离断言立即报红；还原 → 绿。
// 负例留证 2026-12-21（N14）：在 runDoctor 中对缺失 dsh/凭据返回 ok:true
//   → 下方 N14 缺前置诊断断言立即报红；还原 → 绿。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { describe, test } from 'vitest'
import { assertSupportedJsonSchema } from '../../../vendor/dsh/packages/core/tools/src/json-schema.ts'
import { ensureSdkProfile } from '../../src/bootstrap.ts'
import { renderHttpOverlayYaml, renderStdioOverlayYaml, runDoctor } from '../../src/doctor.ts'
import { FakeResearchRunner } from '../../src/fake-runner.ts'
import { verifyBearerToken } from '../../src/http-server.ts'
import { buildScrubbedChildEnv } from '../../src/sdk-client.ts'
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

// 与下游生意管家 `guard-policy.ts` 同源的只读防火墙写动词正本（防止引入任何会被拦的写动词工具名）
const DEALS_WRITE_VERB_LIST = [
  'write', 'edit', 'delete', 'remove', 'drop', 'create', 'add', 'update', 'upsert', 'patch', 'send', 'post', 'put',
  'submit', 'approve', 'reject', 'close', 'cancel', 'archive', 'exec', 'eval', 'bash', 'shell', 'run', 'modify',
  'set', 'clear', 'truncate', 'insert', 'grant', 'revoke', 'invite', 'transfer', 'pay', 'refund', 'voucher', 'reply',
  'forward', 'trigger', 'push', 'sign', 'move', 'rename', 'copy', 'upload', 'append', 'save',
  'publish', 'dispatch', 'broadcast', 'notify', 'comment', 'assign', 'commit', 'merge',
  'purge', 'wipe', 'destroy', 'reset', 'lock', 'unlock', 'schedule', 'book', 'reserve',
  'charge', 'bill', 'invoice',
] as const
const DEALS_WRITE_VERB_PATTERN = new RegExp(
  `(?:^|[._\\-\\/:])(?:re|un|over|de|v\\d+)?(?:${DEALS_WRITE_VERB_LIST.join('|')})(?:$|[._\\-\\/:])`,
  'i',
)

async function createInMemoryRpcHarness(service: ResearchService) {
  const server = createResearchMcpServer(service)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  const notifications: Array<{ method: string; params?: unknown }> = []
  let seq = 0

  clientTransport.onmessage = (msg) => {
    const frame = msg as { id?: number; method?: string; params?: unknown; result?: unknown; error?: { code?: number; message?: string } }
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
      void clientTransport.send({
        jsonrpc: '2.0',
        id,
        method,
        ...(params === undefined ? {} : { params }),
      } as never)
    })
  }
  const notify = (method: string, params?: Record<string, unknown>): Promise<void> =>
    clientTransport.send({ jsonrpc: '2.0', method, ...(params === undefined ? {} : { params }) } as never)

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
  const pkg = JSON.parse(readFileSync(join(MCP_ROOT, 'package.json'), 'utf8')) as { version: string }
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
    }
    // 负控自证：历史写动词必须确实被正则拦住
    for (const bad of ['research_reply', 'research_cancel', 'research_create', 'research_submit', 'research_run', 'research_delete']) {
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(bad), true, `正则防空转：${bad} 必须命中`)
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
      }) as {
        instructions?: string
        capabilities?: { tools?: { listChanged?: boolean }; resources?: { listChanged?: boolean; subscribe?: boolean } }
      }
      assert.equal(init.instructions, undefined, 'initialize.instructions 必须严格省略（0 字节）')
      assert.equal(init.capabilities?.tools?.listChanged, false, 'capabilities.tools.listChanged 必须为 false')
      assert.equal(init.capabilities?.resources?.listChanged, false)
      assert.equal(init.capabilities?.resources?.subscribe, false)
      await harness.notify('notifications/initialized')

      const listed = await harness.rpc('tools/list') as {
        tools: Array<{
          name: string
          description?: string
          inputSchema: Record<string, unknown>
          outputSchema?: Record<string, unknown>
          annotations?: {
            readOnlyHint?: boolean
            destructiveHint?: boolean
            idempotentHint?: boolean
            openWorldHint?: boolean
          }
        }>
      }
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
      }) as { isError?: boolean; structuredContent?: unknown }
      assert.equal(badRes.isError, true)
      assert.equal(badRes.structuredContent, undefined, 'isError: true 时绝不得输出 structuredContent')

      const okList = await harness.rpc('tools/call', {
        name: 'research_list',
        arguments: { limit: 5 },
      }) as { isError?: boolean; structuredContent?: { total?: number; jobs?: unknown[] } }
      assert.notEqual(okList.isError, true)
      assert.equal(okList.structuredContent?.total, 0)

      // 实测只读 MCP Resources：deep-research://methods 与 deep-research://jobs
      const resList = await harness.rpc('resources/list') as { resources: Array<{ uri: string }> }
      const uris = resList.resources.map(r => r.uri)
      assert.ok(uris.includes('deep-research://methods'))
      assert.ok(uris.includes('deep-research://jobs'))

      const methodsRes = await harness.rpc('resources/read', { uri: 'deep-research://methods' }) as {
        contents: Array<{ uri: string; text?: string }>
      }
      const methodsJson = JSON.parse(methodsRes.contents[0]?.text ?? '{}') as { methods?: Array<{ id: string }> }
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
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
