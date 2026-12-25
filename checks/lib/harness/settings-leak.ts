// settings-leak.ts — cockpit-locale S30 的「消费级设置」泄漏判据（BUG-1237）。
//
// 背景：S30 要保证设置弹窗收敛为「通用设置 + 模型」消费级双栏。0.3.x 通用设置新增了正当分组
// 「交互与快捷键」（en: Interaction and shortcuts）；裸 /Shortcuts/i 会误伤它 → 该检查恒假红。
// 这里把判据收成独立纯函数：只认旧设置页 / 开发者条目的独立标签行（整行 Shortcuts），不用裸子串。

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

/** 返回命中的泄漏标签名；无命中 = 消费级设置面干净。 */
export function settingsLeakHits(text: string): string[] {
  return SETTINGS_LEAK_PATTERNS.filter(pattern => pattern.re.test(text)).map(pattern => pattern.name)
}
