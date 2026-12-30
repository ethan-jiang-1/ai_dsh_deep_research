// scripted-messages-mock.ts — 可脚本化的本地 Anthropic Messages HTTP/SSE Mock 服务端（keyless）。
//
// 为什么存在：vendor/dsh 的 `startMockLlmServer` 硬编码单次 `mock-call-1`，无法驱动多步异构
// `tool_use` 序列（如 HITL1-A → write → HITL1-B → premature present → write → HITL2 → present）。
// 本模块仅依赖 `node:http`，按 vendor `llm-mock-server` 同款 Anthropic Messages SSE 帧协议回放
// 多步脚本并完整记录入站请求（供断言零额外 LLM 回合、工具结果原文与请求计数），监听 `127.0.0.1:0`
// 杜绝端口碰撞，关闭时强制断开 keep-alive 连接不挂进程。
import { createServer, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo, Socket } from 'node:net'

/** 脚本单步里的一次工具调用指令。 */
export interface ScriptedToolCall {
  readonly id?: string
  readonly name: string
  readonly input: Record<string, unknown>
}

/** 单次 `/v1/messages` 请求对应的脚本响应。 */
export interface ScriptedTurn {
  readonly text?: string
  readonly toolCalls?: readonly ScriptedToolCall[]
  readonly stopReason?: 'end_turn' | 'tool_use' | 'max_tokens'
  readonly httpStatus?: number
  readonly errorBody?: unknown
}

/** 服务端捕获到的单次入站 Messages 请求记录。 */
export interface CapturedLlmRequest {
  readonly index: number
  readonly method: string
  readonly path: string
  readonly headers: Readonly<IncomingHttpHeaders>
  readonly body: unknown
  readonly timestamp: number
  /** 连接提前断开或服务关闭时触发 abort（供 handler 立即解除等待，免悬空长定时器）。 */
  readonly signal: AbortSignal
}

/** `startScriptedMessagesMock` 配置项。 */
export interface ScriptedMessagesMockOptions {
  /** 按请求顺序消耗的脚本步骤（与 `handler` 二选一；`handler` 优先）。 */
  readonly steps?: readonly ScriptedTurn[]
  /** 动态响应处理器（可按入站消息内容/工具返回动态决断下一步）。 */
  readonly handler?: (req: CapturedLlmRequest, index: number) => ScriptedTurn | Promise<ScriptedTurn>
  /** 脚本耗尽时的回退：默认返回 500 错误 fail-loud，避免静默空转。 */
  readonly modelId?: string
}

/** 运行中的脚本化 Messages SSE Mock 句柄。 */
export interface ScriptedMessagesMockServer {
  readonly port: number
  readonly baseUrl: string
  readonly requests: CapturedLlmRequest[]
  /** 运行中重置/替换脚本步骤（多场景复用同一服务端时使用）。 */
  setSteps(steps: readonly ScriptedTurn[]): void
  setHandler(handler: ((req: CapturedLlmRequest, index: number) => ScriptedTurn | Promise<ScriptedTurn>) | undefined): void
  close(): Promise<void>
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  for await (const chunk of request) chunks.push(Buffer.from(chunk as Uint8Array))
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.length === 0) return undefined
  return JSON.parse(text) as unknown
}

function writeSseEvent(response: ServerResponse, payload: { readonly type: string; readonly [k: string]: unknown }): void {
  response.write(`event: ${payload.type}\ndata: ${JSON.stringify(payload)}\n\n`)
}

function streamTurnSse(
  response: ServerResponse,
  turn: ScriptedTurn,
  reqIndex: number,
  modelId: string,
): void {
  response.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  })
  response.flushHeaders()

  writeSseEvent(response, {
    type: 'message_start',
    message: {
      id: `msg-scripted-${reqIndex}`,
      type: 'message',
      role: 'assistant',
      model: modelId,
      content: [],
      usage: { input_tokens: 16, output_tokens: 0 },
    },
  })

  let blockIndex = 0
  if (typeof turn.text === 'string' && turn.text.length > 0) {
    writeSseEvent(response, {
      type: 'content_block_start',
      index: blockIndex,
      content_block: { type: 'text', text: '' },
    })
    writeSseEvent(response, {
      type: 'content_block_delta',
      index: blockIndex,
      delta: { type: 'text_delta', text: turn.text },
    })
    writeSseEvent(response, { type: 'content_block_stop', index: blockIndex })
    blockIndex += 1
  }

  const toolCalls = turn.toolCalls ?? []
  for (let i = 0; i < toolCalls.length; i += 1) {
    const call = toolCalls[i]
    if (call === undefined) continue
    const callId = call.id ?? `call-scripted-${reqIndex}-${i + 1}`
    const serialized = JSON.stringify(call.input)
    writeSseEvent(response, {
      type: 'content_block_start',
      index: blockIndex,
      content_block: { type: 'tool_use', id: callId, name: call.name, input: {} },
    })
    writeSseEvent(response, {
      type: 'content_block_delta',
      index: blockIndex,
      delta: { type: 'input_json_delta', partial_json: serialized },
    })
    writeSseEvent(response, { type: 'content_block_stop', index: blockIndex })
    blockIndex += 1
  }

  const stopReason = turn.stopReason ?? (toolCalls.length > 0 ? 'tool_use' : 'end_turn')
  writeSseEvent(response, {
    type: 'message_delta',
    delta: { stop_reason: stopReason, stop_sequence: null },
    usage: { output_tokens: Math.max(4, (turn.text?.length ?? 0) + toolCalls.length * 12) },
  })
  writeSseEvent(response, { type: 'message_stop' })
  response.end()
}

/**
 * 启动监听 `127.0.0.1:0` 的脚本化 Anthropic Messages SSE Mock 服务端。
 * @param options - 脚本步骤或动态处理器配置。
 * @returns 已绑定的本地服务端句柄（带 `baseUrl`、`requests` 与 `close()`）。
 */
export async function startScriptedMessagesMock(
  options: ScriptedMessagesMockOptions = {},
): Promise<ScriptedMessagesMockServer> {
  let steps: ScriptedTurn[] = [...(options.steps ?? [])]
  let handler = options.handler
  let cursor = 0
  const modelId = options.modelId ?? 'deepseek-v4-flash'
  const requests: CapturedLlmRequest[] = []
  const sockets = new Set<Socket>()
  const activeControllers = new Set<AbortController>()

  const server: Server = createServer((req, res) => {
    const reqAbort = new AbortController()
    activeControllers.add(reqAbort)
    const onClose = (): void => {
      if (!res.writableEnded) reqAbort.abort()
    }
    res.once('close', onClose)
    void (async () => {
      const urlPath = (req.url ?? '/').split('?')[0] ?? '/'
      if (req.method === 'GET' && (urlPath === '/models' || urlPath === '/v1/models')) {
        res.writeHead(200, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ data: [{ id: modelId, object: 'model' }] }))
        return
      }
      if (req.method !== 'POST' || !urlPath.endsWith('/messages')) {
        res.writeHead(404, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { type: 'not_found', message: `Unsupported route: ${req.method} ${urlPath}` } }))
        return
      }

      let body: unknown
      try {
        body = await readJsonBody(req)
      } catch (error) {
        res.writeHead(400, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { type: 'invalid_json', message: String(error) } }))
        return
      }

      const index = requests.length
      const record: CapturedLlmRequest = {
        index,
        method: req.method,
        path: urlPath,
        headers: { ...req.headers },
        body,
        timestamp: Date.now(),
        signal: reqAbort.signal,
      }
      requests.push(record)

      let turn: ScriptedTurn | undefined
      if (handler !== undefined) {
        turn = await handler(record, index)
      } else if (cursor < steps.length) {
        turn = steps[cursor]
        cursor += 1
      }

      if (reqAbort.signal.aborted || res.destroyed || res.writableEnded) {
        return
      }

      if (turn === undefined) {
        res.writeHead(500, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ error: { type: 'mock_script_exhausted', message: `Script exhausted at request #${index}` } }))
        return
      }

      if (turn.httpStatus !== undefined && turn.httpStatus >= 400) {
        res.writeHead(turn.httpStatus, { 'content-type': 'application/json' })
        res.end(JSON.stringify(turn.errorBody ?? { error: { type: 'mock_http_error', message: `HTTP ${turn.httpStatus}` } }))
        return
      }

      streamTurnSse(res, turn, index, modelId)
    })().catch((error: unknown) => {
      if (reqAbort.signal.aborted || res.destroyed || res.writableEnded) return
      if (!res.headersSent) {
        res.writeHead(500, { 'content-type': 'application/json' })
      }
      res.end(JSON.stringify({ error: { type: 'internal_mock_error', message: String(error) } }))
    }).finally(() => {
      res.off('close', onClose)
      activeControllers.delete(reqAbort)
    })
  })

  server.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(0, '127.0.0.1', () => {
      server.off('error', rejectListen)
      resolveListen()
    })
  })

  const addr = server.address() as AddressInfo
  return {
    port: addr.port,
    baseUrl: `http://127.0.0.1:${addr.port}`,
    requests,
    setSteps(nextSteps: readonly ScriptedTurn[]) {
      steps = [...nextSteps]
      cursor = 0
    },
    setHandler(nextHandler) {
      handler = nextHandler
    },
    async close() {
      for (const controller of activeControllers) controller.abort()
      activeControllers.clear()
      for (const socket of sockets) socket.destroy()
      await new Promise<void>((resolveClose) => { server.close(() => { resolveClose() }) })
    },
  }
}
