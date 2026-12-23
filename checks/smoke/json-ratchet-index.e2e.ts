// 隔离 Git 真索引：验证 index/worktree 分叉、替代索引和策略变化；不操作开发仓索引。
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { JSON_RATCHET_ROOTS } from '../lib/harness/json-parse-ratchet.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const policy = ['tools/hooks/pre-commit', 'checks/lib/harness/json-ratchet-index.ts', 'checks/lib/harness/json-parse-ratchet.ts', 'checks/lib/repo/git-env.ts']
const root = mkdtempSync(join(tmpdir(), 'dsh-json-index-'))
const env = { ...process.env, GIT_INDEX_FILE: join(root, 'alternate-index') }
function run(cmd: string, args: string[], input?: string) {
  const result = spawnSync(cmd, args, { cwd: root, env, input, encoding: 'utf8' })
  if (result.error || result.status === null) throw new Error(result.error?.message ?? '子进程未正常退出')
  return result
}
function git(...args: string[]): string {
  const result = run('git', args)
  assert.equal(result.status, 0, result.stderr)
  return result.stdout
}
function put(path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}
function check(): ReturnType<typeof run> { return run(process.execPath, ['checks/lib/harness/json-ratchet-index.ts']) }

try {
  git('init', '-q')
  for (const path of policy) {
    mkdirSync(dirname(join(root, path)), { recursive: true })
    copyFileSync(join(ROOT, path), join(root, path))
  }
  for (const dir of JSON_RATCHET_ROOTS) put(`${dir}/safe.ts`, 'parseStrictJson(text)\n')
  const target = 'checks/lib/gates/space \n中文.ts'
  put(target, 'JSON.parse(text)\n')
  git('add', '--', ...policy, ...JSON_RATCHET_ROOTS)
  put(target, 'parseStrictJson(text)\n')
  const beforeIndex = git('show', `:${target}`)
  const beforeWorktree = readFileSync(join(root, target), 'utf8')
  const bad = check()
  assert.equal(bad.status, 1, bad.stderr)
  assert.ok(bad.stderr.includes(target), bad.stderr)
  assert.equal(git('show', `:${target}`), beforeIndex)
  assert.equal(readFileSync(join(root, target), 'utf8'), beforeWorktree)
  git('add', '--', target)
  put(target, 'JSON.parse(text)\n')
  const goodIndex = check()
  assert.equal(goodIndex.status, 0, goodIndex.stderr)
  const helper = 'checks/lib/harness/json-parse-ratchet.ts'
  put(helper, readFileSync(join(root, helper), 'utf8') + '\n// unstaged policy change\n')
  const changedPolicy = check()
  assert.equal(changedPolicy.status, 1)
  assert.match(changedPolicy.stderr, /策略与索引不一致/)
  git('add', '--', helper)
  const originalPolicy = readFileSync(join(root, helper), 'utf8')
  git('config', 'filter.testnormalize.clean', "sed '/FILTER_BYPASS/d'")
  put('.gitattributes', `${helper} filter=testnormalize\n`)
  git('add', '--', '.gitattributes')
  put(helper, originalPolicy + '// FILTER_BYPASS\n')
  const normalized = run('git', ['hash-object', `--path=${helper}`, '--stdin'], originalPolicy + '// FILTER_BYPASS\n')
  assert.equal(normalized.status, 0, normalized.stderr)
  assert.equal(normalized.stdout, git('rev-parse', `:${helper}`), '负控必须证明 clean filter 隐藏了额外行')
  const cleanFilter = check()
  assert.equal(cleanFilter.status, 1, 'clean filter 不得隐藏实际执行文件的不同字节')
  assert.match(cleanFilter.stderr, /策略与索引不一致/)
  put(helper, originalPolicy)
  git('rm', '-f', '--cached', '--', target)
  const deleted = check()
  assert.equal(deleted.status, 0, deleted.stderr)
  const fakeOwner = 'checks/lib/gates/json-strict.ts'
  put(fakeOwner, 'JSON.parse(text)\n')
  git('add', '--', fakeOwner)
  const fakeOwnerCheck = check()
  assert.equal(fakeOwnerCheck.status, 1, '同名文件不能冒充唯一 parser owner')
  assert.ok(fakeOwnerCheck.stderr.includes(`${fakeOwner}: 1 > baseline 0`), fakeOwnerCheck.stderr)
  git('rm', '-f', '--cached', '--', fakeOwner)
  const source = git('hash-object', '-w', '--stdin').trim()
  assert.ok(source, '必须能构造真实 blob')
  const conflictPath = 'checks/lib/gates/conflicted.ts'
  const conflict = run('git', ['update-index', '--index-info'], `100644 ${source} 1\t${conflictPath}\n100644 ${source} 2\t${conflictPath}\n100644 ${source} 3\t${conflictPath}\n`)
  assert.equal(conflict.status, 0, conflict.stderr)
  const conflictCheck = check()
  assert.equal(conflictCheck.status, 1)
  assert.match(conflictCheck.stderr, /源码冲突或不是普通文件/)
  process.stdout.write('json-ratchet-index: 隔离 Git 正反例通过\n')
} finally {
  rmSync(root, { recursive: true, force: true })
}
