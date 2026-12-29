// cockpit-smoke-predicates.ts — 驾驶舱真浏览器冒烟共用的纯判据核（keyless；零 playwright / 零 child_process）。
//
// 收口原 3 个单调用 micro-file（settings-leak / role-picker / client-load-select）：
//   1. `settingsLeakHits`（BUG-1237）：cockpit-locale S30 消费级设置面泄漏判据；
//   2. `rolePickerIssues`（BUG-292 / 295）：角色选择器 4 研究角色连续相邻 + Method Editor（D37）；
//   3. `selectBoundSession`（BUG-142）：client-load 绑定 lead 根会话选择器。

interface SettingsLeakPattern {
  readonly name: string
  readonly re: RegExp
}

const SETTINGS_LEAK_PATTERNS: readonly SettingsLeakPattern[] = [
  { name: 'Agent presets', re: /Agent presets/i },
  { name: 'Built-in plugins', re: /Built-in plugins/i },
  { name: 'Shortcuts', re: /^\s*Shortcuts\s*$/m },
  { name: 'Session Log', re: /Session Log/i },
  { name: 'Open configuration', re: /Open configuration/i },
  { name: 'Show coding view', re: /Show coding view|Developer tools/i },
]

/** 返回命中的旧设置页/开发者条目泄漏标签名；无命中 = 消费级设置面干净。 */
export function settingsLeakHits(text: string): string[] {
  return SETTINGS_LEAK_PATTERNS.filter(pattern => pattern.re.test(text)).map(pattern => pattern.name)
}

/** 角色选择器中研究角色前缀与 Method Editor 标签常量。 */
export const RESEARCH_PREFIX = 'Deep Research'
export const METHOD_EDITOR = 'Method Editor'

/** 校验角色选择器读到的 preset 列表（4 研究角色连续相邻 + Method Editor；空数组 = 绿）。 */
export function rolePickerIssues(names: readonly unknown[]): string[] {
  if (!Array.isArray(names) || names.length === 0) return ['角色选择器点开后零 preset']
  const idx: number[] = []
  names.forEach((name, i) => {
    if (typeof name === 'string' && name.startsWith(RESEARCH_PREFIX)) idx.push(i)
  })
  const research = idx.length
  const contiguous = research === 4 && idx.every((v, k) => k === 0 || v === (idx[k - 1] ?? -1) + 1)
  const issues: string[] = []
  if (research !== 4) issues.push(`研究角色 ${research} 个（应为 4）`)
  if (!contiguous) issues.push('四个研究角色不连续相邻')
  if (!names.includes(METHOD_EDITOR)) issues.push('缺 Method Editor（D37）')
  return issues
}

/** 绑定会话选择器的最小候选面（泛型原样返回调用方候选对象）。 */
export interface SelectableSession {
  readonly agentPreset: string
  readonly eventCount: number
  readonly title: string
}

/** 从候选列表中挑选 lead 根会话（优先事件数 ≥ `richFloor` 且标题唯一的会话）。 */
export const selectBoundSession = <T extends SelectableSession>(
  candidates: readonly T[],
  titleCounts: ReadonlyMap<string, number>,
  richFloor = 60,
): T | null => {
  const leads = candidates.filter(candidate => candidate.agentPreset === 'lead')
  const rich = leads.filter(candidate => candidate.eventCount >= richFloor)
  const pool = rich.length > 0 ? rich : leads
  if (pool.length === 0) return null
  const unique = pool.filter(candidate => titleCounts.get(candidate.title) === 1)
  return unique[0] ?? pool[0] ?? null
}
