// publish-manifest.ts — 发布 manifest 的收口（BUG-236 类级）。
//
import { recordOf } from '../shared/unknown-readers.ts'
export function stripDevDependencies(manifest: Record<string, unknown>): Record<string, unknown> {
  const { devDependencies: _devDependencies, ...rest } = manifest
  return rest
}
/** 删除发布 manifest 的 scripts（BUG-249）：build/prepack 是开发命令，安装/发布不需要。 */
export function stripScripts(manifest: Record<string, unknown>): Record<string, unknown> {
  const { scripts: _scripts, ...rest } = manifest
  return rest
}
export function scriptIssues(manifest: unknown): string[] {
  const scripts = recordOf(manifest)?.scripts
  if (scripts === undefined) return []
  const scriptRecord = recordOf(scripts)
  if (scriptRecord === null || Object.keys(scriptRecord).length === 0) return []
  return [`发布 manifest 带 scripts：${Object.keys(scriptRecord).join(', ')}——构建/发布命令是开发动作，发布包不需要`]
}
export function workspaceProtocolIssues(manifest: unknown): string[] {
  const issues: string[] = []
  const root = recordOf(manifest)
  for (const field of ['dependencies', 'peerDependencies', 'devDependencies', 'optionalDependencies']) {
    const deps = recordOf(root?.[field])
    if (deps === null) continue
    for (const [name, range] of Object.entries(deps)) {
      if (typeof range === 'string' && range.startsWith('workspace:')) issues.push(`${field}.${name} 仍是 workspace 协议（${range}）`)
    }
  }
  return issues
}
export interface PublintMessageLike {
  code?: unknown
  path?: unknown
  args?: unknown
}
export function isBrowserBundleFormatFalsePositive(message: PublintMessageLike | null | undefined): boolean {
  if (message?.code !== 'FILE_INVALID_FORMAT') return false
  const rawPath = recordOf(message.args)?.actualFilePath
  const filePath = typeof rawPath === 'string' ? rawPath : ''
  const exportKey = Array.isArray(message.path) ? message.path.join('/') : ''
  return /(^|\/)lib\/(?:client(?:\.browser)?|worker)\.js$/.test(filePath)
    || (filePath === '' && /(^|\/)\.\/worker$/.test(exportKey))
}
