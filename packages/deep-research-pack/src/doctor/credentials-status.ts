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
    const raw = readFileSync(path, 'utf8')
    return { text: raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw }
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : null
    const message = error instanceof Error ? error.message : String(error)
    return { error: code ?? message }
  }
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

/** 只读顶层键并返回剥注释前的原始标量与去引号值（区分 `version: 1` 与 `version: "1"`，BUG-1021）。 */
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
function refsScalarCheck(text: string, key: string): { readonly value: string | null; readonly invalid?: string } {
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

/** vendor `credentials-local` 的版本/布局判据（仅 doctor 需要的严格子集）：
 *  version 缺失 = 仅可接受的 pre-release 顶层平面布局；其他版本/结构在 boot 会抛（崩启）。 */
function credentialValueProblem(text: string, key: string): { readonly value: string | null; readonly invalid?: string } {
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
