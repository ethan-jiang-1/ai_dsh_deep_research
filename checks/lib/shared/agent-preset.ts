/**
 * agent-preset.ts —— vendor `agentPreset` Session projection 的 checks 侧入口。
 * 单一正本已下沉至 `packages/deep-research-pack/src/lib/events/journal-wire.ts#durableAgentPresetOf`；
 * 本文件原样再导出并提供 JSONL 文本快扫包装 `durableAgentPresetFromJsonl`。
 */
import { durableAgentPresetOf } from '../../../packages/deep-research-pack/src/lib/events/journal-wire.ts'
export { durableAgentPresetOf }
export function durableAgentPresetFromJsonl(text: string): string | null {
  const lines = text.split('\n')
  const first = lines[0] ?? ''
  let header: unknown
  try { header = JSON.parse(first) } catch { return null }
  if (typeof header !== 'object' || header === null || Reflect.get(header, 'type') !== 'session') {
    return null
  }
  const events: unknown[] = [header]
  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    if (!line.includes('agent-preset/selected')) continue
    try { events.push(JSON.parse(line)) } catch { /* 坏行跳过 */ }
  }
  return durableAgentPresetOf(events)
}
