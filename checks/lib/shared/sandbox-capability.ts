// sandbox-capability.ts — 嵌套沙箱探测的判据（BUG-349），纯函数。
// darwin：sandbox-exec 探测失败或 EPERM = 脚本层沙箱不可用（当前进程已在外层沙箱里）；
// 其它平台 = 未知（null，不声明）。调用方负责真正 spawn 探测并注入 env/诊断。

/** 沙箱探测事实：调用方 spawn 探测后的平台 / 退出码 / errno code（无 errno = 缺省）。 */
export interface SandboxProbeFacts {
  readonly platform: string
  readonly status: number | null
  readonly errorCode?: string | undefined
}

/**
 * 判据：darwin 上探测非零或 EPERM = 不可用；其余 darwin = 可用；非 darwin = 未知（null）。
 * @param facts 探测事实（`errorCode` 缺省/undefined 都按「无 errno」处理）。
 */
export function sandboxAvailability({ platform, status, errorCode }: SandboxProbeFacts): boolean | null {
  if (platform !== 'darwin') return null
  if (errorCode === 'EPERM' || status !== 0) return false
  return true
}
