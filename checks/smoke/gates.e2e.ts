#!/usr/bin/env node
// gates.e2e.ts — 门禁自测（guard the gates）
//
// 依据：「DSH 插件开发语料（二代）吸收审计」毕业 Note（notes/implemented/process/2026-10-07-dsh-plugin-corpus-absorption.md）
// 缺口 2。模式 = 语料 `_dsh_plugin_agent_ready_development/verify.spec.mjs` 的本仓化：
// 把 tracked 文件复制进临时 git 仓，注入各门禁负责拦的真实回归，经**真实 verify 入口**
// 断言目标门禁点名报红；对照组（零注入）断言目标门禁全 PASS——断言空转即红（防空语料）。
// 门禁自身的反证是一次性人工实录（evaluation §L0 反证列），本 smoke 是它们的常驻回归。
//
// 档位：keyless（子进程 = git + node；无模型/浏览器/网络——故住 smoke 道，layering 禁默认
// 回归 spawn；静态契约钉子 = tests/checks/harness/verify-gates.test.ts，经 checks/lib/harness/gates-cases.ts
// 消费案例表——本脚本是纯 fs 案例的驱动壳 [2026-10-09 layering 二代拆分]）。
// verdict 契约（checks/AGENTS.md）：exit 0 = 全绿 / 1 = 断言红 / 2 = 未跑（前置缺席）。
// 失败时保留临时目录并打印路径（语料 verify.spec.mjs 先例）；全绿即清理。
// mutate 后统一 `git add -A`：tracked-only 门禁（git ls-files 驱动）要看见注入的新文件；
// gitignored 文件（runtime/ 探针）天然不入——md-links-untracked 案例正靠它恒 untracked。
//
// 选择面（2026-11-18，用户定调「日常迭代不跑重档」）：`--gate=<门禁名[,名]>` 按案例表每行已有的
// `gate` 字段过滤；`--case=<id[,id]>` 按 id 过滤；两者同时给取交集。改哪道门禁就只跑哪道门禁的
// 案例（日常口，量级 seconds）；**全量只在发布/nightly 跑**（分层正本 = docs/guides/dev-loop.md §门禁分层）。
// 选择只改「跑哪些」，不改任何案例的断言；被过滤掉的案例既不计红也不计绿（末尾自报「仅跑 N 个」）。
//
// 建仓面（2026-11-18）：fixture **复用**，不再一案例一克隆。K 个 worker 各持一份**已 commit** 的
// 基线副本；每案例前 `git reset --hard` + `git clean -fdx` 并断言工作树干净——复位不干净即
// fail-loud（只会假红，不会假绿）；失败现场另存一份副本。实测全量从 ~237s 降到 ~105s（jobs=4）；
// 把 clone 改异步、jobs 提到可用核数反而更慢（受 I/O 限制，10 并发下每案例 13.6s），故 jobs 默认 4。
//   为什么必须 commit：无 commit 时 HEAD 是 unborn，`git reset --hard` 清空索引，随后的
//   `git clean -fdx` 会把整棵树当未跟踪文件删掉（2026-11-18 实测）。

import { execFileSync, spawn, spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lowerProcessPriority, vitestWorkerBudget } from '../lib/test-infra/worker-budget.ts'
import { CASES, CONTROLS, NO_CASE_GATES } from '../lib/harness/gates-cases.ts'
import { boundedMap, parseE2eArgs } from '../lib/harness/gates-cli.ts'
import { gitEnv } from '../lib/repo/git-env.ts'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { isMain } from '../lib/shared/cli-entry.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const VERIFY_REL = join('checks', 'verify', 'verify.ts')

// `--case` / `--gate` / `--jobs`：两种形状（`--name=value` / `--name value`）同判；空值/未知参数 = exit 2。
// 空 `--case=` 曾静默退化为「没有过滤器」而跑全量，调用方会把它读成「指定案例绿了」（BUG-203）。
// `--jobs`：有界并行（默认 vitestWorkerBudget() = max(1, min(4, floor(cores / 2)))）；案例彼此独立。
// 对照组与门禁名集合都按选中案例收窄——被过滤掉的案例既不计红也不计绿（末尾自报"仅跑 N 个"）。
const errorMessageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
let ARGS
try { ARGS = parseE2eArgs(process.argv.slice(2), vitestWorkerBudget()) }
catch (error) { console.error(`gates.e2e: ${errorMessageOf(error)}`); process.exit(2) }
if (ARGS.help) {
  console.log('gates.e2e 用法：--gate=<门禁名[,名]> | --case=<id[,id]> [--jobs=<n>] [--help]')
  console.log('  改门禁逻辑 → --gate=<改的门禁>（只跑该门禁的案例）；全量（发布/nightly）省略两者。')
  process.exit(0)
}
const caseFilter = ARGS.cases.length === 0 ? null : new Set<string>(ARGS.cases)
const gateFilter = ARGS.gates.length === 0 ? null : new Set<string>(ARGS.gates)
const JOBS = ARGS.jobs

// ── fixture：tracked 文件副本 + git init/add/commit（git ls-files 驱动的门禁在副本内可用）──

function git(dir: string, args: string[]): SpawnSyncReturns<string> {
  return spawnSync('git', args, { cwd: dir, encoding: 'utf8' })
}

function buildFixture(dir: string): { dir: string; gitlinkPaths: string[] } {
  mkdirSync(dir, { recursive: true })
  const ls = git(ROOT, ['ls-files', '-z'])
  if (ls.status !== 0) throw new Error(`git ls-files 失败：${ls.stderr.slice(0, 200)}`)
  const files = [...new Set([...ls.stdout.split('\0').filter(Boolean), 'checks/lib/repo/backlog-liveness.ts'])]
  if (files.length < 50) throw new Error(`tracked 清单异常少（${files.length}）——fixture 建立中止`)
  const gitlinks = []
  for (const f of files) {
    const src = join(ROOT, f)
    const st = lstatSync(src)
    if (st.isDirectory()) {
      // submodule gitlink（vendor/dsh）：保留空挂载目录与 160000 索引条目（等价未 init 的 fresh clone），
      // 既让 md-links 的存在性与 tracked 判定对齐真实仓库，又保持无内容以供 vendor 类门禁按缺席处理。
      const entry = git(ROOT, ['ls-files', '-s', '--', f])
      const match = /^160000\s+([0-9a-f]{40})\s+/m.exec(entry.stdout)
      if (entry.status !== 0 || match === null) {
        throw new Error(`fixture 读取 gitlink ${f} 索引失败：${entry.stderr || entry.stdout}`)
      }
      mkdirSync(join(dir, f), { recursive: true })
      gitlinks.push({ path: f, sha: match[1] })
      continue;
    }
    const dst = join(dir, f)
    mkdirSync(dirname(dst), { recursive: true })
    if (st.isSymbolicLink()) symlinkSync(readlinkSync(src), dst) // symlink 原样保真（CLAUDE.md → AGENTS.md 等）
    else cpSync(src, dst)
  }
  // 副本 = tracked 全量，等价 fresh clone（BUG-016 修复后 tracked md 零运行区链接——曾有的
  // 18 条 digest 链接已转反引号路径，md-links 加宽断言把守该类不再回来；旧版在此处的
  // "运行区链接目标补拷"临时对冲随之移除）。
  const r1 = git(dir, ['init', '-q'])
  const r2 = git(dir, ['add', '-A'])
  for (const { path, sha } of gitlinks) {
    const r = git(dir, ['update-index', '--add', '--cacheinfo', `160000,${sha},${path}`])
    if (r.status !== 0) throw new Error(`fixture 注册 gitlink ${path} 失败：${r.stderr}`)
  }
  // 复用前提：HEAD 必须存在（见头注「为什么必须 commit」）——身份只用于本副本，不入任何制品。
  const r3 = git(dir, ['-c', 'user.email=gates.e2e@invalid', '-c', 'user.name=gates.e2e', 'commit', '-qm', 'fixture'])
  if (r1.status !== 0 || r2.status !== 0 || r3.status !== 0) {
    throw new Error(`fixture git init/add/commit 失败：${r1.stderr || r2.stderr || r3.stderr}`)
  }
  return { dir, gitlinkPaths: gitlinks.map(g => g.path) }
}

const cloneFixture = (base: string, dir: string): string => {
  cpSync(base, dir, { recursive: true, verbatimSymlinks: true })
  return dir
};

/** 案例前复位：把上一条案例的注入（改文件 / 新文件 / 删除）精确还原。不干净 = fail-loud。
 *  必须异步：复位是三次整树 git 扫描，同步调用会和旧版 clone 一样阻塞事件循环、把并发压成串行
 *  （2026-11-18 实测：同步版全量比异步版慢 2×）。 */
async function resetFixture(dir: string, gitlinkPaths: string[]): Promise<void> {
  for (const link of gitlinkPaths) {
    rmSync(join(dir, link), { recursive: true, force: true })
    mkdirSync(join(dir, link), { recursive: true })
  }
  const r1 = await gitAsync(dir, ['reset', '--hard', '-q'])
  const r2 = await gitAsync(dir, ['clean', '-fdxq'])
  const st = await gitAsync(dir, ['status', '--porcelain'])
  if (r1.status !== 0 || r2.status !== 0) throw new Error(`fixture 复位失败：${r1.err || r2.err}`)
  if (st.status !== 0) throw new Error(`fixture 复位后 git status 不可用：${st.err}`)
  if (st.out.trim() !== '') throw new Error(`fixture 复位不干净（上一条案例的注入未还原）：${st.out.slice(0, 300)}`)
}

/** 异步 git 结果：判据用 status，错误消息用 err，干净性判据用 out。 */
interface GitAsyncResult {
  status: number | null
  out: string
  err: string
}

/** 异步 git（进池后不再阻塞事件循环）：两个输出都收，判据与错误消息各自取用。 */
function gitAsync(dir: string, args: string[]): Promise<GitAsyncResult> {
  return new Promise<GitAsyncResult>((res) => {
    const child = spawn('git', args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk: string) => { out += chunk });
    child.stderr.on('data', (chunk: string) => { err += chunk });
    child.on('close', status => { res({ status, out, err }) })
  });
}

/** fixture 池：worker 取一份独占，用完归还（并发上限 = JOBS ≤ 池大小，acquire 不会饿死）。 */
interface FixturePool {
  acquire: () => Promise<string>
  release: (dir: string) => void
}

function createPool(dirs: string[]): FixturePool {
  const free = [...dirs]
  const waiters: Array<(dir: string) => void> = []
  return {
    acquire: (): Promise<string> => {
      const next = free.pop()
      return next === undefined ? new Promise<string>(res => { waiters.push(res) }) : Promise.resolve(next)
    },
    release: (dir: string): void => { const next = waiters.shift(); if (next) next(dir); else free.push(dir) },
  }
}

interface VerifyRun {
  status: number | null
  out: string
}

function runVerify(dir: string): Promise<VerifyRun> {
  // 异步 spawn + 有界并发：案例彼此独立（各自独占一份 fixture）。
  // verify 的域 C（c-notes.ts）传递引入 mdast-util-from-markdown，须在运行期间临时挂入本仓 node_modules，
  // 并在退出/错误时立即移除，避免污染 resetFixture 与 git status。
  const tempLinks: string[] = []
  const cleanupLinks = (): void => {
    for (const link of tempLinks) rmSync(link, { force: true })
  }
  const hasEntry = (target: string): boolean => {
    try {
      lstatSync(target)
      return true
    } catch {
      return false
    }
  }
  let child: ReturnType<typeof spawn>
  try {
    for (const rel of ['node_modules', join('packages', 'deep-research-pack', 'node_modules')]) {
      const src = join(ROOT, rel)
      const dst = join(dir, rel)
      if (existsSync(src) && !hasEntry(dst)) {
        mkdirSync(dirname(dst), { recursive: true })
        symlinkSync(src, dst)
        tempLinks.push(dst)
      }
    }
    child = spawn(process.execPath, [join(dir, VERIFY_REL)], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (err) {
    cleanupLinks()
    throw err
  }
  return new Promise<VerifyRun>((done) => {
    let out = ''
    let settled = false
    const finish = (status: number | null): void => {
      if (settled) return
      settled = true
      cleanupLinks()
      done({ status, out })
    }
    // UTF-8 边界：管道 chunk 会落在多字节字符中间——不 setEncoding 时 `String(chunk)` 把汉字撕成
    // U+FFFD，而下方案例判据用**中文 expect** 做 includes（部分案例的报因是中文）。实测（2026-11-16，
    // Linux 容器复现 Linux CI）：64 KiB 边界撕裂 → `includes` 假、报出「门禁报了红但非本案例报因」
    // 的随机假红，且失败案例每次不同（glob / missing 轮换）。修复 = 两条流先 setEncoding('utf8')。
    child.stdout?.setEncoding('utf8')
    child.stderr?.setEncoding('utf8')
    child.stdout?.on('data', (chunk: string) => { out += chunk });
    child.stderr?.on('data', (chunk: string) => { out += chunk });
    child.on('error', () => { finish(1) })
    child.on('close', status => { finish(status) })
  });
}

/** 判据行锚定：verify 每门禁恰打一行 `${verdict}  ${gate}`（checks/verify/verify.ts 末行循环）——
 *  ^…$m 行锚定判 PASS/FAIL，防后缀门禁名 substring 误配；首行（无前置换行）同样命中。 */
function gateVerdict(out: string, verdict: string, gate: string): boolean {
  return new RegExp(`^${verdict}  ${gate.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').test(out)
}

/**
 * verify 子进程 Git 环境两态的真 CLI 证据（吸收自 gates-git-env.e2e.ts，BUG-793 / BUG-811）：
 *   ① index 面保留 GIT_INDEX_FILE、剥 GIT_DIR/GIT_WORK_TREE/GIT_NAMESPACE；worktree 面四者全剥；
 *   ② 隔离 GIT_INDEX_FILE 中的未配对归档卡被 staged-change-pairing 点名；
 *   ③ 继承 GIT_DIR/GIT_WORK_TREE/GIT_INDEX_FILE 时 pin-agreement 仍读本仓 submodule。
 * 仅在无过滤（全量）或过滤 staged-change-pairing / pin-agreement 时运行；git 不在位 → 抛给外层 exit 2。
 */
function runGitEnvChecks(failures: string[]): void {
  const check = (label: string, condition: boolean, detail = ''): void => {
    if (!condition) failures.push(detail === '' ? label : `${label}：${detail}`)
  }
  const base: NodeJS.ProcessEnv = {
    HOME: '/tmp/home',
    GIT_DIR: '/outer/.git',
    GIT_INDEX_FILE: '/tmp/partial-index',
    GIT_WORK_TREE: '/outer/worktree',
    GIT_NAMESPACE: 'outer-namespace',
  }
  const indexEnv = gitEnv('index', base)
  check('git-env index 面保留 GIT_INDEX_FILE', indexEnv.GIT_INDEX_FILE === '/tmp/partial-index', String(indexEnv.GIT_INDEX_FILE))
  check('git-env index 面剥 GIT_DIR', indexEnv.GIT_DIR === undefined, String(indexEnv.GIT_DIR))
  check('git-env index 面剥 GIT_WORK_TREE', indexEnv.GIT_WORK_TREE === undefined, String(indexEnv.GIT_WORK_TREE))
  check('git-env index 面剥 GIT_NAMESPACE', indexEnv.GIT_NAMESPACE === undefined, String(indexEnv.GIT_NAMESPACE))
  const worktreeEnv = gitEnv('worktree', base)
  for (const key of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_NAMESPACE']) {
    check(`git-env worktree 面剥 ${key}`, worktreeEnv[key] === undefined, String(worktreeEnv[key]))
  }
  check('git-env 不修改源 env', base.GIT_INDEX_FILE === '/tmp/partial-index' && base.GIT_DIR === '/outer/.git')

  const FAKE_CARD = '_backlog/_archived/fixed_bugs/BUG-999-fake.md'
  let gitDir = ''
  try {
    gitDir = execFileSync('git', ['rev-parse', '--absolute-git-dir'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: scrubbedEnv(),
    }).trim()
  } catch (error) {
    throw new Error(`git 不可用或不在仓库内（${error instanceof Error ? error.message : String(error)}）`)
  }
  const sandbox = mkdtempSync(join(tmpdir(), 'gates-git-env-'))
  try {
    const isolatedIndex = join(sandbox, 'index')
    copyFileSync(join(gitDir, 'index'), isolatedIndex)
    const blob = execFileSync('git', ['rev-parse', 'HEAD:README.md'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: scrubbedEnv(),
    }).trim()
    execFileSync('git', ['update-index', '--add', '--cacheinfo', `100644,${blob},${FAKE_CARD}`], {
      cwd: ROOT,
      env: scrubbedEnv({ GIT_INDEX_FILE: isolatedIndex }),
    })
    const staged = spawnSync(process.execPath, ['checks/verify/verify.ts', '--only=staged-change-pairing'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: scrubbedEnv({ GIT_INDEX_FILE: isolatedIndex }),
    })
    const stagedOut = `${staged.stdout}${staged.stderr}`
    check('BUG-793 隔离索引未配对卡必须 exit 1', staged.status === 1, `exit=${String(staged.status)}\n${stagedOut}`)
    check('BUG-793 必须点名 staged-change-pairing', /staged-change-pairing/.test(stagedOut), stagedOut)
    check('BUG-793 必须点名隔离索引里的卡', stagedOut.includes(FAKE_CARD), stagedOut)

    const pin = spawnSync(process.execPath, ['checks/verify/verify.ts', '--only=pin-agreement'], {
      cwd: ROOT,
      encoding: 'utf8',
      env: scrubbedEnv({ GIT_DIR: gitDir, GIT_WORK_TREE: ROOT, GIT_INDEX_FILE: isolatedIndex }),
    })
    const pinOut = `${pin.stdout}${pin.stderr}`
    check('BUG-811 继承 GIT_* 时 pin-agreement 必须 exit 0', pin.status === 0, `exit=${String(pin.status)}\n${pinOut}`)
    check('BUG-811 必须输出 PASS pin-agreement', /PASS\s+pin-agreement/.test(pinOut), pinOut)
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
}

// ── 主流程 ──

async function main() {
  lowerProcessPriority()
  let work: string | null = null
  const kept: string[] = []
  try {
    if (caseFilter !== null) {
      const known = new Set([...CASES, ...CONTROLS].map(c => c.id))
      const unknown = [...caseFilter].filter(id => !known.has(id))
      if (unknown.length > 0) {
        console.error(`gates.e2e: --case 里有未登记的案例 id：${unknown.join(', ')}（正本 = checks/lib/harness/gates-cases.ts）`)
        process.exit(2)
      }
    }
    if (gateFilter !== null) {
      const withCases = new Set([...CASES, ...CONTROLS].map(c => c.gate))
      const noCase = new Map(NO_CASE_GATES.map(entry => [entry.gate, entry.reason]))
      // 两道 NO_CASE 门禁的真 CLI 两态证据现由 gates.e2e 自身 runGitEnvChecks 覆盖（吸收 gates-git-env.e2e）。
      const gitEnvGates = new Set(['staged-change-pairing', 'pin-agreement'])
      const unknown = [...gateFilter].filter(g => !withCases.has(g) && !noCase.has(g))
      if (unknown.length > 0) {
        console.error(`gates.e2e: --gate 里有未登记的门禁：${unknown.join(', ')}（门禁名单正本 = checks/verify/context.ts 的 gates；案例表 = checks/lib/harness/gates-cases.ts）`)
        process.exit(2)
      }
      const withoutCases = [...gateFilter].filter(g => !withCases.has(g) && !gitEnvGates.has(g))
      if (withoutCases.length > 0) {
        // 结构性不适的门禁（submodule / 本机 git config / gitignored 制品）没有常驻案例：
        // 反证 = 一次性红录（docs/testing.md §L0 反证列），不是本入口能跑的。
        console.error(`gates.e2e: --gate 选中的门禁没有注入案例：${withoutCases.map(g => `${g}（${noCase.get(g) ?? '未登记'}）`).join('；')}——反证 = 一次性红录（docs/testing.md §L0）`)
        process.exit(2)
      }
    }
    const byGate = (gate: string): boolean => gateFilter === null || gateFilter.has(gate)
    const byCase = (id: string): boolean => caseFilter === null || caseFilter.has(id)
    const cases = CASES.filter(c => byCase(c.id) && byGate(c.gate))
    const controls = CONTROLS.filter(c => byCase(c.id) && byGate(c.gate))
    const gitEnvSelected = gateFilter !== null
      && (gateFilter.has('staged-change-pairing') || gateFilter.has('pin-agreement'))
    if (cases.length === 0 && controls.length === 0 && !gitEnvSelected) {
      console.error('gates.e2e: --case 与 --gate 组合没有选中任何案例（两个过滤器取交集）')
      process.exit(2)
    }

    const failures = []
    const workDir = mkdtempSync(join(tmpdir(), 'gates.e2e-'))
    work = workDir
    const base = buildFixture(join(workDir, 'base'))
    const gitlinkPaths = base.gitlinkPaths
    const addArgs = gitlinkPaths.length > 0 ? ['add', '-A', '--', '.', ...gitlinkPaths.map(g => `:!${g}`)] : ['add', '-A']
    const fixtures = [base.dir]
    const poolSize = Math.max(1, Math.min(JOBS, cases.length + controls.length + 1))
    for (let i = 1; i < poolSize; i += 1) fixtures.push(cloneFixture(fixtures[0] ?? base.dir, join(workDir, `w${i}`)))
    const pool = createPool(fixtures)
    const snapshot = (dir: string, label: string): string => {
      const dst = join(workDir, 'kept', label)
      cpSync(dir, dst, { recursive: true, verbatimSymlinks: true })
      kept.push(dst)
      return dst
    };

    // 对照组：零注入 → 案例门禁全 PASS（防断言空转：副本基线本身红 = 断言无效）
    const controlDir = await pool.acquire()
    const control = await runVerify(controlDir)
    pool.release(controlDir)
    if (!/verify: 全绿|处失败/.test(control.out)) failures.push(`对照组：verify 未跑完（status=${control.status}）`)
    for (const { id, gate, expect } of cases) {
      // 判据行锚定（gateVerdict 助手）：verify 每个门禁恰打一行 `${verdict}  ${gate}`（实测），
      // 行首行尾锚定防后缀门禁名误配；旧 `\n…\n` includes 形态对输出首行（md-utf8-newline——
      // 域 A 首个门禁）失明：首行无前置换行，2026-10-21 卫生轮首条靶向它的案例暴露此缺陷
      // （对照组假红 + 案例红永不转绿），故改 ^…$m 锚定。
      const controlPass = gateVerdict(control.out, 'PASS', gate)
      if (!controlPass && !expect) {
        // 副本基线非 PASS 且未给 expect → 案例组只查 `FAIL <gate>` 会被既有报因蒙混过关
        failures.push(`对照组：${gate} 在零注入副本非 PASS（${id}）——两种成因须分辨：`
          + '①该门禁属"副本基线非 PASS"类（断言对象含 submodule / 本机 git config 等副本不可造面）→ 案例必须给 expect 指名注入报因；'
          + '②工作树/索引中间态（典型 = 未 staged 的链接目标、未完成的 git 操作）→ 此时真仓 pnpm verify 同样会红，先 git add/commit 或还原再跑。'
          + '分辨法：先跑 pnpm verify——真仓绿 = 情形①。');
      } else if (controlPass && expect) {
        failures.push(`对照组：${gate} 在零注入副本已 PASS 却给了 expect（${id}）——expect 多余，或案例基线判断有误`)
      }
    }

    const controlResults = await boundedMap(controls, JOBS, async ({ id, gate, mutate }) => {
      const dir = await pool.acquire()
      try {
        await resetFixture(dir, gitlinkPaths)
        mutate(dir)
        const added = await gitAsync(dir, addArgs) // tracked-only 门禁要看见注入的新文件（gitignored 探针天然不入）
        if (added.status !== 0) { snapshot(dir, `control-${id}`); return `${id}: git add 失败（${added.err.slice(0, 200)}）` }
        const { status, out } = await runVerify(dir)
        const failed = !/verify: 全绿|处失败/.test(out) || !gateVerdict(out, 'PASS', gate)
        if (failed) { snapshot(dir, `control-${id}`); return `${id}: valid shape did not pass ${gate} (status=${status})` }
        return null
      } finally {
        pool.release(dir)
      }
    })
    for (const failure of controlResults) if (typeof failure === 'string') failures.push(failure)

    // 案例组：注入 → 目标门禁点名红（带 expect 时须命中该报因）
    const caseResults = await boundedMap(cases, JOBS, async ({ id, gate, mutate, expect }) => {
      const dir = await pool.acquire()
      try {
        await resetFixture(dir, gitlinkPaths)
        mutate(dir)
        const added = await gitAsync(dir, addArgs) // 同上：mutate 的新文件统一入 tracked 集（案例 mutate 本身是纯 fs）
        if (added.status !== 0) { snapshot(dir, `case-${id}`); return `${id}：git add 失败（${added.err.slice(0, 200)}）` }
        const { status, out } = await runVerify(dir)
        let failure = null
        if (!/verify: 全绿|处失败/.test(out)) failure = `${id}：verify 未跑完（status=${status}）`
        else if (!gateVerdict(out, 'FAIL', gate)) failure = `${id}：注入回归未被点名报红——对照组合格而此处不红 = 门禁钝化或注入未生效（案例侧；先确认 mutate 真的改了文件、且该文件在被扫面内）`
        else if (expect && !out.includes(expect)) failure = `${id}：${gate} 报了红但**非本案例的报因**（期望含 ${JSON.stringify(expect)}）——注入未生效或断言被旁路`
        if (failure !== null) { snapshot(dir, `case-${id}`); return failure }
        return null
      } finally {
        pool.release(dir)
      }
    })
    for (const failure of caseResults) if (typeof failure === 'string') failures.push(failure)

    // 真 CLI git-env 两态：全量或过滤到相关门禁时并入（吸收 gates-git-env.e2e.ts）。
    const runGitEnv = (caseFilter === null && gateFilter === null)
      || (gateFilter !== null && (gateFilter.has('staged-change-pairing') || gateFilter.has('pin-agreement')))
    if (runGitEnv) runGitEnvChecks(failures)

    // 真进程外部 oracle 对账：全量跑时同步核验 CI 执行面与真 bash -eo pipefail 录制件一致（D55 AC2）
    if (caseFilter === null && gateFilter === null) {
      const ciOracle = spawnSync(process.execPath, [join(ROOT, 'tools', 'record', 'record-ci-oracle.ts'), '--check'], {
        cwd: ROOT,
        encoding: 'utf8',
      })
      if (ciOracle.status !== 0) {
        failures.push(`ci-oracle: record-ci-oracle.ts --check 失败（status=${ciOracle.status}）：${(ciOracle.stderr || ciOracle.stdout || '').trim()}`)
      }
    }

    if (failures.length > 0) {
      console.error(`gates.e2e: ${failures.length} 处失败：`)
      for (const f of failures) console.error(`  - ${f}`)
      console.error(`\n现场保留复查：${work}\n（失败案例另存一份完整副本于其中 kept/；其余 fixture 未删）`)
      process.exit(1)
    }
    const selected = caseFilter !== null || gateFilter !== null
    console.log(selected
      ? `gates.e2e: 全绿（--case/--gate 仅跑 ${cases.length} 个注入案例 + ${controls.length} 个对照${runGitEnv ? ' + git-env 两态真 CLI' : ''}；其余未计）`
      : `gates.e2e: 全绿（对照组零注入全 PASS + ${CASES.length} 个注入案例均被点名报红${runGitEnv ? ' + git-env 两态真 CLI' : ''}）`)
    for (const d of kept) rmSync(d, { recursive: true, force: true })
    rmSync(workDir, { recursive: true, force: true })
    process.exit(0)
  } catch (error) {
    console.error(`gates.e2e: 未跑（前置缺席）——${errorMessageOf(error)}\n现场保留复查：${work ?? '（无）'}${kept.length > 0 ? `\n${kept.join('\n')}` : ''}`)
    process.exit(2)
  }
}

// 直跑守卫：tests/checks/harness/verify-gates.test.ts 经 lib/gates-cases.ts 静态对账案例表，import 不触发执行
if (isMain(import.meta.url)) await main()
