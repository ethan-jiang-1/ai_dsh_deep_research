/**
 * doctor/index.ts — `dsh-deep-research-pack/doctor` 公开入口（发布物 `lib/doctor.js`）。
 *
 * 导出 CLI 入口 `runDoctorCli`、凭据可用性检查 `credentialStatus`、`CREDENTIALS_FILENAME` 与 `resolveDshHome`；
 * 全部导出均采用自包含类型签名的显式委托，保证 `lib/types/doctor/index.d.ts` 零 `internal/` 或 `lib/shared/` 泄露。
 */
import { runDoctorCli as runDoctorCliImpl } from './internal/cli.ts'
import {
  CREDENTIALS_FILENAME as CREDENTIALS_FILENAME_RAW,
  credentialStatus as credentialStatusImpl,
} from './internal/credentials-status.ts'
import { resolveDshHome as resolveDshHomeImpl } from './dsh-home.ts'

/** DSH 存储凭据文件名（唯一字面量）。 */
export const CREDENTIALS_FILENAME: string = CREDENTIALS_FILENAME_RAW

/** 凭据检测入参（自包含声明，避免公开 `.d.ts` 穿透 `internal/` 或 `lib/shared/`）。 */
export interface CredentialStatusOptions {
  readonly env?: Record<string, string | undefined>
  readonly dshHome: string
  readonly workspace?: string | null
  readonly cwd?: string
}

/** 凭据可用性检测结果（自包含声明）。 */
export interface CredentialStatusResult {
  readonly ok: boolean
  readonly source: string | null
  readonly detail: string
  readonly path?: string
}

/**
 * 执行 `dsh-deep-research-doctor` 安装形状/配置诊断并将退出码写回当前进程。
 * @param argv - 命令行参数列表（默认 `process.argv.slice(2)`）。
 */
export function runDoctorCli(argv?: readonly string[]): void {
  runDoctorCliImpl(argv)
}

/**
 * 解析 DSH home：非空白 `$DSH_HOME` 优先，否则 `<home>/.dsh`；结果按 cwd 绝对化。
 * @param env - 环境变量映射（默认 `process.env`）。
 * @param home - 当前用户 home 目录（默认 `os.homedir()`）。
 * @returns 绝对化后的 DSH home 路径。
 */
export function resolveDshHome(
  env?: Record<string, string | undefined>,
  home?: string,
): string {
  return resolveDshHomeImpl(env, home)
}

/**
 * 判定运行模型所需的 `DEEPSEEK_API_KEY` 是否已配置（仅检查存在与非空，绝不外泄值）。
 * @param options - 环境变量与 home/工作区路径输入。
 * @returns 可用性结论与命中来源说明。
 */
export function credentialStatus(options: CredentialStatusOptions): CredentialStatusResult {
  return credentialStatusImpl(options)
}
