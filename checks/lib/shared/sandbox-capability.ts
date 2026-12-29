// sandbox-capability.ts — 嵌套沙箱探测的判据（BUG-349），纯函数。
// darwin：sandbox-exec 探测失败或 EPERM = 脚本层沙箱不可用（当前进程已在外层沙箱里）；
export interface SandboxProbeFacts {
  readonly platform: string
  readonly status: number | null
  readonly errorCode?: string | undefined
}
export function sandboxAvailability({ platform, status, errorCode }: SandboxProbeFacts): boolean | null {
  if (platform !== 'darwin') return null
  if (errorCode === 'EPERM' || status !== 0) return false
  return true
}
