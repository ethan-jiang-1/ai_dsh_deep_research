// e2e-sandbox-isolation.ts — 静态守卫判据：会 `session/create` 的 smoke / probe / fixture 录制器
// 必须走隔离沙箱（checks/lib/harness/e2e-sandbox.ts），否则测试会话会再次落进持久 dev home。
export const E2E_SESSION_WRITER_SCAN_ROOTS = Object.freeze(['checks/smoke', 'probes', 'tools/record'])
export const E2E_SESSION_WRITER_ALLOWLIST: Readonly<Record<string, string>> = Object.freeze({
  'checks/smoke/client-load.entry.ts':
    '种子夹具 / isolated bootHome 拷贝（materializeSeedHome → runtime/smoke-workspace/client-load-home-*），测试会话不进 dev home',
  'checks/smoke/snapshot-replay.entry.ts':
    'REPLAY_HOME 独立拷贝（runtime/smoke-workspace/snapshot-replay-home），测试会话不进 dev home',
})
export interface SourceEntry {
  path: string
  source: string
}
const CODE_FILE = /\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/
const SESSION_CREATE = /['"`]session\/create['"`]/
const SANDBOX_IMPORT = /from\s+['"][^'"]*harness\/e2e-sandbox\.ts['"]/
const SANDBOX_CALL = /\bcreateE2ESandbox\s*\(/
export function findUnisolatedSessionWriters(entries: readonly SourceEntry[]): string[] {
  const violations: string[] = []
  for (const { path, source } of entries) {
    if (!CODE_FILE.test(path)) continue
    if (!SESSION_CREATE.test(source)) continue
    if (Object.hasOwn(E2E_SESSION_WRITER_ALLOWLIST, path)) continue
    if (SANDBOX_IMPORT.test(source) && SANDBOX_CALL.test(source)) continue
    violations.push(path)
  }
  return violations.sort()
}
