/**
 * version-range — 只实现本包 `engines.dsh` 需要的 SemVer 子集（exact / >= / > / <= / < / ^ / ||）。
 *
 * 保持纯 Node 24 可擦除 TypeScript 语法（零运行时依赖、零非擦除语法），
 * 以便 CLI、doctor 编译产物与仓库门禁（裸 `node`）直接导入复用。
 */
// BUG-921：semver 的 +build 元数据不参与优先级比较，但必须是合法版本写法。
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

interface ParsedVersion {
  readonly nums: readonly [number, number, number]
  readonly pre: readonly string[]
}

function parseVersion(version: string): ParsedVersion | null {
  const match = VERSION.exec(version.trim())
  if (match === null) return null
  return {
    nums: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] === undefined ? [] : match[4].split('.'),
  }
}

function comparePre(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 0
  if (a.length === 0) return 1 // release > prerelease
  if (b.length === 0) return -1
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const x = a[i]
    const y = b[i]
    if (x === undefined) return -1
    if (y === undefined) return 1
    if (x === y) continue
    const xn = /^\d+$/.test(x)
    const yn = /^\d+$/.test(y)
    if (xn && yn) return Number(x) < Number(y) ? -1 : 1
    if (xn) return -1
    if (yn) return 1
    return x < y ? -1 : 1
  }
  return 0
}

function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
  for (let i = 0; i < 3; i++) {
    const ai = a.nums[i] ?? 0
    const bi = b.nums[i] ?? 0
    if (ai !== bi) return ai < bi ? -1 : 1
  }
  return comparePre(a.pre, b.pre)
}

function checkToken(v: ParsedVersion, op: string, target: ParsedVersion): boolean {
  const c = compareVersions(v, target)
  if (op === '=') return c === 0
  if (op === '>=') return c >= 0
  if (op === '>') return c > 0
  if (op === '<=') return c <= 0
  if (op === '<') return c < 0
  if (op === '^') {
    if (c < 0) return false
    // BUG-908：^0.0.x 必须同 patch（^0.0.3 := >=0.0.3 <0.0.4）；旧实现只比 minor → 接受 0.0.4/0.0.9。
    if (target.nums[0] !== 0) return v.nums[0] === target.nums[0]
    if (target.nums[1] !== 0) return v.nums[0] === 0 && v.nums[1] === target.nums[1]
    return v.nums[0] === 0 && v.nums[1] === 0 && v.nums[2] === target.nums[2]
  }
  return false
}

/**
 * 判断版本号是否满足约束范围；非法版本或非法范围一律返回 `false`（fail closed）。
 * @param version - 待检测版本号。
 * @param range - SemVer 子集约束表达式。
 * @returns 是否满足范围约束。
 */
export function satisfiesVersion(version: string, range: string): boolean {
  const parsed = parseVersion(version)
  if (parsed === null || typeof range !== 'string' || range.trim() === '') return false
  for (const alternative of range.split('||')) {
    const rawTokens = alternative.trim().split(/\s+/).filter(Boolean)
    // BUG-921：`>= 0.3.0` 的运算符与版本间允许空白；先合并独立比较符 token 再解析。
    const tokens: string[] = []
    for (let i = 0; i < rawTokens.length; i += 1) {
      const token = rawTokens[i] ?? ''
      if (/^(?:>=|<=|>|<|=|\^)$/.test(token) && i + 1 < rawTokens.length) {
        tokens.push(`${token}${rawTokens[i + 1] ?? ''}`)
        i += 1
      } else {
        tokens.push(token)
      }
    }
    if (tokens.length === 0) continue
    let ok = true
    for (const token of tokens) {
      const m = /^(>=|<=|>|<|=|\^)?(.+)$/.exec(token)
      const op = m?.[1] ?? '='
      const target = parseVersion(m?.[2] ?? '')
      if (target === null || !checkToken(parsed, op, target)) {
        ok = false
        break
      }
    }
    if (ok) return true
  }
  return false
}
