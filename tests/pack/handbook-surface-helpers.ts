// tests/pack/handbook-surface-helpers.ts —— T0 手册 + generic 按需细则的读取缝（非 spec）。
//
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { PACK } from './preset-helpers.ts'
const MANUAL = join(PACK, 'content', 'manual.md')
const GENERIC = join(PACK, 'content', 'generic')
export function handbookSurface() {
  const parts = [readFileSync(MANUAL, 'utf8')]
  if (existsSync(GENERIC)) {
    for (const name of readdirSync(GENERIC).filter(entry => entry.endsWith('.md')).sort()) {
      parts.push(readFileSync(join(GENERIC, name), 'utf8'))
    }
  }
  return parts.join('\n\n')
}
export function manualT0() {
  return readFileSync(MANUAL, 'utf8')
}
export function genericFiles() {
  if (!existsSync(GENERIC)) return []
  return readdirSync(GENERIC).filter(entry => entry.endsWith('.md')).sort()
}
