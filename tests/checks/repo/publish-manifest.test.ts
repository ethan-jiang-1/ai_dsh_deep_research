// publish-manifest.test.ts — 发布 manifest 剥离的纯函数矩阵（BUG-236）。
//
// 负例留证 2026-11-18：BUG-249——发布 manifest 保留 scripts → pack.e2e 断言红；
// 负例留证 2026-11-17：BUG-236——把 devDependencies 留在发布 manifest → pack.e2e 的
// 「tarball manifest 无 devDependencies / 无 workspace 协议」红；stripDevDependencies 的用例同时钉住
// 「其余字段原样保留、入参不被改动」。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { scriptIssues, stripDevDependencies, stripScripts, workspaceProtocolIssues } from '../../../checks/lib/repo/publish-manifest.ts'

test('剥离 devDependencies：其余字段保序保留，入参不改（BUG-236）', () => {
  const source = {
    name: 'dsh-deep-research-pack',
    version: '0.3.6',
    files: ['lib/*.js'],
    peerDependencies: { react: '^18.2.0' },
    devDependencies: { '@deepseek-ai/dsh-session': 'workspace:*' },
  }
  const stripped: unknown = stripDevDependencies(source)
  assert.ok(typeof stripped === 'object' && stripped !== null && !Array.isArray(stripped))
  assert.equal('devDependencies' in stripped, false)
  assert.deepEqual(Object.keys(stripped), ['name', 'version', 'files', 'peerDependencies'])
  assert.equal('devDependencies' in source, true, '入参不可被改动（导出方还要写回源）')
})

test('协议检查：workspace: 在任一依赖字段都点名', () => {
  assert.deepEqual(workspaceProtocolIssues({ peerDependencies: { react: '^18.2.0' } }), [])
  const issues = workspaceProtocolIssues({
    dependencies: { a: 'workspace:*' },
    devDependencies: { b: 'workspace:^' },
  })
  assert.equal(issues.length, 2)
  assert.ok(issues.every(issue => issue.includes('workspace 协议')))
})

test('删除发布 scripts：build/prepack 不随包；入参不改（BUG-249）', () => {
  const source = { name: 'p', version: '1', scripts: { build: 'tsc -b', prepack: 'pnpm build' } }
  const stripped: unknown = stripScripts(source)
  assert.ok(typeof stripped === 'object' && stripped !== null && !Array.isArray(stripped))
  assert.equal('scripts' in stripped, false)
  assert.equal('scripts' in source, true, '入参不可被改动')
  assert.deepEqual(scriptIssues({ name: 'p' }), [])
  assert.deepEqual(scriptIssues({ scripts: {} }), [])
  const issues = scriptIssues({ scripts: { prepack: 'pnpm build' } })
  assert.equal(issues.length, 1)
  const firstIssue = issues[0]
  assert.ok(firstIssue !== undefined)
  assert.match(firstIssue, /prepack/)
})

test('盘面正本：packages/deep-research-pack/package.json 剥离后无 devDependencies/scripts/workspace 协议问题', () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dirname, '../../../packages/deep-research-pack/package.json'), 'utf8')) as Record<string, unknown>
  const stripped = stripScripts(stripDevDependencies(pkg))
  assert.deepEqual(scriptIssues(stripped), [])
  assert.deepEqual(workspaceProtocolIssues(stripped), [])
})
