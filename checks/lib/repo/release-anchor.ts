// release-anchor.ts — 发布/移交锚的纯判据（无 I/O、无 git、无环境读取）。
//
// 为什么存在：0.3.4 的 annotated tag 在 ec652a30（2026-11-13，manual sha f41a6b），
// 而工作树/`_dist` 的 0.3.4 制品在 2026-11-14 由 HEAD 重建（manual sha eed98）——
// 同版本号两套制品，`release-check` 只看 HEAD 是否打了同名 tag，不把 tag 与制品配对，
// 所以两边都“合法”。本模块把配对关系变成可测的纯函数：tag 名/类型/commit、工作树、
// manual sha、build-manifest sha、artifact freshness 全部作为输入，缺一即红。
//
// 边界：只判“发布锚”，不判包内容（`dist-tarball`/`pack-manifest` 管）；不读盘是刻意的，
// `release-check` 负责取事实，测试直接喂矩阵。

/** 三段 semver；与 checks/release/release-check.ts 及 release-version 门禁同形。 */
export const SEMVER = /^\d+\.\d+\.\d+$/

/** 发布锚问题行（机器可判别 code + 人话）。 */
export interface ReleaseProblem {
  code: string
  message: string
}

/** `evaluateRelease` 输入：事实由调用方取，本模块零 I/O（未知形状按「非法」判红）。 */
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

/** `evaluateHandoff` 输入：null = 该事实缺席（缺席本身是问题）。 */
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

/** `collectReleaseAnchorInput` 的结果（非 git 树安全退回未打 tag 的形态）。 */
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

/**
 * 版本面：root 镜像 pack；checkHeadTag 为真时（release-check）要求 HEAD tag 同名且 annotated；
 * 同名 tag 若已存在于历史 commit（≠ HEAD）时始终报错（checkHeadTag: false 允许在已打 tag 的 HEAD 上升版）。
 * @param {{ rootVersion: unknown, packVersion: unknown, headTag?: string | null, headTagType?: string | null, existingTagCommit?: string | null, headCommit?: string | null, checkHeadTag?: boolean }} input
 */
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
    } else if (headTag !== packVersion && dirty !== true) {
      problems.push(problem('release-head-tag-version-mismatch', `HEAD tag ${headTag} ≠ pack version ${String(packVersion)}——tag 必须指向该版本已提交的 commit`))
    }
    if (headTagType !== 'tag') {
      problems.push(problem('release-head-tag-not-annotated', `tag ${headTag} 是 ${String(headTagType)}，不是 annotated tag（发布 tag 必须 git tag -a）`))
    }
  }
  if (
    (!checkHeadTag || headTag === null || dirty === true)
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

/**
 * 移交锚：当前版本的 annotated tag 必须指向 HEAD；工作树干净；`_dist` 三件同源。
 * 输入允许 null 表示“缺席”；缺席本身是问题（移交必须有制品）。
 * mode='receiver'：clean clone 无 `lib/`，无法重算源指纹；只查 tag/manual/tarball/manifest
 * 对齐，跳过 `artifactFresh`。sender 的 `--handoff` 仍必须 fresh。
 */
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

/**
 * 通过调用方注入的只读 git runner 收集 HEAD/tag 锚输入；非 git 工作树返回未打 tag 的安全输入。
 * 保持本模块零 child_process/I/O 依赖，方便 release-check / export-dist / verify-gate 与单测共用一源。
 * @param {{ rootVersion: unknown, packVersion: unknown, runGit: (args: string[]) => { status: number | null, stdout?: string | null } }} input
 */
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

/** 便于 CLI/测试把问题列表压成一行。 */
export const problemCodes = (problems: readonly ReleaseProblem[]): string[] => problems.map(p => p.code)
