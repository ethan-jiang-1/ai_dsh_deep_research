// source-identity.ts — 证据的源码身份纯核（commit + dirty），供 smoke/entry 结果锚定到工作树。
//
export interface SourceIdentity {
  readonly commit: string | null
  readonly dirty: boolean | null
}
export type SourceIdentityGit = (args: readonly string[]) => string | null
export function sourceIdentityOf(readGit: SourceIdentityGit): SourceIdentity {
  const commitOutput = readGit(['rev-parse', '--verify', 'HEAD'])
  const statusOutput = readGit(['status', '--porcelain'])
  const commit = commitOutput === null ? null : commitOutput.trim()
  return {
    commit: commit === null || commit === '' ? null : commit,
    dirty: statusOutput === null ? null : statusOutput.trim() !== '',
  }
}
