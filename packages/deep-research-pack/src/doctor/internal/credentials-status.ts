/**
 * credentials-status — preflight 的模型密钥判据（只判「有没有非空 key」，不外泄值）。
 * 状态机与解析逻辑住 `../lib/shared/credentials-parse.ts`；本文件只做薄 Node fs/env 采集。
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  CREDENTIALS_FILENAME,
  evaluateCredentialStatus,
  type CredentialEvaluationResult,
  type CredentialFileProbe,
  type EnvFileProbe,
} from '../../lib/shared/credentials-parse.ts'

export { CREDENTIALS_FILENAME }

/** 凭据检测入参。 */
export interface CredentialStatusOptions {
  readonly env?: Record<string, string | undefined>
  readonly dshHome: string
  readonly workspace?: string | null
  readonly cwd?: string
}

/** 凭据可用性检测结果。 */
export type CredentialStatusResult = CredentialEvaluationResult

function readUtf8NoBom(path: string): { readonly text?: string; readonly error?: string } {
  try {
    const raw = readFileSync(path, 'utf8')
    return { text: raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw }
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : null
    return { error: code ?? (error instanceof Error ? error.message : String(error)) }
  }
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
  const credentialsPath = join(dshHome, CREDENTIALS_FILENAME)
  let credentialsFile: CredentialFileProbe = { exists: false }
  if (existsSync(credentialsPath)) {
    let mode: number | undefined
    let statError: string | undefined
    if (process.platform !== 'win32') {
      try { mode = statSync(credentialsPath).mode }
      catch (error) { statError = error instanceof Error ? error.message : String(error) }
    }
    const read = statError !== undefined ? { error: statError } : readUtf8NoBom(credentialsPath)
    credentialsFile = {
      exists: true,
      ...(mode !== undefined ? { mode } : {}),
      ...(read.text !== undefined ? { text: read.text } : {}),
      ...(read.error !== undefined ? { error: read.error } : {}),
    }
  }
  const envFiles: EnvFileProbe[] = []
  const candidates: Array<readonly [string, 'cwd-env' | 'user-env']> = []
  if (typeof cwd === 'string' && cwd !== '') candidates.push([join(cwd, '.env'), 'cwd-env'])
  if (dshHome !== cwd) candidates.push([join(dshHome, '.env'), 'user-env'])
  for (const [path, source] of candidates) {
    if (!existsSync(path)) continue
    const read = readUtf8NoBom(path)
    if (read.error === undefined && read.text !== undefined) envFiles.push({ path, source, text: read.text })
  }
  return evaluateCredentialStatus({ key, credentialsPath, credentialsFile, envValue: env[key], platform: process.platform, envFiles })
}
