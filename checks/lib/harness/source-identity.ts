// source-identity.ts — 证据的源码身份纯核（commit + dirty），供 smoke/entry 结果锚定到工作树。
//
// 为什么存在：2026-12-14 L1 体检的 D10 发现 client-load 证据只写 status/时间/失败列表，
// 不能回答“这份绿灯对应哪个 commit”。证据若不能指回源提交，就不能作为当前 HEAD 的验收依据。
// 判据本身零 fs / 零 child_process；git 调用由消费方注入，测试可直接传假 runner。

/** 证据绑定的工作树身份。 */
export interface SourceIdentity {
  /** `git rev-parse --verify HEAD` 的完整 40 位 commit；非 git/读不到 = null。 */
  readonly commit: string | null
  /** 工作树是否存在已跟踪改动或未忽略的未跟踪文件；读不到 = null。 */
  readonly dirty: boolean | null
}

/** 只读 git 文本 runner：成功返回 stdout，失败（非 0 / 不可执行）返回 null。 */
export type SourceIdentityGit = (args: readonly string[]) => string | null

/**
 * 从注入的 git runner 读取源码身份。
 * @param readGit - 参数为 git 参数列表；必须使用 worktree 模式隔离 GIT_DIR 等继承变量。
 * @returns commit（trim 后非空）与 dirty；任何一项读不到都显式给 null，不伪装成干净的旧值。
 */
export function sourceIdentityOf(readGit: SourceIdentityGit): SourceIdentity {
  const commitOutput = readGit(['rev-parse', '--verify', 'HEAD'])
  const statusOutput = readGit(['status', '--porcelain'])
  const commit = commitOutput === null ? null : commitOutput.trim()
  return {
    commit: commit === null || commit === '' ? null : commit,
    dirty: statusOutput === null ? null : statusOutput.trim() !== '',
  }
}
