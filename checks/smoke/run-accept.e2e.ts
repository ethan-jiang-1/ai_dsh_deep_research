#!/usr/bin/env node
// run-accept.e2e — 交付验收全链的 keyless 回归（合成 bundle + 合成会话日志，真 CLI）。
//
// 证明：run-accept 的「预检 → 门禁/审计落盘 → 回执」在四条路径上符合合同：
//   ① 绝对 present（vendor 真实语义）→ 回执归一为 drt_<slug>/final/vN，path/secret 干净；
//   ② 连续两次绿（幂等）；③ present 指向 bundle 外 → 预检红且不写回执；
//   ④ final 含高置信凭据 → secret-scan 红且不写回执；⑤ --repair 修旧回执后仍绿；
//   ⑥ 整数契约（`schema: 2` + `created`）→ 回执日期取 created、manifest 同时记 schema。
// 不证明：真模型行为、rc.3 客户端（compat-client-smoke）、真实 run 内容。
//
// 用法：node checks/smoke/run-accept.e2e.ts
// 退出码：0 全绿；失败时非零退出。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { scrubbedEnv } from '../lib/shared/env.ts'
import { projectionOf, type ProtocolDoc } from '../lib/gates/protocol-audit-core.ts'
import { claimReviewFixture } from '../lib/harness/run-accept-fixture.ts'
import { isRecord } from '../lib/shared/unknown-readers.ts'
import { createSmokeChecks } from '../lib/harness/smoke-checks.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const CLI = join(ROOT, 'checks', 'run-gates', 'run-accept.ts')
const EVIDENCE = join(ROOT, 'checks', 'run-gates', 'evidence-audit.ts')
const HYGIENE = join(ROOT, 'checks', 'run-gates', 'path-hygiene.ts')
const SECRET = join(ROOT, 'checks', 'run-gates', 'secret-scan.ts')
const SCHEMA_SCAN = join(ROOT, 'checks', 'run-gates', 'schema-scan.ts')
const VERDICT = join(ROOT, 'checks', 'run-gates', 'verdict-audit.ts')
const TEMP = join(ROOT, 'runtime', 'smoke-workspace', `run-accept.e2e-${String(process.pid)}`)
const HOME = join(TEMP, 'home')
const WS = join(TEMP, 'ws')
const { check, failures, finish } = createSmokeChecks({ label: 'run-accept.e2e', order: 'ok-first', blankLineOnFail: true, blankLineOnPass: true })
/** 读 JSON 文件并收窄为记录（本件自己写的夹具；形态不符 = 本件 bug，fail-loud）。 */
function readJsonRecord(path: string): Record<string, unknown> {
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isRecord(value)) throw new TypeError(`run-accept.e2e: ${path} 顶层不是 JSON 对象`)
  return value
}

/** 本轮协议夹具的公共形状；输出长度与 Critic 归属是各场景的变量。 */
function quickProtocolOf(min: number, max: number, critic: 'report' | 'claim'): ProtocolDoc & { schema: number } {
  return {
    schema: 1,
    version: 1,
    status: 'approved',
    created: '2026-11-13T07:00:00+08:00',
    approved_at: '2026-11-13T07:10:00+08:00',
    approval_basis: 'auto',
    method: {
      id: '事实核查',
      kind: 'preset',
      library_name: null,
      library_fields_sha256: null,
      fields: { source: '官方页优先', verify: '逐字转写', report: '答案+依据+限制', limit: '不做领域覆盖' },
      adjustments: [],
    },
    source_scope: { families: ['official'], domains: [], exclude_domains: [], recency: '12m', language: ['zh'], authority: 'primary' },
    effort: { band: 'quick', band_v: 1, nodes_max: 6, cells_max: 2, waves_max: 5, allowed_depths: ['L0', 'L1'] },
    output: {
      shape: 'quick_answer',
      sections: ['answer', 'basis', 'limits'],
      length: { min, max, unit: 'words' },
      format: 'md',
      audience: '采购',
    },
    gates: { hitl1: 'none', hitl2: 'review', evidence_threshold: 'B', critic, claim_verification: critic === 'report' ? 'off' : 'on' },
    deviations: [],
  }
}

/** 记录字段（非对象/字段缺席 → undefined）。非 shared fieldOf：数组也按对象读、用 `key in` 判存在，shared 版排除数组。 */
const fieldOf = (value: unknown, key: string): unknown =>
  value !== null && typeof value === 'object' && key in value ? Reflect.get(value, key) : undefined

/** 回执的 present.path（嵌套两层；任一层缺席 → undefined）。 */
const presentPathOf = (record: unknown): unknown => fieldOf(fieldOf(record, 'present'), 'path')

/** manifest.files 里登记的路径清单（非数组/非对象条目跳过）。 */
const manifestFilePathsOf = (manifest: unknown): string[] => {
  const files: unknown = fieldOf(manifest, 'files')
  if (!Array.isArray(files)) return []
  const rows: readonly unknown[] = files
  return rows
    .map(row => (isRecord(row) && typeof row.path === 'string' ? row.path : ''))
    .filter(path => path !== '')
}

const T0 = Date.parse('2026-10-24T10:00:00+08:00')
const at = (value: { seq?: number } & Record<string, unknown>, t0 = T0): Record<string, unknown> => ({ ...value, time: t0 + (value.seq ?? 0) * 1000 })
const runNode = (script: string, args: readonly string[], env: Record<string, string | undefined>) =>
  spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env, timeout: 180_000 })
const env = () => scrubbedEnv({ DSH_HOME: HOME })

function writeSession(path: string, slug: string, cwd: string, presentPath: string, t0 = T0): void {
  const stamp = (value: { seq?: number } & Record<string, unknown>): Record<string, unknown> => at(value, t0)
  const head = stamp({ type: 'session', version: 4, id: 's', cwd, delegationDepth: 0, agentPreset: 'lead', seq: 0 })
  const ask1 = stamp({ type: 'tool/call', seq: 1, data: { turn: 1, callId: 'ask1', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'research_type', header: '研究类型', question: '这次研究按哪种类型立项？' }] }) } })
  const write = stamp({ type: 'tool/call', seq: 2, data: { turn: 1, callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: `drt_${slug}/question.md`, content: '# Q' }) } })
  const ask2 = stamp({ type: 'tool/call', seq: 3, data: { turn: 1, callId: 'ask2', name: 'ask_user_question', arguments: JSON.stringify({ questions: [{ id: 'hitl2_delivery', header: '交付审阅（HITL2）', question: `按现稿定稿？drt_${slug}` }] }) } })
  const reply = stamp({ type: 'tool/result', seq: 4, data: { turn: 1, step: 1, message: { role: 'tool', source: { kind: 'tool', callId: 'ask2' }, toolCallId: 'ask2', content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'hitl2_delivery', selected: ['按现稿定稿（Recommended）'] }] }) }], isError: false, id: 'r1' } } })
  const present = stamp({ type: 'deliverables/presented', seq: 5, data: { turn: 1, callId: 'p1', files: [{ path: presentPath }] } })
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, [head, ask1, write, ask2, reply, present].map(e => JSON.stringify(e)).join('\n') + '\n')
}

function writeBundle(slug: string, presentPath: string, finalText = '# v1\n\nclean\n', runHead = '- contract: 2026-10-23', type = 'quick_factual') {
  const bundle = join(WS, `drt_${slug}`)
  mkdirSync(join(bundle, 'final'), { recursive: true })
  writeFileSync(join(bundle, 'run.md'), `# Run\n\n${runHead}\n- phase: delivery\n- next: none\n`)
  writeFileSync(join(bundle, 'question.md'), `# Q\n\n## 研究类型\n\n${type}\n\n## Decisions（append-only，最新在上）\n\n- 2026-10-24 HITL2 定稿（delta: 新增；agent interpretation: 按现稿交付）\n`)
  writeFileSync(join(bundle, 'final.md'), finalText)
  writeFileSync(join(bundle, 'final', 'v1.md'), finalText)
  writeFileSync(join(bundle, 'review.md'), '# Review\n\nreadiness: PASS\n')
  writeFileSync(join(bundle, 'audit.md'), `# Evidence Audit — drt_${slug}（2026-10-24T02:00:00.000Z）\n\n## 概要\n\n| 检查 | 结果 |\n|---|---|\n| 发现 | CRITICAL 0 · MAJOR 0 · INFO 0 |\n\n## CRITICAL（伪造链接 / 溯源断链）\n\n（无）\n\n## MAJOR（契约不符 / 转写不符）\n\n（无）\n`)
  const sessions = join(TEMP, 'sessions', slug)
  writeSession(join(sessions, 'sess', 'session.v4.jsonl'), slug, WS, presentPath)
  return { bundle, sessions }
}

function accept(bundle: string, sessions: string, extra: readonly string[] = []) {
  return runNode(CLI, [bundle, '--sessions', sessions, ...extra], env())
}

function bundleContents(dir: string): Record<string, string> {
  return Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => {
      const path = join(entry.parentPath, entry.name)
      return [path.slice(dir.length + 1), readFileSync(path, 'utf8')] as [string, string]
    }).sort(([a], [b]) => a.localeCompare(b)))
}

/** claim 契约夹具：claims/verdicts + 一个 critic child 会话（preset/depth/parent + 逐字正文）。 */
function writeClaimFixtures(bundle: string, sessions: string, { verdict = 'supported' }: { verdict?: string } = {}): void {
  mkdirSync(join(sessions, 'group'), { recursive: true })
  renameSync(join(sessions, 'sess'), join(sessions, 'group', 's'))
  const claimText = 'X 在 2026 年降到 0.28 美元'
  const final = `# v1\n\n${claimText}。\n`
  writeFileSync(join(bundle, 'final.md'), final)
  writeFileSync(join(bundle, 'final', 'v1.md'), final)
  const reviewFixture = claimReviewFixture({ finalText: final, finalRef: 1 })
  writeFileSync(join(bundle, 'review.md'), reviewFixture.reviewText)
  writeFileSync(join(bundle, 'final', 'readable-v1.md'), [
    '# 读者版 — drt_claims',
    '',
    '> 对应 canonical: final/v1.md；以 canonical 为准。',
    '',
    '## 结论',
    'X 在 2026 年降价。',
    '## 为什么',
    '一手来源与独立来源一致。',
    '## 这对你意味着什么',
    '采购成本假设可以下调。',
    '## 什么会改变这个结论',
    '出现新的一手价目或口径变化。',
    '## 目前不能判断',
    '长期价格走势。',
    '## 依据与延伸',
    '依据与延伸见 canonical。',
    '',
  ].join('\n'))
  mkdirSync(join(bundle, 'review'), { recursive: true })
  writeFileSync(join(bundle, 'review', 'readiness.json'), reviewFixture.declarationText)
  writeFileSync(join(bundle, 'review', 'claims.json'), `${JSON.stringify({
    version: 2,
    finalRef: 1,
    claims: [{ id: 'C1', text: claimText, critical: true, urls: ['https://a.example/x'] }],
  }, null, 2)}\n`)
  const item = { claim_id: 'C1', verdict, quote: '0.28 美元', reason: '原文一致', rechecked_urls: ['https://a.example/x'], source_tier_ok: true }
  const raw = JSON.stringify([item])
  const verdicts = verdict === 'supported'
    ? [{ ...item, batch: 0 }]
    : []
  writeFileSync(join(bundle, 'review', 'verdicts-r1.json'), `${JSON.stringify({
    version: 1,
    round: 1,
    batches: [{ session: 'kid1', preset: 'critic', depth: 1, raw: verdict === 'supported' ? raw : '[]' }],
    verdicts,
  }, null, 2)}\n`)
  const child = join(sessions, 'children', 'kid1')
  mkdirSync(child, { recursive: true })
  const head = at({ type: 'session', version: 4, id: 'kid1', cwd: WS, delegationDepth: 1, agentPreset: 'critic', parentSession: 's', origin: 'subagent', seq: 0 })
  const call = at({ type: 'tool/call', seq: 1, data: { turn: 1, callId: 'c1', name: 'read', arguments: '{}' } })
  const msg = at({ type: 'assistant/message', seq: 2, data: { turn: 1, step: 1, message: { role: 'assistant', content: [{ type: 'text', text: verdict === 'supported' ? raw : '[]' }] } } })
  writeFileSync(join(child, 'session.v4.jsonl'), [head, call, msg].map(e => JSON.stringify(e)).join('\n') + '\n')
}

try {
  mkdirSync(HOME, { recursive: true })
  mkdirSync(WS, { recursive: true })

  // ① 绝对 present（bundle 内）→ 归一 + 两次绿
  {
    const { bundle, sessions } = writeBundle('x', '')
    // 重写会话里的 present 为 bundle 内绝对路径（vendor 真实语义）
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'x', WS, join(bundle, 'final', 'v1.md'))
    const first = accept(bundle, sessions)
    check(first.status === 0, '① 绝对 present：run-accept 绿', first.stdout + first.stderr)
    const delivered = readJsonRecord(join(bundle, 'delivered.json'))
    check(presentPathOf(delivered) === 'drt_x/final/v1.md', '① 回执 present 归一为 drt_x/final/v1.md', JSON.stringify(fieldOf(delivered, 'present')))
    check(readFileSync(join(bundle, 'acceptance.md'), 'utf8').includes('drt_x/final/v1.md'), '① acceptance 用相对标签')
    check(!JSON.stringify(delivered).includes(WS), '① 回执不含本机绝对路径')
    check(runNode(HYGIENE, [bundle], env()).status === 0, '① path-hygiene 干净')
    check(runNode(SECRET, [bundle], env()).status === 0, '① secret-scan 干净')
    const firstManifest = readJsonRecord(join(bundle, 'manifest.json'))
    check(manifestFilePathsOf(firstManifest).includes('delivered.json'), '① manifest 登记 delivered.json')
    const second = accept(bundle, sessions)
    check(second.status === 0, '② 同一 bundle 第二次 run-accept 仍绿（幂等）', second.stdout + second.stderr)
  }

  // ②b --no-write = 真只读；未知参数必须红（此前 --no-write 被静默忽略，实际已写盘）
  {
    const { bundle, sessions } = writeBundle('dry', '')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'dry', WS, join(bundle, 'final', 'v1.md'))
    const dry = accept(bundle, sessions, ['--no-write'])
    check(dry.status === 0, '②b --no-write 预检绿', dry.stdout.slice(-300))
    check(!existsSync(join(bundle, 'delivered.json')) && !existsSync(join(bundle, 'acceptance.md')) && !existsSync(join(bundle, 'node-gate.md')), '②b --no-write 不写 bundle')
    const typo = accept(bundle, sessions, ['--no-writee'])
    check(typo.status === 2 && /未知参数/.test(typo.stderr), '②b 未知参数 exit 2 并点名', typo.stderr.slice(-300))
    check(!existsSync(join(bundle, 'delivered.json')), '②b 未知参数不写回执')
  }

  // 旧档协议不适用不是协议验证：伪造 gates 不得让验收省略 review / verdict。
  {
    const { bundle, sessions } = writeBundle('legacy-forged', '')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'legacy-forged', WS, join(bundle, 'final', 'v1.md'))
    rmSync(join(bundle, 'run.md'))
    rmSync(join(bundle, 'review.md'))
    writeFileSync(join(bundle, 'protocol.json'), JSON.stringify({ approval_basis: 'auto', gates: { critic: 'none', claim_verification: 'off' } }))
    const before = bundleContents(bundle)
    const result = accept(bundle, sessions)
    const output = result.stdout + result.stderr
    check(result.status === 1, '旧档伪造 gates：验收红', output)
    check(/node-gate 预检/.test(output) && /verdict-audit 预检/.test(output), '旧档伪造 gates：仍执行 review 和 verdict 审查', output)
    check(!/--no-review 显式跳过/.test(output), '旧档伪造 gates：不跳过 review', output)
    check(!/claim 裁决按 protocol.gates 豁免/.test(output), '旧档伪造 gates：不采信自免', output)
    check(JSON.stringify(bundleContents(bundle)) === JSON.stringify(before), '旧档伪造 gates：红跑不改 bundle')

    writeFileSync(join(bundle, 'protocol.json'), JSON.stringify({ approval_basis: 'auto', gates: { critic: 'light', claim_verification: 'on' } }))
    const lightBefore = bundleContents(bundle)
    const light = accept(bundle, sessions)
    check(/protocol-audit 协议强审/.test(light.stdout) && /verdict-audit 预检/.test(light.stdout), '旧档伪造 light：强制核验失败后恢复 verdict', light.stdout + light.stderr)
    check(light.status === 1 && JSON.stringify(bundleContents(bundle)) === JSON.stringify(lightBefore), '旧档伪造 light：红跑不改 bundle', light.stdout + light.stderr)

    rmSync(join(bundle, 'protocol.json'))
    writeFileSync(join(bundle, 'review.md'), '# Review\n\nreadiness: PASS\n')
    const legacy = accept(bundle, sessions, ['--no-write'])
    check(/protocol-audit: 不适用/.test(legacy.stdout) && /verdict-audit 预检/.test(legacy.stdout) && !/protocol-audit 协议强审/.test(legacy.stdout), '无协议旧档保留不适用和原有审查', legacy.stdout + legacy.stderr)
    const legacyMachine = runNode(join(ROOT, 'checks', 'run-gates', 'protocol-audit.ts'), [bundle, '--require', '--no-write', '--json'], env())
    check(legacyMachine.status === 1 && legacyMachine.stdout === '' && /no-protocol|无完整协议对象/.test(legacyMachine.stderr), '旧档强制机器审核无协议必须失败，不返回不适用成功对象', legacyMachine.stdout + legacyMachine.stderr)
    const legacyProtocol = { ...quickProtocolOf(300, 600, 'report'), schema: 1, approval_basis: 'card', gates: { ...quickProtocolOf(300, 600, 'report').gates, hitl1: 'protocol_projection', critic: 'none', claim_verification: 'off' } }
    writeFileSync(join(bundle, 'protocol.json'), JSON.stringify(legacyProtocol))
    writeFileSync(join(bundle, 'question.md'), `${readFileSync(join(bundle, 'question.md'), 'utf8').replace('## Decisions（append-only，最新在上）', '## Decisions（append-only，最新在上）\n\n- 2026-11-13 HITL1 定稿（protocol: v1；agent interpretation: 按方案启动）')}\n## 研究方法（本次实际采用）\n\n- 采用: 事实核查\n\n${projectionOf(legacyProtocol)}\n`)
    for (const file of [join(bundle, 'final.md'), join(bundle, 'final', 'v1.md')]) writeFileSync(file, `${readFileSync(file, 'utf8')}\n## answer\n\nok\n\n## basis\n\nb1\n\n## limits\n\nl1\n`)
    const legacyExempt = accept(bundle, sessions, ['--no-write'])
    check(/PASS protocol-audit 协议强审.*exit=0/.test(legacyExempt.stdout) && /claim 裁决按 protocol.gates 豁免/.test(legacyExempt.stdout) && /--no-review 显式跳过/.test(legacyExempt.stdout) && legacyExempt.status === 1, '兼容旧场经同一强审对象允许自免；机械 present 仍红，不证明审批或审查实际发生', legacyExempt.stdout + legacyExempt.stderr)
  }

  // ③ present 指向 bundle 外 → 预检红、不写回执
  {
    const { bundle, sessions } = writeBundle('outside', '')
    const outside = join(TEMP, 'elsewhere', 'drt_outside', 'final', 'v1.md')
    mkdirSync(dirname(outside), { recursive: true })
    writeFileSync(outside, '# v1\n')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'outside', WS, outside)
    const result = accept(bundle, sessions)
    check(result.status === 1, '③ bundle 外 present：预检红', result.stdout.slice(-400))
    check(!existsSync(join(bundle, 'delivered.json')) && !existsSync(join(bundle, 'acceptance.md')), '③ 红跑不写回执')
  }

  // ④ final 含高置信凭据 → secret-scan 红、不写回执
  {
    const key = 'sk-' + 'a'.repeat(32)
    const { bundle, sessions } = writeBundle('secret', '', `# v1\n\n${key}\n`)
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'secret', WS, join(bundle, 'final', 'v1.md'))
    const result = accept(bundle, sessions)
    check(result.status === 1, '④ 交付物含 sk-：预检红', result.stdout.slice(-400))
    check(!existsSync(join(bundle, 'delivered.json')) && !existsSync(join(bundle, 'acceptance.md')), '④ 红跑不写回执')
    check(!result.stdout.includes(key), '④ 扫描输出不回显凭据原文')
  }

  // ⑪ 派生件 symlink：run-accept 必须拒绝写穿，外部文件逐字节不变
  {
    const { bundle, sessions } = writeBundle('symlink', '', '# v1\n\nclean\n')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'symlink', WS, join(bundle, 'final', 'v1.md'))
    const outside = join(TEMP, 'outside-target.txt')
    writeFileSync(outside, 'ORIGINAL\n')
    symlinkSync(outside, join(bundle, 'acceptance.md'))
    const result = accept(bundle, sessions)
    check(result.status === 1, '⑪ acceptance.md symlink：run-accept 拒绝并 exit 1', result.stdout.slice(-500))
    check(/REFUSE|symlink/.test(result.stdout + result.stderr), '⑪ 红项点名 symlink/REFUSE', result.stdout.slice(-500))
    check(readFileSync(outside, 'utf8') === 'ORIGINAL\n', '⑪ 外部文件逐字节不变')
    check(!existsSync(join(bundle, 'delivered.json')), '⑪ 拒绝写穿后不写回执')
  }

  // ⑪b 门禁派生件 audit.md symlink：evidence-audit --write 必须拒绝写穿
  {
    const { bundle, sessions } = writeBundle('symlink-audit', '', '# v1\n\nclean\n')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'symlink-audit', WS, join(bundle, 'final', 'v1.md'))
    const outside = join(TEMP, 'outside-audit.txt')
    writeFileSync(outside, 'ORIGINAL-AUDIT\n')
    rmSync(join(bundle, 'audit.md'), { force: true })
    symlinkSync(outside, join(bundle, 'audit.md'))
    const result = runNode(EVIDENCE, [bundle, '--sessions', sessions, '--write'], env())
    check(result.status === 1, '⑪b audit.md symlink：evidence-audit 拒绝并 exit 1', result.stdout + result.stderr)
    check(/REFUSE|symlink/.test(result.stdout + result.stderr), '⑪b 红项点名 symlink/REFUSE', result.stdout + result.stderr)
    check(readFileSync(outside, 'utf8') === 'ORIGINAL-AUDIT\n', '⑪b 外部文件逐字节不变')
  }

  // ⑥ 整数契约：run.md 无 contract，只有 schema + created → 日期取 created、manifest 记版本
  {
    const { bundle, sessions } = writeBundle('schema2', '', '# v1\n\n## answer\n\nok\n\n## basis\n\nb1\n\n## limits\n\nl1\n', '- schema: 2\n- created: 2026-11-13')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'schema2', WS, join(bundle, 'final', 'v1.md'), Date.parse('2026-11-13T10:00:00+08:00'))
    // schema 在场即现行契约：protocol 审计不再按 created 日期豁免，补齐最小合规 Protocol。
    const protocol = quickProtocolOf(300, 600, 'report')
    writeFileSync(join(bundle, 'protocol.json'), `${JSON.stringify(protocol, null, 2)}\n`)
    writeFileSync(join(bundle, 'question.md'), `${readFileSync(join(bundle, 'question.md'), 'utf8')}\n## 研究方法（本次实际采用）\n\n- 采用: 事实核查（自动采用）\n\n${projectionOf(protocol)}\n`)
    const auditCli = join(ROOT, 'checks', 'run-gates', 'protocol-audit.ts')
    const machine = runNode(auditCli, [bundle, '--no-write', '--require', '--json'], env())
    let machineResult: unknown = null
    try { machineResult = JSON.parse(machine.stdout) } catch { /* malformed output is a failed assertion */ }
    check(machine.status === 0 && isRecord(machineResult) && machineResult.version === 1 && isRecord(machineResult.protocol) && fieldOf(fieldOf(machineResult.protocol, 'gates'), 'critic') === 'report', '协议强审机器结果绑定已审协议', machine.stdout + machine.stderr)
    for (const flags of [['--json'], ['--json', '--require'], ['--json', '--no-write'], ['--json', '--require', '--no-write', '--write']]) {
      const badFlags = runNode(auditCli, [bundle, ...flags], env())
      check(badFlags.status === 2 && badFlags.stdout.trim() === '' && /--json/.test(badFlags.stderr), `协议机器输出拒绝无效组合 ${flags.join(' ')}`, badFlags.stdout + badFlags.stderr)
    }

    // 父进程若自行读取协议，用伪造 A 替代；真实审计子进程仍只能读取盘上 B。
    const preload = join(TEMP, 'protocol-parent-read.mjs')
    const fake = JSON.stringify({ ...protocol, gates: { ...protocol.gates, critic: 'none', claim_verification: 'off' } })
    writeFileSync(preload, [
      "import fs from 'node:fs'",
      "import { syncBuiltinESMExports } from 'node:module'",
      'const original = fs.readFileSync',
      `const target = ${JSON.stringify(join(bundle, 'protocol.json'))}`,
      `const fake = ${JSON.stringify(fake)}`,
      "fs.readFileSync = function(path, options) { if (process.argv[1]?.endsWith('/run-accept.ts') && String(path) === target) { process.stderr.write('PARENT_PROTOCOL_INJECTED\\n'); return fake } return original.call(this, path, options) }",
      'syncBuiltinESMExports()',
    ].join('\n'))
    const raced = runNode(CLI, [bundle, '--sessions', sessions, '--no-write'], scrubbedEnv({ DSH_HOME: HOME, NODE_OPTIONS: `--import ${preload}` }))
    const racedOutput = raced.stdout + raced.stderr
    check(/protocol-audit 协议强审.*exit=0/.test(racedOutput), '不同读取快照：强审确实成功', racedOutput)
    check(/claim 裁决按 protocol.gates 豁免/.test(racedOutput) && !/verdict-audit 预检/.test(racedOutput), '不同读取快照：使用已审 report 策略而非回退 full', racedOutput)
    check(/node-gate 预检/.test(racedOutput) && !/--no-review 显式跳过/.test(racedOutput), '不同读取快照：保留已审协议的 review', racedOutput)

    // 仅污染 run-accept 的机器强审返回，不影响同场景的默认协议预检。
    const corruptPreload = join(TEMP, 'protocol-machine-output.mjs')
    writeFileSync(corruptPreload, [
      "import cp from 'node:child_process'",
      "import { syncBuiltinESMExports } from 'node:module'",
      'const original = cp.spawnSync',
      "cp.spawnSync = function(command, args, options) { const result = original.call(this, command, args, options); if (process.argv[1]?.endsWith('/run-accept.ts') && args?.includes('--json')) { process.stderr.write('MACHINE_OUTPUT_INJECTED\\n'); if (process.env.MACHINE_FAULT === 'malformed') result.stdout = '{'; else if (process.env.MACHINE_FAULT === 'invalid-gates') result.stdout = JSON.stringify({version:1,protocol:{approval_basis:'auto',gates:{critic:'bogus',claim_verification:'off'}}}); else result.status = 2 } return result }",
      'syncBuiltinESMExports()',
    ].join('\n'))
    for (const fault of ['malformed', 'invalid-gates', 'exit2']) {
      const before = bundleContents(bundle)
      const rejected = runNode(CLI, [bundle, '--sessions', sessions, '--no-write'], scrubbedEnv({ DSH_HOME: HOME, NODE_OPTIONS: `--import ${corruptPreload}`, MACHINE_FAULT: fault }))
      const out = rejected.stdout + rejected.stderr
      check(/MACHINE_OUTPUT_INJECTED/.test(out), `机器强审 ${fault} 故障确实注入`, out)
      check(/protocol-audit 预检.*exit=0/.test(out) && /protocol-audit 协议强审/.test(out), `机器强审 ${fault} 默认预检成功且强审执行`, out)
      check(/verdict-audit 预检/.test(out) && !/claim 裁决按 protocol.gates 豁免/.test(out) && !/--no-review 显式跳过/.test(out), `机器强审 ${fault} 不得授权自免`, out)
      check(JSON.stringify(bundleContents(bundle)) === JSON.stringify(before), `机器强审 ${fault} 不写 bundle`)
    }
    const result = accept(bundle, sessions)
    check(result.status === 0, '⑥ schema run：run-accept 绿', result.stdout.slice(-400))
    check(/protocol-audit 协议强审.*exit=0/.test(result.stdout), '⑥ 已适用协议的策略也经过强制审计', result.stdout)
    const manifest = readJsonRecord(join(bundle, 'manifest.json'))
    check(fieldOf(manifest, 'schema') === 2, '⑥ manifest 记 schema=2', JSON.stringify(fieldOf(manifest, 'schema')))
    check(fieldOf(manifest, 'contract') === '2026-11-13', '⑥ manifest 日期取 created（不是空串）', JSON.stringify(fieldOf(manifest, 'contract')))
    check(presentPathOf(readJsonRecord(join(bundle, 'delivered.json'))) === 'drt_schema2/final/v1.md', '⑥ schema run 回执 present 相对化')
    // repair × 整数契约：把回执写坏成绝对路径后再修——repair 也走 evidence-audit，必须赶在补证据之前。
    const deliveredPath = join(bundle, 'delivered.json')
    const badReceipt = readJsonRecord(deliveredPath)
    const badPresent = fieldOf(badReceipt, 'present')
    const nextPresent = { ...(isRecord(badPresent) ? badPresent : {}), path: join(bundle, 'final', 'v1.md') }
    writeFileSync(deliveredPath, `${JSON.stringify({ ...badReceipt, present: nextPresent }, null, 2)}\n`)
    writeFileSync(join(bundle, 'acceptance.md'), '# Acceptance\n')
    const repaired = accept(bundle, sessions, ['--repair'])
    check(repaired.status === 0, '⑥ repair × schema 仍绿', repaired.stdout.slice(-400))
    check(presentPathOf(readJsonRecord(deliveredPath)) === 'drt_schema2/final/v1.md', '⑥ repair 后 schema present 相对化')
    check(fieldOf(readJsonRecord(join(bundle, 'manifest.json')), 'schema') === 2, '⑥ repair 不动 manifest 的 schema 快照')

    // schema-scan CLI 的绿面：在验收后补齐"完整 run"必备件（验收前的证据会触发 evidence-audit 对账，
    // 与本断言无关），再让真 CLI 判一次新契约。验收后交付段必须有回执指针（D28）。
    writeFileSync(join(bundle, 'topics.md'), '# Topics\n')
    writeFileSync(join(bundle, 'findings.md'), '# Findings\n')
    writeFileSync(join(bundle, 'run.md'), `${readFileSync(join(bundle, 'run.md'), 'utf8').trimEnd()}\n- delivered: v1\n`)
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    writeFileSync(join(bundle, 'evidence', 'e1.md'), '---\nsource_url: https://example.com\nretrieved_at: 2026-10-24\nquality: A\nfound_by: scout\nsupports: F1\nsource_tier: primary\npublisher: example.com\n---\n\n> quote\n\n解读\n')
    const scan = runNode(SCHEMA_SCAN, [bundle], env())
    check(scan.status === 0 && /契约期 2026-11-13/.test(scan.stdout), '⑥ schema-scan CLI 认新契约（契约期 = created）', (scan.stdout || '').split('\n').slice(-3).join(' | '))
  }

  // ⑤ --repair：旧回执绝对 present → 修后仍绿
  {
    const { bundle, sessions } = writeBundle('repair', '', '# v1\n\nclean\n')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'repair', WS, join(bundle, 'final', 'v1.md'))
    writeFileSync(join(bundle, 'delivered.json'), JSON.stringify({
      version: 1,
      slug: 'drt_repair',
      acceptedAt: '2026-10-24T02:00:00.000Z',
      gate: { status: 'PASS', exit: 0 },
      final: { version: 1, sha256: createHash('sha256').update(readFileSync(join(bundle, 'final', 'v1.md'))).digest('hex') },
      audit: { critical: 0, sha256: createHash('sha256').update(readFileSync(join(bundle, 'audit.md'))).digest('hex') },
      present: { path: join(bundle, 'final', 'v1.md'), callId: 'old', version: 1 },
    }, null, 2) + '\n')
    writeFileSync(join(bundle, 'acceptance.md'), '# Acceptance\n')
    writeFileSync(join(bundle, 'node-gate.md'), '# Gate\n')
    const result = accept(bundle, sessions, ['--repair'])
    check(result.status === 0, '⑤ --repair 后 run-accept 绿', result.stdout.slice(-400))
    const delivered = readJsonRecord(join(bundle, 'delivered.json'))
    check(presentPathOf(delivered) === 'drt_repair/final/v1.md', '⑤ repair 后 present 相对化', JSON.stringify(fieldOf(delivered, 'present')))
    check(runNode(HYGIENE, [bundle], env()).status === 0, '⑤ repair 后 path-hygiene 干净')
  }
  // ⑦ claim 契约：claims/verdicts + child 会话齐 → 绿，裁决报告落 review/
  {
    const { bundle, sessions } = writeBundle('claims', '', '# v1\n\nclean\n', '- schema: 2\n- created: 2026-11-13', '探索性全景')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'claims', WS, join(bundle, 'final', 'v1.md'), Date.parse('2026-11-13T10:00:00+08:00'))
    writeClaimFixtures(bundle, sessions)
    const protocol = { ...quickProtocolOf(1, 1000, 'claim'), approval_basis: 'card', gates: { ...quickProtocolOf(1, 1000, 'claim').gates, hitl1: 'protocol_projection' } }
    writeFileSync(join(bundle, 'protocol.json'), `${JSON.stringify(protocol, null, 2)}\n`)
    writeFileSync(join(bundle, 'question.md'), `${readFileSync(join(bundle, 'question.md'), 'utf8').replace('## Decisions（append-only，最新在上）', '## Decisions（append-only，最新在上）\n\n- 2026-11-13 HITL1 定稿（protocol: v1；agent interpretation: 按方案启动）')}\n## 研究方法（本次实际采用）\n\n- 采用: 事实核查\n\n${projectionOf(protocol)}\n`)
    for (const file of [join(bundle, 'final.md'), join(bundle, 'final', 'v1.md')]) {
      writeFileSync(file, `${readFileSync(file, 'utf8')}\n## answer\n\nok\n\n## basis\n\nb1\n\n## limits\n\nl1\n`)
    }
    writeFileSync(
      join(bundle, 'review', 'readiness.json'),
      claimReviewFixture({ finalText: readFileSync(join(bundle, 'final', 'v1.md'), 'utf8'), finalRef: 1 }).declarationText,
    )
    const result = accept(bundle, sessions)
    check(result.status === 0, '⑦ claim 契约齐：run-accept 绿', result.stdout.slice(-500))
    check(existsSync(join(bundle, 'review', 'verdict-audit-r1.md')), '⑦ verdict-audit 报告落 review/verdict-audit-r1.md')
    check(readFileSync(join(bundle, 'review', 'verdict-audit-r1.md'), 'utf8').includes('有结论性裁决 1'), '⑦ 报告记录覆盖计数')
  }

  // ⑧ critical 没有裁决 → 预检红、不写回执
  {
    const { bundle, sessions } = writeBundle('gap', '', '# v1\n\nclean\n', '- schema: 2\n- created: 2026-10-24', '探索性全景')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'gap', WS, join(bundle, 'final', 'v1.md'))
    writeClaimFixtures(bundle, sessions, { verdict: 'none' })
    const result = accept(bundle, sessions)
    check(result.status === 1, '⑧ 覆盖缺口：预检红', result.stdout.slice(-500))
    check(/coverage-gap/.test(result.stdout + result.stderr), '⑧ 红项点名 coverage-gap')
    check(!existsSync(join(bundle, 'delivered.json')) && !existsSync(join(bundle, 'acceptance.md')), '⑧ 红跑不写回执')
  }

  // ⑨ --require 强制新契约面：非 quick_factual 无 claims → 红（epoch 尚未到，run-accept 侧仍豁免）
  {
    const { bundle, sessions } = writeBundle('noclaims', '', '# v1\n\nclean\n', '- schema: 2\n- created: 2026-10-24', '探索性全景')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'noclaims', WS, join(bundle, 'final', 'v1.md'))
    // schema 在场即现行契约：created 回拨不再让 verdict-audit 退化成「不适用」。
    const strict = runNode(VERDICT, [bundle, '--sessions', sessions, '--no-write'], env())
    check(strict.status === 1 && /no-claims/.test(strict.stdout), '⑨ schema 在场：created 回拨不得豁免 claims（no-claims 红）', strict.stdout.slice(-300))
    const forced = runNode(VERDICT, [bundle, '--sessions', sessions, '--no-write', '--require'], env())
    check(forced.status === 1 && /no-claims/.test(forced.stdout), '⑨ --require 强制：缺 claims → no-claims 红', forced.stdout.slice(-400))
  }

  // ⑩ protocol 契约（表达层补篇 / M2）：契约日后带有效 protocol → 绿 + protocol-audit.md；
  //    同形缺 protocol → 预检红（no-protocol），不写回执。
  {
    const quickProtocol = quickProtocolOf(300, 600, 'report')
    const T1 = Date.parse('2026-11-13T09:00:00+08:00')
    const { bundle, sessions } = writeBundle('proto', '', '# v1\n\n## answer\n\nok\n\n## basis\n\nb1\n\n## limits\n\nl1\n', '- schema: 2\n- created: 2026-11-13', 'quick_factual')
    writeSession(join(sessions, 'sess', 'session.v4.jsonl'), 'proto', WS, join(bundle, 'final', 'v1.md'), T1)
    writeFileSync(join(bundle, 'protocol.json'), `${JSON.stringify(quickProtocol, null, 2)}\n`)
    writeFileSync(join(bundle, 'question.md'), `${readFileSync(join(bundle, 'question.md'), 'utf8')}\n## 研究方法（本次实际采用）\n\n- 采用: 事实核查（自动采用）\n\n${projectionOf(quickProtocol)}\n`)
    const ok = accept(bundle, sessions)
    check(ok.status === 0, '⑩ 契约日后有效 protocol：run-accept 绿', ok.stdout.slice(-500))
    check(existsSync(join(bundle, 'protocol-audit.md')), '⑩ protocol-audit.md 落盘')
    check(/^v1 design_sha256=[0-9a-f]{64}$/m.test(readFileSync(join(bundle, 'protocol-audit.md'), 'utf8')), '⑩ 报告含 v1 版本指纹行')

    // 带 evidence 的 bundle：CLI 壳必须能走完证据扫描（BUG-340：壳缺 readdirSync/splitFrontmatter 时
    // 只在有 evidence 的真实 bundle 上崩，无证据夹具全绿——这正是它逃过本件旧夹具的原因）。
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    writeFileSync(join(bundle, 'evidence', 'e1.md'), '---\nsource_url: https://example.com\nretrieved_at: 2026-11-13\nquality: A\nfound_by: scout\nsupports: T1\nlens: official\n---\n\n> quote\n')
    const withEvidence = runNode(join(ROOT, 'checks', 'run-gates', 'protocol-audit.ts'), [bundle, '--no-write'], env())
    check(!/ReferenceError/.test(withEvidence.stdout + withEvidence.stderr), '⑩ 带 evidence：CLI 不用未定义符号', withEvidence.stdout.slice(-300))
    check(withEvidence.status === 0 || withEvidence.status === 1, '⑩ 带 evidence：CLI 返回判定而非崩溃', withEvidence.stdout.slice(-300))

    // 改一个字节 → protocol-changed 红（版本指纹不是装饰；CLI 级反证）。
    const mutated = readJsonRecord(join(bundle, 'protocol.json'))
    const mutatedOutput = fieldOf(mutated, 'output')
    const nextOutput = { ...(isRecord(mutatedOutput) ? mutatedOutput : {}), audience: 'CFO' }
    writeFileSync(join(bundle, 'protocol.json'), `${JSON.stringify({ ...mutated, output: nextOutput }, null, 2)}\n`)
    const drift = runNode(join(ROOT, 'checks', 'run-gates', 'protocol-audit.ts'), [bundle, '--no-write'], env())
    check(drift.status === 1 && /protocol-changed/.test(drift.stdout), '⑩ 改一个字节：protocol-changed 红', drift.stdout.slice(-300))

    const missing = writeBundle('proto-missing', '', '# v1\n\nclean\n', '- schema: 2\n- created: 2026-11-13', 'quick_factual')
    writeSession(join(missing.sessions, 'sess', 'session.v4.jsonl'), 'proto-missing', WS, join(missing.bundle, 'final', 'v1.md'), T1)
    const red = accept(missing.bundle, missing.sessions)
    check(red.status === 1, '⑩ 契约日后缺 protocol：预检红', red.stdout.slice(-500))
    check(/no-protocol/.test(red.stdout + red.stderr), '⑩ 红项点名 no-protocol')
    check(!existsSync(join(missing.bundle, 'delivered.json')) && !existsSync(join(missing.bundle, 'protocol-audit.md')), '⑩ 红跑不写回执/报告')
  }

  // ⑪ bundle_freeze_delivery 冻结见证：匹配写入 final.freezeCallId；哈希失配拒写回执
  {
    const { bundle, sessions } = writeBundle('frz', '', '# v1\n\nclean\n', '- contract: 2026-10-23', 'quick_factual')
    const finalPath = join(bundle, 'final', 'v1.md')
    const finalSha = createHash('sha256').update(readFileSync(finalPath)).digest('hex')
    const logPath = join(sessions, 'sess', 'session.v4.jsonl')
    const writeFreeze = (sha: string, callId: string): void => {
      writeSession(logPath, 'frz', WS, finalPath)
      const freezeCall = at({ type: 'tool/call', seq: 6, data: { turn: 1, callId, name: 'bundle_freeze_delivery', arguments: JSON.stringify({ bundle: 'drt_frz', version: 1 }) } })
      const freezeRes = at({
        type: 'tool/result',
        seq: 7,
        data: {
          turn: 1,
          step: 1,
          meta: { bundle: 'drt_frz', version: 1, freezeCallId: callId, finalSha256: sha },
          message: { role: 'tool', toolCallId: callId, content: [{ type: 'text', text: 'ok' }], isError: false },
        },
      })
      writeFileSync(logPath, `${readFileSync(logPath, 'utf8')}${JSON.stringify(freezeCall)}\n${JSON.stringify(freezeRes)}\n`)
    }

    writeFreeze('0'.repeat(64), 'frz-bad')
    const mismatch = accept(bundle, sessions)
    check(mismatch.status === 1 && /bundle_freeze_delivery/.test(mismatch.stdout + mismatch.stderr), '⑪ 冻结哈希失配：run-accept 红', (mismatch.stdout + mismatch.stderr).slice(-300))
    check(!existsSync(join(bundle, 'delivered.json')), '⑪ 冻结哈希失配：不写 delivered.json')

    writeFreeze(finalSha, 'frz-ok')
    const ok = accept(bundle, sessions)
    check(ok.status === 0, '⑪ 冻结哈希匹配：run-accept 绿', (ok.stdout + ok.stderr).slice(-300))
    const delivered = readJsonRecord(join(bundle, 'delivered.json'))
    check(fieldOf(fieldOf(delivered, 'final'), 'freezeCallId') === 'frz-ok', '⑪ delivered.json 记录 final.freezeCallId')
  }

} catch (error) {
  check(false, 'smoke 未抛异常', String(error))
} finally {
  if (failures.length === 0) rmSync(TEMP, { recursive: true, force: true })
  else console.error(`run-accept.e2e: 失败现场保留：${TEMP}`)
}

finish('（回执归一/幂等/外部 present/秘密/repair/整数契约 + schema-scan CLI + claim 契约绿/覆盖缺口红/--require 强制 + protocol 绿/缺工件红）')
