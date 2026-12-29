/**
 * role-ownership.ts — 工件 owner、角色白名单、受控路径判定、Team 与沙箱/Workflow 升级守卫（keyless）。
 */
import { posix, relative, resolve } from 'node:path'
import { extractApplyPatchPaths } from '../../lib/events/patch-targets.ts'
import { WRITE_TOOLS } from '../../lib/events/journal-wire.ts'
import { isEvidenceCardName } from '../../lib/run/run-bundle.ts'
import {
  DRT_BUNDLE_RE,
  bundleRelCandidatesOf,
  bundleRelativeOf,
  guardAbsoluteRaw,
  isAnyAbsolutePath,
  isExistingDirectory,
  isRepoScaffoldPath,
  matchesBundleRelTarget,
  normalizeGuardPath,
  rawGuardCandidates,
  resolvePhysicalAbsolute,
  resolvedGuardCandidates,
} from './path-matcher.ts'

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
