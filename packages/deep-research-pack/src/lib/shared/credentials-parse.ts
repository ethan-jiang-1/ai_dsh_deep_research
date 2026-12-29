/**
 * credentials-parse — 凭据文件（`.credentials.yaml` / `.env`）纯文本解析与结构校验（零 Node I/O）。
 *
 * YAML 解析委托 `yaml` 包 `parseDocument(text, { prettyErrors: true, uniqueKeys: true })`
 * （与上游 `vendor/dsh/packages/credentials/credentials-local` 同源）；`.env` 行内解析保留独立纯函数。
 * 供本包 doctor 检查与无头外部服务（经 `dsh-deep-research-pack/domain` 再导出）共用单一事实源。
 */
import { isMap, isScalar, parseDocument } from 'yaml'

/** `.credentials.yaml` 键校验结果。 */
export interface CredentialValueCheck {
  readonly value: string | null
  readonly invalid?: string
}

/**
 * 剥除标量右侧未加引号的行内 `#` 注释（正确处理双引号奇偶反斜杠转义与单引号双写转义，BUG-1089）。
 * @param raw - 原始标量片段。
 * @returns 剥除行内注释并 trim 后的文本。
 */
export function stripInlineHash(raw: string): string {
  let quote: string | null = null
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]
    if (ch === undefined) continue
    if (quote !== null) {
      if (ch === quote) {
        if (quote === '"') {
          // 双引号内按奇偶反斜杠计数判定是否转义（BUG-1089）。
          let bs = 0
          for (let j = i - 1; j >= 0 && raw[j] === '\\'; j -= 1) bs += 1
          if (bs % 2 === 1) continue
        } else if (raw[i + 1] === "'") {
          i += 1
          continue
        }
        quote = null
      }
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

/**
 * 从 `.env` 文本中读取指定键的首个非空值（支持 `export ` 前缀、行内注释与成对引号）。
 * @param text - `.env` 文件全文。
 * @param key - 环境变量名。
 * @returns 非空值字符串，未找到或为空返回 `null`。
 */
export function extractEnvValue(text: string, key: string): string | null {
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

const POSIX_REF_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

function isStringScalar(node: unknown): node is { readonly value: string } {
  return isScalar(node) && typeof node.value === 'string'
}

/**
 * 检测 `refs: { ... }` 的多行 flow map（BUG-1173：与既有严格子集保持同判，避免未在同行闭合的 flow map 误绿）。
 */
function hasMultilineRefsFlowMap(source: string): boolean {
  for (const line of source.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (trimmed === '' || trimmed.startsWith('#')) continue
    if (/^\S/.test(line) && /^refs\s*:\s*\{/.test(trimmed) && !/^refs\s*:\s*\{(.*)\}\s*(?:#.*)?$/.test(trimmed)) {
      return true
    }
  }
  return false
}

/**
 * 按 vendor `credentials-local` 的版本/布局严格子集校验 `.credentials.yaml` 并提取指定键的值：
 * 缺 `version` 仅接受可迁移的顶层平面布局；其他版本/重复键/非字符串标量/畸形 flow map 显式返回 `invalid`。
 * @param text - `.credentials.yaml` 文件全文。
 * @param key - 待读取的凭据引用名（例如 `DEEPSEEK_API_KEY`）。
 * @returns `{ value, invalid? }` 校验结论（`value` 仅用于判非空，调用方不得日志外泄）。
 */
export function credentialValueProblem(text: string, key: string): CredentialValueCheck {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const meaningful = source.split(/\r?\n/).some(line => line.trim() !== '' && !/^\s*#/.test(line))
  if (!meaningful) return { value: null }

  if (hasMultilineRefsFlowMap(source)) {
    return { value: null, invalid: 'refs flow map 未在同行闭合或含非法尾缀（BUG-1173）' }
  }

  const doc = parseDocument(source, { prettyErrors: true, uniqueKeys: true })
  if (doc.errors.length > 0) {
    const message = doc.errors[0]?.message ?? 'YAML 语法错误'
    if (/unique|duplicate|already exists/i.test(message)) {
      return { value: null, invalid: '凭据文件有重复键（vendor uniqueKeys 拒绝）' }
    }
    return { value: null, invalid: `凭据文件 YAML 无效：${message.split('\n')[0] ?? message}` }
  }
  if (!isMap(doc.contents)) {
    return { value: null, invalid: '凭据文件顶层必须是 YAML 映射' }
  }

  const hasVersion = doc.contents.has('version')
  if (!hasVersion) {
    // 平面布局：无指令、仅顶层简单非空字符串标量，vendor loadInitial 会迁移到 refs。
    if (doc.directives.yaml.explicit || doc.contents.items.length === 0) {
      return { value: null, invalid: '凭据文件缺 version:1 且不是 vendor 可迁移的平面布局（全顶层简单标量）' }
    }
    let foundValue: string | null = null
    for (const pair of doc.contents.items) {
      if (!isStringScalar(pair.key) || !isStringScalar(pair.value) || pair.value.value.trim() === '') {
        return { value: null, invalid: '凭据文件缺 version:1 且不是 vendor 可迁移的平面布局（全顶层简单标量）' }
      }
      if (pair.key.value === key) foundValue = pair.value.value.trim()
    }
    return foundValue === null
      ? { value: null, invalid: '凭据文件缺 version:1（且不是可迁移的平面布局）' }
      : { value: foundValue }
  }

  const versionNode = doc.contents.get('version', true)
  if (!isScalar(versionNode) || typeof versionNode.value !== 'number' || versionNode.value !== 1) {
    const shown = isScalar(versionNode) ? String(versionNode.value) : typeof versionNode
    return { value: null, invalid: `凭据文件 version=${shown} 不受支持（当前只读数字 version: 1）` }
  }

  const refsNode = doc.contents.get('refs', true)
  if (refsNode === undefined || (isScalar(refsNode) && refsNode.value === null)) {
    return { value: null }
  }
  if (!isMap(refsNode)) {
    return { value: null, invalid: 'refs 必须是 YAML 映射（vendor 拒绝）' }
  }

  let foundValue: string | null = null
  for (const pair of refsNode.items) {
    const entryKey = isScalar(pair.key) && typeof pair.key.value === 'string' ? pair.key.value : ''
    if (!POSIX_REF_KEY_RE.test(entryKey)) {
      return { value: null, invalid: `refs.${entryKey || '<non-string>'} 不是合法 POSIX 键名（vendor 拒绝）` }
    }
    if (!isStringScalar(pair.value)) {
      return { value: null, invalid: `refs.${entryKey} 不是字符串标量（vendor 拒绝）` }
    }
    const trimmed = pair.value.value.trim()
    if (trimmed === '') {
      return { value: null, invalid: `refs.${entryKey} 值为空（vendor 拒绝）` }
    }
    if (entryKey === key) foundValue = trimmed
  }
  return { value: foundValue }
}

/** DSH 存储凭据文件名（唯一字面量）。 */
export const CREDENTIALS_FILENAME = '.credentials.yaml'

/** 单个 `.credentials.yaml` 读取样本（纯数据，零 Node I/O）。 */
export interface CredentialFileProbe {
  readonly exists: boolean
  readonly mode?: number
  readonly text?: string
  readonly error?: string
}

/** 单个 `.env` 读取样本（纯数据，零 Node I/O）。 */
export interface EnvFileProbe {
  readonly path: string
  readonly source: 'cwd-env' | 'user-env'
  readonly text?: string
}

/** 凭据可用性检测结果。 */
export interface CredentialEvaluationResult {
  readonly ok: boolean
  readonly source: string | null
  readonly detail: string
  readonly path?: string
}

/**
 * 纯状态机：按 DSH 0.3.0 凭据优先级（`.credentials.yaml` > 启动 env > `cwd/.env` > `$DSH_HOME/.env`）判定
 * `DEEPSEEK_API_KEY` 是否可用；凭据文件存在但权限过宽、不可读或结构畸形时 fail-closed，绝不被 env 假绿掩盖。
 * @param input - 已采集的凭据文件、环境变量与 `.env` 样本。
 * @returns 可用性结论与命中来源说明（绝不包含密钥值）。
 */
export function evaluateCredentialStatus(input: {
  readonly key?: string
  readonly credentialsPath: string
  readonly credentialsFile: CredentialFileProbe
  readonly envValue?: string | undefined
  readonly platform: string
  readonly envFiles: readonly EnvFileProbe[]
}): CredentialEvaluationResult {
  const key = input.key ?? 'DEEPSEEK_API_KEY'
  const { credentialsPath, credentialsFile } = input
  let credentialsError: string | undefined
  let credentialInvalid: string | undefined

  if (credentialsFile.exists) {
    // vendor：POSIX 上凭据文档不得有 group/other 权限位，否则 boot 拒读；Windows 无此判据。
    if (input.platform !== 'win32' && credentialsFile.mode !== undefined && (credentialsFile.mode & 0o077) !== 0) {
      return {
        ok: false,
        source: null,
        detail: `凭据文件权限过宽（mode ${(credentialsFile.mode & 0o777).toString(8)}），需 chmod 600：${credentialsPath}`,
        path: credentialsPath,
      }
    }
    if (credentialsFile.error !== undefined) {
      credentialsError = credentialsFile.error
    } else if (credentialsFile.text !== undefined) {
      const problem = credentialValueProblem(credentialsFile.text, key)
      if (problem.invalid !== undefined) credentialInvalid = problem.invalid
      else if (problem.value !== null) {
        return { ok: true, source: 'credentials', detail: `DSH 凭据文件含 ${key}`, path: credentialsPath }
      }
    }
  }

  if (credentialInvalid !== undefined) {
    return { ok: false, source: null, detail: `凭据文件无效：${credentialsPath}（${credentialInvalid}）`, path: credentialsPath }
  }
  if (credentialsError !== undefined) {
    return { ok: false, source: null, detail: `凭据文件存在但不可读：${credentialsPath}（${credentialsError}）`, path: credentialsPath }
  }

  if (typeof input.envValue === 'string' && input.envValue.trim() !== '') {
    return { ok: true, source: 'env', detail: '启动环境变量已配置' }
  }

  for (const envFile of input.envFiles) {
    if (envFile.text === undefined) continue
    if (extractEnvValue(envFile.text, key) !== null) {
      return { ok: true, source: envFile.source, detail: `${envFile.path} 含 ${key}`, path: envFile.path }
    }
  }

  if (credentialsFile.exists) {
    return { ok: false, source: null, detail: `凭据文件在场但没有非空 ${key}：${credentialsPath}`, path: credentialsPath }
  }
  return { ok: false, source: null, detail: `未找到 ${key}（环境变量 / $DSH_HOME/.credentials.yaml / 启动目录 .env / $DSH_HOME/.env）` }
}
