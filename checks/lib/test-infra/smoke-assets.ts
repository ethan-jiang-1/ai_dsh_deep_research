// smoke-assets.ts — `checks/smoke` 的盘上枚举（BUG-176；纯 fs，keyless）。
//
// 让一个 smoke 资产「存在但永不登记、永不运行」（BUG-162 的邻接面）。本模块把分类收成一处：
import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
export function inspectSmokeDir(dir: string) {
  const files: string[] = []
  const dirs: string[] = []
  const symlinks: string[] = []
  const others: string[] = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, ent.name)
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) symlinks.push(ent.name)
    else if (stat.isDirectory()) dirs.push(ent.name)
    else if (stat.isFile()) files.push(ent.name)
    else others.push(ent.name)
  }
  return {
    files: files.sort(),
    dirs: dirs.sort(),
    symlinks: symlinks.sort(),
    others: others.sort(),
  }
}
export function smokeFiles(dir: string) {
  return inspectSmokeDir(dir).files.filter(name => name.endsWith('.ts'))
}
export function smokeSurfaceIssues(dir: string): string[] {
  const { dirs, symlinks, others } = inspectSmokeDir(dir)
  return [
    ...dirs.map(name => `子目录 ${name}/`),
    ...symlinks.map(name => `符号链接 ${name}`),
    ...others.map(name => `非普通文件 ${name}`),
  ]
}
