# Agent Note: release-check 允许脏工作树的版本 bump

Status: implemented

## Problem

0.4.13 升版时 `node checks/release/release-check.ts` 红：HEAD 仍带 0.4.12 tag，pack 0.4.13，`release-head-tag-version-mismatch`。但版本 bump 还没 commit，这是合法发布前态；pre-commit 的 `release-version` 门（`e-workspace`，`checkHeadTag:false`）已放行，`release-check` 默认却死锁。0.4.12 之前 HEAD 未打 tag，没暴露。

## Decision

- `collectReleaseAnchorInput` 增加 `dirty`（`git status --porcelain` 非空）；`ReleaseAnchorInput`/`Collected` 同步。
- `evaluateRelease` 在 `dirty` 时跳过 `release-head-tag-version-mismatch`；`release-version-tag-already-used` 在 `dirty` 时仍生效（新版本号的历史 tag 复用不能放行）。
- `--handoff` 仍要求 `worktreeClean` 且 tag=HEAD；clean clone/CI 的默认检查不变。

## Consequences

- `release-check` 默认可在 commit 前跑；commit 后 HEAD 未打 tag 的发布前态也通过；tag 后 handoff 通过。
- 脏树上的同一版本（未 bump）仍被既有 `release-version-tag-already-used` 拦住；`dirty` 不会把已发布 tag 的复用放行。
- 代价：每次 `release-check` 多一次 `git status --porcelain`；clean 树结果与旧版一致。

## Alternatives considered

- **要求先 commit 再跑 release-check**：把版本 bump 的 pre-commit 反馈推迟，`release.md` step 5 的“发布前”检查失去意义。输给 dirty 例外。
- **在 release-check 里一律跳过 head-tag mismatch**：clean 树上的旧 tag + 新高版本（错提交）会漏。输给 dirty 条件。
- **放宽 handoff 的 clean 要求**：移交制品必须来自干净树；不放宽。

## Evidence

- 红：0.4.13 升版后 `node checks/release/release-check.ts` → `HEAD tag 0.4.12 ≠ pack version 0.4.13`（exit 1）。
- 绿：加 dirty 例外后同命令 OK；`release-anchor.test.ts` 的三条断言（脏 bump 通过、脏复用红、clean mismatch 红）全绿；`gates.e2e --gate=release-version` 既有红案保留。
