// exploratory-overlay.spec.ts — 探索 overlay 组装器与资源清理生命周期状态机单测（keyless）。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { yaml } from '../../../checks/lib/test-infra/workspace-parsers.ts'
import {
  INSPECTOR_OVERLAY_ENTRIES,
  INSPECTOR_OVERLAY_PACKAGES,
  buildExploratoryOverlay,
  runExploratoryLifecycle,
} from '../../../checks/lib/harness/exploratory-overlay.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')

interface OverlayEntry {
  readonly id?: string
  readonly name?: string
  readonly disabled?: boolean
  readonly config?: Readonly<Record<string, unknown>>
  readonly insert?: readonly OverlayEntry[]
}

interface YamlParser {
  parse(text: string, opts?: { readonly logLevel?: 'error' | 'warn' | 'debug' | 'silent' }): unknown
}

function isYamlParser(value: unknown): value is YamlParser {
  return typeof value === 'object' && value !== null && 'parse' in value && typeof value.parse === 'function'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

function toOverlayEntry(raw: unknown): OverlayEntry {
  if (!isRecord(raw)) return {}
  let insert: OverlayEntry[] | undefined
  if (isUnknownArray(raw.insert)) {
    insert = raw.insert.map(toOverlayEntry)
  }
  return {
    ...(typeof raw.id === 'string' ? { id: raw.id } : {}),
    ...(typeof raw.name === 'string' ? { name: raw.name } : {}),
    ...(typeof raw.disabled === 'boolean' ? { disabled: raw.disabled } : {}),
    ...(isRecord(raw.config) ? { config: raw.config } : {}),
    ...(insert === undefined ? {} : { insert }),
  }
}

function parseOverlayArray(text: string, opts?: { readonly logLevel?: 'error' }, message?: string): OverlayEntry[] {
  const parserCandidate: unknown = yaml
  if (!isYamlParser(parserCandidate)) throw new Error('yaml parser unavailable')
  const parsed: unknown = opts === undefined ? parserCandidate.parse(text) : parserCandidate.parse(text, opts)
  assert.ok(isUnknownArray(parsed), message ?? 'YAML 解析结果必须是数组')
  return parsed.map(toOverlayEntry)
}

test('INSPECTOR_OVERLAY_PACKAGES 与 tools/channel/boot-run-body.sh 双向同源对账（零漂移）', () => {
  const bootBody = readFileSync(join(ROOT, 'tools/channel/boot-run-body.sh'), 'utf8')
  const match = bootBody.match(/# BEGIN dev-inspector-block([\s\S]*?)# END dev-inspector-block/)
  assert.ok(match !== null && match[1] !== undefined, 'boot-run-body.sh 必须包含 dev-inspector-block')
  const parsed = parseOverlayArray(match[1], undefined, 'dev-inspector-block 必须是有效 YAML 数组')
  const bootNames = parsed.map(entry => entry.name)
  const bootIds = parsed.map(entry => entry.id)
  assert.deepEqual([...INSPECTOR_OVERLAY_PACKAGES], bootNames)
  assert.deepEqual(INSPECTOR_OVERLAY_ENTRIES.map(e => e.id), bootIds)
  const afterBlock = bootBody.slice(bootBody.indexOf('# END dev-inspector-block'))
  assert.match(afterBlock, /\n- id: session-log-download\n  disabled: false\n/, 'DSH_DEV_INSPECTOR 模式必须同步重开 session-log-download')
})

test('buildExploratoryOverlay：基于真实 research.overlay.yml 精确剥离 locale 与追加 inspector，并产出合法 YAML', () => {
  const raw = readFileSync(join(ROOT, 'tools/record/research.overlay.yml'), 'utf8')

  // 默认透传不破坏原文件
  const untouched = buildExploratoryOverlay(raw)
  assert.equal(untouched, raw)

  // allowMutableLocale=true 仅剥离顶层 - id: locale 块，保留邻近配置
  const mutable = buildExploratoryOverlay(raw, { allowMutableLocale: true })
  const mutableDocs = parseOverlayArray(mutable, { logLevel: 'error' })
  assert.equal(mutableDocs.some(item => item.id === 'locale'), false, '顶层 - id: locale 必须被剥离')
  assert.equal(mutableDocs.some(item => item.id === 'ui-chat'), true, '前邻 ui-chat 不得受损')
  assert.equal(mutableDocs.some(item => item.id === 'agent-preset-registry'), true, '后邻 agent-preset-registry 不得受损')

  // allowMutableLocale 负控：输入不含 - id: locale 必须 fail-loud
  assert.throws(
    () => buildExploratoryOverlay('- id: ui-chat\n  disabled: false\n', { allowMutableLocale: true }),
    /locale/,
  )

  // inspector=true + allowMutableLocale=true 组合产出合法 YAML 且含三合一观测栈
  const combined = buildExploratoryOverlay(raw, { allowMutableLocale: true, inspector: true })
  const combinedDocs = parseOverlayArray(combined, { logLevel: 'error' })
  assert.equal(combinedDocs.some(item => item.id === 'locale'), false)
  const insertedEntries = combinedDocs.flatMap(item => item.insert ?? [])
  for (const pkg of INSPECTOR_OVERLAY_PACKAGES) {
    assert.ok(
      insertedEntries.some(entry => entry.name === pkg),
      `组合 overlay 必须包含 ${pkg}`,
    )
  }
  const inspectorEntry = insertedEntries.find(entry => entry.id === 'experimental-inspector')
  assert.equal(inspectorEntry?.disabled, false)
  assert.equal(inspectorEntry?.config?.captureFetch, true)
  assert.equal(
    combinedDocs.some(item => item.id === 'session-log-download' && item.disabled === false),
    true,
    'inspector=true 必须重开 session-log-download 以支持 /api/session.export',
  )
  assert.equal(
    mutableDocs.some(item => item.id === 'session-log-download' && item.disabled === false),
    false,
    '未启 inspector 时不得提前放开 session-log-download',
  )
})

test('runExploratoryLifecycle：portAttempts > 1 时遇 EADDRINUSE 自动重选空闲端口并清理最终端口', async () => {
  const trace: string[] = []
  const ports = [42001, 42002]
  const retries: Array<{ port: number; attempt: number; attempts: number }> = []
  const result = await runExploratoryLifecycle(
    {
      portAttempts: 3,
      onPortRetry: (info) => { retries.push(info) },
      pickPort: async () => {
        const p = ports.shift() ?? 42009
        trace.push(`pick:${p}`)
        return p
      },
      bootServer: async (port) => {
        trace.push(`boot:${port}`)
        if (port === 42001) throw new Error('listen EADDRINUSE: address already in use')
        return { base: `http://127.0.0.1:${port}` }
      },
      launchBrowser: async (srv) => { trace.push(`launch:${srv.base}`); return { browser: { id: 'b' }, ctx: { port: 42002 } } },
      closeBrowser: async () => { trace.push('closeBrowser') },
      stopServer: async () => { trace.push('stopServer') },
      reclaimPort: async (port) => { trace.push(`reclaim:${port}`) },
    },
    async (ctx) => { trace.push(`fn:${ctx.port}`); return 'recovered' },
  )
  assert.equal(result, 'recovered')
  assert.deepEqual(retries, [{ port: 42001, attempt: 1, attempts: 3 }])
  assert.deepEqual(trace, ['pick:42001', 'boot:42001', 'pick:42002', 'boot:42002', 'launch:http://127.0.0.1:42002', 'fn:42002', 'closeBrowser', 'stopServer', 'reclaim:42002'])

  // 负控 1：全部重试均 EADDRINUSE → 不得调用 reclaimPort（防止误杀占用该端口的并发宿主）
  {
    const reclaimCalls: number[] = []
    const portsExhausted = [42101, 42102, 42103]
    await assert.rejects(
      runExploratoryLifecycle(
        {
          portAttempts: 3,
          pickPort: async () => portsExhausted.shift() ?? 42199,
          bootServer: async () => { throw new Error('listen EADDRINUSE: address already in use') },
          launchBrowser: async () => { throw new Error('unreachable') },
          closeBrowser: async () => {},
          stopServer: async () => {},
          reclaimPort: async (port) => { reclaimCalls.push(port) },
        },
        async () => 'never',
      ),
      /EADDRINUSE/,
    )
    assert.deepEqual(reclaimCalls, [], 'EADDRINUSE 耗尽时不得对竞争者持有的端口调用 reclaimPort')
  }

  // 负控 2：首轮 EADDRINUSE 后二轮 pickPort 抛错 → 不得回收首轮竞争者端口
  {
    const reclaimCalls: number[] = []
    let picks = 0
    await assert.rejects(
      runExploratoryLifecycle(
        {
          portAttempts: 3,
          pickPort: async () => {
            picks += 1
            if (picks === 1) return 42201
            throw new Error('no more free ports')
          },
          bootServer: async () => { throw new Error('listen EADDRINUSE: address already in use') },
          launchBrowser: async () => { throw new Error('unreachable') },
          closeBrowser: async () => {},
          stopServer: async () => {},
          reclaimPort: async (port) => { reclaimCalls.push(port) },
        },
        async () => 'never',
      ),
      /no more free ports/,
    )
    assert.deepEqual(reclaimCalls, [], 'EADDRINUSE 后 pickPort 失败时不得回收未成功接管的端口')
  }

  // 对照：非 EADDRINUSE（如启动超时）不重选且仍须调用 reclaimPort 回收自身半启子进程
  {
    const reclaimCalls: number[] = []
    const bootCalls: number[] = []
    await assert.rejects(
      runExploratoryLifecycle(
        {
          portAttempts: 3,
          pickPort: async () => 42301,
          bootServer: async (port) => {
            bootCalls.push(port)
            throw new Error('boot timeout')
          },
          launchBrowser: async () => { throw new Error('unreachable') },
          closeBrowser: async () => {},
          stopServer: async () => {},
          reclaimPort: async (port) => { reclaimCalls.push(port) },
        },
        async () => 'never',
      ),
      /boot timeout/,
    )
    assert.deepEqual(bootCalls, [42301])
    assert.deepEqual(reclaimCalls, [42301])
  }
})

test('runExploratoryLifecycle：正常路径与四类异常路径下 100% 按序清理资源且不吞主错误', async () => {
  // 1) 正常路径
  {
    const trace: string[] = []
    const result = await runExploratoryLifecycle(
      {
        pickPort: async () => { trace.push('pickPort'); return 41001 },
        bootServer: async (port) => { trace.push(`boot:${port}`); return { child: { pid: 10 }, token: 't', base: `http://127.0.0.1:${port}` } },
        launchBrowser: async (srv) => { trace.push(`launch:${srv.base}`); return { browser: { id: 'b1' }, ctx: { ok: true } } },
        closeBrowser: async () => { trace.push('closeBrowser') },
        stopServer: async () => { trace.push('stopServer') },
        reclaimPort: async (port) => { trace.push(`reclaim:${port}`) },
      },
      async (ctx) => {
        trace.push(`fn:${ctx.ok}`)
        return 'done-val'
      },
    )
    assert.equal(result, 'done-val')
    assert.deepEqual(trace, ['pickPort', 'boot:41001', 'launch:http://127.0.0.1:41001', 'fn:true', 'closeBrowser', 'stopServer', 'reclaim:41001'])
  }

  // 2) 回调 fn 抛错 + closeBrowser 同时抛错：仍执行 stopServer 与 reclaimPort，并保留 fn 主错误
  {
    const trace: string[] = []
    await assert.rejects(
      () => runExploratoryLifecycle(
        {
          pickPort: async () => 41002,
          bootServer: async () => ({ child: { pid: 20 }, token: 't', base: 'http://127.0.0.1:41002' }),
          launchBrowser: async () => ({ browser: { id: 'b2' }, ctx: {} }),
          closeBrowser: async () => { trace.push('closeBrowser-boom'); throw new Error('cleanup close failed') },
          stopServer: async () => { trace.push('stopServer') },
          reclaimPort: async (port) => { trace.push(`reclaim:${port}`) },
        },
        async () => { throw new Error('primary assertion boom') },
      ),
      /primary assertion boom/,
    )
    assert.deepEqual(trace, ['closeBrowser-boom', 'stopServer', 'reclaim:41002'])
  }

  // 3) launchBrowser 抛错：跳过 closeBrowser，必执行 stopServer + reclaimPort
  {
    const trace: string[] = []
    await assert.rejects(
      () => runExploratoryLifecycle(
        {
          pickPort: async () => 41003,
          bootServer: async () => ({ child: { pid: 30 }, token: 't', base: 'http://127.0.0.1:41003' }),
          launchBrowser: async () => { throw new Error('chromium failed') },
          closeBrowser: async () => { trace.push('closeBrowser') },
          stopServer: async () => { trace.push('stopServer') },
          reclaimPort: async (port) => { trace.push(`reclaim:${port}`) },
        },
        async () => 'never',
      ),
      /chromium failed/,
    )
    assert.deepEqual(trace, ['stopServer', 'reclaim:41003'])
  }

  // 4) bootServer 抛错：跳过 closeBrowser / stopServer，必执行 reclaimPort
  {
    const trace: string[] = []
    await assert.rejects(
      () => runExploratoryLifecycle(
        {
          pickPort: async () => 41004,
          bootServer: async () => { throw new Error('boot timeout') },
          launchBrowser: async () => ({ browser: {}, ctx: {} }),
          closeBrowser: async () => { trace.push('closeBrowser') },
          stopServer: async () => { trace.push('stopServer') },
          reclaimPort: async (port) => { trace.push(`reclaim:${port}`) },
        },
        async () => 'never',
      ),
      /boot timeout/,
    )
    assert.deepEqual(trace, ['reclaim:41004'])
  }

  // 5) 回调成功但清理抛错：fail-loud 不静默吞掉清理故障
  {
    await assert.rejects(
      () => runExploratoryLifecycle(
        {
          pickPort: async () => 41005,
          bootServer: async () => ({ child: { pid: 50 }, token: 't', base: 'http://127.0.0.1:41005' }),
          launchBrowser: async () => ({ browser: { id: 'b5' }, ctx: {} }),
          closeBrowser: async () => {},
          stopServer: async () => {},
          reclaimPort: async () => { throw new Error('port stuck') },
        },
        async () => 'ok',
      ),
      /port stuck/,
    )
  }
})
