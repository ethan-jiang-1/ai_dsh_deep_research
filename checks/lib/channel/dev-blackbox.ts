// dev-blackbox.ts — 开发态浏览器 ↔ Host 黑匣子纯存储/脱敏核（keyless；仅 node:fs/node:path）。
//
// 为什么存在：用户交互中的浏览器 Tab 遇到转瞬即逝的 Toast / `[role="alert"]`、非 2xx 请求、
// JS 未捕获异常或 Host Cordis WARN/ERROR 时，事后无从回看。本核提供统一脱敏、内存环形缓冲、
// 按体积轮转 jsonl 落盘与耐损回读（跳过半截损坏行并计数，不炸诊断链）。
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { dirname } from 'node:path'

const MAX_STR_LEN = 2000
const DEFAULT_MAX_ENTRIES = 200
const DEFAULT_MAX_FILE_BYTES = 512 * 1024

const REDACTION_RULES = [
  { re: /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9]+ )?PRIVATE KEY-----/g, replace: '[REDACTED:private-key]' },
  { re: /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/g, replace: '[REDACTED:private-key]' },
  { re: /\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{12,}\b/g, replace: '[REDACTED:sk]' },
  { re: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, replace: '[REDACTED:gh-token]' },
  { re: /\bAKIA[0-9A-Z]{16}\b/g, replace: '[REDACTED:aws-key]' },
  { re: /\bAIza[0-9A-Za-z_-]{35}\b/g, replace: '[REDACTED:google-key]' },
  { re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, replace: '[REDACTED:slack-token]' },
  { re: /(\bBearer\s+)[A-Z0-9._~+/=-]{8,}/gi, replace: '$1[REDACTED]' },
  { re: /([?&](?:token|apiKey|api_key|key|secret|client_secret|access_token|password|auth)=)[^&#\s"'`]+/gi, replace: '$1[REDACTED]' },
  { re: /("(?:apiKey|api_key|token|accessToken|access_token|refreshToken|refresh_token|authorization|cookie|secret|client_secret|clientSecret)"\s*:\s*")[^"]*(")/gi, replace: '$1[REDACTED]$2' },
  { re: /(\\"(?:apiKey|api_key|token|accessToken|access_token|refreshToken|refresh_token|authorization|cookie|secret|client_secret|clientSecret)\\"\s*:\s*\\")[^"]*(\\")/gi, replace: '$1[REDACTED]$2' },
  { re: /(\b(?:authorization|cookie|set-cookie|x-api-key)\s*:\s*)[^\r\n]+/gi, replace: '$1[REDACTED]' },
]

/**
 * 对文本执行凭据/token/cookie 脱敏并做有界截断。
 * @param input 任意值（非字符串走 safeStringify）
 * @param maxLen 截断上限（字符）
 */
export function redactBlackboxText(input: unknown, maxLen = MAX_STR_LEN): string {
  let out = typeof input === 'string' ? input : safeStringify(input)
  for (const { re, replace } of REDACTION_RULES) {
    out = out.replace(re, replace)
  }
  if (out.length > maxLen) {
    return `${out.slice(0, maxLen)}…(truncated)`
  }
  return out
}

const safeStringify = (value: unknown): string => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (value instanceof Error) return value.stack || value.message || String(value)
  try {
    return JSON.stringify(value)
  } catch {
    // 循环引用 / BigInt 等不可 JSON 化的形态：显式标记，不落 Object 默认 toString。
    return '[unserializable]'
  }
}

/** 收窄到可按键读取的普通对象（数组也算；null/原始值不算）。
 *  保留本件实现（不复用 canonical `isRecord`）：数组要按对象递归脱敏，canonical 把数组判为 false。 */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * 递归脱敏任意结构化 detail 字段（限深 4 层、键数 24 个）。
 */
function sanitizeDetail(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (typeof value === 'string') return redactBlackboxText(value, 800)
  if (depth >= 4) return '[max-depth]'
  if (Array.isArray(value)) {
    return value.slice(0, 20).map(item => sanitizeDetail(item, depth + 1))
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {}
    let count = 0
    for (const [k, v] of Object.entries(value)) {
      if (count >= 24) break
      if (/^(?:authorization|cookie|set-cookie|x-api-key|apikey|api_key|token|accesstoken|refreshtoken|secret|password)$/i.test(k)) {
        out[k] = '[REDACTED]'
      } else {
        out[k] = sanitizeDetail(v, depth + 1)
      }
      count += 1
    }
    return out
  }
  if (typeof value === 'bigint') return redactBlackboxText(value.toString(), 400)
  return redactBlackboxText(`[unsupported:${typeof value}]`, 400)
}

/** 落到黑匣子的单条事件（全字段脱敏、有界、类型可预测）。 */
export interface BlackboxEvent {
  ts: number
  iso: string
  source: 'client' | 'host'
  kind: string
  level: 'info' | 'warn' | 'error'
  port: number | null
  sessionId: string | null
  url: string | null
  message: string
  detail: unknown
}

/** 事件归一化的注入项（缺省 source/port/now 便于测试固定值）。 */
export interface BlackboxNormalizeOptions {
  defaultSource?: 'client' | 'host' | undefined
  defaultPort?: number | null | undefined
  now?: number | undefined
}

/**
 * 归一化单条黑匣子事件，确保所有字段脱敏、有界、类型可预测。
 */
export function normalizeBlackboxEvent(raw: unknown, { defaultSource = 'client', defaultPort = null, now = Date.now() }: BlackboxNormalizeOptions = {}): BlackboxEvent {
  const rec: Record<string, unknown> = isRecord(raw) ? raw : {}
  const rawTs = typeof rec.ts === 'number' && Number.isFinite(rec.ts) && Math.abs(rec.ts) <= 8_640_000_000_000_000 ? rec.ts : now
  const source = rec.source === 'host' || rec.source === 'client' ? rec.source : defaultSource
  const level = rec.level === 'error' || rec.level === 'warn' || rec.level === 'info'
    ? rec.level
    : (rec.kind === 'js/error' || rec.kind === 'js/unhandledrejection' ? 'error' : 'warn')
  const rawPort = typeof rec.port === 'number' && Number.isInteger(rec.port) ? rec.port : defaultPort
  const sessionId = typeof rec.sessionId === 'string' && rec.sessionId.trim() !== ''
    ? redactBlackboxText(rec.sessionId.trim(), 120)
    : null
  const url = typeof rec.url === 'string' && rec.url.trim() !== ''
    ? redactBlackboxText(rec.url.trim(), 500)
    : null
  const kind = typeof rec.kind === 'string' && rec.kind.trim() !== ''
    ? redactBlackboxText(rec.kind.trim(), 80)
    : 'unknown'
  const message = redactBlackboxText(rec.message ?? '', 1200)
  return {
    ts: rawTs,
    iso: new Date(rawTs).toISOString(),
    source,
    kind,
    level,
    port: rawPort,
    sessionId,
    url,
    message,
    detail: rec.detail !== undefined ? sanitizeDetail(rec.detail) : null,
  }
}

/** 黑匣子存储器的注入项（`logPath` 为空 = 只留内存环，不落盘）。 */
export interface BlackboxStoreOptions {
  maxEntries?: number | undefined
  logPath?: string | null | undefined
  maxFileBytes?: number | undefined
  now?: (() => number) | undefined
}

/**
 * 创建内存环形缓冲 + 单备轮转 jsonl 黑匣子存储器。
 * 写盘失败不抛异常（仅记 `writeErrors`），保证诊断工具绝不反客为主拖垮宿主。
 */
export function createBlackboxStore({
  maxEntries = DEFAULT_MAX_ENTRIES,
  logPath = null,
  maxFileBytes = DEFAULT_MAX_FILE_BYTES,
  now = Date.now,
}: BlackboxStoreOptions = {}) {
  const cap = Number.isInteger(maxEntries) && maxEntries > 0 ? maxEntries : DEFAULT_MAX_ENTRIES
  const byteLimit = Number.isInteger(maxFileBytes) && maxFileBytes > 1024 ? maxFileBytes : DEFAULT_MAX_FILE_BYTES
  const buffer: BlackboxEvent[] = []
  let totalRecorded = 0
  let writeErrors = 0
  let rotations = 0

  const persistLine = (line: string): void => {
    if (typeof logPath !== 'string' || logPath === '') return
    try {
      mkdirSync(dirname(logPath), { recursive: true })
      if (existsSync(logPath)) {
        const size = statSync(logPath).size
        if (size >= byteLimit) {
          renameSync(logPath, `${logPath}.1`)
          rotations += 1
        }
      }
      appendFileSync(logPath, `${line}\n`, 'utf8')
    } catch {
      /* @silent-catch: dev blackbox disk write must never crash host */
      writeErrors += 1
    }
  }

  return {
    /**
     * @param raw 单条待记录事件（任意形态，归一化时收敛）
     * @param opts 缺省 source/port 注入
     */
    record(raw: unknown, opts: Pick<BlackboxNormalizeOptions, 'defaultSource' | 'defaultPort'> = {}): BlackboxEvent {
      const event = normalizeBlackboxEvent(raw, { ...opts, now: now() })
      buffer.push(event)
      if (buffer.length > cap) buffer.shift()
      totalRecorded += 1
      persistLine(JSON.stringify(event))
      return event
    },
    /** @param opts.limit 取尾部 N 条（缺省 = 全部缓冲） */
    snapshot({ limit }: { limit?: number | undefined } = {}) {
      const n = typeof limit === 'number' && Number.isInteger(limit) && limit > 0 ? limit : buffer.length
      return {
        totalRecorded,
        buffered: buffer.length,
        writeErrors,
        rotations,
        events: buffer.slice(-n),
      }
    },
    stats() {
      return { totalRecorded, buffered: buffer.length, writeErrors, rotations, logPath }
    },
  }
}

/**
 * 从磁盘 jsonl 尾部回读黑匣子事件（自动跳过损坏行并计数，再跑一遍脱敏防御）。
 */
export function readBlackboxTail(logPath: string, { limit = 50 }: { limit?: number | undefined } = {}): {
  exists: boolean
  events: BlackboxEvent[]
  parseErrors: number
} {
  if (typeof logPath !== 'string' || logPath === '' || !existsSync(logPath)) {
    return { exists: false, events: [], parseErrors: 0 }
  }
  const n = Number.isInteger(limit) && limit > 0 ? limit : 50
  const raw: string = readFileSync(logPath, 'utf8')
  const parsed: BlackboxEvent[] = []
  let parseErrors = 0
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    try {
      const obj: unknown = JSON.parse(trimmed)
      parsed.push(normalizeBlackboxEvent(obj))
    } catch {
      /* @silent-catch: tolerate torn trailing jsonl line after crash */
      parseErrors += 1
    }
  }
  return {
    exists: true,
    events: parsed.slice(-n),
    parseErrors,
  }
}
