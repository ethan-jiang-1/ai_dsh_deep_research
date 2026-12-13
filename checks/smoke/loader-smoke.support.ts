// loader-smoke.support.ts — 两个真 Loader 冒烟（method-library-tool.e2e / model-experience.e2e）的共享装配。
// 被谁消费：checks/smoke/method-library-tool.e2e.ts、checks/smoke/model-experience.e2e.ts（唯二）。
//
// 为什么存在（jscpd 实测 1 处克隆）：两个冒烟曾各抄同一段 runLoaderSmoke 装配——src 启动模式、
// tsconfig paths、`binArgs = [configPath]`，以及「在隔离 cwd 的 headless profile node_modules 里
// 链接本包」的 prepare（jscpd 16 行同文）。判据/断言仍住各冒烟：本件只统一装配面，
// `processTimeoutMs` 与夹具 driver/patch 仍由调用方声明（两个冒烟的时间预算不同）。
//
// 失败可见性不变：装配异常原样抛出（runLoaderSmoke 自持子进程 kill/临时目录清理），
// 断言面（stderr 为空 + 末行 JSON）仍由各冒烟逐条判定。
import { mkdir, lstat, symlink } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { runLoaderSmoke } from '@deepseek-ai/dsh-loader-smoke'
import { requireVendorArtifacts } from '../lib/harness/vendor-artifacts.ts'

/** 一次真 Loader 冒烟的子进程输出（断言面：stdout 末行 JSON + stderr 必须为空）。 */
export interface PackLoaderSmokeOutput {
  readonly stdout: string
  readonly stderr: string
}

/** `runPackLoaderSmoke` 的入参：夹具位置 + 成本预算（两个冒烟的时间预算不同，由调用方声明）。 */
export interface PackLoaderSmokeOptions {
  /** 仓根（调用方按 `import.meta.url` 解析）。 */
  readonly root: string
  /** 冒烟标签（= runLoaderSmoke 的 label 与临时目录前缀 `<label>.e2e-`，也是诊断名）。 */
  readonly label: string
  /** 夹具 driver 的绝对路径（bin/lib 两模式同一入口）。 */
  readonly driver: string
  /** 夹具 cordis.patch.yml 的绝对路径（同时作 binArgs[0]）。 */
  readonly patch: string
  /** 子进程预算（毫秒；由调用方按自身成本声明）。 */
  readonly processTimeoutMs: number
}

/**
 * 隔离 profile 里链接本包：headless profile 的 `node_modules/dsh-deep-research-pack` 必须解析到
 * 工作树（夹具驱动按包名加载本包）。既有链接在场 = 隔离 cwd 被污染，fail-loud 而不是覆盖。
 * @param cwd runLoaderSmoke 给的隔离工作目录。
 * @param packDirectory 本包绝对路径。
 */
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

/**
 * 起一次本仓真 Loader 冒烟：src 模式 + tsx 源导入 + 仓 tsconfig + 隔离 profile 链接本包。
 * @param options 仓根 / 标签 / 夹具 driver 与 patch / 子进程预算。
 * @returns 子进程的 stdout 与 stderr（stderr 非空 = 冒烟断言红，由调用方判定）。
 */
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
