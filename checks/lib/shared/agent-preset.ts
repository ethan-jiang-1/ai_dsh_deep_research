/**
 * agent-preset.ts —— vendor `agentPreset` Session projection 的 shared 折叠：
 * `init: header.agentPreset ?? null`，随后每条 `agent-preset/selected` 覆盖（last selected wins）。
 *
 * 正本 = vendor/dsh/packages/preset/agent-preset-registry/src/session.ts
 * （「Reconstruction reads the `agentPreset` Session projection, never the header alone.」）。
 * 会话头只记录创建时的 preset；blank 会话可改选，durable 选择在事件里（BUG-890 / BUG-891）。
 */
export function durableAgentPresetOf(events: readonly unknown[]): string | null {
  let preset: string | null = null
  let headerSeen = false
  for (const event of events) {
    if (typeof event !== 'object' || event === null) continue
    const rec = event as { readonly type?: unknown; readonly agentPreset?: unknown; readonly data?: unknown }
    if (rec.type === 'session' && !headerSeen) {
      headerSeen = true
      preset = typeof rec.agentPreset === 'string' ? rec.agentPreset : null
      continue
    }
    if (rec.type !== 'agent-preset/selected') continue
    const data = rec.data
    if (typeof data !== 'object' || data === null) continue
    const next = (data as { readonly agentPreset?: unknown }).agentPreset
    if (typeof next === 'string') preset = next
  }
  return preset
}
