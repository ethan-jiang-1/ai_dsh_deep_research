// 负例留证 2026-11-14：D55 守卫台账全量收口——覆盖 D-1（24）+ D-2（17）+ 批 A–D（31）共 72 张卡，
// 并与 asset-ledger 的 AST 推导 oracleType 及守卫文件内的 test('...BUG-nnn...') 标题做双向对账。
// 红配方：删任一条入账卡、篡改 oracleType 使其偏离 asset-ledger、或删守卫测试标题中的 BUG-nnn → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assetLedgerOf, BUG_ID_EXACT_RE, BUG_ID_GLOBAL_RE, listTestFiles } from '../../../checks/lib/test-infra/asset-ledger.ts'

interface GuardLedgerBug {
  id: string
  mechanism?: string
  guard: string | null
  oracleType: string
  status: string
  redRecipe?: string
  reason?: string
  trigger?: string
  supersededBy?: string
}

interface GuardLedger {
  version?: number
  scope?: string
  bugs: GuardLedgerBug[]
}

interface GuardAsset {
  path: string
  oracleType: string
}

function parseGuardLedger(raw: string): GuardLedger {
  const parsed: unknown = JSON.parse(raw)
  if (typeof parsed !== 'object' || parsed === null || !('bugs' in parsed) || !Array.isArray(parsed.bugs)) {
    throw new Error('guard-ledger/ledger.json must be an object with bugs array')
  }
  return parsed as GuardLedger
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const LEDGER: GuardLedger = parseGuardLedger(readFileSync(join(ROOT, 'tests/fixtures/guard-ledger/ledger.json'), 'utf8'))
const ASSET_BY_PATH = new Map<string, GuardAsset>(assetLedgerOf(ROOT, listTestFiles(ROOT)).map(a => [a.path, a]))
const ORACLE_TYPES = new Set(['structured', 'external', 'canonical', 'self-referential', 'smoke-only', 'none'])
const STATUSES = new Set(['closed', 'partial', 'provisional', 'deferred', 'superseded'])

const D1 = ['003', '009', '010', '012', '013', '018', '022', '024', '026', '027', '028', '030', '033', '034', '036', '045', '051', '059', '061', '063', '079', '080', '095', '136']
const D2 = ['001', '011', '016', '023', '025', '031', '032', '037', '042', '047', '055', '072', '106', '108', '112', '113', '152']
const BATCH_AC = Array.from({ length: 24 }, (_, idx) => String(160 + idx))
const BATCH_D = Array.from({ length: 7 }, (_, idx) => String(184 + idx))
const BATCH_E = Array.from({ length: 8 }, (_, idx) => String(191 + idx))
const BATCH_F = Array.from({ length: 10 }, (_, idx) => String(199 + idx))
const SCOPED_IDS = [...D1, ...D2, ...BATCH_AC, ...BATCH_D, ...BATCH_E, ...BATCH_F].map(n => `BUG-${n}`)

function claimedBugIdsInTestSource(text: string): Set<string> {
  const claimed = new Set<string>()
  for (const m of text.matchAll(/^\s*(?:await\s+)?(?:t\.)?(?:test|it)\(\s*(['"`])((?:\\.|(?!\1)[^\n])*)\1/gm)) {
    const body = m[2]
    if (body === undefined) continue
    for (const idMatch of body.matchAll(BUG_ID_GLOBAL_RE)) claimed.add(idMatch[0])
  }
  return claimed
}

/** 反向判据：测试标题声称的 BUG-nnn（≥191）必须在台账里——账 → 守卫之外的第二方向。 */
function unledgeredClaimedBugs({ files, readText, ledgerIds }: {
  files: string[]
  readText: (rel: string) => string
  ledgerIds: Set<string>
}): string[] {
  const missing = new Set<string>()
  for (const file of files) {
    for (const id of claimedBugIdsInTestSource(readText(file))) {
      if (Number(id.slice(4)) >= 191 && !ledgerIds.has(id)) missing.add(id)
    }
  }
  return [...missing].sort()
}

function validateGuardLedger(
  ledger: { bugs?: GuardLedgerBug[] },
  { assetByPath, readText, fileExists, requiredIds }: {
    assetByPath: Map<string, GuardAsset>
    readText: (rel: string) => string
    fileExists: (rel: string) => boolean
    requiredIds: string[]
  },
): string[] {
  const problems: string[] = []
  const bugs = Array.isArray(ledger?.bugs) ? ledger.bugs : []
  const byId = new Map<string, GuardLedgerBug>()
  for (const bug of bugs) {
    if (byId.has(bug.id)) problems.push(`${bug.id}: 重复条目`)
    byId.set(bug.id, bug)
    if (!BUG_ID_EXACT_RE.test(bug.id)) problems.push(`${bug.id}: id 形状非法`)
    if (typeof bug.mechanism !== 'string' || bug.mechanism.trim() === '') problems.push(`${bug.id}: mechanism 为空`)
    if (!ORACLE_TYPES.has(bug.oracleType)) problems.push(`${bug.id}: oracleType 非法 (${bug.oracleType})`)
    if (!STATUSES.has(bug.status)) problems.push(`${bug.id}: status 非法 (${bug.status})`)
    if (bug.status === 'deferred') {
      if (bug.guard !== null) problems.push(`${bug.id}: deferred 不得声明 guard`)
      if (!bug.reason || !bug.trigger) problems.push(`${bug.id}: deferred 缺 reason/trigger`)
      continue
    }
    if (bug.status === 'superseded') {
      if (bug.guard !== null) problems.push(`${bug.id}: superseded 不得声明 guard`)
      if (bug.oracleType !== 'none') problems.push(`${bug.id}: superseded 的 oracleType 必须为 none (${bug.oracleType})`)
      if (!bug.supersededBy || bug.supersededBy.trim() === '') {
        problems.push(`${bug.id}: superseded 缺 supersededBy`)
      } else if (!fileExists(bug.supersededBy)) {
        problems.push(`${bug.id}: supersededBy 路径不存在 (${bug.supersededBy})`)
      }
      if (!bug.reason || bug.reason.trim() === '') problems.push(`${bug.id}: superseded 缺 reason`)
      continue
    }
    if (typeof bug.guard !== 'string' || bug.guard === '') {
      problems.push(`${bug.id}: 非 deferred 缺 guard`)
      continue
    }
    if (!fileExists(bug.guard)) {
      problems.push(`${bug.id}: guard 路径不存在 (${bug.guard})`)
      continue
    }
    if (typeof bug.redRecipe !== 'string' || bug.redRecipe.trim() === '') {
      problems.push(`${bug.id}: 缺 redRecipe`)
    }
    if (bug.status === 'partial' && (!bug.reason || !bug.trigger)) {
      problems.push(`${bug.id}: partial 缺 reason/trigger`)
    }
    if (bug.oracleType === 'self-referential') {
      if (bug.status !== 'provisional') problems.push(`${bug.id}: self-referential 守卫只能标 provisional`)
      if (!bug.trigger) problems.push(`${bug.id}: self-referential 守卫缺 trigger`)
    }
    if (bug.guard.startsWith('tests/')) {
      const asset = assetByPath.get(bug.guard)
      if (!asset) {
        problems.push(`${bug.id}: guard 未登记在 asset-ledger (${bug.guard})`)
      } else if (bug.oracleType !== asset.oracleType) {
        problems.push(`${bug.id}: oracleType 失配——guard-ledger=${bug.oracleType} vs asset-ledger=${asset.oracleType} (${bug.guard})`)
      }
      const claimed = claimedBugIdsInTestSource(readText(bug.guard))
      if (!claimed.has(bug.id)) {
        problems.push(`${bug.id}: 守卫文件 ${bug.guard} 的 test() 标题未声称 ${bug.id}`)
      }
    }
  }
  for (const id of requiredIds) {
    if (!byId.has(id)) problems.push(`缺账：${id}`)
  }
  return problems
}

// 负例留证 2026-11-16：BUG-201——删掉台账里的 BUG-191…198（或任一新批守卫）→ 全量对账红；
// 给守卫加一个未入账的 BUG-199 标题 → 反向判据红。还原 → 绿。
test('guard ledger 全量对账：90 张卡齐全、反向无未入账守卫、oracleType 零冲突、标题逐卡绑定（BUG-201）', () => {
  assert.equal(LEDGER.version, 1, 'ledger version 必须是 1')
  assert.ok(typeof LEDGER.scope === 'string' && LEDGER.scope !== '', 'scope 必须写清覆盖范围')
  const maxBugId = LEDGER.bugs.reduce((max, bug) => {
    const match = /^BUG-(\d+)$/.exec(bug.id)
    return match === null ? max : Math.max(max, Number(match[1]))
  }, 0)
  assert.ok(maxBugId > 0 && LEDGER.scope.includes(`BUG-${maxBugId}`), `scope 必须点名最新入账 BUG-${maxBugId}`)
  assert.equal(SCOPED_IDS.length, 90, '目标闭集应为 90 张卡（D-1/D-2/A–F）')
  const sourceCache = new Map<string, string>()
  const readText = (rel: string): string => {
    const cached = sourceCache.get(rel)
    if (cached !== undefined) return cached
    const text = readFileSync(join(ROOT, rel), 'utf8')
    sourceCache.set(rel, text)
    return text
  }
  const problems = validateGuardLedger(LEDGER, {
    assetByPath: ASSET_BY_PATH,
    readText,
    fileExists: (rel: string) => existsSync(join(ROOT, rel)),
    requiredIds: SCOPED_IDS,
  })
  assert.deepEqual(problems, [], `guard-ledger 对账失败：\n${problems.join('\n')}`)
  const files = listTestFiles(ROOT).filter((f: unknown): f is string => typeof f === 'string')
  assert.ok(files.length >= 100, `防空语料：测试文件过少（${files.length}）——反向判据扫描面失效`)
  const missing = unledgeredClaimedBugs({ files, readText, ledgerIds: new Set(LEDGER.bugs.map(bug => bug.id)) })
  assert.deepEqual(missing, [], `守卫标题声称但台账未入账的 BUG-nnn（≥191）：${missing.join(', ')}——新批守卫必须同 diff 入账`)
})

test('负控：守卫标题声称的 BUG-199 未入账 → 反向判据红（BUG-201）', () => {
  const missing = unledgeredClaimedBugs({
    files: ['tests/checks/fake.test.mjs'],
    readText: () => "test('probe（BUG-199）', () => {})\n",
    ledgerIds: new Set(),
  })
  assert.deepEqual(missing, ['BUG-199'])
})

test('负控：漏卡、与 asset-ledger 的 oracleType 矛盾、守卫标题未声明 BUG-nnn 均必红', () => {
  const sampleGuard = 'tests/checks/fake.test.mjs'
  const assetByPath = new Map([[sampleGuard, { path: sampleGuard, oracleType: 'canonical' }]])
  const baseBug = {
    id: 'BUG-001',
    mechanism: 'probe',
    guard: sampleGuard,
    oracleType: 'canonical',
    status: 'closed',
    redRecipe: 'mutate',
  }

  const missingCard = validateGuardLedger({ bugs: [baseBug] }, {
    assetByPath,
    readText: () => "test('probe（BUG-001）', () => {})\n",
    fileExists: () => true,
    requiredIds: ['BUG-001', 'BUG-002'],
  })
  assert.ok(missingCard.some(p => p.includes('缺账：BUG-002')))

  const mismatchedOracle = validateGuardLedger({ bugs: [{ ...baseBug, oracleType: 'external' }] }, {
    assetByPath,
    readText: () => "test('probe（BUG-001）', () => {})\n",
    fileExists: () => true,
    requiredIds: ['BUG-001'],
  })
  assert.ok(mismatchedOracle.some(p => p.includes('oracleType 失配')))

  const unboundTitle = validateGuardLedger({ bugs: [baseBug] }, {
    assetByPath,
    readText: () => "test('unrelated title without id', () => {})\n",
    fileExists: () => true,
    requiredIds: ['BUG-001'],
  })
  assert.ok(unboundTitle.some(p => p.includes('test() 标题未声称 BUG-001')))

  const supersededMissingTarget = validateGuardLedger({
    bugs: [{ ...baseBug, status: 'superseded', guard: null, oracleType: 'none', reason: 'replaced by seam test' }],
  }, {
    assetByPath,
    readText: () => '',
    fileExists: () => true,
    requiredIds: ['BUG-001'],
  })
  assert.ok(supersededMissingTarget.some(p => p.includes('superseded 缺 supersededBy')))

  const supersededDangling = validateGuardLedger({
    bugs: [{ ...baseBug, status: 'superseded', guard: null, oracleType: 'none', supersededBy: 'tests/missing.test.ts', reason: 'replaced' }],
  }, {
    assetByPath,
    readText: () => '',
    fileExists: () => false,
    requiredIds: ['BUG-001'],
  })
  assert.ok(supersededDangling.some(p => p.includes('supersededBy 路径不存在')))

  const supersededWithGuard = validateGuardLedger({
    bugs: [{ ...baseBug, status: 'superseded', oracleType: 'none', supersededBy: sampleGuard, reason: 'replaced' }],
  }, {
    assetByPath,
    readText: () => '',
    fileExists: () => true,
    requiredIds: ['BUG-001'],
  })
  assert.ok(supersededWithGuard.some(p => p.includes('superseded 不得声明 guard')))

  const supersededEmptyReason = validateGuardLedger({
    bugs: [{ ...baseBug, status: 'superseded', guard: null, oracleType: 'none', supersededBy: sampleGuard, reason: '   ' }],
  }, {
    assetByPath,
    readText: () => '',
    fileExists: () => true,
    requiredIds: ['BUG-001'],
  })
  assert.ok(supersededEmptyReason.some(p => p.includes('superseded 缺 reason')))

  const supersededActiveOracle = validateGuardLedger({
    bugs: [{ ...baseBug, status: 'superseded', guard: null, oracleType: 'canonical', supersededBy: sampleGuard, reason: 'replaced' }],
  }, {
    assetByPath,
    readText: () => '',
    fileExists: () => true,
    requiredIds: ['BUG-001'],
  })
  assert.ok(supersededActiveOracle.some(p => p.includes('superseded 的 oracleType 必须为 none')))

  const supersededValid = validateGuardLedger({
    bugs: [{ ...baseBug, status: 'superseded', guard: null, oracleType: 'none', supersededBy: sampleGuard, reason: 'replaced by seam test' }],
  }, {
    assetByPath,
    readText: () => '',
    fileExists: () => true,
    requiredIds: ['BUG-001'],
  })
  assert.deepEqual(supersededValid, [])
})

test('台账可度量：按 oracleType / status 汇总可见且外部与规范形守卫在位', () => {
  const bugs = LEDGER.bugs
  const count = (key: 'oracleType' | 'status'): Record<string, number> => bugs.reduce<Record<string, number>>(
    (acc, bug) => {
      const val = bug[key]
      acc[val] = (acc[val] ?? 0) + 1
      return acc
    },
    {},
  )
  const types = count('oracleType')
  const statuses = count('status')
  assert.ok(bugs.length >= 90, `防空语料：台账条目过少（${bugs.length}）——新增批次未入账或账被截断`)
  assert.ok((types.external || 0) >= 20, `external 守卫过少：${JSON.stringify(types)}`)
  assert.ok((types.canonical || 0) >= 20, `canonical 守卫过少：${JSON.stringify(types)}`)
  assert.ok((statuses.closed ?? 0) >= 90, `闭环卡过少：${JSON.stringify(statuses)}`)
  assert.equal((statuses.closed ?? 0) + (statuses.provisional ?? 0) + (statuses.superseded ?? 0), bugs.length, `范围内卡应全部入账且状态可解释：${JSON.stringify(statuses)}`)
})
