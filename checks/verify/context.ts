// context.ts — L0 门禁的共享上下文：路径常量、门禁名单、子进程缓存、tracked 枚举与
// fail/note 收集器。各域门禁（gates/*.ts）只 import 本件；入口 verify.ts 负责配置与汇总。
//
// 为什么拆（2026-10-27 卫生轮 维度2）：门禁曾单文件 1848 行，改一道要么全读要么盲改；
// 拆后"改某域门禁"只读该域模块（每域 200–450 行），判据与文案逐字未改。**精确保形**：
// 助手只搬不改语义（gitOnce 缓存键、trackedFiles 四件套、matchSimpleGlob 的 `?` 保守语义）。
//
// 顺序契约：gates 数组 = 域内顺序 = 入口调用顺序（gate-ledger-sync 用集合比对，不依赖序；
// 但输出行序仍是 A–F，排障时与 evaluation §L0 表同序）。
import { spawnSync } from 'node:child_process'
import type { SpawnSyncReturns } from 'node:child_process'
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitEnv, type GitEnvMode } from '../lib/repo/git-env.ts'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

/** 极简 glob（align-ledger 的 na 活性检查用）：`**` 匹配任意层段，`*` 匹配段内任意字符。
 *  仓内路径统一按 `/` 规范化后再比——不引第三方 glob 依赖（stdlib-only 分层纪律）。 */
export function matchSimpleGlob(pathStr: string, pattern: string): boolean {
  const norm = pathStr.split('\\').join('/')
  const rx = pattern
    .split('\\').join('/')
    // `?` 必须转义（2026-10-08 二轮自审抓获）：漏了它会变成正则量词——`a?b` 匹配 `ab`、
    // 反而不匹配 `axb`，静默错误。**本匹配器不支持 `?` 单字符语义**（转义后按字面量处理，
    // 故 `a?b` 只匹配字面 `a?b`）——这是刻意的保守选择：宁可少匹配也不静默错配。
    // 当前所有 glob 全是 `*` 形态，未用到 `?`。
    .replace(/[.+^${}()|[\]\\?]/g, '\\$&')
    .replace(/\*\*\//g, '\u0000')
    .replace(/\*\*/g, '\u0001')
    .replace(/\*/g, '[^/]*')
    .replaceAll('\u0000', '(?:.*/)?')
    .replaceAll('\u0001', '.*')
  return new RegExp(`^${rx}$`).test(norm)
}
export const PACK = join(ROOT, 'packages', 'deep-research-pack')
export const PRESETS = join(PACK, 'presets')

// 实际门禁名集合（gate-ledger-sync 与 docs/testing.md §L0 登记表对账——集合比对，不序；
// 新增门禁两处同步）。数组与文件块同按域分组（A–F）排序，域横幅见各节。
export const gates = [
  'md-utf8-newline', 'md-links', 'md-anchors', 'doc-paths', 'archived-note-pointer', 'count-free', 'doc-now-only', 'doc-budgets', 'surface-claims', 'docs-reference-fresh',
  'preset-structure', 'pack-bundle-compat', 'prereq-sync', 'client-half', 'row-deps', 'pack-deps', 'surface-disabled-sync', 'pack-contract-sync', 'role-list-sync', 'client-keys', 'client-effect-wrap', 'pack-lint', 'lint-rule-fingerprint', 'client-tokens', 'client-vocab', 'cockpit-doc-registry', 'run-context-single-source',
  'pack-manifest', 'market-index', 'readme-shape', 'release-vocab',
  'note-tree', 'note-format', 'note-status', 'note-seal', 'note-graduation-rewrite', 'note-owner', 'dev-skill-format', 'proposed-pointer-live',
  'vendor-pin', 'vendor-clean', 'pin-agreement', 'align-ledger', 'discipline-na-trigger', 'discipline-state-vocab', 'repo-conventions', 'vendor-links',
  'content-shape', 'dev-runtime-clean', 'overlay-fresh', 'release-version', 'dist-manual-version', 'dist-tarball',
  'secrets-untracked', 'root-layout', 'dev-parity', 'host-paths', 'probe-registry', 'guard-red-record', 'gate-ledger-sync', 'test-placement', 'entry-chain', 'backlog-liveness', 'staged-change-pairing', 'port-exclusive', 'hooks-active', 'call-surface', 'no-wide-suppress',
]

// vendor/dsh 钉身份的 tag 面（commit 面 = vendor-pin 门禁的 PIN；pack-bundle-compat 消费它
// 断言 engines.dsh 覆盖当前 tag——升 pin 时两处同 diff 改；本文件里的 tag 复述受 pin-agreement 对账）
export const VENDOR_TAG = 'dsh-v0.3.0-rc.4'

// `--only=<gate[,gate]>`：只判指定门禁（输出与退出码都只看它们）。为什么需要——门禁全量
// 一格到底，改一道要么全跑、要么盲改；有了它，改门禁的循环 = `node checks/verify/verify.ts
// --only=<名>`，不必读 1800 行也不必等无关门禁的输出（2026-10-27 卫生轮）。配合 `isGateActive`
// 在域内精准短路，同步跳过无关门禁扫描与 `oxlint` 耗时；想跑全量就省略该参数。
export let only: Set<string> | null = null
export const failures: string[] = []
export const notes: string[] = []
/** 由入口按 argv 配置（`--only=<gate[,gate]>`；空 = 全量）。
 */
export function configureOnly(names: string[]): void {
  only = names.length === 0 ? null : new Set(names)
}
/** 当前 --only 集合（null = 全量）；入口汇总用。 */
export function activeOnly(): Set<string> | null { return only }
/** 判断单个门禁在当前 `--only` 下是否需要执行（域内精准短路，避免 `--only=root-layout` 仍全域跑完）。 */
export function isGateActive(gate: string): boolean { return only === null || only.has(gate) }
export const fail = (gate: string, msg: string): void => { if (only === null || only.has(gate)) failures.push(`[${gate}] ${msg}`) };
export const note = (gate: string, msg: string): void => { if (only === null || only.has(gate)) notes.push(`[${gate}] ${msg}`) };

const textCache = new Map<string, string>()
/** 进程内读盘缓存（`trackedFiles` 与 A 域 Markdown 读共享，避免同一轮多次 `readFileSync` 重复读盘）。 */
export function readTextCached(absPath: string): string {
  const cached = textCache.get(absPath)
  if (cached !== undefined) return cached
  const text = readFileSync(absPath, 'utf8')
  textCache.set(absPath, text)
  return text
}

const DEFAULT_WALK_SKIP = new Set(['.git', 'node_modules', '.DS_Store'])
const ALL_FILES_SKIP = new Set(['.git', 'node_modules', '.DS_Store', 'runtime', '.pnpm-store', 'research-workspace', 'vendor'])

function walkWithSkip(dir: string, skipDirs: ReadonlySet<string>, out: string[] = []): string[] {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(ent.name)) continue
    const p = join(dir, ent.name)
    if (ent.isDirectory()) walkWithSkip(p, skipDirs, out)
    else out.push(p)
  }
  return out
}

export function walk(dir: string, out: string[] = []): string[] {
  return walkWithSkip(dir, DEFAULT_WALK_SKIP, out)
}
let allFilesCache: string[] | null = null
/** 全树懒扫描（只有 align-ledger 的 globAbsent 需要；跳过 runtime/.pnpm-store/research-workspace/vendor 避免 10w+ 运行态文件拖拽）。 */
export function allFiles(): string[] { return allFilesCache ??= walkWithSkip(ROOT, ALL_FILES_SKIP) }
/** 定向扫描多个根（只走该根，不下潜到全仓运行区）。 */
export function walkMany(dirs: readonly string[]): string[] { const out: string[] = []; for (const dir of dirs) { if (existsSync(dir)) walk(dir, out) } return out }

/** git 子进程缓存（gitOnce）：同参数 + 同环境模式只起一个进程——本脚本多处 git spawn 是五组
 *  完全相同的参数（ls-files 族 + submodule status），逐门禁各起一个纯属重复。**精确保形**：
 *  参数与选项原样（不注入 quotepath），env 只经 `gitEnv` 两态（BUG-793/811：index 面保留
 *  GIT_INDEX_FILE，worktree 面四者全剥），返回原始结果对象；各门禁保留自己的 fail-loud
 *  判定与消息——本助手只去重子进程，不改任何语义。 */
/** git 子进程执行（utf8 定径——stdout 是字符串，下游解析不必再收窄 Buffer）。 */
export const gitSpawn = (args: readonly string[], mode: GitEnvMode = 'index'): SpawnSyncReturns<string> =>
  spawnSync('git', [...args], { cwd: ROOT, encoding: 'utf8', env: gitEnv(mode) })
const gitSpawnCache = new Map<string, SpawnSyncReturns<string>>()
export function gitOnce(args: readonly string[], mode: GitEnvMode = 'index'): SpawnSyncReturns<string> {
  const key = `${mode}\u0000${args.join('\u0000')}`
  const cached = gitSpawnCache.get(key)
  if (cached !== undefined) return cached
  const result = gitSpawn(args, mode)
  gitSpawnCache.set(key, result)
  return result
}

/** tracked 文件枚举四件套（gitOnce 同款纪律——ls-files 族 fail-loud 文本面的共同形态收口）。
 *  沿革：2026-10-07 ls-files 清扫把逐文件读盘门禁统一为 quotepath=false + 缺席/不可读 fail-loud
 *  + 目录型 symlink 放行（实证 = notes/archived/process/2026-10-07-lsfiles-gate-coverage-sweep.md）；
 *  门禁继续增长后四件套逐字抄写开始漂移（2026-10-21 六维卫生轮 维度2），收口为本助手。
 *  收口面（只此四件，不多不少）：
 *   ① 枚举：`git -c core.quotepath=false ls-files [glob]`（经 gitOnce 去重子进程；quotepath=false =
 *      非 ASCII 路径（_dist/安装手册.md 实测）不得被引号转义成 join 后 existsSync 永远 miss 的假名）；
 *   ② ls-files 不可用 → fail-loud（覆盖面依赖仓库态，静默空转的门禁等于不存在）；
 *   ③ 过滤后防空语料下限（exclude = 门禁自己的范围声明，扫描集被收窄成空集 → 红）；
 *   ④ 逐文件三判：盘上缺席 fail-loud（迁移/清扫残留态不是合法稀疏态——静默跳过曾让 npm
 *      缓存件的误入库漏检到目录迁移才现形，2026-10-07 目录治理第二轮实证）/ 目录型 symlink 跳过
 *      （非文本面）/ 不可读 fail-loud。
 *  **精确保形**（沿 gitOnce 先例：助手只去重样板，不改语义）：失败消息三要素（失败对象+违反
 *  规则+修正入口）不丢，文案收敛为族内最富模板；门禁保留自己的 exclude、检测逻辑与特形防空
 *  下限。不套本助手的特形（勿为收口而硬套）：防空按"检查对象计数"而非文件数的门禁
 *  （pin-agreement 的 hex/tag 下限留在门禁内、port-exclusive 的端口声明计数）、tracked 文件
 *  缺席走稀疏态防御的 md 链接族（md-utf8-newline / md-links / md-anchors /
 *  archived-note-pointer——缺席对它们是合法稀疏态）、纯名单不读盘的门禁（secrets-untracked /
 *  doc-budgets）、-z 定径枚举（backlog-liveness）。
 *  返回 null = 枚举层已红（②③），调用方结束本门禁；否则返回 [{rel, text}]（rel = 仓根相对路径）。
 */
export interface TrackedFilesOptions {
  /** 门禁名（失败消息归因用）。 */
  gate: string
  /** ls-files 的 pathspec（省略 = 全量 tracked）。 */
  glob?: string
  /** 门禁自己的范围声明：返回 true 的路径被排除在扫描集外。 */
  exclude?: (rel: string) => boolean
  /** git 环境模式（默认 index；live 文件/子模块扫描传 worktree——BUG-793/811）。 */
  envMode?: GitEnvMode
  /** 过滤后扫描集为空时的失败文案（省略 = 族内通用防空语料文案）。 */
  emptyMsg?: string
}
export function trackedFiles({ gate, glob, exclude, emptyMsg, envMode = 'index' }: TrackedFilesOptions): Array<{ rel: string; text: string }> | null {
  const r = gitOnce(['-c', 'core.quotepath=false', 'ls-files', ...(glob ? [glob] : [])], envMode)
  if (r.status !== 0) {
    fail(gate, `git ls-files 不可用（${r.stderr.slice(0, 120)}）——本门禁覆盖面依赖仓库态，fail-loud`)
    return null
  }
  const files = r.stdout.split('\n').filter(Boolean).filter(f => !(exclude ?? (() => false))(f))
  if (files.length === 0) {
    fail(gate, emptyMsg ?? '防空语料：tracked 扫描集为空——范围被收窄或 git ls-files 失效，fail-loud')
    return null
  }
  const out: Array<{ rel: string, text: string }> = []
  for (const rel of files) {
    const f = join(ROOT, rel)
    if (!existsSync(f)) { fail(gate, `tracked 文件 ${rel} 盘上缺席——迁移/清扫残留态（git rm --cached 或恢复文件），fail-loud`); continue }
    if (statSync(f).isDirectory()) continue // 目录型 symlink 非文本面，跳过读盘
    let text: string
    try { text = readTextCached(f) } catch (e) {
      const reason = e instanceof Error && 'code' in e && typeof e.code === 'string' && e.code !== '' ? e.code : String(e instanceof Error ? e.message : e)
      fail(gate, `tracked 文件 ${rel} 不可读（${reason}）——fail-loud`)
      continue
    }
    out.push({ rel, text })
  }
  return out
}
