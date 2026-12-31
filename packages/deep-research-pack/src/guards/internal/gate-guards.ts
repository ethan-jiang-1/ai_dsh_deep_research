/**
 * gate-guards.ts — `present`、`ask_user_question` 与派生视图写前置的同步单调守卫核（keyless）。
 */
import { createHash } from 'node:crypto'
import { basename, join, posix, relative, resolve } from 'node:path'
import { evaluateDeliveryPrereqs } from '../../host/delivery-prereq.ts'
import { resolveEffectiveRunPolicy } from '../../host/run-policy.ts'
import { classifyHitlCard } from '../../lib/events/journal-wire.ts'
import {
  parseReadinessDeclaration,
  readinessOfSources,
  verdictAnalysisOf,
  verifyReadinessFinalBinding,
  type ReadinessDeclaration,
} from '../../lib/review/review-readiness.ts'
import { bundleDirOf, finalPathOfWithin, finalVersionOf, readableVersionOf } from '../../lib/run/bundle.ts'
import { parseClaims } from '../../lib/run/verdicts-schema.ts'
import { asRecord } from '../../lib/shared/text-fold.ts'
import {
  DRT_SEGMENT_RE,
  guardAbsoluteRaw,
  isAnyAbsolutePath,
  locateBundleAbsForTarget,
  matchesBundleRelTarget,
  normalizeGuardPath,
  resolvePhysicalAbsolute,
} from './path-matcher.ts'
import { isImmutableHtmlTarget } from './role-ownership.ts'

export interface GuardDiskIo {
  existsSync(path: string): boolean
  readTextSync(path: string): string | null
  sha256Sync?(path: string): string | null
  listDrtBundlesSync?(dirPath: string): readonly string[] | null
}

const DERIVED_VIEW_BUNDLE_REL_RE = /^final\/(?:readable\.md|[^/]+\.html)$/i
const COMPANION_HTML_REL_RE = /^(?:archive\/|_abandoned\/)?(drt_[\w.-]+)\/final\/(report-v([1-9]\d*)\.html)$/i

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
 * 阻止在 Critic `readiness: PASS` 之前裸写派生视图（`final/readable.md` 或 `final/*.html`）。
 * quick 且协议无 Critic 审查义务（`review.reviewExempt`）才豁免；`final/report-vN.html`
 * 另由 `isImmutableHtmlTarget` 全程硬拦。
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
  const policy = resolveEffectiveRunPolicy({ bundleAbs, qText, io })
  if (policy.conflict !== null) {
    return `[guard:derived-view-before-pass] ${policy.conflict.detail}`
  }
  if (policy.review?.reviewExempt === true) return null
  const reviewPath = join(bundleAbs, 'review.md')
  const rawReviewText = io.existsSync(reviewPath) ? io.readTextSync(reviewPath) : null
  const reviewText = rawReviewText ?? ''
  const readinessPath = join(bundleAbs, 'review', 'readiness.json')
  const hasReviewDir = io.existsSync(join(bundleAbs, 'review')) || io.existsSync(readinessPath)
  const declarationText = io.existsSync(readinessPath) ? io.readTextSync(readinessPath) : null
  const actualReviewSha256 = typeof io.sha256Sync === 'function'
    ? io.sha256Sync(reviewPath)
    : (rawReviewText === null ? null : createHash('sha256').update(rawReviewText, 'utf8').digest('hex'))
  const reading = readinessOfSources({ reviewText, declarationText, hasReviewDir, actualReviewSha256 })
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
  const policy = resolveEffectiveRunPolicy({ bundleAbs: input.bundleAbs, qText, io: input.io })
  if (policy.conflict !== null) {
    return `[guard:present-prereq] 交付前置未满足，拒绝 present：${policy.conflict.detail}。`
  }
  const isQuick = policy.isQuick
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

/**
 * `present` 工具的同步单调前置守卫：
 * 凡声明对象指向研究终稿 / `drt_*` bundle，逐个核验涉及的每个 bundle：
 *   ① 不得直接 present 工作稿 `final.md`；必须 present `final/vN.md`（非 quick_factual 须带 `final/readable-vN.md`）；
 *   ② 对应副本真实在盘；
 *   ③ 非 quick_factual 须 `review/readiness.json` + `review.md` 终局均为 PASS（若 `review/claims.json` 在盘则 `finalRef` 须对齐）；
 *   ④ `question.md §Decisions` 须已有 HITL2 拍板记录行。
 */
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
 *   4. 能定位到目标 bundle 且不是 reviewExempt quick 时，须有非空且可核验的 review.md（有
 *      review/readiness.json 时须可解析且与 review.md 同判；旧场无 readiness 时须有终局判定行），
 *      否则禁止发 HITL2。定位顺序 = 当前会话最近一次成功写命中绑定的 bundle → cwd 所在/自身
 *      bundle → 唯一 bundle；多 bundle 且无法绑定当前会话时 **fail-closed**（先写入目标 bundle
 *      建立可信绑定）。全部候选都是 reviewExempt quick 时才豁免；目录枚举不可读或含越界
 *      symlink 时 fail-closed。
 *
 * 显式不拦截：`readiness: FAIL` 合法升级（3 轮超界 / `unverifiable`）、reviewExempt quick、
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
        const candidatePolicy = resolveEffectiveRunPolicy({ bundleAbs: candidate, qText, io: input.io })
        return candidatePolicy.conflict === null && candidatePolicy.review?.reviewExempt === true
      })
      if (allQuick) return null
      return '[guard:ask-user] 工作区存在多个 drt_* bundle，且当前会话没有可定位的写绑定；请先向目标 bundle 写入（建立当前 run 绑定）后再发 HITL2。'
    }
    const hasWorkspaceContext = (typeof input.cwd === 'string' && input.cwd.trim() !== '')
      || (typeof input.workspaceRoot === 'string' && input.workspaceRoot.trim() !== '')
    if (bundleAbs === null && hasWorkspaceContext && typeof input.io.listDrtBundlesSync === 'function') {
      return '[guard:ask-user] 当前工作区尚未建立任何含 question.md 或 run.md 的有效 drt_* 研究 bundle，禁止发送 HITL2 交付审阅卡；请先落盘研究 bundle 并完成 Critic 审查。'
    }
    if (bundleAbs !== null && input.io.existsSync(bundleAbs)) {
      const qPath = join(bundleAbs, 'question.md')
      const qText = input.io.existsSync(qPath) ? input.io.readTextSync(qPath) : null
      const policy = resolveEffectiveRunPolicy({ bundleAbs, qText, io: input.io })
      if (policy.conflict !== null) {
        return `[guard:ask-user] ${policy.conflict.detail}`
      }
      if (policy.review?.reviewExempt === true) return null
      if (!hasAskGuardReviewArtifact(bundleAbs, input.io)) {
        return '[guard:ask-user] 当前 run 需要 Critic 审查（非 quick_factual 或协议 gates.critic≠none），须有非空且可核验的 review.md 审查工件（review/readiness.json 在场时须可解析且与 review.md 同判；旧场无 readiness 时须有终局判定行；空文件、无效声明与无终局判定不算）；请先派发 Critic 完成审查（即使最终 FAIL 超界升级，也须先留存有效审查工件）。'
      }
    }
  }

  return null
}
