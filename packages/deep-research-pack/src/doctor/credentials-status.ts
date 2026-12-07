/**
 * credentials-status — preflight 的模型密钥判据（只判「有没有非空 key」，不外泄值）。
 * 按 DSH 凭据分层检查：环境变量 > `.credentials.yaml` > 工作区 `.env` > cwd `.env` > home `.env`。
 */
import { existsSync, readFileSync } from 'node:fs'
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

function yamlValue(text: string, key: string): string | null {
  const lineRe = new RegExp(`^\\s*${key}\\s*:\\s*(.*)$`)
  for (const line of text.split(/\r?\n/)) {
    const match = lineRe.exec(line)
    if (match === null) continue
    const value = stripInlineHash(match[1] ?? '').replace(/^(['"])(.*)\1$/, '$2')
    if (value !== '' && value !== '~' && value !== 'null') return value
  }
  return null
}

function envValue(text: string, key: string): string | null {
  const lineRe = new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=\\s*(.*)$`)
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue
    const match = lineRe.exec(line)
    if (match === null) continue
    const value = stripInlineHash(match[1] ?? '').replace(/^(['"])(.*)\1$/, '$2')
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

/**
 * 判定运行模型所需的 `DEEPSEEK_API_KEY` 是否已配置（仅检查存在与非空）。
 * @param options - 环境变量与 home/工作区路径输入。
 * @returns 可用性结论与命中来源说明。
 */
export function credentialStatus(
  { env = process.env, dshHome, workspace = null, cwd = process.cwd() }: CredentialStatusOptions,
): CredentialStatusResult {
  const key = 'DEEPSEEK_API_KEY'
  const envKey = env[key]
  if (typeof envKey === 'string' && envKey.trim() !== '') {
    return { ok: true, source: 'env', detail: '启动环境变量已配置' }
  }

  const credentialsPath = join(dshHome, CREDENTIALS_FILENAME)
  let credentialsSawFile = false
  let credentialsError: string | undefined
  if (existsSync(credentialsPath)) {
    credentialsSawFile = true
    const read = readText(credentialsPath)
    if (read.error !== undefined) {
      credentialsError = read.error
    } else if (read.text !== undefined && yamlValue(read.text, key) !== null) {
      return { ok: true, source: 'credentials', detail: `DSH 凭据文件含 ${key}`, path: credentialsPath }
    }
  }

  const envFiles: Array<readonly [string, string]> = []
  if (typeof workspace === 'string' && workspace !== '') envFiles.push([join(workspace, '.env'), 'workspace-env'])
  if (typeof cwd === 'string' && cwd !== '' && cwd !== workspace) envFiles.push([join(cwd, '.env'), 'cwd-env'])
  envFiles.push([join(dshHome, '.env'), 'home-env'])
  for (const [path, source] of envFiles) {
    if (!existsSync(path)) continue
    const read = readText(path)
    if (read.error !== undefined || read.text === undefined) continue
    if (envValue(read.text, key) !== null) {
      return { ok: true, source, detail: `${path} 含 ${key}`, path }
    }
  }

  if (credentialsError !== undefined) {
    return { ok: false, source: null, detail: `凭据文件存在但不可读：${credentialsPath}（${credentialsError}）`, path: credentialsPath }
  }
  if (credentialsSawFile) {
    return { ok: false, source: null, detail: `凭据文件在场但没有非空 ${key}：${credentialsPath}`, path: credentialsPath }
  }
  return { ok: false, source: null, detail: `未找到 ${key}（环境变量 / $DSH_HOME/.credentials.yaml / 项目或 home .env）` }
}
