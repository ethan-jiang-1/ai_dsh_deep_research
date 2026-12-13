/**
 * patch-targets.ts — Codex/DSH `apply_patch` 补丁目标提取纯核（零 Node / browser-safe，零依赖）。
 *
 * 与 DSH 上游 `fs-patch` 解析器保持同一套词法状态机：
 *   - 支持 `<<EOF` / `<<'EOF'` / `<<"EOF"` heredoc 包装解包与 Unicode `\p{White_Space}` 剪枝；
 *   - 识别 `*** Begin Patch` / `*** End Patch` / `*** Add File:` / `*** Update File:` / `*** Delete File:` / `*** Move to:`；
 *   - 畸形/截断补丁 fails-closed 回退扫描已声明的头部行，防止后半段语法错误掩护前半段越权写入（BUG-773）。
 */

export type ApplyPatchOpKind = 'add' | 'update' | 'delete'

export interface ApplyPatchTargetOp {
  readonly kind: ApplyPatchOpKind
  readonly path: string
  readonly moveTo?: string
}

const BEGIN = '*** Begin Patch'
const END = '*** End Patch'
const EOF = '*** End of File'
const MOVE = '*** Move to: '
const ADD = '*** Add File: '
const DELETE = '*** Delete File: '
const UPDATE = '*** Update File: '

const WHITE_SPACE = /\p{White_Space}/u

function trimUnicode(value: string): string {
  let start = 0
  while (start < value.length && WHITE_SPACE.test(value.charAt(start))) start++
  return trimEndUnicode(value.slice(start))
}

function trimEndUnicode(value: string): string {
  let end = value.length
  while (end > 0 && WHITE_SPACE.test(value.charAt(end - 1))) end--
  return value.slice(0, end)
}

function unwrapPatchLines(patchText: string): readonly string[] | null {
  let lines = trimUnicode(patchText).split(/\r?\n/u)
  const first = lines[0]
  const last = lines.at(-1)
  if (
    first !== undefined
    && last !== undefined
    && (first === '<<EOF' || first === "<<'EOF'" || first === '<<"EOF"')
    && last.endsWith('EOF')
    && lines.length >= 4
  ) {
    lines = lines.slice(1, -1)
  }
  const start = lines[0]
  const end = lines.at(-1)
  if (start === undefined || end === undefined) return null
  if (trimUnicode(start) !== BEGIN || trimUnicode(end) !== END) return null
  return lines.map((line, index) => (index < lines.length - 1 ? line.replace(/\r$/u, '') : line))
}

interface MutableOp {
  kind: ApplyPatchOpKind
  path: string
  moveTo?: string
  hasHunk: boolean
  hunkNonEmpty: boolean
  isEndOfFile: boolean
}

function finalizeUpdateCheck(op: MutableOp | undefined): boolean {
  if (op?.kind !== 'update') return true
  return op.hasHunk && op.hunkNonEmpty
}

function fallbackScanOps(patchText: string): ApplyPatchTargetOp[] {
  const ops: MutableOp[] = []
  let lines = trimUnicode(patchText).split(/\r?\n/u)
  const first = lines[0]
  const last = lines.at(-1)
  if (
    first !== undefined
    && last !== undefined
    && (first === '<<EOF' || first === "<<'EOF'" || first === '<<"EOF"')
    && last.endsWith('EOF')
    && lines.length >= 4
  ) {
    lines = lines.slice(1, -1)
  }
  for (const rawLine of lines) {
    const trimmed = trimUnicode(rawLine)
    if (trimmed === '' || trimmed === BEGIN || trimmed === END) continue
    if (trimmed.startsWith(ADD)) {
      const target = trimEndUnicode(trimmed.slice(ADD.length))
      if (target !== '') ops.push({ kind: 'add', path: target, hasHunk: false, hunkNonEmpty: false, isEndOfFile: false })
    } else if (trimmed.startsWith(DELETE)) {
      const target = trimEndUnicode(trimmed.slice(DELETE.length))
      if (target !== '') ops.push({ kind: 'delete', path: target, hasHunk: false, hunkNonEmpty: false, isEndOfFile: false })
    } else if (trimmed.startsWith(UPDATE)) {
      const target = trimEndUnicode(trimmed.slice(UPDATE.length))
      if (target !== '') ops.push({ kind: 'update', path: target, hasHunk: false, hunkNonEmpty: false, isEndOfFile: false })
    } else if (trimmed.startsWith(MOVE)) {
      const cur = ops.at(-1)
      const dest = trimEndUnicode(trimmed.slice(MOVE.length))
      if (cur?.kind === 'update' && cur.moveTo === undefined && dest !== '') {
        cur.moveTo = dest
      }
    }
  }
  return ops.map(({ kind, path, moveTo }) => (moveTo !== undefined ? { kind, path, moveTo } : { kind, path }))
}

function mergeFallbackOps(parsed: readonly ApplyPatchTargetOp[], fallback: readonly ApplyPatchTargetOp[]): ApplyPatchTargetOp[] {
  const merged: ApplyPatchTargetOp[] = [...parsed]
  const seenKey = new Set(parsed.map(op => `${op.kind}:${op.path}:${op.moveTo ?? ''}`))
  for (const op of fallback) {
    const key = `${op.kind}:${op.path}:${op.moveTo ?? ''}`
    if (!seenKey.has(key)) {
      seenKey.add(key)
      merged.push(op)
    }
  }
  return merged
}

/**
 * 提取 `apply_patch` 补丁文本中声明的全部文件操作（有序、保留 `moveTo`）。
 * 对合法补丁严格遵循 DSH `parsePatch` 状态机；对语法异常/截断补丁执行 fail-closed 回退扫描。
 */
export function extractApplyPatchOps(patchText: unknown): ApplyPatchTargetOp[] {
  if (typeof patchText !== 'string' || patchText === '') return []
  const lines = unwrapPatchLines(patchText)
  if (lines === null) return fallbackScanOps(patchText)

  const ops: MutableOp[] = []
  let ended = false
  let parseFailed = false

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i] ?? ''
    const isLastLine = i === lines.length - 1
    const cur = ops.at(-1)
    const header = cur?.kind === 'update' && !isLastLine ? trimEndUnicode(rawLine) : trimUnicode(rawLine)

    if (ended && !isLastLine) {
      if (trimUnicode(rawLine) !== '') {
        parseFailed = true
        break
      }
      continue
    }

    if (header === END) {
      if (!finalizeUpdateCheck(cur)) parseFailed = true
      ended = true
    } else if (header.startsWith(ADD)) {
      if (!finalizeUpdateCheck(cur)) parseFailed = true
      const path = header.slice(ADD.length)
      ops.push({ kind: 'add', path, hasHunk: false, hunkNonEmpty: false, isEndOfFile: false })
    } else if (header.startsWith(DELETE)) {
      if (!finalizeUpdateCheck(cur)) parseFailed = true
      const path = header.slice(DELETE.length)
      ops.push({ kind: 'delete', path, hasHunk: false, hunkNonEmpty: false, isEndOfFile: false })
    } else if (header.startsWith(UPDATE)) {
      if (!finalizeUpdateCheck(cur)) parseFailed = true
      const path = header.slice(UPDATE.length)
      ops.push({ kind: 'update', path, hasHunk: false, hunkNonEmpty: false, isEndOfFile: false })
    } else if (cur?.kind === 'add' && rawLine.startsWith('+')) {
      continue
    } else if (cur?.kind === 'update' && !(ops.length === 0 && header.startsWith('*** Environment ID:'))) {
      const text = trimEndUnicode(rawLine)
      const isMarker = text === '@@' || text.startsWith('@@ ')
      if (cur.isEndOfFile) {
        if (text === '') continue
        if (!isMarker) {
          parseFailed = true
          break
        }
      }
      if (!cur.hasHunk && cur.moveTo === undefined && text.startsWith(MOVE)) {
        cur.moveTo = text.slice(MOVE.length)
        continue
      }
      if (isMarker) {
        if (cur.hasHunk && !cur.hunkNonEmpty) {
          parseFailed = true
          break
        }
        cur.hasHunk = true
        cur.hunkNonEmpty = false
        cur.isEndOfFile = false
        continue
      }
      if (text === EOF) {
        if (cur.hasHunk) {
          if (!cur.hunkNonEmpty) {
            parseFailed = true
            break
          }
          cur.isEndOfFile = true
        }
        continue
      }
      const prefix = rawLine[0]
      if (rawLine !== '' && prefix !== ' ' && prefix !== '+' && prefix !== '-') {
        parseFailed = true
        break
      }
      cur.hasHunk = true
      cur.hunkNonEmpty = true
    } else {
      parseFailed = true
      break
    }
  }

  const normalizedOps: ApplyPatchTargetOp[] = ops
    .filter(op => op.path.trim() !== '')
    .map(({ kind, path, moveTo }) => (
      moveTo !== undefined && moveTo.trim() !== ''
        ? { kind, path: trimEndUnicode(path), moveTo: trimEndUnicode(moveTo) }
        : { kind, path: trimEndUnicode(path) }
    ))

  if (parseFailed) {
    return mergeFallbackOps(normalizedOps, fallbackScanOps(patchText))
  }
  return normalizedOps
}

/** 提取 `apply_patch` 涉及的全部非空目标文件路径（去重保序，含 `Move to:` 目的路径）。 */
export function extractApplyPatchPaths(patchText: unknown): string[] {
  const seen = new Set<string>()
  const targets: string[] = []
  const push = (raw: string | undefined) => {
    const trimmed = raw === undefined ? '' : trimEndUnicode(raw)
    if (trimmed !== '' && !seen.has(trimmed)) {
      seen.add(trimmed)
      targets.push(trimmed)
    }
  }
  for (const op of extractApplyPatchOps(patchText)) {
    push(op.path)
    push(op.moveTo)
  }
  return targets
}
