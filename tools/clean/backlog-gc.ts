#!/usr/bin/env node
// backlog-gc.ts — `_backlog/_archived/` 确定性垃圾回收与安全算号工具（operate：act；默认 --dry-run）。
//
// 用法：
//   pnpm backlog:gc [--dry-run] [--apply] [--pool fixed_bugs|settled_issues|research|all]
//                   [--keep-bugs N] [--keep-issues N] [--keep-research-days D]
//                   [--include-research] [--demote-provenance] [--next-bug-id] [--json]
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  BACKLOG_LEDGER_REL,
  HOT_WINDOW_DEFAULTS,
  emptyBacklogLedger,
  formatBacklogLedger,
  loadBacklogLedger,
} from '../../checks/lib/repo/backlog-archive-ledger.ts'
import {
  type ArchivedPointerEntry,
  type ArchivedPointersDoc,
  computeNextBugId,
  parseBacklogGcArgs,
  planBacklogGc,
} from '../../checks/lib/repo/backlog-gc-core.ts'
import { loadRedirectMap } from '../../checks/lib/repo/note-paths.ts'
import { isMain } from '../../checks/lib/shared/cli-entry.ts'
import { localDateStr } from '../../checks/lib/shared/local-date.ts'
import { isRecord } from '../../checks/lib/shared/unknown-readers.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const POINTERS_REL = 'checks/archived-note-pointers.json'

function git(args: readonly string[]): { status: number; stdout: string; stderr: string } {
  const out = spawnSync('git', ['-c', 'core.quotepath=false', ...args], { cwd: ROOT, encoding: 'utf8' })
  return { status: out.status ?? 1, stdout: out.stdout, stderr: out.stderr }
}

function collectOnDiskBugFiles(): string[] {
  const dirs = ['_backlog/bugs', '_backlog/_archived/fixed_bugs', '_backlog/_archived/suspended_bugs']
  const found: string[] = []
  for (const dir of dirs) {
    const absDir = join(ROOT, dir)
    if (!existsSync(absDir)) continue
    for (const name of readdirSync(absDir)) {
      if (name.endsWith('.md') && name !== 'README.md') found.push(`${dir}/${name}`)
    }
  }
  return found
}

function readArchivedPointersDoc(): ArchivedPointersDoc {
  const abs = join(ROOT, POINTERS_REL)
  if (!existsSync(abs)) return { pointers: [] }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(abs, 'utf8'))
  } catch (error) {
    console.error(`backlog-gc: ${POINTERS_REL} 不是合法 JSON：${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
  if (!isRecord(parsed) || !Array.isArray(parsed['pointers'])) {
    console.error(`backlog-gc: ${POINTERS_REL} 结构非法（须包含 pointers 数组）`)
    process.exit(2)
  }
  const comment = typeof parsed['comment'] === 'string' ? parsed['comment'] : undefined
  const pointers: ArchivedPointerEntry[] = []
  const rawList: readonly unknown[] = parsed['pointers']
  for (const [idx, item] of rawList.entries()) {
    if (!isRecord(item) || typeof item['source'] !== 'string' || typeof item['target'] !== 'string') {
      console.error(`backlog-gc: ${POINTERS_REL} pointers[${idx}] 缺少有效 source/target 字段`)
      process.exit(2)
    }
    if (item['reason'] !== undefined && typeof item['reason'] !== 'string') {
      console.error(`backlog-gc: ${POINTERS_REL} pointers[${idx}].reason 须为字符串`)
      process.exit(2)
    }
    pointers.push({
      source: item['source'],
      target: item['target'],
      ...(typeof item['reason'] === 'string' ? { reason: item['reason'] } : {}),
    })
  }
  return { ...(comment !== undefined ? { comment } : {}), pointers }
}

function usage(): void {
  console.log([
    '用法：node tools/clean/backlog-gc.ts [选项]',
    '  --dry-run                仅预览不落盘（默认；与 --apply 互斥）',
    '  --apply                  先 git rm 已出树卡片，再写 ledger.json/索引/降级文件并暂存',
    '  --pool <pool>            fixed_bugs | settled_issues | research | all（默认 all）',
    `  --keep-bugs <N>          fixed_bugs 热窗保留条数（默认 ${HOT_WINDOW_DEFAULTS.fixedBugs}）`,
    `  --keep-issues <N>        settled_issues 热窗保留条数（默认 ${HOT_WINDOW_DEFAULTS.settledIssues}）`,
    `  --keep-research-days <D> research 热窗天数（默认 ${HOT_WINDOW_DEFAULTS.researchDays}）`,
    '  --include-research       确认已完成向 docs/notes 的常青沉淀核对，允许 research 出树',
    '  --demote-provenance      将 notes/implemented|rejected 与 triggers.md 中冷归档链接降级为反引号冷指针',
    '  --next-bug-id            只输出下一个安全可用的 BUG 编号并退出（含盘上未暂存卡）',
    '  --json                   输出 JSON 摘要',
  ].join('\n'))
}

function main(): void {
  const parsedArgs = parseBacklogGcArgs(process.argv.slice(2))
  if (!parsedArgs.ok) {
    console.error(parsedArgs.error)
    process.exit(2)
  }
  const opts = parsedArgs.value
  if (opts.help) {
    usage()
    process.exit(0)
  }

  const ls = git(['ls-files', '-z'])
  if (ls.status !== 0) {
    console.error(`backlog-gc: git ls-files 失败：${ls.stderr}`)
    process.exit(2)
  }
  const trackedFiles = ls.stdout.split('\0').filter(Boolean)

  const ledgerState = loadBacklogLedger(ROOT)
  if (ledgerState.exists && ledgerState.problems.length > 0) {
    console.error(`backlog-gc: 现有 ${BACKLOG_LEDGER_REL} 非法：${ledgerState.problems.join('；')}`)
    process.exit(1)
  }
  const ledger = ledgerState.ledger ?? emptyBacklogLedger()

  if (opts.nextBugId) {
    const allBugCandidates = [...new Set([...trackedFiles, ...collectOnDiskBugFiles()])]
    const next = computeNextBugId(allBugCandidates, ledger)
    const formatted = `BUG-${String(next).padStart(3, '0')}`
    if (opts.json) console.log(JSON.stringify({ nextBugId: next, formatted }))
    else console.log(formatted)
    process.exit(0)
  }

  if (opts.apply) {
    const dirtyArchive = git(['status', '--porcelain', '--', '_backlog/_archived'])
    if (dirtyArchive.status !== 0 || dirtyArchive.stdout.trim() !== '') {
      console.error(
        'backlog-gc --apply 拒绝执行：_backlog/_archived/ 存在未提交改动，'
        + '请先提交或还原后再出树（保证 parentSha 持有全部原文）',
      )
      process.exit(2)
    }
  }

  const headRes = git(['rev-parse', 'HEAD'])
  if (headRes.status !== 0 || !/^[0-9a-f]{40}$/.test(headRes.stdout.trim())) {
    console.error(`backlog-gc: 无法解析 HEAD SHA：${headRes.stderr}`)
    process.exit(2)
  }
  const parentSha = headRes.stdout.trim()
  const today = localDateStr()

  const plan = planBacklogGc({
    trackedFiles,
    readFile: (rel) => {
      const abs = join(ROOT, rel)
      return existsSync(abs) ? readFileSync(abs, 'utf8') : null
    },
    ledger,
    archivedPointersDoc: readArchivedPointersDoc(),
    redirectMap: loadRedirectMap(ROOT),
    options: {
      pool: opts.pool,
      keepBugs: opts.keepBugs,
      keepIssues: opts.keepIssues,
      keepResearchDays: opts.keepResearchDays,
      includeResearch: opts.includeResearch,
      demoteProvenance: opts.demoteProvenance,
      today,
      parentSha,
    },
  })

  if (opts.apply && (plan.prunedFiles.length > 0 || plan.rewrittenFiles.length > 0)) {
    const writeTargets = [
      ...(plan.epochAdded ? [BACKLOG_LEDGER_REL] : []),
      ...(plan.removedPointerCount > 0 ? [POINTERS_REL] : []),
      ...plan.rewrittenFiles.map(rw => rw.rel),
    ]
    if (writeTargets.length > 0) {
      const dirtyTargets = git(['status', '--porcelain', '--', ...writeTargets])
      if (dirtyTargets.status !== 0 || dirtyTargets.stdout.trim() !== '') {
        console.error(
          'backlog-gc --apply 拒绝执行：以下待改写目标在工作树存在未提交改动，请先提交或暂存清理：\n'
          + dirtyTargets.stdout.trim(),
        )
        process.exit(2)
      }
    }

    const BATCH = 200
    for (let i = 0; i < plan.prunedFiles.length; i += BATCH) {
      const slice = plan.prunedFiles.slice(i, i + BATCH)
      const rm = git(['rm', '-q', '--', ...slice])
      if (rm.status !== 0) {
        console.error(`backlog-gc: git rm 失败：${rm.stderr}`)
        process.exit(1)
      }
    }

    if (plan.epochAdded) {
      writeFileSync(join(ROOT, BACKLOG_LEDGER_REL), formatBacklogLedger(plan.nextLedger))
    }
    if (plan.removedPointerCount > 0) {
      writeFileSync(join(ROOT, POINTERS_REL), `${JSON.stringify(plan.nextArchivedPointersDoc, null, 2)}\n`)
    }
    for (const rw of plan.rewrittenFiles) {
      writeFileSync(join(ROOT, rw.rel), rw.content)
    }
    if (writeTargets.length > 0) {
      const addRes = git(['add', '--', ...writeTargets])
      if (addRes.status !== 0) {
        console.error(`backlog-gc: git add 改写文件失败：${addRes.stderr}`)
        process.exit(1)
      }
    }
  }

  if (opts.json) {
    console.log(JSON.stringify({
      mode: opts.apply ? 'apply' : 'dry-run',
      parentSha,
      today,
      prunedFilesCount: plan.prunedFiles.length,
      prunedFixedBugsCount: plan.prunedFixedBugs.length,
      prunedSettledIssuesCount: plan.prunedSettledIssues.length,
      prunedResearchTopicsCount: plan.prunedResearch.length,
      keptCounts: plan.keptCounts,
      skippedCount: plan.skipped.length,
      skipped: plan.skipped,
      demotedFileCount: plan.demotedFileCount,
      demotedLinkCount: plan.demotedLinkCount,
      removedPointerCount: plan.removedPointerCount,
      permanentGuardCount: plan.nextLedger.permanentGuards.length,
      nextBugIdFloor: plan.nextLedger.watermark.nextBugIdFloor,
      researchSkippedWithoutFlag: plan.researchSkippedWithoutFlag,
    }, null, 2))
    return
  }

  const modeLabel = opts.apply ? 'APPLY' : 'DRY-RUN'
  console.log(`backlog-gc [${modeLabel}] pool=${opts.pool} parentSha=${parentSha.slice(0, 8)}`)
  console.log(
    `  出树文件总数: ${plan.prunedFiles.length}`
    + `（fixed_bugs: ${plan.prunedFixedBugs.length}, settled_issues: ${plan.prunedSettledIssues.length},`
    + ` research 题: ${plan.prunedResearch.length}）`,
  )
  console.log(
    `  保留热窗计数: fixed_bugs=${plan.keptCounts.fixed_bugs}, settled_issues=${plan.keptCounts.settled_issues}, `
    + `research=${plan.keptCounts.research_topics}题(${plan.keptCounts.research_files}文件), `
    + `suspended_bugs=${plan.keptCounts.suspended_bugs}, suspended_issues=${plan.keptCounts.suspended_issues}`,
  )
  console.log(
    `  溯源链接降级: ${plan.demotedFileCount} 份文档 / ${plan.demotedLinkCount} 条链接；`
    + `清理 archived-note-pointers: ${plan.removedPointerCount} 条；`
    + `永久守卫: ${plan.nextLedger.permanentGuards.length} 个；`
    + `nextBugIdFloor=${plan.nextLedger.watermark.nextBugIdFloor}`,
  )
  if (plan.researchSkippedWithoutFlag) {
    console.log('  提示：未指定 --include-research，本次已跳过 _backlog/_archived/research/。')
  }
  if (plan.skipped.length > 0) {
    console.log(`  Fail-Closed 跳过 (${plan.skipped.length}):`)
    for (const s of plan.skipped) {
      console.log(`    - [${s.pool}] ${s.id} (${s.reason}): ${s.sources.join(', ')}`)
    }
  }
  if (!opts.apply && plan.prunedFiles.length > 0) {
    console.log('  当前为 --dry-run，未修改任何文件；追加 --apply 执行出树。')
  }
}

if (isMain(import.meta.url)) main()
