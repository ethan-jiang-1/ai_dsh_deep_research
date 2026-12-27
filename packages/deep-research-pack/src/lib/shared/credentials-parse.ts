/**
 * credentials-parse — 凭据文件（`.credentials.yaml` / `.env`）纯文本解析与结构校验（零 Node I/O）。
 *
 * 供本包 doctor 检查与无头外部服务（经 `dsh-deep-research-pack/domain` 再导出）共用单一事实源，消除双份拷贝。
 */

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

/** YAML 标量左侧的注释/引号归一（仅用于 doctor 判空，非完整 YAML 实现）。 */
function scalarOf(raw: string): string | null {
  const stripped = stripInlineHash(raw).trim()
  if (stripped === '' || stripped === '~' || stripped.toLowerCase() === 'null') return null
  if (stripped[0] === '"' || stripped[0] === "'") {
    const quote = stripped[0]
    for (let i = 1; i < stripped.length; i += 1) {
      if (stripped[i] === quote) {
        if (quote === '"') {
          let bs = 0
          for (let j = i - 1; j >= 1 && stripped[j] === '\\'; j -= 1) bs += 1
          if (bs % 2 === 1) continue
        } else if (stripped[i + 1] === "'") { i += 1; continue }
        // BUG-1173：闭引号后仍有非空字符（trailing garbage）→ 非法标量。
        if (i !== stripped.length - 1) return null
        const inner = stripped.slice(1, i).trim()
        return inner === '' ? null : inner
      }
    }
    return null
  }
  return stripped
}

function splitFlowEntries(inner: string): string[] | null {
  const out: string[] = []
  let start = 0
  let quote: string | null = null
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]
    if (quote !== null) {
      if (ch === quote) {
        if (quote === '"') {
          let bs = 0
          for (let j = i - 1; j >= 0 && inner[j] === '\\'; j -= 1) bs += 1
          if (bs % 2 === 1) continue
        } else if (inner[i + 1] === "'") { i += 1; continue }
        quote = null
      }
      continue
    }
    if (ch === '"' || ch === "'") { quote = ch; continue }
    if (ch === ',') { out.push(inner.slice(start, i)); start = i + 1 }
  }
  if (quote !== null) return null
  out.push(inner.slice(start))
  return out
}

/** 只读顶层键并返回剥注释前的原始标量（区分 `version: 1` 与 `version: "1"`，BUG-1021）。 */
function topLevelRawScalar(text: string, key: string): string | null {
  const lineRe = new RegExp(`^${key}\\s*:\\s*(.*)$`)
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue
    const m = lineRe.exec(line)
    if (m === null) continue
    const value = stripInlineHash(m[1] ?? '').trim()
    if (value !== '') return value
  }
  return null
}

/** BUG-904：vendor parseCredentialsDocument 的 uniqueKeys 拒绝重复键（按缩进路径近似）。 */
function hasDuplicateKeys(text: string): boolean {
  const stack: Array<{ readonly indent: number; readonly key: string }> = []
  const seen = new Set<string>()
  for (const raw of text.split(/\r?\n/)) {
    if (raw.trim() === '' || /^\s*#/.test(raw)) continue
    const m = /^(\s*)(?:-\s*)?([^:#][^:]*?)\s*:(?:\s|$)/.exec(raw)
    if (m === null) continue
    const indent = (m[1] ?? '').replace(/\t/g, '  ').length
    while (stack.length > 0 && (stack[stack.length - 1]?.indent ?? -1) >= indent) stack.pop()
    const key = (m[2] ?? '').trim().replace(/^['"]|['"]$/g, '')
    const path = [...stack.map(entry => entry.key), key].join('\u0000')
    if (seen.has(path)) return true
    seen.add(path)
    stack.push({ indent, key })
  }
  return false
}

/** BUG-904 / BUG-1021：未加引号的 YAML 标量是否是「非字符串」形态（先剥行内 `#` 注释再判）。 */
function scalarIsNonString(raw: string): boolean {
  const t = stripInlineHash(raw).trim()
  if (t === '') return false
  if (t.startsWith('"') || t.startsWith("'")) return false
  if (/^(?:~|null)$/i.test(t)) return true
  if (/^(?:true|false)$/i.test(t)) return true
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(t)) return true
  if (t.startsWith('{') || t.startsWith('[')) return true
  return false
}

/** BUG-904：vendor renderFlatLayoutMigration 可识别的平面布局 = 全顶层简单标量（非空字符串值，无指令）。 */
function flatLayoutIsMigratable(text: string): boolean {
  let sawEntry = false
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || /^\s*#/.test(line)) continue
    if (/^(?:%|---|\.\.\.)/.test(line)) return false
    if (/^\s/.test(line)) return false
    const m = /^([^\s:#][^:]*?)\s*:\s*(.*)$/.exec(line)
    if (m === null) return false
    const value = stripInlineHash(m[2] ?? '')
    if (value.trim() === '' || scalarIsNonString(value)) return false
    sawEntry = true
  }
  return sawEntry
}

const POSIX_REF_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

function validateRefEntry(
  entryKey: string,
  raw: string,
  emptyReason: string,
): { readonly ok: true; readonly value: string } | { readonly ok: false; readonly invalid: string } {
  if (!POSIX_REF_KEY_RE.test(entryKey)) {
    return { ok: false, invalid: `refs.${entryKey} 不是合法 POSIX 键名（vendor 拒绝）` }
  }
  if (scalarIsNonString(raw)) {
    return { ok: false, invalid: `refs.${entryKey} 不是字符串标量（vendor 拒绝）` }
  }
  const stripped = stripInlineHash(raw).trim()
  const value = scalarOf(raw)
  if (stripped === '' || value === null || value === '') {
    return { ok: false, invalid: `refs.${entryKey} ${emptyReason}（vendor 拒绝）` }
  }
  return { ok: true, value }
}

/** 只读 version:1 的 `refs:` 块直接子键（含 flow mapping `refs: { ... }`）；逐条校验 POSIX 键名、字符串标量与非空值（BUG-1021 / BUG-1089）。 */
function refsScalarCheck(text: string, key: string): CredentialValueCheck {
  let inRefs = false
  let childIndent: number | null = null
  let foundValue: string | null = null
  for (const line of text.split(/\r?\n/)) {
    if (line.trim() === '' || /^\s*#/.test(line)) continue
    if (/^\S/.test(line)) {
      if (/^refs\s*:\s*\{/.test(line.trim()) && !/^refs\s*:\s*\{(.*)\}\s*(?:#.*)?$/.test(line.trim())) {
        return { value: null, invalid: 'refs flow map 未在同行闭合或含非法尾缀（BUG-1173）' }
      }
      const flowMatch = /^refs\s*:\s*\{(.*)\}\s*(?:#.*)?$/.exec(line.trim())
      if (flowMatch !== null) {
        const inner = (flowMatch[1] ?? '').trim()
        if (inner === '') return { value: null }
        const pairs = splitFlowEntries(inner)
        if (pairs === null) return { value: null, invalid: 'refs flow map 引号未闭合' }
        const seenFlow = new Set<string>()
        for (const pair of pairs) {
          const item = pair.trim()
          if (item === '') continue
          const colonAt = item.indexOf(':')
          if (colonAt === -1) return { value: null, invalid: `refs flow map 项无效：${item}` }
          const entryKey = item.slice(0, colonAt).trim().replace(/^['"]|['"]$/g, '')
          const raw = item.slice(colonAt + 1)
          if (seenFlow.has(entryKey)) return { value: null, invalid: '凭据文件有重复键（vendor uniqueKeys 拒绝）' }
          seenFlow.add(entryKey)
          const checked = validateRefEntry(entryKey, raw, '值无效或含尾随字符')
          if (!checked.ok) return { value: null, invalid: checked.invalid }
          if (entryKey === key) foundValue = checked.value
        }
        return { value: foundValue }
      }
      inRefs = /^refs\s*:\s*(?:#.*)?$/.test(line.trim())
      childIndent = null
      continue
    }
    if (!inRefs) continue
    const indentMatch = /^(\s+)/.exec(line)
    const indent = (indentMatch?.[1] ?? '').replace(/\t/g, '  ').length
    if (childIndent === null) childIndent = indent
    if (indent > childIndent) continue
    const m = /^\s+([^\s:#][^:]*?)\s*:\s*(.*)$/.exec(line)
    if (m === null) continue
    const entryKey = (m[1] ?? '').trim().replace(/^['"]|['"]$/g, '')
    const raw = m[2] ?? ''
    const checked = validateRefEntry(entryKey, raw, '值为空')
    if (!checked.ok) return { value: null, invalid: checked.invalid }
    if (entryKey === key) foundValue = checked.value
  }
  return { value: foundValue }
}

/**
 * 按 vendor `credentials-local` 的版本/布局严格子集校验 `.credentials.yaml` 并提取指定键的值：
 * 缺 `version` 仅接受可迁移的顶层平面布局；其他版本/重复键/非字符串标量/畸形 flow map 显式返回 `invalid`。
 * @param text - `.credentials.yaml` 文件全文。
 * @param key - 待读取的凭据引用名（例如 `DEEPSEEK_API_KEY`）。
 * @returns `{ value, invalid? }` 校验结论（`value` 仅用于判非空，调用方不得日志外泄）。
 */
export function credentialValueProblem(text: string, key: string): CredentialValueCheck {
  const meaningful = text.split(/\r?\n/).some(line => line.trim() !== '' && !/^\s*#/.test(line))
  if (!meaningful) return { value: null }
  // BUG-904：vendor parseCredentialsDocument 用 uniqueKeys:true 拒绝重复键（doctor 此前静默取首个）。
  if (hasDuplicateKeys(text)) return { value: null, invalid: '凭据文件有重复键（vendor uniqueKeys 拒绝）' }
  const rawVersion = topLevelRawScalar(text, 'version')
  if (rawVersion === null) {
    // 老的平面布局：只有顶层键，vendor loadInitial 会先迁移到 refs。畸形文档则 boot 抛。
    if (!flatLayoutIsMigratable(text)) {
      return { value: null, invalid: '凭据文件缺 version:1 且不是 vendor 可迁移的平面布局（全顶层简单标量）' }
    }
    const flatRaw = topLevelRawScalar(text, key)
    const flat = flatRaw === null ? null : scalarOf(flatRaw)
    return flat === null ? { value: null, invalid: '凭据文件缺 version:1（且不是可迁移的平面布局）' } : { value: flat }
  }
  if (rawVersion !== '1') return { value: null, invalid: `凭据文件 version=${rawVersion} 不受支持（当前只读数字 version: 1）` }
  return refsScalarCheck(text, key)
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
