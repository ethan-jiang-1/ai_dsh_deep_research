// release-anchor.ts — 发布/移交锚的纯判据（无 I/O、无 git、无环境读取）。
//
export const SEMVER = /^\d+\.\d+\.\d+$/
export interface ReleaseProblem {
  code: string
  message: string
}
export interface ReleaseAnchorInput {
  rootVersion: unknown
  packVersion: unknown
  headTag?: string | null | undefined
  headTagType?: string | null | undefined
  existingTagCommit?: string | null | undefined
  headCommit?: string | null | undefined
  checkHeadTag?: boolean | undefined
  dirty?: boolean | undefined
}
export interface HandoffAnchorInput {
  version: string
  tag?: string | null | undefined
  tagType?: string | null | undefined
  tagCommit?: string | null | undefined
  headCommit?: string | null | undefined
  worktreeClean?: boolean | null | undefined
  tarballSha?: string | null | undefined
  manualSha?: string | null | undefined
  manualVersion?: string | null | undefined
  manifestSha?: string | null | undefined
  artifactFresh?: boolean | null | undefined
  mode?: string | undefined
}
export interface ReleaseAnchorCollected {
  inRepo: boolean
  rootVersion: unknown
  packVersion: unknown
  headTag: string | null
  headTagType: string | null
  existingTagCommit: string | null
  headCommit: string | null
  dirty: boolean
}
const problem = (code: string, message: string): ReleaseProblem => ({ code, message })
export function evaluateRelease({
  rootVersion,
  packVersion,
  headTag = null,
  headTagType = null,
  existingTagCommit = null,
  headCommit = null,
  checkHeadTag = true,
  dirty = false,
}: ReleaseAnchorInput): ReleaseProblem[] {
  const problems: ReleaseProblem[] = []
  if (typeof rootVersion !== 'string' || !SEMVER.test(rootVersion)) {
    problems.push(problem('release-root-version-invalid', `root package.json version 不是三段 semver：${JSON.stringify(rootVersion)}`))
  }
  if (typeof packVersion !== 'string' || !SEMVER.test(packVersion)) {
    problems.push(problem('release-pack-version-invalid', `pack package.json version 不是三段 semver：${JSON.stringify(packVersion)}`))
  }
  if (problems.length === 0 && rootVersion !== packVersion) {
    problems.push(problem('release-version-drift', `版本漂移：root ${String(rootVersion)} ≠ pack ${String(packVersion)}——发布版本以 pack 为准，root 必须镜像`))
  }
  if (checkHeadTag && headTag !== null) {
    if (!SEMVER.test(headTag)) {
      problems.push(problem('release-head-tag-not-semver', `HEAD 的 tag 名不是三段 semver：${headTag}`))
    } else if (headTag !== packVersion && !dirty) {
      problems.push(problem('release-head-tag-version-mismatch', `HEAD tag ${headTag} ≠ pack version ${String(packVersion)}——tag 必须指向该版本已提交的 commit`))
    }
    if (headTagType !== 'tag') {
      problems.push(problem('release-head-tag-not-annotated', `tag ${headTag} 是 ${String(headTagType)}，不是 annotated tag（发布 tag 必须 git tag -a）`))
    }
  }
  if (
    (!checkHeadTag || headTag === null || dirty)
    && typeof existingTagCommit === 'string'
    && typeof headCommit === 'string'
    && existingTagCommit !== headCommit
  ) {
    problems.push(problem(
      'release-version-tag-already-used',
      `版本 ${String(packVersion)} 的 tag 已指向历史 commit ${existingTagCommit.slice(0, 7)}（≠ HEAD ${headCommit.slice(0, 7)}）——已打 tag 的版本号不得复用，请先升版再打包或移交`,
    ))
  }
  return problems
}
export function evaluateHandoff({
  version,
  tag = null,
  tagType = null,
  tagCommit = null,
  headCommit = null,
  worktreeClean = null,
  tarballSha = null,
  manualSha = null,
  manualVersion = null,
  manifestSha = null,
  artifactFresh = null,
  mode = 'sender',
}: HandoffAnchorInput): ReleaseProblem[] {
  const problems: ReleaseProblem[] = []
  if (tag === null) {
    problems.push(problem('handoff-tag-missing', `当前版本 ${version} 没有 annotated tag——先 commit 版本变更并 git tag -a ${version} -m "${version}"`))
  } else {
    if (tag !== version) problems.push(problem('handoff-tag-version-mismatch', `tag ${tag} ≠ 当前版本 ${version}`))
    if (tagType !== 'tag') problems.push(problem('handoff-tag-not-annotated', `tag ${tag} 是 ${String(tagType)}，不是 annotated tag`))
    if (tagCommit === null || headCommit === null || tagCommit !== headCommit) {
      problems.push(problem('handoff-tag-not-head', `tag ${tag} 不指向 HEAD（tag ${String(tagCommit)} vs HEAD ${String(headCommit)}）——移交必须在“该版本已提交”的 commit 上`))
    }
  }
  if (worktreeClean !== true) {
    problems.push(problem('handoff-worktree-dirty', '工作树有未提交改动——先 commit，移交包必须来自干净树'))
  }
  if (tarballSha === null) {
    problems.push(problem('handoff-tarball-missing', '缺少 `_dist/dsh-deep-research-pack-<version>.tgz`——先 node tools/release/export-dist.ts'))
  }
  if (manualSha === null || manualVersion === null) {
    problems.push(problem('handoff-manual-missing', '缺少 `_dist/安装手册.md` 或其版本/sha 表头——先重导出'))
  } else {
    if (manualVersion !== version) {
      problems.push(problem('handoff-manual-version-mismatch', `安装手册版本 ${manualVersion} ≠ 当前版本 ${version}——重导出，不手改`))
    }
    if (tarballSha !== null && manualSha !== tarballSha) {
      problems.push(problem('handoff-manual-sha-mismatch', `安装手册 sha256 ${manualSha} ≠ 制品 ${tarballSha}——手册与 tarball 漂移，重导出`))
    }
  }
  if (manifestSha === null) {
    problems.push(problem('handoff-manifest-missing', '缺少 `_dist/build-manifest.json`——重导出以写源指纹'))
  } else if (tarballSha !== null && manifestSha !== tarballSha) {
    problems.push(problem('handoff-manifest-sha-mismatch', `build-manifest sha ${manifestSha} ≠ 制品 ${tarballSha}——重导出`))
  }
  if (mode !== 'receiver' && artifactFresh !== true) {
    problems.push(problem('handoff-artifact-stale', 'tarball 不是由当前 pack 源生成（build-manifest 源指纹不匹配）——先 node tools/release/export-dist.ts'))
  }
  return problems
}
export function collectReleaseAnchorInput({ rootVersion, packVersion, runGit }: {
  rootVersion: unknown
  packVersion: unknown
  runGit: (args: readonly string[]) => { status: number | null, stdout?: string | null }
}): ReleaseAnchorCollected {
  const inside = runGit(['rev-parse', '--is-inside-work-tree'])
  if (inside.status !== 0 || (inside.stdout ?? '').trim() !== 'true') {
    return {
      inRepo: false,
      rootVersion,
      packVersion,
      headTag: null,
      headTagType: null,
      existingTagCommit: null,
      headCommit: null,
      dirty: false,
    }
  }
  const described = runGit(['describe', '--tags', '--exact-match', 'HEAD'])
  const headTag = described.status === 0 ? (described.stdout ?? '').trim() || null : null
  const headTagType = headTag === null
    ? null
    : (runGit(['cat-file', '-t', `refs/tags/${headTag}`]).stdout ?? '').trim() || null
  const headRes = runGit(['rev-parse', 'HEAD'])
  const headCommit = headRes.status === 0 ? (headRes.stdout ?? '').trim() || null : null
  const packTagRef = typeof packVersion === 'string' && packVersion.length > 0 ? `refs/tags/${packVersion}` : null
  const packTagExists = packTagRef !== null && runGit(['rev-parse', '--verify', '--quiet', packTagRef]).status === 0
  const existingTagCommit = packTagExists && typeof packVersion === 'string'
    ? (runGit(['rev-parse', `${packVersion}^{commit}`]).stdout ?? '').trim() || null
    : null
  const status = runGit(['status', '--porcelain'])
  const dirty = status.status === 0 && (status.stdout ?? '').trim() !== ''
  return {
    inRepo: true,
    rootVersion,
    packVersion,
    headTag,
    headTagType,
    existingTagCommit,
    headCommit,
    dirty,
  }
}
export const problemCodes = (problems: readonly ReleaseProblem[]): string[] => problems.map(p => p.code)
