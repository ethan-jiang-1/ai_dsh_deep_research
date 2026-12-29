// channel-reuse.ts — 活通道能不能按本次启动参数热复用（keyless 纯函数，零 fs）。
//
// 为什么：run-driver 以前只看 web.log 横幅和端口。先 `up --inspector` 再普通 `up`
// 会静默复用开着 captureFetch 的实例；反过来会把 inspector=1 写进 probe-cache。
// 本函数只回答兼容与否。停不停旧进程由调用方走在飞守卫（BUG-007），这里不杀进程。

/** channel-meta.json 当前代。不符就是 corrupt，不按旧字段猜。 */
export const CHANNEL_META_SCHEMA_VERSION = 1

/** 四态：一致才能热复用；缺文件、坏文件、字段不一致都拒绝静默放行。 */
export type ChannelReuseKind = 'compatible' | 'mismatch' | 'legacy-missing' | 'corrupt'

/** 本次 `up` 要求的启动面。`livePort` 来自 web.log 横幅，不是 `--port` 参数。 */
export interface ChannelReuseRequest {
  profile: string
  workspace: string
  inspector: boolean
  mcp: boolean
  diag: boolean
  livePort: number
}

/** 纯判定。调用方只有 `kind === 'compatible'` 才能走原来的热复用和探针缓存。 */
export interface ChannelReuseDecision {
  kind: ChannelReuseKind
  reason: string
}

/** 与 boot-run-body.sh 同一套开关：mcp / diag 缺省开，inspector 缺省关。 */
export interface DevLaunchFlags {
  inspector: boolean
  mcp: boolean
  diag: boolean
}

/**
 * 与 boot-run-body.sh 同一谓词：只有字面量 `1` 为开。
 * 未设置**或空串**都走缺省（bash 的 `${VAR:-1}` 把空串当未设置）：mcp 与 diag 开、inspector 关。
 * `--inspector` 额外把 inspector 打开。
 * @param env 进程环境里的三个开关（缺省按 boot 脚本）。
 * @param inspectorFlag 命令行带了 `--inspector`。
 * @returns 本次请求要求的三个布尔开关。
 */
export function devLaunchFlagsOf(
  env: {
    MCP_PLAYWRIGHT?: string | undefined
    DSH_DEV_DIAG?: string | undefined
    DSH_DEV_INSPECTOR?: string | undefined
  },
  inspectorFlag = false,
): DevLaunchFlags {
  const on = (value: string | undefined, fallback: '0' | '1'): boolean =>
    (value === undefined || value === '' ? fallback : value) === '1'
  return {
    mcp: on(env.MCP_PLAYWRIGHT, '1'),
    diag: on(env.DSH_DEV_DIAG, '1'),
    inspector: inspectorFlag || on(env.DSH_DEV_INSPECTOR, '0'),
  }
}

/**
 * 只有兼容才能写 probe-cache。缺文件、坏文件、模式不一致都不写。
 * @param decision 复用判定。
 * @returns 是否允许把本次结论写进探针缓存。
 */
export function mayWriteProbeCache(decision: ChannelReuseDecision): boolean {
  return decision.kind === 'compatible'
}

interface LaunchMeta {
  schemaVersion: number
  profile: string
  port: number
  workspace: string
  inspector: boolean
  mcp: boolean
  diag: boolean
  startedAt: string
}

const corrupt = (reason: string): ChannelReuseDecision => ({ kind: 'corrupt', reason })

const isLaunchMeta = (value: unknown): value is LaunchMeta => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return row.schemaVersion === CHANNEL_META_SCHEMA_VERSION
    && typeof row.profile === 'string' && row.profile !== ''
    && typeof row.port === 'number' && Number.isInteger(row.port)
    && typeof row.workspace === 'string' && row.workspace !== ''
    && typeof row.inspector === 'boolean'
    && typeof row.mcp === 'boolean'
    && typeof row.diag === 'boolean'
    && typeof row.startedAt === 'string' && row.startedAt !== ''
}

/**
 * 活通道元数据能不能按本次请求复用。
 * `rawMeta` 为 null 或 undefined = 文件缺席，不按普通模式放行。
 * 空串、坏 JSON、schema 或字段类型不对 = corrupt。字段值对不上 = mismatch。
 * @param rawMeta channel-meta.json 的原文；缺文件传 null。
 * @param requested 本次请求与 web.log 上的活端口。
 * @returns 四态之一，带可直接打印的原因。
 */
export function channelReuseDecision(
  rawMeta: string | null | undefined,
  requested: ChannelReuseRequest,
): ChannelReuseDecision {
  if (rawMeta === null || rawMeta === undefined) {
    return {
      kind: 'legacy-missing',
      reason: '活通道没有 channel-meta.json，不能假定它是普通模式',
    }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(rawMeta)
  } catch {
    return corrupt('channel-meta.json 不是合法 JSON')
  }
  if (!isLaunchMeta(parsed)) return corrupt('channel-meta.json 的 schemaVersion 或字段类型不对')
  if (parsed.port !== requested.livePort) {
    return {
      kind: 'mismatch',
      reason: `channel-meta.json 端口 ${parsed.port} 与 web.log 活端口 ${requested.livePort} 不一致`,
    }
  }
  const diffs: string[] = []
  if (parsed.profile !== requested.profile) diffs.push(`profile ${parsed.profile} ≠ ${requested.profile}`)
  if (parsed.workspace !== requested.workspace) diffs.push('workspace 不一致')
  if (parsed.inspector !== requested.inspector) diffs.push(`inspector ${parsed.inspector} ≠ ${requested.inspector}`)
  if (parsed.mcp !== requested.mcp) diffs.push(`mcp ${parsed.mcp} ≠ ${requested.mcp}`)
  if (parsed.diag !== requested.diag) diffs.push(`diag ${parsed.diag} ≠ ${requested.diag}`)
  if (diffs.length > 0) return { kind: 'mismatch', reason: `启动模式不一致：${diffs.join('；')}` }
  return { kind: 'compatible', reason: '启动模式与活通道一致' }
}
