// workspace-root — dev 工具的唯一工作区根/会话组解析（D38 / C1）。
//
import { existsSync, readdirSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'
const resolvePathInput = (value: string, home: string = homedir()): string => {
  const text = value
  if (text === '~') return home
  if (text.startsWith('~/') || text.startsWith('~\\')) return join(home, text.slice(2))
  return resolve(text)
}
const PRODUCT_WORKSPACE_ENV = 'DEEP_RESEARCH_WORKSPACE'
const DEV_WORKSPACE_ENV = 'DSH_RUN_WORKSPACE'
export interface WorkspaceRootOptions {
  argv?: readonly string[]
  env?: NodeJS.ProcessEnv
  defaultRoot: string
  flag?: string
  home?: string
}
export interface WorkspaceRootResult {
  root: string
  source: 'flag' | 'env' | 'default'
}
export function workspaceRoot({ argv = process.argv.slice(2), env = process.env, defaultRoot, flag = '--workspace', home = homedir() }: WorkspaceRootOptions): WorkspaceRootResult {
  const index = argv.indexOf(flag)
  const nextVal = index !== -1 ? argv[index + 1] : undefined
  const hasFlagValue = nextVal !== undefined && !nextVal.startsWith('-') && nextVal.trim() !== ''
  const inline = argv.find(arg => arg.startsWith(`${flag}=`))
  const inlineVal = inline !== undefined ? inline.slice(flag.length + 1) : undefined
  const hasInlineValue = inlineVal !== undefined && inlineVal.trim() !== ''
  const envDev = typeof env[DEV_WORKSPACE_ENV] === 'string' && env[DEV_WORKSPACE_ENV].trim() !== '' ? env[DEV_WORKSPACE_ENV] : null
  const envProduct = typeof env[PRODUCT_WORKSPACE_ENV] === 'string' && env[PRODUCT_WORKSPACE_ENV].trim() !== '' ? env[PRODUCT_WORKSPACE_ENV] : null
  const raw: string = hasFlagValue
    ? nextVal
    : hasInlineValue
      ? inlineVal
      : envDev ?? envProduct ?? defaultRoot
  const source = hasFlagValue || hasInlineValue
    ? 'flag'
    : envDev !== null || envProduct !== null
      ? 'env'
      : 'default'
  return { root: resolvePathInput(raw, home), source }
}
export function projectKey(cwd: string): string {
  if (typeof cwd !== 'string' || cwd.length === 0) throw new Error('projectKey requires a non-empty cwd')
  let readable = ''
  let separatorRun = false
  for (let i = 0; i < cwd.length; i++) {
    const code = cwd.charCodeAt(i)
    const ch = String.fromCharCode(code)
    if (ch === '/' || ch === '\\' || ch === ':') {
      if (!separatorRun) readable += '-'
      separatorRun = true
    } else if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) {
      readable += ch
      separatorRun = false
    } else {
      readable += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
      separatorRun = false
    }
  }
  const slug = readable.replace(/^-+/, '') || 'root'
  return `--${slug.slice(0, 251)}--`
}
export function projectGroupDir(sessionsRoot: string, workspace: string): string {
  return join(sessionsRoot, projectKey(resolve(workspace)))
}
export function defaultGroupSubstring(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = typeof env.DEEP_RESEARCH_WORKSPACE === 'string' && env.DEEP_RESEARCH_WORKSPACE.trim() !== ''
    ? env.DEEP_RESEARCH_WORKSPACE
    : typeof env.DSH_RUN_WORKSPACE === 'string' && env.DSH_RUN_WORKSPACE.trim() !== ''
      ? env.DSH_RUN_WORKSPACE
      : null
  return raw === null ? null : projectKey(resolve(raw))
}
export function groupForWorkspace({ sessionsRoot, workspace, legacySubstring = 'research-workspace' }: { sessionsRoot: string, workspace: string, legacySubstring?: string }): string | null {
  if (!existsSync(sessionsRoot)) return null
  const key = projectKey(resolve(workspace))
  if (existsSync(join(sessionsRoot, key))) return key
  try {
    return readdirSync(sessionsRoot).find(group => group.includes(legacySubstring)) ?? null
  } catch {
    return null
  }
}
export const workspaceName = (path: string): string => basename(resolve(path)) || dirname(resolve(path))
export const defaultDevWorkspace = (repoRoot: string): string => join(repoRoot, 'research-workspace')
