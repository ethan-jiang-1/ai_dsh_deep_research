// workspace-root — dev 工具的唯一工作区根/会话组解析（D38 / C1）。
//
// 为什么需要：dev 工具曾各自写死 `research-workspace` 路径或按组名 substring 找会话组；
// 用户工作区可以是任意目录（例如 `/path/to/Notes`），substring 必失败。会话组目录不是任意命名，
// 而是 vendor `session-persistence-jsonl/src/format.ts` 的 `projectKey(cwd)`：
//   分隔符 / \ : → '-'（连续合并）；[A-Za-z0-9._-] 原样；其他 code unit → ~XXXX；
//   去前导 '-'；`--${slug.slice(0,251)}--`。spike 实测 `/private/tmp/x/ws` → `--private-tmp-x-ws--`。
//
// 只依赖 node:path/fs；纯函数可直接 keyless 测试。
import { existsSync, readdirSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { homedir } from 'node:os'

/** 展开 `~` 后按 cwd 绝对化（与 pack src/doctor/dsh-home.ts 同义）。 */
const resolvePathInput = (value: string, home: string = homedir()): string => {
  const text = String(value)
  if (text === '~') return home
  if (text.startsWith('~/') || text.startsWith('~\\')) return join(home, text.slice(2))
  return resolve(text)
}

/** Host 使用的工作区环境变量（dev 工具也可用来盯用户 run）。 */
const PRODUCT_WORKSPACE_ENV = 'DEEP_RESEARCH_WORKSPACE'

/** dev 通道使用的环境变量。 */
const DEV_WORKSPACE_ENV = 'DSH_RUN_WORKSPACE'

/** `workspaceRoot` 的入参（argv/env 可注入，便于 keyless 钉判据）。 */
export interface WorkspaceRootOptions {
  argv?: readonly string[]
  env?: NodeJS.ProcessEnv
  defaultRoot: string
  flag?: string
  home?: string
}

/** 工作区根的来源（显式 flag / 环境变量 / 默认实例）。 */
export interface WorkspaceRootResult {
  root: string
  source: 'flag' | 'env' | 'default'
}

/**
 * 从 argv/env 解析 dev 工具的工作区根；顺序 = 显式 flag → DSH_RUN_WORKSPACE → 默认。
 */
export function workspaceRoot({ argv = process.argv.slice(2), env = process.env, defaultRoot, flag = '--workspace', home = homedir() }: WorkspaceRootOptions): WorkspaceRootResult {
  const index = argv.indexOf(flag)
  const nextVal = index !== -1 ? argv[index + 1] : undefined
  const hasFlagValue = nextVal !== undefined && !nextVal.startsWith('-') && nextVal.trim() !== ''
  const inline = argv.find(arg => arg.startsWith(`${flag}=`))
  const inlineVal = inline !== undefined ? inline.slice(flag.length + 1) : undefined
  const hasInlineValue = inlineVal !== undefined && inlineVal.trim() !== ''
  const envDev = typeof env[DEV_WORKSPACE_ENV] === 'string' && env[DEV_WORKSPACE_ENV].trim() !== '' ? env[DEV_WORKSPACE_ENV] : null
  const envProduct = typeof env[PRODUCT_WORKSPACE_ENV] === 'string' && env[PRODUCT_WORKSPACE_ENV].trim() !== '' ? env[PRODUCT_WORKSPACE_ENV] : null
  const raw: string = hasFlagValue && nextVal !== undefined
    ? nextVal
    : hasInlineValue && inlineVal !== undefined
      ? inlineVal
      : envDev ?? envProduct ?? defaultRoot
  const source = hasFlagValue || hasInlineValue
    ? 'flag'
    : envDev !== null || envProduct !== null
      ? 'env'
      : 'default'
  return { root: resolvePathInput(raw, home), source }
}

/**
 * vendor 同形的会话组目录名。
 * @param cwd - 会话 cwd（绝对路径）。
 */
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

/**
 * 一个工作区在 `$DSH_HOME/sessions` 下的组目录（canonical）。
 * @param sessionsRoot `$DSH_HOME/sessions`。
 * @param workspace 工作区路径。
 */
export function projectGroupDir(sessionsRoot: string, workspace: string): string {
  return join(sessionsRoot, projectKey(resolve(workspace)))
}

/**
 * 默认会话组 substring：有用户/dev 工作区 env 时用其 projectKey（精确命中），否则 null（调用方回退 legacy）。
 * @param env 环境变量表（缺省 = process.env）。
 */
export function defaultGroupSubstring(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = typeof env.DEEP_RESEARCH_WORKSPACE === 'string' && env.DEEP_RESEARCH_WORKSPACE.trim() !== ''
    ? env.DEEP_RESEARCH_WORKSPACE
    : typeof env.DSH_RUN_WORKSPACE === 'string' && env.DSH_RUN_WORKSPACE.trim() !== ''
      ? env.DSH_RUN_WORKSPACE
      : null
  return raw === null ? null : projectKey(resolve(raw))
}

/**
 * 解析一个工作区的会话组：projectKey 命中优先；不存在时回退 legacy substring（旧场）。
 * @returns 组目录名；无命中 null。
 */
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

/**
 * 从一份目录路径取人类可读名（用户工作区标题/错误消息）。
 * @param path 目录路径。
 */
export const workspaceName = (path: string): string => basename(resolve(path)) || dirname(resolve(path))

/**
 * 仓内默认工作区（M2 开发实例）。
 * @param repoRoot 仓根。
 */
export const defaultDevWorkspace = (repoRoot: string): string => join(repoRoot, 'research-workspace')
