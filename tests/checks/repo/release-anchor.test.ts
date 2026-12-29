// release-anchor — 发布/移交锚的变异矩阵。
//
// 事故形态（2026-11-15 接手诊断）：0.3.4 tag 在 ec652a30（manual sha f41a6b），
// 但工作树的 0.3.4 `_dist` 制品由 HEAD 在次日重建（manual sha eed98）。`release-check`
// 只看 HEAD 是否打了同名 tag；`dist-tarball` 只看手册 sha = 制品 sha。两边各自绿，
// tag 与制品却从未被配对。本测试把配对判据钉成变异矩阵：每个输入错位都必须点名。
//
// 反证：本文件先于 `checks/lib/repo/release-anchor.ts` 落地时红（模块缺席）；实现后绿。
// 真实世界红证 = `node checks/release/release-check.ts --handoff` 在 0.3.4 树上失败
// （tag 不指向 HEAD + 手册 sha 与 tag 制品不一致），0.3.5 锚定后绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { collectReleaseAnchorInput, evaluateHandoff, evaluateRelease, problemCodes } from '../../../checks/lib/repo/release-anchor.ts'

interface AnchorProblem {
  code: string
  message: string
}

interface HandoffInput {
  version: string
  tag?: string | null
  tagType?: string | null
  tagCommit?: string | null
  headCommit?: string | null
  worktreeClean?: boolean | null
  tarballSha?: string | null
  manualSha?: string | null
  manualVersion?: string | null
  manifestSha?: string | null
  artifactFresh?: boolean | null
  mode?: string
}

const evalHandoff = evaluateHandoff as (input: HandoffInput) => AnchorProblem[]
const codesOf = (problems: readonly AnchorProblem[]): string[] => {
  const result: unknown = problemCodes(problems)
  if (!Array.isArray(result) || !result.every((item): item is string => typeof item === 'string')) {
    assert.fail(`expected string[] from problemCodes, got ${JSON.stringify(result)}`)
  }
  return result
}

const SHA_A = 'a'.repeat(64)
const SHA_B = 'b'.repeat(64)
const COMMIT_A = '1'.repeat(40)
const COMMIT_B = '2'.repeat(40)

const validHandoff: HandoffInput = {
  version: '0.3.5',
  tag: '0.3.5',
  tagType: 'tag',
  tagCommit: COMMIT_A,
  headCommit: COMMIT_A,
  worktreeClean: true,
  tarballSha: SHA_A,
  manualSha: SHA_A,
  manualVersion: '0.3.5',
  manifestSha: SHA_A,
  artifactFresh: true,
}

test('handoff：全对齐接受', () => {
  assert.deepEqual(evalHandoff(validHandoff), [])
})

test('handoff：tag 缺席 / 不指向 HEAD / lightweight 各自点名', () => {
  assert.ok(codesOf(evalHandoff({ ...validHandoff, tag: null })).includes('handoff-tag-missing'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, tagCommit: COMMIT_B })).includes('handoff-tag-not-head'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, tagType: 'commit' })).includes('handoff-tag-not-annotated'))
})

test('handoff：手册 sha / manifest sha / 源指纹 / 工作树任一错位即红', () => {
  assert.ok(codesOf(evalHandoff({ ...validHandoff, manualSha: SHA_B })).includes('handoff-manual-sha-mismatch'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, manifestSha: SHA_B })).includes('handoff-manifest-sha-mismatch'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, artifactFresh: false })).includes('handoff-artifact-stale'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, worktreeClean: false })).includes('handoff-worktree-dirty'))
})

test('handoff：handoff receiver 只查 tag/manual/tarball/manifest，不重算源指纹', () => {
  assert.deepEqual(evalHandoff({ ...validHandoff, mode: 'receiver', artifactFresh: null }), [])
  assert.ok(codesOf(evalHandoff({ ...validHandoff, mode: 'receiver', artifactFresh: null, manualSha: SHA_B })).includes('handoff-manual-sha-mismatch'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, artifactFresh: false })).includes('handoff-artifact-stale'))
})

test('handoff：手册版本漂移 / 制品缺席不得静默', () => {
  assert.ok(codesOf(evalHandoff({ ...validHandoff, manualVersion: '0.3.4' })).includes('handoff-manual-version-mismatch'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, tarballSha: null })).includes('handoff-tarball-missing'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, manualSha: null, manualVersion: null })).includes('handoff-manual-missing'))
  assert.ok(codesOf(evalHandoff({ ...validHandoff, manifestSha: null })).includes('handoff-manifest-missing'))
})

test('release：root/pack 漂移、HEAD tag 同名与 annotated 各自点名', () => {
  assert.deepEqual(evaluateRelease({ rootVersion: '0.3.5', packVersion: '0.3.5', headTag: '0.3.5', headTagType: 'tag' }), [])
  assert.ok(codesOf(evaluateRelease({ rootVersion: '0.3.4', packVersion: '0.3.5' })).includes('release-version-drift'))
  assert.ok(codesOf(evaluateRelease({ rootVersion: '0.3.5', packVersion: '0.3.5', headTag: '0.3.4', headTagType: 'tag' })).includes('release-head-tag-version-mismatch'))
  assert.ok(codesOf(evaluateRelease({ rootVersion: '0.3.5', packVersion: '0.3.5', headTag: '0.3.5', headTagType: 'commit' })).includes('release-head-tag-not-annotated'))
  assert.ok(codesOf(evaluateRelease({ rootVersion: '0.3', packVersion: '0.3' })).includes('release-root-version-invalid'))
})

test('release：脏树版本 bump 放行 head-tag mismatch；新版本号历史 tag 复用仍红', () => {
  assert.deepEqual(evaluateRelease({
    rootVersion: '0.3.11',
    packVersion: '0.3.11',
    headTag: '0.3.10',
    headTagType: 'tag',
    existingTagCommit: null,
    headCommit: COMMIT_B,
    dirty: true,
  }), [])
  assert.ok(codesOf(evaluateRelease({
    rootVersion: '0.3.11',
    packVersion: '0.3.11',
    headTag: '0.3.10',
    headTagType: 'tag',
    existingTagCommit: COMMIT_A,
    headCommit: COMMIT_B,
    dirty: true,
  })).includes('release-version-tag-already-used'))
  assert.ok(codesOf(evaluateRelease({
    rootVersion: '0.3.11',
    packVersion: '0.3.11',
    headTag: '0.3.10',
    headTagType: 'tag',
    existingTagCommit: null,
    headCommit: COMMIT_B,
  })).includes('release-head-tag-version-mismatch'))
})

test('release：同名 tag 已存在于历史 commit（≠ HEAD）时默认模式即报红，防同版本号双制品', () => {
  assert.ok(
    codesOf(evaluateRelease({
      rootVersion: '0.3.8',
      packVersion: '0.3.8',
      headTag: null,
      headTagType: null,
      existingTagCommit: COMMIT_A,
      headCommit: COMMIT_B,
    })).includes('release-version-tag-already-used'),
  )
  assert.deepEqual(evaluateRelease({
    rootVersion: '0.3.9',
    packVersion: '0.3.9',
    headTag: null,
    headTagType: null,
    existingTagCommit: null,
    headCommit: COMMIT_B,
  }), [])
  assert.deepEqual(evaluateRelease({
    rootVersion: '0.3.8',
    packVersion: '0.3.8',
    headTag: '0.3.8',
    headTagType: 'tag',
    existingTagCommit: COMMIT_A,
    headCommit: COMMIT_A,
  }), [])
})

test('release：collectReleaseAnchorInput 在非 git 树安全退回、在旧 tag 已存在时触发 tag-already-used', () => {
  const noGit = collectReleaseAnchorInput({
    rootVersion: '0.3.9',
    packVersion: '0.3.9',
    runGit: () => ({ status: 128, stdout: '' }),
  })
  assert.equal(noGit.inRepo, false)
  assert.deepEqual(evaluateRelease(noGit), [])

  const reused = collectReleaseAnchorInput({
    rootVersion: '0.3.9',
    packVersion: '0.3.9',
    runGit: (args) => {
      const cmd = args.join(' ')
      if (cmd === 'rev-parse --is-inside-work-tree') return { status: 0, stdout: 'true\n' }
      if (cmd === 'describe --tags --exact-match HEAD') return { status: 128, stdout: '' }
      if (cmd === 'rev-parse HEAD') return { status: 0, stdout: `${COMMIT_B}\n` }
      if (cmd === 'rev-parse --verify --quiet refs/tags/0.3.9') return { status: 0, stdout: `${COMMIT_A}\n` }
      if (cmd === 'rev-parse 0.3.9^{commit}') return { status: 0, stdout: `${COMMIT_A}\n` }
      return { status: 1, stdout: '' }
    },
  })
  assert.equal(reused.inRepo, true)
  assert.ok(codesOf(evaluateRelease(reused)).includes('release-version-tag-already-used'))

  // checkHeadTag: false（供 verify/export-dist）：HEAD 已带旧版 tag 0.3.10 时，工作树升版 0.3.11 不得死锁
  assert.deepEqual(evaluateRelease({
    rootVersion: '0.3.11',
    packVersion: '0.3.11',
    headTag: '0.3.10',
    headTagType: 'tag',
    existingTagCommit: null,
    headCommit: COMMIT_B,
    checkHeadTag: false,
  }), [])

  // checkHeadTag: false 下，HEAD 带旧版 0.3.10 tag 但工作树仍复用更早历史 tag 0.3.9 时仍必报 tag-already-used
  assert.ok(
    codesOf(evaluateRelease({
      rootVersion: '0.3.9',
      packVersion: '0.3.9',
      headTag: '0.3.10',
      headTagType: 'tag',
      existingTagCommit: COMMIT_A,
      headCommit: COMMIT_B,
      checkHeadTag: false,
    })).includes('release-version-tag-already-used'),
  )
})

// 负例留证 2026-12-23：BUG-1194 — handoffInstructions 剥除 repoUrl 嵌入凭据并原子写盘。
test('BUG-1194: handoffInstructions strips embedded credentials from repoUrl', async () => {
  const { readFileSync } = await import('node:fs')
  const pathMod = await import('node:path')
  const src = readFileSync(pathMod.join(import.meta.dirname, '../../../tools/release/export-handoff.ts'), 'utf8')
  assert.match(src, /function sanitizeRepoUrl\b/)
  assert.match(src, /u\.username\s*=\s*''/)
  assert.match(src, /u\.password\s*=\s*''/)
  assert.match(src, /renameSync\(tempOut,\s*outPath\)/)
  assert.match(src, /rev-parse[\s\S]{0,120}\.status\s*!==\s*0/)
})
