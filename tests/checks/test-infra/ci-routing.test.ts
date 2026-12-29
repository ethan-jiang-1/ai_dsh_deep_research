// ci-routing.test.ts — 路径触发 CI 契约（2026-12-09 handoff gap）。
//
// 为什么存在：`client-ui.yml` 是唯一真 Chromium 几何门，`release.entry` 是唯一真干净室安装门；
// 只把它们写在 docs/dev-loop 的表里不够——路径过滤器或 required 聚合链一漂移，它们就会静默不跑。
// 本件把「路径 → 必跑入口」和「ci required → registry tier」两处锁成可失败契约。
//
// 红配方：删 client-ui 的 `cordis.patch.yml` / `src/startup/**` / `presets/**` / `checks/smoke/product-boot*` /
// `checks/lib/harness/**` 路径、删 `product-boot` step、删 ci 的 `release.entry` step 或 `--install-only`、
// 把 registry 的 `release.entry` 改回 dev-only → 对应断言红；逐项还原 → 绿。
// 负例留证 2026-12-22：BUG-987——从 mcp.yml 的 push/pull_request paths 删掉 vendor/dsh/**（或任一
//   helper/构建脚本路径）→ BUG-987 的对应断言红；删 mcp-contract.entry.ts 的 run 步骤 → 红；把
//   mcp-contract tier 改成 ci/nightly → 红；从 docs/testing.md 删掉 mcp-contract / mcp:sim /
//   mcp:consumer-dsh / mcp.yml 任一词 → 红；逐项还原 → 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { yaml } from '../../../checks/lib/test-infra/workspace-parsers.ts'
import { executedSmokeFiles } from '../../../checks/lib/test-infra/ci-workflow.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const read = (relative: string): string => readFileSync(join(ROOT, relative), 'utf8')
const CLIENT_UI = read('.github/workflows/client-ui.yml')
const CI = read('.github/workflows/ci.yml')

interface WorkflowEvent {
  paths?: unknown
}
interface WorkflowDoc {
  on?: Record<string, WorkflowEvent>
}

/** 读取 `on.<event>.paths`；非数组或非字符串项按缺席处理（fail-loud 交给断言）。 */
function pathsOf(text: string, event: 'push' | 'pull_request'): string[] {
  const doc = yaml.parse(text) as WorkflowDoc
  const value = doc.on?.[event]?.paths
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

const REQUIRED_CLIENT_PATHS = [
  'packages/deep-research-pack/cordis.patch.yml',
  'packages/deep-research-pack/src/startup/**',
  'packages/deep-research-pack/presets/**',
  'checks/smoke/product-boot*',
  'checks/lib/harness/**',
  'checks/lib/shared/session-log.ts',
] as const

test('client-ui 路径门：patch/startup 改动必须触发 client-load + product-boot', () => {
  for (const event of ['push', 'pull_request'] as const) {
    const paths = pathsOf(CLIENT_UI, event)
    for (const required of REQUIRED_CLIENT_PATHS) {
      assert.ok(paths.includes(required),
        `${event}.paths 缺 ${required}——patch/startup 改动会绕过真浏览器与首启门`)
    }
  }
  const executed = executedSmokeFiles(CLIENT_UI)
  assert.ok(executed.has('client-load.entry.ts'), 'client-ui.yml 没有可执行的 client-load.entry.ts')
  assert.ok(executed.has('product-boot.entry.ts'),
    'client-ui.yml 没有可执行的 product-boot.entry.ts——首启相位会静默不跑')
  assert.ok(CLIENT_UI.includes('runtime/smoke-workspace/product-boot-*'),
    'product-boot 失败现场未上传 artifact——首启红时没有可诊断材料')
})

test('ci 安装门：release.entry --install-only 必须在 required 聚合 job 内', () => {
  const executed = executedSmokeFiles(CI)
  assert.ok(executed.has('release.entry.ts'), 'ci.yml 没有可执行的 release.entry.ts——干净室安装不在 push 门')
  assert.ok(CI.includes('release.entry.ts --install-only'), 'release.entry 缺 --install-only——默认会检查模型凭据')
  const registry = JSON.parse(read('checks/smoke/registry.json')) as Record<
    string,
    { tier?: string; reason?: string }
  >
  assert.equal(registry['release.entry.ts']?.tier, 'ci',
    'release.entry 已进 push CI，registry 必须标 ci（否则 smoke-registry 双向对账会红）')
  assert.equal(registry['product-boot.entry.ts']?.tier, 'dev-only',
    'product-boot 是 client-ui 路径触发档，不得偷改成 ci/nightly（会突破 required/nightly 预算）')
  assert.match(registry['product-boot.entry.ts']?.reason ?? '', /client-ui/,
    'product-boot 的 dev-only 理由必须写清 client-ui 路径触发，不能继续写“首启手工档”')
})

const MCP = read('.github/workflows/mcp.yml')

// BUG-987：mcp-contract 入口的本地 import 闭包（2026-12-22 盘面）：
//   checks/lib/harness/{clean-room,clean-room-policy,e2e-sandbox,scripted-messages-mock,vendor-artifacts}.ts
//   checks/lib/shared/{cli-entry,env,unknown-readers}.ts · vendor/dsh/packages/core/tools/src/json-schema.ts
//   tools/build/** 与 tools/env.sh（setup-vendor / pnpm build / source tools/env.sh）
const REQUIRED_MCP_PATHS = [
  'mcp/**',
  'packages/deep-research-pack/**',
  'vendor/dsh/**',
  'checks/smoke/mcp-contract.entry.ts',
  'checks/lib/harness/**',
  'checks/lib/shared/cli-entry.ts',
  'checks/lib/shared/env.ts',
  'checks/lib/shared/unknown-readers.ts',
  'tools/build/**',
  'tools/env.sh',
  '.github/actions/setup-vendor/**',
  '.github/workflows/mcp.yml',
] as const

test('BUG-987：mcp.yml 路径门含 vendor/dsh/** 与 mcp-contract 的本地依赖；T1–T3 入口可执行', () => {
  for (const event of ['push', 'pull_request'] as const) {
    const paths = pathsOf(MCP, event)
    for (const required of REQUIRED_MCP_PATHS) {
      assert.ok(paths.includes(required),
        `${event}.paths 缺 ${required}——DSH pin 或 mcp-contract 依赖改动会绕过 T1–T3 契约`)
    }
  }
  assert.ok(executedSmokeFiles(MCP).has('mcp-contract.entry.ts'),
    'mcp.yml 没有可执行的 mcp-contract.entry.ts——T1–T3 会静默不跑')
  const registry = JSON.parse(read('checks/smoke/registry.json')) as Record<string, { tier?: string; reason?: string }>
  assert.equal(registry['mcp-contract.entry.ts']?.tier, 'dev-only',
    'mcp-contract 由 mcp.yml 路径触发承接；tier 不得改成 ci/nightly（required 3/3、nightly 13/13 预算已满）')
  assert.match(registry['mcp-contract.entry.ts']?.reason ?? '', /vendor\/dsh/,
    'dev-only 理由必须写明 vendor/dsh 路径触发')
  const docs = read('docs/testing.md')
  for (const token of ['mcp-contract', 'mcp:sim', 'mcp:consumer-dsh', 'mcp.yml']) {
    assert.ok(docs.includes(token), `docs/testing.md 未点名 ${token}——T1–T3 入口/命令不可发现`)
  }
})
