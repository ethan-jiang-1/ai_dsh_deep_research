#!/usr/bin/env node
// demo-showcase.ts — 3 分钟零 Key 深度研究标杆示范通道（operate: run）。
// 零 API Key、零污染日用 ~/.dsh 或仓内 research-workspace：把 tests/fixtures/showcase-home
// materialize 到 runtime/smoke-workspace/showcase-{home,workspace}，以源码域 overlay + agent-team
// 启动隔离 DSH Web 服务，幂等注册示范工作区并打印可立即体验 5 个 Signature Moments 的带 token URL。
//
// 用法：
//   pnpm demo                       # 启动并在终端打印带 token URL + 3 分钟体验清单（前台常驻，Ctrl-C 回收）
//   node tools/channel/demo-showcase.ts --port 3120 --no-open
//   node tools/channel/demo-showcase.ts --check   # 验通 materialize → 启动 → auth → 注册工作区后自动退出 0
import type { ChildProcess } from 'node:child_process'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isRecord } from '../../checks/lib/shared/unknown-readers.ts'
import { pickFreePort } from '../../checks/lib/harness/port-reclaim.ts'
import { bootOnFreePort } from '../../checks/lib/shared/boot-port.ts'
import { projectKey } from '../../checks/lib/shared/workspace-root.ts'
import { authenticate, bootWeb, makeRpc } from '../../checks/lib/shared/web-harness.ts'
import { copyTree, encodeSessionLog } from '../../checks/smoke/client-load-seed.support.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const COLD_MS = 2 * 60 * 60_000
const BOOT_TIMEOUT_MS = 120_000
const KEY_ENVS = ['DEEPSEEK_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'DSH_API_KEY']
const showcaseRpc = makeRpc({
  prefix: 'showcase-',
  errorOf: (endpoint, body) => `demo-showcase: ${endpoint} 失败：${JSON.stringify(body).slice(0, 200)}`,
})

/** 首个非空字符串候选（非字符串/空串跳过；全缺 → ''）。 */
function firstStringOf(...values: readonly unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value !== '') return value
  }
  return ''
}

/**
 * 解析命令行参数。
 */
function parseArgs(argv: string[]): { port: number | null, openBrowser: boolean, checkOnly: boolean, fixturePath: string } {
  let port: number | null = null
  let openBrowser = true
  let checkOnly = false
  let fixturePath = join(ROOT, 'tests', 'fixtures', 'showcase-home')
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]
    if (token === '--no-open') openBrowser = false
    else if (token === '--check') { checkOnly = true; openBrowser = false }
    else if (token === '--port' && argv[i + 1] !== undefined) {
      const n = Number(argv[++i])
      if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`demo-showcase: 非法端口 ${argv[i]}`)
      port = n
    } else if (token === '--fixture' && argv[i + 1] !== undefined) {
      fixturePath = resolve(argv[++i] ?? '')
    } else if (token === '--help' || token === '-h') {
      console.log('用法：node tools/channel/demo-showcase.ts [--port <n>] [--no-open] [--check] [--fixture <dir>]')
      process.exit(0)
    }
  }
  return { port, openBrowser, checkOnly, fixturePath }
}

/**
 * 将示范夹具 materialize 到独立隔离运行区。
 */
function materializeShowcase(fixtureDir: string): { home: string, workspace: string, group: string, overlayPath: string, sessionIds: string[] } {
  const home = join(ROOT, 'runtime', 'smoke-workspace', 'showcase-home')
  const wsRoot = join(ROOT, 'runtime', 'smoke-workspace', 'showcase')
  const workspace = join(wsRoot, 'research-workspace')
  const srcWs = join(fixtureDir, 'workspace', 'research-workspace')
  const srcSessions = join(fixtureDir, 'sessions')
  if (!existsSync(srcWs) || !existsSync(srcSessions)) {
    throw new Error(`demo-showcase: 示范夹具不完整（${fixtureDir}），需要 workspace/research-workspace 与 sessions/`)
  }

  rmSync(home, { recursive: true, force: true })
  rmSync(wsRoot, { recursive: true, force: true })
  mkdirSync(home, { recursive: true })
  const replacements = { __WORKSPACE__: workspace, __REPO_ROOT__: ROOT }
  copyTree(srcWs, workspace, replacements)

  const group = projectKey(workspace)
  const coldTime = new Date(Date.now() - COLD_MS)
  const sessionIds: string[] = []
  for (const ent of readdirSync(srcSessions, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue
    const rawLog = join(srcSessions, ent.name, 'session.v4.jsonl')
    if (!existsSync(rawLog)) continue
    let text = readFileSync(rawLog, 'utf8')
    for (const [key, val] of Object.entries(replacements)) text = text.split(key).join(val)
    const targetDir = join(home, 'sessions', group, ent.name)
    mkdirSync(targetDir, { recursive: true })
    const zstdPath = join(targetDir, 'session.v4.jsonl.zstd')
    writeFileSync(zstdPath, encodeSessionLog(text))
    utimesSync(zstdPath, coldTime, coldTime)
    sessionIds.push(ent.name)
  }

  const overlayPath = join(ROOT, 'runtime', 'smoke-workspace', 'showcase.overlay.yml')
  const baseOverlay = join(ROOT, 'tools', 'record', 'research.overlay.yml')
  writeFileSync(overlayPath, readFileSync(baseOverlay, 'utf8'), 'utf8')
  return { home, workspace, group, overlayPath, sessionIds }
}

/**
 * 清理子进程组。
 */
function killGroup(child: ChildProcess | null): void {
  if (child === null || child.pid === undefined) return
  try { process.kill(-child.pid, 'SIGTERM') } catch { /* 进程组已退出 */ }
}

/**
 * 用 token 换 cookie，幂等登记示范工作区并预热预载会话的 Host 投影缓存（零激活 LLM）。
 */
async function bootstrapWorkspace(base: string, token: string, workspace: string, sessionIds: readonly string[]): Promise<{ cookie: string, workspaceId: string }> {
  const cookie = await authenticate(base, token)
  const wsVal = await showcaseRpc(base, cookie, 'workspace/create', { request: { path: workspace } })
  for (const sid of sessionIds) {
    await showcaseRpc(base, cookie, 'session/projections', { request: { sessionId: sid } }).catch(() => undefined)
  }
  const wsRecord = isRecord(wsVal) ? wsVal : null
  const wsNested = wsRecord !== null && isRecord(wsRecord.workspace) ? wsRecord.workspace : null
  const workspaceId = firstStringOf(wsNested?.workspaceId, wsRecord?.workspaceId, wsRecord?.id)
  return { cookie, workspaceId }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const bin = join(ROOT, 'vendor', 'dsh', 'apps', 'cli', 'src', 'bin.ts')
  const clientBundle = join(ROOT, 'packages', 'deep-research-pack', 'lib', 'client.js')
  if (!existsSync(bin)) {
    console.error('demo-showcase: 缺少 vendor/dsh 源码，请先执行 git submodule update --init vendor/dsh')
    process.exit(2)
  }
  if (!existsSync(clientBundle)) {
    console.error('demo-showcase: 缺少 pack 构建产物，请先执行 pnpm build')
    process.exit(2)
  }

  const mat = materializeShowcase(opts.fixturePath)

  const env: NodeJS.ProcessEnv = Object.fromEntries(
    Object.entries({ ...process.env, DSH_HOME: mat.home, DEEP_RESEARCH_WORKSPACE: mat.workspace })
      .filter(([key]) => !KEY_ENVS.includes(key)),
  )

  let activeChild: ChildProcess | null = null
  const cleanup = (): void => {
    if (activeChild !== null) {
      killGroup(activeChild)
      activeChild = null
    }
  }
  process.on('SIGINT', () => { cleanup(); process.exit(0) })
  process.on('SIGTERM', () => { cleanup(); process.exit(0) })

  try {
    const booted = await bootOnFreePort({
      explicitPort: opts.port,
      pick: pickFreePort,
      attempts: 3,
      onRetry: (info) => {
        console.error(`demo-showcase: 端口 ${info.port} 被抢占（${info.attempt}/${info.attempts}），重选空闲端口`)
      },
      boot: (candidate) => bootWeb({
        bin,
        cwd: ROOT,
        profile: 'web',
        patchPath: mat.overlayPath,
        port: candidate,
        env,
        timeoutMs: BOOT_TIMEOUT_MS,
        tailChars: 800,
        detached: true,
        onSpawn: (spawned) => { activeChild = spawned },
        onFailure: (spawned) => {
          killGroup(spawned)
          if (activeChild === spawned) activeChild = null
        },
      }),
    })
    const port = booted.port
    const child = booted.value.child
    const token = booted.value.token
    const base = `http://127.0.0.1:${port}`
    const url = `${base}/?token=${token}`
    const { workspaceId } = await bootstrapWorkspace(base, token, mat.workspace, mat.sessionIds)

    if (opts.checkOnly) {
      console.log(`demo-showcase: CHECK PASS（port=${port} · sessions=${mat.sessionIds.length} · workspaceId=${workspaceId.slice(0, 8)}）`)
      cleanup()
      process.exit(0)
    }

    console.log('')
    console.log('====================================================================')
    console.log('  Sousa Deep Research · 3 分钟零 Key 标杆示范通道已就绪')
    console.log(`  URL: ${url}`)
    console.log(`  隔离工作区: ${mat.workspace}`)
    console.log(`  预载会话: ${mat.sessionIds.join(', ')}（无 API Key，零调用外部模型）`)
    console.log('====================================================================')
    console.log('推荐 3 分钟体验清单（5 个 Signature Moments）：')
    console.log('  [S1] 新建空白会话：观察去编程壳首屏、开题默认胶囊与意图起题卡')
    console.log('  [S2] 观察左栏状态标：绿标(已交付) 与琥珀标(待拍板)，点开状态页、推理脉络与质量雷达格下钻证据卡')
    console.log('  [S3] 点击「专注阅读」切全屏：体验三栏布局、150ms 悬停溯源与「核查」风险筛选')
    console.log('  [S4] 在输入框键入 /lens、/method、/research-defaults、/hub 或 @ 查看指令流与引用胶囊，或按 Cmd/Ctrl+Shift+D 开方法库')
    console.log('  [S5] 体验左栏顶级入口与底部档案：顶部直开「方法库」/「开题默认」弹窗，底部展开「研究档案」（补位/全部 + HoverCard 预览）')
    console.log('按 Ctrl-C 停止并回收服务进程。')

    if (opts.openBrowser && process.platform === 'darwin') {
      spawn('open', [url], { stdio: 'ignore', detached: true }).unref()
    }
    await new Promise((resolveExit) => { child.on('exit', resolveExit) })
  } catch (err) {
    cleanup()
    console.error(err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}

void main()
