// schema-scan 断代逻辑反证（RFC 2026-09-29-quality-evidence-loop 验收②）。
// 纯 fs 直调（layering：无子进程）；夹具 mtime 随检出时间漂——断代用 dates 注入，不碰盘上时间。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  scanAll as rawScanAll,
  scanBundle as rawScanBundle,
  epochDateOf,
  hygieneOf as rawHygieneOf,
  journalFutureDate,
  runType,
} from '../../../checks/lib/gates/schema-scan-core.ts'

interface BundleScanRow {
  readonly slug: string
  readonly core: readonly string[]
  readonly exempt: readonly string[]
  readonly warn: readonly string[]
  readonly tail: readonly string[]
}

interface AllScanRow extends BundleScanRow {
  readonly date: string | null
  readonly era: 'contract' | 'pre-contract' | 'undated'
  readonly future: string | null
  readonly red: boolean
}

interface ScanAllOptions {
  readonly contractDate?: string
  readonly today?: string
  readonly dates?: Record<string, string>
}

interface ScanAllResult {
  readonly rows: readonly AllScanRow[]
  readonly red: boolean
}

const scanAll = rawScanAll as (bundleDirs: string[], opts?: ScanAllOptions) => ScanAllResult
const scanBundle = rawScanBundle as (bundleDir: string) => BundleScanRow
const hygieneOf = rawHygieneOf as (bundleDir: string) => readonly string[]

const F = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'fixtures', 'schema-scan')
const DATES = {
  'drt-clean-post': '2026-09-29',
  'drt-violating-pre': '2026-09-20',
  'drt-violating-post': '2026-09-29',
  // drt-undated-drift 不注入 → 交付日 null → 从严
}

const firstOf = <T>(items: readonly T[]): T => {
  const head = items[0]
  assert.ok(head !== undefined)
  return head
}

test('契约期合规 bundle：核心全齐不红', () => {
  const { rows, red } = scanAll([join(F, 'drt-clean-post')], { dates: DATES })
  const row0 = firstOf(rows)
  assert.equal(row0.core.length, 0)
  assert.equal(row0.era, 'contract')
  assert.equal(red, false)
})

test('契约前违约：如实报告但不计红（交付记录不改历史）', () => {
  const { rows, red } = scanAll([join(F, 'drt-violating-pre')], { dates: DATES })
  const row0 = firstOf(rows)
  assert.ok(row0.core.some(c => c.includes('leads.md')))
  assert.equal(row0.era, 'pre-contract')
  assert.equal(row0.red, false)
  assert.equal(red, false)
})

test('契约期违约：RED（断代从严是逃逸口反面）', () => {
  const { rows, red } = scanAll([join(F, 'drt-violating-post')], { dates: DATES })
  const row0 = firstOf(rows)
  assert.ok(row0.core.some(c => c.includes('findings.md')))
  assert.equal(row0.red, true)
  assert.equal(red, true)
})

test('无日期可断：按契约期从严红 + 位置漂移形态被抓', () => {
  const { rows, red } = scanAll([join(F, 'drt-undated-drift')], { dates: DATES })
  const row0 = firstOf(rows)
  assert.equal(row0.era, 'undated')
  assert.ok(row0.core.some(c => c.includes('位置漂移')))
  assert.equal(row0.red, true)
  assert.equal(red, true)
})

test('断代翻转：同一违约形态，pre → 不红 / contract → 红（口径不是装饰）', () => {
  const pre = scanAll([join(F, 'drt-violating-post')], { dates: { 'drt-violating-post': '2026-09-20' } })
  const con = scanAll([join(F, 'drt-violating-post')], { dates: { 'drt-violating-post': '2026-09-29' } })
  assert.equal(pre.red, false)
  assert.equal(con.red, true)
})

test('journal 未来日期异常旗（模型时间感不可信——显性化不无视）', () => {
  const last = journalFutureDate(join(F, 'drt-future-journal'), '2026-09-29')
  assert.equal(last, '2026-10-20')
  const { rows } = scanAll([join(F, 'drt-future-journal')], { dates: { 'drt-future-journal': '2026-09-29' }, today: '2026-09-29' })
  const row0 = firstOf(rows)
  assert.equal(row0.future, '2026-10-20')
  assert.equal(row0.core.length, 0) // 异常旗不计违约（INFO 级）
})

test('toDateStr：本地日期——跨午夜 UTC 滞后窗口不误判"未来"（mcp-hosts run 实录假阳性，UTC now=10-05 时本地 10-06 journal 被误报）', async () => {
  const { toDateStr } = await import('../../../checks/lib/gates/schema-scan-core.ts')
  const { localDateStr } = await import('../../../checks/lib/shared/local-date.ts')
  assert.equal(toDateStr, localDateStr, '单一正本：schema-scan 不得再自写日期实现（2026-11-03 D2）')
  assert.equal(toDateStr(new Date('2026-10-06T00:30:00')), '2026-10-06')
  assert.equal(toDateStr(new Date(2026, 9, 5, 23, 59)), '2026-10-05')
})

// ── 编制条件性（RFC 2026-09-29-schema-debt-clearance）──

test('quick_factual 编制豁免：条件件缺席不计违约，journal 记账在场则无 WARN', () => {
  const { rows, red } = scanAll([join(F, 'drt-quickfactual')], { dates: { 'drt-quickfactual': '2026-09-29' } })
  const row0 = firstOf(rows)
  assert.equal(row0.core.length, 0)
  assert.equal(row0.exempt.length, 2) // leads.md + review.md 双豁免
  assert.equal(row0.warn.length, 0)
  assert.equal(red, false)
})

test('quick_factual 但 journal 无补偿把关记账 → WARN（不静默不红，人工核对入口）', () => {
  const { rows, red } = scanAll([join(F, 'drt-quickfactual-silent')], { dates: { 'drt-quickfactual-silent': '2026-09-29' } })
  const row0 = firstOf(rows)
  assert.equal(row0.core.length, 0)
  assert.ok(row0.warn.length >= 1)
  assert.equal(red, false)
})

test('reviewed quick（protocol gates.critic≠none）缺 review.md 不再走 quick 豁免：leads 仍豁免，review 必红', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-schema-reviewed-quick-'))
  try {
    cpSync(join(F, 'drt-quickfactual'), dir, { recursive: true })
    writeFileSync(join(dir, 'protocol.json'), JSON.stringify({
      status: 'approved',
      approval_basis: 'auto',
      effort: { band: 'quick' },
      gates: { hitl1: 'none', hitl2: 'review', evidence_threshold: 'B', critic: 'both', claim_verification: 'off' },
    }))
    assert.equal(runType(dir), 'quick_factual', 'reviewed quick 仍是 quick 运行类型')
    const row = scanBundle(dir)
    assert.ok(row.core.some(c => c.includes('review.md')), 'critic=both 缺 review.md 必须 core 红')
    assert.ok(row.exempt.some(c => c.includes('leads.md')), 'quick 编制条件性仍保留 leads 豁免')
    assert.ok(!row.exempt.some(c => c.includes('review.md')), 'review.md 不得被 quick 类型吞成豁免')
  } finally {
    if (dirname(dir) === base && basename(dir).startsWith('dsh-schema-reviewed-quick-')) rmSync(dir, { recursive: true, force: true })
  }
})

test('无类型标记而条件件缺席 → 维持违约（豁免依据必须是 bundle 自带事实，不是名单）', () => {
  const { rows, red } = scanAll([join(F, 'drt-notyped-missing-leads')], { dates: { 'drt-notyped-missing-leads': '2026-09-29' } })
  const row0 = firstOf(rows)
  assert.ok(row0.core.some(c => c.includes('leads.md')))
  assert.equal(row0.exempt.length, 0)
  assert.equal(red, true)
})

test('具名非 quick 类型（exploratory_map / claim_verification）：条件件缺席仍红', () => {
  const base = realpathSync(tmpdir())
  for (const type of ['exploratory_map', 'claim_verification']) {
    const dir = mkdtempSync(join(base, 'dsh-schema-type-'))
    try {
      cpSync(join(F, 'drt-clean-post'), dir, { recursive: true })
      const q = readFileSync(join(dir, 'question.md'), 'utf8')
      writeFileSync(join(dir, 'question.md'), q.replace('## Decisions', `- 研究类型: ${type}\n\n## Decisions`))
      rmSync(join(dir, 'leads.md'))
      rmSync(join(dir, 'review.md'))
      assert.equal(runType(dir), 'other', `${type} 不得被当成 quick_factual`)
      const row = scanBundle(dir)
      assert.ok(row.core.some(c => c.includes('leads.md')), `${type}: leads.md 缺席应红`)
      assert.ok(row.core.some(c => c.includes('review.md')), `${type}: review.md 缺席应红`)
      assert.equal(row.exempt.length, 0, `${type}: 不应走 quick_factual 豁免`)
    } finally {
      // 守卫只决定删不删，不在 finally 里 throw（会吞掉 try 块的真实失败）
      if (dirname(dir) === base && basename(dir).startsWith('dsh-schema-type-')) rmSync(dir, { recursive: true, force: true })
    }
  }
})

test('run.md 在场但 contract/phase/next 非法：核心违约（D28）', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-schema-'))
  try {
    cpSync(join(F, 'drt-clean-post'), dir, { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- contract: 2026/10/23\n- phase: nope\n- next:\n')
    const row = scanBundle(dir)
    assert.ok(row.core.some(c => c.includes('既无 schema 也无合法 contract')))
    assert.ok(row.core.some(c => c.includes('run.md 的 phase')))
    assert.ok(row.core.some(c => c.includes('run.md 缺 next')))
  } finally {
    if (dirname(dir) === base && basename(dir).startsWith('dsh-schema-')) rmSync(dir, { recursive: true, force: true })
  }
})

// ── 整数契约（schema）：新 run 的断代与日期无关；旧形态读兼容 ──
const mkSchemaRun = (header: string) => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-schema-int-'))
  cpSync(join(F, 'drt-clean-post'), dir, { recursive: true })
  writeFileSync(join(dir, 'run.md'), `# Run\n${header}\n- phase: research\n- next: W1\n`)
  return { base, dir, cleanup: () => {
    if (dirname(dir) !== base || !basename(dir).startsWith('dsh-schema-int-')) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  } }
}

test('整数契约：schema 在场即现行契约——不看日期，也不要求 contract', () => {
  const { dir, cleanup } = mkSchemaRun('- schema: 2\n- created: 2026-10-28')
  try {
    const row = scanBundle(dir)
    assert.deepEqual(row.core, [])
    const { rows } = scanAll([dir], { dates: {} })
    const row0 = firstOf(rows)
    assert.equal(row0.era, 'contract')
    assert.equal(row0.date, '2026-10-28', '显示日期取 created，不落回 mtime')
    assert.equal(row0.red, false)
  } finally { cleanup() }
})

test('整数契约：未来 schema 判红（不猜语义，逼升工具）', () => {
  const { dir, cleanup } = mkSchemaRun('- schema: 99')
  try {
    const row = scanBundle(dir)
    assert.ok(row.core.some(c => c.includes('比本工具')), row.core.join(' | '))
    const { rows } = scanAll([dir], { dates: {} })
    assert.equal(firstOf(rows).red, true)
  } finally { cleanup() }
})

test('整数契约：schema 非法判红；schema 与 contract 全缺判红', () => {
  const bad = mkSchemaRun('- schema: two')
  try {
    assert.ok(scanBundle(bad.dir).core.some(c => c.includes('schema 非法')))
  } finally { bad.cleanup() }
  const neither = mkSchemaRun('- phase: research')
  try {
    assert.ok(scanBundle(neither.dir).core.some(c => c.includes('既无 schema 也无合法 contract')))
  } finally { neither.cleanup() }
})

test('整数契约：加粗 schema 行仍被识别；尾缀非法值判红——绝不退化成旧形态', () => {
  const bold = mkSchemaRun('- **schema**: 2\n- created: 2026-10-28')
  try {
    assert.equal(epochDateOf(bold.dir), '2026-10-28', '加粗 schema 行在场必须取 created，不能回落 contract/mtime')
    assert.equal(firstOf(scanAll([bold.dir], { dates: {} }).rows).era, 'contract', '加粗 schema 仍按现行从严')
  } finally { bold.cleanup() }
  const trailing = mkSchemaRun('- schema: 2 draft\n- created: 2026-10-28')
  try {
    assert.ok(scanBundle(trailing.dir).core.some(c => c.includes('schema 非法')), scanBundle(trailing.dir).core.join(' | '))
    assert.equal(epochDateOf(trailing.dir), '2026-10-28', '尾缀非法仍是 schema 行在场，取 created 不回落')
    const row = firstOf(scanAll([trailing.dir], { dates: {} }).rows)
    assert.equal(row.era, 'contract', '写了 schema 就按现行从严，不给契约前豁免')
    assert.equal(row.red, true)
  } finally { trailing.cleanup() }
  const legacy = mkSchemaRun('- **schema**: 2\n- created: 2026-10-28\n- contract: 2020-01-01')
  try {
    assert.equal(epochDateOf(legacy.dir), '2026-10-28', '残留 contract 不得把 schema 形态的下界往回拨')
  } finally { legacy.cleanup() }
})

test('整数契约：旧形态（contract 日期）读兼容——既有判定不变', () => {
  const { dir, cleanup } = mkSchemaRun('- contract: 2026-10-23')
  try {
    const row = scanBundle(dir)
    assert.equal(row.core.length, 0, row.core.join(' | '))
    const { rows } = scanAll([dir], { dates: {} })
    const row0 = firstOf(rows)
    assert.equal(row0.era, 'contract')
    assert.equal(row0.date, '2026-10-23')
  } finally { cleanup() }
})

test('D28 新 run 卫生：绝对路径 / ../drt_ / 跨 bundle [来源:] → 核心违约；旧场不扫', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-hygiene-'))
  try {
    cpSync(join(F, 'drt-clean-post'), dir, { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- contract: 2026-10-23\n- phase: research\n- next: W1\n')
    writeFileSync(join(dir, 'final.md'), '# F\n/Users/me/secret\n../drt_other/evidence/x.md\n[来源: ../drt_other/evidence/x.md]\n')
    const core = hygieneOf(dir)
    assert.ok(core.some(c => c.includes('绝对路径')))
    assert.ok(core.some(c => c.includes('../drt_')))
    assert.ok(core.some(c => c.includes('跨 bundle [来源:]')))
    // 旧场（无 run.md）不扫
    const old = mkdtempSync(join(base, 'dsh-hygiene-old-'))
    try {
      cpSync(join(F, 'drt-violating-pre'), old, { recursive: true })
      assert.deepEqual(hygieneOf(old), [])
    } finally { rmSync(old, { recursive: true, force: true }) }
  } finally {
    if (dirname(dir) === base && basename(dir).startsWith('dsh-hygiene-')) rmSync(dir, { recursive: true, force: true })
  }
})

// ── D28 卫生族：契约声明的「机械禁止」必须有红案例（RFC §7/§11；宪章卡 §10 B1）──
const mkNewRun = (tag: string) => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, `dsh-${tag}-`))
  cpSync(join(F, 'drt-clean-post'), dir, { recursive: true })
  writeFileSync(join(dir, 'run.md'), '# Run\n- contract: 2026-10-23\n- phase: research\n- next: W1\n')
  return { base, dir, cleanup: () => {
    if (dirname(dir) !== base || !basename(dir).startsWith(`dsh-${tag}-`)) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  } }
}

test('D28 卫生：绝对路径族（/home、/usr、/Library、/etc、盘符、~/）都算违约，不只 /Users/', () => {
  for (const line of ['/home/me/x', '/usr/local/share/x', '/Library/Preferences/x.plist', '/etc/hosts', 'C:\\Users\\me\\y', '~/z']) {
    const { dir, cleanup } = mkNewRun('hyg-path')
    try {
      writeFileSync(join(dir, 'journal.md'), `# J\n${line}\n`)
      const core = hygieneOf(dir)
      assert.ok(core.some(c => c.includes('绝对路径')), `${line}: ${core.join(' | ')}`)
    } finally { cleanup() }
  }
})

test('D28 卫生：反斜杠形态的 ../drt_ 也算跨 bundle 路径', () => {
  const { dir, cleanup } = mkNewRun('hyg-dotdot')
  try {
    writeFileSync(join(dir, 'journal.md'), '# J\n..\\drt_other\\evidence\\x.md\n')
    const core = hygieneOf(dir)
    assert.ok(core.some(c => c.includes('跨 bundle')), core.join(' | '))
  } finally { cleanup() }
})

test('D28 卫生：evidence/ 下的 json/txt 也做绝对路径与跨 bundle 扫描', () => {
  const { dir, cleanup } = mkNewRun('hyg-evidence-text')
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'evidence', 'b.json'), '{"note":"见 /usr/local/share/x 与 ..\\drt_other/final.md"}\n')
    const core = hygieneOf(dir)
    assert.ok(core.some(c => c.includes('evidence/b.json') && c.includes('绝对路径')), core.join(' | '))
    assert.ok(core.some(c => c.includes('evidence/b.json') && c.includes('跨 bundle')), core.join(' | '))
  } finally { cleanup() }
})

test('D28 卫生：bundle 内指令文件 / 可执行脚本 / symlink → 核心违约', () => {
  const { dir, cleanup } = mkNewRun('hyg-entry')
  try {
    writeFileSync(join(dir, 'AGENTS.md'), '# 第二指令通道\n')
    writeFileSync(join(dir, 'helper.sh'), 'echo hi\n')
    symlinkSync(join(dir, 'question.md'), join(dir, 'link.md'))
    const core = hygieneOf(dir)
    assert.ok(core.some(c => c.includes('指令文件')), core.join(' | '))
    assert.ok(core.some(c => c.includes('脚本')), core.join(' | '))
    assert.ok(core.some(c => c.includes('symlink')), core.join(' | '))
  } finally { cleanup() }
})

test('D28 卫生：未登记顶层条目 → 核心违约（RFC §11 顶层白名单）', () => {
  const { dir, cleanup } = mkNewRun('hyg-top')
  try {
    writeFileSync(join(dir, 'notes.txt'), 'x\n')
    assert.ok(hygieneOf(dir).some(c => c.includes('未登记顶层')), hygieneOf(dir).join(' | '))
  } finally { cleanup() }
})

test('D28 卫生：leads/ 分片必须在 leads.md 登记', () => {
  const { dir, cleanup } = mkNewRun('hyg-leads')
  try {
    mkdirSync(join(dir, 'leads'), { recursive: true })
    writeFileSync(join(dir, 'leads', 'axis-a.md'), '# 分片\n')
    assert.ok(hygieneOf(dir).some(c => c.includes('未登记分片')), hygieneOf(dir).join(' | '))
    writeFileSync(join(dir, 'leads.md'), '# Leads\n\n- leads/axis-a.md\n')
    assert.equal(hygieneOf(dir).some(c => c.includes('未登记分片')), false)
  } finally { cleanup() }
})

test('D28 卫生：ops 生成物（audit/node-gate/acceptance）不回踩绝对路径门', () => {
  const { dir, cleanup } = mkNewRun('hyg-ops')
  try {
    writeFileSync(join(dir, 'acceptance.md'), '# Acceptance\n\n| 会话语料根 | `/Users/me/sessions` |\n')
    writeFileSync(join(dir, 'audit.md'), '# Audit\n\n语料根：/Users/me/sessions\n')
    assert.deepEqual(hygieneOf(dir).filter(c => c.includes('绝对路径')), [])
  } finally { cleanup() }
})

test('D28 phase=delivery 必须落 final/vN 与 review 终局（卡 §10 B1）', () => {
  const { dir, cleanup } = mkNewRun('hyg-delivery')
  try {
    rmSync(join(dir, 'final'), { recursive: true, force: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- contract: 2026-10-23\n- phase: delivery\n- next: present\n')
    const core = scanBundle(dir).core
    assert.ok(core.some(c => c.includes('phase=delivery')), core.join(' | '))
  } finally { cleanup() }
})

// ── 读者版落点（门C / 可读终稿）──

test('D28 顶层白名单：final/readable-v1.md 合法；run 根 readable-final.md 违约', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'schema-reader-'))
  onTestFinished(() => {
    if (dirname(dir) !== base || !basename(dir).startsWith('schema-reader-')) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  })
  writeFileSync(join(dir, 'run.md'), '# Run\n- contract: 2026-10-23\n- phase: delivery\n- next: none\n')
  mkdirSync(join(dir, 'final'), { recursive: true })
  writeFileSync(join(dir, 'final', 'readable-v1.md'), '# 读者版\n\n> 对应 canonical: final/v1.md\n')
  assert.deepEqual(hygieneOf(dir), [], 'final/ 下的读者版不是顶层白名单对象')

  writeFileSync(join(dir, 'readable-final.md'), '# 读者版（错误落点）\n')
  assert.ok(hygieneOf(dir).some(c => c.includes('未登记顶层条目 readable-final.md')),
    'run 根放 readable-final.md 必须核心违约（落点是 final/，不是根）')
})

// ── 研究类型解析（门C/编制豁免的共同依据）──

test('runType：优先读 HITL1 字段/节，不被用户原话里的「不是快速事实核查」误判', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'schema-runtype-'))
  onTestFinished(() => {
    if (dirname(dir) !== base || !basename(dir).startsWith('schema-runtype-')) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  })
  const write = (text: string) =>{  writeFileSync(join(dir, 'question.md'), text) }

  write('# Q\n- 研究类型: claim_verification（判型命中 P4）\n- 用户原话: "请按主张验证处理，不是快速事实核查"\n')
  assert.equal(runType(dir), 'other', '字段优先：claim_verification 不被引用句误判')

  write('# Q\n## 研究类型\n\nquick_factual（快速事实核查）\n')
  assert.equal(runType(dir), 'quick_factual', '节形态仍认 quick_factual')

  write('# Q\n- 研究类型: **quick_factual**\n')
  assert.equal(runType(dir), 'quick_factual', '强调符不影响字段值')

  write('# Q\n用户原话: "不是快速事实核查"\n')
  assert.equal(runType(dir), 'other', '无字段时否定引用不触发 quick_factual')
})

test('见证下界：schema 形态取 created（不让新 run 丢掉时间下界）', () => {
  const withSchema = mkSchemaRun('- schema: 2\n- created: 2026-10-28')
  try {
    assert.equal(epochDateOf(withSchema.dir), '2026-10-28')
  } finally { withSchema.cleanup() }
  const withContract = mkSchemaRun('- contract: 2026-10-23')
  try {
    assert.equal(epochDateOf(withContract.dir), '2026-10-23')
  } finally { withContract.cleanup() }
  const both = mkSchemaRun('- schema: 2\n- created: 2026-10-28\n- contract: 2020-01-01')
  try {
    assert.equal(epochDateOf(both.dir), '2026-10-28', 'schema 在场只认 created——残留 contract 不得把下界往回拨')
  } finally { both.cleanup() }
  const neither = mkSchemaRun('- phase: research')
  try {
    assert.equal(epochDateOf(neither.dir), '', '两者都没有 = 空串（交门禁判红，不静默给下界）')
  } finally { neither.cleanup() }
})

test('整数契约：低版本不是豁免口（schema: 1 + created 仍判红）', () => {
  const { dir, cleanup } = mkSchemaRun('- schema: 1\n- created: 2026-10-28')
  try {
    const row = scanBundle(dir)
    assert.ok(row.core.some(c => c.includes('低于本工具')), row.core.join(' | '))
    const { rows } = scanAll([dir], { dates: {} })
    const row0 = firstOf(rows)
    assert.equal(row0.era, 'contract', '写 schema 就按现行从严，不给契约前豁免')
    assert.equal(row0.red, true)
  } finally { cleanup() }
})

test('整数契约：schema 形态缺 created 判红（bundle 里唯一的人读时间）', () => {
  const { dir, cleanup } = mkSchemaRun('- schema: 2')
  try {
    const row = scanBundle(dir)
    assert.ok(row.core.some(c => c.includes('缺 created')), row.core.join(' | '))
  } finally { cleanup() }
})

test('模板自洽：按 templates/run/run.md 造的新 run 零核心违约（契约期 = created）', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-template-'))
  try {
    const tpl = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packages', 'deep-research-pack', 'content', 'templates', 'run', 'run.md'), 'utf8')
      .replaceAll('YYYY-MM-DD', '2026-10-28')
    writeFileSync(join(dir, 'run.md'), tpl)
    writeFileSync(join(dir, 'question.md'), '# Q\n\n## Decisions（append-only，最新在上）\n\n- 2026-10-28 HITL1 拍板\n')
    writeFileSync(join(dir, 'topics.md'), '# T\n')
    writeFileSync(join(dir, 'leads.md'), '# L\n')
    writeFileSync(join(dir, 'findings.md'), '# F\n')
    writeFileSync(join(dir, 'final.md'), '# Final\n')
    mkdirSync(join(dir, 'final'), { recursive: true })
    writeFileSync(join(dir, 'final', 'v1.md'), '# Final v1\n')
    writeFileSync(join(dir, 'review.md'), '# Review\n\nreadiness: PASS\n')
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\nsource_url: https://example.com\n---\n\n> quote\n')
    const row = scanBundle(dir)
    assert.deepEqual(row.core, [], row.core.join(' | '))
    const { rows } = scanAll([dir], { dates: {} })
    const row0 = firstOf(rows)
    assert.equal(row0.date, '2026-10-28', '展示日期取 created')
    assert.equal(row0.era, 'contract')
    assert.equal(row0.red, false)
  } finally {
    if (dirname(dir) === base && basename(dir).startsWith('dsh-template-')) rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-11-12：BUG-076——白名单漏 protocol.json/protocol/protocol-audit.md/review/waves，
// 新契约 run 必红。还原法 = 从 TOP_LEVEL_ALLOWED 删这 5 项。
test('BUG-076 D28 白名单：协议 / claim 复核 / wave 新 canonical 件不再假红，真违约仍红', () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'dsh-schema-top-'))
  try {
    writeFileSync(join(dir, 'run.md'), '# Run\n\n- contract: 2026-10-23\n')
    for (const name of ['protocol.json', 'protocol-audit.md']) writeFileSync(join(dir, name), '{}\n')
    for (const name of ['protocol', 'review', 'waves']) mkdirSync(join(dir, name), { recursive: true })
    writeFileSync(join(dir, 'x.py'), 'print(1)\n')
    const core = hygieneOf(dir)
    assert.ok(core.some(c => c.includes('x.py')), '真违约必须仍红')
    for (const name of ['protocol.json', 'protocol-audit.md', 'protocol', 'review', 'waves']) {
      assert.equal(core.some(c => c.includes(name)), false, `${name} 不得再判未登记`)
    }
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-11-18：BUG-269——active next none / delivery delivered none / 非停放 parked 原因 / 终态 next 非 none 各自红。
// ── BUG-269：phase × next/delivered/parked 矩阵 ────────────────────────────────
test('phase 与 next/delivered/parked 矛盾 → 核心违约；一致 → 绿（BUG-269）', () => {
  const run = (phase: string, next: string, delivered: string, parked: string) =>
    `# Run\n- schema: 2\n- created: 2026-11-18\n- phase: ${phase}\n- next: ${next}\n- delivered: ${delivered}\n- parked: ${parked}\n`
  const cases = [
    ['research', 'none', 'none', 'none', 'next 为 none'],
    ['delivery', 'HITL2', 'none', 'none', '交付段必须有回执'],
    ['research', 'W1', 'none', '用户暂停', '非停放期必须 none'],
    ['parked', 'none', 'none', 'none', '停放必须有原因'],
    ['accepted', 'W1', 'v1 @ t', 'none', 'next 不是 none'],
  ] as const
  for (const [phase, next, delivered, parked, needle] of cases) {
    const { dir, cleanup } = mkSchemaRun('- schema: 2')
    try {
      writeFileSync(join(dir, 'run.md'), run(phase, next, delivered, parked))
      const row = scanBundle(dir)
      assert.ok(row.core.some(c => c.includes(needle)), `${phase}: ${row.core.join(' | ')}`)
    } finally { cleanup() }
  }
  const ok = mkSchemaRun('- schema: 2')
  try {
    writeFileSync(join(ok.dir, 'run.md'), run('research', 'W1', 'none', 'none'))
    assert.deepEqual(scanBundle(ok.dir).core, [])
    writeFileSync(join(ok.dir, 'run.md'), run('parked', 'none', 'none', '用户暂停：等待预算'))
    assert.deepEqual(scanBundle(ok.dir).core, [])
  } finally { ok.cleanup() }
})

// 负例留证 2026-11-28：BUG-483——schema-scan hygieneOf 把网站相对路径 `/media/1575` 误杀为 Linux 挂载点，
// 且扫 evidence/*.md `## 原文摘录` 的逐字报错栈。红配方：恢复宽泛 `/media/` 正则或移除引文块豁免 → 本例红。
test('BUG-483 hygieneOf：排除 `/media/1575` 站点相对路径与 evidence 原文摘录，仍拦截真实宿主路径与 `/media/user/usb`', () => {
  const dir = mkdtempSync(join(tmpdir(), 'schema-483-'))
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- schema: 2\n- created: 2026-11-28\n- phase: research\n- next: W1\n')
    writeFileSync(
      join(dir, 'evidence', 't4-reg.md'),
      '## 原文摘录\n\n> OSError: /home/mtp/Ascend/lib.so\n> [PDF](/media/1575)\n\n## 解读\n\n新闻稿指向 `/media/1575`。\n',
    )
    assert.deepEqual(hygieneOf(dir), [], '站点相对链接 /media/1575 与原文摘录 /home/mtp/... 不得误红')

    // 负控1：真实 Linux 挂载路径 /media/bob/usb-drive 仍须红
    writeFileSync(join(dir, 'final.md'), '本地挂载 /media/bob/usb-drive/data.csv\n')
    assert.ok(hygieneOf(dir).some(c => c.includes('final.md 含绝对路径')), '真实 /media/user/disk 仍须红')

    // 负控2：evidence ## 解读 节出现 /Users/... 仍须红
    rmSync(join(dir, 'final.md'))
    writeFileSync(join(dir, 'evidence', 't4-reg.md'), '## 原文摘录\n\n> ok\n\n## 解读\n\n见 /Users/bob/raw.txt\n')
    assert.ok(hygieneOf(dir).some(c => c.includes('t4-reg.md 含绝对路径')), 'evidence 解读节含 /Users/ 仍须红')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-01：BUG-498——报错引文里的 home 绝对前缀（EPERM 原文，真实 run 的 leads.md 实抓）
// 也是 D28 违约；换成 <HOME> 占位即合规。红配方：ABS_PATH_RE 收窄到只认行首路径 → 本例红（漏检）。
test('BUG-498：引文内 home 绝对前缀判 D28 违约；<HOME> 占位不判', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-hygiene-498-'))
  try {
    cpSync(join(F, 'drt-clean-post'), dir, { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- contract: 2026-10-23\n- phase: research\n- next: W1\n')
    writeFileSync(join(dir, 'leads.md'), "# Leads\n\n| 缓存写入 | `EPERM: operation not permitted, mkdir '/Users/me/Library/Caches/x'` |\n")
    assert.ok(hygieneOf(dir).some(c => c.includes('leads.md') && c.includes('绝对路径')), '引文内 home 绝对前缀必须判违约')
    writeFileSync(join(dir, 'leads.md'), "# Leads\n\n| 缓存写入 | `EPERM: operation not permitted, mkdir '<HOME>/Library/Caches/x'` |\n")
    assert.ok(!hygieneOf(dir).some(c => c.includes('leads.md')), '<HOME> 占位形态不判违约')
  } finally {
    if (dirname(dir) === base && basename(dir).startsWith('dsh-hygiene-498-')) rmSync(dir, { recursive: true, force: true })
  }
})

test('EXP-053 schema-scan：空 final.md 与 review.md PASS | FAIL 占位模板必须判红', () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'schema-053-'))
  try {
    cpSync(join(F, 'drt-clean-post'), dir, { recursive: true })
    writeFileSync(join(dir, 'final.md'), '   \n')
    writeFileSync(join(dir, 'review.md'), '# Review\n\n- readiness: PASS | FAIL\n')
    const row = scanBundle(dir)
    assert.ok(row.core.some(c => /final\.md/i.test(c)), `空白 final.md 不得当成合法终稿: ${JSON.stringify(row.core)}`)
    assert.ok(row.core.some(c => /readiness/i.test(c)), `PASS | FAIL 占位行不得当成有效 readiness 判定: ${JSON.stringify(row.core)}`)
  } finally {
    if (dirname(dir) === base && basename(dir).startsWith('schema-053-')) rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-05：BUG-611——evidence/ 仅含抓包失败哨兵 _failed.md 时，旧实现仅用 .endsWith('.md') 放行假绿。
// 红配方：把 isEvidenceCardName 换回 f.endsWith('.md') → 本例红。
test('BUG-611 schema-scan：evidence/ 仅有 _failed.md 哨兵时判空违约；大写 .MD 真实证据卡合法', () => {
  const { dir, cleanup } = mkSchemaRun('- schema: 2\n- created: 2026-12-01')
  try {
    rmSync(join(dir, 'evidence'), { recursive: true, force: true })
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'evidence', '_failed.md'), '# Failed\n- https://failed.example.invalid/404\n')
    const failedOnly = scanAll([dir], { dates: {} })
    assert.equal(failedOnly.red, true, '只有 _failed.md 哨兵、零张真实证据卡不得假绿')
    const failedRow = firstOf(failedOnly.rows)
    assert.ok(failedRow.core.some(c => c.includes('evidence/ 空')), `应明确报 evidence/ 空: ${JSON.stringify(failedRow.core)}`)

    // 互补正控：真实证据卡使用大写 .MD 扩展名应视为有效证据卡
    writeFileSync(join(dir, 'evidence', 'SEC-10K.MD'), '---\nsource_url: https://example.com\n---\n\n> quote\n')
    const withReal = scanAll([dir], { dates: {} })
    assert.equal(firstOf(withReal.rows).core.some(c => c.includes('evidence/ 空')), false, '真实 .MD 证据卡不得被判空')
  } finally { cleanup() }
})

// 负例留证 2026-12-13：BUG-807——quick_factual 已豁免 review.md 缺席，但交付段仍无条件要求
// review readiness，导致每场正常交付的 quick_factual 假红。红配方：删掉 `type !== 'quick_factual'`
// 条件 → 下方 delivery/accepted 两例 core 出现「review.md 终局 readiness」。
test('BUG-807：已交付的 quick_factual 不再因 review.md 缺席假红；非 quick_factual 仍要求', () => {
  const make = (type: string, phase: 'delivery' | 'accepted'): string => {
    const dir = mkdtempSync(join(tmpdir(), 'schema-qf-'))
    for (const sub of ['evidence', 'final']) mkdirSync(join(dir, sub), { recursive: true })
    writeFileSync(join(dir, 'question.md'), `# Q\n\n## 研究类型\n\n- ${type}\n\n## Decisions\n- protocol: v1\n`)
    writeFileSync(join(dir, 'run.md'), `schema: 2\ncreated: 2026-12-13\nphase: ${phase}\nnext: none\ndelivered: qf/final/v1.md\nparked: none\n`)
    writeFileSync(join(dir, 'topics.md'), '# T\n## T1\n')
    writeFileSync(join(dir, 'findings.md'), '# F\n')
    writeFileSync(join(dir, 'final.md'), '# Final\n')
    writeFileSync(join(dir, 'final', 'v1.md'), '# Final v1\n')
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\nsource_url: https://example.com\nretrieved_at: 2026-12-13\nquality: A\nfound_by: scout\nsupports:\n  - T1\nlens: factual\n---\nBody\n')
    return dir
  }
  const dirs: string[] = []
  try {
    for (const phase of ['delivery', 'accepted'] as const) {
      const quick = make('quick_factual', phase)
      dirs.push(quick)
      const row = rawScanBundle(quick)
      assert.ok(!row.core.some(c => c.includes('review.md')), `${phase}: 已交付 quick_factual 不得因 review.md 缺席假红：${row.core.join('；')}`)
      const regular = make('comparison', phase)
      dirs.push(regular)
      const regularRow = rawScanBundle(regular)
      assert.ok(regularRow.core.some(c => c.includes('review.md')), `${phase}: 非 quick_factual 缺 review 仍必须红`)
    }
  } finally {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-868——修复前 hygieneOf 只扫 .md（及 evidence json），final/html、
// final/brief*.json 漏扫；OPS_ARTIFACTS 按 basename 跳过 final/audit.md；[来源：] 全角冒号不认。
test('BUG-868 hygieneOf：final/ HTML/JSON/MD、嵌套 ops 同名件与全角 [来源：] 都要扫', () => {
  const { dir, cleanup } = mkNewRun('hyg-868')
  try {
    mkdirSync(join(dir, 'final'), { recursive: true })
    writeFileSync(join(dir, 'final', 'report.html'), '<p> /Users/alice/html</p>\n')
    writeFileSync(join(dir, 'final', 'brief-extra.json'), '{"note":"/Users/alice/json"}\n')
    writeFileSync(join(dir, 'final', 'NOTES.MD'), '# N\n/Users/alice/md\n')
    writeFileSync(join(dir, 'final', 'audit.md'), '# A\n/Users/alice/ops\n')
    writeFileSync(join(dir, 'final', 'cross.md'), '见 [来源：drt_other/final.md]\n')
    const core = hygieneOf(dir)
    for (const name of ['final/report.html', 'final/brief-extra.json', 'final/NOTES.MD', 'final/audit.md']) {
      assert.ok(core.some(c => c.includes(name) && c.includes('绝对路径')), `${name} 必须被扫描：${core.join(' | ')}`)
    }
    assert.ok(core.some(c => c.includes('final/cross.md') && c.includes('跨 bundle [来源:]')), '全角 [来源：] 的跨 bundle 引用必须被抓')
  } finally { cleanup() }
})

// 负例留证 2026-12-20：BUG-874——修复前 runTypeFromQuestionText：`## 研究类型` 遇到空行就
// 回落全文子串；英文 `- Research Type:` 不认；代码块/否定句中的 quick_factual 也被子串命中。
// 三个 PoC 都判 quick_factual → 直接豁免 Critic/reader 门。修复后字段/节优先且只认字段。
test('BUG-874 runType：只认中英文字段；空行节 / 英文否定 / 代码块均不判 quick_factual', () => {
  const base = realpathSync(tmpdir())
  const cases: Array<[string, string, 'quick_factual' | 'other' | null]> = [
    ['空行节 comparative', '# Q\n## 研究类型\n\ncomparative\n', 'other'],
    ['英文 deep_dive + 否定原话', '# Q\n- Research Type: deep_dive\n\n- 用户原话: "无需快速事实核查"\n', 'other'],
    ['代码块 quick_factual', '# Q\n```\nquick_factual\n```\n', 'other'],
    ['英文 quick 正控', '# Q\n- Research Type: quick_factual\n', 'quick_factual'],
    ['中文字段正控', '# Q\n- 研究类型：**quick_factual**\n', 'quick_factual'],
  ]
  for (const [label, text, expected] of cases) {
    const dir = mkdtempSync(join(base, 'schema-runtype-874-'))
    try {
      writeFileSync(join(dir, 'question.md'), text)
      assert.equal(runType(dir), expected, label)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  }
})

// 负例留证 2026-12-21：BUG-889——runTypeFromQuestionText 的字段循环读原始行（未 maskMarkdownLines），
// 代码围栏里的 `- 研究类型: quick_factual` 与未填模板的占位值（quick_factual | exploratory_map | …）
// 都被判 quick_factual → 整套编制/审查豁免。红配方：去掉 maskMarkdownLines 或把 quickValue 改回前缀正则。
test('BUG-889 runType：围栏内字段与未填模板占位不算 quick_factual', async () => {
  const { runTypeFromQuestionText } = await import('../../../packages/deep-research-pack/src/lib/review/review-readiness.ts')
  const fenced = '# Q\n\n```markdown\n- 研究类型: quick_factual\n```\n\n## HITL1 Alignment Snapshot\n\n- 研究类型: exploratory_map\n'
  assert.equal(runTypeFromQuestionText(fenced), 'other', '围栏里的字段不得夺权')
  const template = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'packages', 'deep-research-pack', 'content', 'templates', 'run', 'question.md'), 'utf8')
  assert.equal(runTypeFromQuestionText(template), 'other', '未填模板的占位值不是 quick_factual')
  assert.equal(runTypeFromQuestionText('# Q\n\n- 研究类型: quick_factual\n'), 'quick_factual', '正控：真实 quick_factual 字段')
  assert.equal(runTypeFromQuestionText('# Q\n\n## 研究类型\n\nquick_factual（快速事实核查）\n'), 'quick_factual', '正控：节形态 quick_factual')
  assert.equal(runTypeFromQuestionText('# Q\n\n- 研究类型: exploratory_map\n'), 'other', '正控：真实 other 字段')
})

// 负例留证 2026-12-21：BUG-896——hygieneOf 的 ABS_PATH_RE 只认 Windows 反斜杠，C:/Users/... 漏判。
test('BUG-896 hygieneOf：Windows 正斜杠绝对路径 C:/Users/… 也判核心违约', () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'schema-896-'))
  try {
    writeFileSync(join(dir, 'run.md'), '# Run\n- schema: 2\n- created: 2026-12-21\n- phase: research\n- next: W1\n- delivered: none\n- parked: none\n')
    writeFileSync(join(dir, 'question.md'), '# Q\n\n见 C:/Users/alice/x.txt\n')
    const core = hygieneOf(dir)
    assert.ok(core.some(c => c.includes('question.md') && c.includes('绝对路径')), core.join(' | '))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-22：BUG-1060 — hygieneOf 传尾斜杠 drt_foo/ 时不得截歪相对路径。
test('BUG-1060 hygieneOf：有无尾斜杠输出逐项完全一致', () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'schema-1060-'))
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- schema: 2\n- created: 2026-12-22\n- phase: research\n- next: W1\n')
    writeFileSync(join(dir, 'evidence', 'e1.md'), '## 原文摘录\n> /Users/alice/x\n')
    writeFileSync(join(dir, 'evidence', 'extra.json'), '{"p":"/Users/alice/y"}\n')
    writeFileSync(join(dir, 'audit.md'), '# Audit\n/Users/alice/sessions\n')
    assert.deepEqual(hygieneOf(`${dir}/`), hygieneOf(dir))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-23：BUG-1117 — 拦截小写 agents.md、](../drt_other/final.md) 与 file:///Users/a/b；否定散文不通过 readiness 检查。
test('BUG-1117 schema-scan-core：大小写无关指令文件、跨 bundle 链接前缀、file:///Users/ 与否定散文 readiness', () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'schema-1117-'))
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- schema: 2\n- created: 2026-12-23\n- phase: research\n- next: W1\n')
    writeFileSync(join(dir, 'agents.md'), '# sneaky')
    writeFileSync(join(dir, 'findings.md'), 'See [other](../drt_other/final.md) and file:///Users/alice/secret.txt\n')
    const issues = hygieneOf(dir)
    assert.ok(issues.some(s => s.includes('agents.md')), `BUG-1117：应拦截小写 agents.md：${JSON.stringify(issues)}`)
    assert.ok(issues.some(s => s.includes('绝对路径')), `BUG-1117：应拦截 file:///Users/：${JSON.stringify(issues)}`)
    assert.ok(issues.some(s => s.includes('跨 bundle') || s.includes('drt_')), `BUG-1117：应拦截 ](../drt_other/final.md)：${JSON.stringify(issues)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('scanBundle 识别 review.md 的标题态与轮次 readiness 判定，与 terminalReadiness 同源', () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'schema-readiness-heading-'))
  try {
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    mkdirSync(join(dir, 'final'), { recursive: true })
    writeFileSync(join(dir, 'run.md'), '# Run\n- schema: 2\n- created: 2026-12-28\n- phase: delivery\n- next: none\n- delivered: final/v1.md\n- parked: none\n')
    writeFileSync(join(dir, 'question.md'), '# Q\n- 研究类型: comparison\n## Decisions\n- HITL1 ok\n')
    writeFileSync(join(dir, 'topics.md'), '## T1: test\n- scope_role: primary\n')
    writeFileSync(join(dir, 'leads.md'), '### lead\n')
    writeFileSync(join(dir, 'findings.md'), '## F1\n')
    writeFileSync(join(dir, 'evidence', 'e1.md'), '# e1\n')
    writeFileSync(join(dir, 'final.md'), '# Report\n')
    writeFileSync(join(dir, 'final', 'v1.md'), '# Report\n')
    writeFileSync(join(dir, 'review.md'), '# Review\n\n## readiness（终局）: PASS\n')
    const res = scanBundle(dir)
    assert.equal(res.core.some(item => item.includes('readiness')), false, `不应误报缺 readiness：${JSON.stringify(res.core)}`)

    writeFileSync(join(dir, 'review.md'), '# Review\n\n## 审查轮次 2\nreadiness: FAIL\n')
    const roundRes = scanBundle(dir)
    assert.equal(roundRes.core.some(item => item.includes('readiness')), false, `轮次标题态 FAIL 同样算已表态 readiness：${JSON.stringify(roundRes.core)}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
