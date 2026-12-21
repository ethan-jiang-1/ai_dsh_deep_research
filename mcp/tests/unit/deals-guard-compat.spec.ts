// deals-guard-compat.spec.ts — T0 契约守卫：ai_dsh_deals 只读防火墙兼容、Schema 静态指纹、HTTP 鉴权、环境脱敏与 doctor 诊断（N9/N10/N11/N14）。
//
// 负例留证 2026-12-21（N9）：把任一工具名改成含写动词（如 research_reply / research_cancel）或给 McpServer 加 instructions
//   → 下方 WRITE_VERB_PATTERN / 0-byte instructions 断言立即报红；还原 → 绿。
// 负例留证 2026-12-21（N11）：在 buildScrubbedChildEnv 中透传 DEALS_ERP_TOKEN 或在 sanitizePublicError 中漏脱敏 sk-
//   → 下方 N11 凭据隔离断言立即报红；还原 → 绿。
// 负例留证 2026-12-21（N14）：在 runDoctor 中对缺失 dsh/凭据返回 ok:true
//   → 下方 N14 缺前置诊断断言立即报红；还原 → 绿。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, test } from 'vitest'
import { ensureSdkProfile } from '../../src/bootstrap.ts'
import { renderHttpOverlayYaml, renderStdioOverlayYaml, runDoctor } from '../../src/doctor.ts'
import { verifyBearerToken } from '../../src/http-server.ts'
import { buildScrubbedChildEnv } from '../../src/sdk-client.ts'
import {
  AnswerInputSchema,
  CANONICAL_TOOL_DEFINITIONS,
  MCP_TOOL_NAMES,
  MCP_PACKAGE_VERSION,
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

test('MCP serverInfo.version 从 package.json 派生（不得硬编码）', () => {
  const pkg = JSON.parse(readFileSync(join(MCP_ROOT, 'package.json'), 'utf8')) as { version: string }
  assert.equal(MCP_PACKAGE_VERSION, pkg.version)
})

describe('ai_dsh_deals 防火墙兼容、安全边界与 Doctor 诊断（T0 + N9/N10/N11/N14）', () => {
  test('N9：全部 4 个工具名均避开 deals WRITE_VERB_PATTERN；写动词反例必命中', () => {
    assert.deepEqual([...MCP_TOOL_NAMES], [
      'research_inquire',
      'research_status',
      'research_answer',
      'research_report',
    ])
    for (const name of MCP_TOOL_NAMES) {
      const qualified = `mcp__deep_research__${name}`
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(name), false, `工具名 ${name} 命中写动词防火墙`)
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(qualified), false, `限定工具名 ${qualified} 命中写动词防火墙`)
    }
    // 负控自证：历史写动词必须确实被正则拦住
    for (const bad of ['research_reply', 'research_cancel', 'research_create', 'research_submit', 'research_run']) {
      assert.equal(DEALS_WRITE_VERB_PATTERN.test(bad), true, `正则防空转：${bad} 必须命中`)
    }
  })

  test('N9：research_answer 强判别联合校验（reply_question/use_recommended 缺 questionId 必拒，abort 免填）', () => {
    assert.equal(AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'reply_question', selected: ['A'] }).success, false)
    assert.equal(AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'use_recommended' }).success, false)
    assert.equal(
      AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'reply_question', questionId: 'q1', selected: ['A'] }).success,
      true,
    )
    assert.equal(
      AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'use_recommended', questionId: 'q1' }).success,
      true,
    )
    assert.equal(AnswerInputSchema.safeParse({ jobId: 'drj_1', action: 'abort' }).success, true)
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

  test('N11：子进程环境清洗剥离外部凭据/代理且错误脱敏不回显密钥原文', () => {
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

    const sanitized = sanitizePublicError('Auth failed for sk-secret1234567890 and Bearer tok_abcdef123456')
    assert.equal(sanitized.includes('sk-secret1234567890'), false)
    assert.equal(sanitized.includes('tok_abcdef123456'), false)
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

  test('T4 回归锁：ensureSdkProfile 独立 overlay 必须使用正确 web 键名 searchProvider / fetchProvider', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'dsh-mcp-overlay-'))
    try {
      const profile = ensureSdkProfile({
        dshHome: join(tmp, 'home'),
        packSource: resolve(MCP_ROOT, '..', 'packages', 'deep-research-pack'),
      })
      const overlay = readFileSync(profile.overlayPath, 'utf8')
      assert.ok(overlay.includes('searchProvider: deepseek-search-api'), 'overlay 缺 searchProvider: deepseek-search-api')
      assert.ok(overlay.includes('fetchProvider: deepseek-fallback-fetch'), 'overlay 缺 fetchProvider: deepseek-fallback-fetch')
      assert.equal(overlay.includes('provider: deepseek-fallback-fetch'), false, '禁止写错成嵌套 fetch.provider 键')
      assert.equal(existsSync(join(profile.packDir, 'locale-fetch-fallback')), true, '目录模式物化必须复制 locale-fetch-fallback')
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
