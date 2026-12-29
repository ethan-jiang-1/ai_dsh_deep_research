// final-version.ts — 终稿版本文件名的唯一判据（消费 pack 的单一正本）。
//
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { finalVersionOf, readableVersionOf } from '../../../packages/deep-research-pack/src/lib/run/run-delivery.ts'
export { finalVersionOf, readableVersionOf }
export function finalVersionsIn(dir: string): number[] {
  try {
    return readdirSync(dir)
      .map(name => finalVersionOf(name))
      .filter(version => version !== null)
      .sort((a, b) => a - b)
  } catch {
    return []
  }
}
export function readableVersionsIn(dir: string): number[] {
  try {
    return readdirSync(dir)
      .map(name => readableVersionOf(name))
      .filter(version => version !== null)
      .sort((a, b) => a - b)
  } catch {
    return []
  }
}
export function hasFinalVersion(dir: string): boolean {
  return finalVersionsIn(dir).length > 0
}
export function finalTextFromBundle(bundle: string): string {
  const root = join(bundle, 'final.md')
  if (existsSync(root)) return readFileSync(root, 'utf8')
  const dir = join(bundle, 'final')
  if (!existsSync(dir)) return ''
  const versions = finalVersionsIn(dir)
  const latest = versions[versions.length - 1]
  return latest !== undefined ? readFileSync(join(dir, `v${latest}.md`), 'utf8') : ''
}
