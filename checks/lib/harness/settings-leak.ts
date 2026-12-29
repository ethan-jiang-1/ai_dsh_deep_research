// settings-leak.ts — cockpit-locale S30 的「消费级设置」泄漏判据（BUG-1237）。
//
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
export function settingsLeakHits(text: string): string[] {
  return SETTINGS_LEAK_PATTERNS.filter(pattern => pattern.re.test(text)).map(pattern => pattern.name)
}
