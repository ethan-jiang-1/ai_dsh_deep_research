/**
 * credential-status — MCP `doctor` 的薄 fs/env 适配器，100% 复用 `dsh-deep-research-pack/domain`。
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  CREDENTIALS_FILENAME,
  evaluateCredentialStatus,
  type DomainCredentialEvaluationResult,
  type DomainCredentialFileProbe,
  type DomainEnvFileProbe,
} from 'dsh-deep-research-pack/domain'

export { CREDENTIALS_FILENAME }

/** MCP 侧凭据检查入参。 */
export interface CredentialStatusOptions {
  readonly env?: Record<string, string | undefined>
  readonly dshHome: string
  readonly cwd?: string
}

function readText(filePath: string): { readonly text?: string; readonly error?: string } {
  try {
    const content = readFileSync(filePath, 'utf8')
    return { text: content.startsWith('\uFEFF') ? content.slice(1) : content }
  } catch (err) {
    if (err !== null && typeof err === 'object' && 'code' in err) return { error: String(err.code) }
    return { error: err instanceof Error ? err.message : String(err) }
  }
}

/** 判定 `DEEPSEEK_API_KEY` 是否可用（仅判非空与格式合规，不外泄密钥）。 */
export function credentialStatus({ env = process.env, dshHome, cwd = process.cwd() }: CredentialStatusOptions): DomainCredentialEvaluationResult {
  const apiKeyName = 'DEEPSEEK_API_KEY'
  const filePath = join(dshHome, CREDENTIALS_FILENAME)
  const fileProbe: DomainCredentialFileProbe = !existsSync(filePath)
    ? { exists: false }
    : (() => {
      try {
        const mode = process.platform === 'win32' ? undefined : statSync(filePath).mode
        const loaded = readText(filePath)
        return {
          exists: true,
          ...(mode === undefined ? {} : { mode }),
          ...(loaded.text === undefined ? {} : { text: loaded.text }),
          ...(loaded.error === undefined ? {} : { error: loaded.error }),
        }
      } catch (err) {
        return { exists: true, error: err instanceof Error ? err.message : String(err) }
      }
    })()

  const envFiles: DomainEnvFileProbe[] = []
  if (cwd !== '' && existsSync(join(cwd, '.env'))) {
    const loaded = readText(join(cwd, '.env'))
    if (loaded.text !== undefined) envFiles.push({ path: join(cwd, '.env'), source: 'cwd-env', text: loaded.text })
  }
  if (dshHome !== cwd && existsSync(join(dshHome, '.env'))) {
    const loaded = readText(join(dshHome, '.env'))
    if (loaded.text !== undefined) envFiles.push({ path: join(dshHome, '.env'), source: 'user-env', text: loaded.text })
  }
  return evaluateCredentialStatus({
    key: apiKeyName,
    credentialsPath: filePath,
    credentialsFile: fileProbe,
    envValue: env[apiKeyName],
    platform: process.platform,
    envFiles,
  })
}
