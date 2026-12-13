#!/usr/bin/env node
// 维护面：show（只读取证与原文还原；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：按 BUG 编号 / Issue stem / 研究题 slug 从 L0 或冷账本 epochs[].parentSha 还原已出树卡片原文
// 何时跑：排查历史决策或追溯已出树 BUG/Issue/Research 原文时按需执行
// 档位：keyless（查冷史需本地 Git 历史对象在场；浅克隆需先 git fetch --unshallow）
// 判据：不适用（show：只读历史还原工具，非裁决门禁）
// 不证明：当前在盘活文档或门禁状态（以 L0 与 L1 为准）
//
// 用法：
//   pnpm backlog:history <BUG-NNN | issue-stem | research-slug> [--file <rel>] [--json]
//   pnpm backlog:history --list [--pool fixed_bugs|settled_issues|research]
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  type BacklogArchiveEpoch,
  type BacklogArchiveLedger,
  extractBugNumber,
  isBugIdInRanges,
  loadBacklogLedger,
} from '../../checks/lib/repo/backlog-archive-ledger.ts'
import { hasCliFlag, isMain, readCliFlag } from '../../checks/lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function git(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const out = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: ROOT, encoding: 'utf8' })
  return { status: out.status ?? 1, stdout: out.stdout, stderr: out.stderr }
}

function findOnDisk(query: string): string | null {
  const bugNum = extractBugNumber(query)
  if (bugNum !== null) {
    const pad = String(bugNum).padStart(3, '0')
    for (const dir of ['_backlog/bugs', '_backlog/_archived/fixed_bugs', '_backlog/_archived/suspended_bugs']) {
      const absDir = join(ROOT, dir)
      if (!existsSync(absDir)) continue
      const match = readdirSync(absDir).find(name => name.startsWith(`BUG-${pad}-`) && name.endsWith('.md'))
      if (match !== undefined) return `${dir}/${match}`
    }
  }
  const stem = query.replace(/\.md$/, '')
  for (const dir of ['_backlog/issues', '_backlog/_archived/settled_issues', '_backlog/_archived/suspended_issues']) {
    const rel = `${dir}/${stem}.md`
    if (existsSync(join(ROOT, rel))) return rel
  }
  for (const dir of ['_backlog/research', '_backlog/_archived/research']) {
    const rel = `${dir}/${stem}/README.md`
    if (existsSync(join(ROOT, rel))) return rel
  }
  return null
}

function locateEpoch(ledger: BacklogArchiveLedger, query: string): {
  epoch: BacklogArchiveEpoch
  treePrefix: string
  prefixPattern: RegExp
} | null {
  const bugNum = extractBugNumber(query)
  const reversed = [...ledger.epochs].reverse()
  if (bugNum !== null) {
    const pad = String(bugNum).padStart(3, '0')
    for (const epoch of reversed) {
      if (isBugIdInRanges(epoch.fixedBugRanges, bugNum)) {
        return {
          epoch,
          treePrefix: '_backlog/_archived/fixed_bugs',
          prefixPattern: new RegExp(`^BUG-${pad}-.+\\.md$`),
        }
      }
    }
  }
  const stem = query.replace(/\.md$/, '')
  for (const epoch of reversed) {
    if (epoch.settledIssueStems.includes(stem)) {
      return {
        epoch,
        treePrefix: '_backlog/_archived/settled_issues',
        prefixPattern: new RegExp(`^${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.md$`),
      }
    }
    if (epoch.researchSummaries.some(r => r.slug === stem)) {
      return {
        epoch,
        treePrefix: `_backlog/_archived/research/${stem}`,
        prefixPattern: /.+/,
      }
    }
  }
  return null
}

function listColdHistory(ledger: BacklogArchiveLedger, poolFilter: string | undefined, jsonOut: boolean): void {
  const payload = {
    watermark: ledger.watermark,
    prunedIds: ledger.prunedIds,
    permanentGuardCount: Object.keys(ledger.permanentGuards).length,
    epochs: ledger.epochs,
  }
  if (jsonOut) {
    console.log(JSON.stringify(payload, null, 2))
    return
  }
  console.log(`冷归档台账（nextBugIdFloor=${ledger.watermark.nextBugIdFloor}, epochs=${ledger.epochs.length}, 永久守卫=${Object.keys(ledger.permanentGuards).length}）`)
  if (!poolFilter || poolFilter === 'fixed_bugs') {
    console.log(`  fixed_bugs 区间: ${JSON.stringify(ledger.prunedIds.fixed_bugs)}`)
  }
  if (!poolFilter || poolFilter === 'settled_issues') {
    console.log(`  settled_issues (${ledger.prunedIds.settled_issues.length}): ${ledger.prunedIds.settled_issues.slice(0, 15).join(', ')}${ledger.prunedIds.settled_issues.length > 15 ? '…' : ''}`)
  }
  if (!poolFilter || poolFilter === 'research') {
    console.log(`  research (${ledger.prunedIds.research.length}): ${ledger.prunedIds.research.join(', ')}`)
  }
  for (const ep of ledger.epochs) {
    console.log(`  - ${ep.id} (${ep.date}) parentSha=${ep.parentSha} counts=${JSON.stringify(ep.counts)}`)
  }
}

function main(): void {
  const argv = process.argv.slice(2)
  const jsonOut = hasCliFlag(argv, '--json')
  const poolFilter = readCliFlag(argv, '--pool')
  const fileFilter = readCliFlag(argv, '--file')

  const ledgerState = loadBacklogLedger(ROOT)
  if (ledgerState.exists && ledgerState.problems.length > 0) {
    console.error(`backlog-history: ledger.json 非法：${ledgerState.problems.join('；')}`)
    process.exit(2)
  }
  const ledger = ledgerState.ledger

  if (hasCliFlag(argv, '--list')) {
    if (ledger === null) {
      console.log('backlog-history: 尚无 _backlog/_archived/ledger.json（冷史为空）')
      process.exit(0)
    }
    listColdHistory(ledger, poolFilter, jsonOut)
    process.exit(0)
  }

  const positional = argv.find((a, idx) => {
    if (a.startsWith('-')) return false
    const prev = idx > 0 ? argv[idx - 1] : undefined
    return prev !== '--pool' && prev !== '--file'
  })
  if (positional === undefined) {
    console.error('用法：pnpm backlog:history <BUG-NNN | issue-stem | research-slug> [--file <rel>] [--json] | --list')
    process.exit(2)
  }

  // 1. 先查工作树 L0
  const onDisk = findOnDisk(positional)
  if (onDisk !== null) {
    const content = readFileSync(join(ROOT, onDisk), 'utf8')
    if (jsonOut) console.log(JSON.stringify({ location: 'L0', path: onDisk, content }))
    else {
      console.log(`# [L0 工作树] ${onDisk}\n`)
      process.stdout.write(content)
    }
    process.exit(0)
  }

  // 2. 再查 L1 ledger -> L2 Git parentSha
  if (ledger === null) {
    console.error(`backlog-history: 未找到 ${positional}，且冷账本不存在`)
    process.exit(1)
  }
  const hit = locateEpoch(ledger, positional)
  if (hit === null) {
    console.error(`backlog-history: 在 L0 与 ledger.json 中均未找到 ${positional}`)
    process.exit(1)
  }

  const commitCheck = git(['cat-file', '-t', hit.epoch.parentSha])
  if (commitCheck.status !== 0) {
    console.error(`backlog-history: 本地 Git 对象库缺少父提交 ${hit.epoch.parentSha}（若为浅克隆，请先运行 git fetch --unshallow）`)
    process.exit(2)
  }

  const treeRes = git(['ls-tree', '-r', '--name-only', hit.epoch.parentSha, '--', hit.treePrefix])
  if (treeRes.status !== 0) {
    console.error(`backlog-history: git ls-tree 失败：${treeRes.stderr}`)
    process.exit(2)
  }
  const candidates = treeRes.stdout
    .split('\n')
    .filter(Boolean)
    .filter(rel => hit.prefixPattern.test(rel.slice(hit.treePrefix.length + 1)))

  if (candidates.length === 0) {
    console.error(`backlog-history: 父提交 ${hit.epoch.parentSha} 下未找到匹配 ${positional} 的文件`)
    process.exit(1)
  }

  let targetPath = candidates[0]
  if (fileFilter !== undefined) {
    const match = candidates.find(c => c === fileFilter || c.endsWith(`/${fileFilter}`) || c.endsWith(fileFilter))
    if (match === undefined) {
      console.error(`backlog-history: --file ${fileFilter} 未命中候选：${candidates.join(', ')}`)
      process.exit(1)
    }
    targetPath = match
  } else if (candidates.length > 1) {
    const readme = candidates.find(c => c.endsWith('/README.md'))
    if (readme !== undefined) targetPath = readme
  }

  if (targetPath === undefined) process.exit(1)
  const showRes = git(['show', `${hit.epoch.parentSha}:${targetPath}`])
  if (showRes.status !== 0) {
    console.error(`backlog-history: git show 失败：${showRes.stderr}`)
    process.exit(2)
  }

  if (jsonOut) {
    console.log(JSON.stringify({
      location: 'L2',
      epochId: hit.epoch.id,
      parentSha: hit.epoch.parentSha,
      path: targetPath,
      files: candidates,
      content: showRes.stdout,
    }))
  } else {
    console.log(`# [L2 Git 历史] ${hit.epoch.id} @ ${hit.epoch.parentSha.slice(0, 8)}:${targetPath}`)
    if (candidates.length > 1) {
      console.log(`# 同题文件清单 (${candidates.length}): ${candidates.map(c => c.slice(hit.treePrefix.length + 1)).join(', ')}`)
    }
    console.log('')
    process.stdout.write(showRes.stdout)
  }
}

if (isMain(import.meta.url)) main()
