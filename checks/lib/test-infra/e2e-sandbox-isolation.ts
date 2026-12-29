// e2e-sandbox-isolation.ts — 静态守卫判据：会 `session/create` 的 smoke / probe / fixture 录制器
// 必须走隔离沙箱（checks/lib/harness/e2e-sandbox.ts），否则测试会话会再次落进持久 dev home。
//
// 为什么是文件级守卫（而不是运行期断言）：运行期断言只能在污染发生后发现；这里的边界是
// 「脚本的 boot 目标是谁」。所有会建会话的脚本都已审查过隔离通道，只留两份自带隔离实现的
// 白名单；新增脚本若不调用 createE2ESandbox，单测直接红（真实树扫描在
// tests/checks/test-infra/e2e-sandbox-isolation.test.ts）。

/** 不在扫描根内的定制入口（run-kickoff / hitl-answer 是活通道操作器，不是测试资产）。 */
export const E2E_SESSION_WRITER_SCAN_ROOTS = Object.freeze(['checks/smoke', 'probes', 'tools/record'])

/** 自带隔离实现、不依赖 createE2ESandbox 的已审查例外（key = 仓相对路径）。 */
export const E2E_SESSION_WRITER_ALLOWLIST: Readonly<Record<string, string>> = Object.freeze({
  'checks/smoke/client-load.entry.ts':
    '种子夹具 / isolated bootHome 拷贝（materializeSeedHome → runtime/smoke-workspace/client-load-home-*），测试会话不进 dev home',
  'checks/smoke/snapshot-replay.entry.ts':
    'REPLAY_HOME 独立拷贝（runtime/smoke-workspace/snapshot-replay-home），测试会话不进 dev home',
})

/** 源文件候选（path = 仓相对 POSIX 路径，source = 文件全文）。 */
export interface SourceEntry {
  path: string
  source: string
}

const CODE_FILE = /\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/
const SESSION_CREATE = /['"`]session\/create['"`]/
const SANDBOX_IMPORT = /from\s+['"][^'"]*harness\/e2e-sandbox\.ts['"]/
const SANDBOX_CALL = /\bcreateE2ESandbox\s*\(/

/**
 * 找出会直接建会话却未走隔离沙箱的脚本（排序、去重由调用方提供唯一路径）。
 * @param entries 源文件路径与全文
 * @returns 违规的仓相对路径（空 = 全绿）
 */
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
