#!/usr/bin/env node
/**
 * boot-consumer-dsh.ts — 消费者侧真实 DSH `@deepseek-ai/dsh-mcp-client` + `@deepseek-ai/dsh-mcp-resources` 挂载与往返验证脚本（V2）。
 *
 * 在独立隔离目录里挂载真实 `ToolRuntime`、`NativeToolRegistry`、`CredentialProvider`、`McpResourceRuntime` 与 `@deepseek-ai/dsh-mcp-client`
 * （与 `deals-butler.overlay.yml` 同款 `expandTemplates: true` + `${credential:DEEPSEEK_API_KEY}` + `maxInstructionBytes: 1`），
 * 断言：
 *   1. `failOnStartupError: true` 下真正完成子进程拉起、`${credential:...}` 模板解析与工具/资源同步（绝不空转）；
 *   2. `ctx.tools.getAll()` 注册了全部 5 个 `mcp__deep_research__research_*` 安全动词工具与 3 个只读资源工具（`list_mcp_resources` / `list_mcp_resource_templates` / `read_mcp_resource`）；
 *   3. 经真实 `ctx.tools.execute` 完成 `research_inquire → research_status(waitSeconds=10) → research_report(view="brief") → research_list → read_mcp_resource` 端到端往返。
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import PersistedSessionDataService from '../../vendor/dsh/packages/session/session-data-persisted/src/index.ts'
import SessionProjectionRegistry from '../../vendor/dsh/packages/session/session-projection/src/index.ts'
import SystemPrompt from '../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import ToolRuntime from '../../vendor/dsh/packages/core/tools/src/index.ts'
import * as NativeToolRegistry from '../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import { CredentialProvider } from '../../vendor/dsh/packages/credentials/credentials/src/index.ts'
import type {
  CredentialInfo,
  CredentialRecord,
  CredentialRecordEntry,
  CredentialRecordInfo,
  CredentialRef,
  ResolvedCredential,
} from '../../vendor/dsh/packages/credentials/credentials/src/index.ts'
import { ToolCallId } from '../../vendor/dsh/packages/llm/llm/src/index.ts'
import McpResourceRuntime from '../../vendor/dsh/packages/mcp/mcp-resources/src/index.ts'
import * as McpClientPlugin from '../../vendor/dsh/packages/mcp/mcp-client/src/index.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const MCP_ROOT = resolve(HERE, '..')
const ENTRY_JS = join(MCP_ROOT, 'lib', 'index.js')

class FixtureCredentials extends CredentialProvider {
  readonly values = new Map<string, string>([['DEEPSEEK_API_KEY', 'sk-consumer-fixture-key-0000']])

  resolve(ref: CredentialRef): Promise<ResolvedCredential | undefined> {
    const value = this.values.get(ref)
    return Promise.resolve(value === undefined ? undefined : { value, source: 'fixture' })
  }

  describe(): Promise<CredentialInfo> { throw new Error('unexpected credential describe') }
  set(): Promise<void> { throw new Error('unexpected credential set') }
  unset(): Promise<void> { throw new Error('unexpected credential unset') }
  readRecord(): Promise<CredentialRecord | undefined> { throw new Error('unexpected record read') }
  describeRecord(): Promise<CredentialRecordInfo> { throw new Error('unexpected record describe') }
  listRecords(): Promise<readonly CredentialRecordEntry[]> { throw new Error('unexpected record list') }
  modifyRecord(): Promise<CredentialRecord | undefined> { throw new Error('unexpected record modify') }
  deleteRecord(): Promise<void> { throw new Error('unexpected record delete') }
}

async function executeToolRaw(
  ctx: Context,
  name: string,
  args: Record<string, unknown>,
  callId: string,
): Promise<{ readonly value: unknown; readonly text: string }> {
  const batch = await ctx.tools.execute({
    signal: new AbortController().signal,
    calls: [{
      type: 'tool-call',
      id: ToolCallId(callId),
      name,
      arguments: JSON.stringify(args),
    }],
  })
  const first = batch.results[0]
  assert.ok(first !== undefined, `missing tool result for ${name}`)
  assert.equal(first.result.isError, false, `tool ${name} returned error: ${JSON.stringify(first.result)}`)
  const block = first.result.content[0] as { type?: string; text?: string } | undefined
  assert.equal(block?.type, 'text', `expected text block from ${name}`)
  return { value: first.result.value, text: block.text ?? '' }
}

async function callRegisteredTool(
  ctx: Context,
  name: string,
  args: Record<string, unknown>,
  callId: string,
): Promise<Record<string, unknown>> {
  const res = await executeToolRaw(ctx, name, args, callId)
  // 验证 DSH mcp-client 已按 outputSchema 校验并透出 structuredContent！
  const val = res.value as { structuredContent?: Record<string, unknown> } | undefined
  assert.ok(
    val?.structuredContent !== undefined && typeof val.structuredContent === 'object',
    `expected DSH mcp-client structuredContent for ${name}, got ${JSON.stringify(res.value)}`,
  )
  return val.structuredContent
}

async function main(): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), 'dsh-consumer-dsh-'))
  const ctx = new Context()
  try {
    await ctx.plugin(PersistedSessionDataService)
    await ctx.plugin(SessionProjectionRegistry)
    await ctx.plugin(SystemPrompt)
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    await ctx.plugin(FixtureCredentials)
    await ctx.plugin(McpResourceRuntime)

    const resolvedConfig = McpClientPlugin.Config({
      serverName: 'deep_research',
      transport: 'stdio',
      command: process.execPath,
      args: [ENTRY_JS, 'serve', '--stdio', '--fake-runner', '--jobs-root', join(scratch, 'jobs')],
      env: {
        DEEPSEEK_API_KEY: '${credential:DEEPSEEK_API_KEY}',
      },
      expandTemplates: true,
      failOnStartupError: true,
      maxInstructionBytes: 1,
    })
    await McpClientPlugin.apply(ctx, resolvedConfig)

    const registeredNames = ctx.tools.getAll().map(t => t.name).sort()
    for (const expected of [
      'mcp__deep_research__research_answer',
      'mcp__deep_research__research_inquire',
      'mcp__deep_research__research_list',
      'mcp__deep_research__research_report',
      'mcp__deep_research__research_status',
      'list_mcp_resources',
      'list_mcp_resource_templates',
      'read_mcp_resource',
    ]) {
      assert.ok(
        registeredNames.includes(expected),
        `expected ${expected} on ctx.tools, got: ${registeredNames.join(', ')}`,
      )
    }

    // 1. 通过真实 DSH dsh-mcp-resources 读内置方法目录
    const methodsRead = await executeToolRaw(
      ctx,
      'read_mcp_resource',
      { server: 'deep_research', uri: 'deep-research://methods' },
      'consumer-res-methods',
    )
    const methodsResVal = methodsRead.value as { contents?: Array<{ text?: string }> }
    const methodsPayload = JSON.parse(methodsResVal.contents?.[0]?.text ?? '{}') as { methods?: unknown[] }
    assert.equal(methodsPayload.methods?.length, 5, 'expected 5 built-in methods from deep-research://methods')

    // 2. 完成 inquire → status → report(brief) → list → read_mcp_resource(job report)
    const inquired = await callRegisteredTool(
      ctx,
      'mcp__deep_research__research_inquire',
      { topic: '真实 dsh-mcp-client V2 消费者往返验收课题', idempotencyKey: 'consumer-dsh-1' },
      'consumer-call-1',
    )
    const jobId = String(inquired.jobId)
    assert.ok(jobId.startsWith('drj_'), `unexpected jobId=${jobId}`)

    let status = ''
    for (let i = 0; i < 15; i += 1) {
      const st = await callRegisteredTool(
        ctx,
        'mcp__deep_research__research_status',
        { jobId, waitSeconds: 5 },
        `consumer-status-${i}`,
      )
      status = String(st.status ?? '')
      if (status === 'delivered') break
    }
    assert.equal(status, 'delivered', `expected delivered status, got ${status}`)

    const report = await callRegisteredTool(
      ctx,
      'mcp__deep_research__research_report',
      { jobId },
      'consumer-report-1',
    ) as { status?: string; view?: string; verified?: boolean; content?: string; resourceUri?: string }
    assert.equal(report.status, 'delivered')
    assert.equal(report.view, 'brief')
    assert.equal(report.verified, true)
    assert.ok((report.content ?? '').includes('Deep Research Report'), 'report content missing')

    const listed = await callRegisteredTool(
      ctx,
      'mcp__deep_research__research_list',
      { limit: 5 },
      'consumer-list-1',
    ) as { total?: number }
    assert.equal(listed.total, 1)

    const resReport = await executeToolRaw(
      ctx,
      'read_mcp_resource',
      { server: 'deep_research', uri: report.resourceUri ?? `deep-research://jobs/${jobId}/report` },
      'consumer-res-report',
    )
    const resReportVal = resReport.value as { contents?: Array<{ text?: string }> }
    assert.ok((resReportVal.contents?.[0]?.text ?? '').includes('Deep Research Report'))

    console.log('mcp:consumer-dsh PASS (real ToolRuntime + CredentialProvider + McpResourceRuntime + @deepseek-ai/dsh-mcp-client discovered 5 tools + 3 resource tools & completed round-trip)')
  } finally {
    await ctx.fiber.dispose()
    rmSync(scratch, { recursive: true, force: true })
  }
}

main().catch((error: unknown) => {
  console.error('mcp:consumer-dsh FAIL:', error)
  process.exit(1)
})
