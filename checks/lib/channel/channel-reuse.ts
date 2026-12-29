// channel-reuse.ts — 活通道能不能按本次启动参数热复用（keyless 纯函数，零 fs）。
//
// 本函数只回答兼容与否。停不停旧进程由调用方走在飞守卫（BUG-007），这里不杀进程。
export const CHANNEL_META_SCHEMA_VERSION = 1
export type ChannelReuseKind = 'compatible' | 'mismatch' | 'legacy-missing' | 'corrupt'
export interface ChannelReuseRequest {
  profile: string
  workspace: string
  inspector: boolean
  mcp: boolean
  diag: boolean
  livePort: number
}
export interface ChannelReuseDecision {
  kind: ChannelReuseKind
  reason: string
}
export interface DevLaunchFlags {
  inspector: boolean
  mcp: boolean
  diag: boolean
}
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
