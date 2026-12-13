#!/usr/bin/env node
// 维护面：show（只读取证与原文还原；不判 PASS/FAIL）。规则 = docs/policy.md
// 状态：常驻
// 一句话：按 BUG 编号 / Issue stem / 研究题 slug / 完整冷指针路径从 L0 或冷账本 epochs[].parentSha 还原原文
// 何时跑：排查历史决策或追溯已出树 BUG/Issue/Research 原文时按需执行
// 档位：keyless（查冷史需本地 Git 历史对象在场；浅克隆需先 git fetch --unshallow）
// 判据：不适用（show：只读历史还原工具，非裁决门禁）
// 不证明：当前在盘活文档或门禁状态（以 L0 与 L1 为准）
//
// 用法：
//   pnpm backlog:history <BUG-NNN | stem | slug | 冷指针路径> [--file <rel>] [--json]
//   pnpm backlog:history --list [--pool fixed_bugs|settled_issues|research] [--json]
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  type BacklogArchiveEpoch,
  type BacklogArchiveLedger,
  type HistoryQuery,
  isBugIdInRanges,
  loadBacklogLedger,
  parseBacklogHistoryArgs,
  parseHistoryQuery,
  prunedFixedBugsOf,
  prunedResearchOf,
  prunedSettledIssuesOf,
} from '../../checks/lib/repo/backlog-archive-ledger.ts'
import { isMain } from '../../checks/lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function git(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const out = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: ROOT, encoding: 'utf8' })
  return { status: out.status ?? 1, stdout: out.stdout, stderr: out.stderr }
}

function usage(): void {
  console.log([
    '用法：pnpm backlog:history <query> [--file <rel>] [--json] | --list [--pool <pool>] [--json]',
    '  <query>   支持 BUG-NNN / bug-n / issue stem / research slug / 完整冷指针路径（自动剥反引号、#锚点与尾斜杠）',
    '  --file    指定研究题目录下的子文件（L0 与 L2 均生效，精确文件/相对路径匹配）',
    '  --list    列出 L1 冷账本摘要',
    '  --pool    与 --list 同用：fixed_bugs | settled_issues | research',
    '  --json    输出结构化 JSON',
  ].join('\n'))
}

function collectResearchFilesOnDisk(topicDir: string): string[] {
  const absTopic = join(ROOT, topicDir)
  if (!existsSync(absTopic)) return []
  const out: string[] = []
  const walk = (dir: string): void => {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, ent.name)
      if (ent.isDirectory()) walk(full)
      else if (ent.isFile()) out.push(relative(ROOT, full).split('\\').join('/'))
    }
  }
  walk(absTopic)
  return out.sort()
}

function selectTopicFile(
  topicDir: string,
  candidates: readonly string[],
  requestedFile: string | undefined,
): { ok: true; target: string } | { ok: false; error: string } {
  const prefix = `${topicDir}/`
  const relCandidates = candidates.map(c => (c.startsWith(prefix) ? c.slice(prefix.length) : c))
  if (requestedFile !== undefined) {
    const cleanReq = requestedFile.startsWith(prefix) ? requestedFile.slice(prefix.length) : requestedFile
    const exactIdx = relCandidates.findIndex(r => r === cleanReq)
    if (exactIdx !== -1) {
      const hit = candidates[exactIdx]
      if (hit !== undefined) return { ok: true, target: hit }
    }
    const baseMatches = candidates.filter((_c, i) => {
      const rel = relCandidates[i]
      return rel !== undefined && (rel === cleanReq || rel.split('/').at(-1) === cleanReq)
    })
    if (baseMatches.length === 1 && baseMatches[0] !== undefined) {
      return { ok: true, target: baseMatches[0] }
    }
    if (baseMatches.length > 1) {
      return { ok: false, error: `backlog-history: --file ${requestedFile} 命中多份文件，请写相对题名页的路径：${baseMatches.join(', ')}` }
    }
    return { ok: false, error: `backlog-history: 文件 ${requestedFile} 不存在于候选列表（${relCandidates.join(', ')}）` }
  }
  const readme = candidates.find(c => c.endsWith('/README.md'))
  if (readme !== undefined) return { ok: true, target: readme }
  if (candidates[0] !== undefined) return { ok: true, target: candidates[0] }
  return { ok: false, error: `backlog-history: ${topicDir} 下无文件` }
}

type DiskHit =
  | { ok: true; path: string; files?: string[] }
  | { ok: false; reason: 'missing' | 'file-mismatch'; message?: string }

function findOnDisk(query: Exclude<HistoryQuery, { kind: 'invalid' }>, requestedFile: string | undefined): DiskHit {
  if (query.kind === 'bug') {
    const pad = String(query.bugNum).padStart(3, '0')
    for (const dir of ['_backlog/bugs', '_backlog/_archived/fixed_bugs', '_backlog/_archived/suspended_bugs']) {
      const absDir = join(ROOT, dir)
      if (!existsSync(absDir)) continue
      const match = readdirSync(absDir).find(name => name.startsWith(`BUG-${pad}-`) && name.endsWith('.md'))
      if (match !== undefined) return { ok: true, path: `${dir}/${match}` }
    }
    return { ok: false, reason: 'missing' }
  }
  if (query.kind === 'issue' || query.kind === 'stemOrSlug') {
    const stem = query.kind === 'issue' ? query.stem : query.name
    if (query.kind === 'issue' || query.subfile === undefined) {
      for (const dir of ['_backlog/issues', '_backlog/_archived/settled_issues', '_backlog/_archived/suspended_issues']) {
        const rel = `${dir}/${stem}.md`
        if (existsSync(join(ROOT, rel))) return { ok: true, path: rel }
      }
    }
    if (query.kind === 'issue') return { ok: false, reason: 'missing' }
  }
  const slug = query.kind === 'research' ? query.slug : query.name
  const effectiveFile = requestedFile ?? query.subfile
  for (const dir of ['_backlog/research', '_backlog/_archived/research']) {
    const topicDir = `${dir}/${slug}`
    const readmeRel = `${topicDir}/README.md`
    if (!existsSync(join(ROOT, readmeRel))) continue
    const files = collectResearchFilesOnDisk(topicDir)
    const picked = selectTopicFile(topicDir, files, effectiveFile)
    if (!picked.ok) return { ok: false, reason: 'file-mismatch', message: picked.error }
    return { ok: true, path: picked.target, files }
  }
  return { ok: false, reason: 'missing' }
}

function locateEpoch(
  ledger: BacklogArchiveLedger,
  query: Exclude<HistoryQuery, { kind: 'invalid' }>,
): {
  epoch: BacklogArchiveEpoch
  treePrefix: string
  prefixPattern: RegExp
  defaultSubfile: string | undefined
} | null {
  const reversed = [...ledger.epochs].reverse()
  if (query.kind === 'bug') {
    const pad = String(query.bugNum).padStart(3, '0')
    for (const epoch of reversed) {
      if (isBugIdInRanges(epoch.fixed_bugs, query.bugNum)) {
        return {
          epoch,
          treePrefix: '_backlog/_archived/fixed_bugs',
          prefixPattern: new RegExp(`^BUG-${pad}-.+\\.md$`),
          defaultSubfile: undefined,
        }
      }
    }
    return null
  }
  if (query.kind === 'issue') {
    for (const epoch of reversed) {
      if (epoch.settled_issues.includes(query.stem)) {
        return {
          epoch,
          treePrefix: '_backlog/_archived/settled_issues',
          prefixPattern: new RegExp(`^${query.stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.md$`),
          defaultSubfile: undefined,
        }
      }
    }
    return null
  }
  const slug = query.kind === 'research' ? query.slug : query.name
  for (const epoch of reversed) {
    if (query.kind === 'stemOrSlug' && query.subfile === undefined && epoch.settled_issues.includes(query.name)) {
      return {
        epoch,
        treePrefix: '_backlog/_archived/settled_issues',
        prefixPattern: new RegExp(`^${query.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.md$`),
        defaultSubfile: undefined,
      }
    }
    if (epoch.research.includes(slug)) {
      return {
        epoch,
        treePrefix: `_backlog/_archived/research/${slug}`,
        prefixPattern: /.+/,
        defaultSubfile: query.subfile,
      }
    }
  }
  return null
}

function listColdHistory(
  ledger: BacklogArchiveLedger | null,
  poolFilter: 'fixed_bugs' | 'settled_issues' | 'research' | undefined,
  jsonOut: boolean,
): void {
  if (ledger === null) {
    if (jsonOut) console.log(JSON.stringify({ exists: false, watermark: { nextBugIdFloor: 0 }, epochs: [] }, null, 2))
    else console.log('backlog-history: 尚无 _backlog/_archived/ledger.json（冷史为空）')
    return
  }
  const allBugs = prunedFixedBugsOf(ledger)
  const allIssues = prunedSettledIssuesOf(ledger)
  const allResearch = prunedResearchOf(ledger)

  if (jsonOut) {
    const filtered: Record<string, unknown> = {
      watermark: ledger.watermark,
      permanentGuardCount: ledger.permanentGuards.length,
      epochs: ledger.epochs,
    }
    if (poolFilter === undefined || poolFilter === 'fixed_bugs') filtered['fixed_bugs'] = allBugs
    if (poolFilter === undefined || poolFilter === 'settled_issues') filtered['settled_issues'] = allIssues
    if (poolFilter === undefined || poolFilter === 'research') filtered['research'] = allResearch
    console.log(JSON.stringify(filtered, null, 2))
    return
  }

  console.log(
    `冷归档台账（nextBugIdFloor=${ledger.watermark.nextBugIdFloor}, `
    + `epochs=${ledger.epochs.length}, 永久守卫=${ledger.permanentGuards.length}）`,
  )
  if (poolFilter === undefined || poolFilter === 'fixed_bugs') {
    console.log(`  fixed_bugs 区间: ${JSON.stringify(allBugs)}`)
  }
  if (poolFilter === undefined || poolFilter === 'settled_issues') {
    console.log(`  settled_issues (${allIssues.length}): ${allIssues.slice(0, 15).join(', ')}${allIssues.length > 15 ? '…' : ''}`)
  }
  if (poolFilter === undefined || poolFilter === 'research') {
    console.log(`  research (${allResearch.length}): ${allResearch.join(', ')}`)
  }
  for (const ep of ledger.epochs) {
    console.log(
      `  - ${ep.id} (${ep.date}) parentSha=${ep.parentSha} `
      + `bugs=${JSON.stringify(ep.fixed_bugs)} issues=${ep.settled_issues.length} research=${ep.research.length}`,
    )
  }
}

function main(): void {
  const parsedArgs = parseBacklogHistoryArgs(process.argv.slice(2))
  if (!parsedArgs.ok) {
    console.error(parsedArgs.error)
    process.exit(2)
  }
  const opts = parsedArgs.value
  if (opts.help) {
    usage()
    process.exit(0)
  }

  const ledgerState = loadBacklogLedger(ROOT)
  if (ledgerState.exists && ledgerState.problems.length > 0) {
    console.error(`backlog-history: ledger.json 非法：${ledgerState.problems.join('；')}`)
    process.exit(2)
  }
  const ledger = ledgerState.ledger

  if (opts.list) {
    listColdHistory(ledger, opts.pool, opts.json)
    process.exit(0)
  }

  const rawQuery = opts.query
  if (rawQuery === undefined) process.exit(2)
  const query = parseHistoryQuery(rawQuery)
  if (query.kind === 'invalid') {
    console.error(`backlog-history: ${query.reason}`)
    process.exit(2)
  }

  // 1. 先查工作树 L0
  const diskHit = findOnDisk(query, opts.file)
  if (!diskHit.ok && diskHit.reason === 'file-mismatch') {
    console.error(diskHit.message ?? 'backlog-history: --file 未命中')
    process.exit(1)
  }
  if (diskHit.ok) {
    const content = readFileSync(join(ROOT, diskHit.path), 'utf8')
    if (opts.json) {
      console.log(JSON.stringify({ location: 'L0', path: diskHit.path, ...(diskHit.files ? { files: diskHit.files } : {}), content }))
    } else {
      console.log(`# [L0 工作树] ${diskHit.path}\n`)
      process.stdout.write(content)
    }
    process.exit(0)
  }

  // 2. 再查 L1 ledger -> L2 Git parentSha
  if (ledger === null) {
    console.error(`backlog-history: 未找到 ${rawQuery}，且冷账本不存在`)
    process.exit(1)
  }
  const hit = locateEpoch(ledger, query)
  if (hit === null) {
    console.error(`backlog-history: 在 L0 与 ledger.json 中均未找到 ${rawQuery}`)
    process.exit(1)
  }

  const commitCheck = git(['cat-file', '-t', hit.epoch.parentSha])
  if (commitCheck.status !== 0) {
    console.error(
      `backlog-history: 本地 Git 对象库缺少父提交 ${hit.epoch.parentSha}（若为浅克隆，请先运行 git fetch --unshallow）`,
    )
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
    console.error(`backlog-history: 父提交 ${hit.epoch.parentSha} 下未找到匹配 ${rawQuery} 的文件`)
    process.exit(1)
  }

  const requestedSubfile = opts.file ?? hit.defaultSubfile
  const selected = selectTopicFile(hit.treePrefix, candidates, requestedSubfile)
  if (!selected.ok) {
    console.error(selected.error)
    process.exit(1)
  }
  const targetPath = selected.target
  const showRes = git(['show', `${hit.epoch.parentSha}:${targetPath}`])
  if (showRes.status !== 0) {
    console.error(`backlog-history: git show 失败：${showRes.stderr}`)
    process.exit(2)
  }

  if (opts.json) {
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
