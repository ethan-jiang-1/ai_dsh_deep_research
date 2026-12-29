// run-source-node.ts —— `RunSource` 的 node:fs 适配器（run-context 的 Node 半）。
//
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import type { Entry, RunSource } from '../../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
type RunFailure = { readonly ok: false; readonly reason: 'missing' | 'unreadable'; readonly detail?: string }
const missing = (): RunFailure => ({ ok: false, reason: 'missing' })
const unreadable = (detail: string): RunFailure => ({ ok: false, reason: 'unreadable', detail })
function errnoOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  return 'code' in error && typeof error.code === 'string' ? error.code : undefined
}
function errorTextOf(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (typeof error === 'number' || typeof error === 'boolean' || typeof error === 'bigint') return String(error)
  if (error === null || error === undefined) return ''
  return JSON.stringify(error)
}
const isMissing = (error: unknown): boolean => errnoOf(error) === 'ENOENT'
function linesOf(text: string): string[] {
  if (text === '') return []
  const lines = text.split('\n')
  if (text.endsWith('\n')) lines.pop()
  return lines
}
export function nodeRunSource(root: string): RunSource {
  const base = resolve(root)
  const baseReal = (() => { try { return realpathSync(base) } catch { return base } })()
  /** 解析真实路径并校验仍在工作区内；symlink 逃逸 → ESCAPE（BUG-110）。 */
  const resolvedInside = (path: string): string => {
    const real = realpathSync(join(base, path))
    if (real !== baseReal && !real.startsWith(`${baseReal}${sep}`)) {
      throw Object.assign(new Error(`path escapes workspace: ${path}`), { code: 'ESCAPE' })
    }
    return real
  }
  const failureOf = (error: unknown, action: string, path: string): RunFailure => errnoOf(error) === 'ESCAPE'
    ? unreadable(`${action} ${path}: escapes workspace`)
    : isMissing(error) ? missing() : unreadable(`${action} ${path}: ${errnoOf(error) ?? errorTextOf(error)}`)
  return {
    root: base,
    list(dir) {
      try {
        const realDir = resolvedInside(dir)
        const entries = readdirSync(realDir, { withFileTypes: true }).map((entry): Entry => {
          const full = join(realDir, entry.name)
          let mtimeMs: number | undefined
          try { mtimeMs = statSync(full).mtimeMs } catch { mtimeMs = undefined }
          return {
            name: entry.name,
            type: entry.isSymbolicLink() ? 'other' : entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other',
            ...(mtimeMs !== undefined ? { mtimeMs } : {}),
          }
        })
        return Promise.resolve({ ok: true, value: entries })
      } catch (error) {
        return Promise.resolve(failureOf(error, 'list', dir))
      }
    },
    read(path, { offset, limit }) {
      if (!Number.isSafeInteger(offset) || offset < 1 || !Number.isSafeInteger(limit) || limit < 1) {
        return Promise.resolve(unreadable(`bad page window: offset=${String(offset)} limit=${String(limit)}`))
      }
      try {
        const full = resolvedInside(path)
        const text = readFileSync(full, 'utf8')
        const all = linesOf(text)
        const slice = all.slice(offset - 1, offset - 1 + limit)
        let version: string | undefined
        try { version = String(statSync(full).mtimeMs) } catch { version = undefined }
        return Promise.resolve({
          ok: true,
          value: {
            text: slice.join('\n'),
            lines: slice.length,
            eof: offset - 1 + slice.length >= all.length,
            ...(version !== undefined ? { version } : {}),
          },
        })
      } catch (error) {
        return Promise.resolve(failureOf(error, 'read', path))
      }
    },
    readBytes(path) {
      try {
        return Promise.resolve({ ok: true, value: readFileSync(resolvedInside(path)) })
      } catch (error) {
        return Promise.resolve(failureOf(error, 'readBytes', path))
      }
    },
    version(path) {
      try {
        return Promise.resolve({ ok: true, value: String(statSync(resolvedInside(path)).mtimeMs) })
      } catch (error) {
        return Promise.resolve(failureOf(error, 'stat', path))
      }
    },
  }
}
