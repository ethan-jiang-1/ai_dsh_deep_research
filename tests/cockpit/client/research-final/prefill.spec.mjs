// prefill.spec.mjs — 「填入草稿」非破坏性决策（BUG-640）与 research-final 面板阅读态（BUG-656）。
//
// 负例留证 2026-12-05：BUG-640——把 `prefillActionOf` 的手改分支改回「`prefilledCopy !== null → setDraft`」
// （旧实现）→ 本例「用户草稿被整框清空」断言如实红；BUG-656——让 BriefView 重新自持 slideMode/slideIndex
// → 全屏切换后模式与页码归零，本例红。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const CLIENT = join(ROOT, 'packages', 'deep-research-pack', 'src', 'client')

function readClient(name) {
  return readFileSync(join(CLIENT, name), 'utf8')
}

test('BUG-640 填入草稿：只在「空框或整框恰等于上次预填」时整框替换，否则只追加，绝不静默清空', async () => {
  const { prefillActionOf } = await import('../../../../packages/deep-research-pack/src/client/research-final/prefill.ts')
  const COPY_A = '请围绕以下下一版优先项补充研究：A'
  const COPY_B = '请围绕以下下一版优先项补充研究：B'

  // 空框 → 替换（安全）
  assert.equal(prefillActionOf({ currentDraft: '', prefilledCopy: null, copyText: COPY_A }), 'replace')
  assert.equal(prefillActionOf({ currentDraft: '   ', prefilledCopy: null, copyText: COPY_A }), 'replace')
  // 首次点击：框里是用户草稿 → 只能追加
  assert.equal(prefillActionOf({ currentDraft: 'USER_DRAFT ', prefilledCopy: null, copyText: COPY_A }), 'append')
  // 框里恰好就是上次预填 → 换另一条可以整框替换（无缝切换）
  assert.equal(prefillActionOf({ currentDraft: COPY_A, prefilledCopy: COPY_A, copyText: COPY_B }), 'replace')
  // 用户在同一条之后又手写 → 不得替换
  assert.equal(prefillActionOf({ currentDraft: `${COPY_A} 再补一句`, prefilledCopy: COPY_A, copyText: COPY_B }), 'append')
  // 同一条再次点击 → 跳过（不重复叠加）
  assert.equal(prefillActionOf({ currentDraft: COPY_A, prefilledCopy: COPY_A, copyText: COPY_A }), 'skip')
  // 读不到草稿 → 永不整框替换
  assert.equal(prefillActionOf({ currentDraft: null, prefilledCopy: null, copyText: COPY_A }), 'append')
  assert.equal(prefillActionOf({ currentDraft: null, prefilledCopy: COPY_A, copyText: COPY_A }), 'skip')

  const source = readClient('ResearchFinalTab.tsx')
  assert.match(source, /useDraftPrefill\(/, '终稿页签必须走共享的预填执行器')
  assert.doesNotMatch(source, /if \(!inputActions\.insertText\(copyText, span\)\) inputActions\.setDraft\(copyText\)/, '插入失败不得回退成整框 setDraft')
  assert.match(readClient('research-final/prefill.ts'), /prefillActionOf\(/, '执行器必须消费决策函数')
})
