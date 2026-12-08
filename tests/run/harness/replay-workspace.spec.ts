// replay-workspace 回归 — 场景终态世界树（vendor workspace.final / workspace.expected 语义）。
// 为什么要有这层（snapshots/README 原「场景世界树」设计稿的触发条件）：回放此前只证明请求面与收尾文本，
// 工具/插件往 cwd 写了什么无人断言——"回放绿但世界变了"是 C7 假绿的一个形态。
// 判据 = 文件集 + 相对路径 + 字节数；`.empty` 是空终态的唯一合法表示（git 不跟踪空目录）；symlink 拒绝。
// 反证留证 2026-11-30（首次落地实跑）：① 期望树多放一个文件 → `extra` 红；② 改一个字节 → `drifted` 红；
//   ③ 空目录无 `.empty` → fail-loud；④ 放 symlink → fail-loud；⑤ `.empty` 与文件并存 → fail-loud。
// 边界：比的是**终态**不是过程；不比 mtime/owner（随机器变）；不证明模型"会"写——只证明这份转录下工具面**没写错**。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  EMPTY_MARKER, compareWorkspaceTrees, isolatedCwd, prepareIsolatedCwd, readExpectedTree, snapshotTree, writeExpectedTree,
} from '../../../checks/lib/harness/replay-workspace.mjs'

const withTmp = <T>(fn: (dir: string) => T): T => {
  const dir = mkdtempSync(join(tmpdir(), 'replay-ws-'))
  try { return fn(dir) } finally { rmSync(dir, { recursive: true, force: true }) }
}
const put = (root: string, rel: string, text = 'x'): void => { const full = join(root, rel); mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, text) }

test('isolatedCwd：确定性路径（同参同路）、拒绝带分隔符的 face/case', () => {
  const a = isolatedCwd({ repoRoot: '/r', face: 'research-face', caseId: 'scout' })
  assert.equal(a, isolatedCwd({ repoRoot: '/r', face: 'research-face', caseId: 'scout' }))
  assert.equal(a, '/r/runtime/smoke-workspace/snapshot-replay/research-face/scout/workspace')
  assert.throws(() => isolatedCwd({ repoRoot: '/r', face: 'a/b', caseId: 'scout' }), /replay-workspace/)
})

test('prepareIsolatedCwd：清空旧内容 + 复制 scenario-local 种子；无种子 = 空目录', () =>{  withTmp((tmp) => {
  const cwd = join(tmp, 'ws'); const seed = join(tmp, 'seed')
  put(cwd, 'stale.txt'); put(seed, 'drt_x/run.md'); mkdirSync(join(seed, 'empty-dir'), { recursive: true })
  prepareIsolatedCwd(cwd, seed)
  assert.deepEqual(snapshotTree(cwd).map(f => f.path), ['drt_x/run.md'])
  prepareIsolatedCwd(cwd, null)
  assert.deepEqual(snapshotTree(cwd), [])
}) })

test('snapshotTree：相对 posix 路径 + 字节数，字典序；symlink 一律拒绝', () =>{  withTmp((tmp) => {
  put(tmp, 'b/2.txt', '12'); put(tmp, 'a/1.txt', '123'); put(tmp, 'z.txt', '')
  assert.deepEqual(snapshotTree(tmp), [{ path: 'a/1.txt', bytes: 3 }, { path: 'b/2.txt', bytes: 2 }, { path: 'z.txt', bytes: 0 }])
  symlinkSync(join(tmp, 'z.txt'), join(tmp, 'link'))
  assert.throws(() => snapshotTree(tmp), /symlink 不跟随/)
}) })

test('compareWorkspaceTrees：缺 / 多 / 漂移三类分列；全空才绿', () => {
  const green = compareWorkspaceTrees([{ path: 'a', bytes: 1 }], [{ path: 'a', bytes: 1 }])
  assert.equal(green.ok, true)
  const v = compareWorkspaceTrees([{ path: 'want', bytes: 1 }, { path: 'drift', bytes: 1 }], [{ path: 'drift', bytes: 2 }, { path: 'extra', bytes: 1 }])
  assert.deepEqual(v.missing, ['want']); assert.deepEqual(v.extra, ['extra']); assert.deepEqual(v.drifted, ['drift'])
  assert.equal(v.ok, false)
  assert.match(v.detail, /缺 want/); assert.match(v.detail, /多 extra/); assert.match(v.detail, /内容漂移 drift/)
  // 路径相同但大小不同才算漂移；大小相同不算（字节级内容由 readExpectedTree 的复制保证同源）。
  assert.equal(compareWorkspaceTrees([{ path: 'a', bytes: 1 }], [{ path: 'a', bytes: 1 }]).drifted.length, 0)
})

test('readExpectedTree：.empty ⟹ []；空目录无标记 → 红；.empty 与文件并存 → 红', () =>{  withTmp((tmp) => {
  const exp = join(tmp, 'workspace.expected')
  mkdirSync(exp); writeFileSync(join(exp, EMPTY_MARKER), '')
  assert.deepEqual(readExpectedTree(exp), [])
  rmSync(join(exp, EMPTY_MARKER))
  assert.throws(() => readExpectedTree(exp), /空终态必须用 \.empty/)
  put(exp, 'a.txt'); writeFileSync(join(exp, EMPTY_MARKER), '')
  assert.throws(() => readExpectedTree(exp), /互斥/)
  assert.throws(() => readExpectedTree(join(tmp, 'absent')), /期望树缺席/)
}) })

test('writeExpectedTree ↔ readExpectedTree 往返：空终态写 .empty；非空逐字节复制；重写先清空', () =>{  withTmp((tmp) => {
  const cwd = join(tmp, 'ws'); const exp = join(tmp, 'workspace.expected')
  mkdirSync(cwd)
  assert.deepEqual(writeExpectedTree(cwd, exp), { files: 0, empty: true })
  assert.deepEqual(readExpectedTree(exp), [])
  put(cwd, 'drt_x/final/v1.md', 'report'); put(cwd, 'drt_x/run.md', 'run')
  assert.deepEqual(writeExpectedTree(cwd, exp), { files: 2, empty: false })
  assert.deepEqual(readExpectedTree(exp), snapshotTree(cwd))
  assert.equal(snapshotTree(exp).some(f => f.path === EMPTY_MARKER), false, '非空重写不留 .empty')
}) })
