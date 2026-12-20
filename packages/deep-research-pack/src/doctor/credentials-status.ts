/**
 * credentials-status — preflight 的模型密钥判据（只判「有没有非空 key」，不外泄值）。
 * 按 DSH 凭据分层检查：`.credentials.yaml` > 启动环境变量 > cwd `.env` > `$DSH_HOME/.env`（vendors 0.3.0）。
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** DSH 存储凭据文件名（唯一字面量）。 */
export const CREDENTIALS_FILENAME = '.credentials.yaml'

/** 凭据检测入参。 */
export interface CredentialStatusOptions {
  readonly env?: Record<string, string | undefined>
  readonly dshHome: string
  readonly workspace?: string | null
  readonly cwd?: string
}

/** 凭据可用性检测结果。 */
export interface CredentialStatusResult {
  readonly ok: boolean
  readonly source: string | null
  readonly detail: string
  readonly path?: string
}

function stripInlineHash(raw: string): string {
  let quote: string | null = null
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (ch === undefined) continue
    if (quote !== null) {
      if (ch === quote && raw[i - 1] !== '\\') quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      continue
    }
    if (ch === '#' && (i === 0 || /\s/.test(raw[i - 1] ?? ''))) return raw.slice(0, i).trim()
  }
  return raw.trim()
}


function envValue(text: string, key: string): string | null {
  const lineRe = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)$`)
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue
    const match = lineRe.exec(line)
    if (match === null) continue
    const value = stripInlineHash(match[1] ?? '').replace(/^(['"])(.*)\1$/, '$2').trim()
    if (value !== '') return value
  }
  return null
}

function readText(path: string): { readonly text?: string; readonly error?: string } {
  try {
    return { text: readFileSync(path, 'utf8') }
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : null
    const message = error instanceof Error ? error.message : String(error)
    return { error: code ?? message }
  }
}


/** YAML 标量左侧的注释/引号归一（仅用于 doctor 判空，非完整 YAML 实现）。 */
function scalarOf(raw: string): string | null {
  const value = stripInlineHash(raw).replace(/^(['"])(.*)\1$/, '$2').trim()
  if (value === '' || value === '~' || value.toLowerCase() === 'null') return null
  return value
}

/** 只读顶层键（第二个参数是完整键名；不匹配缩进块）。 */
function topLevelScalar(text: string, key: string): string | null {
  const lineRe = new RegExp(`^${key}\\s*:\\s*(.*)$`)
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue
    const m = lineRe.exec(line)
    if (m === null) continue
    const value = scalarOf(m[1] ?? '')
    if (value !== null) return value
  }
  return null
}

/** 只读 version:1 的 `refs:` 块内键；顶层 `DEEPSEEK_API_KEY` 被 vendor 当 ignoredKeys，不能冒充。 */
function refsScalar(text: string, key: string): string | null {
  let inRefs = false
  const lineRe = new RegExp(`^\\s+${key}\\s*:\\s*(.*)$`)
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || /^\s*#/.test(line)) continue
    if (/^\S/.test(line)) {
      inRefs = /^refs\s*:\s*(?:#.*)?$/.test(line.trim())
      continue
    }
    if (!inRefs) continue
    const m = lineRe.exec(line)
    if (m === null) continue
    const value = scalarOf(m[1] ?? '')
    if (value !== null) return value
  }
  return null
}

/** vendor `credentials-local` 的版本/布局判据（仅 doctor 需要的严格子集）：
 *  version 缺失 = 仅可接受的 pre-release 顶层平面布局；其他版本/结构在 boot 会抛（崩启）。 */
function credentialValueProblem(text: string, key: string): { readonly value: string | null; readonly invalid?: string } {
  const meaningful = text.split(/\r?\n/).some(line => line.trim() !== '' && !/^\s*#/.test(line))
  if (!meaningful) return { value: null }
  const version = topLevelScalar(text, 'version')
  if (version === null) {
    // 老的平面布局：只有顶层键，vendor loadInitial 会先迁移到 refs。畸形文档则 boot 抛。
    const flat = topLevelScalar(text, key)
    return flat === null ? { value: null, invalid: '凭据文件缺 version:1（且不是可迁移的平面布局）' } : { value: flat }
  }
  if (version !== '1') return { value: null, invalid: `凭据文件 version=${version} 不受支持（当前只读 version: 1）` }
  return { value: refsScalar(text, key) }
}

/**
 * 判定运行模型所需的 `DEEPSEEK_API_KEY` 是否已配置（仅检查存在与非空）。
 * @param options - 环境变量与 home/工作区路径输入。
 * @returns 可用性结论与命中来源说明。
 */
export function credentialStatus(
  { env = process.env, dshHome, workspace: _workspace = null, cwd = process.cwd() }: CredentialStatusOptions,
): CredentialStatusResult {
  const key = 'DEEPSEEK_API_KEY'
  const envKey = env[key]
  const credentialsPath = join(dshHome, CREDENTIALS_FILENAME)
  let credentialsSawFile = false
  let credentialsError: string | undefined
  let credentialInvalid: string | undefined
  if (existsSync(credentialsPath)) {
    credentialsSawFile = true
    // vendor：POSIX 上凭据文档不得有 group/other 权限位，否则 boot 拒读；Windows 无此判据。
    if (process.platform !== 'win32') {
      try {
        const mode = statSync(credentialsPath).mode
        if ((mode & 0o077) !== 0) {
          return { ok: false, source: null, detail: `凭据文件权限过宽（mode ${(mode & 0o777).toString(8)}），需 chmod 600：${credentialsPath}`, path: credentialsPath }
        }
      } catch (error) {
        credentialsError = error instanceof Error ? error.message : String(error)
      }
    }
    const read = readText(credentialsPath)
    if (read.error !== undefined) {
      credentialsError = read.error
    } else if (read.text !== undefined) {
      const problem = credentialValueProblem(read.text, key)
      if (problem.invalid !== undefined) credentialInvalid = problem.invalid
      else if (problem.value !== null) {
        return { ok: true, source: 'credentials', detail: `DSH 凭据文件含 ${key}`, path: credentialsPath }
      }
    }
  }

  // 凭据文件存在但不可读／结构与 vendor 0.3.0 不符：boot 的 credentials-local 会抛（崩启），env 不能假绿。
  if (credentialInvalid !== undefined) {
    return { ok: false, source: null, detail: `凭据文件无效：${credentialsPath}（${credentialInvalid}）`, path: credentialsPath }
  }
  if (credentialsError !== undefined) {
    return { ok: false, source: null, detail: `凭据文件存在但不可读：${credentialsPath}（${credentialsError}）`, path: credentialsPath }
  }

  // vendor credential precedence: managed file > inherited process env > cwd/.env > $DSH_HOME/.env.
  if (typeof envKey === 'string' && envKey.trim() !== '') {
    return { ok: true, source: 'env', detail: '启动环境变量已配置' }
  }

  const envFiles: Array<readonly [string, string]> = []
  if (typeof cwd === 'string' && cwd !== '') envFiles.push([join(cwd, '.env'), 'cwd-env'])
  if (dshHome !== cwd) envFiles.push([join(dshHome, '.env'), 'user-env'])
  for (const [path, source] of envFiles) {
    if (!existsSync(path)) continue
    const read = readText(path)
    if (read.error !== undefined || read.text === undefined) continue
    if (envValue(read.text, key) !== null) {
      return { ok: true, source, detail: `${path} 含 ${key}`, path }
    }
  }

  if (credentialsSawFile) {
    return { ok: false, source: null, detail: `凭据文件在场但没有非空 ${key}：${credentialsPath}`, path: credentialsPath }
  }
  return { ok: false, source: null, detail: `未找到 ${key}（环境变量 / $DSH_HOME/.credentials.yaml / 启动目录 .env / $DSH_HOME/.env）` }
}
