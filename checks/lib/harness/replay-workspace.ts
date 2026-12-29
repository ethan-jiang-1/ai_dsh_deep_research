// checks/lib/harness/replay-workspace.ts — 场景终态世界树（vendor `workspace.final` 语义的本仓落地）。
//
import { readdirSync, lstatSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from 'node:fs'
import type { Stats } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
export interface WorkspaceEntry {
  path: string
  bytes: number
}
export const WORKSPACE_EXPECTED_DIR = 'workspace.expected'
export const WORKSPACE_SEED_DIR = 'workspace'
export const EMPTY_MARKER = '.empty'
const fail: (rule: string) => never = (rule) => { throw new Error(`replay-workspace: ${rule}`) };
export function isolatedCwd({ repoRoot, face, caseId }: { repoRoot: string; face: string; caseId: string }): string {
  if (typeof repoRoot !== 'string' || typeof face !== 'string' || typeof caseId !== 'string' || /[/\\]/.test(face) || /[/\\]/.test(caseId)) fail('isolatedCwd 需要干净的 face/caseId')
  return join(repoRoot, 'runtime', 'smoke-workspace', 'snapshot-replay', face, caseId, 'workspace')
}
export function prepareIsolatedCwd(cwd: string, seedDir: string | null): string {
  rmSync(cwd, { recursive: true, force: true })
  mkdirSync(cwd, { recursive: true })
  if (seedDir !== null && existsSync(seedDir)) cpSync(seedDir, cwd, { recursive: true, dereference: false })
  return cwd
}
export function snapshotTree(dir: string): WorkspaceEntry[] {
  const root = resolve(dir)
  let rootStat: Stats
  try { rootStat = lstatSync(root) } catch { fail(`目录不存在：${root}`) }
  if (rootStat.isSymbolicLink()) fail(`symlink 不跟随：${root}`)
  const out: WorkspaceEntry[] = []
  const walk = (abs: string): void => {
    for (const ent of readdirSync(abs, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = join(abs, ent.name)
      const stat = lstatSync(full)
      if (stat.isSymbolicLink()) fail(`symlink 不跟随：${relative(root, full)}`)
      if (stat.isDirectory()) { walk(full); continue }
      if (!stat.isFile()) fail(`非常规文件：${relative(root, full)}`)
      out.push({ path: relative(root, full).split(sep).join('/'), bytes: stat.size })
    }
  }
  walk(root)
  return out.sort((a, b) => a.path.localeCompare(b.path))
}
export function readExpectedTree(dir: string): WorkspaceEntry[] {
  const root = resolve(dir)
  let rootStat: Stats
  try { rootStat = lstatSync(root) } catch { fail(`期望树缺席：${root}（先 --update-workspace-expected --why <载体> 生成并人审）`) }
  if (rootStat.isSymbolicLink()) fail(`期望树不得为 symlink：${root}`)
  if (existsSync(join(root, EMPTY_MARKER))) {
    const others = snapshotTree(root).filter(item => item.path !== EMPTY_MARKER)
    if (others.length > 0) fail(`期望树同时含 ${EMPTY_MARKER} 与其他文件——空终态与非空终态互斥`)
    return []
  }
  const tree = snapshotTree(root)
  if (tree.length === 0) fail(`期望树为空目录——空终态必须用 ${EMPTY_MARKER} 标记（git 不跟踪空目录）`)
  return tree
}
export function compareWorkspaceTrees(expected: WorkspaceEntry[], actual: WorkspaceEntry[]): {
  ok: boolean
  missing: string[]
  extra: string[]
  drifted: string[]
  detail: string
} {
  const want = new Map(expected.map((item): [string, number] => [item.path, item.bytes]))
  const got = new Map(actual.map((item): [string, number] => [item.path, item.bytes]))
  const missing = [...want.keys()].filter(p => !got.has(p)).sort()
  const extra = [...got.keys()].filter(p => !want.has(p)).sort()
  const drifted = [...want.keys()].filter(p => got.has(p) && got.get(p) !== want.get(p)).sort()
  const ok = missing.length === 0 && extra.length === 0 && drifted.length === 0
  const detail = ok
    ? `workspace.expected：${expected.length} 文件逐项一致`
    : [
      missing.length > 0 ? `缺 ${missing.join(', ')}` : '',
      extra.length > 0 ? `多 ${extra.join(', ')}` : '',
      drifted.length > 0 ? `内容漂移 ${drifted.join(', ')}` : '',
    ].filter(Boolean).join('；') + '——世界已变：工具/插件写了未声明的东西，或终态不再产生；修法 = 修代码，或显式 --update-workspace-expected --why 后人审'
  return { ok, missing, extra, drifted, detail }
}
export function writeExpectedTree(cwd: string, expectedDir: string): { files: number; empty: boolean } {
  const tree = snapshotTree(cwd)
  rmSync(expectedDir, { recursive: true, force: true })
  mkdirSync(expectedDir, { recursive: true })
  if (tree.length === 0) {
    writeFileSync(join(expectedDir, EMPTY_MARKER), '')
    return { files: 0, empty: true }
  }
  cpSync(cwd, expectedDir, { recursive: true, dereference: false })
  return { files: tree.length, empty: false }
}
export function expectedFileBytes(expectedDir: string, relPath: string): number | null {
  const full = join(expectedDir, relPath)
  return existsSync(full) ? readFileSync(full).length : null
}
