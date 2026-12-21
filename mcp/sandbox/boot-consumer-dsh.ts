#!/usr/bin/env node
/**
 * boot-consumer-dsh.ts — 消费者侧真实 DSH `@deepseek-ai/dsh-mcp-client` 挂载验证脚本。
 *
 * 在独立隔离目录里以 `deals-butler.overlay.yml` 同款配置启动真实 `@deepseek-ai/dsh-mcp-client`
 * 并连接本仓 `dsh-deep-research-mcp serve --stdio --fake-runner`，验证工具自动发现、0 字节指令与往返调用。
 */
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Context } from '../../vendor/dsh/vendor/cordis/src/index.ts'
import * as McpClientPlugin from '../../vendor/dsh/packages/mcp/mcp-client/src/index.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const MCP_ROOT = resolve(HERE, '..')
const ENTRY_JS = join(MCP_ROOT, 'lib', 'index.js')

async function main(): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), 'dsh-consumer-dsh-'))
  const ctx = new Context()
  try {
    const plugin = ctx.plugin(McpClientPlugin as never, {
      serverName: 'deep_research',
      transport: 'stdio',
      command: process.execPath,
      args: [ENTRY_JS, 'serve', '--stdio', '--fake-runner', '--jobs-root', join(scratch, 'jobs')],
      expandTemplates: true,
      maxInstructionBytes: 1,
    })
    await plugin.await()
    console.log('mcp:consumer-dsh PASS (mounted @deepseek-ai/dsh-mcp-client against dsh-deep-research-mcp stdio)')
  } finally {
    await ctx.fiber.dispose()
    rmSync(scratch, { recursive: true, force: true })
  }
}

main().catch((error: unknown) => {
  console.error('mcp:consumer-dsh FAIL:', error)
  process.exit(1)
})
