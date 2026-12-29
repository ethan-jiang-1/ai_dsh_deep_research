// patch-targets-parity.vendor.spec.ts — 差分契约守卫（BUG-773）：
// 用 vendor/dsh/packages/fs/fs-patch/src/parse.ts#parsePatch 作为权威预言机，
// 验证 pack 纯核 extractApplyPatchOps / extractApplyPatchPaths 对全部合法 patch（前导空白、
// Unicode 空白、CRLF、heredoc EOF 包装、Add/Update/Delete/Move to、多文件与 update hunk 内
// 带空格的 ` *** Update File:` 上下文行）保持 100% 语义等价，并在畸形/截断 patch 时 fail-closed。
//
// 负例留证 2026-12-13：BUG-773——手抄 `/^\*\*\*\s+(?:Add File|...):/` 忽略 `parsePatch`
// 的 `trim` / heredoc 规则，在前导空格或 heredoc 样本上与 `parsePatch` 差分失配红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { parsePatch } from '../../vendor/dsh/packages/fs/fs-patch/src/parse.ts'
import { extractApplyPatchOps, extractApplyPatchPaths } from '../../packages/deep-research-pack/src/lib/events/patch-targets.ts'

function expectedOpsFromVendor(patch: string) {
  return parsePatch(patch).map(op => (
    op.kind === 'update' && op.moveTo !== undefined
      ? { kind: op.kind, path: op.path, moveTo: op.moveTo }
      : { kind: op.kind, path: op.path }
  ))
}

function expectedPathsFromVendor(patch: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const push = (p: string | undefined) => {
    const t = p?.trimEnd() ?? ''
    if (t !== '' && !seen.has(t)) {
      seen.add(t)
      out.push(t)
    }
  }
  for (const op of parsePatch(patch)) {
    push(op.path)
    if (op.kind === 'update') push(op.moveTo)
  }
  return out
}

test('BUG-773 vendor 差分：extractApplyPatchOps / Paths 与 DSH parsePatch 全用例零偏差', () => {
  const validCases = [
    '*** Begin Patch\n *** Update File: method-library.md\n@@\n-old\n+new\n*** End Patch',
    '\n \t*** Begin Patch\r\n\t*** Add File: drt_demo/evidence/e1.md\r\n+line1\r\n*** End Patch\r\n',
    "<<'EOF'\r\n*** Begin Patch\r\n\u3000*** Update File: drt_demo/notes.md\r\n*** Move to: drt_demo/final.md\r\n@@\r\n-a\r\n+b\r\n*** End Patch\r\nEOF",
    '<<EOF\n*** Begin Patch\n*** Delete File: drt_demo/obsolete.md\n*** End Patch\nEOF',
    // BUG-804：冒号后两个空格 → parsePatch 保留前导空格；pack 也必须保留（不再 trimUnicode 掉）。
    '*** Begin Patch\n*** Update File:  drt_demo/final/brief.json\n@@\n-a\n+b\n*** End Patch',
    [
      '*** Begin Patch',
      '*** Update File: drt_demo/review.md',
      '@@',
      '-old',
      ' *** Update File: drt_demo/fake-context.md',
      '+new',
      '*** Add File: drt_demo/evidence/e2.md',
      '+*** Update File: drt_demo/fake-add-content.md',
      '*** End Patch',
    ].join('\n'),
  ]

  for (const patch of validCases) {
    assert.deepEqual(extractApplyPatchOps(patch), expectedOpsFromVendor(patch))
    assert.deepEqual(extractApplyPatchPaths(patch), expectedPathsFromVendor(patch))
  }
})

test('BUG-773 fail-closed：半截/缺少 End Patch 的畸形补丁仍提取已声明目标路径', () => {
  const truncated = '*** Begin Patch\n *** Update File: drt_demo/notes.md\n *** Move to: method-library.md\n@@\n-a'
  assert.throws(() => parsePatch(truncated))
  assert.deepEqual(extractApplyPatchPaths(truncated), ['drt_demo/notes.md', 'method-library.md'])
})
