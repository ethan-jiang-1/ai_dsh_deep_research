/**
 * job-fingerprint.ts — 路径脱敏、幂等请求指纹（v1/v2）、verified 判据与 hitlLog 去重合并（`mcp/src/` 私有子模块）。
 */
import { createHash } from 'node:crypto'
import type { CallerPreferences, HitlMode, JobRecord } from '../../types.ts'

/** BUG-985 / BUG-1076：宿主绝对路径（file://、UNC、POSIX、Windows含空格、home简写）匹配；不误伤 https:// URL。 */
const FILE_URI_RE = /file:\/\/[^\s"'`()[\]{}<>,;]+/gi
const UNC_HOST_PATH_RE = /\\\\[^\\\s"'`()[\]{}<>,;]+\\[^\s"'`()[\]{}<>,;]+/g
const WINDOWS_SPACED_PATH_RE = /[A-Za-z]:\\(?:[^\\\s"'`()[\]{}<>,;]+(?: [^\s"'`()[\]{}<>,;\\]+)*\\)*[^\s"'`()[\]{}<>,;]+/g
// BUG-1227：边界不再只认 ASCII 标点——中文冒号/括号/紧邻汉字后的宿主路径同样脱敏。
const PUBLIC_HOST_PATH_RE = /(^|[^\w./~-])((?:\/(?!\/)[^\s"'`()[\]{}<>,;，。；：（）【】「」『』《》〈〉、]+)|(?:[A-Za-z]:\\[^\s"'`()[\]{}<>,;，。；：（）【】「」『』《》〈〉、]+)|(?:~\/[^\s"'`()[\]{}<>,;，。；：（）【】「」『』《》〈〉、]+))/gu
const QUOTED_HOST_PATH_RE = /(["'])((?:file:\/\/[^"']*)|(?:\\\\[^"']*)|(?:\/(?!\/)[^"']*)|(?:[a-z]:\\[^"']*)|(?:~\/[^"']*))\1/gi

/** 公开错误文本的宿主路径脱敏——把绝对路径替换为 `<path>`，保留可读错误说明与 `https://` URL。 */
export function sanitizeHostPaths(message: string): string {
  return message
    .replace(QUOTED_HOST_PATH_RE, '$1<path>$1')
    .replace(FILE_URI_RE, '<path>')
    .replace(UNC_HOST_PATH_RE, '<path>')
    .replace(WINDOWS_SPACED_PATH_RE, '<path>')
    .replace(PUBLIC_HOST_PATH_RE, '$1<path>')
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key]
      if (v !== undefined) out[key] = stableSortValue(v)
    }
    return out
  }
  return value
}

const REQUEST_FINGERPRINT_VERSION = 2

/** 计算幂等载荷指纹（归一化 topic / context / hitlMode / preferences；缺省 hitlMode 记 null）。 */
export function computeRequestFingerprint(input: {
  readonly topic: string
  readonly context?: string
  readonly hitlMode?: HitlMode | null
  readonly preferences: CallerPreferences
}): string {
  const canonical = stableSortValue({
    version: REQUEST_FINGERPRINT_VERSION,
    topic: input.topic.trim(),
    context: typeof input.context === 'string' ? input.context.trim() : '',
    hitlMode: input.hitlMode ?? null,
    preferences: input.preferences,
  })
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

/** 旧版指纹（BUG-951 之前）：仅供读取历史 `job.json` 做兼容比对。 */
export function legacyRequestFingerprint(input: {
  readonly topic: string
  readonly context?: string
  readonly hitlMode: HitlMode
  readonly preferences: CallerPreferences
}): string {
  const canonical = stableSortValue({
    topic: input.topic.trim(),
    context: typeof input.context === 'string' ? input.context.trim() : '',
    hitlMode: input.hitlMode,
    preferences: input.preferences,
  })
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex')
}

function callerFingerprintOfJob(job: JobRecord): string {
  return computeRequestFingerprint({
    topic: job.topic,
    ...(job.context !== undefined ? { context: job.context } : {}),
    preferences: job.preferences,
  })
}

function legacyFingerprintOfJob(job: JobRecord): string {
  return legacyRequestFingerprint({
    topic: job.topic,
    ...(job.context !== undefined ? { context: job.context } : {}),
    hitlMode: job.hitlMode,
    preferences: job.preferences,
  })
}

/** 判断已有 job 与本次请求是否同一载荷（BUG-951 v1/v2 兼容）。 */
export function requestFingerprintMatches(existing: JobRecord, incoming: {
  readonly fingerprint: string
  readonly legacyResolvedFingerprint: string
  readonly hitlModeSpecified: boolean
}): boolean {
  const recorded = existing.requestFingerprint
  if (recorded === undefined) {
    if (incoming.fingerprint === callerFingerprintOfJob(existing)) return true
    return incoming.legacyResolvedFingerprint === legacyFingerprintOfJob(existing)
  }
  if (recorded === incoming.fingerprint) return true
  if (recorded !== legacyFingerprintOfJob(existing)) return false
  if (!incoming.hitlModeSpecified) return incoming.fingerprint === callerFingerprintOfJob(existing)
  return incoming.legacyResolvedFingerprint === recorded
}

/** 单个 job 的 verified 唯一判据（BUG-952：status / report / list 三处共用）。 */
export function verifiedOf(job: JobRecord): boolean {
  if (job.status !== 'delivered' || job.report === undefined) return false
  return job.report.verified ?? (job.report.readiness === 'PASS')
}

function hitlLogKeyOf(entry: JobRecord['hitlLog'][number]): string {
  return JSON.stringify([entry.at, entry.cardKind, entry.resolution, entry.detail ?? null])
}

/** BUG-955：按对象身份与字段签名去重合并 live hitlLog 与 outcome.hitlLogDelta。 */
export function mergeHitlLog(
  current: JobRecord['hitlLog'],
  delta: JobRecord['hitlLog'] | undefined,
): JobRecord['hitlLog'] {
  if (delta === undefined || delta.length === 0) return [...current]
  const seenRefs = new Set<unknown>(current)
  const seenKeys = new Set(current.map(hitlLogKeyOf))
  const merged: JobRecord['hitlLog'][number][] = [...current]
  for (const entry of delta) {
    if (seenRefs.has(entry)) continue
    const key = hitlLogKeyOf(entry)
    if (seenKeys.has(key)) continue
    seenRefs.add(entry)
    seenKeys.add(key)
    merged.push(entry)
  }
  return merged
}
