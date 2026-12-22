// clean-room-policy.ts — 干净室判据的纯函数层（BUG-233 / 234 / 235 / 240 / 241）。
//
// 从 clean-room.ts 拆出：安装矩阵本身要起子进程（smoke 档），但「仓外 home / 版本在合同内 /
// 从安装位置解析不落仓根」这些判断是纯的（fs + createRequire，无 spawn）——keyless 回归可以直接钉
// 它们（clean-room-policy.test.ts），spawn 行为只在真入口跑（test-surface 的 SMOKE_ONLY 登记 = harness/clean-room）。
import { existsSync, realpathSync } from 'node:fs'
import type { ChildProcess } from 'node:child_process'
import { createRequire } from 'node:module'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import { satisfiesVersion } from '../../../packages/deep-research-pack/src/lib/shared/version-range.ts'

const realOrResolve = (p: string): string => { try { return realpathSync(p) } catch { return resolve(p) } }

/** target 是否在 root 之外（仓外 home 的硬判据；root 自身算「之内」）。 */
export function isOutsideRepo(root: string, target: string): boolean {
  const rel = relative(realOrResolve(root), realOrResolve(target))
  // BUG-1095：严格段边界判定，并检查跨盘符绝对相对路径。
  return rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)
}

/** 从 `dsh --version` 输出取版本（可能多行，取最后一个 semver）。 */
export function dshVersionOfOutput(output: string): string | null {
  const lines = output.trim().split('\n')
  for (const line of [...lines].reverse()) {
    const version = /(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/.exec(line)?.[1]
    if (version !== undefined) return version
  }
  return null
}

/** 版本合同：version ∈ engines.dsh（range 缺席 = 红，不静默放行）。 */
export function engineVersionIssues(version: string | null | undefined, range: string | null | undefined): string[] {
  if (typeof range !== 'string' || range.trim() === '') return ['pkg.engines.dsh 缺席——干净室版本合同不存在']
  if (typeof version !== 'string' || version === '') return ['dsh --version 不可用——未跑 ≠ 通过']
  return satisfiesVersion(version, range) ? [] : [`dsh --version ${version} ∉ engines.dsh ${range}——安装测试跑的是合同外宿主`]
}

/** 模块解析祖先：resolved 落在 root 内 = 仓内依赖泄漏（缺失 peer 被补齐 = 假绿）。 */
export function repoLeaksOf(root: string, resolvedPaths: readonly string[]): string[] {
  const realRoot = realOrResolve(root)
  const prefix = realRoot.endsWith(sep) ? realRoot : `${realRoot}${sep}`
  return resolvedPaths.filter((resolved) => {
    const real = realOrResolve(resolved)
    return real === realRoot || real.startsWith(prefix)
  })
}

/** 干净室的探测集 = 全部 peer（新增 peer 自动进入判据，不再手抄三个名字，BUG-241）。 */
export function peerNamesOf(pkg: { peerDependencies?: Record<string, string> } | null | undefined): string[] {
  return Object.keys(pkg?.peerDependencies ?? {}).sort()
}

/**
 * 从**安装位置**（`home/profiles/<profile>`）解析 peers；命中 ROOT = 仓内依赖泄漏（BUG-240）。
 * 解析不到 = 干净室（可选 peer 未安装是允许的）；profile 目录缺席 = 未装完，红。
 */
export function moduleLeakOf({ home, profile, root, names }: { home: string, profile: string, root: string, names: string[] }): string[] {
  if (typeof profile !== 'string' || profile === '') return ['干净室检查缺 profile 名——解析基不可判']
  const base = join(home, 'profiles', profile)
  if (!existsSync(base)) return [`干净室 profile 目录不存在：${base}（未装完不是干净）`]
  const requireFromProfile = createRequire(join(base, 'clean-room-probe.cjs'))
  const resolvedPaths: string[] = []
  for (const name of names) {
    try { resolvedPaths.push(requireFromProfile.resolve(name)) } catch { /* 解析不到 = 干净室 */ }
  }
  return repoLeaksOf(root, resolvedPaths)
}

/** 停止 web（SIGTERM → 有界等待 → SIGKILL），空值与已退出子进程安全返回 true（BUG-636）。 */
export async function stopWeb(child: ChildProcess | null | undefined, { graceMs = 5000 }: { graceMs?: number } = {}): Promise<boolean> {
  if (child === null || child === undefined || child.exitCode !== null) return true
  return new Promise((resolveStopped) => {
    const killer = setTimeout(() => { try { child.kill('SIGKILL') } catch { /* 已退出 */ } }, graceMs)
    child.once('exit', () => { clearTimeout(killer); resolveStopped(true) })
    try { child.kill('SIGTERM') } catch { clearTimeout(killer); resolveStopped(true) }
  })
}
