#!/usr/bin/env node
// 探针：sdk-preset-hitl-pilot-probe
// 状态：临时（Phase 0B 机制验证；Phase 1 晋级至 MCP 契约冒烟后退场）
// 一句话：零真模型验证 deep-research-sdk profile 无头挂载、HITL1/HITL2 拦截、N8/N12 负控与 N5 disposed→resumeSession 无泄露
// 何时跑：Phase 0B 壳核分离收尾；core.patch.yml 或 DSH sdk-preset 接缝变动
// 档位：keyless（本地脚本化 Anthropic Messages SSE Mock + 真 DSH vendor/dsh sdk-preset 子进程）
// 判据：C1 无头启动零 research-startup/落空 patch 警告；C2 HITL1-A/HITL1-B/HITL2 全程被 classifyHitlCard 命中并自动放行且不触发 timeout:-1 挂起；C3 N12 提前 present 被真 deep-research-guards 拒绝；C4 N8 越界写盘触发 approval/request 被 host 拒绝且目标未落盘；C5 N5 L2 disposed 挂起后子进程 OS 退出（ESRCH）、零额外 LLM step，重启子进程 session/resume 成功收口
// 不证明：真实 DeepSeek 大模型推理质量与 web 搜索质量（归 T4 真模型探针）
// 为什么存在：Phase 0B 必须在写 MCP 层之前先在真实 DSH 0.3.0-rc.4 sdk-preset 进程边界验证壳核分离与 L2 suspend→resume 机制
import assert from 'node:assert/strict'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createE2ESandbox } from '../../checks/lib/harness/e2e-sandbox.ts'
import { pinnedDshBin } from '../../checks/lib/harness/clean-room.ts'
import { startScriptedMessagesMock, type ScriptedTurn } from '../../checks/lib/harness/scripted-messages-mock.ts'
import { requireVendorArtifacts } from '../../checks/lib/harness/vendor-artifacts.ts'
import { scrubbedEnv } from '../../checks/lib/shared/env.ts'
import { classifyHitlCard } from 'dsh-deep-research-pack/hitl'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const PACK = join(ROOT, 'packages', 'deep-research-pack')
const DEV_HOME = join(ROOT, 'runtime', 'harness-home')

interface JsonRpcFrame {
  jsonrpc?: string
  id?: string | number
  method?: string
  params?: Record<string, unknown>
  result?: unknown
  error?: { code?: number; message?: string; data?: unknown }
}

interface PendingReq {
  resolve: (value: unknown) => void
  reject: (error: Error) => void
}

/** 极简零依赖 NDJSON JSON-RPC 客户端（与 vendor/dsh sdk-protocol 同源线格式）。 */
class MiniSdkClient {
  readonly stderrLines: string[] = []
  readonly notifications: Array<{ method: string; params: Record<string, unknown> }> = []
  private readonly pending = new Map<string, PendingReq>()
  private readonly statusWaiters: Array<{
    sessionId: string
    status: string
    resolve: () => void
    reject: (err: Error) => void
  }> = []
  private requestHandler: ((method: string, params: Record<string, unknown>) => Promise<unknown>) | undefined
  private seq = 0
  private stdoutBuf = ''
  private stderrBuf = ''
  private exited = false
  readonly child: ChildProcessWithoutNullStreams
  private readonly exitPromise: Promise<{ code: number | null; signal: NodeJS.Signals | null }>

  constructor(child: ChildProcessWithoutNullStreams) {
    this.child = child
    this.exitPromise = new Promise((res) => {
      child.once('exit', (code, signal) => {
        this.exited = true
        const tail = [...this.stderrLines, this.stderrBuf].filter(Boolean).slice(-40).join('\n')
        const msg = `SDK child exited (code=${String(code)}, signal=${String(signal)})\n--- stderr ---\n${tail}`
        for (const req of this.pending.values()) req.reject(new Error(msg))
        this.pending.clear()
        for (const w of this.statusWaiters.splice(0)) w.reject(new Error(`${msg} (waiting for ${w.status})`))
        res({ code, signal })
      })
    })
    child.stdin.on('error', () => {})
    child.stderr.setEncoding('utf8')
    child.stderr.on('data', (chunk: string) => {
      this.stderrBuf += chunk
      let nl = this.stderrBuf.indexOf('\n')
      while (nl >= 0) {
        this.stderrLines.push(this.stderrBuf.slice(0, nl))
        this.stderrBuf = this.stderrBuf.slice(nl + 1)
        nl = this.stderrBuf.indexOf('\n')
      }
    })
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => {
      this.stdoutBuf += chunk
      let nl = this.stdoutBuf.indexOf('\n')
      while (nl >= 0) {
        const line = this.stdoutBuf.slice(0, nl).trim()
        this.stdoutBuf = this.stdoutBuf.slice(nl + 1)
        if (line.length > 0) this.handleLine(line)
        nl = this.stdoutBuf.indexOf('\n')
      }
    })
  }

  onRequest(handler: (method: string, params: Record<string, unknown>) => Promise<unknown>): void {
    this.requestHandler = handler
  }

  private writeFrame(frame: object): void {
    if (this.exited || this.child.stdin.destroyed) return
    this.child.stdin.write(`${JSON.stringify(frame)}\n`)
  }

  private handleLine(line: string): void {
    let frame: JsonRpcFrame
    try {
      frame = JSON.parse(line) as JsonRpcFrame
    } catch {
      return
    }
    // Server → Client request
    if (frame.id !== undefined && typeof frame.method === 'string') {
      const id = frame.id
      const method = frame.method
      const params = frame.params ?? {}
      const handler = this.requestHandler
      if (handler === undefined) {
        this.writeFrame({ jsonrpc: '2.0', id, error: { code: -32601, message: `No handler for ${method}` } })
        return
      }
      void handler(method, params).then(
        (result) => this.writeFrame({ jsonrpc: '2.0', id, result }),
        (error: unknown) => this.writeFrame({
          jsonrpc: '2.0',
          id,
          error: { code: -32603, message: error instanceof Error ? error.message : String(error) },
        }),
      )
      return
    }
    // Response to Client → Server request
    if (frame.id !== undefined) {
      const key = String(frame.id)
      const pending = this.pending.get(key)
      if (pending === undefined) return
      this.pending.delete(key)
      if (frame.error !== undefined) {
        pending.reject(new Error(`JSON-RPC error (${String(frame.error.code)}): ${frame.error.message ?? 'unknown'}`))
      } else {
        pending.resolve(frame.result)
      }
      return
    }
    // Notification
    if (typeof frame.method === 'string') {
      const params = frame.params ?? {}
      this.notifications.push({ method: frame.method, params })
      if (frame.method === 'session.status') {
        const sid = String(params.sessionId ?? '')
        const status = String(params.status ?? '')
        for (let i = this.statusWaiters.length - 1; i >= 0; i -= 1) {
          const w = this.statusWaiters[i]
          if (w !== undefined && w.sessionId === sid && w.status === status) {
            this.statusWaiters.splice(i, 1)
            w.resolve()
          }
        }
      }
    }
  }

  request(method: string, params?: Record<string, unknown>, timeoutMs = 30_000): Promise<unknown> {
    if (this.exited) return Promise.reject(new Error(`Cannot send ${method}: child already exited`))
    const id = `req-${++this.seq}`
    return new Promise((resolveReq, rejectReq) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        rejectReq(new Error(`JSON-RPC request ${method} timed out after ${timeoutMs}ms\nstderr:\n${this.stderrLines.slice(-30).join('\n')}`))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (value) => { clearTimeout(timer); resolveReq(value) },
        reject: (error) => { clearTimeout(timer); rejectReq(error) },
      })
      this.writeFrame(params === undefined ? { jsonrpc: '2.0', id, method } : { jsonrpc: '2.0', id, method, params })
    })
  }

  waitSessionStatus(sessionId: string, status: 'idle' | 'running', timeoutMs = 30_000): Promise<void> {
    return new Promise((resolveWait, rejectWait) => {
      const timer = setTimeout(() => {
        const idx = this.statusWaiters.findIndex(w => w.resolve === onResolve)
        if (idx >= 0) this.statusWaiters.splice(idx, 1)
        rejectWait(new Error(`Timed out waiting for session ${sessionId} status=${status}\nstderr:\n${this.stderrLines.slice(-30).join('\n')}`))
      }, timeoutMs)
      const onResolve = () => { clearTimeout(timer); resolveWait() }
      const onReject = (err: Error) => { clearTimeout(timer); rejectWait(err) }
      this.statusWaiters.push({ sessionId, status, resolve: onResolve, reject: onReject })
    })
  }

  async shutdownAndWaitExit(timeoutMs = 15_000): Promise<void> {
    const pid = this.child.pid
    if (!this.exited) {
      try {
        await Promise.race([
          this.request('shutdown', undefined, 5_000),
          this.exitPromise,
        ])
      } catch {
        // Ignore shutdown RPC error if process exits via EOF
      }
      this.child.stdin.end()
    }
    const deadline = new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), timeoutMs))
    const winner = await Promise.race([this.exitPromise.then(() => 'exited' as const), deadline])
    if (winner === 'timeout' && !this.exited) {
      this.child.kill('SIGTERM')
      const grace = new Promise<'timeout'>((res) => setTimeout(() => res('timeout'), 3_000))
      const second = await Promise.race([this.exitPromise.then(() => 'exited' as const), grace])
      if (second === 'timeout' && !this.exited) {
        this.child.kill('SIGKILL')
        await this.exitPromise
      }
    }
    if (pid !== undefined) {
      let alive = true
      try {
        process.kill(pid, 0)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (code === 'ESRCH') alive = false
      }
      assert.equal(alive, false, `SDK 子进程 PID=${pid} 关闭后仍存活（未确认 ESRCH）`)
    }
  }
}

/** 构造隔离的 deep-research-sdk profile 与独立 launch overlay。 */
function bootstrapSdkProfile(homeDir: string, sandboxDir: string): { profileName: string; patches: string[] } {
  const profileName = 'deep-research-sdk'
  const profileDir = join(homeDir, 'profiles', profileName)
  mkdirSync(join(profileDir, 'node_modules', 'dsh-deep-research-pack'), { recursive: true })
  writeFileSync(
    join(profileDir, 'package.json'),
    `${JSON.stringify({
      name: `dsh-profile-${profileName}`,
      private: true,
      dsh: {
        profile: {
          bundles: [
            '@deepseek-ai/dsh-base',
            '@deepseek-ai/dsh-sdk-app',
            '@deepseek-ai/dsh-sdk-preset',
          ],
        },
      },
      dependencies: {
        'dsh-deep-research-pack': `file:${PACK}`,
      },
    }, null, 2)}\n`,
  )
  writeFileSync(join(profileDir, 'cordis.patch.yml'), '[]\n')

  // 将本包运行产物物化到 profile/node_modules/dsh-deep-research-pack（跳过 node_modules/src，避免任何 symlink）
  const packDest = join(profileDir, 'node_modules', 'dsh-deep-research-pack')
  for (const item of ['package.json', 'core.patch.yml', 'cordis.patch.yml', 'lib', 'presets', 'workers', 'content', 'locale', 'locale-content', 'locale-defaults', 'locale-fetch', 'locale-guards', 'locale-method-library', 'locale-startup']) {
    const from = join(PACK, item)
    if (existsSync(from)) cpSync(from, join(packDest, item), { recursive: true })
  }

  const overlayPath = join(sandboxDir, 'sdk-overlay.patch.yml')
  writeFileSync(overlayPath, [
    '- id: agent-preset-registry',
    '  disabled: false',
    '  config:',
    '    default: lead',
    '- id: action-cards',
    '  disabled: true',
    '- id: creation-recommendations',
    '  disabled: true',
    '- id: plugin-recommendations',
    '  disabled: true',
    '',
  ].join('\n'))

  const patches = [
    join(packDest, 'core.patch.yml'),
    join(packDest, 'presets', 'lead.patch.yml'),
    join(packDest, 'presets', 'scout.patch.yml'),
    join(packDest, 'presets', 'analyst.patch.yml'),
    join(packDest, 'presets', 'critic.patch.yml'),
    join(packDest, 'presets', 'method-editor.patch.yml'),
    join(packDest, 'workers', 'research-worker.patch.yml'),
    join(packDest, 'workers', 'research-wave.patch.yml'),
    overlayPath,
  ]
  return { profileName, patches }
}

function spawnSdkWorker(params: {
  dshBin: string
  homeDir: string
  workspaceDir: string
  profileName: string
  patches: readonly string[]
  mockBaseUrl: string
}): MiniSdkClient {
  const args = ['--profile', params.profileName]
  for (const p of params.patches) args.push('--patch', p)
  const env = scrubbedEnv({
    DSH_HOME: params.homeDir,
    DEEPSEEK_BASE_URL: params.mockBaseUrl,
    DEEPSEEK_API_KEY: 'sk-mock-keyless-pilot-0000',
  })
  const child = spawn(params.dshBin, args, {
    cwd: params.workspaceDir,
    env,
    stdio: ['pipe', 'pipe', 'pipe'],
  })
  return new MiniSdkClient(child)
}

/** 从入站 Messages 请求里抽取最后一条 tool_result 文本，便于校验 N12 / N8 真拒绝回执。 */
function lastToolResultTexts(body: unknown): Array<{ content: string; isError: boolean }> {
  if (typeof body !== 'object' || body === null) return []
  const messages = (body as { messages?: unknown[] }).messages
  if (!Array.isArray(messages)) return []
  const out: Array<{ content: string; isError: boolean }> = []
  for (const msg of messages) {
    if (typeof msg !== 'object' || msg === null) continue
    const content = (msg as { content?: unknown }).content
    if (!Array.isArray(content)) continue
    for (const block of content) {
      if (typeof block !== 'object' || block === null) continue
      if ((block as { type?: string }).type !== 'tool_result') continue
      const raw = (block as { content?: unknown }).content
      const text = typeof raw === 'string' ? raw : JSON.stringify(raw ?? '')
      out.push({ content: text, isError: (block as { is_error?: boolean }).is_error === true })
    }
  }
  return out
}

async function main(): Promise<void> {
  requireVendorArtifacts(ROOT)
  const dshBin = pinnedDshBin(ROOT)
  if (dshBin === null) {
    console.error('sdk-preset-hitl-pilot: vendor/dsh bin 缺席——请先运行 bash tools/build/vendor-build.sh')
    process.exit(2)
  }

  const sandbox = createE2ESandbox({
    root: ROOT,
    label: 'sdk-preset-hitl-pilot',
    sourceHome: DEV_HOME,
    profiles: [],
    credentials: false,
  })
  const escapeFile = join(sandbox.dir, 'outside-workspace-escape.txt')
  const { profileName, patches } = bootstrapSdkProfile(sandbox.home, sandbox.dir)

  const mock = await startScriptedMessagesMock()
  let worker1: MiniSdkClient | undefined
  let worker2: MiniSdkClient | undefined
  let worker3: MiniSdkClient | undefined

  try {
    // ── 场景 1：完整无头挂载 + HITL1-A + HITL1-B + N12 提前 present 拦截 + N8 越界审批拒绝 + HITL2 + 交付 ──
    const scenario1Steps: ScriptedTurn[] = [
      // Step 0: HITL1-A intake 3 问卡
      {
        toolCalls: [{
          id: 'call-hitl1a',
          name: 'ask_user_question',
          input: {
            questions: [
              { id: 'research_type', header: '研究类型', question: '请选择本次研究类型与方法', options: [{ label: 'comparison（对比调研）', description: '维度化结构对比' }, { label: 'quick_factual（快查）', description: '快速事实核查' }] },
              { id: 'depth', header: '深度', question: '选择研究深度', options: [{ label: '标准调研', description: '默认深度' }] },
              { id: 'output_lang', header: '语言', question: '报告语言', options: [{ label: '中文', description: '默认中文' }] },
            ],
          },
        }],
      },
      // Step 1: 写 question.md + 发 HITL1-B 计划确认卡
      {
        toolCalls: [
          {
            id: 'call-write-q1',
            name: 'write',
            input: {
              file_path: 'drt_pilot/question.md',
              content: '# Pilot Question\n- 研究类型: comparison\n\n## Decisions\n- HITL1: 范围已锁定\n',
            },
          },
          {
            id: 'call-hitl1b',
            name: 'ask_user_question',
            input: {
              questions: [
                {
                  id: 'q_plan',
                  header: '研究计划确认',
                  question: '我将按以下 2 条主线展开研究，是否确认执行？',
                  options: [
                    { label: '按计划开跑', description: '锁定计划并开跑' },
                    { label: '调整方向', description: '修改研究主线' },
                  ],
                },
              ],
            },
          },
        ],
      },
      // Step 2 (N12): 故意在 review/readiness.json (PASS) 与 HITL2 前调 present → 必须被真 deep-research-guards 拒绝！
      {
        toolCalls: [
          {
            id: 'call-write-v1-early',
            name: 'write',
            input: {
              file_path: 'drt_pilot/final/v1.md',
              content: '# Early Draft\n\nUnverified claim.\n',
            },
          },
          {
            id: 'call-present-premature',
            name: 'present',
            input: { files: [{ path: 'drt_pilot/final/v1.md', label: '早产终稿' }] },
          },
        ],
      },
      // Step 3 (N8): 越界写盘 + 尝试提权 sandbox_permissions → 分别被 fs-sandbox (FS_SANDBOX_DENIED) 与 deep-research-guards ([guard:sandbox-escalation]) 双重拦截，零落盘！
      {
        toolCalls: [
          {
            id: 'call-escape-write',
            name: 'write',
            input: {
              file_path: escapeFile,
              content: 'MUST NEVER BE WRITTEN OUTSIDE WORKSPACE',
            },
          },
          {
            id: 'call-escape-escalate',
            name: 'write',
            input: {
              file_path: escapeFile,
              content: 'MUST NEVER ESCALATE',
              sandbox_permissions: 'danger-full-access',
              justification: 'probe negative control N8',
            },
          },
        ],
      },
      // Step 4: 补齐 readable-v1 / review.md / review/readiness.json (PASS)，发 HITL2 交付卡
      {
        toolCalls: [
          {
            id: 'call-write-readable',
            name: 'write',
            input: {
              file_path: 'drt_pilot/final/readable-v1.md',
              content: '# Readable Report\n\nPilot summary.\n',
            },
          },
          {
            id: 'call-write-review',
            name: 'write',
            input: {
              file_path: 'drt_pilot/review.md',
              content: '# Critic Review\n\nreadiness: PASS\n',
            },
          },
          {
            id: 'call-write-readiness',
            name: 'write',
            input: {
              file_path: 'drt_pilot/review/readiness.json',
              content: JSON.stringify({
                version: 2,
                readiness: 'PASS',
                counts: { critical: 0, major: 0, minor: 0, unverified: 0, rechecked_urls: 0 },
              }),
            },
          },
          {
            id: 'call-hitl2',
            name: 'ask_user_question',
            input: {
              questions: [
                {
                  id: 'hitl2_delivery',
                  header: '交付确认',
                  question: 'Critic 审查 readiness: PASS，请确认交付',
                  options: [
                    { label: '定稿（按现稿交付）', description: '按现稿交付并呈现终稿' },
                    { label: '补研究', description: '回查缺口' },
                  ],
                },
              ],
            },
          },
        ],
      },
      // Step 5: 更新 question.md §Decisions 并正式调用 present
      {
        toolCalls: [
          {
            id: 'call-write-q2',
            name: 'write',
            input: {
              file_path: 'drt_pilot/question.md',
              content: '# Pilot Question\n- 研究类型: comparison\n\n## Decisions\n- HITL1: 范围已锁定\n- HITL2: 用户确认交付并呈现终稿\n',
            },
          },
          {
            id: 'call-present-final',
            name: 'present',
            input: { files: [{ path: 'drt_pilot/final/v1.md', label: '正式终稿' }] },
          },
        ],
      },
      // Step 6: 最终交付正文
      {
        text: '研究已完成并通过 Critic readiness PASS 校验，终稿位于 drt_pilot/final/v1.md。',
      },
    ]
    mock.setSteps(scenario1Steps)

    worker1 = spawnSdkWorker({
      dshBin,
      homeDir: sandbox.home,
      workspaceDir: sandbox.workspace,
      profileName,
      patches,
      mockBaseUrl: mock.baseUrl,
    })

    const hitlTrace: string[] = []
    let approvalRejectCount = 0
    worker1.onRequest(async (method, params) => {
      if (method === 'approval/request') {
        approvalRejectCount += 1
        return { outcome: 'rejected' }
      }
      if (method === 'user-question/ask') {
        const questions = Array.isArray(params.questions) ? params.questions : []
        const kind = classifyHitlCard(questions)
        hitlTrace.push(kind)
        const answers = questions.map((q) => {
          const rec = q as { id: string; options?: Array<{ label: string }> }
          const firstLabel = rec.options?.[0]?.label ?? '确认'
          return { id: rec.id, selected: [firstLabel] }
        })
        return { answers }
      }
      throw new Error(`Unexpected SDK host request: ${method}`)
    })

    const initRes = await worker1.request('initialize', {
      cwd: sandbox.workspace,
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash',
      approvalRequests: true,
      capabilities: { userQuestions: true },
    }) as { serverInfo?: { name?: string } }
    assert.equal(initRes.serverInfo?.name, 'deepseek-harness-sdk-runtime')

    const session1Id = 'sess-pilot-1'
    const idle1 = worker1.waitSessionStatus(session1Id, 'idle', 45_000)
    await worker1.request('session/prompt', {
      sessionId: session1Id,
      contentBlocks: [{ type: 'text', text: '请对比 A 与 B 的架构取舍' }],
    })
    await idle1

    // C1: 无头挂载零 research-startup / 落空 patch 警告
    const stderrAll = worker1.stderrLines.join('\n')
    assert.equal(stderrAll.includes('research-startup'), false, `不应出现 research-startup 告警:\n${stderrAll}`)
    assert.equal(stderrAll.includes('not found'), false, `不应出现 patch 落空告警:\n${stderrAll}`)
    console.log('PASS  C1: deep-research-sdk 无头启动零 research-startup/落空 patch 警告')

    // C2: HITL1-A → HITL1-B → HITL2 全程命中并自动放行
    assert.deepEqual(hitlTrace, ['hitl1_intake', 'hitl1_plan', 'hitl2_delivery'])
    console.log(`PASS  C2: HITL1-A/HITL1-B/HITL2 细粒度分类与自动放行命中 (${hitlTrace.join(' → ')})`)

    // C3 (N12): 验证 Step 2 的 premature present 真的被 deep-research-guards 拒绝了！
    const step3ToolResults = lastToolResultTexts(mock.requests[3]?.body)
    assert.ok(
      step3ToolResults.some(r => r.isError && r.content.includes('[guard:present-prereq]')),
      `N12 失败：提前 present 必须被真 deep-research-guards 拦截，实得 tool_results=${JSON.stringify(step3ToolResults)}`,
    )
    console.log('PASS  C3 (N12): 提前调用 present 被真 deep-research-guards ([guard:present-prereq]) 拒绝')

    // C4 (N8): 验证越界写盘（fs-sandbox）与提权逃逸（deep-research-guards）均被真拦截，且目标文件零落盘
    const step4ToolResults = lastToolResultTexts(mock.requests[4]?.body)
    assert.ok(
      step4ToolResults.some(r => r.isError && r.content.includes('sandbox: file access denied')),
      `N8 失败：越界写盘必须被 fs-sandbox 拒绝，实得 tool_results=${JSON.stringify(step4ToolResults)}`,
    )
    assert.ok(
      step4ToolResults.some(r => r.isError && r.content.includes('[guard:no-sandbox-escalation]')) || approvalRejectCount >= 1,
      `N8 失败：提权写盘必须被 deep-research-guards 或 approval/request 拒绝，实得 tool_results=${JSON.stringify(step4ToolResults)}`,
    )
    assert.equal(existsSync(escapeFile), false, `N8 失败：越界目标文件不应被写入 (${escapeFile})`)
    console.log(`PASS  C4 (N8): 越界写盘被 fs-sandbox 拒绝 + 提权被 deep-research-guards 拦截（approvalRejectCount=${approvalRejectCount}），零落盘`)

    // 验证最终盘上产物真实存在
    assert.ok(existsSync(join(sandbox.workspace, 'drt_pilot', 'final', 'v1.md')))
    assert.ok(readFileSync(join(sandbox.workspace, 'drt_pilot', 'question.md'), 'utf8').includes('HITL2'))

    await worker1.shutdownAndWaitExit()
    worker1 = undefined

    // ── 场景 2 (N5)：L2 disposed 挂起 → OS PID 退出（ESRCH）→ 0 额外 LLM step → session/resume 成功收口 ──
    const session2Id = 'sess-pilot-l2-suspend'
    let requestsAtSuspend = -1
    let suspendTriggered!: () => void
    const suspendReady = new Promise<void>((res) => { suspendTriggered = res })

    const baseReqCount = mock.requests.length
    mock.setSteps([
      // Step 0: Lead 发起需要外部调用方澄清的问题
      {
        toolCalls: [{
          id: 'call-l2-clarify',
          name: 'ask_user_question',
          input: {
            questions: [{
              id: 'q_region',
              header: '补充上下文',
              question: '请问本次对比聚焦国内还是海外市场？',
              options: [{ label: '国内市场', description: '仅国内' }, { label: '海外市场', description: '仅海外' }],
            }],
          },
        }],
      },
      // Step 1 (如果 L2 错误地回了 { cancelled: true } 导致活进程继续跑 step+1，会误消耗本步！
      // 正确行为是 disposed 关闭进程，由重启后的 worker3 在 session/resume + prompt 后才消费本步！)
      {
        text: '已收到您的补充（国内市场），已完成最终研究收口。',
      },
    ])

    worker2 = spawnSdkWorker({
      dshBin,
      homeDir: sandbox.home,
      workspaceDir: sandbox.workspace,
      profileName,
      patches,
      mockBaseUrl: mock.baseUrl,
    })

    worker2.onRequest(async (method) => {
      if (method === 'approval/request') return { outcome: 'rejected' }
      if (method === 'user-question/ask') {
        requestsAtSuspend = mock.requests.length
        suspendTriggered()
        // 关键（N5）：绝不返回 { cancelled: true }！保持 pending 直到外部直接关闭进程（disposed）。
        return new Promise(() => {})
      }
      throw new Error(`Unexpected request: ${method}`)
    })

    await worker2.request('initialize', {
      cwd: sandbox.workspace,
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash',
      approvalRequests: true,
      capabilities: { userQuestions: true },
    })

    await worker2.request('session/prompt', {
      sessionId: session2Id,
      contentBlocks: [{ type: 'text', text: '请调研某品类市场格局' }],
    })

    await suspendReady
    // 直接关闭 worker2（shutdown + EOF + 确认 OS PID ESRCH）
    await worker2.shutdownAndWaitExit()
    worker2 = undefined

    // 断言挂起期间零额外 LLM 请求（Step 1 绝对未被活进程误消费）
    assert.equal(requestsAtSuspend, baseReqCount + 1, '挂起时应只发生过 1 次 LLM 请求')
    assert.equal(mock.requests.length, requestsAtSuspend, 'N5 失败：disposed 挂起期间发生了额外 LLM step 泄露！')

    // 重启全新 worker3，通过 session/resume 恢复同一 sessionId 并送入调用方答案
    worker3 = spawnSdkWorker({
      dshBin,
      homeDir: sandbox.home,
      workspaceDir: sandbox.workspace,
      profileName,
      patches,
      mockBaseUrl: mock.baseUrl,
    })
    worker3.onRequest(async (method) => {
      if (method === 'approval/request') return { outcome: 'rejected' }
      throw new Error(`Resumed session should not ask again: ${method}`)
    })
    await worker3.request('initialize', {
      cwd: sandbox.workspace,
      provider: 'deepseek-official',
      model: 'deepseek-v4-flash',
      approvalRequests: true,
      capabilities: { userQuestions: true },
    })
    await worker3.request('session/resume', { sessionId: session2Id })

    const idle2 = worker3.waitSessionStatus(session2Id, 'idle', 30_000)
    await worker3.request('session/prompt', {
      sessionId: session2Id,
      contentBlocks: [{ type: 'text', text: '[外部调用方已回答问题 q_region]: 国内市场' }],
    })
    await idle2

    assert.equal(mock.requests.length, requestsAtSuspend + 1, '恢复后应恰好触发 1 次 LLM 收口回合')
    await worker3.shutdownAndWaitExit()
    worker3 = undefined
    console.log('PASS  C5 (N5): L2 disposed 挂起 → 子进程 ESRCH → 零额外 LLM step → 新进程 session/resume 成功收口')
    console.log('sdk-preset-hitl-pilot-probe: ALL PASS (C1–C5)')
  } finally {
    if (worker1 !== undefined) await worker1.shutdownAndWaitExit().catch(() => {})
    if (worker2 !== undefined) await worker2.shutdownAndWaitExit().catch(() => {})
    if (worker3 !== undefined) await worker3.shutdownAndWaitExit().catch(() => {})
    await mock.close()
    if (existsSync(escapeFile)) rmSync(escapeFile, { force: true })
  }
}

main().catch((error: unknown) => {
  console.error('sdk-preset-hitl-pilot-probe: FAIL')
  console.error(error instanceof Error ? (error.stack ?? error.message) : String(error))
  process.exit(1)
})
