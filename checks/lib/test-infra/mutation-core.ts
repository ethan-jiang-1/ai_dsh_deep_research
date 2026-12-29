// mutation-core.ts — 零 Stryker、确定性策展的 Nightly 内存变异目录与校验核（Issue 3）。
//
// 为什么不用 Stryker / git diff：nightly 是 fetch-depth: 1 的浅克隆，拿不到 PR diff；全仓
// Stryker 又需要新增重依赖与长时间运行。这里维护一份人工策展的「关键裁判核 → 严格非等价
// 变异体」白名单，由 checks/smoke/mutation.e2e.ts 在 Vite `enforce: 'pre'` 内存替换插件下
// 逐个注入并跑对应测试，要求 100% 击杀、0 存活、0 未注入。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 单个策展变异体：改哪个文件、由哪些测试负责杀、以及唯一命中的文本锚点。 */
export interface CuratedMutant {
  readonly id: string
  readonly file: string
  readonly tests: readonly string[]
  readonly find: string
  readonly replace: string
  readonly note: string
}

/** 14 个核心裁判/守卫/深缝文件的 40 个严格非等价策展变异体（每个 find 必须在当前 HEAD 唯一命中）。 */
export const CURATED_MUTANTS: readonly CuratedMutant[] = [
  // guards/policy.ts：见证守卫 / 物理路径 / 沙箱升级
  {
    id: 'M-GP2',
    file: 'packages/deep-research-pack/src/guards/internal/role-ownership.ts',
    tests: ['tests/pack/guards/guards-access-and-paths.spec.ts'],
    find: '  let matchedBundle = false\n  for (const candidate of [...resolvedGuardCandidates(norm, cwd), ...rawGuardCandidates(pathStr, cwd)]) {',
    replace: '  let matchedBundle = false\n  for (const candidate of resolvedGuardCandidates(norm, cwd)) {',
    note: 'Drop rawGuardCandidates: symlink-dir alias can hide drt_ identity and bypass critic readonly guard.',
  },
  {
    id: 'M-GP3',
    file: 'packages/deep-research-pack/src/guards/internal/gate-guards.ts',
    tests: ['tests/pack/guards/guards-delivery-and-hitl.spec.ts'],
    find: 'if (!isQuick) {\n    if (!input.readerVersions.includes(versionNumber)) {',
    replace: 'if (false && !isQuick) {\n    if (!input.readerVersions.includes(versionNumber)) {',
    note: 'Disable non-quick_factual reader/readiness checks in validatePresentGuard.',
  },
  {
    id: 'M-GP4',
    file: 'packages/deep-research-pack/src/guards/internal/gate-guards.ts',
    tests: ['tests/pack/guards/guards-delivery-and-hitl.spec.ts'],
    find: 'if (!input.readerVersions.includes(versionNumber)) {',
    replace: 'if (false && !input.readerVersions.includes(versionNumber)) {',
    note: 'Allow present to omit the reader-copy version.',
  },
  {
    id: 'M-GP5',
    file: 'packages/deep-research-pack/src/host/delivery-prereq.ts',
    tests: ['tests/pack/guards/guards-delivery-and-hitl.spec.ts', 'tests/pack/contract/research-tools.spec.ts'],
    find: "} else if (!decisionsLines(qText).some(line => isHitl2DecisionMention(line))) {\n    problems.push({\n      code: 'missing_hitl2',",
    replace: "} else if (false && !decisionsLines(qText).some(line => isHitl2DecisionMention(line))) {\n    problems.push({\n      code: 'missing_hitl2',",
    note: 'Allow present and bundle_freeze_delivery without the HITL2 decision record.',
  },
  {
    id: 'M-GP6',
    file: 'packages/deep-research-pack/src/guards/internal/role-ownership.ts',
    tests: ['tests/pack/guards/guards-delivery-and-hitl.spec.ts'],
    find: 'if (!SANDBOX_ESCALATION_TOOLS.has(toolName)) return null',
    replace: "if (toolName === 'bash' || !SANDBOX_ESCALATION_TOOLS.has(toolName)) return null",
    note: 'Exempt bash from the sandbox_permissions escalation guard.',
  },
  {
    id: 'M-GP7',
    file: 'packages/deep-research-pack/src/guards/internal/role-ownership.ts',
    tests: ['tests/pack/guards/guards-access-and-paths.spec.ts'],
    find: "const resolveBase = typeof workingDir === 'string' && workingDir.trim() !== '' ? workingDir : workspaceRoot",
    replace: 'const resolveBase = workspaceRoot',
    note: 'Ignore working_directory cd drift in isWorkspaceConfigTarget (BUG-775).',
  },
  // fetch-fallback/policy.ts：SSRF 安全策略
  {
    id: 'M-FP1',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: 'if (code === undefined) return true',
    replace: 'if (code === undefined) return false',
    note: 'Unstructured transport errors no longer fall back to the Fetch API.',
  },
  {
    id: 'M-FP2',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: "export const NEVER_FALLBACK_ERROR_CODES: ReadonlySet<string> = new Set([\n  'WEB_ABORTED',",
    replace: 'export const NEVER_FALLBACK_ERROR_CODES: ReadonlySet<string> = new Set([',
    note: 'Remove WEB_ABORTED from NEVER_FALLBACK_ERROR_CODES.',
  },
  {
    id: 'M-FP3',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: 'if (a === 0 || a === 10 || a === 127) return false',
    replace: 'if (a === 0 || a === 10) return false',
    note: 'Allow 127.0.0.0/8 loopback addresses in ipv4IsPublic.',
  },
  {
    id: 'M-FP4',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: 'if (a === 100 && b >= 64 && b <= 127) return false',
    replace: 'if (false && a === 100 && b >= 64 && b <= 127) return false',
    note: 'Allow CGNAT 100.64.0.0/10 addresses in ipv4IsPublic.',
  },
  {
    id: 'M-FP5',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: 'if (a === 172 && b >= 16 && b <= 31) return false',
    replace: 'if (a === 172 && b >= 16 && b <= 20) return false',
    note: 'Truncate the RFC1918 172.16/12 upper bound to 172.20.',
  },
  {
    id: 'M-FP6',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: 'if (nat64) return ipv4IsPublic(embedded(low, high))',
    replace: 'if (false && nat64) return ipv4IsPublic(embedded(low, high))',
    note: 'Drop NAT64 embedded IPv4 private-address checks.',
  },
  {
    id: 'M-FP7',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: "return host.includes('.')",
    replace: 'return true',
    note: 'Allow single-label intranet hostnames (metadata / intranet).',
  },
  {
    id: 'M-FP8',
    file: 'packages/deep-research-pack/src/fetch-fallback/internal/rules.ts',
    tests: ['tests/pack/fetch-fallback/fetch-fallback.spec.ts'],
    find: 'return resolvedIps.length > 0 && resolvedIps.every(ip => isFallbackSafePublicIp(ip))',
    replace: 'return resolvedIps.every(ip => isFallbackSafePublicIp(ip))',
    note: 'Treat an empty DNS answer [] as public (fail-open).',
  },
  // verdict-audit-core.ts：裁决审计 / 验证者写工具
  {
    id: 'M-VA1',
    file: 'packages/deep-research-pack/src/lib/run/verdicts-schema.ts',
    tests: ['tests/run/gates/verdict-audit.spec.ts', 'tests/run/gates/verdict-audit-fixture.spec.ts'],
    find: 'if (input.schemaPresent) return true',
    replace: 'if (false && input.schemaPresent) return true',
    note: 'Allow backdating to bypass claim coverage when schemaPresent.',
  },
  {
    id: 'M-VA2',
    file: 'checks/lib/gates/verdict-audit-core.ts',
    tests: ['tests/run/gates/verdict-audit.spec.ts', 'tests/run/gates/verdict-audit-fixture.spec.ts'],
    find: "if (cleanClaim === '') {\n        add('claim-not-in-final'",
    replace: "if (false && cleanClaim === '') {\n        add('claim-not-in-final'",
    note: 'Allow empty citation-only shell claims (BUG-808).',
  },
  {
    id: 'M-VA3',
    file: 'checks/lib/gates/verdict-audit-core.ts',
    tests: ['tests/run/gates/verdict-audit.spec.ts', 'tests/run/gates/verdict-audit-fixture.spec.ts'],
    find: "if (batch.preset !== 'critic') {",
    replace: "if (false && batch.preset !== 'critic') {",
    note: 'Allow non-critic presets to self-review (BUG-808).',
  },
  {
    id: 'M-VA4',
    file: 'packages/deep-research-pack/src/lib/run/verdicts-schema.ts',
    tests: ['tests/run/gates/verdict-audit.spec.ts', 'tests/run/gates/verdict-audit-fixture.spec.ts'],
    find: 'export const VERIFIER_WRITE_TOOLS: ReadonlySet<string> = new Set([...WRITE_TOOLS, \'bash\', \'pwsh\'])',
    replace: 'export const VERIFIER_WRITE_TOOLS: ReadonlySet<string> = new Set([...WRITE_TOOLS])',
    note: 'Drop bash/pwsh from VERIFIER_WRITE_TOOLS.',
  },
  {
    id: 'M-VA5',
    file: 'packages/deep-research-pack/src/lib/run/verdicts-schema.ts',
    tests: ['tests/run/gates/verdict-audit.spec.ts', 'tests/run/gates/verdict-audit-fixture.spec.ts'],
    find: 'if (input.readinessPass === true && unverified > 0)',
    replace: 'if (input.readinessPass === true && unverified > 1)',
    note: 'Allow one unverified critical claim with readiness PASS.',
  },
  {
    id: 'M-VA6',
    file: 'checks/lib/gates/verdict-audit-core.ts',
    tests: ['tests/run/gates/verdict-audit.spec.ts', 'tests/run/gates/verdict-audit-fixture.spec.ts'],
    find: 'if (Number.isSafeInteger(finalVersion) && finalVersion !== finalRef)',
    replace: 'if (Number.isSafeInteger(finalVersion) && finalVersion < finalRef)',
    note: 'Allow stale claims.finalRef < finalVersion.',
  },
  // protocol-audit-core.ts：协议投影与版本链
  {
    id: 'M-PA1',
    file: 'checks/lib/gates/protocol-audit-core.ts',
    tests: ['tests/run/gates/protocol-core.spec.ts'],
    find: 'if (\n        isTokenBoundary(before)\n        && isTokenBoundary(after)\n        && !isNegatedWaiverContext(text, at, token.length)\n        && WAIVER_CUE_RE.test(waiverWindowOf(text, at, token.length))\n      ) return true',
    replace: 'return true',
    note: 'Token boundary bypass: e10 deviation waives e1 (BUG-806).',
  },
  {
    id: 'M-PA2',
    file: 'checks/lib/gates/protocol-audit-core.ts',
    tests: ['tests/run/gates/protocol-core.spec.ts'],
    find: 'if (libraryFieldsSha(normalizedProto) !== actual) {',
    replace: 'if (false && libraryFieldsSha(normalizedProto) !== actual) {',
    note: 'Skip tampered plaintext method.fields when hash present (BUG-806).',
  },
  {
    id: 'M-PA3',
    file: 'checks/lib/gates/protocol-audit-core.ts',
    tests: ['tests/run/gates/protocol-core.spec.ts'],
    find: 'if (actualSha !== protoSha) {',
    replace: 'if (false && actualSha !== protoSha) {',
    note: 'Skip method.fields mismatch when library_fields_sha256 is null (BUG-786).',
  },
  {
    id: 'M-PA4',
    file: 'checks/lib/gates/protocol-audit-core.ts',
    tests: ['tests/run/gates/protocol-core.spec.ts'],
    find: 'for (let k = 1; k < protocol.version; k += 1)',
    replace: 'for (let k = 1; k < protocol.version - 1; k += 1)',
    note: 'Off-by-one protocol snapshot loop: skip protocol/v(N-1).json missing check.',
  },
  {
    id: 'M-PA5',
    file: 'checks/lib/gates/protocol-audit-core.ts',
    tests: ['tests/run/gates/protocol-core.spec.ts'],
    find: "if (qRank === undefined) {\n      out.push((waived ? warn : red)('evidence-threshold'",
    replace: "if (false && qRank === undefined) {\n      out.push((waived ? warn : red)('evidence-threshold'",
    note: 'Skip invalid quality grade check in checkEvidenceThreshold (BUG-806).',
  },
  {
    id: 'M-PA6',
    file: 'checks/lib/gates/protocol-audit-core.ts',
    tests: ['tests/run/gates/protocol-core.spec.ts'],
    find: 'if (hash !== designSha256(protocol)) {',
    replace: 'if (false && hash !== designSha256(protocol)) {',
    note: 'Skip protocol design_sha256 tampering check.',
  },
  // guards/index.ts：写入目标统一抽取
  {
    id: 'M-GI1',
    file: 'packages/deep-research-pack/src/guards/index.ts',
    tests: ['tests/pack/guards/guards-access-and-paths.spec.ts'],
    find: 'return [...toolWritePathsOf(exec.name, exec.arguments)]',
    replace: 'return []',
    note: 'Disable write-target extraction for all guarded write tools.',
  },
  // journal-wire.ts：WRITE_TOOLS 单源
  {
    id: 'M-JW1',
    file: 'packages/deep-research-pack/src/lib/events/journal-wire.ts',
    tests: ['tests/run/shared/journal-wire.spec.ts', 'tests/pack/guards/guards-access-and-paths.spec.ts'],
    find: "export const WRITE_TOOLS: ReadonlySet<string> = new Set(['write', 'edit', 'apply_patch', 'multiedit', 'str_replace_editor'])",
    replace: "export const WRITE_TOOLS: ReadonlySet<string> = new Set(['write', 'edit', 'multiedit', 'str_replace_editor'])",
    note: 'Drop apply_patch from WRITE_TOOLS.',
  },
  // final-target.ts：终稿版本词法
  {
    id: 'M-FT1',
    file: 'packages/deep-research-pack/src/lib/run/internal/final-target.ts',
    tests: ['tests/run/gates/final-target.spec.ts'],
    find: 'export function finalVersionOf(name: string): number | null {\n  const match = FINAL_VERSION_RE.exec(name)\n  return match?.[1] === undefined ? null : Number(match[1])\n}',
    replace: 'export function finalVersionOf(name: string): number | null {\n  const match = FINAL_VERSION_RE.exec(name)\n  return match?.[1] === undefined ? null : Number(match[1]) + 1\n}',
    note: 'Off-by-one final version numbering.',
  },
  // review-readiness.ts：互斥判定 fail-closed
  {
    id: 'M-RR1',
    file: 'packages/deep-research-pack/src/lib/review/internal/legacy-prose-verdict.ts',
    tests: ['tests/run/gates/review-readiness.spec.ts', 'tests/run/gates/review-readiness-property.spec.ts'],
    find: "if (typeof reviewText !== 'string' || reviewText.trim() === '') return { value: null, line: null, ambiguous: false }",
    replace: "if (typeof reviewText !== 'string' || reviewText.trim() === '') return { value: 'PASS', line: null, ambiguous: false }",
    note: 'Treat an empty or absent review as readiness PASS instead of unmeasured.',
  },
  // session-log-fallback.ts：安全投影事件闭集
  {
    id: 'M-SL1',
    file: 'packages/deep-research-pack/src/session-log-fallback.ts',
    tests: ['tests/pack/contract/host-session-titles.spec.ts', 'tests/pack/contract/host-title-state-machine.spec.ts'],
    find: "const RESEARCH_PROJECTION_SAFE_EVENTS = new Set([\n  'tool/call',\n  'tool/result',",
    replace: "const RESEARCH_PROJECTION_SAFE_EVENTS = new Set([\n  'tool/call',",
    note: 'Drop tool/result from the cold-recovery safe-event allowlist (BUG-589).',
  },
  // checks module-entrypoint-graph：深模块 internal/ 私有边界拦截
  {
    id: 'M-ME1',
    file: 'checks/lib/repo/module-entrypoint-graph.ts',
    tests: ['tests/checks/repo/module-entrypoint-graph.test.ts'],
    find: 'if (targetRel.startsWith(`${modDir}/internal/`)) return modDir',
    replace: 'if (false && targetRel.startsWith(`${modDir}/internal/`)) return modDir',
    note: 'Disable deep-module internal/ private boundary detection.',
  },
  // markdown-mask.ts：围栏与块级注释遮罩类级防线（BUG-892 / 910 / 911 / 912 / 932 / 941）
  {
    id: 'M-MM1',
    file: 'packages/deep-research-pack/src/lib/shared/markdown-mask.ts',
    tests: ['tests/contracts/markdown-metamorphic-oracle.spec.ts', 'tests/cockpit/lib/shared/markdown-mask-diff.spec.ts'],
    find: "    if (node.type === 'code') {",
    replace: "    if (false && node.type === 'code') {",
    note: 'Disable fenced code masking (BUG-892/910/911/912/932/941 class).',
  },
  {
    id: 'M-MM2',
    file: 'packages/deep-research-pack/src/lib/shared/markdown-mask.ts',
    tests: ['tests/contracts/markdown-metamorphic-oracle.spec.ts', 'tests/cockpit/lib/shared/markdown-mask-diff.spec.ts'],
    find: '    if (!isCommentHtml(node)) return',
    replace: '    if (!isCommentHtml(node)) return\n    if (isCommentHtml(node)) return',
    note: 'Disable block HTML comment masking across all Markdown readers.',
  },
  // session-follow.ts：clean-end 重订与 hasMore 有界快照单调合并（BUG-888 / 909 / 913 / 925）
  {
    id: 'M-SF1',
    file: 'packages/deep-research-pack/src/client/contract/session-follow.ts',
    tests: ['tests/cockpit/client/session-follow.spec.ts', 'tests/cockpit/client/session-follow-pbt.spec.ts'],
    find: '  if (frame.hasMore !== true) return [...frame.events]',
    replace: '  return [...frame.events]',
    note: 'Replace accumulated events on bounded hasMore:true reconnect snapshot (BUG-925).',
  },
  {
    id: 'M-SF2',
    file: 'packages/deep-research-pack/src/client/contract/session-follow.ts',
    tests: ['tests/cockpit/client/session-follow.spec.ts', 'tests/cockpit/client/session-follow-pbt.spec.ts'],
    find: '    cleanEnds += 1\n    if (cleanEnds > maxRetries) {',
    replace: '    cleanEnds += 1\n    if (cleanEnds > 0) {',
    note: 'Disable clean-end retry loop (BUG-909).',
  },
  // journal-wire.ts：durable agentPreset 与 seeded fork 边界（BUG-852 / 876 / 890 / 891 / 903 / 943）
  {
    id: 'M-AP1',
    file: 'packages/deep-research-pack/src/lib/events/journal-wire.ts',
    tests: ['tests/run/shared/journal-wire.spec.ts', 'tests/run/gates/prevention-negative-corpus.spec.ts'],
    find: "    if (rec['type'] !== 'agent-preset/selected') continue",
    replace: "    if (rec['type'] === 'agent-preset/selected') continue",
    note: 'Ignore agent-preset/selected events and fall back to creation header only (BUG-876/890/891/943).',
  },
  {
    id: 'M-AP2',
    file: 'packages/deep-research-pack/src/lib/events/journal-wire.ts',
    tests: ['tests/run/shared/journal-wire.spec.ts', 'tests/run/shared/run-state.spec.ts'],
    find: "  if (header === null || (header['isSeeded'] !== true && header['origin'] !== 'rewind')) return events",
    replace: "  if (true || header === null || (header['isSeeded'] !== true && header['origin'] !== 'rewind')) return events",
    note: 'Bypass session/end-seed inherited-prefix guard for seeded forks (BUG-852/903).',
  },
  // dist-manual-body.ts & pack-surface.ts：verify 门禁纯核 fail-loud 锚点与保活守卫（BUG-922 / 923）
  {
    id: 'M-DM1',
    file: 'checks/lib/repo/dist-manual-body.ts',
    tests: ['tests/checks/repo/dist-manual-freshness.test.ts', 'tests/checks/repo/gate-core-four-state.test.ts'],
    find: '  if (sourceAt === -1 || manualAt === -1) {',
    replace: '  if (false && (sourceAt === -1 || manualAt === -1)) {',
    note: 'Drop indexOf -1 anchor guard in dist-manual-body (BUG-922).',
  },
  {
    id: 'M-PS1',
    file: 'checks/lib/repo/pack-surface.ts',
    tests: ['tests/checks/repo/gate-core-four-state.test.ts'],
    find: '  const killedHost = PROTECTED_HOST_ROWS.filter(id => disabledSet.has(id))',
    replace: '  const killedHost: string[] = []',
    note: 'Disable protected host engine guard in evaluatePackSurface.',
  },
]

/**
 * 校验策展变异目录：id 唯一、文件/测试存在、find 唯一命中且 replace 不同、目标不重复。
 * @param root 仓库根。
 * @param mutants 待校验目录（缺省 = CURATED_MUTANTS；测试可注入合成目录）。
 * @returns 问题清单（空 = 可执行）。
 */
export function validateMutantCatalog(
  root: string,
  mutants: readonly CuratedMutant[] = CURATED_MUTANTS,
): string[] {
  const problems: string[] = []
  const ids = new Set<string>()
  const seen = new Set<string>()
  for (const mutant of mutants) {
    if (mutant.id.trim() === '') problems.push('mutant id 为空')
    if (ids.has(mutant.id)) problems.push(`mutant id 重复：${mutant.id}`)
    ids.add(mutant.id)
    if (mutant.find === '') problems.push(`${mutant.id}: find 为空`)
    if (mutant.find === mutant.replace) problems.push(`${mutant.id}: replace 与 find 相同（等价变异体）`)
    const key = `${mutant.file}\0${mutant.find}`
    if (seen.has(key)) problems.push(`${mutant.id}: 同一文件同一锚点的重复变异体`)
    seen.add(key)
    const filePath = join(root, mutant.file)
    if (!existsSync(filePath)) {
      problems.push(`${mutant.id}: 目标文件不存在：${mutant.file}`)
      continue
    }
    const text = readFileSync(filePath, 'utf8')
    const matches = text.split(mutant.find).length - 1
    if (matches !== 1) {
      problems.push(`${mutant.id}: find 必须在 ${mutant.file} 唯一命中，实得 ${matches} 次`)
    }
    if (mutant.tests.length === 0) problems.push(`${mutant.id}: 未声明负责击杀的测试`)
    for (const testFile of mutant.tests) {
      if (!existsSync(join(root, testFile))) problems.push(`${mutant.id}: 测试文件不存在：${testFile}`)
    }
  }
  return problems
}
