/**
 * guards/policy.ts — 深研运行态工具流水线的纯判据核心（keyless 可直测，零 DSH 运行时依赖）。
 *
 * 复用 `../lib/` 同源共享纯函数正本，绝不抄第二份契约：
 *   - 审查终局：readinessOfSources / decisionsLines / isHitl2Mention / runTypeFromQuestionText（review-readiness.ts）
 *   - 写后 7 类允许裸写工件校验：formatArtifactGuardHint（artifact-codec.ts）
 *   - 终稿版本文法：finalPathOf / bundleDirOf / finalVersionOf / readableVersionOf（run-delivery.ts）
 */
import { createHash } from 'node:crypto'
import { lstatSync, readlinkSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, dirname, join, posix, relative, resolve } from 'node:path'
import { extractApplyPatchPaths } from '../lib/events/patch-targets.ts'
import { classifyHitlCard, WRITE_TOOLS } from '../lib/events/journal-wire.ts'
import { asRecord } from '../lib/shared/text-fold.ts'
import { formatArtifactGuardHint } from '../lib/run/artifact-codec.ts'
import { isEvidenceCardName } from '../lib/run/run-bundle.ts'
import { parseClaims } from '../lib/run/verdicts-schema.ts'
import { bundleDirOf, finalPathOfWithin, finalVersionOf, readableVersionOf } from '../lib/run/run-delivery.ts'
import { loadPackPresetIds } from '../host/research-presets.ts'
import { evaluateDeliveryPrereqs } from '../host/delivery-prereq.ts'
import {
  parseReadinessDeclaration,
  readinessOfSources,
  runTypeFromQuestionText,
  verdictAnalysisOf,
  verifyReadinessFinalBinding,
  type ReadinessDeclaration,
} from '../lib/review/review-readiness.ts'

export interface GuardDiskIo {
  existsSync(path: string): boolean
  readTextSync(path: string): string | null
  sha256Sync?(path: string): string | null
  listDrtBundlesSync?(dirPath: string): readonly string[] | null
}

/** 默认 workflow 总 wall-clock 预算（`tools/execute` 包装；可由调用方注入更小值用于测试）。 */
export const DEFAULT_WORKFLOW_TIMEOUT_MS = 600_000

/** 连续工具失败的告警/熔断阈值（非同参失败统一计数；guard 自身拒绝不计数）。 */
export const FAILURE_STREAK_WARN_AT = 4
export const FAILURE_STREAK_BLOCK_AT = 8

/** 工具失败熔断状态快照。 */
export interface ToolFailureStreakSnapshot {
  readonly count: number
  readonly level: 'none' | 'warn' | 'block'
  readonly blocked: boolean
}

/** 识别本包自己的单调守卫错误（不得把守卫拒绝计入连败，避免自锁）。 */
export function isDeepResearchGuardError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name: unknown = Reflect.get(error, 'name')
  if (name === 'DeepResearchGuardError') return true
  const info: unknown = Reflect.get(error, 'info')
  if (typeof info !== 'object' || info === null) return false
  return Reflect.get(info, 'name') === 'DeepResearchGuardError'
}

const ABORT_ERROR_CODES = new Set(['ABORTED', 'TOOL_ABORTED_BEFORE_DISPATCH'])

/**
 * 识别 caller abort / 取消类结果（BUG-853）：
 * 用户/父代理取消导致的 `AbortError` 或 `TOOL_ABORTED_BEFORE_DISPATCH` 不是工具执行失败，
 * 绝不得计入连败计数；而 `WorkflowTimeoutError` 属于真实工具超时失败，仍照常计入。
 */
export function isAbortToolError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name: unknown = Reflect.get(error, 'name')
  const code: unknown = Reflect.get(error, 'code')
  if (name === 'AbortError' || (typeof code === 'string' && ABORT_ERROR_CODES.has(code))) return true
  const info: unknown = Reflect.get(error, 'info')
  if (typeof info !== 'object' || info === null) return false
  const infoName: unknown = Reflect.get(info, 'name')
  const infoCode: unknown = Reflect.get(info, 'code')
  return infoName === 'AbortError' || (typeof infoCode === 'string' && ABORT_ERROR_CODES.has(infoCode))
}

/**
 * 按 Agent（WeakMap）隔离的连续工具失败追踪器：成功/人类消息清零，warn=4/block=8。
 * 仅统计真实工具失败；守卫自身拒绝与 caller abort 类取消（BUG-853）不计数。
 */
export class ToolFailureStreakTracker {
  private readonly streaks = new WeakMap<object, number>()

  constructor(
    private readonly warnAt: number = FAILURE_STREAK_WARN_AT,
    private readonly blockAt: number = FAILURE_STREAK_BLOCK_AT,
  ) {}

  /** 当前计数（无记录 = 0）。 */
  countOf(agent: object | undefined): number {
    if (agent === undefined) return 0
    return this.streaks.get(agent) ?? 0
  }

  /** 记录一次工具失败；guard 自身错误与 caller abort 原样返回当前状态、不递增。 */
  recordFailure(agent: object | undefined, error: unknown): ToolFailureStreakSnapshot {
    if (agent === undefined) return this.snapshotOf(0)
    if (isDeepResearchGuardError(error) || isAbortToolError(error)) return this.snapshotOf(this.countOf(agent))
    const next = this.countOf(agent) + 1
    this.streaks.set(agent, next)
    return this.snapshotOf(next)
  }

  /** 恢复连败计数至至少 minCount（取 max(current, minCount)，无条件不受 guard/abort 忽略规则影响，BUG-1109）。 */
  restoreAtLeast(agent: object | undefined, minCount: number): void {
    if (agent === undefined || !Number.isSafeInteger(minCount) || minCount <= 0) return
    const current = this.countOf(agent)
    if (minCount > current) this.streaks.set(agent, minCount)
  }

  /** 成功调用清零。 */
  recordSuccess(agent: object | undefined): void {
    this.reset(agent)
  }

  /** 人类消息/会话重置清零。 */
  reset(agent: object | undefined): void {
    if (agent !== undefined) this.streaks.delete(agent)
  }

  private snapshotOf(count: number): ToolFailureStreakSnapshot {
    const level = count >= this.blockAt ? 'block' : count >= this.warnAt ? 'warn' : 'none'
    return { count, level, blocked: count >= this.blockAt }
  }
}

const TEMPLATE_DIR_RE = /^content\/templates\//i
const REPO_SCAFFOLD_REL_RE = /^(?:docs|notes|tests|packages)\//i
const DRT_BUNDLE_RE = /(?:^|\/)drt_[\w.-]+\//i

function resolveRealThroughAncestors(absPath: string): string {
  const segments: string[] = []
  let cursor = resolve(absPath)
  while (true) {
    try {
      const stat = lstatSync(cursor)
      let baseReal: string
      if (stat.isSymbolicLink()) {
        try {
          baseReal = realpathSync(cursor)
        } catch {
          const parentReal = realpathSync(dirname(cursor))
          baseReal = resolve(parentReal, readlinkSync(cursor))
        }
      } else {
        baseReal = realpathSync(cursor)
      }
      return (segments.length === 0 ? baseReal : join(baseReal, ...segments)).replaceAll('\\', '/')
    } catch {
      const parent = dirname(cursor)
      if (parent === cursor) return absPath.replaceAll('\\', '/')
      segments.unshift(basename(cursor))
      cursor = parent
    }
  }
}

/** 家目录展开的唯一入口：优先进程 `HOME`/`USERPROFILE`（测试可隔离），否则 `os.homedir()`。
 *  语义与 DSH `fs-local` 的 `expandHomePrefix` 对齐：`~` → home，`~/x` → home/x；`~user` 不展开。 */
function guardHome(): string {
  const fromEnv = process.env.HOME ?? process.env.USERPROFILE
  const home = typeof fromEnv === 'string' && fromEnv.trim() !== '' ? fromEnv : homedir()
  return home.replaceAll('\\', '/').replace(/\/+$/, '')
}

/** BUG-879 / BUG-1014：POSIX isAbsolute 不认 Windows 盘符路径；guard 面必须同时识别两种根。 */
export const isAnyAbsolutePath = (value: string): boolean => isAbsolute(value) || /^[A-Za-z]:\//.test(value.replaceAll('\\', '/'))

/** `~/` 展开不得经过 `path.join`（它会词法折叠 `..`，重新制造 symlink/.. 绕过）。 */
export function expandGuardHome(raw: string): string {
  if (raw === '~') return guardHome()
  if (raw.startsWith('~/')) return `${guardHome()}/${raw.slice(2)}`
  return raw
}

/**
 * 逐段物理解析（`namei` 语义）：遇 symlink 先展开目标，再消费后续 `..`；不存在段按词法继续
 * （未来段重新进入已存在目录时仍会 lstat/展开）。**绝不先 `posix.normalize`**——那会在
 * `realpath` 之前把 `symlink/..` 词法抵消，正是 BUG-792 的根因。
 */
function resolvePhysicalAbsolute(rawAbs: string, depth = 0): string {
  const normalized = rawAbs.replaceAll('\\', '/')
  if (depth > 40) return posix.normalize(normalized)
  // BUG-879：旧实现硬编码 current='/' → Windows `C:/...` 被当成 `/C:/...` 去 lstat（永 ENOENT）。
  // 盘符根改从 root 起拼；`..` 不能交给 POSIX dirname(`C:/a`)（会得 `C:` 丢根）。
  const drive = /^([A-Za-z]):\//.exec(normalized)
  const root = drive === null ? '/' : `${drive[0].slice(0, 2)}/`
  const body = drive === null ? normalized.replace(/^\/+/, '') : normalized.slice(drive[0].length)
  const parentOf = (value: string): string => {
    if (value === root || value === '/') return value
    const cut = value.slice(0, value.lastIndexOf('/'))
    if (cut === '') return '/'
    return /^[A-Za-z]:$/.test(cut) ? `${cut}/` : cut
  }
  let current = root
  let symlinks = 0
  for (const seg of body.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') {
      current = parentOf(current)
      continue
    }
    const candidate = current.endsWith('/') ? `${current}${seg}` : `${current}/${seg}`
    let stat
    try { stat = lstatSync(candidate) } catch { current = candidate; continue }
    if (!stat.isSymbolicLink()) {
      current = candidate
      continue
    }
    symlinks += 1
    if (symlinks > 40) return posix.normalize(normalized)
    let target: string
    try {
      target = realpathSync(candidate)
    } catch {
      const link = readlinkSync(candidate)
      // BUG-1080：严禁调 path.resolve() 提前词法折叠悬垂相对 symlink 目标里的 `symlink/..`（复现 BUG-792 同类）。
      const parentDir = dirname(candidate).replaceAll('\\', '/')
      target = isAbsolute(link) || /^[A-Za-z]:[\\/]/.test(link)
        ? link
        : `${parentDir.endsWith('/') ? parentDir : `${parentDir}/`}${link}`
    }
    current = resolvePhysicalAbsolute(target, depth + 1)
  }
  return current
}

/** 组装绝对原始路径（保留 `..` 段给物理解析器；`path.resolve` 会提前折叠）。 */
function guardAbsoluteRaw(raw: string, cwd?: string): string | null {
  // BUG-879：先把 `\\` 归成 `/` 再展开 `~`（Windows `~\ws` 才能被认成 `~/ws`）；旧顺序会漏。
  const expanded = expandGuardHome(raw.trim().replaceAll('\\', '/'))
  if (expanded === '') return null
  if (isAnyAbsolutePath(expanded)) return expanded
  if (typeof cwd !== 'string' || cwd.trim() === '') return null
  const base = cwd.trim().replaceAll('\\', '/')
  const baseAbs = isAnyAbsolutePath(base) ? base : resolve(base).replaceAll('\\', '/')
  return `${baseAbs.replace(/\/+$/, '')}/${expanded}`
}

/**
 * 守卫路径归一：`~/` 展开 + 逐段物理解析（symlink 先解引用再消费 `..`）。返回：
 * - 绝对输入/escaping 相对路径 → 物理绝对路径；
 * - 相对输入且仍在 cwd 内 → 物理相对路径；无 cwd 时退回词法归一（无法解析 symlink）。
 */
export function normalizeGuardPath(raw: unknown, cwd?: string): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (trimmed === '') return null
  const expanded = expandGuardHome(trimmed.replaceAll('\\', '/'))
  const absoluteRaw = guardAbsoluteRaw(trimmed, cwd)
  if (absoluteRaw === null) {
    const collapsed = posix.normalize(expanded).replace(/^(?:\.\/)+/, '').replace(/\/+$/, '')
    if (collapsed === '' || collapsed === '.') return null
    return collapsed
  }
  const physicalAbs = resolvePhysicalAbsolute(absoluteRaw)
  if (isAnyAbsolutePath(expanded) || typeof cwd !== 'string' || cwd.trim() === '') return physicalAbs
  const cwdPhysical = resolvePhysicalAbsolute(isAnyAbsolutePath(cwd.trim()) ? cwd.trim().replaceAll('\\', '/') : resolve(cwd).replaceAll('\\', '/'))
  const rel = relative(cwdPhysical, physicalAbs).replaceAll('\\', '/')
  if (rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)) return rel
  return physicalAbs
}

function isRepoScaffoldPath(norm: string, cwd?: string, workspaceRoot?: string): boolean {
  const anchor = typeof workspaceRoot === 'string' && workspaceRoot.trim() !== '' ? workspaceRoot : cwd
  let rel = norm
  let abs = norm
  if (typeof cwd === 'string' && cwd.trim() !== '' && !isAnyAbsolutePath(norm)) {
    abs = posix.normalize(resolve(cwd, norm).replaceAll('\\', '/')).replace(/\/+$/, '')
  }
  if (typeof anchor === 'string' && anchor.trim() !== '' && isAnyAbsolutePath(abs)) {
    for (const base of [anchor, resolveRealThroughAncestors(anchor)]) {
      const anchorNorm = posix.normalize(resolve(base).replaceAll('\\', '/')).replace(/\/+$/, '')
      const computed = relative(anchorNorm, abs).replaceAll('\\', '/')
      if (computed !== '' && !computed.startsWith('..') && !isAnyAbsolutePath(computed)) {
        rel = computed
        break
      }
    }
  }
  if (DRT_BUNDLE_RE.test(rel)) return false
  if (TEMPLATE_DIR_RE.test(rel)) return true
  return REPO_SCAFFOLD_REL_RE.test(rel)
}

/** BUG-856：workflow 脚本是宿主 realm 可执行面，允许任意 script = 绕过所有写护栏的 VM 逃逸。
 *  只准原样运行随包固定配方（content/waves/*.js）；脚本与正本有任一字节差异即拒。
 *  比对只做换行归一 + 首尾 trim（模型 read 工具可能丢末尾换行），不改变代码语义。 */
export function validateWorkflowRecipeGuard(input: {
  readonly toolName: string
  readonly args: Record<string, unknown> | undefined
  readonly allowedScripts: readonly string[]
  readonly delegationDepth?: number | undefined
}): string | null {
  if (input.toolName !== 'workflow') return null
  // BUG-878：workflow 子代理会继承 research-wave 与 tool-workflow（vendor startChild 不传
  // agentPreset / maxDepth）。深度 2 起禁止再开 workflow，否则每层 8 个新预算可无限递归放大。
  if (typeof input.delegationDepth === 'number' && input.delegationDepth >= 2) {
    return '[guard:workflow-depth] workflow 只允许在 delegationDepth<=1 的 research-wave 顶层调用；子代理再递归 workflow 会被继承 research-wave + tool-workflow 无界放大，已拒绝。'
  }
  const script = input.args?.script
  if (typeof script !== 'string' || script.trim() === '') {
    return '[guard:workflow-recipe] workflow 调用必须携带 script（内容 = 随包固定配方 content/waves/lens-fanout.js 原文）；不接受缺省/改写脚本。'
  }
  const normalized = script.replaceAll('\r\n', '\n').trim()
  if (input.allowedScripts.some(allowed => allowed.replaceAll('\r\n', '\n').trim() === normalized)) return null
  return '[guard:workflow-recipe] workflow 只允许运行随包固定配方（content/waves/lens-fanout.js 原样）；任意自写脚本可经 vm realm 原型链取得 process/node:fs 并绕过全部写护栏，已拒绝。'
}

export function isCriticRole(input: {
  readonly preset?: string | null
}): boolean {
  // BUG-857：critic 身份只认 preset；loadedSkills / teamMemberName 是普通协作信号，
  // 不得当作提权凭据（否则任何会话先调一次 skill 或取个 critic 名字就能写 review 工件）。
  return input.preset === 'critic'
}

const DRT_SEGMENT_RE = /^drt_[\w.-]+$/i

/** 取 `drt_<slug>/` 之后的 bundle 相对路径。
 *  BUG-859：祖先目录里的 `drt_*` 不夺权；BUG-942：cwd 与目标共同前缀之后的**首个**
 *  `drt_*` 才是 bundle root，bundle 内嵌套的 `drt_notes/` 不得重置 owner/critic 作用域。
 *  cwd 位于 bundle 子目录（共同前缀之后没有 `drt_*`）时退回最末段，保持 BUG-776 行为。 */
function bundleRelativeOf(candidate: string, cwd?: string, workspaceRoot?: string): string | null {
  const normalized = candidate.replaceAll('\\', '/')
  const anchor = typeof workspaceRoot === 'string' && workspaceRoot.trim() !== '' ? workspaceRoot : undefined
  if (anchor !== undefined) {
    const baseCwd = typeof cwd === 'string' && cwd.trim() !== '' ? cwd.trim().replaceAll('\\', '/') : anchor.trim().replaceAll('\\', '/')
    const anchorAbs = posix.normalize(isAnyAbsolutePath(anchor.trim()) ? anchor.trim().replaceAll('\\', '/') : resolve(anchor).replaceAll('\\', '/')).replace(/\/+$/, '')
    const candidateAbs = posix.normalize(isAnyAbsolutePath(normalized) ? normalized : `${baseCwd.replace(/\/+$/, '')}/${normalized}`)
    const anchorParts = anchorAbs.split('/')
    const candidateParts = candidateAbs.split('/')
    let common = 0
    while (common < anchorParts.length && common < candidateParts.length && anchorParts[common] === candidateParts[common]) {
      common += 1
    }
    if (common === anchorParts.length) {
      for (let i = common; i < candidateParts.length - 1; i += 1) {
        if (DRT_SEGMENT_RE.test(candidateParts[i] ?? '')) return candidateParts.slice(i + 1).join('/')
      }
      return null
    }
  }
  if (typeof cwd === 'string' && cwd.trim() !== '') {
    const cwdAbs = posix.normalize(
      isAnyAbsolutePath(cwd.trim()) ? cwd.trim().replaceAll('\\', '/') : resolve(cwd).replaceAll('\\', '/'),
    ).replace(/\/+$/, '')
    const candidateAbs = posix.normalize(isAnyAbsolutePath(normalized) ? normalized : `${cwdAbs}/${normalized}`)
    const cwdParts = cwdAbs.split('/')
    const candidateParts = candidateAbs.split('/')
    let common = 0
    while (common < cwdParts.length && common < candidateParts.length && cwdParts[common] === candidateParts[common]) {
      common += 1
    }
    for (let i = common; i < candidateParts.length - 1; i += 1) {
      if (DRT_SEGMENT_RE.test(candidateParts[i] ?? '')) return candidateParts.slice(i + 1).join('/')
    }
  }
  const parts = normalized.split('/')
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    if (DRT_SEGMENT_RE.test(parts[i] ?? '')) return parts.slice(i + 1).join('/')
  }
  return null
}

const CRITIC_ALLOWED_BUNDLE_REL_RE = /^review\.md$/i
const READINESS_BUNDLE_REL_RE = /^review\/readiness\.json$/i
const OPS_ARTIFACT_BUNDLE_REL_RE = /^(?:delivered\.json|audit\.md|node-gate\.md|acceptance\.md|manifest\.json|protocol-audit\.md)$/i
const VERDICTS_BUNDLE_REL_RE = /^review\/verdicts(?:\/.*|[^/]*)\.json$/i
const FROZEN_FINAL_BUNDLE_REL_RE = /^final\/(?:v[1-9]\d*\.md|readable-v[1-9]\d*\.md|brief-v[1-9]\d*\.json)$/i
const PROTOCOL_BUNDLE_REL_RE = /^(?:protocol\.json|protocol\/v[1-9]\d*\.json)$/i
const CLAIMS_BUNDLE_REL_RE = /^review\/claims(?:-[^/]+)?\.json$/i
const EVIDENCE_CARD_BUNDLE_REL_RE = /^evidence\/([^/]+\.md)$/i
const LEADS_BUNDLE_REL_RE = /^leads\.md$/i
const FINDINGS_BUNDLE_REL_RE = /^findings\.md$/i
const IMMUTABLE_HTML_BUNDLE_REL_RE = /^final\/report-v[1-9]\d*\.html$/i
const DERIVED_VIEW_BUNDLE_REL_RE = /^final\/(?:readable\.md|[^/]+\.html)$/i
const COMPANION_HTML_REL_RE = /^(?:archive\/|_abandoned\/)?(drt_[\w.-]+)\/final\/(report-v([1-9]\d*)\.html)$/i
const LEAD_OWNED_DELIVERY_REL_RE = new RegExp(
  '^(?:run\\.md|question\\.md|protocol\\.json|delivered\\.json|topics\\.md|plan\\.md|plan/.+|findings\\.md|journal\\.md'
  + '|final\\.md|final/.+|review/claims(?:-[^/]+)?\\.json|review/verdicts(?:/.*|[^/]*)\\.json)$',
  'i',
)
const CRITIC_RESTRICTED_BARE_REL_RE = new RegExp(
  '^(?:run\\.md|question\\.md|protocol\\.json|protocol/.*|delivered\\.json|plan\\.md|plan/.*|findings\\.md'
  + '|leads\\.md|topics\\.md|review/claims\\.json|review/verdicts(?:/.*|[^/]*)\\.json|final\\.md|final/.*|evidence/.*)$',
  'i',
)

function resolvedGuardCandidates(norm: string, cwd?: string): readonly string[] {
  if (isAnyAbsolutePath(norm) || typeof cwd !== 'string' || cwd.trim() === '') return [norm]
  const lexicalAbs = posix.normalize(resolve(cwd, norm).replaceAll('\\', '/')).replace(/\/+$/, '')
  const physicalAbs = resolvePhysicalAbsolute(`${cwd.trim().replaceAll('\\', '/').replace(/\/+$/, '')}/${norm}`)
  return physicalAbs !== lexicalAbs ? [norm, lexicalAbs, physicalAbs] : [norm, lexicalAbs]
}

/**
 * 原始拼写候选（保留 `drt_` 段）：`normalizeGuardPath` 在 cwd 内返回物理相对拼写，可能把
 * `drt_demo -> data-v2` 这类目录 symlink 的 `drt_` 身份丢掉；守卫必须同时看原始词法/物理落点。
 */
function rawGuardCandidates(pathStr: string, cwd?: string): readonly string[] {
  const absoluteRaw = guardAbsoluteRaw(pathStr, cwd)
  if (absoluteRaw === null) return []
  const lexical = posix.normalize(absoluteRaw.replaceAll('\\', '/')).replace(/\/+$/, '')
  const physical = resolvePhysicalAbsolute(absoluteRaw)
  return physical === lexical ? [lexical] : [lexical, physical]
}

function bundleRelCandidatesOf(
  pathStr: string,
  cwd?: string,
  workspaceRoot?: string,
): readonly { readonly candidate: string; readonly rel: string }[] | null {
  const norm = normalizeGuardPath(pathStr, cwd)
  if (norm === null || isRepoScaffoldPath(norm, cwd, workspaceRoot)) return null
  const out: Array<{ readonly candidate: string; readonly rel: string }> = []
  for (const candidate of [...resolvedGuardCandidates(norm, cwd), ...rawGuardCandidates(pathStr, cwd)]) {
    const rel = bundleRelativeOf(candidate, cwd, workspaceRoot)
    if (rel !== null) out.push({ candidate, rel })
  }
  return out
}

function matchesBundleRelTarget(
  pattern: RegExp,
  pathStr: string,
  cwd?: string,
  workspaceRoot?: string,
): boolean {
  const hits = bundleRelCandidatesOf(pathStr, cwd, workspaceRoot)
  if (hits === null) return false
  if (hits.some(hit => pattern.test(hit.rel))) return true
  const norm = normalizeGuardPath(pathStr, cwd)
  // cwd 缺席时相对路径无处锚定——保留 fail-closed 形状兜底，避免守卫在缺 cwd 的调用面上放行裸写。
  if (cwd === undefined && norm !== null) return pattern.test(norm)
  return false
}

/**
 * 任何角色都不得用通用文件写工具（write/edit/apply_patch/multiedit/str_replace_editor）裸写
 * `drt_<slug>/review/readiness.json`（M1.1 路径 β）：该文件必须由 Critic 调用专属窄工具
 * `review_submit_readiness` 经 Host 计算 `final.md` 原始字节 SHA-256 后原子落盘。
 */
export function isReadinessDeclarationTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(READINESS_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写操作侧验收/审计回执件（delivered.json / audit.md / node-gate.md / acceptance.md / manifest.json / protocol-audit.md）。 */
export function isOpsArtifactTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(OPS_ARTIFACT_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写 `review/verdicts*.json`（须经 `review_record_verdicts` 无损汇录）。 */
export function isVerdictsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(VERDICTS_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写或覆写已冻结的 `final/vN.md` / `final/readable-vN.md` / `final/brief-vN.json`（须经 `bundle_freeze_delivery` 原子冻结）。 */
export function isFrozenFinalTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(FROZEN_FINAL_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写 `protocol.json` / `protocol/vN.json`（须经 `protocol_commit` 原子提交）。 */
export function isProtocolTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(PROTOCOL_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写 `review/claims.json`（须经 `claims_submit` 原子提交）。 */
export function isClaimsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(CLAIMS_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写 `evidence/<card>.md` 证据卡（须经 `evidence_write_card` 原子写入；豁免 `_failed.md` 等 `_` 前缀哨兵）。 */
export function isEvidenceCardTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  const hits = bundleRelCandidatesOf(pathStr, cwd, workspaceRoot)
  if (hits === null) return false
  for (const { rel } of hits) {
    const match = EVIDENCE_CARD_BUNDLE_REL_RE.exec(rel)
    if (match?.[1] !== undefined && isEvidenceCardName(match[1])) return true
  }
  const norm = normalizeGuardPath(pathStr, cwd)
  if (cwd === undefined && norm !== null) {
    const match = EVIDENCE_CARD_BUNDLE_REL_RE.exec(norm)
    return match?.[1] !== undefined && isEvidenceCardName(match[1])
  }
  return false
}

/** 任何角色均不得裸写 `leads.md`（须经 `leads_commit_index` 原子提交）。 */
export function isLeadsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(LEADS_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写 `findings.md`（须经 `findings_commit_index` 原子提交）。 */
export function isFindingsTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(FINDINGS_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

/** 任何角色均不得裸写不可变的 `final/report-vN.html`（须经 `render_report_html` 确定性导出）。 */
export function isImmutableHtmlTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  return matchesBundleRelTarget(IMMUTABLE_HTML_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)
}

function locateBundleAbsForTarget(pathStr: string, cwd?: string, workspaceRoot?: string): string | null {
  const hits = bundleRelCandidatesOf(pathStr, cwd, workspaceRoot)
  if (hits === null) return null
  for (const { candidate, rel } of hits) {
    const suffix = `/${rel}`
    if (candidate.endsWith(suffix) && isAnyAbsolutePath(candidate)) {
      return candidate.slice(0, candidate.length - suffix.length)
    }
    if (typeof cwd === 'string' && cwd.trim() !== '') {
      const abs = posix.normalize(resolve(cwd, candidate).replaceAll('\\', '/')).replace(/\/+$/, '')
      if (abs.endsWith(suffix)) return abs.slice(0, abs.length - suffix.length)
    }
  }
  return null
}

/**
 * 阻止在 Critic `readiness: PASS` 之前裸写派生视图（`final/readable.md` 或 `final/*.html`）。
 * `quick_factual` 豁免；`final/report-vN.html` 另由 `isImmutableHtmlTarget` 全程硬拦。
 */
export function validateDerivedViewWriteGuard(
  pathStr: string,
  cwd: string | undefined,
  workspaceRoot: string | undefined,
  io: GuardDiskIo,
): string | null {
  if (!matchesBundleRelTarget(DERIVED_VIEW_BUNDLE_REL_RE, pathStr, cwd, workspaceRoot)) return null
  if (isImmutableHtmlTarget(pathStr, cwd, workspaceRoot)) {
    return '[guard:frozen-final-immutable] 禁止用通用写工具裸写 final/report-vN.html；请改用 render_report_html 确定性导出。'
  }
  const bundleAbs = locateBundleAbsForTarget(pathStr, cwd, workspaceRoot)
  if (bundleAbs === null) {
    return '[guard:derived-view-before-pass] 无法确认目标 bundle 的 Critic PASS 状态，拒绝提前撰写读者版或 HTML 派生视图。'
  }
  const qPath = join(bundleAbs, 'question.md')
  const qText = io.existsSync(qPath) ? io.readTextSync(qPath) : null
  if (runTypeFromQuestionText(qText) === 'quick_factual') return null
  const reviewPath = join(bundleAbs, 'review.md')
  const reviewText = io.existsSync(reviewPath) ? (io.readTextSync(reviewPath) ?? '') : ''
  const readinessPath = join(bundleAbs, 'review', 'readiness.json')
  const hasReviewDir = io.existsSync(join(bundleAbs, 'review')) || io.existsSync(readinessPath)
  const declarationText = io.existsSync(readinessPath) ? io.readTextSync(readinessPath) : null
  const reading = readinessOfSources({ reviewText, declarationText, hasReviewDir })
  if (reading.pass === true) {
    if (reading.source === 'declaration' && declarationText !== null) {
      const parsed = parseReadinessDeclaration(declarationText)
      if (!parsed.ok) {
        return '[guard:derived-view-before-pass] review/readiness.json 无法解析，拒绝撰写 final/readable.md 或 final/*.html。'
      }
      if (!isV3PassBindingFresh(bundleAbs, parsed.value, io)) {
        return '[guard:derived-view-before-pass] review/readiness.json v3 PASS 声明已与当前 final.md 或 review/claims.json 失配，'
          + '禁止撰写 final/readable.md 或 final/*.html；请重新提交 Critic 审查 PASS。'
      }
    }
    return null
  }
  return '[guard:derived-view-before-pass] Critic 尚未提交 readiness: PASS，'
    + '禁止提前撰写 final/readable.md 或 final/*.html（消除前置派生漂移）。请先完成审查通过后再派生。'
}

/**
 * Critic / claim-verdict 在 run bundle 内实行白名单写护栏：
 * 只允许用通用写工具写 `review.md`（`review/readiness.json` 必须走 `review_submit_readiness` 窄工具），
 * 阻止修改 `question.md` / `protocol.json` / `delivered.json` / `plan*` / `findings.md` / `leads.md` /
 * `topics.md` / `review/claims.json` / `final*` / `evidence/*` 等上游生产工件与证据（BUG-569 / BUG-776 / M1.1）。
 */
export function isCriticRestrictedTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  const norm = normalizeGuardPath(pathStr, cwd)
  if (norm === null || isRepoScaffoldPath(norm, cwd, workspaceRoot)) return false
  let matchedBundle = false
  for (const candidate of [...resolvedGuardCandidates(norm, cwd), ...rawGuardCandidates(pathStr, cwd)]) {
    const rel = bundleRelativeOf(candidate, cwd, workspaceRoot)
    if (rel !== null) {
      matchedBundle = true
      if (!CRITIC_ALLOWED_BUNDLE_REL_RE.test(rel)) return true
    }
  }
  if (matchedBundle) return false
  return CRITIC_RESTRICTED_BARE_REL_RE.test(norm)
}

/**
 * 交付与审查关键工件的 owner 写护栏（BUG-855，对齐 content/manual.md §事实的 owner）：
 * - `review.md` 与 `review/readiness.json` 归属 critic（其中 `review/readiness.json` 进一步受 `READINESS_BARE_WRITE` 限窄工具）；
 * - `final.md`、`final/**`、`review/claims.json`、`review/verdicts*.json` 仅顶层 lead 可写；
 * worker/wave/team-descendant 等非 owner 写入一律拒绝，保住 `present-prereq` 判据输入可信度。
 */
export function artifactOwnerRestriction(
  pathStr: string,
  cwd: string | undefined,
  caller: { readonly isCritic: boolean; readonly isTopLevelLead: boolean },
  workspaceRoot?: string,
): { readonly owner: 'critic' | 'lead'; readonly rel: string } | null {
  const hits = bundleRelCandidatesOf(pathStr, cwd, workspaceRoot)
  if (hits === null) return null
  for (const { rel } of hits) {
    if (CRITIC_ALLOWED_BUNDLE_REL_RE.test(rel) || READINESS_BUNDLE_REL_RE.test(rel)) {
      if (!caller.isCritic) return { owner: 'critic', rel }
      continue
    }
    if (LEAD_OWNED_DELIVERY_REL_RE.test(rel)) {
      if (!caller.isTopLevelLead) return { owner: 'lead', rel }
    }
  }
  return null
}

const TEAM_LEAD_ONLY_TOOLS = new Set(['wait_agent'])
const TEAMMATE_FORBIDDEN_TOOLS = new Set(['ask_user_question', 'create_goal', 'present', 'wait_agent'])
/** 非研究角色执行器与方法编辑（不参与团队任务板协作；不硬编码研究角色预设名以守住 role-list-sync 单一事实源）。 */
const NON_TEAM_PRESETS = new Set(['research-worker', 'research-wave', 'method-editor'])

/**
 * 0.2.2 结构化校验 Team 编排与角色写边界（零硬编码 presets/ 角色名清单）：
 * - 非角色 worker（`research-worker` / `research-wave`）与 `method-editor`：无论根或子代理一律禁 `team_task_*` 与 `wait_agent`；
 * - Lead 协作树下的角色子代理（`isSubagent === true` 且不在 `NON_TEAM_PRESETS`）：允许 `team_task_*` 与 `send_message`，
 *   单调阻断 `ask_user_question` / `create_goal` / `present` / `wait_agent`；
 * - 独立非 Lead 根会话（`!isSubagent` 且 `preset !== 'lead'`）：禁止 `wait_agent` 与 `team_task_*`。
 */
export function validateTeamToolGuard(input: {
  readonly toolName: string
  readonly preset?: string | null
  readonly isSubagent?: boolean
}): string | null {
  const preset = typeof input.preset === 'string' ? input.preset.trim() : ''
  const isTaskOrWait = TEAM_LEAD_ONLY_TOOLS.has(input.toolName) || input.toolName.startsWith('team_task_')
  if (NON_TEAM_PRESETS.has(preset) && isTaskOrWait) {
    return `[guard:team-channel] 角色 ${preset} 不参与 Team 任务板/等待通道，禁止调用 ${input.toolName}。`
  }
  if (input.isSubagent === true) {
    if (TEAMMATE_FORBIDDEN_TOOLS.has(input.toolName)) {
      return `[guard:teammate-boundary] Teammate 禁止调用 ${input.toolName}（人机问答、目标管理、交付与等待编排仅归 Lead）。`
    }
    return null
  }
  if (preset !== '' && preset !== 'lead' && isTaskOrWait) {
    return `[guard:team-channel] 角色 ${preset} 不是 Team Lead，禁止调用组队/任务板工具 ${input.toolName}。`
  }
  return null
}

/** 带 `sandbox_permissions` 升级字段的工具体（vendor 只在 confining 后端下广告该字段）。 */
const SANDBOX_ESCALATION_TOOLS = new Set([...WRITE_TOOLS, 'bash', 'pwsh', 'run_code'])

/** 提取 `apply_patch` patch 文本中声明的全部目标文件路径（复用 `lib/events/patch-targets.ts` 单一正本，keyless 纯函数）。 */
export function extractApplyPatchTargets(patchText: unknown): string[] {
  return extractApplyPatchPaths(patchText)
}

/**
 * 沙箱升级守卫（BUG-505）：研究角色的一切产物都住在 run 工作区内（D17），把文件围栏放宽到
 * 宿主全权（尤其 `danger-full-access` + `approval: never`）没有合法用途——它不是"少问几次"，
 * 而是把整个宿主文件系统交给模型。工作区内本来就能写；写到工作区外被拒 = 如实报告的事实，
 * 不是要升级的许可。因此任何携带 `sandbox_permissions` 的调用一律单调阻断。
 *
 * @param toolName - 被调用的工具名（只审带升级字段的写/执行工具）。
 * @param args - 工具实参。
 * @returns 阻断原因；不构成升级时 null。
 */
export function validateSandboxEscalationGuard(toolName: string, args: Record<string, unknown> | undefined): string | null {
  if (!SANDBOX_ESCALATION_TOOLS.has(toolName)) return null
  const requested = args?.sandbox_permissions
  if (requested === undefined || requested === null) return null
  return '[guard:no-sandbox-escalation] 研究角色的全部产物都写在 run 工作区内（D17），不存在需要放宽文件围栏的动作；'
    + '不要请求沙箱升级（sandbox_permissions），尤其不得使用 danger-full-access。'
    + '请把目标路径改到工作区内；确实被沙箱拒绝时，如实记录并报告给派发者，不要升级权限。'
}

/** Method Editor 禁止直接写入任何 `drt_<slug>/` 研究 bundle 路径（BUG-776：结合 cwd 解析相对路径）。 */
export function isMethodEditorRestrictedTarget(pathStr: string, cwd?: string, workspaceRoot?: string): boolean {
  const norm = normalizeGuardPath(pathStr, cwd)
  if (norm === null || isRepoScaffoldPath(norm, cwd, workspaceRoot)) return false
  const candidates = [...resolvedGuardCandidates(norm, cwd), ...rawGuardCandidates(pathStr, cwd)]
  if (typeof workspaceRoot === 'string' && workspaceRoot.trim() !== '') {
    return candidates.some(candidate => bundleRelativeOf(candidate, cwd, workspaceRoot) !== null)
  }
  return candidates.some(candidate => DRT_BUNDLE_RE.test(candidate))
}

/** 检查目录在盘上是否真实存在（遵循符号链接）。 */
export function isExistingDirectory(dirPath: string): boolean {
  try {
    return statSync(dirPath).isDirectory()
  } catch {
    return false
  }
}

/**
 * 判别写入目标是否指向工作区根目录下的受控配置文件（如 `method-library.md` / `research-defaults.json`）。
 * 解析相对路径时优先按工具实际 `workingDir`（受 `working_directory cd` 影响）落到真实路径，
 * 若 `workingDir` 目录已被删除且 `workspaceRoot` 存在则与 0.3.0 `ensure()` 对齐回退到 `workspaceRoot`（BUG-827）；
 * 再严格对照不可变工作区根 `workspaceRoot`（`session.header.cwd`）判定，防止 `cd drt_demo` 后
 * 用 `../<file>` 或绝对路径/symlink 绕过，也防止把 `drt_demo/<file>` 误判成工作区根（BUG-775）。
 */
export function isWorkspaceConfigTarget(
  pathStr: string,
  fileName: string,
  workspaceRoot?: string,
  workingDir: string | undefined = workspaceRoot,
): boolean {
  const expected = fileName.toLowerCase()
  const resolveBase = typeof workingDir === 'string' && workingDir.trim() !== '' ? workingDir : workspaceRoot
  const effectiveBase = (
    typeof workspaceRoot === 'string' && workspaceRoot.trim() !== ''
    && typeof workingDir === 'string' && workingDir.trim() !== ''
    && workingDir !== workspaceRoot
    && isExistingDirectory(workspaceRoot)
    && !isExistingDirectory(workingDir)
  )
    ? workspaceRoot
    : resolveBase
  const norm = normalizeGuardPath(pathStr, effectiveBase)
  if (norm === null || isRepoScaffoldPath(norm, workspaceRoot ?? effectiveBase)) return false
  if (typeof workspaceRoot !== 'string' || workspaceRoot.trim() === '') {
    return !isAnyAbsolutePath(norm) && norm.toLowerCase() === expected
  }
  const absoluteRaw = guardAbsoluteRaw(pathStr, effectiveBase ?? workspaceRoot)
  if (absoluteRaw === null) return false
  const targetAbs = resolvePhysicalAbsolute(absoluteRaw)
  const targetLexical = posix.normalize(absoluteRaw.replaceAll('\\', '/')).replace(/\/+$/, '')
  const lexicalBase = posix.normalize(resolve(workspaceRoot).replaceAll('\\', '/')).replace(/\/+$/, '')
  const physicalBase = resolvePhysicalAbsolute(workspaceRoot)
  for (const base of [lexicalBase, physicalBase]) {
    for (const target of [targetLexical, targetAbs]) {
      const computed = relative(base, target).replaceAll('\\', '/')
      if (computed !== '' && !computed.startsWith('..') && !isAnyAbsolutePath(computed) && computed.toLowerCase() === expected) return true
    }
  }
  return false
}

/** 判别写入目标是否指向工作区根目录下的 `method-library.md`（Goal A / D6）。 */
export function isWorkspaceMethodLibraryTarget(
  pathStr: string,
  workspaceRoot?: string,
  workingDir: string | undefined = workspaceRoot,
): boolean {
  return isWorkspaceConfigTarget(pathStr, 'method-library.md', workspaceRoot, workingDir)
}

/** 判别写入目标是否指向工作区根目录下的 `research-defaults.json`（BUG-775）。 */
export function isWorkspaceDefaultsTarget(
  pathStr: string,
  workspaceRoot?: string,
  workingDir: string | undefined = workspaceRoot,
): boolean {
  return isWorkspaceConfigTarget(pathStr, 'research-defaults.json', workspaceRoot, workingDir)
}

/**
 * 把 present 的原始路径按**会话 cwd**解析成工作区根相对路径（或绝对路径）。
 * BUG-858：`tool-present` 用 `workingDirectory.ensure()` 的会话 cwd 解析相对路径；守卫不能拿
 * `session.header.cwd`（工作区根）当解析 base——`cd drt_x/final` 后 `v1.md` 会解析成根下 `v1.md`，
 * 既不匹配 drt_ 的 final 族也不触发核对。workspaceRoot 缺省 = cwd（旧调用语义不变）。
 */
function presentPathForRoot(raw: string, cwd?: string, workspaceRoot?: string): string | null {
  const norm = normalizeGuardPath(raw, cwd)
  if (norm === null) return null
  if (isAnyAbsolutePath(norm) || typeof cwd !== 'string' || cwd.trim() === '') return norm
  const root = workspaceRoot ?? cwd
  if (typeof root !== 'string' || root.trim() === '') return norm
  const cwdAbs = isAnyAbsolutePath(cwd) ? cwd : resolve(cwd)
  const cwdPhysical = resolvePhysicalAbsolute(cwdAbs.replaceAll('\\', '/')).replace(/\/+$/, '')
  const abs = `${cwdPhysical}/${norm}`
  const rootPhysical = resolvePhysicalAbsolute(root.trim().replaceAll('\\', '/'))
  const rel = relative(rootPhysical, abs).replaceAll('\\', '/')
  if (rel !== '' && !rel.startsWith('..') && !isAnyAbsolutePath(rel)) return rel
  return abs
}

function extractPresentPaths(
  args: Record<string, unknown> | undefined,
  cwd?: string,
  workspaceRoot?: string,
): string[] {
  const out: string[] = []
  for (const raw of extractRawPresentPaths(args)) {
    const p = presentPathForRoot(raw, cwd, workspaceRoot)
    if (p !== null) out.push(p)
  }
  return out
}

function basenameOf(pathStr: string): string {
  const idx = pathStr.lastIndexOf('/')
  return idx === -1 ? pathStr : pathStr.slice(idx + 1)
}

function validateSingleBundlePresent(input: {
  readonly bundleAbs: string
  readonly finalVersions: number[]
  readonly readerVersions: number[]
  readonly firstPresent: string | null
  readonly io: GuardDiskIo
}): string | null {
  if (!input.io.existsSync(input.bundleAbs)) {
    return `[guard:present-prereq] 无法定位在盘的 drt_<slug> bundle 目录（${input.bundleAbs}）；请确认交付副本路径处于当前研究工作区 bundle 内。`
  }

  const versionNumber = Math.max(...input.finalVersions)
  const qPath = join(input.bundleAbs, 'question.md')
  const qText = input.io.existsSync(qPath) ? input.io.readTextSync(qPath) : null
  const isQuick = runTypeFromQuestionText(qText) === 'quick_factual'
  const missing: string[] = []

  const finalCopyPath = join(input.bundleAbs, 'final', `v${versionNumber}.md`)
  let finalCopyText: string | null = null
  if (!input.io.existsSync(finalCopyPath)) {
    missing.push(`final/v${versionNumber}.md 不在盘`)
  } else {
    finalCopyText = input.io.readTextSync(finalCopyPath)
    if (finalCopyText === null || finalCopyText.trim() === '') {
      missing.push(`final/v${versionNumber}.md 为空或不可读`)
    }
  }

  const finalCopySha256 = (): string | null => {
    if (typeof input.io.sha256Sync === 'function') return input.io.sha256Sync(finalCopyPath)
    if (finalCopyText === null) return null
    return createHash('sha256').update(Buffer.from(finalCopyText, 'utf8')).digest('hex')
  }

  if (!isQuick) {
    if (!input.readerVersions.includes(versionNumber)) {
      missing.push(`present 参数缺读者版 final/readable-v${versionNumber}.md（须置首位）`)
    }
    if (input.readerVersions.includes(versionNumber) && input.firstPresent !== `readable-v${versionNumber}.md`) {
      missing.push(`present 参数须把读者版 final/readable-v${versionNumber}.md 置首位（读者版第一、审计源第二）`)
    }
    const readerCopyPath = join(input.bundleAbs, 'final', `readable-v${versionNumber}.md`)
    if (!input.io.existsSync(readerCopyPath)) {
      missing.push(`final/readable-v${versionNumber}.md 不在盘`)
    } else {
      const readerText = input.io.readTextSync(readerCopyPath)
      if (readerText === null || readerText.trim() === '') {
        missing.push(`final/readable-v${versionNumber}.md 为空或不可读`)
      }
    }
  }

  const prereq = evaluateDeliveryPrereqs({
    bundleAbs: input.bundleAbs,
    targetVersion: versionNumber,
    targetLabel: `final/v${versionNumber}.md`,
    qText,
    resolveTargetSha256: finalCopySha256,
    io: input.io,
  })
  for (const problem of prereq.problems) {
    missing.push(problem.code === 'claim_verdicts_unmet'
      ? `claim-verdict 覆盖未通过（verdict-audit）：${problem.detail}`
      : problem.detail)
  }

  if (missing.length === 0) return null
  return `[guard:present-prereq] 交付前置未满足，拒绝 present：${missing.join('；')}。请逐项补齐后再调 present。`
}

function resolveFinalWithinCwd(
  pathStr: string,
  cwd: string | undefined,
): { readonly normFinal: string; readonly baseDir: string } | null {
  if (typeof cwd !== 'string' || cwd.trim() === '') return null
  const direct = finalPathOfWithin(pathStr, cwd)
  if (direct !== null) return { normFinal: direct, baseDir: cwd }
  const trimmed = cwd.trim().replaceAll('\\', '/')
  const baseAbs = isAnyAbsolutePath(trimmed) ? trimmed : resolve(trimmed).replaceAll('\\', '/')
  const physicalCwd = resolvePhysicalAbsolute(baseAbs)
  const physical = finalPathOfWithin(pathStr, physicalCwd)
  return physical !== null ? { normFinal: physical, baseDir: physicalCwd } : null
}

/**
 * `present` 工具的同步单调前置守卫：
 * 凡声明对象指向研究终稿 / `drt_*` bundle，逐个核验涉及的每个 bundle：
 *   ① 不得直接 present 工作稿 `final.md`；必须 present `final/vN.md`（非 quick_factual 须带 `final/readable-vN.md`）；
 *   ② 对应副本真实在盘；
 *   ③ 非 quick_factual 须 `review/readiness.json` + `review.md` 终局均为 PASS（若 `review/claims.json` 在盘则 `finalRef` 须对齐）；
 *   ④ `question.md §Decisions` 须已有 HITL2 拍板记录行。
 */
function extractRawPresentPaths(args: Record<string, unknown> | undefined): string[] {
  const out: string[] = []
  if (args === undefined) return out
  const push = (v: unknown) => {
    if (typeof v === 'string' && v.trim() !== '') out.push(v.trim())
  }
  if (Array.isArray(args.files)) {
    for (const item of args.files) {
      if (typeof item === 'string') push(item)
      else if (item !== null && typeof item === 'object') {
        const rec = item as Record<string, unknown>
        push(rec.path ?? rec.file ?? rec.file_path ?? rec.filePath)
      }
    }
  }
  push(args.path ?? args.file ?? args.file_path ?? args.filePath)
  return out
}

/**
 * 把原始 present 路径按词法（不提前解引用目录 symlink）折成工作区根相对路径。
 * 用于保留 `drt_demo/final -> /ws/data-v2` 这类目录 symlink 的词法身份（BUG-998）。
 */
function lexicalPresentPathForRoot(raw: string, cwd?: string, workspaceRoot?: string): string | null {
  const absoluteRaw = guardAbsoluteRaw(raw, cwd)
  if (absoluteRaw === null) return null
  const lexical = posix.normalize(absoluteRaw.replaceAll('\\', '/')).replace(/\/+$/, '')
  const root = workspaceRoot ?? cwd
  if (typeof root !== 'string' || root.trim() === '') return lexical
  const rootNorm = posix.normalize(
    isAnyAbsolutePath(root.trim()) ? root.trim().replaceAll('\\', '/') : resolve(root).replaceAll('\\', '/'),
  ).replace(/\/+$/, '')
  const fold = (v: string): string => (/^[A-Za-z]:\//.test(v) ? v.toLowerCase() : v)
  if (fold(lexical).startsWith(`${fold(rootNorm)}/`)) {
    return lexical.slice(rootNorm.length + 1)
  }
  return lexical
}

export function validatePresentGuard(input: {
  readonly args: Record<string, unknown> | undefined
  /** 会话当前工作目录（`workingDirectory.ensure()` 的语义）；相对 present 路径按它解析。 */
  readonly cwd?: string
  /** 不可变工作区根（`session.header.cwd`）；预算 bundle 归属。缺省 = cwd（旧调用语义）。 */
  readonly workspaceRoot?: string
  readonly io: GuardDiskIo
}): string | null {
  const root = input.workspaceRoot ?? input.cwd
  const physicalPaths = extractPresentPaths(input.args, input.cwd, root)
  const lexicalPaths = extractRawPresentPaths(input.args)
    .map(raw => lexicalPresentPathForRoot(raw, input.cwd, root))
    .filter((p): p is string => p !== null)
  const paths = [...new Set([...lexicalPaths, ...physicalPaths])]
  if (paths.length === 0) return null

  const targets = paths.filter(
    p => resolveFinalWithinCwd(p, root) !== null || /(?:^|\/)(?:drt_[\w.-]+\/|final\.md$|final\/)/i.test(p),
  )
  if (targets.length === 0) return null

  // BUG-998 / BUG-1168：词法路径命中 drt_*/final 族但物理路径逃逸或指向不同文件（含同 bundle symlink）时直接 fail-closed。
  for (const lex of lexicalPaths) {
    const lexResolved = resolveFinalWithinCwd(lex, root)
    if (lexResolved === null) continue
    const phys = presentPathForRoot(lex, root, root)
    if (phys !== null && phys !== lexResolved.normFinal) {
      return '[guard:present-prereq] 交付副本路径含指向别处/他文件的 symlink，拒绝 present。'
    }
  }

  if (targets.some(p => /(?:^|\/)final\.md$/i.test(p))) {
    return '[guard:present-prereq] 禁止直接 present 工作稿 final.md；请先完成 Critic 审查 PASS 与 HITL2 拍板，将终稿忠实复制为 final/vN.md 与 final/readable-vN.md 后一并 present（读者版第一）。'
  }

  // 可选伴随 HTML（仅限 final/report-vN.html）：不改 FINAL_FAMILY_RELATIVE 以免劫持 V6.1 HTML 预览，
  // 校验在盘、无 symlink 逃逸、同 bundle、版本号与本次 final/vN.md 一致，且不得单独 present 或抢占首位。
  const htmlCompanions: Array<{ readonly bundleAbs: string; readonly rel: string; readonly base: string; readonly version: number }> = []
  const nonHtmlTargets: string[] = []
  for (const p of targets) {
    const htmlMatch = COMPANION_HTML_REL_RE.exec(p)
    if (htmlMatch === null) {
      nonHtmlTargets.push(p)
      continue
    }
    if (typeof root !== 'string' || root.trim() === '') {
      return '[guard:present-prereq] HTML 伴随交付件必须在当前研究工作区内且属于 drt_<slug>/final/。'
    }
    const phys = presentPathForRoot(p, root, root)
    if (phys === null || phys !== p) {
      return '[guard:present-prereq] HTML 伴随交付件含指向别处/他文件的 symlink 或越界路径，拒绝 present。'
    }
    const baseDirNorm = root.replaceAll('\\', '/').replace(/\/+$/, '')
    const bundleRel = p.slice(0, p.lastIndexOf('/final/'))
    const bundleAbs = /^[A-Za-z]:[\\/]/.test(baseDirNorm)
      ? `${baseDirNorm}/${bundleRel}`
      : resolve(baseDirNorm, bundleRel).replaceAll('\\', '/')
    const fileAbs = /^[A-Za-z]:[\\/]/.test(baseDirNorm)
      ? `${baseDirNorm}/${p}`
      : resolve(baseDirNorm, p).replaceAll('\\', '/')
    if (!input.io.existsSync(fileAbs)) {
      return `[guard:present-prereq] HTML 伴随交付件不在盘：${p}`
    }
    htmlCompanions.push({ bundleAbs, rel: p, base: basenameOf(p).toLowerCase(), version: Number(htmlMatch[3]) })
  }
  const firstRawTarget = lexicalPaths.find(p => targets.includes(p)) ?? targets[0] ?? ''
  const htmlFirst = COMPANION_HTML_REL_RE.test(firstRawTarget)

  const byBundle = new Map<string, { finalVersions: number[]; readerVersions: number[]; firstPresent: string | null }>()
  for (const p of nonHtmlTargets) {
    const resolved = resolveFinalWithinCwd(p, root)
    // 交付副本必须落在当前工作区内的 drt_<slug>/final 族；绝对外部/../symlink 逃逸一律拒收。
    if (resolved === null) {
      return '[guard:present-prereq] 交付副本必须在当前研究工作区内且属于 drt_<slug>/final 族（绝对外部路径、../ 与 symlink 逃逸均不接受）。'
    }
    const canonicalRel = bundleDirOf(resolved.normFinal)
    if (canonicalRel === null) {
      return '[guard:present-prereq] 交付副本必须在当前研究工作区内且属于 drt_<slug>/final 族。'
    }
    const bundleAbs = /^[A-Za-z]:[\\/]/.test(resolved.baseDir)
      ? `${resolved.baseDir.replaceAll('\\', '/').replace(/\/+$/, '')}/${canonicalRel.replace(/^\/+|\/+$/g, '')}`
      : resolve(resolved.baseDir, canonicalRel).replaceAll('\\', '/')
    const key = bundleAbs
    let entry = byBundle.get(key)
    if (entry === undefined) {
      entry = { finalVersions: [], readerVersions: [], firstPresent: null }
      byBundle.set(key, entry)
    }
    const base = basenameOf(p).toLowerCase()
    if (entry.firstPresent === null) entry.firstPresent = base
    if (!/(?:^|\/)final\/[^/]+$/i.test(p)) continue
    const fv = finalVersionOf(base)
    if (fv !== null) entry.finalVersions.push(fv)
    const rv = readableVersionOf(base)
    if (rv !== null) entry.readerVersions.push(rv)
  }

  if (htmlCompanions.length > 0) {
    if (byBundle.size === 0) {
      return '[guard:present-prereq] 不可单独 present HTML 伴随交付件；请与 final/readable-vN.md 及 final/vN.md 一并提交（读者版首位）。'
    }
    for (const comp of htmlCompanions) {
      const entry = byBundle.get(comp.bundleAbs)
      if (entry === undefined) {
        return `[guard:present-prereq] HTML 伴随交付件 ${comp.rel} 未匹配同 bundle 的 final/vN.md。`
      }
      if (!entry.finalVersions.includes(comp.version)) {
        return `[guard:present-prereq] HTML 伴随交付件 ${comp.rel} 的版本号 v${comp.version} 未与本次 present 的 final/vN.md 版本一致。`
      }
    }
    if (htmlFirst) {
      return '[guard:present-prereq] present 参数须将读者版 final/readable-vN.md 置首位，HTML 伴随交付件放其后。'
    }
  }

  for (const [bundleAbs, entry] of byBundle.entries()) {
    if (entry.finalVersions.length === 0) {
      return '[guard:present-prereq] 研究交付 present 必须包含不可变副本 final/vN.md（如 drt_<slug>/final/v1.md）。'
    }
    const err = validateSingleBundlePresent({
      bundleAbs,
      finalVersions: entry.finalVersions,
      readerVersions: entry.readerVersions,
      firstPresent: entry.firstPresent,
      io: input.io,
    })
    if (err !== null) return err
  }
  return null
}

interface AskGuardBundleLocation {
  readonly bundleAbs: string | null
  readonly ambiguous: boolean
  readonly candidates: readonly string[]
  readonly scanError: boolean
}

function isAskGuardBundleDir(bundleAbs: string, io: GuardDiskIo): boolean {
  return io.existsSync(join(bundleAbs, 'question.md')) || io.existsSync(join(bundleAbs, 'run.md'))
}

function normalizeAskGuardDir(dir: string): string {
  return dir.trim().replaceAll('\\', '/').replace(/\/+$/, '')
}

function isPathWithinAskBundle(pathNorm: string, bundleNorm: string): boolean {
  if (pathNorm === bundleNorm) return true
  const prefix = bundleNorm.endsWith('/') ? bundleNorm : `${bundleNorm}/`
  return pathNorm.startsWith(prefix)
}

function locateBundleForAskGuard(
  cwd: string | undefined,
  workspaceRoot: string | undefined,
  sessionBundleSlug: string | undefined,
  io: GuardDiskIo,
): AskGuardBundleLocation {
  const cwdTrim = typeof cwd === 'string' && cwd.trim() !== '' ? normalizeAskGuardDir(cwd) : null
  const workspaceTrim = typeof workspaceRoot === 'string' && workspaceRoot.trim() !== ''
    ? normalizeAskGuardDir(workspaceRoot)
    : null
  const base = workspaceTrim ?? cwdTrim
  const none: AskGuardBundleLocation = { bundleAbs: null, ambiguous: false, candidates: [], scanError: false }
  if (base === null) return none
  if (typeof io.listDrtBundlesSync !== 'function') {
    // 兼容不提供目录枚举的调用方：至少只接受带真实 manifest 的 cwd bundle，不再凭 basename 猜。
    if (
      cwdTrim !== null
      && DRT_SEGMENT_RE.test(basename(cwdTrim))
      && isAskGuardBundleDir(cwdTrim, io)
    ) return { bundleAbs: cwdTrim, ambiguous: false, candidates: [cwdTrim], scanError: false }
    return none
  }
  const listed = io.listDrtBundlesSync(base)
  if (listed === null) return { bundleAbs: null, ambiguous: false, candidates: [], scanError: true }
  const candidates = [...new Set(listed)]
    .filter(name => DRT_SEGMENT_RE.test(name))
    .map(name => join(base, name))
    .filter(bundleAbs => isAskGuardBundleDir(bundleAbs, io))
  // workspaceRoot 本身也可能是 bundle（cwd 已切进 bundle 子目录）。
  if (
    DRT_SEGMENT_RE.test(basename(base))
    && isAskGuardBundleDir(base, io)
    && !candidates.includes(base)
  ) candidates.unshift(base)

  if (sessionBundleSlug !== undefined && /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(sessionBundleSlug)) {
    const boundName = `drt_${sessionBundleSlug}`.toLowerCase()
    const bound = candidates.find(candidate => basename(candidate).toLowerCase() === boundName)
    if (bound !== undefined) return { bundleAbs: bound, ambiguous: false, candidates, scanError: false }
  }
  if (cwdTrim !== null) {
    const cwdNorm = normalizeAskGuardDir(cwdTrim)
    const containing = [...candidates]
      .filter(candidate => isPathWithinAskBundle(cwdNorm, normalizeAskGuardDir(candidate)))
      .sort((a, b) => b.length - a.length)[0]
    if (containing !== undefined) return { bundleAbs: containing, ambiguous: false, candidates, scanError: false }
  }
  if (candidates.length === 1 && candidates[0] !== undefined) {
    return { bundleAbs: candidates[0], ambiguous: false, candidates, scanError: false }
  }
  return { bundleAbs: null, ambiguous: candidates.length > 1, candidates, scanError: false }
}

function isV3PassBindingFresh(
  bundleAbs: string,
  declaration: ReadinessDeclaration,
  io: GuardDiskIo,
): boolean {
  if (declaration.version !== 3 || declaration.readiness !== 'PASS') return true
  const finalPath = join(bundleAbs, 'final.md')
  let actualFinalSha256: string | null = null
  if (typeof io.sha256Sync === 'function') {
    actualFinalSha256 = io.sha256Sync(finalPath)
  } else if (io.existsSync(finalPath)) {
    const finalText = io.readTextSync(finalPath)
    actualFinalSha256 = finalText === null ? null : createHash('sha256').update(finalText, 'utf8').digest('hex')
  }
  const binding = verifyReadinessFinalBinding({
    declaration,
    actualFinalSha256,
    targetLabel: 'final.md',
  })
  if (!binding.ok) return false
  const claimsPath = join(bundleAbs, 'review', 'claims.json')
  if (io.existsSync(claimsPath)) {
    const claimsText = io.readTextSync(claimsPath)
    const claimsParsed = claimsText === null ? null : parseClaims(claimsText)
    if (claimsParsed?.value?.finalRef !== undefined && declaration.finalRef !== claimsParsed.value.finalRef) {
      return false
    }
  }
  return true
}

/**
 * HITL2 的审查工件判据：review.md 必须非空；若 readiness 声明在场必须可解析且与 review.md
 * 同判；readiness 缺席时只认带终局判定行的非空 review.md（review/ 目录在不在场都一样）。
 * 空文件/无效 JSON 不再算数。
 */
function hasAskGuardReviewArtifact(bundleAbs: string, io: GuardDiskIo): boolean {
  const reviewPath = join(bundleAbs, 'review.md')
  if (!io.existsSync(reviewPath)) return false
  const reviewText = io.readTextSync(reviewPath)
  if (reviewText === null || reviewText.trim() === '') return false
  const readinessPath = join(bundleAbs, 'review', 'readiness.json')
  if (io.existsSync(readinessPath)) {
    const declarationText = io.readTextSync(readinessPath)
    if (declarationText === null) return false
    const actualReviewSha256 = typeof io.sha256Sync === 'function'
      ? io.sha256Sync(reviewPath)
      : createHash('sha256').update(reviewText, 'utf8').digest('hex')
    if (readinessOfSources({
      reviewText,
      declarationText,
      hasReviewDir: true,
      actualReviewSha256,
    }).source !== 'declaration') return false
    const parsed = parseReadinessDeclaration(declarationText)
    if (!parsed.ok) return false
    // v3 PASS 声明须绑定当前工作稿 final.md 的原始字节 SHA-256（旧 v1 PASS 不得解锁 v2 HITL2）；
    // FAIL 升级与历史 v2 声明放行，不阻断合法超界升级路径。
    return isV3PassBindingFresh(bundleAbs, parsed.value, io)
  }
  return verdictAnalysisOf(reviewText).value !== null
}

/**
 * `ask_user_question` 四条零误伤运行期硬守卫（M1.2a）：
 *   1. 拒绝废弃/错误参数 `wait` / `wait_seconds`（真实参数名 = `timeout`）；
 *   2. `hitl2_delivery` 必须显式传 `timeout: -1`；
 *   3. `hitl1_plan` 与 `hitl2_delivery` 必须带对应结构化 `question.id`（防 MCP HitlResolver 误降级）；
 *   4. 能定位到目标 bundle 且非 `quick_factual` 时，须有非空且可核验的 review.md（有
 *      review/readiness.json 时须可解析且与 review.md 同判；旧场无 readiness 时须有终局判定行），
 *      否则禁止发 HITL2。定位顺序 = 当前会话最近一次成功写命中绑定的 bundle → cwd 所在/自身
 *      bundle → 唯一 bundle；多 bundle 且无法绑定当前会话时 **fail-closed**（先写入目标 bundle
 *      建立可信绑定）。全部候选 quick_factual 时豁免；目录枚举不可读或含越界 symlink 时 fail-closed。
 *
 * 显式不拦截：`readiness: FAIL` 合法升级（3 轮超界 / `unverifiable`）、`quick_factual`、
 * 200 字卡面限制、`clarification` / `hitl1_intake` 问数。
 */
export function validateAskUserGuard(input: {
  readonly args: Record<string, unknown> | undefined
  readonly cwd?: string
  readonly workspaceRoot?: string
  /** 会话 journal 的最近写绑定 slug（由 guards 入口从 session 事件折算）；用于多 bundle 定位。 */
  readonly sessionBundleSlug?: string
  readonly io: GuardDiskIo
}): string | null {
  const args = input.args
  if (args === undefined) return null

  if (
    (Object.hasOwn(args, 'wait') && args.wait !== undefined)
    || (Object.hasOwn(args, 'wait_seconds') && args.wait_seconds !== undefined)
  ) {
    return '[guard:ask-user] ask_user_question 不存在 wait / wait_seconds 参数（真实参数名为 timeout）；HITL1 省略 timeout，HITL2 显式传 timeout: -1。'
  }

  const cardKind = classifyHitlCard(args)
  const questionIds = new Set<string>()
  if (Array.isArray(args.questions)) {
    for (const item of args.questions) {
      const rec = asRecord(item)
      if (typeof rec?.id === 'string' && rec.id.trim() !== '') {
        questionIds.add(rec.id.trim())
      }
    }
  }

  if (cardKind === 'hitl2_delivery' && args.timeout !== -1) {
    return '[guard:ask-user] HITL2 交付审阅卡必须显式传入 timeout: -1（防止 600s 定时超时中断交付等待）。'
  }
  if (cardKind === 'hitl1_intake' && !questionIds.has('research_type')) {
    return '[guard:ask-user] HITL1 立项三问卡首问必须设置结构化 question.id = "research_type"（避免无头 MCP auto_all 误判挂起）。'
  }
  if (cardKind === 'hitl1_plan' && !questionIds.has('hitl1_plan')) {
    return '[guard:ask-user] 计划确认卡必须设置结构化 question.id = "hitl1_plan"（避免 MCP HitlResolver 误降级为 clarification）。'
  }
  if (cardKind === 'hitl2_delivery' && !questionIds.has('hitl2_delivery')) {
    return '[guard:ask-user] HITL2 交付审阅卡必须设置结构化 question.id = "hitl2_delivery"（避免 MCP HitlResolver 误降级为 clarification）。'
  }

  if (cardKind === 'hitl2_delivery') {
    const { bundleAbs, ambiguous, candidates, scanError } = locateBundleForAskGuard(
      input.cwd,
      input.workspaceRoot,
      input.sessionBundleSlug,
      input.io,
    )
    if (scanError) {
      return '[guard:ask-user] 无法安全枚举工作区 drt_* bundle（目录不可读或含越界 symlink）；拒绝发送 HITL2 交付审阅卡，请先修复工作区 bundle 布局。'
    }
    if (ambiguous) {
      const allQuick = candidates.length > 0 && candidates.every((candidate) => {
        const qPath = join(candidate, 'question.md')
        const qText = input.io.existsSync(qPath) ? input.io.readTextSync(qPath) : null
        return runTypeFromQuestionText(qText) === 'quick_factual'
      })
      if (allQuick) return null
      return '[guard:ask-user] 工作区存在多个 drt_* bundle，且当前会话没有可定位的写绑定；请先向目标 bundle 写入（建立当前 run 绑定）后再发 HITL2。'
    }
    if (bundleAbs !== null && input.io.existsSync(bundleAbs)) {
      const qPath = join(bundleAbs, 'question.md')
      const qText = input.io.existsSync(qPath) ? input.io.readTextSync(qPath) : null
      if (runTypeFromQuestionText(qText) === 'quick_factual') return null
      if (!hasAskGuardReviewArtifact(bundleAbs, input.io)) {
        return '[guard:ask-user] 非 quick_factual 研究须有非空且可核验的 review.md 审查工件（review/readiness.json 在场时须可解析且与 review.md 同判；旧场无 readiness 时须有终局判定行；空文件、无效声明与无终局判定不算）；请先派发 Critic 完成审查（即使最终 FAIL 超界升级，也须先留存有效审查工件）。'
      }
    }
  }

  return null
}

/**
 * 写后（post-execute hook）格式即时纠偏检查（只产 `additionalContexts`，不阻断或篡改工具结果）。
 */
export function inspectWrittenArtifact(pathStr: string, content: string, cwd?: string): string | null {
  const norm = normalizeGuardPath(pathStr, cwd)
  if (norm === null || isRepoScaffoldPath(norm, cwd)) return null
  return formatArtifactGuardHint(norm, content, { roles: loadPackPresetIds() })
}
