#!/usr/bin/env node
/**
 * boot-consumer-dsh.ts — 消费者侧真实 DSH `@deepseek-ai/dsh-mcp-client` 挂载与往返验证脚本。
 *
 * 在独立隔离目录里挂载真实 `ToolRuntime`、`NativeToolRegistry`、`CredentialProvider` 与 `@deepseek-ai/dsh-mcp-client`
 * （与 `deals-butler.overlay.yml` 同款 `expandTemplates: true` + `${credential:DEEPSEEK_API_KEY}` + `maxInstructionBytes: 1`），
 * 断言：
 *   1. `failOnStartupError: true` 下真正完成子进程拉起、`${credential:...}` 模板解析与工具同步（绝不空转）；
 *   2. `ctx.tools.getAll()` 注册了全部 4 个 `mcp__deep_research__research_*` 安全动词工具；
 *   3. 经真实 `ctx.tools.execute` 完成 `research_inquire → research_status → research_report` 端到端往返并拿到非空终稿。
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

async function callRegisteredTool(
  ctx: Context,
  name: string,
  args: Record<string, unknown>,
  callId: string,
): Promise<Record<string, unknown>> {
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
  return JSON.parse(block.text ?? '{}') as Record<string, unknown>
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
      'mcp__deep_research__research_report',
      'mcp__deep_research__research_status',
    ]) {
      assert.ok(
        registeredNames.includes(expected),
        `expected ${expected} on ctx.tools, got: ${registeredNames.join(', ')}`,
      )
    }

    const inquired = await callRegisteredTool(
      ctx,
      'mcp__deep_research__research_inquire',
      { topic: '真实 dsh-mcp-client 消费者往返验收课题', idempotencyKey: 'consumer-dsh-1' },
      'consumer-call-1',
    )
    const jobId = String(inquired.jobId)
    assert.ok(jobId.startsWith('drj_'), `unexpected jobId=${jobId}`)

    let status = ''
    for (let i = 0; i < 40; i += 1) {
      const st = await callRegisteredTool(
        ctx,
        'mcp__deep_research__research_status',
        { jobId },
        `consumer-status-${i}`,
      )
      status = String(st.status ?? '')
      if (status === 'delivered') break
      await new Promise(r => setTimeout(r, 25))
    }
    assert.equal(status, 'delivered', `expected delivered status, got ${status}`)

    const report = await callRegisteredTool(
      ctx,
      'mcp__deep_research__research_report',
      { jobId },
      'consumer-report-1',
    ) as { status?: string; report?: { content?: string } }
    assert.equal(report.status, 'delivered')
    assert.ok((report.report?.content ?? '').includes('Deep Research Report'), 'report content missing')

    console.log('mcp:consumer-dsh PASS (real ToolRuntime + CredentialProvider + @deepseek-ai/dsh-mcp-client discovered 4 tools & completed round-trip)')
  } finally {
    await ctx.fiber.dispose()
    rmSync(scratch, { recursive: true, force: true })
  }
}

main().catch((error: unknown) => {
  console.error('mcp:consumer-dsh FAIL:', error)
  process.exit(1)
})
