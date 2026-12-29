// loader-smoke.support.ts — method-library-tool.e2e 的真 Loader 共享装配。
// 被谁消费：checks/smoke/method-library-tool.e2e.ts（唯一）。
// 为什么存在（jscpd 实测 1 处克隆）：两个冒烟曾各抄同一段 runLoaderSmoke 装配——src 启动模式、
// 链接本包」的 prepare（jscpd 16 行同文）。判据/断言仍住各冒烟：本件只统一装配面，
import { mkdir, lstat, symlink } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'
export interface PackLoaderSmokeOutput {
  readonly stdout: string
  readonly stderr: string
}
export interface PackLoaderSmokeOptions {
  readonly root: string
  readonly label: string
  readonly driver: string
  readonly patch: string
  readonly processTimeoutMs: number
}
async function linkPackIntoIsolatedProfile(cwd: string, packDirectory: string): Promise<void> {
  const profileModules = join(cwd, '.dsh', 'profiles', 'headless', 'node_modules')
  const linkPath = join(profileModules, 'dsh-deep-research-pack')
  await mkdir(profileModules, { recursive: true })
  try {
    await lstat(linkPath)
    throw new Error(`unexpected package link already exists in isolated profile: ${linkPath}`)
  } catch (cause) {
    if (cause instanceof Error && 'code' in cause && cause.code !== 'ENOENT') throw cause
    if (cause instanceof Error && !('code' in cause)) throw cause
  }
  await symlink(packDirectory, linkPath, 'dir')
}
export async function runPackLoaderSmoke(options: PackLoaderSmokeOptions): Promise<PackLoaderSmokeOutput> {
  requireVendorArtifacts(options.root)
  const packDirectory = resolve(options.root, 'packages/deep-research-pack')
  return await runLoaderSmoke({
    label: options.label,
    tempDirPrefix: `${options.label}.e2e-`,
    binScript: options.driver,
    libBinScript: options.driver,
    configPath: options.patch,
    binArgs: [options.patch],
    mode: 'src',
    sourceImport: 'tsx/esm',
    tsconfigPath: join(options.root, 'tsconfig.json'),
    processTimeoutMs: options.processTimeoutMs,
    prepare: async (cwd) => { await linkPackIntoIsolatedProfile(cwd, packDirectory) },
  })
}
