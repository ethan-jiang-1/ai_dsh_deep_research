// pre-commit index scanner — 本次提交的 blob，而不是 worktree；不写 index 或工作树。
import { spawnSync } from 'node:child_process'
import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitEnv } from '../repo/git-env.ts'
import { isJsonRatchetSource, jsonRatchetViolations, JSON_RATCHET_OWNER, JSON_RATCHET_ROOTS } from './json-parse-ratchet.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const POLICY = [
  'tools/hooks/pre-commit',
  'checks/lib/harness/json-ratchet-index.ts',
  'checks/lib/harness/json-parse-ratchet.ts',
  'checks/lib/repo/git-env.ts',
] as const

function git(args: readonly string[], input?: string | Buffer): Buffer {
  const result = spawnSync('git', args, { cwd: ROOT, env: gitEnv('index'), input, maxBuffer: 128 * 1024 * 1024 })
  if (result.status !== 0 || result.error) throw new Error(`git ${args[0]} 失败：${result.error?.message ?? result.stderr.toString('utf8')}`)
  return result.stdout
}

interface IndexEntry { mode: string; oid: string; stage: string; path: string }
function indexEntries(pathspecs: readonly string[]): IndexEntry[] {
  const raw = git(['ls-files', '--stage', '-z', '--', ...pathspecs]).toString('utf8')
  if (raw !== '' && !raw.endsWith('\0')) throw new Error('git ls-files 输出截断')
  return raw.split('\0').filter(Boolean).map(row => {
    const match = /^(\d{6}) ([0-9a-f]+) ([0-3])\t([\s\S]+)$/.exec(row)
    if (!match || match[1] === undefined || match[2] === undefined || match[3] === undefined || match[4] === undefined) throw new Error('无法解析索引项')
    return { mode: match[1], oid: match[2], stage: match[3], path: match[4] }
  })
}

function readBlobs(entries: readonly IndexEntry[]): Array<{ path: string; bytes: Buffer }> {
  if (entries.length === 0) throw new Error('JSON 棘轮索引扫描为空')
  const out = git(['cat-file', '--batch'], entries.map(e => e.oid).join('\n') + '\n')
  let offset = 0
  const values = entries.map(entry => {
    const end = out.indexOf(10, offset)
    if (end < 0) throw new Error(`无法读取 blob 头：${entry.path}`)
    const header = out.subarray(offset, end).toString('ascii')
    const match = /^([0-9a-f]+) blob (\d+)$/.exec(header)
    if (!match || match[1] !== entry.oid) throw new Error(`无效 blob：${entry.path}`)
    const size = Number(match[2])
    const start = end + 1
    if (!Number.isSafeInteger(size) || start + size >= out.length || out[start + size] !== 10) throw new Error(`blob 截断：${entry.path}`)
    offset = start + size + 1
    return { path: entry.path, bytes: out.subarray(start, start + size) }
  })
  if (offset !== out.length) throw new Error('git cat-file 输出含多余数据')
  return values
}

function main(): void {
  const policyEntries = indexEntries(POLICY)
  const checkedPolicy: IndexEntry[] = []
  for (const path of POLICY) {
    const entries = policyEntries.filter(entry => entry.path === path)
    const entry = entries[0]
    if (entries.length !== 1 || entry === undefined || entry.stage !== '0' || !['100644', '100755'].includes(entry.mode)) {
      throw new Error(`策略文件未完整纳入索引或冲突：${path}`)
    }
    checkedPolicy.push(entry)
  }
  for (const { path, bytes } of readBlobs(checkedPolicy)) {
    const file = join(ROOT, path)
    if (!lstatSync(file).isFile()) throw new Error(`策略文件不是普通文件：${path}`)
    if (!readFileSync(file).equals(bytes)) throw new Error(`JSON 棘轮策略与索引不一致：${path}；请核对实际执行字节（包括换行或过滤器），使其与索引一致后重试`)
  }
  const all = indexEntries(JSON_RATCHET_ROOTS)
  const sources = all.filter(entry => isJsonRatchetSource(entry.path))
  for (const entry of sources) {
    if (entry.stage !== '0' || !['100644', '100755'].includes(entry.mode)) throw new Error(`JSON 棘轮源码冲突或不是普通文件：${entry.path}`)
  }
  for (const root of JSON_RATCHET_ROOTS) {
    if (!sources.some(entry => entry.path.startsWith(`${root}/`))) throw new Error(`JSON 棘轮索引目录为空：${root}`)
  }
  const entries = sources.filter(entry => entry.path !== JSON_RATCHET_OWNER)
  const violations = jsonRatchetViolations(readBlobs(entries).map(({ path, bytes }) => ({ path, text: bytes.toString('utf8') })))
  if (violations.length) throw new Error(`索引中存在新增裸 JSON.parse：\n${violations.join('\n')}\n请修改并暂存这些文件`)
}

try { main() } catch (error) {
  console.error(`pre-commit: JSON 索引棘轮失败：${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
