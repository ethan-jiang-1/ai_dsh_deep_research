#!/usr/bin/env node
// run-accept.ts — 操作侧交付验收的单一原子动作：门 A + 证据审计 + **claim 级裁决覆盖** + **Protocol 审计**
// + **静默区零播报审计** + 未来日期 sanity → 验收回执/归档。
//
// 为什么存在（2026-10-20 审计 P0-2）：两个 bundle 已过 HITL2/present/final/v1，却因缺 audit.md
// 被门 A 判 RED；观察面/会话侧按"已交付"结束，生命周期里没有"待操作侧验收"这一格。本工具把
// 六件事绑在一起：node-gate（交付两门/门A）+ evidence-audit（溯源 + audit.md）+ verdict-audit（claim 覆盖，
// 新契约 run 或 protocol.gates 派生 full 的 quick 强制；旧 bundle/claim-none quick/契约日前 = 不适用）
// + protocol-audit（Protocol 设计；契约日后强制）
// + silent-zone-audit（BUG-491 红谓词升格：判据内 lead 会话静默区可见文本零容忍；契约纪元前会话
// PRE-CONTRACT 不计红）+ 日期 sanity；
// 绿才写 acceptance.md，--archive 才移入 archive/drt_<slug>/。
//
// 用法：source tools/env.sh && node checks/run-gates/run-accept.ts <bundle> [--sessions <dir>] [--archive] [--repair]
//       `--no-write` = 只跑预检、不写 bundle（绿也退出 0）；不带它则绿后给两个门 --write 落盘，
//       再写 delivered.json/manifest.json/acceptance.md；`--archive` 才移入 archive/。
// 退出码：0 = 验收绿（或 --no-write 预检绿）；1 = 验收红；2 = 用法/前置/未知参数。
import { existsSync, readdirSync, readFileSync, renameSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { futureDateFindings } from '../lib/gates/bundle-date-sanity.ts'
import { scanHomePaths } from '../lib/shared/path-hygiene.ts'
import { formatSecretFinding, scanSecrets } from '../lib/shared/secret-scan.ts'
import { scanWitnessLogs } from '../lib/shared/node-gate-session-gates.ts'
import { finalVersionsIn } from '../lib/shared/final-version.ts'
import { parseJsonNoBom } from '../lib/shared/frontmatter.ts'
import { epochDateOf, runSchemaOf } from '../lib/gates/schema-scan-core.ts'
import { claimPolicyOf, protocolGatePolicyOf } from '../lib/gates/protocol-core.ts'
import { RUN_ACCEPT_KNOWN_OPTS, runAcceptArgProblem } from '../lib/gates/run-accept-args.ts'
import { lightClaimsProblems } from '../lib/gates/verdict-audit-core.ts'
import { buildDelivered, buildManifest, corpusRootLabel, pickFreezeForVersion, renderAcceptance, repairReceiptPaths, sha256Of, sha256Text, shouldWriteReceipts, withManualEvidence } from '../lib/shared/run-receipt.ts'
import { readSessionText } from '../lib/shared/session-log.ts'
import { objectOf, textOfStringOrEmpty } from '../lib/shared/unknown-readers.ts'
import { SafeWriteError, safeReadText, safeWriteFile } from '../lib/shared/safe-write.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const argv = process.argv.slice(2)
const opt = (name: string, fallback?: string): string | undefined => {
  const i = argv.indexOf(name)
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback
}
const flag = (name: string): boolean => argv.includes(name)
// 未知参数/缺值/互斥旗标必须红（纯判据见 run-accept-args.ts，BUG-1216/1217）。
const KNOWN_OPTS = new Set<string>(RUN_ACCEPT_KNOWN_OPTS)
const argProblem = runAcceptArgProblem(argv)
if (argProblem !== null) {
  console.error(`run-accept: ${argProblem}`)
  process.exit(2)
}
const positional: string[] = []
for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i]
  if (a === undefined) continue
  if (KNOWN_OPTS.has(a)) { i += 1; continue }
  if (a.startsWith('--')) continue
  positional.push(a)
}
const bundleArg = positional[0]
if (bundleArg === undefined || flag('--help')) {
  console.error('run-accept: 用法 node checks/run-gates/run-accept.ts <bundle> [--sessions <dir>] [--archive] [--repair]')
  process.exit(2)
}
const home = process.env.DSH_HOME ? resolve(process.env.DSH_HOME) : null
if (home === null) {
  console.error('run-accept: 未 source tools/env.sh（DSH_HOME 缺席）——先 source 再跑')
  process.exit(2)
}
const bundle = resolve(bundleArg)
if (!existsSync(bundle) || !statSync(bundle).isDirectory()) {
  console.error(`run-accept: bundle 不在场或不是目录：${bundle}`)
  process.exit(2)
}
const slug = basename(bundle)
if (!/^drt_[A-Za-z0-9][A-Za-z0-9._-]*$/.test(slug)) {
  console.error(`run-accept: bundle 目录名必须是 drt_<slug>：${slug}`)
  process.exit(2)
}
const wsRoot = dirname(bundle)
const sessions = opt('--sessions') ?? join(home, 'sessions')
const legacy = !shouldWriteReceipts(bundle)
// 历史回执修复（BUG-044）：旧 run-accept 把 present 绝对路径写进了 delivered/acceptance/node-gate。
// 显式 --repair 才动，且只动可再生产物；修完照常走预检，红项仍需操作者修。
if (flag('--repair')) {
  const repaired = repairReceiptPaths(bundle)
  if (!repaired.ok) {
    console.error(`run-accept: repair 失败——${repaired.reason}（未做部分修改）`)
    process.exit(1)
  }
  for (const action of repaired.actions) console.log(`  REPAIR ${action}`)
  if (repaired.actions.length === 0) console.log('  note 回执无需修复（已是可移植形态）')
}

const run = (label: string, script: string, args: string[]) => {
  const r = spawnSync(process.execPath, [join(ROOT, script), ...args], { cwd: ROOT, encoding: 'utf8', timeout: 300_000 })
  const tail = `${r.stdout}${r.stderr}`.trim().split('\n').slice(-3).join(' | ')
  console.log(`  ${r.status === 0 ? 'PASS' : 'FAIL'} ${label} exit=${r.status}${tail === '' ? '' : `  ${tail.slice(0, 300)}`}`)
  return { label, status: r.status, output: `${r.stdout}${r.stderr}` }
}

console.log(`run-accept: ${slug}`)

const readLog = (p: string): string => {
  if (!p.endsWith('.zstd')) {
    try { return readFileSync(p, 'utf8') } catch { return '' }
  }
  return readSessionText(p) ?? ''
}

// 预检：门禁/审计都 --no-write；红跑不写 bundle（observation 只读）。
// BUG-1067：先剥 BOM 解析 protocol.json 并**优先**跑 protocol-audit 校验协议合法性，
// 禁止非法 protocol.json 靠未校验的 gates.critic==='none' / claim_verification='off' 自免审查！
const protocolPath = join(bundle, 'protocol.json')
// Protocol（研究设计）审计：必须先于自免读取执行。
const preProtocol = run('protocol-audit 预检（--no-write）', 'checks/run-gates/protocol-audit.ts', [bundle, '--no-write'])
// 使用实际强审的同一协议对象，而非父进程在另一个时刻读取的对象授权自免。
let protocolGates: Record<string, unknown> | null = null
if (existsSync(protocolPath)) {
  const forced = spawnSync(process.execPath, [join(ROOT, 'checks/run-gates/protocol-audit.ts'), bundle, '--no-write', '--require', '--json'], { cwd: ROOT, encoding: 'utf8', timeout: 300_000 })
  if (forced.status === 0) {
    try {
      const envelope = objectOf(parseJsonNoBom(forced.stdout))
      const candidate = envelope?.version === 1 ? objectOf(envelope.protocol) : null
      if (candidate !== null && protocolGatePolicyOf(candidate) !== null) protocolGates = candidate
    } catch { /* 无法解析的机器输出不能授权 */ }
  }
  console.log(`  ${protocolGates === null ? 'FAIL' : 'PASS'} protocol-audit 协议强审（--no-write --require --json） exit=${String(forced.status)}`)
}
if (existsSync(protocolPath) && protocolGates === null) {
  console.log('  note 协议强审无有效对象，回退默认 full/review；旧档各审计仍按自身契约判断')
}
const protocolValid = protocolGates !== null
const protocolGatesDecl = protocolValid ? objectOf(protocolGates?.gates) : null
const claimPolicy = !protocolValid || protocolGates === null ? 'full' : claimPolicyOf(protocolGates.gates)
const verifyClaims = claimPolicy === 'full'
const claimsRequired = claimPolicy === 'claims'
const requireReview = !protocolValid || protocolGatesDecl?.critic !== 'none'
if (claimsRequired) {
  const reviewDir = join(bundle, 'review')
  const claimsPath = join(reviewDir, 'claims.json')
  const claimsText = existsSync(claimsPath) ? readFileSync(claimsPath, 'utf8') : null
  const roundTexts = existsSync(reviewDir)
    ? readdirSync(reviewDir)
      .flatMap((name) => {
        const match = /^verdicts-r(\d+)\.json$/.exec(name)
        return match ? [{ name, round: Number(match[1]) }] : []
      })
      .sort((a, b) => a.round - b.round)
      .map(entry => ({ round: entry.round, text: readFileSync(join(reviewDir, entry.name), 'utf8') }))
    : []
  const lightProblems = lightClaimsProblems({ claimsText, roundTexts })
  if (lightProblems.length > 0) {
    console.error(`run-accept: RED——${lightProblems.join('；')}`)
    process.exit(1)
  }
}
if (!verifyClaims || !requireReview) {
  const basis = textOfStringOrEmpty(protocolGates?.approval_basis).trim()
  if (basis === '') {
    console.error('run-accept: RED——protocol.gates 声明跳过 claim 验证（claim_verification=off 或 critic ∉ {claim,both}），但 approval_basis 为空；补批准依据再跑')
    process.exit(1)
  }
  console.log(`  PASS claim 裁决按 protocol.gates 豁免（approval_basis=${basis}）`)
}
const preGate = run('node-gate 预检（--no-write）', 'checks/run-gates/node-gate.ts', [bundle, '--sessions', sessions, '--no-write', ...(requireReview ? [] : ['--no-review'])])
const preAudit = run('evidence-audit 预检（--no-write）', 'checks/run-gates/evidence-audit.ts', [bundle, '--sessions', sessions, '--no-write'])
// claim 级裁决（新契约 run 或协议派生 full 的 quick 强制；旧 bundle / claim-none quick / 契约日前 = 不适用，exit 0）。
const preVerdict = verifyClaims ? run('verdict-audit 预检（--no-write）', 'checks/run-gates/verdict-audit.ts', [bundle, '--sessions', sessions, '--no-write']) : { status: 0 }
// 静默区播报零容忍（BUG-491）：判据内 lead 会话的两点之间可见文本必须为 0；契约纪元（2026-12-01）
// 前的会话 PRE-CONTRACT 如实报告不计红——断代与豁免口径正本 = lib/gates/silent-zone-core.ts。
const preSilentZone = run('silent-zone-audit 预检（静默区零播报）', 'checks/run-gates/silent-zone-audit.ts', [bundle, '--sessions', sessions])
// 交付门：新 bundle 的本机 home 路径必须为零；旧契约 bundle 按 D28 epoch 豁免只报告。
const preHygiene = run('path-hygiene 预检（交付门）', 'checks/run-gates/path-hygiene.ts', [bundle, ...(legacy ? ['--allow-legacy'] : [])])
const preSecret = run('secret-scan 预检（交付物）', 'checks/run-gates/secret-scan.ts', [bundle, ...(legacy ? ['--allow-legacy'] : [])])
const dates = futureDateFindings(bundle)
const datesOk = dates.length === 0
if (!datesOk) {
  console.log(`  FAIL 日期 sanity：${dates.length} 处未来日期`)
  for (const f of dates.slice(0, 12)) console.log(`    - ${f.file} ${f.field} = ${f.date}（${f.detail}）`)
  if (dates.length > 12) console.log(`    … 另 ${dates.length - 12} 处`)
} else {
  console.log('  PASS 日期 sanity（evidence retrieved_at + journal/question 行首日期）')
}
const preGreen = preGate.status === 0 && preAudit.status === 0 && preVerdict.status === 0 && preProtocol.status === 0 && preSilentZone.status === 0 && preHygiene.status === 0 && preSecret.status === 0 && datesOk
if (!preGreen) {
  console.error(`run-accept: RED（${slug}）——预检未过；未写 acceptance.md/audit.md/node-gate.md/review/verdict-audit-r<N>.md/protocol-audit.md/delivered.json，未归档。先修红项再跑同一条`)
  process.exit(1)
}

// --no-write：预检绿即停，不落任何 bundle 文件（只读模式要有真实语义，不能靠"未知参数被忽略"）。
if (flag('--no-write')) {
  console.log(`run-accept: 预检绿（${slug}）——--no-write：未写 acceptance.md/audit.md/node-gate.md/review/verdict-audit-r<N>.md/protocol-audit.md/delivered.json，未归档`)
  process.exit(0)
}

// 绿后才落盘：真实门禁/审计 + 回执。
const gate = run('node-gate（门 A/交付两门）', 'checks/run-gates/node-gate.ts', [bundle, '--sessions', sessions, '--write', ...(requireReview ? [] : ['--no-review'])])
const audit = run('evidence-audit（溯源 + audit.md）', 'checks/run-gates/evidence-audit.ts', [bundle, '--sessions', sessions, '--write'])
const verdict = verifyClaims ? run('verdict-audit（claim 覆盖）', 'checks/run-gates/verdict-audit.ts', [bundle, '--sessions', sessions, '--write']) : { status: 0 }
const protocol = run('protocol-audit（Protocol 工件）', 'checks/run-gates/protocol-audit.ts', [bundle, '--write'])
const auditPath = join(bundle, 'audit.md')
const auditText = existsSync(auditPath) ? readFileSync(auditPath, 'utf8') : ''
const criticalRaw = /^\s*\|\s*发现\s*\|\s*CRITICAL\s+(\d+)\b/m.exec(auditText)?.[1]
  ?? /^[^\n]*\bCRITICAL\s+(\d+)\b/m.exec(auditText)?.[1]
  ?? null
const critical = criticalRaw === null ? null : Number(criticalRaw)
const green = gate.status === 0 && audit.status === 0 && verdict.status === 0 && protocol.status === 0
if (!green) {
  console.error(`run-accept: RED（${slug}）——预检绿但落盘门禁/审计失败；未写 acceptance.md/delivered.json（protocol-audit.md 可能未落）`)
  process.exit(1)
}
// 落盘后复检：node-gate.md / audit.md 是刚写的派生件，预检看不到它们。红了不写回执，
// 让操作者先修源文件——避免「回执干净、门禁文件带本机路径」的半绿态。
const postHygiene = run('path-hygiene 落盘后复检（门禁/审计生成物）', 'checks/run-gates/path-hygiene.ts', [bundle, ...(legacy ? ['--allow-legacy'] : [])])
const postSecret = run('secret-scan 落盘后复检（audit/node-gate）', 'checks/run-gates/secret-scan.ts', [bundle, ...(legacy ? ['--allow-legacy'] : [])])
if (postHygiene.status !== 0 || postSecret.status !== 0) {
  console.error(`run-accept: RED（${slug}）——落盘后发现本机绝对路径或高置信凭据；未写 acceptance.md/delivered.json`)
  process.exit(1)
}

const stamp = new Date().toISOString()
// 回执的语料根写可复算标签（$DSH_HOME 相对形式），绝对路径只留控制台——回执不得自带换机即断的路径，
// 也不得踩 D28 卫生门（acceptance.md 是 ops 生成物，但内容仍要干净）。
const corpusRoot = corpusRootLabel(sessions, { home })
const finalDir = join(bundle, 'final')
const versions = finalVersionsIn(finalDir)
const finalVersion = versions.at(-1) ?? null
const readerVersion = finalVersion !== null && existsSync(join(finalDir, `readable-v${finalVersion}.md`)) ? finalVersion : null
const witnessScan = scanWitnessLogs(sessions, slug, { readLog, contract: epochDateOf(bundle) || null })
const presentedFound = witnessScan.presented.length > 0
let delivered = null
let deliveredText = null
let manifestText = null
if (legacy) {
  console.log('  note 旧契约 bundle（无 run.md）：只写 acceptance.md，不补 delivered.json/manifest.json（D28 epoch 豁免）')
} else {
  const matchedFreeze = pickFreezeForVersion(witnessScan.freezes, finalVersion)
  if (matchedFreeze !== null && finalVersion !== null) {
    const finalPath = join(finalDir, `v${finalVersion}.md`)
    const diskFinalSha = existsSync(finalPath) ? sha256Of(finalPath) : null
    if (diskFinalSha !== matchedFreeze.finalSha256) {
      console.error(`run-accept: RED——final/v${finalVersion}.md 的 sha256 与会话 bundle_freeze_delivery 冻结回执（callId=${matchedFreeze.callId}）不符；未写回执`)
      process.exit(1)
    }
    const readerPath = join(finalDir, `readable-v${finalVersion}.md`)
    if (matchedFreeze.readableSha256 !== null && existsSync(readerPath)) {
      const diskReaderSha = sha256Of(readerPath)
      if (diskReaderSha !== matchedFreeze.readableSha256) {
        console.error(`run-accept: RED——final/readable-v${finalVersion}.md 的 sha256 与会话 bundle_freeze_delivery 冻结回执（callId=${matchedFreeze.callId}）不符；未写回执`)
        process.exit(1)
      }
    }
  }
  // 见证会话 = present 事件所在会话（bundle → 语料的反查键；诊断入口要会话 id/标题）。
  const witness: string[] = [...new Set(witnessScan.presented
    .map(e => e.sessionId)
    .filter(id => id.length > 0))]
  delivered = buildDelivered({
    slug,
    bundleDir: bundle,
    corpusRoot,
    acceptedAt: stamp,
    presented: witnessScan.presented,
    freezes: witnessScan.freezes,
    witness,
  })
  if (delivered.present?.unportable === true) {
    console.error('run-accept: RED——deliverables/presented 指向 bundle 外，交付副本必须在 bundle 内（先把文件放进 final/ 再 present）；未写回执')
    process.exit(1)
  }
  deliveredText = JSON.stringify(delivered, null, 2) + '\n'
  const manifest = buildManifest({
    slug,
    bundleDir: bundle,
    contract: epochDateOf(bundle) ?? null,
    schema: runSchemaOf(bundle),
    generatedAt: stamp,
    extra: [{ path: 'delivered.json', role: 'delivery-receipt', sha256: sha256Text(deliveredText) }],
  })
  manifestText = JSON.stringify(manifest, null, 2) + '\n'
  console.log(`  PASS 回执已生成（final ${delivered.final.version === null ? '—' : `v${delivered.final.version}`} / reader ${readerVersion === null ? '—' : `v${readerVersion}`} / present ${delivered.present?.path ?? '—'} / manifest ${manifest.files.length} 条）`)
}

const acceptancePath = join(bundle, 'acceptance.md')
// 人工走查节是 L4 ③④ 的唯一载体，不可再生（BUG-062）：重跑验收时把它拼回新回执。
const previousAcceptance = (() => {
  if (!existsSync(acceptancePath)) return ''
  try { return safeReadText(bundle, acceptancePath) } catch (error) {
    console.error(`run-accept: REFUSE 读 acceptance.md——${error instanceof SafeWriteError ? error.message : String(error)}`)
    process.exit(1)
  }
})()
const acceptanceText = withManualEvidence(renderAcceptance({
  slug,
  stamp,
  critical,
  finalVersion,
  readableVersion: readerVersion,
  present: delivered?.present ?? null,
  corpusRoot,
  legacy,
}), previousAcceptance)
// 写盘前校验**待写文本**（不是历史文件）：回执是最容易带进本机路径的地方。
const leaks = scanHomePaths([
  ...(deliveredText === null ? [] : [{ path: 'delivered.json', text: deliveredText }]),
  ...(manifestText === null ? [] : [{ path: 'manifest.json', text: manifestText }]),
  { path: 'acceptance.md', text: acceptanceText },
])
if (leaks.length > 0) {
  for (const leak of leaks) console.error(`  FAIL ${leak.path}:${leak.line}  ${leak.text}`)
  console.error('run-accept: RED——待写回执含本机绝对路径；未写盘（present 需指向 bundle 内文件）')
  process.exit(1)
}
const receiptSecrets = scanSecrets([
  ...(deliveredText === null ? [] : [{ path: 'delivered.json', text: deliveredText }]),
  ...(manifestText === null ? [] : [{ path: 'manifest.json', text: manifestText }]),
  { path: 'acceptance.md', text: acceptanceText },
])
if (receiptSecrets.length > 0) {
  for (const finding of receiptSecrets) console.error(`  FAIL ${formatSecretFinding(finding)}`)
  console.error('run-accept: RED——待写回执含高置信凭据；未写盘（值已隐去）')
  process.exit(1)
}
try {
  if (deliveredText !== null) safeWriteFile(bundle, join(bundle, 'delivered.json'), deliveredText)
  if (manifestText !== null) safeWriteFile(bundle, join(bundle, 'manifest.json'), manifestText)
  safeWriteFile(bundle, acceptancePath, acceptanceText)
} catch (error) {
  console.error(`run-accept: REFUSE 写回执——${error instanceof SafeWriteError ? error.message : String(error)}`)
  process.exit(1)
}
console.log(`  PASS acceptance.md 已写：${join(bundle, 'acceptance.md')}（语料根标签 ${corpusRoot}；绝对根 ${sessions}）`)
if (!presentedFound) {
  const detail = witnessScan.logs === 0
    ? '会话语料缺席——present 无证据'
    : (witnessScan.boundLogs === 0 ? '无绑定本 bundle 的 lead 会话' : '无指向本 bundle 的 deliverables/presented 事件')
  console.log(`  note present 见证未取到：${detail}（回执 present 记 null，不猜）`)
}

if (flag('--archive')) {
  const archiveRoot = join(wsRoot, 'archive')
  const target = join(archiveRoot, slug)
  if (!existsSync(archiveRoot)) {
    console.error(`run-accept: archive/ 不在场：${archiveRoot}`)
    process.exit(2)
  }
  if (existsSync(target)) {
    console.error(`run-accept: 归档目标已存在，拒绝覆盖：${target}`)
    process.exit(1)
  }
  renameSync(bundle, target)
  console.log(`  PASS 已归档：${target}`)
} else {
  console.log('  note 未归档（加 --archive 才移入 archive/；先复核 acceptance.md）')
}
process.exit(0)
