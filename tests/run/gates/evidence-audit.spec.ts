// evidence-audit 回归 — 溯源审计三断言（keyless，纯 .jsonl 夹具直调 auditBundle——
// tests/ 层禁子进程，zstd 路径由真实 bundle 的基线审计覆盖，不进 L0）。
// 红证形态：伪造 source_url / final 断链 / 反引号占位豁免 / 契约不符分级。
// 负例留证 2026-11-18：BUG-250 / BUG-251——删 lens 必填或值域闭集 → 对应用例红；还原 → 绿。
// 负例留证 2026-10-16：BUG-029——先写测试后实现，三条新测试全红（伪造链接清单多出 ev-enc/ev-mcp）。
//   注入①`urlsOf` 去容错解码副本（`[text, decodePct(text)]` → `[text]`）→ 13/14 红（编码形态回到伪造）；
//   注入②`isMcpTool` 恒 false（MCP 结果不进语料）→ 13/14 红（ev-mcp 判「域名与 URL 都未出现」）；
//   各自还原 → 16/16 绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, rmdirSync, writeFileSync, readFileSync, renameSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { auditBundle } from '../../../checks/lib/gates/evidence-audit-core.ts'
import { toolCall, toolResult } from '../../fixtures/events.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
// 运行时暂存区：走 .gitignore 既有 `_tmp/` 约定（临时区不是版本控制对象——曾以
// tests/.tmp-evidence-audit 落盘且被误提交，2026-10-12 卫生轮迁址并除名）。
const TMP = join(ROOT, 'tests', '_tmp', 'evidence-audit')

interface AuditStats {
  readonly evidence: number
  readonly gapCards: number
  readonly withFm: number
  readonly urlOk: number
  readonly urlTotal: number
  readonly srcFetched: number
  readonly srcNeverFetched: number
  readonly quoteOk: number
  readonly quoteTotal: number
  readonly quoteComposite: number
  readonly quoteBad: number
  readonly shortQuotes: number
  readonly finalRefs: number
  readonly finalBroken: number
  readonly critical: number
  readonly major: number
  readonly info: number
  readonly sessionFiles: number
  readonly windowFiles: number
  readonly windowSkipped: number
}

interface AuditFinding {
  readonly level: 'CRITICAL' | 'MAJOR' | 'INFO'
  readonly file: string
  readonly kind: string
  readonly detail: string
}

interface AuditResult {
  readonly findings: readonly AuditFinding[]
  readonly criticalCount: number
  readonly stats: AuditStats
  readonly report: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireNumber(obj: Record<string, unknown>, key: string): number {
  const val = obj[key]
  if (typeof val !== 'number') throw new Error(`audit stats.${key} must be a number`)
  return val
}

function runAudit(bundleDir: string, sessionsRoot: string): AuditResult {
  const raw = auditBundle(bundleDir, sessionsRoot)
  const rawStats: unknown = raw.stats
  if (!isRecord(rawStats)) throw new Error('auditBundle stats must be an object')
  return {
    findings: raw.findings,
    criticalCount: raw.criticalCount,
    report: raw.report,
    stats: {
      evidence: requireNumber(rawStats, 'evidence'),
      gapCards: requireNumber(rawStats, 'gapCards'),
      withFm: requireNumber(rawStats, 'withFm'),
      urlOk: requireNumber(rawStats, 'urlOk'),
      urlTotal: requireNumber(rawStats, 'urlTotal'),
      srcFetched: requireNumber(rawStats, 'srcFetched'),
      srcNeverFetched: requireNumber(rawStats, 'srcNeverFetched'),
      quoteOk: requireNumber(rawStats, 'quoteOk'),
      quoteTotal: requireNumber(rawStats, 'quoteTotal'),
      quoteComposite: requireNumber(rawStats, 'quoteComposite'),
      quoteBad: requireNumber(rawStats, 'quoteBad'),
      shortQuotes: requireNumber(rawStats, 'shortQuotes'),
      finalRefs: requireNumber(rawStats, 'finalRefs'),
      finalBroken: requireNumber(rawStats, 'finalBroken'),
      critical: requireNumber(rawStats, 'critical'),
      major: requireNumber(rawStats, 'major'),
      info: requireNumber(rawStats, 'info'),
      sessionFiles: requireNumber(rawStats, 'sessionFiles'),
      windowFiles: requireNumber(rawStats, 'windowFiles'),
      windowSkipped: requireNumber(rawStats, 'windowSkipped'),
    },
  }
}

/** 夹具暂存区清理（finally——对齐 node-gate.test 形态）：每个用例跑完必清，不依赖末位
 *  清理测试（此前仅 fixture 开头 rmSync，末段用例后 tests/_tmp/evidence-audit/ 留盘——
 *  2026-10-21 卫生轮 B7 统一两种卫生标准；进程被杀才可能留盘）。 */
const withTmpCleanup = <T>(fn: () => T): T => {
  try { return fn() } finally {
    rmSync(TMP, { recursive: true, force: true })
    try { rmdirSync(join(ROOT, 'tests', '_tmp')) } catch { /* 非空 = 并行他用，留给它 */}
  }
}

/** 造夹具：bundle（evidence + final）+ sessions（纯 .jsonl 工具事件）。 */
function fixture({ forged = false, brokenRef = false, derived = false } = {}) {
  rmSync(TMP, { recursive: true, force: true })
  const bundle = join(TMP, 'drt_fixture')
  const sessions = join(TMP, 'sessions', 'g1', 's1')
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  mkdirSync(sessions, { recursive: true })
  // 会话日志：一个 web_search 工具事件（call + result 都带真 URL；result 带可回溯文本）
  const realUrl = 'https://example.com/spec/xeon-4314'
  // 真实形态（2026-09-26 按真日志对齐，wire 正本 = tests/fixtures/events.ts）：call =
  // {callId,name,arguments(JSON 字符串)}；result = {message:{toolCallId,content:[{type:'text',
  // text}]}}——**result 不带工具名**，靠 callId 反查；web_fetch 成功时文本以
  // `Fetched <url> (HTTP 200)` 开头（失败则 `Error: …`）。
  const log = [
    JSON.stringify({ type: 'assistant/message', data: { text: '顺嘴提一句 https://example.com/mentioned-only（非工具事件——不应算数）' } }),
    // 本 run 立项写调用：真实 run 会话日志必含 bundle slug（语料窗过滤的锚点——件⑧）
    JSON.stringify(toolCall({ callId: 'w0', name: 'write', arguments: { path: 'drt_fixture/question.md', content: '# Q' } })),
    JSON.stringify(toolCall({ callId: 'c1', name: 'web_fetch', arguments: { url: realUrl } })),
    JSON.stringify(toolResult({ callId: 'c1', text: `Fetched ${realUrl} (HTTP 200)\n\nSPECrate2017_int_base = 228 见 ${realUrl}` })),
    JSON.stringify(toolCall({ callId: 'c2', name: 'web_fetch', arguments: { url: 'https://blog.example.org/post-x' } })),
    JSON.stringify(toolResult({ callId: 'c2', text: 'Fetched https://blog.example.org/post-x (HTTP 200)\n\n博客全文 https://blog.example.org/post-x' })),
  ].join('\n')
  writeFileSync(join(sessions, 'session.v4.jsonl'), log)
  // 证据文件 A：契约完整 + URL 可溯源 + 摘录可回溯
  const urlA = forged ? 'https://forged.example.com/never-fetched' : realUrl
  writeFileSync(join(bundle, 'evidence', 'ev-a.md'), `---\nsource_url: ${urlA}\nretrieved_at: 2026-09-25\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n\n# A\n\n## 原文摘录\n\n> SPECrate2017_int_base = 228 见 ${realUrl}\n\n## 解读\n\n初步判断。\n`)
  // 证据文件 B：无 frontmatter（存量散文式）——契约不符 MAJOR；正文 URL 可溯源
  // derived=true → 同域但路径是派生态（域名抓过、该路径没抓过）——应判 MAJOR「仅域名可溯源」，不是伪造
  const urlB = derived ? 'https://blog.example.org/post-y-never-fetched' : 'https://blog.example.org/post-x'
  writeFileSync(join(bundle, 'evidence', 'ev-b.md'), `# B（散文式存量）\n\n来源：${urlB}\n`)
  // final：A 引用正常；按需断链；头部占位说明（反引号内——豁免）
  const broken = brokenRef ? '\n结论X [来源: evidence/not-exist.md]' : ''
  writeFileSync(join(bundle, 'final.md'), `# Final\n\n格式说明：每条附 \`[来源: evidence/xx.md]\`。\n\n结论 [来源: evidence/ev-a.md]${broken}\n`)
  writeFileSync(join(bundle, 'topics.md'), '# Topics\n\n## T1: fixture\n\n- scope_role: primary\n- lenses: [official]\n')
  return { bundle, sessions, realUrl }
}

// 负例留证 2026-12-01：BUG-502——analyst 把**图表标签**（benchmark 图为图片，不在 web_fetch
// 文本语料内）当摘录引文写进 `## 原文摘录`（真实 run drt_gaming-gpu-flagship-pick 实抓：GN 图表
// 命名被 `>` 引用 → 覆盖率 0.00）。红配方：覆盖率判据从 shingle 比对退回 contains-only 或阈值
// 降到 0 → 本例变绿即放宽。
test('BUG-502：图表标签转写进摘录引文（语料无此文本）→ MAJOR 转写不符', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const labelQuote = 'FFXIV Dawntrail (4K_Maximum)'
  writeFileSync(join(bundle, 'evidence', 'ev-chart.md'), `---\nsource_url: https://example.com/spec/xeon-4314\nretrieved_at: 2026-09-25\nquality: B\nfound_by: analyst\nsupports: T1\nlens: quant\nsource_tier: secondary\npublisher: example.com\n---\n\n# 图表卡\n\n## 原文摘录\n\n> ${labelQuote}\n\n## 解读\n\n图表标签转写。\n`)
  const r = runAudit(bundle, sessions)
  const hit = r.findings.filter(f => f.kind === '转写不符' && f.file === 'ev-chart.md')
  assert.equal(hit.length, 1, '语料里找不到的图表标签引文必须 MAJOR 转写不符')
  const hit0 = hit[0]
  assert.ok(hit0 !== undefined)
  assert.match(hit0.detail, /覆盖率仅 0\.00/)
}) })

test('干净 bundle：URL 全溯源、摘录回溯、final 链完整、无 CRITICAL', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const r = runAudit(bundle, sessions)
  assert.equal(r.criticalCount, 0, `不应有 CRITICAL：${JSON.stringify(r.findings)}`)
  assert.equal(r.stats.urlTotal, 2, '两份证据各一个声称 URL')
  assert.equal(r.stats.urlOk, 2, '两个 URL 都在 web 工具事件里（A 的 spec + B 的 blog）')
  assert.equal(r.stats.srcFetched, 1, 'A 的 source_url 真抓过（web_fetch 成功）')
  assert.equal(r.stats.srcNeverFetched, 0, '干净夹具里没有"声明却没抓"的 source_url')
}) })

test('gap 缺口卡（source_url/publisher=none）→ 不算证据、不报 CRITICAL / 值域非法，stats 另计 gapCards', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const gapCard = [
    '---', 'source_url: none', 'retrieved_at: 2026-09-25', 'quality: C', 'found_by: analyst', 'supports: T1',
    'lens: official', 'source_tier: primary', 'publisher: none', '---', '',
    '# 缺口卡：T1 未找到原文', '', '本卡不承载任何结论（显式缺口记录）。', '',
    '## 已尝试检索与缺口说明', '', '已试，未得。', '',
  ].join('\n')
  writeFileSync(join(bundle, 'evidence', 'ev-gap.md'), gapCard)
  const r = runAudit(bundle, sessions)
  assert.equal(r.criticalCount, 0, `合法 gap 卡不得报 CRITICAL：${JSON.stringify(r.findings)}`)
  assert.equal(r.findings.filter(f => f.file === 'ev-gap.md').length, 0, 'gap 卡不参与 URL/引文/值域对账')
  assert.equal(r.stats.evidence, 2, '证据数不把 gap 卡算进去')
  assert.equal(r.stats.gapCards, 1, 'gap 卡另计')
  assert.match(r.report, /\| 缺口卡 \| 1 份/)
}) })

test('B 的正文 URL 不在语料 → 伪造链接 CRITICAL（URL 溯源只认工具事件）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  // 显式拿掉 blog 的工具事件（模拟"模型口述过但从未真取"）
  const logPath = join(sessions, 'session.v4.jsonl')
  writeFileSync(logPath, readFileSync(logPath, 'utf8').split('\n').filter(l => !l.includes('blog.example.org/post-x')).join('\n'))
  const r = runAudit(bundle, sessions)
  const forged = r.findings.filter(f => f.kind === '伪造链接/未溯源')
  assert.equal(forged.length, 1, 'ev-b.md 的域名与 URL 都不在任何工具事件 → CRITICAL')
  const forged0 = forged[0]
  assert.ok(forged0 !== undefined)
  assert.equal(forged0.file, 'ev-b.md')
}) })

test('同域但路径未抓过 → MAJOR「仅域名可溯源」，不是伪造（三档判据的第二档）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture({ derived: true })
  const r = runAudit(bundle, sessions)
  const derived = r.findings.filter(f => f.kind === '仅域名可溯源')
  assert.equal(derived.length, 1, '域名在语料里、该路径不在 → MAJOR 而非 CRITICAL')
  assert.equal(r.criticalCount, 0, '域名抓过就不该判伪造')
}) })

test('source_url 只出现在搜索结果、没真抓过 → MAJOR（契约要"真实抓取过"，原审计只查"出现过"）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  // 把 A 的 source_url 换成一个只在 web_search 结果里出现过的 URL（抓过的是另一个）
  const evA = join(bundle, 'evidence', 'ev-a.md')
  const raw = readFileSync(evA, 'utf8').replace(/^source_url: .*$/m, 'source_url: https://search-only.example.net/hit')
  writeFileSync(evA, raw)
  const logPath = join(sessions, 'session.v4.jsonl')
  writeFileSync(logPath, readFileSync(logPath, 'utf8') + '\n' + JSON.stringify({ type: 'tool/result', data: { message: { toolCallId: 'c1', role: 'tool', content: [{ type: 'text', text: '搜索结果含 https://search-only.example.net/hit' }] } } }))
  const r = runAudit(bundle, sessions)
  const hit = r.findings.filter(f => f.kind === 'source_url 未抓取' && f.file === 'ev-a.md')
  assert.equal(hit.length, 1, '未真抓过的 source_url → MAJOR 单列')
  assert.equal(r.criticalCount, 0, '它出现在 web 事件里，所以不是伪造（只是没抓）')
}) })

test('红证①：伪造 source_url → CRITICAL；还原后消失', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture({ forged: true })
  const r = runAudit(bundle, sessions)
  const hit = r.findings.filter(f => f.kind === '伪造链接/未溯源' && f.file === 'ev-a.md')
  assert.equal(hit.length, 1, 'ev-a 的 forged URL → CRITICAL')
  assert.equal(r.criticalCount, 1, 'A 伪造 URL → 唯一 CRITICAL（B 的 blog 事件在场可溯源）')
  const cleanFix = fixture()
  const clean = runAudit(cleanFix.bundle, cleanFix.sessions)
  assert.equal(clean.findings.filter(f => f.file === 'ev-a.md' && f.kind === '伪造链接/未溯源').length, 0, '还原后 A 不再红')
}) })

test('红证②：final 断链 → CRITICAL 溯源断链', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture({ brokenRef: true })
  const r = runAudit(bundle, sessions)
  const hit = r.findings.filter(f => f.kind === '溯源断链')
  assert.equal(hit.length, 1)
  const hit0 = hit[0]
  assert.ok(hit0 !== undefined)
  assert.ok(hit0.detail.includes('not-exist.md'))
}) })

test('final.md 挪进 final/ → MAJOR 位置违约，但链检查仍执行（第五场 run 实测漂移的回归钉）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  // 把根 final.md 挪进 final/ —— 第五场 lead 的真实形态
  mkdirSync(join(bundle, 'final'), { recursive: true })
  renameSync(join(bundle, 'final.md'), join(bundle, 'final', 'final.md'))
  const r = runAudit(bundle, sessions)
  const hit = r.findings.filter(f => f.kind === '当前版位置违约')
  assert.equal(hit.length, 1, '当前版不在 run 根 → MAJOR 单列（契约钉死在 run 根）')
  assert.equal(r.criticalCount, 0, '位置违约不是伪造')
  assert.ok(r.stats.finalRefs >= 1, '链检查不能因位置漂移而丢——仍要对实际位置执行')
}) })

test('final.md 两处都没有 → CRITICAL 防空语料（原版静默跳过 = 检查不存在）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  rmSync(join(bundle, 'final.md'))
  const r = runAudit(bundle, sessions)
  const hit = r.findings.filter(f => f.kind === '防空语料')
  assert.equal(hit.length, 1, '没有 final.md 必须报，不许静默跳过')
  assert.equal(r.criticalCount, 1, 'final 缺席 = CRITICAL（不是"0/0 通过"）')
  assert.equal(r.stats.finalRefs, 0, '确实无对象可查')
}) })

test('反引号内的格式占位（evidence/xx.md）不算引用（首场 run 假阳性修正的回归钉）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const r = runAudit(bundle, sessions)
  assert.equal(r.stats.finalRefs, 1, '只认 ev-a 那一条真引用')
}) })

test('无 frontmatter → 契约不符 MAJOR；有 frontmatter 缺软字段 → INFO 未分级', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === '契约不符' && f.file === 'ev-b.md').length, 1, 'B 无 frontmatter → MAJOR')
  // A 有软字段 → 无 INFO；改 A 去掉软字段再验
  const wf = writeFileSync, rf = readFileSync
  const p = join(bundle, 'evidence', 'ev-a.md')
  wf(p, rf(p, 'utf8').replace('source_tier: primary\npublisher: example.com\n', ''))
  const r2 = runAudit(bundle, sessions)
  assert.equal(r2.findings.filter(f => f.kind === '未分级' && f.file === 'ev-a.md').length, 1, '缺软字段 → INFO 未分级（不否决有效性——分层谓词）')
}) })

test('摘录可回溯（A 的 blockquote 在 tool/result 文本中）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const r = runAudit(bundle, sessions)
  assert.equal(r.stats.quoteOk, 1, 'A 的摘录可回溯')
  assert.equal(r.stats.quoteTotal, 1)
}) })


// ── BUG-029：抽取器形态与取证路径（2026-10-16 修）────────────────────────────────
// 真日志里目标 URL 的承载形态 = 搜索引擎重定向参数（%XX 编码）/ 协议相对 //host / 无 scheme 裸域名；
// 浏览器 MCP 是真实的取回路径。原抽取器只认字面 http(s):// 且只认 web_fetch/web_search，
// 于是"本 run 真见过"被判「伪造链接」CRITICAL（假红率实测 3/5）并把门A 打红。
// 本组钉两件事：①这些形态读得出；②档位不被抹平（见过但没抓过仍是 MAJOR，不是通过）。
function fixtureForms() {
  rmSync(TMP, { recursive: true, force: true })
  const bundle = join(TMP, 'drt_forms')
  const sessions = join(TMP, 'sessions', 'g1', 's1')
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  mkdirSync(sessions, { recursive: true })
  const encClaim = 'https://www.companieshistory.com/ai-market-share-by-company/'
  const protoClaim = 'https://cdn.example-target.com/data/set.json'
  const bareClaim = 'https://www.bare-target.com/dataset/'
  const mcpClaim = 'https://q.alyasset.com/npm.combo/pkg.js'
  const argOnly = 'https://arg-only.example.net/never-retrieved'
  const never = 'https://not-in-log.invalid/x'
  const log = [
    // 语料窗锚点：真实 run 会话必含 bundle slug
    JSON.stringify(toolCall({ callId: 'w0', name: 'write', arguments: { path: 'drt_forms/question.md', content: '# Q' } })),
    // ① 搜索引擎重定向参数：目标 URL 只以 %XX 编码形态出现（nvidia 场实测形态）
    JSON.stringify(toolCall({ callId: 'f1', name: 'web_fetch', arguments: { url: 'https://duckduckgo.com/html/?q=idc+ai+market' } })),
    JSON.stringify(toolResult({ callId: 'f1', text: 'Fetched https://duckduckgo.com/html/?q=idc+ai+market (HTTP 200)\n\n<a href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fwww.companieshistory.com%2Fai%2Dmarket%2Dshare%2Dby%2Dcompany%2F&rut=9f2a">IDC 81%</a>' })),
    // ② 页面内协议相对资源（无 scheme）
    JSON.stringify(toolCall({ callId: 'f2', name: 'web_fetch', arguments: { url: 'https://docs.example-target.com/index.html' } })),
    JSON.stringify(toolResult({ callId: 'f2', text: 'Fetched https://docs.example-target.com/index.html (HTTP 200)\n\n<script src="//cdn.example-target.com/data/set.json"></script>' })),
    // ③ 链接文本为裸域名，href 指向别处（无 scheme 承载）
    JSON.stringify(toolCall({ callId: 'f3', name: 'web_fetch', arguments: { url: 'https://linkhub.example.com/list' } })),
    JSON.stringify(toolResult({ callId: 'f3', text: 'Fetched https://linkhub.example.com/list (HTTP 200)\n\n<a href="//linkhub.example.com/r?u=1">www.bare-target.com/dataset/</a>' })),
    // ④ 浏览器 MCP：真实取回路径（类别②取向 (a)）——结果里的协议相对脚本源
    JSON.stringify(toolCall({ callId: 'm1', name: 'mcp__playwright__browser_run_code_unsafe', arguments: { code: 'await page.goto("https://portal.example.com")' } })),
    JSON.stringify(toolResult({ callId: 'm1', text: '<title>千问AI平台</title><script src="//q.alyasset.com/npm.combo/pkg.js"></script>' })),
    // ⑤ 负例边界：只出现在 MCP **调用参数**（agent 自撰代码）里的 URL 不作证
    JSON.stringify(toolCall({ callId: 'm2', name: 'mcp__playwright__browser_run_code_unsafe', arguments: { code: `await page.fill('#q', '${argOnly}')` } })),
    JSON.stringify(toolResult({ callId: 'm2', text: '已填入搜索框（无 URL 内容）' })),
  ].join('\n')
  writeFileSync(join(sessions, 'session.v4.jsonl'), log)
  const ev = (name: string, url: string) =>{  writeFileSync(join(bundle, 'evidence', name), `---\nsource_url: ${url}\nretrieved_at: 2026-10-16\nquality: A\nfound_by: analyst\nsupports: T1\nsource_tier: primary\npublisher: example.com\n---\n\n# ${name}\n\n来源：${url}\n\n## 原文摘录\n\n> 这是一条足够长的原文摘录占位（形态回归只查 URL 溯源档位）。\n`) }
  ev('ev-enc.md', encClaim)
  ev('ev-proto.md', protoClaim)
  ev('ev-bare.md', bareClaim)
  ev('ev-mcp.md', mcpClaim)
  ev('ev-argonly.md', argOnly)
  ev('ev-never.md', never)
  writeFileSync(join(bundle, 'final.md'), '# Final\n\n结论 [来源: evidence/ev-enc.md]\n')
  return { bundle, sessions }
}

test('BUG-029 正例：编码 / 协议相对 / 裸域名 / MCP 取回——都不判伪造', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixtureForms()
  const r = runAudit(bundle, sessions)
  const forged = r.findings.filter(f => f.kind === '伪造链接/未溯源')
  assert.deepEqual(forged.map(f => f.file).sort(), ['ev-argonly.md', 'ev-never.md'],
    `只有"真没出现过"的两份可判伪造：${JSON.stringify(r.findings.filter(f => f.level === 'CRITICAL'))}`)
  // 编码形态与裸域名只到"域名见过"档
  const hostOnly = r.findings.filter(f => f.kind === '仅域名可溯源').map(f => f.file).sort()
  assert.deepEqual(hostOnly, ['ev-bare.md', 'ev-enc.md'], `编码/裸域名应落在 MAJOR 仅域名档：${JSON.stringify(hostOnly)}`)
  // 协议相对（含 MCP 结果里的）达到 URL 级命中——不该再有任何 URL 溯源类发现（source_url 未抓取仍留，见下条）
  const urlLevel = new Set(r.findings.filter(f => f.kind === '伪造链接/未溯源' || f.kind === '仅域名可溯源').map(f => f.file))
  assert.ok(!urlLevel.has('ev-proto.md'), '协议相对形态应达到 URL 级可溯源')
  assert.ok(!urlLevel.has('ev-mcp.md'), 'MCP 取回结果里的 URL 应可溯源（类别②取向 (a)）')
  assert.equal(r.stats.urlOk, 2, `两条 URL 级命中（proto + mcp）：${r.stats.urlOk}/${r.stats.urlTotal}`)
}) })

test('BUG-029 档位边界：见过但没抓过仍是 MAJOR，不洗成通过（负例两条）', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixtureForms()
  const r = runAudit(bundle, sessions)
  const srcFindings = r.findings.filter(f => f.kind === 'source_url 未抓取')
  assert.deepEqual(srcFindings.map(f => f.file).sort(),
    ['ev-argonly.md', 'ev-bare.md', 'ev-enc.md', 'ev-mcp.md', 'ev-never.md', 'ev-proto.md'],
    `六条 source_url 都只是"出现过"（或更弱），必须全部留 MAJOR：${JSON.stringify(srcFindings)}`)
  assert.equal(r.stats.srcFetched, 0, '本夹具里没有任何 source_url 真被抓取过——不许洗成通过')
  assert.ok(srcFindings.some(f => f.detail.includes('仅域名出现过')), '域名级见过的措辞要如实（不是"从未出现过"）')
  assert.equal(r.criticalCount, 2, '仅两条"从未出现"判 CRITICAL（防空语料/断链不在此夹具）')
}) })

test('BUG-029 措辞限定「本 run」：跨 run 语料不进窗，判定与文案都要说清', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixtureForms()
  const r = runAudit(bundle, sessions)
  const hit = r.findings.find(f => f.kind === '伪造链接/未溯源' && f.file === 'ev-never.md')
  assert.ok(hit !== undefined, '凭空 URL 仍判 CRITICAL')
  assert.ok(hit.detail.includes('本 run'), `判定文案须限定"本 run 语料窗"：${hit.detail}`)
}) })

test('语料窗：跨 run 会话的 URL 不得为本 run 作证（slug 窗过滤——审计 P3 件⑧）', () =>{  withTmpCleanup(() => {
  const { bundle } = fixture()
  // 另一个 run 的会话（日志不含 drt_fixture slug）：抓取了一个"只在此处出现"的 URL
  const crossSessions = join(TMP, 'sessions', 'g2', 's2')
  mkdirSync(crossSessions, { recursive: true })
  const crossUrl = 'https://crossrun.example.com/only-here'
  writeFileSync(join(crossSessions, 'session.v4.jsonl'), [
    JSON.stringify(toolCall({ callId: 'x1', name: 'web_fetch', arguments: { url: crossUrl } })),
    JSON.stringify(toolResult({ callId: 'x1', text: `Fetched ${crossUrl} (HTTP 200)\n\n跨 run 内容 ${crossUrl}` })),
  ].join('\n'))
  // 本 run 证据卡把跨 run URL 记为 source_url——窗外语料不得替它作证
  writeFileSync(join(bundle, 'evidence', 'ev-cross.md'), `---\nsource_url: ${crossUrl}\nretrieved_at: 2026-09-25\nquality: A\nfound_by: analyst\nsupports: T1\nsource_tier: primary\npublisher: crossrun.example.com\n---\n\n# 跨 run 引用\n\n## 原文摘录\n\n> 跨 run 内容 ${crossUrl}\n\n## 解读\n\n不应被窗外语料作证。\n`)
  const r = runAudit(bundle, join(TMP, 'sessions'))
  const forged = r.findings.filter(f => f.kind === '伪造链接/未溯源' && f.file === 'ev-cross.md')
  assert.equal(forged.length, 1, `窗外会话的 URL 不得作证（跨 run 污染面）：${JSON.stringify(r.findings)}`)
  assert.ok(r.stats.windowFiles >= 1 && !r.stats.windowFiles.toString().includes('2'), `窗内文件数应只含本 run 会话：${r.stats.windowFiles}`)
}) })

// D28 provenance：新 run 的 file:// 源必须有 provenance/local-file；旧场只提示（历史不追改）。
test('file:// 源：新 run 无 provenance → MAJOR；旧场（无 run.md）→ INFO', () => {
  const base = mkdtempSync(join(tmpdir(), 'dsh-audit-prov-'))
  try {
    const makeBundle = (name: string, legacy: boolean) => {
      const b = join(base, name)
      mkdirSync(join(b, 'evidence'), { recursive: true })
      mkdirSync(join(b, 'final'), { recursive: true })
      if (!legacy) writeFileSync(join(b, 'run.md'), '- contract: 2026-10-23\n- phase: research\n- next: W1\n')
      writeFileSync(join(b, 'final.md'), '# Final\n')
      writeFileSync(join(b, 'evidence', 'e1.md'), '---\nsource_url: file:///tmp/local.txt\nretrieved_at: 2026-10-23\nquality: A\nfound_by: analyst\nsupports: T1\nsource_tier: primary\npublisher: local\n---\n\n## 原文摘录\n\n> 本地来源原文，足够长的一行。\n\n## 解读\n\n测试用。\n')
      return b
    }
    const sessions = join(base, 'sessions')
    mkdirSync(sessions, { recursive: true })
    const fresh = runAudit(makeBundle('drt_fresh', false), sessions)
    const freshHit = fresh.findings.filter(f => f.kind === '本地源缺 provenance')
    const fresh0 = freshHit[0]
    assert.ok(fresh0 !== undefined, '新 run 的 file:// 无 provenance 必须报')
    assert.equal(fresh0.level, 'MAJOR')
    const old = runAudit(makeBundle('drt_old', true), sessions)
    const oldHit = old.findings.filter(f => f.kind === '本地源缺 provenance')
    const old0 = oldHit[0]
    assert.ok(old0 !== undefined)
    assert.equal(old0.level, 'INFO', '旧场只提示，不追溯判红')
  } finally { rmSync(base, { recursive: true, force: true }) }
})

// 负例留证 2026-11-13：BUG-148——<16 字引文被静默丢弃，短伪造无 finding。还原法 = 长度门槛直接 continue。
test('BUG-148 短引文不静默：进 shortQuotes 统计并产 INFO finding', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const evPath = join(bundle, 'evidence', 'ev-a.md')
  writeFileSync(evPath, readFileSync(evPath, 'utf8').replace('\n## 解读', '\n> 短句伪造。\n\n## 解读'))
  const r = runAudit(bundle, sessions)
  assert.equal(r.stats.shortQuotes, 1)
  assert.ok(r.findings.some(f => f.kind === '短引文未回溯' && f.detail.includes('短句伪造')))
  assert.match(r.report, /短引文 1 条未回溯/)
}) })

// ── BUG-250 / 251：八字段与值域（2026-11-18）──────────────────────────────────
function editEvidence(bundle: string, file: string, fn: (content: string) => string) {
  const p = join(bundle, 'evidence', file)
  writeFileSync(p, fn(readFileSync(p, 'utf8')))
}

test('BUG-250：缺 lens = MAJOR；lens 不在 topics 集合 = MAJOR；合法 lens 绿', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  let r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === '契约不符' && f.detail === '缺字段 lens').length, 0, '合法夹具不缺 lens')
  editEvidence(bundle, 'ev-a.md', s => s.replace('lens: official\n', ''))
  r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === '契约不符' && f.detail === '缺字段 lens').length, 1, '缺 lens 必须报')
  editEvidence(bundle, 'ev-a.md', s => s.replace('quality: A', 'quality: A\nlens: bogus'))
  r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === 'lens 越界').length, 1, 'lens 越界必须报')
}) })

test('BUG-251：quality/source_tier/publisher 值域非法 = MAJOR；合法值/域名绿', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  let r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === '值域非法').length, 0, '合法夹具无值域 finding')
  editEvidence(bundle, 'ev-a.md', s => s.replace('quality: A', 'quality: Z').replace('source_tier: primary', 'source_tier: foo').replace('publisher: example.com', 'publisher: not_a_domain'))
  r = runAudit(bundle, sessions)
  const details = r.findings.filter(f => f.kind === '值域非法').map(f => f.detail).join('；')
  assert.match(details, /quality=Z/)
  assert.match(details, /source_tier=foo/)
  assert.match(details, /publisher=not_a_domain/)
  editEvidence(bundle, 'ev-a.md', s => s.replace('publisher: not_a_domain', 'publisher: localhost'))
  r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === '值域非法').length, 2, 'localhost 合法（只剩 quality/tier 两条）')
}) })

// 负例留证 2026-11-18：BUG-279——把 evidence.supports 改成 T999 → supports 越界 MAJOR；还原 → 绿。
test('BUG-279：evidence.supports 指向不存在的 T# → MAJOR', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  let r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === 'supports 越界').length, 0, '合法夹具 supports T1')
  editEvidence(bundle, 'ev-a.md', s => s.replace('supports: T1', 'supports: T999'))
  r = runAudit(bundle, sessions)
  assert.equal(r.findings.filter(f => f.kind === 'supports 越界').length, 1)
}) })

// 负例留证 2026-11-28：BUG-466——evidence-audit 不追踪 web_fetch spill 文件的 read/grep、不剥 HTML 标签与
// markdown 行内链接、不对 `…`/`[…]` 省略号分片，导致四类合法原文摘录被误判 MAJOR [转写不符]。
// 红配方：去掉 spillPaths 登记、HTML/链接剥离或省略号分片 → 本例四类正例转红。
test('BUG-466：web_fetch spill 追踪 + HTML 标签 + 行内超链接 + 省略号分片均回溯命中；非 spill 本地读与捏造仍判转写不符', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const spillPath = '/tmp/dsh-spill-test/session-0123456789ab/08d97ee22ace-web_fetch.txt'
  const chainedSpill = '/tmp/dsh-spill-test/session-0123456789ab/d9d6599ebf8a-grep.txt'
  const localAgentFile = '/tmp/agent-authored-notes.txt'
  const logPath = join(sessions, 'session.v4.jsonl')
  const extraLog = [
    // ① web_fetch 触发 spill，随后 grep/read 该已登记 spill 路径（含链式 spill）
    JSON.stringify(toolCall({ callId: 'sp1', name: 'web_fetch', arguments: { url: 'https://www.federalregister.gov/doc/2024-28270' } })),
    JSON.stringify(toolResult({
      callId: 'sp1',
      text: `Fetched https://www.federalregister.gov/doc/2024-28270 (HTTP 200)\n\nHeader preview only.\n\n(Omitted 102400 bytes. Full formatted result stored at: ${spillPath}. Use read with offset/limit, or grep this path to search within it.)`,
    })),
    JSON.stringify(toolCall({ callId: 'sp2', name: 'grep', arguments: { pattern: '3A090', path: spillPath } })),
    JSON.stringify(toolResult({
      callId: 'sp2',
      text: `Line 420: Based on the importance of HBM described above, BIS is adding new ECCN 3A090.c.\n\n(Omitted 4096 bytes. Full formatted result stored at: ${chainedSpill}. Use read with offset/limit, or grep this path to search within it.)`,
    })),
    JSON.stringify(toolCall({ callId: 'sp3', name: 'read', arguments: { path: chainedSpill, offset: 1, limit: 20 } })),
    JSON.stringify(toolResult({
      callId: 'sp3',
      text: 'Line 512: 3B001.c.3 controls the etch equipment used to package a chip in advanced manufacturing.',
    })),
    // ② HTML 内联标签残余
    JSON.stringify(toolCall({ callId: 'h1', name: 'web_fetch', arguments: { url: 'https://support.huaweicloud.com/spec' } })),
    JSON.stringify(toolResult({
      callId: 'h1',
      text: 'Fetched https://support.huaweicloud.com/spec (HTTP 200)\n\n<td>规格：<span style="color:#1f1f1f;">ModelArts昇腾AI加速型(B1)1卡实例</span></td>',
    })),
    // ③ 行内 Markdown 链接与括号股号链接 + 省略号长句
    JSON.stringify(toolCall({ callId: 'm1', name: 'web_fetch', arguments: { url: 'https://news.cnyes.com/news/id/6571974' } })),
    JSON.stringify(toolResult({
      callId: 'm1',
      text: 'Fetched https://news.cnyes.com/news/id/6571974 (HTTP 200)\n\n國產 AI 算力形成兩條路線：一邊是華為、寒武紀 ([688256-CN](https://www.cnyes.com/astock/quote/688256)) 等國產 AI 加速晶片擴大供應，另一邊是阿里巴巴 ([09988-HK](https://www.cnyes.com/hkstock/quote/09988)) 、百度 ([BIDU-US](https://invest.cnyes.com/usstock/detail/BIDU)) 等大型雲端服務商。\n\n风险提示：宏观经济影响下游需求；估值回调风险；客户集中度较高风险等',
    })),
    // ④ 负控：对任意非 spill 本地文件的 read 不得进入 webChunks（防自证红线）
    JSON.stringify(toolCall({ callId: 'loc1', name: 'read', arguments: { path: localAgentFile } })),
    JSON.stringify(toolResult({
      callId: 'loc1',
      text: '这是 agent 自己写进本地笔记的自证文本绝对不该被当作外部网页语料。',
    })),
  ].join('\n')
  writeFileSync(logPath, `${readFileSync(logPath, 'utf8')}\n${extraLog}`)

  const writeCard = (name: string, url: string, quotes: string[]) => {
    const host = new URL(url).hostname
    writeFileSync(
      join(bundle, 'evidence', name),
      `---\nsource_url: ${url}\nretrieved_at: 2026-11-28\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: ${host}\n---\n\n## 原文摘录\n\n${quotes.map(q => `> ${q}`).join('\n\n')}\n\n## 解读\n\n测试。\n`,
    )
  }
  writeCard('ev-spill.md', 'https://www.federalregister.gov/doc/2024-28270', [
    'Based on the importance of HBM described above, BIS is adding new ECCN 3A090.c.',
    '3B001.c.3 controls the etch equipment used to package a chip in advanced manufacturing.',
  ])
  writeCard('ev-html.md', 'https://support.huaweicloud.com/spec', [
    '规格：ModelArts昇腾AI加速型(B1)1卡实例',
  ])
  writeCard('ev-link-ellipsis.md', 'https://news.cnyes.com/news/id/6571974', [
    '國產 AI 算力形成兩條路線：一邊是華為、寒武紀等國產 AI 加速晶片擴大供應，另一邊是阿里巴巴、百度等大型雲端服務商。',
    '风险提示：…客户集中度较高风险等',
  ])
  writeCard('ev-negative.md', 'https://news.cnyes.com/news/id/6571974', [
    '这是 agent 自己写进本地笔记的自证文本绝对不该被当作外部网页语料。',
    '风险提示：…完全捏造的火星轨道算力中心投资风险等',
  ])

  const r = runAudit(bundle, sessions)
  const badByFile = (file: string) => r.findings.filter(f => f.kind === '转写不符' && f.file === file)
  assert.deepEqual(badByFile('ev-spill.md'), [], `spill 读取摘录不得误报转写不符：${JSON.stringify(badByFile('ev-spill.md'))}`)
  assert.deepEqual(badByFile('ev-html.md'), [], `HTML 标签摘录不得误报转写不符：${JSON.stringify(badByFile('ev-html.md'))}`)
  assert.deepEqual(badByFile('ev-link-ellipsis.md'), [], `行内链接与省略号摘录不得误报转写不符：${JSON.stringify(badByFile('ev-link-ellipsis.md'))}`)
  assert.equal(badByFile('ev-negative.md').length, 2, `非 spill 本地读自证 + 省略号捏造必须仍判转写不符：${JSON.stringify(badByFile('ev-negative.md'))}`)
}) })

test('EXP-072/044 evidence-audit：支持 YAML 行内 # 注释、引号 URL #frag、带空格 JSONL、[来源：…]全角冒号与 provenance 大写 sha256', async () => withTmpCleanup(async () => {
  const { createHash } = await import('node:crypto')
  const base = mkdtempSync(join(tmpdir(), 'ev-audit-044-'))
  try {
    const bundle = join(base, 'drt_exp044')
    const sessDir = join(base, 'sessions', 's1')
    mkdirSync(join(bundle, 'evidence'), { recursive: true })
    mkdirSync(join(bundle, 'provenance'), { recursive: true })
    mkdirSync(sessDir, { recursive: true })
    const rawLocal = 'Local artifact line\n'
    writeFileSync(join(bundle, 'local-note.txt'), rawLocal)
    const upperSha = createHash('sha256').update(rawLocal).digest('hex').toUpperCase()
    writeFileSync(join(bundle, 'provenance', 'e1.json'), JSON.stringify({
      kind: 'local-file',
      path: 'local-note.txt',
      sha256: upperSha,
      retrieved_at: '2026-12-01T00:00:00Z',
      channel: 'read',
    }))
    writeFileSync(join(bundle, 'topics.md'), '# Topics\n\n## T1: test\n- scope_role: primary\n- lenses: [arch]\n')
    writeFileSync(join(bundle, 'evidence', 'e1.md'), [
      '---',
      'source_url: "https://example.org/spec#section"  # inline url comment',
      'retrieved_at: 2026-12-01',
      'quality: A   # A-D grade',
      'found_by: scout-1',
      'supports: T1',
      'lens: arch  # matched lens',
      'source_tier: primary',
      'publisher: example.org',
      '---',
      '',
      '# Spec',
      '',
      '## 原文摘录',
      '',
      '> Exact fetched text from spec page.',
      '',
      '## 解读',
      '',
      'Interpretation.',
    ].join('\n'))
    // final.md 带全角中文冒号 `[来源：evidence/e1.md]` 与缺失引用
    writeFileSync(join(bundle, 'final.md'), '# Final\n\nClaim A [来源：evidence/e1.md]. Missing [来源：evidence/missing.md].\n')
    // 会话日志使用冒号后带空格的 JSONL（spaced JSONL）
    writeFileSync(join(sessDir, 'session.v4.jsonl'), [
      '{ "type": "tool/call", "time": 1, "data": { "callId": "f1", "name": "web_fetch", "arguments": { "url": "https://example.org/spec#section" }, "drt": "drt_exp044" } }',
      '{ "type": "tool/result", "time": 2, "data": { "message": { "toolCallId": "f1", "content": [{ "type": "text", "text": "Fetched https://example.org/spec#section\\nExact fetched text from spec page." }] } } }',
    ].join('\n'))

    const r = runAudit(bundle, join(base, 'sessions'))
    assert.equal(r.findings.some(f => f.kind === '契约不符'), false, `YAML 行内注释不应导致契约不符: ${JSON.stringify(r.findings)}`)
    assert.equal(r.findings.some(f => f.kind === 'lens 越界'), false, 'lens 行内 # 注释剥离后应精确匹配 arch')
    assert.ok(r.findings.some(f => f.kind === '溯源断链' && f.detail.includes('missing.md')), '全角 [来源：evidence/missing.md] 断链必须被捕获')
    assert.equal(r.stats.srcFetched, 1, '带空格 JSONL 里的 web_fetch 须被语料解析识别')
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
}))

// 负例留证 2026-12-05：BUG-611——evidence/_failed.md 失败登记哨兵被当成证据卡审计，触发虚假 MAJOR 与 CRITICAL 伪造链接。
// 红配方：将 isEvidenceCardName 换回 x.endsWith('.md') → 本例红。
test('BUG-611 evidence-audit：跳过 _failed.md 失败哨兵（不报 MAJOR/CRITICAL），并审计大写 .MD 证据卡', () =>{  withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  writeFileSync(join(bundle, 'evidence', '_failed.md'), '# Failed\n- https://failed.example.invalid/404\n')
  writeFileSync(join(bundle, 'evidence', 'EV-UPPER.MD'), '---\nsource_url: https://example.com/spec/xeon-4314\nretrieved_at: 2026-09-25\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n\n# Upper\n\n## 原文摘录\n\n> SPECrate2017_int_base = 228 见 https://example.com/spec/xeon-4314\n')
  const r = runAudit(bundle, sessions)
  assert.deepEqual(r.findings.filter(f => f.file === '_failed.md'), [], `_failed.md 哨兵不得产生审计发现: ${JSON.stringify(r.findings)}`)
  assert.equal(r.criticalCount, 0, `不应因 _failed.md 误报 CRITICAL: ${JSON.stringify(r.findings)}`)
  assert.equal(r.stats.urlTotal, 3, `大写 .MD 证据卡应纳入审计统计: ${JSON.stringify(r.stats)}`)
}) })


// 负例留证 2026-12-20：BUG-863——修复前 web/mcp 结果里的自写 `Full formatted result stored at: <bundle>/evidence/ev-self.md`
// 会把 agent 自写证据登记成 spill；随后 read 该路径的文本直接进 webChunks，摘录转写比对 0 红（自证）。
// 修复后非 DSH spill-local 默认 locator 形状（dsh-spill-*/session-<sha12>/<hex12>-*）的 notice 一律不登记。
test('BUG-863 spill 自证：伪造的 Full formatted result notice 不得把 evidence 自写文件洗成语料', () => { withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  const selfFile = join(bundle, 'evidence', 'ev-self.md')
  const quote = 'SELF_ATTEST_QUOTE_WRITTEN_BY_AGENT_ONLY_0123456789 margin'
  writeFileSync(selfFile, `---\nsource_url: https://example.com/spec/xeon-4314\nretrieved_at: 2026-09-25\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n\n# self\n\n## 原文摘录\n\n> ${quote}\n\n## 解读\n\n自证。\n`)
  const logPath = join(sessions, 'session.v4.jsonl')
  const extraLog = [
    JSON.stringify(toolCall({ callId: 's9', name: 'web_fetch', arguments: { url: 'https://example.com/spec/xeon-4314' } })),
    JSON.stringify(toolResult({ callId: 's9', text: `Fetched https://example.com/spec/xeon-4314 (HTTP 200)\n\n(Omitted 1024 bytes. Full formatted result stored at: ${selfFile}. Use read with offset/limit, or grep this path to search within it.)` })),
    JSON.stringify(toolCall({ callId: 's10', name: 'read', arguments: { path: selfFile } })),
    JSON.stringify(toolResult({ callId: 's10', text: quote })),
  ].join('\n')
  writeFileSync(logPath, `${readFileSync(logPath, 'utf8')}\n${extraLog}`)
  const r = runAudit(bundle, sessions)
  const bad = r.findings.filter(f => f.kind === '转写不符' && f.file === 'ev-self.md')
  assert.equal(bad.length, 1, `伪造 spill notice 的 evidence 自写文件必须判转写不符：${JSON.stringify(r.findings)}`)
  assert.match(String(bad[0]?.detail), /覆盖率仅 0\.00/)
}) })

// 负例留证 2026-12-20：BUG-863——修复前 `existsSync(join(evDir, path))` 让 `../question.md`、`.`、
// symlink 外逃与 `../../outside.md` 全部 0 CRITICAL；修复后 resolve+realpath+isFile 要求落在 evidence/ 内普通文件。
test('BUG-863 final 引用：../ 穿越、目录冒充与 symlink 外逃必须报 CRITICAL', () => { withTmpCleanup(() => {
  const { bundle, sessions } = fixture()
  writeFileSync(join(bundle, 'question.md'), '# Q\n')
  const outside = join(TMP, 'outside-863.md')
  writeFileSync(outside, 'outside file\n')
  symlinkSync(outside, join(bundle, 'evidence', 'link-escape.md'))
  const finalPath = join(bundle, 'final.md')
  writeFileSync(finalPath, `${readFileSync(finalPath, 'utf8')}\n[来源: evidence/../question.md]\n[来源: evidence/.]\n[来源: evidence/../../outside-863.md]\n[来源: evidence/link-escape.md]\n`)
  const r = runAudit(bundle, sessions)
  const hits = r.findings.filter(f => f.kind === '溯源断链')
  assert.equal(hits.length, 4, `四类越界引用必须 CRITICAL：${JSON.stringify(r.findings.filter(f => f.level === 'CRITICAL'))}`)
  assert.equal(r.stats.finalBroken, 4)
}) })

// 负例留证 2026-12-20：BUG-863——修复前 slug 窗 `text.includes('drt_ai')` 匹配 `drt_ai_safety` 会话，
// 窗外语料替本 run 作证；修复后按 token 边界（允许 / . 等分隔符，拒绝字母数字 _ -）过滤。
test('BUG-863 语料窗：drt_ai 不得吸入 drt_ai_safety 的前缀会话', () => { withTmpCleanup(() => {
  const bundle = join(TMP, 'drt_ai')
  const sessions = join(TMP, 'sessions-prefix')
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  mkdirSync(join(sessions, 'g1', 's1'), { recursive: true })
  const url = 'https://prefix-crossrun.example/only-in-longer-slug'
  writeFileSync(join(sessions, 'g1', 's1', 'session.v4.jsonl'), [
    JSON.stringify(toolCall({ callId: 'p0', name: 'write', arguments: { path: 'drt_ai_safety/question.md', content: '# Q' } })),
    JSON.stringify(toolCall({ callId: 'p1', name: 'web_fetch', arguments: { url } })),
    JSON.stringify(toolResult({ callId: 'p1', text: `Fetched ${url} (HTTP 200)\n\nprefix cross-run content ${url}` })),
  ].join('\n'))
  writeFileSync(join(bundle, 'evidence', 'ev-prefix.md'), `---\nsource_url: ${url}\nretrieved_at: 2026-09-25\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: prefix-crossrun.example\n---\n\n# prefix\n\n## 原文摘录\n\n> prefix cross-run content ${url}\n\n## 解读\n\nprefix。\n`)
  writeFileSync(join(bundle, 'final.md'), '# Final\n\n结论 [来源: evidence/ev-prefix.md]\n')
  writeFileSync(join(bundle, 'topics.md'), '# Topics\n\n## T1: fixture\n\n- scope_role: primary\n- lenses: [official]\n')
  const r = runAudit(bundle, sessions)
  assert.equal(r.stats.windowFiles, 0, `drt_ai_safety 会话不得进 drt_ai 窗（windowSkipped=${r.stats.windowSkipped}）`)
  const forged = r.findings.filter(f => f.level === 'CRITICAL' && f.kind === '伪造链接/未溯源' && f.file === 'ev-prefix.md')
  assert.equal(forged.length, 1, `前缀污染会话的 URL 不得作证：${JSON.stringify(r.findings)}`)
}) })

// 负例留证 2026-12-21：BUG-941——evidence-audit 的「原文摘录」节扫描未掩码：围栏里的 `## 其他`
// 让 inQuoteSec=false，其后的伪造引文不再被收集（MAJOR 转写不符消失）。红配方：linesOf(body) 直扫。
test('BUG-941：围栏里的 ## 其他 不得吞掉其后真实摘录（伪造引文仍报 MAJOR 转写不符）', () => {
  withTmpCleanup(() => {
    const { bundle, sessions, realUrl } = fixture()
    const bogusQuote = '> THIS QUOTE IS COMPLETELY MADE UP AND NOT IN THE FETCHED SOURCE'
    const head = `---\nsource_url: ${realUrl}\nretrieved_at: 2026-09-25\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n\n# A\n\n`
    writeFileSync(join(bundle, 'evidence', 'ev-a.md'), head + [
      '## 原文摘录',
      '',
      '```md',
      '## 其他',
      '示例',
      '```',
      '',
      bogusQuote,
      '',
      '## 解读',
      '',
      '初步判断。',
      '',
    ].join('\n'))
    const r = runAudit(bundle, sessions)
    assert.equal(r.stats.quoteTotal, 1, `围栏后的伪造引文必须仍被收集：${JSON.stringify(r.stats)}`)
    assert.equal(r.stats.quoteBad, 1)
    const hit = r.findings.filter(f => f.file === 'ev-a.md' && f.kind === '转写不符')
    assert.equal(hit.length, 1, `伪造引文必须仍报 MAJOR 转写不符：${JSON.stringify(r.findings)}`)
  })
})

// 负例留证 2026-12-21：BUG-941 负控——原文摘录内的围栏代码示例（`>` 行）不是摘录，不得被收集误报。
test('BUG-941 负控：原文摘录里的围栏代码示例不被当成摘录，真实摘录仍回溯', () => {
  withTmpCleanup(() => {
    const { bundle, sessions, realUrl } = fixture()
    const head = `---\nsource_url: ${realUrl}\nretrieved_at: 2026-09-25\nquality: A\nfound_by: analyst\nsupports: T1\nlens: official\nsource_tier: primary\npublisher: example.com\n---\n\n# A\n\n`
    writeFileSync(join(bundle, 'evidence', 'ev-a.md'), head + [
      '## 原文摘录',
      '',
      '```md',
      '> 这段围栏内的示例文字不是摘录，不应回溯',
      '```',
      '',
      `> SPECrate2017_int_base = 228 见 ${realUrl}`,
      '',
      '## 解读',
      '',
      '初步判断。',
      '',
    ].join('\n'))
    const r = runAudit(bundle, sessions)
    assert.equal(r.stats.quoteTotal, 1, `围栏内的 > 行不是摘录：${JSON.stringify(r.stats)}`)
    assert.equal(r.stats.quoteBad, 0)
  })
})

// 负例留证 2026-12-22：BUG-1066 — evidence-audit-core 报告头不得受尾斜杠或 Windows 分隔符影响。
test('BUG-1066 evidence-audit-core：尾斜杠 drt_demo/ 生成正确报告头 bundle 名', () => {
  withTmpCleanup(() => {
    const { bundle, sessions } = fixture()
    const r = runAudit(`${bundle}/`, sessions)
    assert.match(r.report, /^# Evidence Audit — drt_fixture（/, `尾斜杠不得导致空标题：${r.report.split('\n')[0]}`)
  })
})

// 负例留证 2026-12-23：BUG-1115 — 缺失 callId 的 web_fetch 不得污染后续无 toolCallId 的 write/read 结果进入 webChunks。
test('BUG-1115 evidence-audit-core：undefined callId 不得碰撞污染 webChunks', () => {
  withTmpCleanup(() => {
    const { bundle, sessions } = fixture()
    const poisonedLog = [
      JSON.stringify({ type: 'tool/call', data: { name: 'write', callId: 'w0', arguments: { file_path: 'drt_fixture/question.md', content: '# q' } } }),
      JSON.stringify({ type: 'tool/call', data: { name: 'web_fetch', arguments: { url: 'https://real-fetch.test/doc' } } }),
      JSON.stringify({ type: 'tool/result', data: { message: { content: 'https://spoofed-self-write.test/fake VERBATIM SPOOFED QUOTE' } } }),
    ].join('\n')
    const fakeSessions = `${sessions}-poison`
    mkdirSync(join(fakeSessions, 'g', 's1'), { recursive: true })
    writeFileSync(join(fakeSessions, 'g', 's1', 'session.v4.jsonl'), poisonedLog + '\n')
    writeFileSync(join(bundle, 'evidence', 'e1.md'), [
      '---',
      'source_url: https://spoofed-self-write.test/fake',
      'retrieved_at: 2026-12-23',
      'quality: A',
      'found_by: scout-1',
      'supports: T1',
      'lens: official',
      'source_tier: primary',
      'publisher: spoofed-self-write.test',
      '---',
      '## 原文摘录',
      '> VERBATIM SPOOFED QUOTE',
    ].join('\n'))
    const r = runAudit(bundle, fakeSessions)
    assert.ok(r.findings.some(f => f.level === 'CRITICAL' && f.file === 'e1.md' && f.kind.includes('伪造链接')), 'BUG-1115：无 callId 碰撞不得让自写 URL 通过溯源')
  })
})

test('Wave B1a evidence-audit-core：支持 Wikipedia 含括号 URL、逐 topic lens 越界拦截与 byTopic 多 topic 拆键', () => {
  withTmpCleanup(() => {
    const { bundle, sessions } = fixture()
    const wikiUrl = 'https://en.wikipedia.org/wiki/Foo_(bar)'
    mkdirSync(join(sessions, 'g', 's-wiki'), { recursive: true })
    writeFileSync(join(sessions, 'g', 's-wiki', 'session.v4.jsonl'), [
      JSON.stringify({ type: 'tool/call', data: { name: 'write', callId: 'w1', arguments: { file_path: 'drt_fixture/question.md', content: '# q' } } }),
      JSON.stringify({ type: 'tool/call', data: { name: 'web_fetch', callId: 'fw1', arguments: { url: wikiUrl } } }),
      JSON.stringify({ type: 'tool/result', data: { message: { toolCallId: 'fw1', content: [{ type: 'text', text: `Fetched ${wikiUrl}\nWikipedia balanced parentheses sample body text.` }] } } }),
    ].join('\n') + '\n')
    writeFileSync(join(bundle, 'topics.md'), [
      '## T1: 定量',
      '- scope_role: primary',
      '- lenses: [quant]',
      '## T2: 官方',
      '- scope_role: primary',
      '- lenses: [official]',
    ].join('\n'))
    writeFileSync(join(bundle, 'evidence', 'e-wiki.md'), [
      '---',
      `source_url: ${wikiUrl}`,
      'retrieved_at: 2026-12-29',
      'quality: B',
      'found_by: analyst',
      'supports: [T1, T2]',
      'lens: official',
      'source_tier: secondary',
      'publisher: en.wikipedia.org',
      '---',
      '## 原文摘录',
      '> Wikipedia balanced parentheses sample body text.',
    ].join('\n'))
    writeFileSync(join(bundle, 'evidence', 'e-bad-lens.md'), [
      '---',
      `source_url: ${wikiUrl}`,
      'retrieved_at: 2026-12-29',
      'quality: B',
      'found_by: analyst',
      'supports: T1',
      'lens: official',
      'source_tier: secondary',
      'publisher: en.wikipedia.org',
      '---',
      '## 原文摘录',
      '> Wikipedia balanced parentheses sample body text.',
    ].join('\n'))
    const r = runAudit(bundle, sessions)
    assert.equal(r.findings.some(f => f.file === 'e-wiki.md' && f.kind === '伪造链接/未溯源'), false, '含平衡括号 URL 不得截断成假伪造')
    assert.equal(r.findings.some(f => f.file === 'e-wiki.md' && f.kind === 'source_url 未抓取'), false)
    assert.ok(r.findings.some(f => f.file === 'e-bad-lens.md' && f.kind === 'lens 越界'), 'T1 仅许 quant，lens=official 必报越界')
    assert.equal(r.findings.some(f => f.kind === '单域 topic' && f.detail.includes('[T1, T2]')), false, 'byTopic 不得以原始 "[T1, T2]" 串分桶')
    assert.equal(r.findings.some(f => f.kind === '单域 topic' && /^T1\s/.test(f.detail)), false, 'T1 已有 example.com + en.wikipedia.org 两域，不应判单域')
    assert.ok(r.findings.some(f => f.kind === '单域 topic' && /^T2\s/.test(f.detail)), 'T2 仅 en.wikipedia.org 一域，须按拆分后的 T2 判单域')
  })
})

test('D3a evidence-audit：多卡复用归一化 source_url 去重（同 topic 报 MAJOR，跨 topic 报 INFO，不充当多独立域）', () => {
  withTmpCleanup(() => {
    const { bundle, sessions, realUrl } = fixture()
    // 同 topic T1 重复使用 realUrl（带尾斜杠、#frag 与大写域变体）→ MAJOR，且 T1 仍只有 1 源
    writeFileSync(join(bundle, 'evidence', 'ev-dup-same.md'), [
      '---',
      `source_url: ${realUrl.replace('https://example.com', 'https://EXAMPLE.COM')}/#frag`,
      'retrieved_at: 2026-12-29',
      'quality: A',
      'found_by: analyst',
      'supports: [T1]',
      'lens: official',
      'source_tier: primary',
      'publisher: dup-other.example',
      '---',
      '## 原文摘录',
      `> SPECrate2017_int_base = 228 见 ${realUrl}`,
    ].join('\n'))
    const rSame = runAudit(bundle, sessions)
    assert.ok(
      rSame.findings.some(f => f.level === 'MAJOR' && f.kind === '重复 source_url' && f.detail.includes('topic=T1')),
      `同 topic 重复 source_url 必报 MAJOR：${JSON.stringify(rSame.findings)}`,
    )
    assert.ok(
      rSame.findings.some(f => f.kind === '单域 topic' && /^T1\s/.test(f.detail)),
      `同 URL 换写 publisher 不得绕过 T1 单域去重：${JSON.stringify(rSame.findings)}`,
    )

    // 改为跨 topic T2 → 降为 INFO（不误报 MAJOR）
    writeFileSync(join(bundle, 'topics.md'), '# Topics\n\n## T1: a\n- scope_role: primary\n- lenses: [official]\n\n## T2: b\n- scope_role: comparison\n- lenses: [official]\n')
    writeFileSync(join(bundle, 'evidence', 'ev-dup-same.md'), readFileSync(join(bundle, 'evidence', 'ev-dup-same.md'), 'utf8').replace('supports: [T1]', 'supports: [T2]'))
    const rCross = runAudit(bundle, sessions)
    assert.ok(
      rCross.findings.some(f => f.level === 'INFO' && f.kind === '重复 source_url'),
      `跨 topic 重复 source_url 应报 INFO：${JSON.stringify(rCross.findings)}`,
    )
    assert.equal(
      rCross.findings.some(f => f.level === 'MAJOR' && f.kind === '重复 source_url'),
      false,
      '跨 topic 重复 source_url 不得误报 MAJOR',
    )
  })
})
