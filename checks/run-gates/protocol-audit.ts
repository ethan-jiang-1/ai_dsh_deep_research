#!/usr/bin/env node
// protocol-audit —— run bundle 的 Protocol（研究设计）审计（keyless：纯 fs；无会话、无模型）。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { epochDateOf, runSchemaOf, runType } from '../lib/gates/schema-scan-core.ts'
import { PROTOCOL_CONTRACT_DATE, designSha256, preContractByDelivery } from '../lib/gates/protocol-core.ts'
import { declaresLibraryMethodOf, evaluateBundle, methodLibraryEntryOf, requiredByProtocolContract } from '../lib/gates/protocol-audit-core.ts'
import type { ProtocolDoc, ProtocolFinding, ProtocolSnapshotEntry } from '../lib/gates/protocol-audit-core.ts'
import { parseJsonNoBom, splitFrontmatter } from '../lib/shared/frontmatter.ts'
import { finalTextFromBundle } from '../lib/shared/final-version.ts'
import { isMain } from '../lib/shared/cli-entry.ts'
import { SafeWriteError, safeWriteFile } from '../lib/shared/safe-write.ts'
import { isRecord } from '../lib/shared/unknown-readers.ts'
import { isEvidenceCardName } from '../../packages/deep-research-pack/src/lib/run/run-bundle.ts'
import { stripBom } from '../../packages/deep-research-pack/src/lib/shared/text-fold.ts'
const readIf = (path: string): string => (existsSync(path) ? stripBom(readFileSync(path, 'utf8')) : '')
function isProtocolDocShape(value: unknown): value is ProtocolDoc {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}
const versionOf = (protocol: ProtocolDoc | null): number | null => (typeof protocol?.version === 'number' ? protocol.version : null)
export { finalTextFromBundle }
interface ProtocolReadResult {
  protocol: ProtocolDoc | null
  error?: string | undefined
}
export function readProtocol(bundle: string): ProtocolReadResult {
  const path = join(bundle, 'protocol.json')
  if (!existsSync(path)) return { protocol: null }
  try {
    const parsed: unknown = parseJsonNoBom(readFileSync(path, 'utf8'))
    return { protocol: isProtocolDocShape(parsed) ? parsed : null }
  } catch (error) {
    return { protocol: null, error: error instanceof Error ? error.message : String(error) }
  }
}
function acceptedAtOf(bundle: string): string | null {
  const text = readIf(join(bundle, 'delivered.json'))
  if (text === '') return null
  try {
    const raw: unknown = parseJsonNoBom(text)
    const value = isRecord(raw) ? raw.acceptedAt : undefined
    return typeof value === 'string' && value.trim() !== '' ? value : null
  } catch {
    return null
  }
}
function versionLinesOf(auditText: string): Array<{ version: number, hash: string }> {
  const lines: Array<{ version: number, hash: string }> = []
  for (const line of auditText.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('v')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx < 0) continue
    const lhs = trimmed.slice(0, eqIdx).trim()
    const hash = trimmed.slice(eqIdx + 1).trim()
    if (!lhs.endsWith('design_sha256') || !/^[0-9a-f]{64}$/.test(hash)) continue
    const versionPart = lhs.slice(1, lhs.length - 'design_sha256'.length).trim()
    const version = Number(versionPart)
    if (!Number.isInteger(version) || version < 1) continue
    lines.push({ version, hash })
  }
  return lines
}
function renderReport({ bundle, epoch, type, required, findings, version, hash }: {
  bundle: string
  epoch: string | null
  type: string | null
  required: boolean
  findings: readonly ProtocolFinding[]
  version: number | null
  hash: string | null
}): string {
  const slug = basename(bundle)
  const lines = [
    `# Protocol Audit — ${slug}`,
    '',
    '> 由 checks/run-gates/protocol-audit.ts 生成（Protocol 审计；不是研究内容）。',
    `> 契约日 ${PROTOCOL_CONTRACT_DATE}；bundle epoch = ${String(epoch)}；研究类型 = ${String(type)}；覆盖强制 = ${required ? '是' : '否（豁免）'}。`,
    '',
    '## 版本指纹',
    '',
  ]
  const old = versionLinesOf(readIf(join(bundle, 'protocol-audit.md')))
    .filter(item => item.version !== version)
  for (const item of old.sort((a, b) => a.version - b.version)) lines.push(`v${item.version} design_sha256=${item.hash}`)
  if (hash !== null) lines.push(`v${version} design_sha256=${hash}`)
  lines.push('', '## 检查', '', '| code | level | detail |', '|---|---|---|')
  if (findings.length === 0) lines.push('| — | ok | 全部机械判据通过 |')
  for (const item of findings) lines.push(`| \`${item.code}\` | ${item.level} | ${item.message.replace(/\|/g, '\\|')} |`)
  lines.push('', '## 本工具不核（语义审归 critic 与人）', '')
  lines.push('- quote/claim/coverage 的质量；output 终稿是否真兑现（v2 机检）。')
  lines.push('- `source_scope` 与方法四字段的语义一致；`deviations` 是否完整（critic §4b）。')
  lines.push('- hash 不是审批证明；审批证明 = `§Decisions` 行 + `§Protocol` 投影 + `status=approved`。')
  lines.push('')
  return `${lines.join('\n')}\n`
}
if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2)
  const KNOWN = new Set(['--write', '--no-write', '--require', '--json'])
  for (const arg of argv) {
    if (arg.startsWith('--') && !KNOWN.has(arg)) {
      console.error(`protocol-audit: 未知参数 ${arg}（支持 --write / --no-write / --require）`)
      process.exit(2)
    }
  }
  const positional = argv.filter(arg => !arg.startsWith('--'))
  const bundleArg = positional[0]
  if (bundleArg === undefined) {
    console.error('protocol-audit: 用法 node checks/run-gates/protocol-audit.ts <run-bundle-dir> [--write|--no-write] [--require]')
    process.exit(2)
  }
  const bundle = resolve(bundleArg)
  if (!existsSync(bundle)) {
    console.error(`protocol-audit: bundle 不在场：${bundle}`)
    process.exit(2)
  }
  const write = argv.includes('--write') && !argv.includes('--no-write')
  const machine = argv.includes('--json')
  if (machine && (!argv.includes('--require') || !argv.includes('--no-write') || argv.includes('--write'))) {
    console.error('protocol-audit: --json 必须同时使用 --require --no-write，且不能使用 --write')
    process.exit(2)
  }
  const legacy = !existsSync(join(bundle, 'run.md'))
  const epoch = legacy ? null : epochDateOf(bundle)
  const acceptedAt = acceptedAtOf(bundle)
  const type = runType(bundle)
  const required = requiredByProtocolContract({
    hasRunMd: !legacy,
    schemaPresent: !legacy && runSchemaOf(bundle) !== null,
    epoch: epoch ?? undefined,
    acceptedAt: acceptedAt ?? undefined,
    forced: argv.includes('--require'),
  })
  if (!required && !machine) {
    const reason = !legacy && preContractByDelivery({ acceptedAt: acceptedAt ?? undefined }) === true
      ? `交付回执早于契约落地时刻（acceptedAt=${acceptedAt}）`
      : legacy ? '旧 bundle 无 run.md' : `契约日前（epoch=${String(epoch)}）`
    console.log(`protocol-audit: 不适用（${reason}）——Protocol 不判，未写报告`)
    process.exit(0)
  }
  const { protocol, error } = readProtocol(bundle)
  if (error !== undefined) {
    const report = machine ? console.error : console.log
    report('protocol-audit: RED（1 项）')
    report(`  [protocol-schema] protocol.json 无法解析：${error}`)
    process.exit(1)
  }
  if (protocol === null) {
    if (machine) console.error('protocol-audit: --require --json 无完整协议对象可返回（未通过强审）')
    else console.log('protocol-audit: RED（1 项）\n  [no-protocol] 强制核验缺 protocol.json')
    process.exit(1)
  }
  const version = versionOf(protocol)
  // 版本链 = 1..version-1 的每一跳（BUG-171）；present/value 分开记，坏 JSON 与缺席同判红。
  const snapshots: ProtocolSnapshotEntry[] = []
  if (version !== null) {
    for (let k = 1; k < version; k += 1) {
      const path = join(bundle, 'protocol', `v${k}.json`)
      const present = existsSync(path)
      let value: unknown = null
      if (present) {
        try { value = parseJsonNoBom(readIf(path)) } catch { value = null }
      }
      snapshots.push({ version: k, present, value })
    }
  }
  const hasSnapshot = snapshots.some(entry => entry.present)
  const snapshot: unknown = snapshots.length > 0 ? snapshots[snapshots.length - 1]?.value ?? null : null
  const evidenceDir = join(bundle, 'evidence')
  const evidences: Array<{ file: string, quality: string }> = existsSync(evidenceDir)
    ? readdirSync(evidenceDir).filter(f => isEvidenceCardName(f)).map((file) => {
      const { fm } = splitFrontmatter(readIf(join(evidenceDir, file)))
      return { file: 'evidence/' + file, quality: fm?.quality ?? '' }
    })
    : []
  const claimsPath = join(bundle, 'review', 'claims.json')
  let criticalEvidence: string[] | null = null
  if (existsSync(claimsPath)) {
    try {
      const parsed: unknown = parseJsonNoBom(readFileSync(claimsPath, 'utf8'))
      const claims: unknown[] = isRecord(parsed) && Array.isArray(parsed.claims) ? parsed.claims : []
      criticalEvidence = [...new Set(claims
        .filter((claim): claim is Record<string, unknown> => isRecord(claim) && claim.critical === true)
        .flatMap(claim => (Array.isArray(claim.evidence) ? claim.evidence.filter((id): id is string => typeof id === 'string') : [])))]
    } catch { criticalEvidence = null }
  }
  // 方法库条目 = core 的单一解析（foldLibrary 精确名称匹配；BUG-403）。文件在场性与条目分开：
  // 找不到文件 = undefined（BUG-307 红），文件在场但无此条目 = null（BUG-276 红）。
  // BUG-862：未通过 schema 校验的 protocol（如 `{}`）可能没有 method——交 core 的安全判定，
  const declaresLibrary = declaresLibraryMethodOf(protocol)
  const libraryCandidates = [join(bundle, '..', 'method-library.md'), join(bundle, '..', '..', 'method-library.md')]
  if (process.env.DEEP_RESEARCH_WORKSPACE) libraryCandidates.push(join(process.env.DEEP_RESEARCH_WORKSPACE, 'method-library.md'))
  const foundLibrary = declaresLibrary ? libraryCandidates.find(candidate => existsSync(candidate)) : undefined
  const methodLibraryEntry = methodLibraryEntryOf({
    protocol,
    libraryText: typeof foundLibrary === 'string' ? readIf(foundLibrary) : '',
    found: typeof foundLibrary === 'string',
  })
  const findings = evaluateBundle({
    protocol,
    questionText: readIf(join(bundle, 'question.md')),
    planText: readIf(join(bundle, 'plan.md')),
    topicsText: readIf(join(bundle, 'topics.md')),
    auditText: readIf(join(bundle, 'protocol-audit.md')),
    finalText: finalTextFromBundle(bundle),
    evidences,
    criticalEvidence,
    failOnUnscopedThreshold: true,
    methodLibraryEntry,
    runKind: type ?? '',
    hasSnapshot,
    snapshot,
    snapshots,
    legacy: false,
  })
  const problems = findings.filter(item => item.level === 'red')
  const warnings = findings.filter(item => item.level === 'warning')
  const report = machine ? console.error : console.log
  for (const warning of warnings) report(`  warn [${warning.code}] ${warning.message}`)
  if (problems.length > 0) {
    report(`protocol-audit: RED（${problems.length} 项）`)
    for (const problem of problems) report(`  [${problem.code}] ${problem.message}`)
    process.exit(1)
  }
  if (machine) {
    console.log(JSON.stringify({ version: 1, protocol }))
    process.exit(0)
  }
  const hash = designSha256(protocol)
  const hashLabel = hash === null ? 'null' : `${hash.slice(0, 12)}…`
  if (write) {
    const out = join(bundle, 'protocol-audit.md')
    try {
      safeWriteFile(bundle, out, renderReport({ bundle, epoch, type, required, findings, version, hash }))
    } catch (writeError) {
      console.error(`protocol-audit: REFUSE 写 protocol-audit.md——${writeError instanceof SafeWriteError ? writeError.message : String(writeError)}`)
      process.exit(1)
    }
    console.log(`protocol-audit: PASS（v${version} / ${hashLabel}）→ ${out}`)
  } else {
    console.log(`protocol-audit: PASS（v${version} / ${hashLabel}）— 报告未写（--write 才落盘）`)
  }
  process.exit(0)
}
