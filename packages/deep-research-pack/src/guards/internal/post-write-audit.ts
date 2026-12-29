/**
 * post-write-audit.ts — 写后（post-execute hook）格式即时纠偏纯判据（keyless）。
 */
import { loadPackPresetIds } from '../../host/research-presets.ts'
import { formatArtifactGuardHint } from '../../lib/run/artifact-codec.ts'
import { isRepoScaffoldPath, normalizeGuardPath } from './path-matcher.ts'

/**
 * 写后（post-execute hook）格式即时纠偏检查（只产 `additionalContexts`，不阻断或篡改工具结果）。
 */
export function inspectWrittenArtifact(pathStr: string, content: string, cwd?: string): string | null {
  const norm = normalizeGuardPath(pathStr, cwd)
  if (norm === null || isRepoScaffoldPath(norm, cwd)) return null
  return formatArtifactGuardHint(norm, content, { roles: loadPackPresetIds() })
}
