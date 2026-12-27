// gates-cases.ts — 门禁自测的注入案例表（纯 fs 注入手法 + CASES/CONTROLS 数据）。
// 从 checks/smoke/gates.e2e.ts 拆出（2026-10-09 layering 二代：tests/checks/harness/verify-gates.test.ts
// 静态对账消费本表——驱动面（smoke 道，起子进程）不得被 tests import，案例表因此住 lib；
// 每 mutate 只做纯 fs 操作，git add 由驱动壳在 mutate 后统一执行，本模块零子进程）。
// 消费方：checks/smoke/gates.e2e.ts（真执行体）+ tests/checks/harness/verify-gates.test.ts（静态对账）。
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import {
  type BacklogArchiveLedger,
  formatBacklogLedger,
  mergeBugRanges,
  parseBacklogLedger,
} from '../repo/backlog-archive-ledger.ts'

/** alignment-ledger.json 的注入面视图（仅覆盖本文件改写/计数的字段）。 */
interface AlignmentLedger {
  sources: Array<{
    source: string
    verdict?: string
    liveness?: Array<{ absent?: string }>
    reReviewOn?: unknown
  }>
}

/** checks/test-path-redirects.json 的登记簿视图。 */
interface RedirectEntry {
  from: string
  to: string
  reason?: string
}

interface RedirectRegistry {
  comment: string
  redirects: RedirectEntry[]
}

/** JSON 值收窄：非数组对象（夹具 JSON 改写面的起点；解析结果只有收窄后才能安全读）。 */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 读夹具 JSON 对象文件（非对象 → 抛错：案例前提失效，必须响亮）。 */
function readJsonObject(path: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isJsonObject(parsed)) throw new Error(`夹具 ${path} 不是 JSON 对象——案例失效`)
  return parsed
}

/** 写回夹具 JSON 对象（两空格缩进 + 尾换行，与既有注入形态一致）。 */
function writeJsonObject(path: string, doc: Record<string, unknown>): void {
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`)
}

/** 在夹具内增量变异现行 `_backlog/_archived/ledger.json`（保留真实历史批次与永久守卫）。 */
function withMutatedBacklogLedger(dir: string, mutator: (base: BacklogArchiveLedger) => unknown): void {
  const ledgerPath = join(dir, '_backlog', '_archived', 'ledger.json')
  const parsed = existsSync(ledgerPath) ? parseBacklogLedger(readJsonObject(ledgerPath)).ledger : null
  const base: BacklogArchiveLedger = parsed ?? {
    schema: 1,
    watermark: { nextBugIdFloor: 0 },
    permanentGuards: [],
    epochs: [],
  }
  const next = mutator(base)
  writeFileSync(ledgerPath, typeof next === 'string' ? next : `${JSON.stringify(next, null, 2)}\n`)
}

/** 逐层取 JSON 子对象（缺席/非对象 → 抛错：案例前提失效）。 */
function jsonObjectAt(doc: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  let cursor = doc
  for (const key of keys) {
    const next = cursor[key]
    if (!isJsonObject(next)) throw new Error(`夹具 JSON 缺对象路径 ${keys.join('.')}——案例失效`)
    cursor = next
  }
  return cursor
}

/** 取 JSON 数组字段的实引用（缺席/非数组 → 抛错）；元素保持 unknown，逐条收窄，不 cast。 */
function jsonArrayOf(doc: Record<string, unknown>, key: string): unknown[] {
  const value = doc[key]
  if (!Array.isArray(value)) throw new Error(`夹具 JSON 缺数组字段 ${key}——案例失效`)
  const items: unknown[] = value
  return items
}

/** 去掉含 needle 的字符串条目（非字符串条目 → 抛错：夹具形态变了）。 */
function withoutEntryContaining(entries: readonly unknown[], needle: string): unknown[] {
  return entries.filter((entry) => {
    if (typeof entry !== 'string') throw new Error('夹具 JSON 字符串数组含非字符串条目——案例失效')
    return !entry.includes(needle)
  })
}

/** 取包 package.json 的 engines.dsh 字符串（缺席/非字符串 → 抛错：案例前提失效）。 */
function enginesRangeOf(packageJsonPath: string): string {
  const engines = jsonObjectAt(readJsonObject(packageJsonPath), ['engines'])
  const range = engines.dsh
  if (typeof range !== 'string') throw new Error('夹具 package.json 缺 engines.dsh——案例失效')
  return range
}

/** 取夹具包 package.json 的 engines.node 字符串（缺席/非字符串 → 抛错：案例前提失效）。 */
function nodeRangeOf(dir: string): string {
  const pkg = readJsonObject(join(dir, 'packages', 'deep-research-pack', 'package.json'))
  const range = jsonObjectAt(pkg, ['engines']).node
  if (typeof range !== 'string') throw new Error('夹具缺 engines.node——案例失效')
  return range
}

/** checks/archived-note-pointers.json 的登记簿视图。 */
interface ArchivedPointerBook {
  pointers: Array<{ source: string; target: string }>
}

/**
 * `pin-agreement` 门禁的排除面单一正本：冻结历史快照层（notes 历史件 / `_backlog/_archived/` /
 * 录制流夹具）不随换 pin 篡改，活跃 `_backlog/`、`notes/{README,AGENTS}.md` 与根文档始终受检。
 * @param {string} f
 */
export function isPinAgreementExcluded(f: string): boolean {
  return f.startsWith('vendor/')
    || f === 'pnpm-lock.yaml'
    // Stores superproject blame-ignore SHAs rather than vendor submodule pin commitments.
    || f === '.git-blame-ignore-revs'
    || (f.startsWith('notes/') && f !== 'notes/README.md' && f !== 'notes/AGENTS.md')
    || f.startsWith('_backlog/_archived/')
    || f.startsWith('tests/fixtures/run-state/')
    || f.startsWith('snapshots/replay/')
}

// ── 注入手法（每条 = 该门禁负责拦的真实回归；静态契约测试对账 gate 名 ↔ verify gates 数组）──

const appendTo = (rel: string, text: string) => (dir: string) => { appendFileSync(join(dir, rel), text) }

const stripFirstStatusLine = (dir: string) => {
  const target = notesOfLifecycle(dir, 'implemented')[0]
  if (target === undefined) throw new Error('找不到含状态行的文件：notes/implemented/')
  writeFileSync(target, readFileSync(target, 'utf8').split('\n').filter(l => !l.startsWith('Status:')).join('\n'))
};

/** 证据节缺席注入（2026-10-08 补宽 note-format 的"## 实际跑过的验证"断言）：
 *  取第一篇非 grandfather 的 implemented Note，把**所有**含证据词表关键词的二级标题
 *  改成中性词 `## 附注`——模拟"这篇 Note 根本没有验证节"。
 *  必须一次改全部：词表含 验证/检查/验收/实录/记录/实证/探针/全绿/复验/证据，只改一个标题
 *  若该文还有别的证据节则仍是绿的（实测教训：首版只改首个匹配 → 门禁照绿，案例空转）。 */

/** 证据节注入（**否定式标题**形态）：把真实证据节标题换成"## 未验证的猜测"
 *  ——文字游戏：标题里"验证"二字在场，但它声明的是**没有验证**。
 *  门禁须仍判红（语义倒置：明说缺席反而满足"要有证据节"，2026-10-08 二轮自审抓获）。 */

/** 在指定目录里找首篇非 README 的 Note（按键名排序，保证案例确定性）。 */

/** class 轴落地后 Note 住三层：递归取某生命周期的全部 Note（绝对路径，排序稳定）。 */
const notesOfLifecycle = (dir: string, lifecycle: string): string[] => {
  const out: string[] = []
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walk(p)
      else if (e.name.endsWith('.md') && e.name !== 'AGENTS.md' && e.name !== 'README.md') out.push(p)
    }
  }
  walk(join(dir, 'notes', lifecycle))
  return out.sort()
};
const firstNoteOfLifecycle = (dir: string, lifecycle: string): string => {
  const [first] = notesOfLifecycle(dir, lifecycle)
  if (first === undefined) throw new Error(`note case: notes/${lifecycle}/ 下没有 Note`)
  return first
};

/** 状态行重复注入（2026-11-14 note-format 状态面）：在首篇 implemented Note 的**头七行内**
 *  再插一条状态行——正文末尾的重复按 BUG-165 的合同是引用，不算状态；案例必须注入头部才咬得住唯一性。 */
/** 向首篇 implemented Note 的指定 `## 节` 末尾（下一个 `## ` 之前）插入文本——用于只命中现在时段的案例。 */
const injectIntoSection = (dir: string, heading: string, text: string) => {
  const p = firstNoteOfLifecycle(dir, 'implemented')
  const lines = readFileSync(p, 'utf8').split('\n')
  const start = lines.indexOf(heading)
  if (start === -1) throw new Error(`注入目标缺节：${heading}`)
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '))
  if (end === -1) end = lines.length
  // 回退到节内最后一个非空行之后
  while (end > start + 1 && (lines[end - 1] ?? '').trim() === '') end--
  lines.splice(end, 0, text)
  writeFileSync(p, lines.join('\n'))
};

const duplicateStatusLine = (dir: string) => {
  const p = firstNoteOfLifecycle(dir, 'implemented')
  const lines = readFileSync(p, 'utf8').split('\n')
  const at = lines.findIndex(l => l.startsWith('Status:'))
  if (at === -1) throw new Error('注入目标缺 Status 行')
  lines.splice(at + 1, 0, 'Status: rejected')
  writeFileSync(p, lines.join('\n'))
};

/** 归档行缺席注入：删掉首篇冻结件的 `> 归档：` 行（冻结件何时入层失去唯一记录）。 */

/** 归档日期非法/过早注入：把首篇冻结件的归档日期改成给定值（保留理由后缀）。 */

/** 拒绝条重启条件缺席注入：把首篇 rejected Note 里含 复活条件/重启/重新引入 的 h2 改成中性标题。 */
/** rejected 的必需节缺席注入：把 `## Proposal` 改成中性标题（上游 rejected 骨架 = Problem + Proposal）。 */
const stripRejectedProposal = (dir: string) => {
  const p = firstNoteOfLifecycle(dir, 'rejected')
  writeFileSync(p, readFileSync(p, 'utf8').split('\n')
    .map(l => (/^##\s+Proposal\s*$/.test(l) ? '## 附注' : l)).join('\n'))
};

/** 树形注入：在 notes/implemented 下建嵌套目录（Note 对格式/毕业扫描不可见）。 */
const nestedNote = (dir: string) => {
  const d = join(dir, 'notes', 'implemented', 'probe-nested')
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, 'README.md'), '# probe nested\n')
  writeFileSync(join(d, '2099-01-01-probe.md'), '# probe\n\n> 状态：implemented\n\n## 决定\nx\n\n## 输掉的方案\ny\n\n## 验证\nz\n')
};

/** 树形注入：未知生命周期目录。 */
const unknownLifecycle = (dir: string) => {
  const d = join(dir, 'notes', 'probe-layer')
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, 'README.md'), '# probe layer\n')
  writeFileSync(join(d, '2099-01-01-probe.md'), '# probe\n')
};

/** 树形注入：隐藏生命周期子目录（BUG-175；旧实现先按点文件 continue 掉）。 */
const hiddenNestedNote = (dir: string) => {
  const d = join(dir, 'notes', 'implemented', '.probe-hidden')
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, '2099-01-01-probe.md'), '# probe\n\n> 状态：implemented\n\n## 决定\nx\n\n## 输掉的方案\ny\n\n## 验证\nz\n')
};

/** 树形注入：隐藏 .md 文件——点文件豁免不得把 Note 本身也豁免（BUG-175）。 */
const hiddenNoteFile = (dir: string) => { writeFileSync(join(dir, 'notes', 'implemented', '.hidden-note.md'),
  '# probe\n\n> 状态：implemented\n\n## 决定\nx\n\n## 输掉的方案\ny\n\n## 验证\nz\n') }

/** 证据注入：所有真证据 h2 改中性，末尾补一个**围栏内**的 `## 验证`（围栏里的引文不算证据）。 */

/** 状态行控制：头七行内插入**围栏里**的引用状态行——引用不是状态，门禁须 PASS（BUG-175）。 */
const fencedQuotedStatus = (dir: string) => {
  const p = firstNoteOfLifecycle(dir, 'implemented')
  const lines = readFileSync(p, 'utf8').split('\n')
  const at = lines.findIndex(l => l.startsWith('Status:'))
  if (at === -1) throw new Error('注入目标缺 Status 行')
  lines.splice(at + 1, 0, '', '```markdown', 'Status: proposed', '```')
  writeFileSync(p, lines.join('\n'))
};


/** 点文件控制：`.DS_Store` 这类非 Note 点文件仍被忽略（不得误杀）。 */
const dotStoreIgnored = (dir: string) => { writeFileSync(join(dir, 'notes', 'implemented', '.DS_Store'), 'not a note\n') }


const ISSUE_NAME = '2099-01-01-probe.md'
const ISSUE_TEXT = '---\nstatus: 推敲中\nopened: 2099-01-01\n---\n\n# Probe\n> 状态：推敲中｜结论倾向：未定｜可关闭：否\n'
const READY_ISSUE_NAME = '2099-01-02-ready.md'
const READY_ISSUE_TEXT = '---\nstatus: 待落地\nopened: 2099-01-01\n---\n\n# Ready\n'
  + '> 状态：待落地｜结论倾向：现在做｜可关闭：否\n'
  + '> 去向：implemented — `notes/implemented/2099-01-01-ready.md`（交付时写）\n\n'
  + '## 验收标准\n1. Probe.\n'
const READY_BUG_TEXT = '---\nstatus: 修复就绪\nseverity: P1\nopened: 2099-01-01\n---\n\n# Probe\n'
  + '> 严重级别：P1｜发现：2099-01-01｜状态：修复就绪\n\n'
  + '## 修复判据\n1. Probe.\n\n'
  + '## 复现\n复现状态：稳定。\n\n```sh\nnode --test tests/probe.test.mjs\n```\n'
const FIXED_BUG_NO_EVIDENCE = '---\nstatus: 修复落地\nseverity: P2\nopened: 2099-01-01\n---\n\n# Probe\n'
  + '> 严重级别：P2｜发现：2099-01-01｜状态：修复落地\n\n'
  + '## 修复判据\n1. Probe.\n'
const FIXED_BUG_WITH_EVIDENCE = FIXED_BUG_NO_EVIDENCE
  + '\n## 修复落地\n\n```json fix-evidence\n'
  + JSON.stringify({
    changes: ['checks/lib/probe-fix.mjs', 'tests/probe.test.mjs'],
    red: { command: 'node --test tests/probe.test.mjs', exit: 1, output: 'not ok 1 - old' },
    green: { command: 'node --test tests/probe.test.mjs', exit: 0 },
    guard: { path: 'tests/probe.test.mjs' },
  }, null, 2)
  + '\n```\n'

function fixtureFile(dir: string, rel: string, text: string, indexed = true) {
  const path = join(dir, rel)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
  if (indexed) appendFileSync(join(dirname(path), 'README.md'), `\n[${rel.split('/').at(-1)}](${rel.split('/').at(-1)})\n`)
}

const backlogIssue = (change: (text: string) => string = text => text, indexed = true) => (dir: string) => {
  fixtureFile(dir, `_backlog/issues/${ISSUE_NAME}`, change(ISSUE_TEXT), indexed)
}
const backlogReadyIssue = (change: (text: string) => string = text => text) => (dir: string) => {
  fixtureFile(dir, `_backlog/issues/${READY_ISSUE_NAME}`, change(READY_ISSUE_TEXT), true)
}

// 研究题（2026-10-30）：材料必须住在题名目录内，题名页逐份点名；索引按题名一行。
const RESEARCH_TEXT = '---\ntopic: Probe\nintent: "Evidence"\n---\n\n# Probe\n'
const RESEARCH_BANNER = '---\nstatus: 调研中\nopened: 2099-01-01\n---\n\n# Probe\n> 状态：调研中\n'
  + '> 问题：Why?\n> 消费者：none\n> 产出的卡：—\n> 结论：—\n\n'
  + '## 材料\n| [2099-01-01-evidence.md](2099-01-01-evidence.md) | probe |\n'
const researchThread = (text: string, { banner = RESEARCH_BANNER, index = 'topic/' }: { banner?: string; index?: string } = {}) => (dir: string) => {
  fixtureFile(dir, '_backlog/research/topic/README.md', banner, false)
  fixtureFile(dir, '_backlog/research/topic/2099-01-01-evidence.md', text, false)
  if (index) appendFileSync(join(dir, '_backlog/research/README.md'), `\n${index}\n`)
};

const removeLedgerRow = (gateName: string) => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'gates-ledger.generated.md')
  writeFileSync(p, readFileSync(p, 'utf8').split('\n').filter(l => !l.startsWith(`| \`${gateName}\``)).join('\n'))
};

/** na 活性注入：把某条 `verdict=na` 的 liveness 缺席前提"变成存在"——即造出它当初声称
 *  本仓没有的那个面。门禁须报红（"依据静默腐烂"的病根反证，2026-10-08 增设）。
 *  选 `website/AGENTS.md` 的 `absent: website`：该目录在真仓不存在，副本内可安全创造。 */
const naLivenessAppears = () => (dir: string) => {
  mkdirSync(join(dir, 'website'), { recursive: true })
  writeFileSync(join(dir, 'website', 'AGENTS.md'), '# 站点探针\n')
};

/** na 活性注入（装饰性断言形态）：把某条 na 的缺席断言改回 **vendor 源路径本身**
 *  ——这种断言看着在场、却永不会为真实失效而响（vendor doc 本来就不拷进本仓）。
 *  门禁须报"断言空转"红，否则免检区只是换了个写法（2026-10-08 自查抓获 7 处）。
 *  **本案例只锁"断言 = 源路径"这一退化形态**：能力面以换名形态落地（如
 *  `src/lib/session-v5.ts` 之于 session-format 行）仍不被捕捉——那是 `reReviewOn`
 *  声明层负责的语义面，无机械判据可锁。勿把本案例读成"能力级腐烂已被覆盖"。 */
const naLivenessDecorative = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'alignment-ledger.json')
  const ledger = JSON.parse(readFileSync(p, 'utf8')) as AlignmentLedger
  for (const s of ledger.sources) {
    if (s.verdict === 'na' && s.source === 'docs/api-gateway.md') {
      s.liveness = [{ absent: 'docs/api-gateway.md' }]
    }
  }
  writeFileSync(p, `${JSON.stringify(ledger, null, 2)}\n`)
};

/** na 活性注入（globAbsent 形态）：造一份命中 glob 的文件 → 门禁须报"glob 命中"红。
 *  **此前本分支零覆盖**（首版三个案例全走 absent，而 `matchSimpleGlob` 是新手写的正则
 *  路由——二轮自审点名"globAbsent 分支完全未被行使"）。 */
const naLivenessGlob = () => (dir: string) => {
  writeFileSync(join(dir, 'docs', 'architecture.zh.md'), '# 双语配对探针\n')
};

/** na 活性注入（能力面声明缺失形态）：把某条**能力行**的 reReviewOn 删掉且不给 liveness
 *  → 门禁须报"两者皆无"红。锁的是 2026-10-08 二轮修正后的诚实分层：能力面缺席不得靠
 *  猜路径冒充机械覆盖（对抗自审实证：造 `src/lib/session-v5.ts` 时首版门禁照旧全绿）。 */
const naCapabilityUndefended = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'alignment-ledger.json')
  const ledger = JSON.parse(readFileSync(p, 'utf8')) as AlignmentLedger
  for (const s of ledger.sources) {
    if (s.verdict === 'na' && s.source === 'docs/session-format-status.md') {
      delete s.liveness
      delete s.reReviewOn
    }
  }
  writeFileSync(p, `${JSON.stringify(ledger, null, 2)}\n`)
};

/** na 活性注入（缺字段形态）：删掉某条 na 的 liveness → 门禁须报"必须给 liveness"。
 *  防"新增 na 行时忘记登记缺席断言"重新变成永久免检区。 */
const naLivenessMissing = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'alignment-ledger.json')
  const ledger = JSON.parse(readFileSync(p, 'utf8')) as AlignmentLedger
  for (const s of ledger.sources) {
    if (s.verdict === 'na' && s.source === 'website/AGENTS.md') delete s.liveness
  }
  writeFileSync(p, `${JSON.stringify(ledger, null, 2)}\n`)
};

/** 升级指南未登记注入：在 vendor/dsh/docs/upgrade-guide/ 下新增一个未进台账的版本目录 → align-ledger 必须点名未登记。 */
const upgradeGuideUnindexed = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'alignment-ledger.json')
  const ledger = JSON.parse(readFileSync(p, 'utf8')) as AlignmentLedger
  for (const s of ledger.sources.filter(x => x.source.endsWith('AGENTS.md')).slice(0, 22)) {
    const stub = join(dir, 'vendor', 'dsh', s.source)
    mkdirSync(dirname(stub), { recursive: true })
    writeFileSync(stub, '# stub\n')
  }
  const u = join(dir, 'vendor', 'dsh', 'docs', 'upgrade-guide', 'v9.9.9-probe')
  mkdirSync(u, { recursive: true })
  writeFileSync(join(u, 'README.md'), '# probe\n')
};

/** discipline-map 人读表「不适用」行的免检区注入（缺重估触发形态）：把某行状态列还原成
 *  只写理由、不写触发条件的裸形态 → 门禁须报"没写什么情况下来重估"。
 *  防"新增 na 行时忘记给失效条件"重新变成永久免检区（该规则写在 discipline-map §维护规则，
 *  原先由 align-ledger 名义上复核，实际它只读 JSON 从不读人读表——2026-10-19 实证）。 */
const naTriggerMissing = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'discipline-matrix.md')
  const lines = readFileSync(p, 'utf8').split('\n')
  const out = lines.map((line) => {
    if (!line.startsWith('| 站点投影：')) return line
    return line.replace(/\| 不适用（[^|]*\|$/, '| 不适用（无对外文档站） |')
  });
  writeFileSync(p, out.join('\n'))
};

/** 防空语料注入：把全部 na 行的「不适用」改成 N/A → 门禁解析到 0 条，须报下限守卫而非静默绿。
 *  防"表格改版/正则失效使门禁静默变空集"（空门禁等于不存在）。 */
const naRowsVanished = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'discipline-matrix.md')
  const out = readFileSync(p, 'utf8').split('\n').map((line) => {
    const cols = line.split('|')
    const col = cols[3]
    if (cols.length > 4 && col !== undefined && /不适用/.test(col)) cols[3] = col.replace(/不适用/g, 'N/A')
    return cols.join('|')
  });
  writeFileSync(p, out.join('\n'))
};

/** 三态值域越界注入：把一行状态列改成闭集外的「已具备」→ discipline-state-vocab 须点名报红。 */
const stateVocabOutOfDomain = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'discipline-matrix.md')
  const lines = readFileSync(p, 'utf8').split(String.fromCharCode(10))
  const out = lines.map((line) => {
    if (!line.startsWith('| 证据匹配面')) return line
    return line.replace(/\| 照搬（[\s\S]*?\|$/, '| 已具备（增量 = 常驻化） |')
  });
  writeFileSync(p, out.join(String.fromCharCode(10)))
};

/** 防空语料注入：把绝大多数状态行的状态列**清空** → 门禁能解析的状态行骤降到下限以下，
 *  须报「解析失效或整表被改窄」的下限守卫，而不是静默变绿。
 *
 *  为什么不用"改表头"注入（2026-10-19 首版，已废弃）：只改一部分表头时门禁仍解析到足够
 *  行数，守卫不触发；全改表头时**两条守卫同时成立**，禁掉任一条案例照样红——案例分不清
 *  是哪条守卫在起作用，等于空转（实测：注释掉 tablesWithState 守卫后案例仍绿）。
 *  清空状态列只触发下限守卫一条，归因唯一。
 *  注意清空 ≠ 写成合法值：写「照搬」会保持行数与合法性，案例同样空转（本函数第二版踩过）。 */
const stateRowsVanished = () => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'discipline-matrix.md')
  const lines = readFileSync(p, 'utf8').split(String.fromCharCode(10))
  const out = [...lines]
  const KEEP_FROM = 12 // 只保留前 12 行状态列，其余清空 → 远低于下限 60
  let seen = 0
  for (let i = 0; i < lines.length - 1; i++) {
    const head = lines[i]
    const nextLine = lines[i + 1]
    if (head === undefined || nextLine === undefined) continue
    const isHeader = head.startsWith('|') && /^\|[\s\-:|]+\|$/.test(nextLine)
    if (!isHeader) continue
    const headCols = head.split('|').slice(1, -1).map(c => c.trim())
    const idx = headCols.findIndex(c => c.includes('状态'))
    if (idx === -1) continue
    for (let j = i + 2; j < lines.length && lines[j]?.startsWith('|') === true; j++) {
      seen++
      if (seen <= KEEP_FROM) continue
      const current = out[j]
      if (current === undefined) continue
      const cells = current.split('|')
      // split('|') 后 cells[0] 是空串，表头第 idx 列对应 cells[idx + 1]
      if (cells.length > idx + 1) cells[idx + 1] = ' '
      out[j] = cells.join('|')
    }
  }
  writeFileSync(p, out.join(String.fromCharCode(10)))
};

const linkUntrackedTarget = () => (dir: string) => {
  // 目标在盘上存在但未被 git 跟踪（BUG-016 形态：tracked md 链接运行区文件——git 绿依赖机器
  // 状态而非仓库状态）。探针必须放在 .gitignore 真覆盖的路径（runtime/smoke-workspace/*）——
  // 驱动壳 mutate 后统一 git add -A，runtime/ 根不受 ignore、会被收进 tracked 集（2026-10-09
  // layering 二代统一 add 时实测咬出；ignored 文件 add -A 天然不入，案例恒 untracked）。
  mkdirSync(join(dir, 'runtime', 'smoke-workspace'), { recursive: true })
  writeFileSync(join(dir, 'runtime', 'smoke-workspace', 'orphan-probe.md'), '# 孤儿目标\n')
  appendFileSync(join(dir, 'README.md'), '\n[孤儿探针](runtime/smoke-workspace/orphan-probe.md)\n')
};

/** 承重门禁抽样（增删同 diff：本表 + tests/checks/harness/verify-gates.test.ts 无需改——它动态对账本表）。
 *  id = 案例唯一标识（同一门禁可有多个注入形态，id 防重复条目）；gate = 期望点名的门禁；
 *  mutate(dir) = 在 fixture 内注入该门禁负责拦的回归（纯 fs——git add 由驱动壳统一执行）。
 *  expect（可选）= 断言红**必须含此子串**；用于"该门禁在副本基线本就非 PASS"的场景——
 *  此时只查 `FAIL  <gate>` 会因**别的**报因而假绿（断言空转）。凡 gate 在对照组非 PASS 者
 *  必须给 expect（主流程会强制检查这一点）。 */
/** 未登记模块注入（cockpit-doc-registry）：丢一个 pack 模块进 src/lib/，不改构成正本。 */
const dropUnregisteredModule = (dirRel: string, basename = 'probe-unregistered-module.ts') => (dir: string) => {
  const target = join(dir, dirRel, basename)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, 'export const probeUnregistered = 0\n')
};

/** 嵌套 client 源码中的 keyed 字面量（client-keys）：新增内部目录后仍须走 keys.ts 单一正本。 */
const addNestedClientKey = (subdir = 'research-status') => (dir: string) => {
  const target = join(dir, 'packages/deep-research-pack/src/client', subdir, 'probe-key.ts')
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, "export const probe = 'sidebar.right.pane.tab'\n")
};

/** .ts 符号链接本身是 client 源码入口，仍需按链接路径登记并检查目标内容。 */
const addSymlinkClientKey = () => (dir: string) => {
  const source = join(dir, 'packages/deep-research-pack/src/probe-key-target.ts')
  const link = join(dir, 'packages/deep-research-pack/src/client/research-status/probe-key-link.ts')
  mkdirSync(dirname(source), { recursive: true })
  mkdirSync(dirname(link), { recursive: true })
  writeFileSync(source, "export const probe = 'sidebar.right.pane.tab'\n")
  symlinkSync(relative(dirname(link), source), link)
};

/** 被忽略的 node_modules 与指向外部目录的符号链接不属于 client 模块扫描面。 */
const addIgnoredClientPaths = () => (dir: string) => {
  const ignored = join(dir, 'packages/deep-research-pack/src/client/node_modules/probe.ts')
  const targetDir = join(dir, 'packages/deep-research-pack/src/external-client-probe')
  const linkDir = join(dir, 'packages/deep-research-pack/src/client/external-probe')
  mkdirSync(dirname(ignored), { recursive: true })
  mkdirSync(targetDir, { recursive: true })
  writeFileSync(ignored, "export const probe = 'sidebar.right.pane.tab'\n")
  writeFileSync(join(targetDir, 'probe.ts'), "export const probe = 'sidebar.right.pane.tab'\n")
  symlinkSync(relative(dirname(linkDir), targetDir), linkDir, 'dir')
};

const writeRedirectRegistry = (entries: RedirectEntry[]) => (dir: string) => {
  // 追加而非覆盖：真实登记簿已承载搬家历史，覆盖会把冻结层链接全部打红（2026-11-15 实证）。
  const path = join(dir, 'checks', 'test-path-redirects.json')
  let base: RedirectRegistry = { comment: 'gates.e2e 注入', redirects: [] }
  try { base = JSON.parse(readFileSync(path, 'utf8')) as RedirectRegistry } catch { /* 缺席或坏 JSON：从空开始，由注入条目判红 */ }
  const map = new Map((Array.isArray(base.redirects) ? base.redirects : []).map(r => [r.from, r]))
  for (const entry of entries) map.set(entry.from, entry)
  writeFileSync(path, `${JSON.stringify({ ...base, redirects: [...map.values()] }, null, 2)}\n`)
};

export const CASES = [
  { id: 'md-links-dead', gate: 'md-links', mutate: appendTo('README.md', '\n[死链探针](./definitely-missing-file.md)\n') },
  { id: 'md-links-untracked', gate: 'md-links', mutate: linkUntrackedTarget() },
  // 路径重定向登记簿（2026-11-15 test-source-mirror）：from 仍在盘上 = 失真；to 不在盘上 = 悬空。
  { id: 'md-links-redirect-stale', gate: 'md-links',
    mutate: writeRedirectRegistry([{ from: 'README.md', to: 'AGENTS.md', reason: '注入：from 仍在盘上' }]) },
  { id: 'md-links-redirect-dangling', gate: 'md-links',
    mutate: writeRedirectRegistry([{ from: 'tests/run/__moved-probe.spec.mjs', to: 'tests/run/__nowhere.spec.mjs', reason: '注入：to 不存在' }]) },
  // 账本只服务冻结/历史层：活文档与目录宪章（如 notes/README.md）指旧路径却靠账本解析 → 红。
  { id: 'md-links-live-doc-uses-ledger', gate: 'md-links', mutate: (dir: string) => {
    const from = 'tests/run/__live-ledger-probe.spec.mjs'
    const to = 'tests/run/gates/__live-ledger-probe.spec.mjs'
    mkdirSync(dirname(join(dir, to)), { recursive: true })
    writeFileSync(join(dir, to), '// probe\n')
    appendFileSync(join(dir, 'README.md'), '\n[live ledger probe](./tests/run/__live-ledger-probe.spec.mjs)\n')
    writeRedirectRegistry([{ from, to, reason: '注入：活文档靠账本' }])(dir)
  } },
  { id: 'md-links-charter-uses-ledger', gate: 'md-links', mutate: (dir: string) => {
    const from = 'tests/run/__charter-ledger-probe.spec.mjs'
    const to = 'tests/run/gates/__charter-ledger-probe.spec.mjs'
    mkdirSync(dirname(join(dir, to)), { recursive: true })
    writeFileSync(join(dir, to), '// probe\n')
    appendFileSync(join(dir, 'notes/README.md'), '\n[charter ledger probe](../tests/run/__charter-ledger-probe.spec.mjs)\n')
    writeRedirectRegistry([{ from, to, reason: '注入：活目录宪章靠账本' }])(dir)
  } },
  { id: 'md-anchors-missing', gate: 'md-anchors', mutate: appendTo('README.md', '\n[坏锚探针](AGENTS.md#这个锚点肯定不存在xyz)\n') },
  { id: 'md-anchors-malformed-uri', gate: 'md-anchors', mutate: appendTo('README.md', '\n[坏编码锚探针](AGENTS.md#100%)\n') },
  { id: 'md-links-external-abs', gate: 'md-links', mutate: appendTo('README.md', '\n[仓外绝对路径探针](/etc/hosts)\n') },
  // doc-paths（2026-11-03 卫生审计 D1-2）：反引号散文件路径指向空处——md-links 看不见，
  // 但 agent 会照它去读。注入到 docs/ 的 live 文档（fixtures 与 notes 层不在扫描面）。
  // 副本基线非 PASS 是预期：gates.e2e fixture 不复制 vendor/dsh submodule，文档里省略
  // `vendor/` 前缀的资产路径（terms/AGENTS 的既有写法）在副本内必然未命中 → expect 指名
  // 本案例的注入报因，防止既有报因把"注入未生效"蒙混成绿。
  { id: 'doc-paths-dangling', gate: 'doc-paths', expect: 'checks/__missing-probe.mjs',
    mutate: appendTo('docs/guides/run-ops.md', '\n路径探针：`checks/__missing-probe.mjs` 与 `packages/deep-research-pack/__missing__/`\n') },
  // doc-paths 散文面（BUG-204）：不在反引号里的散路径同样会被 agent 照读。注入追加一条
  // `checks/lib/__gone__.mjs` 到 live 文档；副本基线已有 doc-paths 非 PASS 报因，必须带
  // expect 指名本案例的散文报因。
  { id: 'doc-paths-prose-dangling', gate: 'doc-paths', expect: '散文路径 checks/lib/__gone__.mjs',
    mutate: appendTo('docs/guides/run-ops.md', '\n散文路径探针：checks/lib/__gone__.mjs\n') },
  // 退役根名（2026-11-17 根名统一）：ROOTS 只认现行根，退役根（scripts/ dev/ probes/run/）的残留
  // 引用会**因不匹配 ROOTS 而静默逃检**——实测 runtime/README 的 `dev/env.sh` 就这样绿着漏过去。
  // 本案例钉住守卫：注入退役根路径 → 点名报红；同时注入 vendor/包内 shorthand 作放行对照。
  { id: 'doc-paths-retired-root', gate: 'doc-paths', expect: '退役根名 `scripts/__retired__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n退役根探针：`scripts/__retired__.mjs` 放行对照：`scripts/AGENTS.md`\n') },
  // 退役根名藏在**链接文字**里（2026-11-17 审计实证：`[probes/run](…)` 目标有效、文字退役；
  // 反引号 token 面与散文 token 面都看不见它）。标签是 agent 读取的入口名，必须与路径同判。
  { id: 'doc-paths-retired-label', gate: 'doc-paths', expect: '链接文字是退役根名 `probes/run`',
    mutate: appendTo('docs/guides/run-ops.md', '\n标签探针：[probes/run](../probes/README.md)\n') },
  // 形态加宽（BUG-211，2026-11-17）：退役根写在**表格单元**里——散文枚举的根集合不含退役根时静默放行。
  { id: 'doc-paths-table-retired-root', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n| 形态探针 | scripts/__gone__.mjs | 说明 |\n') },
  // shell 围栏里的**纯路径行**（不是命令）：路径清单同样是 agent 读取面（用户 2026-11-17 拍板纳入）。
  { id: 'doc-paths-fenced-path-line', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\nscripts/__gone__.mjs\n```\n') },
  // HTML href：链接语法之外的第三种可读路径载体。
  { id: 'doc-paths-html-href', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n<a href="scripts/__gone__.mjs">形态探针</a>\n') },
  // 活指令面（BUG-212）：_backlog/methods 与 triggers.md 是当前步骤，不是历史证据——按目录整树豁免
  // 会让「照方法文档敲命令」直接失败。注入到 methods 页必须被点名。
  { id: 'doc-paths-live-methods', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('_backlog/methods/bug-to-fix.md', '\n活指令探针：`scripts/__gone__.mjs`\n') },
  // 花括号展开（2026-11-27）：`{a,b}` 枚举曾被 `{` 占位跳过，4 处陈旧路径静默逃检；展开后缺席项必红。
  { id: 'doc-paths-brace-expansion', gate: 'doc-paths', expect: 'checks/verify/gates/__missing__.mjs',
    mutate: appendTo('docs/guides/run-ops.md', '\n花括号探针：`checks/verify/gates/{a-docs,__missing__}.mjs`\n') },
  // Agent Note 现在时段（2026-11-30 notes-inline-ref-drift 卡 S4）：决定段的内联路径是合同，历史节不读。
  // 注入到首篇 implemented Note 的 `## Decision` 节末尾（下一节标题前）；路径不在盘、不在簿、
  // 不带负知识词 → 必红。只追加不改原文，还原由副本承担。
  { id: 'doc-paths-note-present-tense', gate: 'doc-paths', expect: 'notes/implemented/',
    mutate: (dir: string) => { injectIntoSection(dir, '## Decision', '\n- 注入探针：`checks/lib/__note_probe__.mjs` 须可解析。\n') } },
  // 同一面、退役根文件形态：簿里没登记的 `scripts/__gone__.mjs` 在现在时段 → 红，且文案点名「搬家簿未登记」。
  // 注入句**不得**含负知识词（退役/旧/删除 …）——否则命中放行 ② 而非退役根分支（自指教训：
  // 记录门禁红证的句子会被同一门禁按词法放行；note-graduation-rewrite 有同款先例）。
  { id: 'doc-paths-note-retired-unregistered', gate: 'doc-paths', expect: '搬家簿未登记',
    mutate: (dir: string) => { injectIntoSection(dir, '## Decision', '\n- 注入探针：消费方读 `scripts/__gone__.mjs`。\n') } },
  // surface-claims（2026-11-17 维护层对齐轮）：门户 README 的面词与 docs/policy.md §3.2 面表打架。
  { id: 'surface-claims-face-drift', gate: 'surface-claims', mutate: (dir: string) => {
    const p = join(dir, 'checks', 'README.md')
      const text = readFileSync(p, 'utf8')
      writeFileSync(p, text.replace('维护面：**judge**', '维护面：**show**'))
    } },
  // docs-reference-fresh（2026-11-27）：生成物漂移与 commands.md 漏脚本各一条注入案例。
  { id: 'docs-reference-fresh-catalog-drift', gate: 'docs-reference-fresh',
    mutate: appendTo('docs/reference/package-catalog.generated.md', '\n<!-- drift-probe -->\n') },
  { id: 'docs-reference-fresh-commands-drift', gate: 'docs-reference-fresh', mutate: (dir: string) => {
    const p = join(dir, 'docs', 'reference', 'commands.md')
      writeFileSync(p, readFileSync(p, 'utf8').split('\n').filter(l => !l.startsWith('| `pnpm verify` |')).join('\n'))
    } },
  // call-surface（2026-11-17）：agent 的三个调用入口——文档围栏 / 探针头注 / CI run——
  // 各自注入一条死路径。三类分开钉，防"只扫文档"的半覆盖。
  { id: 'call-surface-fenced-command', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\nnode checks/__missing-probe.mjs\n```\n') },
  { id: 'call-surface-probe-header', gate: 'call-surface', mutate: (dir: string) => {
    const p = join(dir, 'probes', 'analyze', 'watch-run.ts')
      writeFileSync(p, '// 何时跑：`node checks/__missing-probe.mjs`\n' + readFileSync(p, 'utf8'))
    } },
  { id: 'call-surface-ci-run', gate: 'call-surface', mutate: (dir: string) => {
    const p = join(dir, '.github', 'workflows', 'ci.yml')
      writeFileSync(p, readFileSync(p, 'utf8').replace('pnpm verify', 'node checks/__missing-probe.mjs'))
    } },
  // 命令形态矩阵（BUG-210，2026-11-17）：只认行首命令词的实现会把 env 前缀 / `./` / 包装器 / `&&` 链 /
  // require 限定全部静默放行。每形态一条，独立钉（同一归一器，失败互不遮蔽）。
  { id: 'call-surface-env-prefix', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\nFOO=1 node checks/__missing-probe.mjs\n```\n') },
  { id: 'call-surface-dot-slash', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\nnode ./checks/__missing-probe.mjs\n```\n') },
  { id: 'call-surface-wrapper', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\nsudo node checks/__missing-probe.mjs\n```\n') },
  { id: 'call-surface-and-chain', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\necho x && node checks/__missing-probe.mjs\n```\n') },
  { id: 'call-surface-require-qualifier', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\nNODE_OPTIONS=--require=checks/__missing-probe.cjs node checks/release/release-check.ts\n```\n') },
  // heredoc body 是第二层 shell：body 行必须逐行同判（只认首行 `bash -s` 会放过 body）。
  { id: 'call-surface-heredoc', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', "\n```sh\nbash -s <<'EOF'\nnode ./checks/__missing-probe.mjs\nEOF\n```\n") },
  // 四空格缩进的可执行行（不在围栏内）：第三种可执行载体。
  { id: 'call-surface-indented-command', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n\n    缩进块说明文字不参与判据。\n\n    node ./checks/__missing-probe.mjs\n') },
  // YAML 折叠块：`run: >-`（旧 runLines 只认 `|` / `>`，`>-` 整块跳过）。
  { id: 'call-surface-ci-folded-run', gate: 'call-surface', mutate: (dir: string) => {
    appendFileSync(join(dir, '.github', 'workflows', 'ci.yml'),
      '\n  folded-probe:\n    runs-on: ubuntu-latest\n    steps:\n      - run: >-\n          node checks/__missing-probe.mjs\n')
    } },
  // test-placement 非测试模块（2026-11-17）：读取缝/助手带错后缀也能从 glob 静默漂移。
  // readme-shape 用户段（BUG-220，2026-11-17）：README 随 npm 发布，折叠的维护者段之外不得出现
  // 开发命令（`pnpm build` / `node checks/…` 的路径不在 tarball 里）。判据正本 = shipped-surface。
  { id: 'readme-shape-user-section-dev-command', gate: 'readme-shape',
    mutate: appendTo('packages/deep-research-pack/README.md', '\nProbe: `pnpm build`\n') },
  { id: 'test-placement-support-module', gate: 'test-placement', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tests', 'pack', 'zz-support.mjs'), 'export const x = 1\n')
    } },
  // 扩展名闭集（BUG-216，2026-11-17）：`.ts` 助手是现实形态（client 侧测试 import .ts 源），旧闭集只认
  // `.mjs/.cjs` → TS 助手零规则落位。注入错误后缀的 `.ts` → 点名红；未知扩展名兜底另由纯函数矩阵钉。
  { id: 'test-placement-support-ts', gate: 'test-placement', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tests', 'pack', 'zz-support.ts'), 'export const x = 1\n')
    } },
  // md-links 账本链式化（2026-11-17）：环必须红——链式解析不能静默停在中间态或选一个终点。
  { id: 'md-links-chain-cycle', gate: 'md-links',
    mutate: writeRedirectRegistry([
      { from: 'checks/lib/__cycle-a.mjs', to: 'checks/lib/__cycle-b.mjs' },
      { from: 'checks/lib/__cycle-b.mjs', to: 'checks/lib/__cycle-a.mjs' },
    ]) },
  // 非 ASCII 路径形态（2026-10-21 卫生轮补宽）：md-utf8-newline / md-anchors 的 ls-files 原无
  // core.quotepath=false——非 ASCII tracked 路径（_dist/安装手册.md）被引号转义后 existsSync
  // miss → 稀疏态 continue 静默跳过 = md-links 已修过的同款漏扫（BUG-016 家族）。案例先红实录：
  // 注入违反到非 ASCII 路径，旧实现下两门禁不点名（案例红）→ 补 quotepath → 点名报红（案例绿）。
  { id: 'md-utf8-newline-nonascii-path', gate: 'md-utf8-newline', mutate: (dir: string) => {
    const p = join(dir, '_dist', '安装手册.md')
    if (!existsSync(p)) throw new Error('夹具缺 _dist/安装手册.md（非 ASCII tracked 路径样本）——案例失效')
    const t = readFileSync(p, 'utf8')
    if (!t.endsWith('\n')) throw new Error('样本本就无尾换行——注入形态失效（先修样本再挂案例）')
    writeFileSync(p, t.replace(/\n$/, ''))
  } },
  // 原始非法 UTF-8 字节（BUG-811）：旧实现只在字节里找 U+FFFD 的**合法**编码 `EF BF BD`，
  // 真非法字节（`FF FE`）永远进不了逐字节比较 → 死代码假绿。注入尾随 `FF FE` + 单个换行：
  // 旧实现认为"恰一个结尾换行"通过；修复后 roundtrip 不等 → 点名报红。
  { id: 'md-utf8-newline-invalid-bytes', gate: 'md-utf8-newline', mutate: (dir: string) => {
    const p = join(dir, 'README.md')
    writeFileSync(p, Buffer.concat([readFileSync(p), Buffer.from([0xff, 0xfe]), Buffer.from('\n')]))
  } },
  { id: 'md-anchors-nonascii-path', gate: 'md-anchors', mutate: appendTo(join('_dist', '安装手册.md'), '\n[坏锚探针](../README.md#这个锚点肯定不存在xyz)\n') },
  // ── 2026-10-21 卫生轮后续：补齐结构性可注入、此前只有一次性 Note 红证的门禁。
  //    不在本表收录的 4 道（vendor-pin / vendor-clean / pin-agreement / hooks-active）
  //    断言对象 = submodule 或本机 git config 的真实状态，副本不可造——名单与理由正本 =
  //    本文件 NO_CASE_GATES；覆盖率不在此记数（反向对账 = verify-gates.test）。
  //    本组全部为"注入后目标门禁必须点名报红"；对照组证明零注入时这些门禁在副本内 PASS。──
  { id: 'pack-contract-sync-runs-path', gate: 'pack-contract-sync', mutate: appendTo(join('packages', 'deep-research-pack', 'README.md'), '\n旧契约探针：runs/<slug>/\n') },
  { id: 'client-effect-wrap-bare-register', gate: 'client-effect-wrap', mutate: appendTo(join('packages', 'deep-research-pack', 'src', 'client', 'start-and-chrome', 'preset-surface.ts'), '\nscoped.slots.inject(\'probe-slot\', () => [])\n') },
  { id: 'note-status-charter-missing', gate: 'note-status', mutate: (dir: string) => { rmSync(join(dir, 'notes', 'implemented', 'AGENTS.md')) } },
  { id: 'note-graduation-plan-heading', gate: 'note-graduation-rewrite', mutate: (dir: string) => {
    const target = notesOfLifecycle(dir, 'implemented')
      .find(p => !readFileSync(p, 'utf8').includes('<!-- grandfather:'))
    if (!target) throw new Error('找不到非 grandfather 的 implemented Note——案例失效')
    appendFileSync(target, '\n## 验收\n')
  } },
  { id: 'dev-skill-format-name-mismatch', gate: 'dev-skill-format', mutate: (dir: string) => {
    const p = join(dir, '.agents', 'skills', 'writing-a-gate', 'SKILL.md')
    const t = readFileSync(p, 'utf8')
    if (!/^name:\s*writing-a-gate\s*$/m.test(t)) throw new Error('夹具 SKILL.md frontmatter 形态变了——案例失效')
    writeFileSync(p, t.replace(/^name:\s*writing-a-gate\s*$/m, 'name: writing-a-gate-probe'))
  } },
  // 自咬防护（本文件自身在 live 扫描面内）：连续字面量会让本门禁在真仓/对照组就红——
  // 路径段运行时拼接，源码里不出现门禁正则要匹配的完整形态。
  { id: 'proposed-pointer-dangling', gate: 'proposed-pointer-live', mutate: (() => {
    const probe = ['notes', 'proposed', '2099-01-01-probe.md'].join('/')
    return (dir: string) => { appendFileSync(join(dir, 'README.md'), `\n指向 \`${probe}\` 的探针\n`) }
  })() },
  { id: 'vendor-links-registry-version', gate: 'vendor-links', mutate: (dir: string) => {
    const lockPath = join(dir, 'pnpm-lock.yaml')
    const pkg = readJsonObject(join(dir, 'package.json'))
    const devDependencies = pkg.devDependencies
    const dep = isJsonObject(devDependencies) ? Object.keys(devDependencies).find(d => d.startsWith('@deepseek-ai/')) : undefined
    if (!dep) throw new Error('夹具 package.json 无 @deepseek-ai devDependency——案例失效')
    const lines = readFileSync(lockPath, 'utf8').split('\n')
    const i = lines.findIndex(l => l.trim() === `'${dep}':`)
    if (i === -1) throw new Error('夹具 lockfile 无该依赖条目——案例失效')
    const j = lines.findIndex((l, k) => k >= i && k < i + 5 && /version:\s*link:vendor\/dsh\//.test(l))
    if (j === -1) throw new Error('夹具该依赖未解析为 link:vendor/dsh/——案例失效')
    lines[j] = (lines[j] ?? '').replace(/version:\s*link:vendor\/dsh\/\S+/, 'version: 1999.0.0')
    writeFileSync(lockPath, lines.join('\n'))
  } },
  { id: 'release-version-drift', gate: 'release-version', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
    const pkg = readJsonObject(p)
    pkg.version = '9.9.9'
    writeJsonObject(p, pkg)
  } },
  { id: 'release-version-mcp-drift', gate: 'release-version', mutate: (dir: string) => {
    const p = join(dir, 'mcp', 'package.json')
    const pkg = readJsonObject(p)
    pkg.version = '9.9.9'
    writeJsonObject(p, pkg)
  } },
  { id: 'dist-manual-version-drift', gate: 'dist-manual-version', mutate: (dir: string) => {
    const p = join(dir, '_dist', '安装手册.md')
    const t = readFileSync(p, 'utf8')
    if (!/\|\s*版本\s*\|\s*\S+\s*\|/.test(t)) throw new Error('夹具手册无版本行——案例失效')
    writeFileSync(p, t.replace(/(\|\s*版本\s*\|\s*)\S+(\s*\|)/, (_m, a, b) => `${a}9.9.9${b}`))
  } },
  { id: 'secrets-untracked-claude-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    mkdirSync(join(dir, '.claude'), { recursive: true })
    writeFileSync(join(dir, '.claude', 'hooks.json'), '{}\n')
    writeFileSync(join(dir, 'CLAUDE.md'), '# stray\n')
  } },
  { id: 'secrets-untracked-log-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    // 敏感后缀全部被 .gitignore 接管——先解除忽略再落盘，否则驱动壳的 git add -A 收不进 index
    appendFileSync(join(dir, '.gitignore'), '\n!probe-leak.log\n')
    writeFileSync(join(dir, 'probe-leak.log'), 'probe\n')
  } },
  { id: 'secrets-untracked-tmp-dir-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    // 历史事故形态：tests/.tmp-evidence-audit 曾被 git add -A 收进 index。先解除新加的 .tmp*/ 忽略。
    mkdirSync(join(dir, 'tests', '.tmp-probe'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!tests/.tmp-probe/\n!tests/.tmp-probe/probe.txt\n')
    writeFileSync(join(dir, 'tests', '.tmp-probe', 'probe.txt'), 'probe\n')
  } },
  { id: 'secrets-untracked-underscore-tmp-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    // 测试临时区 `_tmp/` 的已跟踪形态（与 .tmp* 同族，门禁两个模式各一案例）
    mkdirSync(join(dir, 'tests', '_tmp'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!tests/_tmp/\n!tests/_tmp/probe.txt\n')
    writeFileSync(join(dir, 'tests', '_tmp', 'probe.txt'), 'probe\n')
  } },
  { id: 'secrets-untracked-pack-lib-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    // 构建中间产物强制入库（git add -f 的等价注入）：先解除 packages/deep-research-pack/lib/ 忽略。
    mkdirSync(join(dir, 'packages', 'deep-research-pack', 'lib'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!packages/deep-research-pack/lib/\n!packages/deep-research-pack/lib/probe.js\n')
    writeFileSync(join(dir, 'packages', 'deep-research-pack', 'lib', 'probe.js'), 'module.exports = {}\n')
  } },
  { id: 'secrets-untracked-editor-state-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    // 编辑器/本机态强制入库（.cursor/ 是代表形态；其余同族模式由 .gitignore + 门禁共同覆盖）
    mkdirSync(join(dir, '.cursor'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!.cursor/\n!.cursor/probe\n')
    writeFileSync(join(dir, '.cursor', 'probe'), 'probe\n')
  } },
  { id: 'secrets-untracked-workspace-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    // 研究工作区整树占位（2026-12-05）：解除整树忽略再落盘，驱动壳 git add -A 收进 index → 红。
    // 同款形态先例 = pack-lib-leak（父目录排除时需先负向再含父目录本身）。
    mkdirSync(join(dir, 'research-workspace', 'drafts'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!research-workspace/\n!research-workspace/drafts/probe.md\n')
    writeFileSync(join(dir, 'research-workspace', 'drafts', 'probe.md'), 'probe\n')
  } },
  // root-layout（2026-12-09 用户指令「今后凡是会进 GIT 的根目录必须和人商量」）：根目录 tracked 顶层
  // 未登记 → 点名红。mutate = 在根上直接造一个新目录并入库（"先放这儿"的省力形态）。
  { id: 'root-layout-unregistered-root-dir', gate: 'root-layout', mutate: (dir: string) => {
    mkdirSync(join(dir, 'zz-root-probe'), { recursive: true })
    writeFileSync(join(dir, 'zz-root-probe', 'notes.md'), '# probe\n')
  } },

  // root-layout：根文件同样是冻结面（`NOTES.md` 这类"顺手放一份"最常见）——未登记根文件点名红。
  { id: 'root-layout-unregistered-root-file', gate: 'root-layout', mutate: (dir: string) => {
    writeFileSync(join(dir, 'PROBE-ROOT-NOTES.md'), '# probe\n')
  } },

  // root-layout：空 untracked 根目录（如 $OUT/、$SCRATCH/）不入 index，但同样不得落根。
  { id: 'root-layout-untracked-root-dir', gate: 'root-layout', mutate: (dir: string) => {
    mkdirSync(join(dir, 'zz-root-untracked-scratch'), { recursive: true })
  } },

  // root-layout：批准 Note 不能借别的 Note 的批文——Note 必须点名该路径，否则"已批准"无从复核。
  { id: 'root-layout-note-unrelated', gate: 'root-layout', mutate: (dir: string) => {
    const noteRel = 'notes/implemented/process/2026-12-09-probe-root-layout.md'
    writeFileSync(join(dir, noteRel), '# Agent Note: probe\n\nStatus: implemented\n\n## Problem\n\nprobe\n')
    const registryPath = join(dir, 'checks', 'root-layout.json')
    const registry = readJsonObject(registryPath)
    const entries = jsonArrayOf(registry, 'entries')
    const target = entries.find(entry => isJsonObject(entry) && entry.path === 'docs')
    if (!isJsonObject(target)) throw new Error('root-layout.json 缺 docs 条目——案例前提失效')
    target.note = noteRel
    writeJsonObject(registryPath, registry)
  } },

  // root-layout：登记簿不得留幽灵条目（登记了但 tracked 面不存在）——账本漂移会把"已批准"变成空话。
  { id: 'root-layout-ghost-entry', gate: 'root-layout', mutate: (dir: string) => {
    const noteRel = 'notes/implemented/process/2026-12-09-probe-root-ghost.md'
    writeFileSync(join(dir, noteRel), '# Agent Note: probe\n\nStatus: implemented\n\n## Problem\n\n`zz-ghost/`\n')
    const registryPath = join(dir, 'checks', 'root-layout.json')
    const registry = readJsonObject(registryPath)
    jsonArrayOf(registry, 'entries').push({ path: 'zz-ghost', kind: 'dir', role: 'probe', note: noteRel })
    writeJsonObject(registryPath, registry)
  } },

  // root-layout：kind 与盘上形态不一致（目录登记成 file）——形态漂移必须显式改登记，不能蒙混。
  { id: 'root-layout-kind-mismatch', gate: 'root-layout', mutate: (dir: string) => {
    const registryPath = join(dir, 'checks', 'root-layout.json')
    const registry = readJsonObject(registryPath)
    const entries = jsonArrayOf(registry, 'entries')
    const target = entries.find(entry => isJsonObject(entry) && entry.path === 'docs')
    if (!isJsonObject(target)) throw new Error('root-layout.json 缺 docs 条目——案例前提失效')
    target.kind = 'file'
    writeJsonObject(registryPath, registry)
  } },

  { id: 'host-paths-home-leak', gate: 'host-paths', mutate: (dir: string) => {
    // live 文档注入本机绝对 home 路径——跨环境不可解析，必须红。
    // 路径拼接而非字面量：本文件也在 host-paths 的 live 扫描面内，字面量会让门禁自咬。
    const hostPath = ['', 'Users', 'probe', 'private'].join('/')
    writeFileSync(join(dir, 'docs', 'probe-host-path.md'), `# probe\n\n本机路径：${hostPath}\n`)
  } },
  // 自咬防护：端口号从被撞文件现取（本文件处于 port-exclusive 扫描面，且不得写 'port = 数字' 形态）
  { id: 'port-exclusive-double-claim', gate: 'port-exclusive', mutate: (dir: string) => {
    const src = readFileSync(join(dir, 'checks', 'smoke', 'l4-lite.e2e.ts'), 'utf8')
    const m = /'port',\s*'(\d{4,5})'/.exec(src)
    if (!m) throw new Error('夹具 l4-lite.e2e 的端口声明形态变了——案例失效')
    appendFileSync(join(dir, 'checks', 'lib', 'roles.ts'), `\nconst PORT = ${m[1]};\n`)
  } },
  // probe-registry：删一支探针的「何时跑」→ 头注六字段缺一，门禁必须点名红（只删字段，
  // 不动索引；索引同时失鲜也红——本案例只钉「门禁会红」，逐字段报因由纯函数测试钉住）。
  { id: 'probe-registry-missing-header', gate: 'probe-registry', mutate: (dir: string) => {
    const p = join(dir, 'probes', 'browser', 'cdp-probe.ts')
    writeFileSync(p, readFileSync(p, 'utf8').split('\n').filter(line => !line.startsWith('// 何时跑：')).join('\n'))
  } },
  // archived-note-pointer（归档判定复核面）双形态：①活面加未登记的→archived 链接（归档
  // 前必须解除引用或登记）；②登记条目目标改不存在路径（失存——Note 移位/复活须同步登记簿）。
  { id: 'archived-pointer-unregistered', gate: 'archived-note-pointer', mutate: appendTo('README.md', '\n[归档指针探针](notes/archived/feature/2026-09-24-ui-observability-surfaces.md)\n') },
  { id: 'archived-pointer-stale-entry', gate: 'archived-note-pointer', mutate: (dir: string) => {
    const p = join(dir, 'checks', 'archived-note-pointers.json')
    const book = JSON.parse(readFileSync(p, 'utf8')) as ArchivedPointerBook
    // 按 (source, target) 定位而非下标——首条目将来被清掉/移位时案例语义不漂（对抗自审 S4）
    const entry = book.pointers.find(e => e.source === 'docs/contracts/client-ui.md'
      && e.target === 'notes/archived/feature/2026-09-24-ui-observability-surfaces.md')
    if (!entry) throw new Error('登记簿找不到定位条目（client-ui §7 → ui-observability-surfaces）——案例失效')
    entry.target = 'notes/archived/2099-01-01-nonexistent-probe.md'
    writeFileSync(p, `${JSON.stringify(book, null, 2)}\n`)
  } },
  { id: 'note-format-no-status', gate: 'note-format', mutate: stripFirstStatusLine },
  // note-tree（2026-11-14 树形闭集）：四形态各一条——嵌套目录 / 未知生命周期层 / 无日期文件名 / INDEX.md。
  { id: 'note-tree-nested-dir', gate: 'note-tree', mutate: nestedNote },
  { id: 'note-tree-hidden-dir', gate: 'note-tree', mutate: hiddenNestedNote },
  { id: 'note-tree-hidden-note-file', gate: 'note-tree', mutate: hiddenNoteFile },
  { id: 'note-tree-unknown-lifecycle', gate: 'note-tree', mutate: unknownLifecycle },
  { id: 'note-tree-nondated-filename', gate: 'note-tree', mutate: (dir: string) => { writeFileSync(join(dir, 'notes', 'implemented', 'notadate.md'),
    '# probe\n\n> 状态：implemented\n\n## 决定\nx\n\n## 输掉的方案\ny\n\n## 验证\nz\n') } },
  { id: 'note-tree-index-file', gate: 'note-tree', mutate: (dir: string) => { writeFileSync(join(dir, 'notes', 'INDEX.md'), '# index\n') } },
  // note-format 状态/归档元数据（2026-11-14 S2）：状态行重复 / 归档行缺席 / 日期非法 / 日期过早 / 拒绝条无重启节。
  { id: 'note-format-duplicate-status', gate: 'note-format', mutate: duplicateStatusLine },
  { id: 'note-format-rejected-no-proposal', gate: 'note-format', mutate: stripRejectedProposal },
  // note-format 对齐上游合同（2026-11-30）：首节必须是 Problem / 提案期标题禁入 implemented /
  // 头部机器 token 精确。三条各证一个新断言确实会咬。
  { id: 'note-format-first-section-not-problem', gate: 'note-format', mutate: (dir: string) => {
    const p = firstNoteOfLifecycle(dir, 'implemented')
    writeFileSync(p, readFileSync(p, 'utf8').replace(/^## Problem\s*$/m, '## 附注'))
  } },
  { id: 'note-format-banned-proposal-heading', gate: 'note-format', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'implemented'), '\n## Proposal\n\n探针\n')
  } },
  { id: 'note-format-header-token-missing', gate: 'note-format', mutate: (dir: string) => {
    const p = firstNoteOfLifecycle(dir, 'implemented')
    const lines = readFileSync(p, 'utf8').split('\n')
    lines[0] = (lines[0] ?? '').replace(/^# Agent Note: /, '# ')
    writeFileSync(p, lines.join('\n'))
  } },
  // 第三态退场（2026-11-30）：活跃层行首 `> 历史注记` 必须红；冻结层不追改。
  { id: 'note-format-retired-third-state', gate: 'note-format', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'implemented'), '\n> 历史注记（2026-10-30）：探针\n')
  } },
  // note-owner（2026-11-30 C3）：零承接边的新 Note 必须红。
  { id: 'note-owner-orphan', gate: 'note-owner', mutate: (dir: string) => {
    writeFileSync(join(dir, 'notes', 'implemented', 'process', '2099-01-01-ownerless-probe.md'),
      '# Agent Note: ownerless probe\n\nStatus: implemented\n\n## Problem\nprobe\n\n## Decision\nprobe\n\n## Alternatives considered\nprobe\n\n## Consequences\nprobe\n')
  } },
  { id: 'note-owner-fenced-ghost', gate: 'note-owner', mutate: (dir: string) => {
    writeFileSync(join(dir, 'notes', 'implemented', 'process', '2099-01-01-fenced-ghost-probe.md'),
      '# Agent Note: fenced ghost probe\n\nStatus: implemented\n\n## Problem\nprobe\n\n## Decision\n```md\n[fenced](../../../docs/architecture.md)\n```\n[ghost](../../../docs/nonexistent-owner.md)\n\n## Alternatives considered\nprobe\n\n## Consequences\nprobe\n')
  } },
  // note-owner（2026-12-04 扩至 rejected/）：仅自身出链 docs/ 或零入链的活跃否决件必须红。
  { id: 'note-owner-rejected-orphan', gate: 'note-owner', mutate: (dir: string) => {
    mkdirSync(join(dir, 'notes', 'rejected', 'process'), { recursive: true })
    writeFileSync(join(dir, 'notes', 'rejected', 'process', '2099-01-01-unanchored-rejected-probe.md'),
      '# Agent Note: unanchored rejected probe\n\nStatus: rejected — 探针\n\n## Problem\nprobe\n\n## Proposal\n见 [architecture](../../../docs/architecture.md)\n\n## Alternatives considered\nprobe\n')
  } },
  // note-seal（2026-11-30 冻结封印）：任何字节改动与清单缺席都必须红。
  { id: 'note-seal-tamper', gate: 'note-seal', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'archived'), '\n篡改探针\n')
  } },
  { id: 'note-seal-manifest-missing', gate: 'note-seal', mutate: (dir: string) => {
    rmSync(join(dir, 'notes', 'archived', 'manifest.json'))
  } },
  { id: 'entry-chain-member-missing', gate: 'entry-chain', mutate: (dir: string) => {
    rmSync(join(dir, 'docs', 'policy.md'))
  } },
  { id: 'entry-chain-no-title', gate: 'entry-chain', mutate: (dir: string) => {
    const p = join(dir, 'AGENTS.md')
    writeFileSync(p, readFileSync(p, 'utf8').replace(/^## 入口链.*$/m, '## 探针替代标题'))
  } },
  { id: 'entry-chain-missing-one-hop', gate: 'entry-chain', mutate: (dir: string) => {
    const p = join(dir, 'AGENTS.md')
    writeFileSync(p, readFileSync(p, 'utf8').replaceAll('(docs/architecture.md)', '(docs/README.md)'))
  } },
  { id: 'backlog-issue-no-frontmatter', gate: 'backlog-liveness', mutate: backlogIssue(() => '# Probe\n> 状态：推敲中｜可关闭：否\n') },
  { id: 'backlog-issue-closeable', gate: 'backlog-liveness', mutate: backlogIssue(text => text.replace('可关闭：否', '可关闭：是')) },
  { id: 'backlog-issue-orphan', gate: 'backlog-liveness', mutate: backlogIssue(text => text, false) },
  { id: 'backlog-bug-severity', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/bugs/BUG-999-probe.md', '---\nstatus: 排查中\nseverity: P3\nopened: 2099-01-01\n---\n\n# Probe\n> 严重级别：P3｜发现：2099-01-01｜状态：排查中\n') } },
  // 生命周期互查案例（loop_advisor 借鉴 2026-10-12）：issues 结论倾向闭集头 / 状态行镜像漂移 /
  // bugs 枚举越界 / bugs 镜像漂移——四形态各一条，注入均须被 backlog-liveness 点名报红。
  { id: 'backlog-issue-graduation-open', gate: 'backlog-liveness', mutate: backlogIssue(text => text.replace('结论倾向：未定', '结论倾向：尽快给个说法')) },
  { id: 'backlog-issue-mirror-drift', gate: 'backlog-liveness', mutate: backlogIssue(text => text.replace('> 状态：推敲中｜', '> 状态：等人拍板｜')) },
  { id: 'backlog-bug-enum-invalid', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/bugs/BUG-998-probe.md', '---\nstatus: 修复中\nseverity: P1\nopened: 2099-01-01\n---\n\n# Probe\n> 严重级别：P1｜发现：2099-01-01｜状态：修复中\n') } },
  // backlog-liveness：归档区越硬顶即红（2026-12-14 L1 体检 D8）——软窗只 note 时没人读，归档无界增长。
  // 注入手法 = 把容量常量压到 1（硬顶随之为 2），真归档区必然越顶；不伪造几十个归档文件。
  { id: 'backlog-liveness-hard-cap', gate: 'backlog-liveness', mutate: (dir: string) => {
    const p = join(dir, 'checks', 'lib', 'repo', 'backlog-archive-ledger.ts')
    const text = readFileSync(p, 'utf8')
    const patched = text
      .replace('totalArchivedFiles: 260', 'totalArchivedFiles: 1')
      .replace('fixedBugs: 120', 'fixedBugs: 1')
    if (patched === text) throw new Error('backlog-liveness-hard-cap: 未命中容量常量——常量改名须同步本注入')
    writeFileSync(p, patched)
  } },
  // 活跃索引幽灵 / 归档退出值（2026-10-20 P0-3 扩）：两形态各一条。
  // `_` 前缀真实路径也受 doc-budgets（2026-10-20 P1；2026-11-27 切 UTF-8 字节上限）：给 `_backlog/AGENTS.md` 追加超字节预算正文。
  { id: 'doc-budgets-underscore-file', gate: 'doc-budgets', mutate: (dir: string) => {
    const p = join(dir, '_backlog', 'AGENTS.md')
    writeFileSync(p, readFileSync(p, 'utf8') + 'x'.repeat(4000) + '\n')
  } },
  // 2026-12-12：5% 余量是"给下一行"的空间——刚过上限但余量 <5% 也必须红（docs/README 95.2% 实例）。
  { id: 'doc-budgets-margin', gate: 'doc-budgets', mutate: (dir: string) => {
    const manifest = readJsonObject(join(dir, 'checks', 'doc-budgets.json'))
    const cap = manifest['_backlog/AGENTS.md']
    if (typeof cap !== 'number') throw new Error('doc-budgets-margin: 夹具缺 _backlog/AGENTS.md 预算')
    const target = Math.floor(cap * 0.96)
    const p = join(dir, '_backlog', 'AGENTS.md')
    const text = readFileSync(p, 'utf8')
    const bytes = Buffer.byteLength(text, 'utf8')
    if (bytes >= target) throw new Error(`doc-budgets-margin: 夹具已 ${bytes}B ≥ ${target}B`)
    writeFileSync(p, text + 'x'.repeat(target - bytes) + '\n')
  } },
  { id: 'backlog-active-index-ghost', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/_archived/settled_issues/2099-01-01-probe.md', '---\nstatus: 已结\nopened: 2099-01-01\n---\n\n# Probe\n> 状态：已结 ｜ 可关闭：是\n', true)
    const p = join(dir, '_backlog', 'issues', 'README.md')
    const text = readFileSync(p, 'utf8')
    writeFileSync(p, text.replace(/^## 活跃清单\n/m, '## 活跃清单\n\n| [幽灵](../_archived/settled_issues/2099-01-01-probe.md) | 已归档 |\n'))
  } },
  { id: 'backlog-archived-closeable-no', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/_archived/settled_issues/2099-01-01-probe.md', '---\nstatus: 已结\nopened: 2099-01-01\n---\n\n# Probe\n> 状态：已结 ｜ 可关闭：否\n', true)
  } },
  // 基线 PASS 按驱动壳约定不给 expect；增量变异确保单一故障注入，报因精确性由 tests/checks/repo/backlog-liveness.test.ts 钉住。
  { id: 'backlog-ledger-deleted-guard', gate: 'backlog-liveness', mutate: (dir: string) => {
    withMutatedBacklogLedger(dir, base => formatBacklogLedger({
      ...base,
      permanentGuards: [...base.permanentGuards, 'tests/checks/repo/__nonexistent_guard_probe.test.ts'].sort(),
    }))
  } },
  { id: 'backlog-ledger-bad-floor', gate: 'backlog-liveness', mutate: (dir: string) => {
    withMutatedBacklogLedger(dir, base => ({
      ...base,
      watermark: { nextBugIdFloor: 0 },
      epochs: base.epochs.length > 0 ? base.epochs : [{
        id: 'epoch-probe-floor',
        date: '2099-01-01',
        parentSha: '0'.repeat(40),
        fixed_bugs: [[1, 10]],
        settled_issues: [],
        research: [],
      }],
    }))
  } },
  { id: 'backlog-cold-pointer-typo', gate: 'backlog-liveness', mutate: (dir: string) => {
    appendFileSync(join(dir, '_backlog', 'triggers.md'), '\n- 冷指针拼写错：`_backlog/_archived/fixed_bugs/BUG-9998-nonexistent.md`\n')
  } },
  { id: 'backlog-cold-pointer-bad-slug', gate: 'backlog-liveness', mutate: (dir: string) => {
    appendFileSync(join(dir, '_backlog', 'triggers.md'), '\n- 冷指针 slug 伪造：`_backlog/_archived/fixed_bugs/BUG-001-totally-fabricated-slug-does-not-exist.md`\n')
  } },
  { id: 'backlog-bug-mirror-drift', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/bugs/BUG-997-probe.md', '---\nstatus: 排查中\nseverity: P1\nopened: 2099-01-01\n---\n\n# Probe\n> 严重级别：P1｜发现：2099-01-01｜状态：修复就绪\n') } },
  { id: 'backlog-research-status', gate: 'backlog-liveness', mutate: researchThread('---\ntopic: Probe\nintent: "Evidence"\nstatus: 活跃\n---\n\n# Probe\n') },
  { id: 'backlog-research-flat', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/research/2099-01-01-flat.md', RESEARCH_TEXT, true) } },
  { id: 'backlog-research-thread-no-banner', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/research/topic/2099-01-01-evidence.md', RESEARCH_TEXT, false)
    appendFileSync(join(dir, '_backlog/research/README.md'), '\ntopic/\n')
  } },
  { id: 'backlog-research-thread-unindexed', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT, { index: '' }) },
  { id: 'backlog-issue-ready-no-acceptance', gate: 'backlog-liveness', mutate: backlogReadyIssue(text => text.replace('## 验收标准\n1. Probe.\n', '')) },
  { id: 'backlog-bug-ready-no-criteria', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/bugs/BUG-996-ready.md', READY_BUG_TEXT.replace('## 修复判据\n1. Probe.\n', '')) } },
  // 修复就绪 = 修复授权；复现围栏里只有注释 = 没有可重放证据（2026-11-21 G2）。
  { id: 'backlog-bug-ready-no-repro', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/bugs/BUG-994-ready.md', READY_BUG_TEXT.replace('node --test tests/probe.test.mjs', '# 读码结论：见源码分支')) } },
  { id: 'backlog-bug-fix-no-evidence', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/bugs/BUG-995-fix.md', FIXED_BUG_NO_EVIDENCE) } },
  { id: 'backlog-research-material-unindexed', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: RESEARCH_BANNER.replace('| [2099-01-01-evidence.md](2099-01-01-evidence.md) | probe |\n', '| [other.md](other.md) |\n') }) },
  { id: 'backlog-research-banner-fields', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: RESEARCH_BANNER.replace('> 产出的卡：—\n', '') }) },
  { id: 'backlog-research-topic-no-status', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: '# Probe\n> 状态：调研中\n> 问题：Why?\n> 消费者：none\n> 产出的卡：—\n\n## 材料\n| [2099-01-01-evidence.md](2099-01-01-evidence.md) | probe |\n' }) },
  { id: 'backlog-research-topic-qualified-no-conclusion', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: RESEARCH_BANNER.replace('status: 调研中', 'status: 已定性').replace('状态：调研中', '状态：已定性') }) },
  { id: 'backlog-research-archived-flat', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/_archived/research/2099-01-01-flat.md', '# Frozen\n', true) } },
  { id: 'backlog-method-no-trigger', gate: 'backlog-liveness', mutate: (dir: string) => {
    const path = join(dir, '_backlog/methods/issue-to-note.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace(/^whenToUse:.*\n/m, ''))
  } },
  { id: 'gate-ledger-sync-row', gate: 'gate-ledger-sync', mutate: removeLedgerRow('dist-manual-version') },
  // handbook-budget 事故形态：四 preset 同降过限（手册字节 + 余量 > maxBytes）——company
  // 同构面出过真实事故（手册 17.4KB 超预算后注入静默截断，2026-10-09 钉版复核吸收）。
  // S1 事故形态（对抗自审抓获）：单个 preset 丢 maxBytes 行——摊平收集会静默放行，逐文件收集必须红
  // client-half 双方向（release.entry-hardening 件⑤a）：exports ./client 与 dsh.client 声明
  // 任一脱钩都是静默失效（company postmortem 0002：vendor 门禁只 glob 树内包，仓外 pack 射程外）。
  { id: 'client-half-no-export', gate: 'client-half', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    writeFileSync(p, readFileSync(p, 'utf8').replace('"./client": {', '"./client-probe": {'))
  } },
  { id: 'client-half-no-decl', gate: 'client-half', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    writeFileSync(p, readFileSync(p, 'utf8').replace('"client": {', '"client-probe": {'))
  } },
  // pack-bundle-compat：盘上每个 presets/<role>.patch.yml 都必须进 dsh.bundle.patch——
  // 新增角色漏登记 = 角色根本没随包声明（历史实证：原文案 ≥1 条即绿而坏）。
  { id: 'pack-bundle-compat-preset-unlisted', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    const pkg = readJsonObject(p)
    const bundle = jsonObjectAt(pkg, ['dsh', 'bundle'])
    bundle.patch = withoutEntryContaining(jsonArrayOf(bundle, 'patch'), 'scout')
    writeJsonObject(p, pkg)
  } },
  { id: 'pack-bundle-compat-worker-unlisted', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    const pkg = readJsonObject(p)
    const bundle = jsonObjectAt(pkg, ['dsh', 'bundle'])
    bundle.patch = withoutEntryContaining(jsonArrayOf(bundle, 'patch'), 'research-wave')
    writeJsonObject(p, pkg)
  } },
  // 宿主只认 engines.dsh；范围必须覆盖当前 vendor tag。删掉 engines.dsh = 退回 peer 语义。
  { id: 'pack-bundle-compat-engines-drift', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    const doc = readJsonObject(p)
    const engines = jsonObjectAt(doc, ['engines'])
    delete engines.dsh
    writeJsonObject(p, doc)
  } },
  // 同一版本范围的 6 处人类副本必须同步；只改包 README 不改 package.json → 点名包 README。
  { id: 'pack-bundle-compat-engines-copy-drift', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const expected = enginesRangeOf(join(dir, 'packages', 'deep-research-pack', 'package.json'))
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes(expected)) throw new Error('夹具包 README 无 engines 范围——案例失效')
    writeFileSync(p, text.replace(expected, '>=0.2.1-rc.2 <=0.2.1-rc.4'))
  } },
  // 中文包 README 是同一版本范围的第六份人类副本（2026-11-25 接手诊断：它停在 rc.3 + 假称
  // rc.5 首屏失败，而门禁副本表漏了它 → 漂移可长期存活）。改 zh 不改 package.json → 点名 zh。
  { id: 'pack-bundle-compat-engines-zh-drift', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const expected = enginesRangeOf(join(dir, 'packages', 'deep-research-pack', 'package.json'))
    const p = join(dir, 'packages', 'deep-research-pack', 'README.zh.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes(expected)) throw new Error('夹具中文 README 无 engines 范围——案例失效')
    writeFileSync(p, text.replace(expected, '>=0.2.1-rc.2 <=0.2.1-rc.3'))
  } },
  // prereq-sync：Node 下限的人类副本与 manifest 分叉（接手指南/README/手册共用副本）。
  { id: 'prereq-sync-node-copy-drift', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const range = nodeRangeOf(dir)
    const text = readFileSync(p, 'utf8')
    const escaped = range.replaceAll('|', '\\|')
    const needle = text.includes(escaped) ? escaped : range
    if (!text.includes(needle)) throw new Error('夹具包 README 无 Node 下限——案例失效')
    writeFileSync(p, text.replace(needle, '>=24.9.0'))
  } },
  // prereq-sync：Markdown 表格里 Node 范围的竖线不转义 → 文档单元格被 GFM 拆开。
  { id: 'prereq-sync-node-table-unescaped', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const range = nodeRangeOf(dir)
    const text = readFileSync(p, 'utf8')
    const cell = `| Node | \`${range.replaceAll('|', '\\|')}\` |`
    if (!text.includes(cell)) throw new Error('夹具包 README 无已转义的 Node 表格行——案例失效')
    writeFileSync(p, text.replace(cell, `| Node | \`${range}\` |`))
  } },
  // prereq-sync：bootstrap 退回硬编码 / 不再复用 shared version-range。
  { id: 'prereq-sync-bootstrap-hardcoded', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'build', 'bootstrap.sh')
    const text = readFileSync(p, 'utf8')
    const call = 'if (!satisfiesVersion(process.versions.node, pkg.engines.node)) process.exit(1);'
    if (!text.includes(call)) throw new Error('夹具 bootstrap 无实际 SemVer 调用——案例失效')
    writeFileSync(p, text.replace(call, 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1);'))
  } },
  // prereq-sync：手册模板删 Node 占位 → 生成物会失去当前下限。
  { id: 'prereq-sync-manual-placeholder', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'release', 'product-manual.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('{{nodeEngineTable}}')) throw new Error('夹具手册源无 {{nodeEngineTable}}——案例失效')
    writeFileSync(p, text.replaceAll('{{nodeEngineTable}}', ''))
  } },
  // prereq-sync：人类副本仍写旧 DSH 基线（0.3.0 正在使用的当前主线，旧 0.2.2 是兼容声明）。
  { id: 'prereq-sync-dsh-baseline-drift', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('DSH 0.3.0')) throw new Error('夹具包 README 无 DSH 0.3.0 基线文本——案例失效')
    writeFileSync(p, text.replace('DSH 0.3.0', 'DSH 0.2.2'))
  } },
  // guard-red-record（tests 面反证义务机械化）：标题声明无留证 / 悬空编号双形态。
  { id: 'guard-red-record-no-record', gate: 'guard-red-record', mutate: (dir: string) => {
    const p = join(dir, 'tests', 'run', 'shared', 'local-date.spec.ts')
    appendFileSync(p, "\ntest('探针：声称守卫 BUG-004 但本文件无留证', () => {});\n")
  } },
  { id: 'guard-red-record-dangling', gate: 'guard-red-record', mutate: (dir: string) => {
    const p = join(dir, 'tests', 'run', 'shared', 'local-date.spec.ts')
    appendFileSync(p, "\ntest('探针：悬空编号 BUG-999', () => {});\n")
  } },
  // BUG-812：编号前缀与跨行伪装。旧正则让 `BUG-812` 命中 `BUG-8120`，且允许下一行普通代码
  // 里的 ID 冒充留证；修复后仅接受连续 `//` 注释块内的完整编号。
  { id: 'guard-red-record-prefix-id', gate: 'guard-red-record', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tests', 'run', 'shared', 'probe-prefix.spec.ts'),
      "import { test } from 'vitest'\n\ntest('探针（BUG-812）', () => {})\n// 负例留证 2026-12-13：这里只有 BUG-8120 超号前缀，没有本卡编号\n")
  } },
  { id: 'guard-red-record-code-line-id', gate: 'guard-red-record', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tests', 'run', 'shared', 'probe-code.spec.ts'),
      "import { test } from 'vitest'\n\ntest('探针（BUG-812）', () => {})\n// 负例留证 2026-12-13：\nconst claim = 'BUG-812'\n")
  } },
  // S2d：状态行规范形（全角冒号/裸值/无装饰）；archived 冻结件 grandfather。
  { id: 'note-format-noncanonical-status', gate: 'note-format', mutate: (dir: string) => {
    const p = firstNoteOfLifecycle(dir, 'implemented')
    const lines = readFileSync(p, 'utf8').split('\n')
    lines[2] = '**Status:** implemented'
    writeFileSync(p, lines.join('\n'))
  } },
  // D52 / D55：判据测试（*conformance.test.ts 与 *conformance.spec.ts）即使标题不带 BUG 号，也必须给红配方。
  { id: 'guard-red-record-conformance-no-block', gate: 'guard-red-record', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tests', 'checks', 'repo', 'probe-conformance.test.ts'), "import { test } from 'vitest'\n\ntest('probe', () => {})\n")
  } },
  { id: 'guard-red-record-conformance-spec-no-block', gate: 'guard-red-record', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tests', 'contracts', 'probe-conformance.spec.ts'), "import { test } from 'vitest'\n\ntest('probe', () => {})\n")
  } },
  // D55：已归档修复卡若携带结构化 json fix-evidence，其 guard.path 在归档后被删必须由 backlog-liveness 判红。
  { id: 'backlog-archived-bug-deleted-guard', gate: 'backlog-liveness', mutate: (dir: string) => {
    const card = '---\nstatus: 已修\nseverity: P1\nopened: 2099-01-01\n---\n\n# BUG-993\n> 状态：已修｜可关闭：是\n\n## 修复判据\n1. ok\n'
      + '\n## 修复落地\n\n```json fix-evidence\n'
      + JSON.stringify({
        changes: ['checks/lib/probe-fix.mjs', 'tests/deleted-guard.spec.mjs'],
        red: { command: 'node --test tests/deleted-guard.spec.mjs', exit: 1 },
        green: { command: 'node --test tests/deleted-guard.spec.mjs', exit: 0 },
        guard: { path: 'tests/deleted-guard.spec.mjs' },
      }, null, 2)
      + '\n```\n'
    fixtureFile(dir, '_backlog/_archived/fixed_bugs/BUG-993-deleted-guard.md', card)
  } },
  // align-ledger 在副本基线**非 PASS**（vendor/dsh 是 gitlink submodule，副本不拷其内容 →
  // "vendor 里不存在"是副本环境的固有报因）。故两案例必须带 expect 指名"na 活性"报因，
  // 否则注入未生效也会因既有的 vendor 报因看到 FAIL 而假绿。
  { id: 'align-ledger-na-liveness-appears', gate: 'align-ledger', mutate: naLivenessAppears(),
    expect: 'na 理由已失效——"website" 现在存在' },
  { id: 'align-ledger-na-liveness-decorative', gate: 'align-ledger', mutate: naLivenessDecorative(),
    expect: 'liveness 断言空转' },
  { id: 'align-ledger-na-liveness-glob', gate: 'align-ledger', mutate: naLivenessGlob(),
    expect: 'glob "docs/**/*.zh.md" 命中 docs/architecture.zh.md' },
  { id: 'align-ledger-na-capability-undefended', gate: 'align-ledger', mutate: naCapabilityUndefended(),
    expect: 'docs/session-format-status.md: verdict=na 必须给 liveness' },
  { id: 'align-ledger-na-liveness-missing', gate: 'align-ledger', mutate: naLivenessMissing(),
    expect: 'website/AGENTS.md: verdict=na 必须给 liveness' },
  { id: 'align-ledger-upgrade-guide-unindexed', gate: 'align-ledger', mutate: upgradeGuideUnindexed(),
    expect: '未登记：docs/upgrade-guide/v9.9.9-probe' },
  // 本门禁在零注入副本基线 PASS（只读 docs/reference/discipline-matrix.md，副本里是实拷贝），按驱动壳
  // 约定「基线 PASS 则不给 expect」——注入报因的精确性由真实仓反证记录背书
  // （evaluation.md §L0 登记表该行），此处只断言"被点名报红"。
  { id: 'discipline-na-trigger-missing', gate: 'discipline-na-trigger', mutate: naTriggerMissing() },
  { id: 'discipline-na-trigger-rows-vanished', gate: 'discipline-na-trigger', mutate: naRowsVanished() },
  { id: 'discipline-state-vocab-out-of-domain', gate: 'discipline-state-vocab', mutate: stateVocabOutOfDomain() },
  { id: 'discipline-state-vocab-rows-vanished', gate: 'discipline-state-vocab', mutate: stateRowsVanished() },
  // 未登记模块注入（cockpit-doc-registry）：往 pack 的 src/lib/ 丢一个新模块、不动构成正本
  // ——模拟"模块上了盘、正本没跟上"（2026-10-11 实测形态：brief-fold / review-readiness 上线
  // 后正本仍写「七区」「六件」）。git add 由驱动壳统一执行，故 tracked 面能看见它。
  { id: 'cockpit-doc-registry-unregistered-module', gate: 'cockpit-doc-registry', mutate: dropUnregisteredModule('packages/deep-research-pack/src/lib') },
  { id: 'cockpit-doc-registry-unregistered-nested-client-module', gate: 'cockpit-doc-registry', mutate: dropUnregisteredModule('packages/deep-research-pack/src/client/research-status') },
  { id: 'cockpit-doc-registry-duplicate-basename', gate: 'cockpit-doc-registry', mutate: dropUnregisteredModule('packages/deep-research-pack/src/client/other-status', 'types.ts') },
  { id: 'cockpit-doc-registry-unregistered-nested-lib-module', gate: 'cockpit-doc-registry', mutate: dropUnregisteredModule('packages/deep-research-pack/src/lib/nested') },
  { id: 'cockpit-doc-registry-unregistered-spaced-module', gate: 'cockpit-doc-registry', mutate: dropUnregisteredModule('packages/deep-research-pack/src/client/research status') },
  { id: 'cockpit-doc-registry-symlink-client-module', gate: 'cockpit-doc-registry', mutate: addSymlinkClientKey() },
  { id: 'cockpit-doc-registry-stale-generated', gate: 'cockpit-doc-registry',
    mutate: appendTo('docs/reference/cockpit-registry.generated.md', '\n<!-- stale-probe -->\n') },
  { id: 'client-keys-nested-client-key-literal', gate: 'client-keys', mutate: addNestedClientKey() },
  { id: 'client-keys-nested-spaced-client-key', gate: 'client-keys', mutate: addNestedClientKey('research status') },
  { id: 'client-keys-symlink-module-key-literal', gate: 'client-keys', mutate: addSymlinkClientKey() },

  // ── 2026-10-21 卫生轮 B4 补员：老门禁常驻反证。背景：verify 门禁总量中仅少部分有常驻
  //    案例（一次性 Note 红证不防 verify 重构致钝化）；本批优先补「mutate 便宜 × 判据复杂」
  //    的文本门禁。不适合副本注入的四道（vendor-pin / vendor-clean / pin-agreement /
  //    hooks-active——断言对象 = submodule 真实状态或本机 git config，fixture 副本天然不可达）
  //    在 docs/reference/gates-ledger.generated.md 登记理由，本表不收。──
  // count-free：向 live 文档注入硬计数行（数字 + 四计数名词之一）。源码里数字经运算拼出——
  // count-free 的扫描面包含本文件，写死「数字+名词」字面会咬到真仓的这张表自己。
  { id: 'count-free-hard-count', gate: 'count-free', mutate: (dir: string) => {
    appendFileSync(join(dir, 'checks', 'README.md'), `\n探针行：本仓现共有 ${21 + 22} 门禁，计数正本 = verify 的 gates 数组。\n`)
    } },
  // 词表加宽（BUG-214，2026-11-17）：`案例` 是增长最快的资产计数，旧四名词词表不含它——
  // 换一个名词就静默逃检。注入「N 个注入案例」必须点名报红。
  { id: 'count-free-case-noun', gate: 'count-free', mutate: (dir: string) => {
    appendFileSync(join(dir, 'checks', 'README.md'), `\n探针行：本仓现共有 ${13 * 11} 个注入案例，计数正本 = CASES。\n`)
    } },
  // doc-now-only：向 live 文档注入变更史措辞（禁词写在 .mjs 源码里合法——该门禁只扫 *.md）。
  { id: 'doc-now-only-changelog-word', gate: 'doc-now-only', mutate: (dir: string) => {
    appendFileSync(join(dir, 'checks', 'README.md'), '\n> 历史注记：早期版本的问题单已销账，此处仅存档。\n')
    } },
  // role-list-sync：往单一事实源访问器自身注入角色清单字面量（门禁守的正是「清单只住盘上
  // presets/」被破坏的形态）。角色名从盘上 presets/ 现取（与门禁检测同源），本表源码零角色
  // 名字面量——字面写死会先咬到真仓的这张表。
  { id: 'role-list-sync-roster-literal', gate: 'role-list-sync', mutate: (dir: string) => {
    const roles = readdirSync(join(dir, 'packages', 'deep-research-pack', 'presets'))
      .filter(f => f.endsWith('.patch.yml')).map(f => f.replace(/\.patch\.yml$/, '')).sort()
      if (roles.length < 3) throw new Error('presets/ 角色不足——注入前提失效')
      appendFileSync(join(dir, 'checks', 'lib', 'roles.ts'), `\nexport const probeRoster = [${roles.map(r => `'${r}'`).join(', ')}]\n`)
    } },
  { id: 'role-list-sync-src-object-literal', gate: 'role-list-sync', mutate: (dir: string) => {
    const roles = readdirSync(join(dir, 'packages', 'deep-research-pack', 'presets'))
      .filter(f => f.endsWith('.patch.yml')).map(f => f.replace(/\.patch\.yml$/, '')).sort()
      if (roles.length < 3) throw new Error('presets/ 角色不足——注入前提失效')
      const entries = roles.map(r => `  '${r}': '${r}',`).join('\n')
      appendFileSync(join(dir, 'packages', 'deep-research-pack', 'src', 'session-title-fallback.ts'), `\nconst DUP_ROLES = {\n${entries}\n}\n`)
    } },
  // preset-structure：删一个 config 字段行（order）——字段摊平收集会静默放行，逐字段检查必须红。
  // （该行在 preset patch 的 insert 正文内，同 clone 里 overlay-fresh 也会红——非目标报因不碍判。）
  { id: 'preset-structure-field-missing', gate: 'preset-structure', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead.patch.yml')
      writeFileSync(p, readFileSync(p, 'utf8').replace(/\n\s*order: \d+/, ''))
    } },
  // preset-structure：删整条 time-context 行——时钟是日期契约的原生来源（D32），缺席必须红。
  { id: 'preset-structure-clock-missing', gate: 'preset-structure', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead.patch.yml')
      writeFileSync(p, readFileSync(p, 'utf8').replace(/\n\s*- id: time-context\n\s*name: '@deepseek-ai\/dsh-time-context'/, ''))
    } },
  // preset-structure：SKILL.md 超过 tool-result-pruner 8,192 阈值——超限会在长 run 压缩时截断中间表。
  { id: 'preset-structure-skill-over-pruner-cap', gate: 'preset-structure', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'SKILL.md')
    appendFileSync(p, `\n${'x'.repeat(8500)}\n`)
  } },
  // preset-structure：新增未被 SKILL.md 点名的 references/orphan.md——孤儿 reference 必须红。
  { id: 'preset-structure-orphan-skill-reference', gate: 'preset-structure', mutate: (dir: string) => {
    const refsDir = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'references')
    mkdirSync(refsDir, { recursive: true })
    writeFileSync(join(refsDir, 'orphan.md'), '# Orphan Reference\n')
  } },
  // row-deps：删一条 peerDependencies 行——preset 行引用的包失去声明（真实回归 = 新增行忘登记；
  // 挑 @deepseek-ai/dsh-agent-preset：所有 preset patch 行都引用它，一处删除即报）。
  { id: 'row-deps-peer-missing', gate: 'row-deps', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
      writeFileSync(p, readFileSync(p, 'utf8').replace(/.*"@deepseek-ai\/dsh-agent-preset": "[^"]*",\n/, ''))
    } },
  // pack-deps（BUG-608 历史真回归）：删掉 @deepseek-ai/dsh-client-ui-slots 的 inject 与 peer 声明，
  // 源码层 L0 门禁在无 lib/ 的副本上即须立刻报红，不等 nightly pack.e2e。
  { id: 'pack-deps-client-inject-missing', gate: 'pack-deps', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
      const next = readFileSync(p, 'utf8')
      .replace(/^\s*"@deepseek-ai\/dsh-client-ui-slots":\s*"[^"]*",?\n/m, '')
      .replace(/^\s*"@deepseek-ai\/dsh-client-ui-slots",?\n/m, '')
      writeFileSync(p, next)
    } },
  // pack-deps 实验包资格：副本里的 vendor/dsh 是空 gitlink，门禁对此只 note 不红。
  // 注入 = 写上 package.json 让扫描生效，并把未豁免包同时登记进 peer（闭包层保持绿），
  // 这样变红只能来自实验包资格层，而不是「漏了 peer」。
  { id: 'pack-deps-unapproved-experimental', gate: 'pack-deps', mutate: (dir: string) => {
    const exp = join(dir, 'vendor', 'dsh', 'packages', 'experimental')
    mkdirSync(exp, { recursive: true })
    writeFileSync(join(dir, 'vendor', 'dsh', 'package.json'), '{"name":"dsh"}\n')
    const names = [
      '@deepseek-ai/dsh-tool-session-query',
      '@deepseek-ai/dsh-cua',
      ...Array.from({ length: 19 }, (_, i) => `@deepseek-ai/dsh-experimental-filler-${i}`),
    ]
    for (const name of names) {
      const slug = name.split('/')[1] ?? name
      mkdirSync(join(exp, slug), { recursive: true })
      writeFileSync(join(exp, slug, 'package.json'), `{"name":"${name}"}\n`)
    }
    const pkgPath = join(dir, 'packages', 'deep-research-pack', 'package.json')
    const parsed: unknown = JSON.parse(readFileSync(pkgPath, 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('package.json 不是对象')
    const rawPeers: unknown = Reflect.get(parsed, 'peerDependencies')
    if (rawPeers === null || typeof rawPeers !== 'object' || Array.isArray(rawPeers)) {
      throw new Error('peerDependencies 缺席，无法照抄版本范围')
    }
    const range: unknown = Reflect.get(rawPeers, '@deepseek-ai/dsh-tool-session-query')
    if (typeof range !== 'string') throw new Error('session-query peer 缺席，无法照抄版本范围')
    Reflect.set(rawPeers, '@deepseek-ai/dsh-cua', range)
    writeFileSync(pkgPath, `${JSON.stringify(parsed, null, 2)}\n`)
    appendFileSync(join(dir, 'packages', 'deep-research-pack', 'src', 'index.ts'), "\nimport '@deepseek-ai/dsh-cua'\n")
  } },
  // overlay-fresh 防空（2026-12-09）：生成物被清空 = 渲染器与盘面同时空 → 旧版 `--check` 会假绿。
  { id: 'overlay-fresh-corpus-empty', gate: 'overlay-fresh', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tools', 'record', 'research.overlay.yml'), '')
  } },
  // overlay-fresh：改生成物一字节（registry 默认 preset 指向）——手改生成物 = 与渲染器漂移。
  { id: 'overlay-fresh-stale-byte', gate: 'overlay-fresh', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'record', 'research.overlay.yml')
      writeFileSync(p, readFileSync(p, 'utf8').replace('default: lead', 'default: probe'))
    } },
  // repo-conventions：本门禁在副本基线**非 PASS**（fixture 无 vendor/dsh/package.json → engines
  // 对齐无证据源）——按驱动壳约定必须带 expect 指名注入报因（同 align-ledger 族），
  // 否则注入未生效也会被既有报因蒙混成绿。注入 = .editorconfig 丢 root 声明。
  { id: 'repo-conventions-editorconfig-root-missing', gate: 'repo-conventions', mutate: (dir: string) => {
    const p = join(dir, '.editorconfig')
      writeFileSync(p, readFileSync(p, 'utf8').replace('root = true', 'root = false'))
    },
  expect: '.editorconfig 缺 "root = true"' },

  // 搬家未跟（2026-11-15 owner 镜像重构）：dev shell 里写死的 checks/lib 路径指向已搬走的模块
  // → bootstrap --check 永远误报“vendor 产物缺席”、boot-run 的护栏/缓存整段静默失效。
  // 注入 = 在 bootstrap.sh 末尾加一条指向不存在模块的 node 调用（门禁按字面量扫描，不必真执行）。
  { id: 'repo-conventions-dev-script-path', gate: 'repo-conventions',
    mutate: appendTo(join('tools', 'build', 'bootstrap.sh'), '\nnode "$ROOT/checks/lib/__moved-probe__.mjs"\n'),
    expect: '引用不存在的 checks/lib/__moved-probe__.mjs' },

  // 2026-11-15 `482abf14` 把同一个扫描面从 tools/*.sh 扩到 tools/hooks/*，但同 diff 没有注入案例
  // （BUG-197）：扩面只有人手红证，未来把 hooks 从扫描面删掉不会被自测台咬住。注入 =
  // pre-commit 末尾加一条指向不存在模块的 node 调用（门禁按字面量扫描，不必真执行钩子）。
  { id: 'repo-conventions-dev-hook-path', gate: 'repo-conventions',
    mutate: appendTo(join('tools', 'hooks', 'pre-commit'), '\nnode "$ROOT/checks/lib/__moved-probe__.mjs"\n'),
    expect: '引用不存在的 checks/lib/__moved-probe__.mjs' },

  // D9（2026-12-14）：L1 接手体检实测默认提交链不含 TypeChecker，本地绿灯可在 CI typecheck job 前假绿。
  // 守卫落在 repo-conventions（既有钩子/仓规域），两个注入分别覆盖「文件被删」与「typecheck 调用被换掉」。
  { id: 'repo-conventions-pre-push-missing', gate: 'repo-conventions',
    mutate: (dir: string) => { rmSync(join(dir, 'tools', 'hooks', 'pre-push')) },
    expect: 'tools/hooks/pre-push 缺席' },
  { id: 'repo-conventions-pre-push-typecheck-missing', gate: 'repo-conventions',
    mutate: (dir: string) => {
      const p = join(dir, 'tools', 'hooks', 'pre-push')
      writeFileSync(p, readFileSync(p, 'utf8').replace('pnpm typecheck', 'true'))
    },
    expect: 'pre-push 缺 `pnpm typecheck` 调用' },

  // test-placement（BUG-191）：未知落点曾 + 重生成资产账 = 全绿（生成器把错落点吸收成
  // 「当前状态」）。注入 = 在没有位置规则命名过的 tests/cockpit/misc/ 放一个 spec；
  // 门禁必须点名「未知落点」，而不是靠 asset-ledger 的账盘漂移。
  { id: 'test-placement-unknown-subtree', gate: 'test-placement', mutate: (dir: string) => {
    mkdirSync(join(dir, 'tests', 'cockpit', 'misc'), { recursive: true })
      writeFileSync(join(dir, 'tests', 'cockpit', 'misc', 'zz-place-probe.spec.ts'),
      "import { test } from 'vitest'\nimport assert from 'node:assert/strict'\ntest('p', () => { assert.equal(1, 1) })\n")
    } },

  // test-placement（BUG-200）：已知 owner 之下再套目录 = 未知深度；镜像 1:1（tests/run/<owner>/<file>）
  // 必须被强制——否则归属轴在深层目录里腐烂，而四个位置门禁都只判首段。
  { id: 'test-placement-unknown-depth', gate: 'test-placement', mutate: (dir: string) => {
    mkdirSync(join(dir, 'tests', 'run', 'analyze', 'deep'), { recursive: true })
      writeFileSync(join(dir, 'tests', 'run', 'analyze', 'deep', 'zz-deep.spec.ts'),
      "import { test } from 'vitest'\nimport assert from 'node:assert/strict'\ntest('p', () => { assert.equal(1, 1) })\n")
    } },

  // test-placement（BUG-207）：tests/ 下的 symlink 目录在 Dirent 二分里不可见，node --test 也不跟随；
  // git mode 120000 是唯一可靠的索引面——门禁必须点名，而不是静默跳过。
  { id: 'test-placement-symlink-dir', gate: 'test-placement', mutate: (dir: string) => {
    symlinkSync('/tmp/gates-e2e-symprobe', join(dir, 'tests', 'run', 'analyze', 'linked'))
    } },

  // tools/ 运行态回流（dev-runtime-clean）：在源码驱动目录造一个误落位 run bundle——
  // .gitignore 能挡 git，挡不住 cp -r/打包；门禁直接看盘。
  { id: 'dev-runtime-clean-stray', gate: 'dev-runtime-clean', mutate: (dir: string) => {
    mkdirSync(join(dir, 'tools', 'harness-home', 'drt_probe'), { recursive: true })
    writeFileSync(join(dir, 'tools', 'harness-home', 'drt_probe', 'final.md'), '# probe\n')
  } },
  // 扫描面收窄（2026-12-09 防空）：职责子目录还在但内容被搬空 → 旧版以「无运行态」静默变绿。
  // 只动 tools/clean/（不被 verify 的 import 图引用；同域其余门禁的语料不被动）。
  { id: 'dev-runtime-clean-corpus-shrunk', gate: 'dev-runtime-clean', mutate: (dir: string) => {
    const cleanDir = join(dir, 'tools', 'clean')
    for (const ent of readdirSync(cleanDir, { withFileTypes: true })) {
      rmSync(join(cleanDir, ent.name), { recursive: true, force: true })
    }
  } },
  // 客户端三位置候选链（run-context-single-source）：页签重新手拼 archive/_abandoned
  // 发现规则 → 门禁点名红。正解 = openRun / bundleCandidates。
  { id: 'run-context-single-source-client-chain', gate: 'run-context-single-source', mutate: (dir: string) => {
    appendFileSync(join(dir, 'packages', 'deep-research-pack', 'src', 'client', 'research-status', 'ResearchStatusTab.tsx'),
      "\nconst __probe = ['drt_x', 'archive/drt_x', '_abandoned/drt_x'];\n")
  } },
  // content-shape（D40）：把工作区种子放回包内——内容重新落到工作区即红。
  { id: 'content-shape-seed-return', gate: 'content-shape', mutate: (dir: string) => {
    mkdirSync(join(dir, 'packages', 'deep-research-pack', 'workspace'), { recursive: true })
    writeFileSync(join(dir, 'packages', 'deep-research-pack', 'workspace', 'seed.json'), '{}\n')
  } },
  // content-shape：手册常驻面超预算——无上限会让每个 agent 的 runtime context 无界膨胀。
  { id: 'content-shape-manual-over-budget', gate: 'content-shape', mutate: (dir: string) => {
    appendFileSync(join(dir, 'packages', 'deep-research-pack', 'content', 'manual.md'), `\n${'x'.repeat(20_000)}\n`)
  } },
  // pack-manifest：把已退役的自造兼容矩阵放回清单——DSH 不读的 dsh.* 键即红。
  { id: 'pack-manifest-invented-key', gate: 'pack-manifest', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
    const pkg = readJsonObject(p)
    const dsh = jsonObjectAt(pkg, ['dsh'])
    dsh.compatibility = { dshReleases: ['0.2.1-rc.2'] }
    writeJsonObject(p, pkg)
  } },
  // pack-manifest：任意子路径行（如 defaults）缺显示资源 exports 或 locale 文件即红（防硬编码 4 子路径漏网）。
  { id: 'pack-manifest-subpath-display-missing', gate: 'pack-manifest', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
    const pkg = readJsonObject(p)
    const exportsMap = jsonObjectAt(pkg, ['exports'])
    delete exportsMap['./defaults/locale/*.json']
    writeJsonObject(p, pkg)
  } },
  // market-index：staged 索引里放回插件条目——npm 未发布时会让用户点到 404。
  { id: 'market-index-staged-claim', gate: 'market-index', mutate: (dir: string) => {
    const p = join(dir, '_dist', 'market.json')
    const doc = readJsonObject(p)
    const plugins = jsonArrayOf(doc, 'plugins')
    plugins.push({ name: 'probe', versions: [] })
    writeJsonObject(p, doc)
  } },
  // dev-parity：dev 通道退回另一个 profile 名——dev 与用户路径身份分叉。
  { id: 'dev-parity-driver-profile', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'run-driver.ts')
    const text = readFileSync(p, 'utf8')
    if (!text.includes("|| 'deep-research'")) throw new Error('夹具 run-driver 默认 profile 不是 deep-research——案例失效')
    writeFileSync(p, text.replace("|| 'deep-research'", "|| 'research'"))
  } },
  // dev-parity 的安装/profile/覆盖层判据归 body；向 wrapper 注入同名字串会打错对象。
  { id: 'dev-parity-body-profile', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const text = readFileSync(p, 'utf8')
    const before = 'PROFILE="${DSH_RUN_PROFILE:-deep-research}"'
    if (!text.includes(before)) throw new Error('夹具 body 缺默认 profile——案例失效')
    writeFileSync(p, text.replace(before, 'PROFILE="${DSH_RUN_PROFILE:-research}"'))
  } },
  { id: 'dev-parity-body-runtime-version', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const text = readFileSync(p, 'utf8')
    const before = /^RUNTIME_VER=.*$/m
    if (!before.test(text)) throw new Error('夹具 body 缺 runtime 版本派生——案例失效')
    writeFileSync(p, text.replace(before, 'RUNTIME_VER="0.0.0"'))
  } },
  { id: 'dev-parity-body-deleted-version-field', gate: 'dev-parity', mutate: (dir: string) => {
    appendFileSync(join(dir, 'tools', 'channel', 'boot-run-body.sh'),
      '\nLAYER_VER="$(node -p \'require(process.env.PACKDIR + "/package.json").dsh.compatibility.dshReleases[0]\')"\n')
  } },
  { id: 'dev-parity-body-overlay-path', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const text = readFileSync(p, 'utf8')
    const before = 'DEV_OVERLAY="$STATE_DIR/dev-overlay.yml"'
    if (!text.includes(before)) throw new Error('夹具 body 缺 dev overlay 路径——案例失效')
    writeFileSync(p, text.replace(before, 'DEV_OVERLAY="$PROFDIR/cordis.patch.yml"'))
  } },
  { id: 'dev-parity-body-patch-args', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const text = readFileSync(p, 'utf8')
    const before = 'PATCH_ARGS=(--patch "$DEV_OVERLAY")'
    if (!text.includes(before)) throw new Error('夹具 body 缺 --patch 委托——案例失效')
    writeFileSync(p, text.replace(before, 'PATCH_ARGS=()'))
  } },
  { id: 'dev-parity-body-profile-write', gate: 'dev-parity', mutate: (dir: string) => {
    appendFileSync(join(dir, 'tools', 'channel', 'boot-run-body.sh'),
      '\ncat >> "$PROFDIR/cordis.patch.yml" <<\'YAML\'\n- id: dev-only\nYAML\n')
  } },
  // 名字留在注释，真实入口绕过 owner：includes(owner) 不能替代 exec 委托断言。
  { id: 'dev-parity-wrapper-bypass-owner', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run.sh')
    const text = readFileSync(p, 'utf8')
    const before = 'exec node "$SCRIPT_DIR/start-channel.ts" "$@"'
    if (!text.includes(before)) throw new Error('夹具 wrapper 缺 exec owner——案例失效')
    writeFileSync(p, text.replace(before,
      '# start-channel.ts bypassed\nsource "$SCRIPT_DIR/boot-run-body.sh"\nrunBootBody "$@"'))
  } },
  { id: 'dev-parity-owner-body-missing', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'start-channel.ts')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('boot-run-body.sh')) throw new Error('夹具 owner 缺 body 委托——案例失效')
    writeFileSync(p, text.replaceAll('boot-run-body.sh', 'boot-run-missing.sh'))
  } },
  // readme-shape：删掉 README 前置字段——文档生成器不再把包认成 bundle。
  { id: 'readme-shape-no-frontmatter', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const text = readFileSync(p, 'utf8')
    if (!text.startsWith('---\n')) throw new Error('夹具 README 无前置字段——案例失效')
    writeFileSync(p, text.slice(text.indexOf('\n---', 3) + 4))
  } },
  // readme-shape：删掉 profile 引导——默认路径到不了 deep-research profile。
  { id: 'readme-shape-no-profile-bootstrap', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'release', 'product-manual.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('--from-default-profile web')) throw new Error('夹具手册无 profile 引导——案例失效')
    writeFileSync(p, text.replaceAll('--from-default-profile web', '--from-default-profile __missing__'))
  } },
  // readme-shape：profile 引导挪到 Plugins 页之后——默认路径顺序反了（装包入口先于产品 profile）。
  { id: 'readme-shape-profile-after-plugins', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'release', 'product-manual.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('--from-default-profile web')) throw new Error('夹具手册无 profile 引导——案例失效')
    writeFileSync(p, `${text.replaceAll('--from-default-profile web', '__PROFILE_BOOTSTRAP__')}\n\n` +
      '`dsh --profile deep-research --from-default-profile web`\n')
  } },
  // readme-shape：pack README 把 tarball 装包放在 profile 引导之前——干净机器先得 base-only
  // profile（缺 web-app），再建 profile 又会替换已装包。顺序断言必须点名红。
  { id: 'readme-shape-install-before-profile', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const text = readFileSync(p, 'utf8')
    const bootstrap = 'dsh --profile deep-research --from-default-profile web --dump-default-config\n'
    const install = 'dsh plugin --profile deep-research add file:/path/to/dsh-deep-research-pack-<version>.tgz\n'
    if (!text.includes(bootstrap) || !text.includes(install)) throw new Error('夹具 README 缺 bootstrap/install 行——案例失效')
    writeFileSync(p, text.replace(bootstrap, '').replace(install, `${install}\n${bootstrap}`))
  } },
  // readme-shape：kind 退回旧值——不是 DSH package-bundle。
  { id: 'readme-shape-wrong-kind', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('kind: "package-bundle"')) throw new Error('夹具 README kind 不是 package-bundle——案例失效')
    writeFileSync(p, text.replace('kind: "package-bundle"', 'kind: "bundle"'))
  } },
  // readme-shape：维护者节回潮——README 只留用户合同。
  { id: 'readme-shape-maintainer-section', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n## 发布（维护者）\n`)
  } },
  // readme-shape：README 超预算——维护者内容应下沉。
  { id: 'readme-shape-too-long', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n${'x\n'.repeat(40)}`)
  } },
  // manual：缺安全/平台节——10+ 节的必需节不齐。
  { id: 'manual-shape-missing-security', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'release', 'product-manual.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('## 十一、安全与平台')) throw new Error('夹具手册缺安全节——案例失效')
    writeFileSync(p, text.replace('## 十一、安全与平台', '## 十一、其他'))
  } },
  // manual：缺 Discover 的实验开关前置——市场入口不可执行。
  { id: 'manual-shape-no-market', gate: 'readme-shape', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'release', 'product-manual.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('Custom plugin markets')) throw new Error('夹具手册缺 Custom plugin markets——案例失效')
    writeFileSync(p, text.replaceAll('Custom plugin markets', 'custom market'))
  } },
  // release-vocab：退役词回潮（含 BUG-072 的「产品内嵌」真退役词，与正向控制「产品内容」配对）。
  { id: 'release-vocab-retired-term', gate: 'release-vocab', mutate: (dir: string) => {
    const p = join(dir, 'README.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n产品 profile\n`)
  } },
  { id: 'release-vocab-product-embedded', gate: 'release-vocab', mutate: (dir: string) => {
    const p = join(dir, 'README.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n产品内嵌\n`)
  } },
  { id: 'release-vocab-docs-moved', gate: 'release-vocab', mutate: (dir: string) => {
    const p = join(dir, 'docs', 'contracts', 'run-forms.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n产品 profile\n`)
  } },
  // dist-manual-version：生成物正文漂移（原 dist-manual-fresh 已并入）。
  { id: 'dist-manual-fresh-body', gate: 'dist-manual-version', mutate: (dir: string) => {
    const p = join(dir, '_dist', '安装手册.md')
    if (!existsSync(p)) throw new Error('夹具缺 _dist/安装手册.md——案例失效')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n<!-- drift -->\n`)
  } },
  // dist-manual-version：锚点缺席（BUG-922）——indexOf -1 曾 slice(-1) 空跑；现在必须 fail-loud。
  { id: 'dist-manual-marker-missing', gate: 'dist-manual-version', expect: '缺正文锚点', mutate: (dir: string) => {
    for (const p of [join(dir, 'tools', 'release', 'product-manual.md'), join(dir, '_dist', '安装手册.md')]) {
      const text = readFileSync(p, 'utf8')
      if (!text.includes('## 一、')) throw new Error('夹具缺正文锚点——案例失效')
      writeFileSync(p, text.replaceAll('## 一、', '## 1. 这是什么'))
    }
  } },
  // dist-manual-version：源手册缺席（BUG-923）——existsSync 无 else 曾静默跳过正文比较；现在必须 fail-loud。
  { id: 'dist-manual-source-missing', gate: 'dist-manual-version', expect: 'product-manual.md 缺席', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'release', 'product-manual.md')
    if (!existsSync(p)) throw new Error('夹具缺 product-manual.md——案例失效')
    rmSync(p)
  } },
  // pack-lint：删除 .oxlintrc.json 配置正本 → 门禁必须报缺席红（live 规则违规由真仓红证验证）。
  { id: 'pack-lint-missing-config', gate: 'pack-lint', mutate: (dir: string) => {
    const p = join(dir, '.oxlintrc.json')
    if (!existsSync(p)) throw new Error('夹具缺 .oxlintrc.json——案例失效')
    rmSync(p)
  } },
  // lint-rule-fingerprint：规则集是整张 L0 网络证明力的上限——降级 / 删规则 / 加规则都必须点名红。
  { id: 'lint-rule-fingerprint-downgrade', gate: 'lint-rule-fingerprint', mutate: (dir: string) => {
    const p = join(dir, '.oxlintrc.json')
    const doc = readJsonObject(p)
    const rules = jsonObjectAt(doc, ['rules'])
    const target = Object.keys(rules).find(name => rules[name] === 'error')
    if (target === undefined) throw new Error('夹具 .oxlintrc.json 顶层无 error 规则——案例失效')
    rules[target] = 'warn'
    writeJsonObject(p, doc)
  } },
  { id: 'lint-rule-fingerprint-rule-removed', gate: 'lint-rule-fingerprint', mutate: (dir: string) => {
    const p = join(dir, '.oxlintrc.json')
    const doc = readJsonObject(p)
    const first = jsonArrayOf(doc, 'overrides')[0]
    if (typeof first !== 'object' || first === null || Array.isArray(first)) throw new Error('夹具 overrides[0] 非对象——案例失效')
    const rules = jsonObjectAt(first as Record<string, unknown>, ['rules'])
    const target = Object.keys(rules)[0]
    if (target === undefined) throw new Error('夹具 overrides[0].rules 为空——案例失效')
    // 静态键约束（no-dynamic-delete）：过滤后重建，而不是动态 delete。
    ;(first as Record<string, unknown>).rules = Object.fromEntries(Object.entries(rules).filter(([name]) => name !== target))
    writeJsonObject(p, doc)
  } },
  { id: 'lint-rule-fingerprint-rule-added', gate: 'lint-rule-fingerprint', mutate: (dir: string) => {
    const p = join(dir, '.oxlintrc.json')
    const doc = readJsonObject(p)
    jsonObjectAt(doc, ['rules'])['probe/phantom-rule'] = 'error'
    writeJsonObject(p, doc)
  } },
  // surface-disabled-sync（V5.5 出厂面四方对账与 Host 引擎保活）：
  // 注入未同步到 SURFACE_HIDDEN/合同/README 的禁用行，或误禁用受保护 Host 服务 shortcuts → 门禁必须点名报红。
  { id: 'surface-disabled-sync-undocumented', gate: 'surface-disabled-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/cordis.patch.yml')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n- id: ui-phantom-surface\n  disabled: true\n`)
  } },
  { id: 'surface-disabled-sync-host-engine', gate: 'surface-disabled-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/cordis.patch.yml')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n- id: shortcuts\n  disabled: true\n`)
  } },
  { id: 'surface-disabled-sync-readme-plugins-claim', gate: 'surface-disabled-sync', mutate: (dir: string) => {
    const p = join(dir, 'README.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n装好的标志：Plugins 页 → **Installed plugins** 出现本包。\n`)
  } },
  // client-tokens：注入裸 hex 或幽灵 --dsh-* 变量 → 门禁必须报红。
  { id: 'client-tokens-raw-hex', gate: 'client-tokens', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/client/start-and-chrome/StartCard.module.css')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n.badHex { color: #123456; }\n`)
  } },
  { id: 'client-tokens-phantom-dsh-var', gate: 'client-tokens', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/client/start-and-chrome/StartCard.module.css')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n.badVar { border-color: var(--dsh-border); }\n`)
  } },
  // client-vocab：向客户端中文词典注入 V7 已退役禁用词 → 门禁必须报红。
  { id: 'client-vocab-banned-zh', gate: 'client-vocab', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/client/locales/zh-cockpit.ts')
    writeFileSync(p, readFileSync(p, 'utf8').replace("hubPanelLabel: '方法与档案'", "hubPanelLabel: '研究工作台'"))
  } },
  // no-wide-suppress：注入文件级 oxlint 禁用块注释或 @ts-nocheck → 门禁必须点名报红。
  { id: 'no-wide-suppress-lint', gate: 'no-wide-suppress', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/index.ts')
    writeFileSync(p, readFileSync(p, 'utf8') + '\n/' + '* oxlint-disable *' + '/\n')
  } },
  { id: 'no-wide-suppress-ts', gate: 'no-wide-suppress', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/index.ts')
    writeFileSync(p, '// @ts-' + 'nocheck\n' + readFileSync(p, 'utf8'))
  } },

]

// 无常驻注入案例的门禁（结构性不适）：断言对象 = submodule 或本机 git config 的真实状态，
// 副本里造不出来（副本没有该 submodule / 本就未设 hooksPath）。**正本在此**——覆盖率由代码
// 维护，散文只指这里；verify-gates.test 反向断言「gates 数组 − 案例覆盖 = 本清单」，
// 新增门禁不带案例、或案例退役后遗留覆盖缺口都会红（2026-10-27 卫生轮：此前账本写 39/43，
// 盘上实为 43/47，两个分母都不对，而只做单向对账无人拦）。
export const NO_CASE_GATES = [
  { gate: 'vendor-pin', reason: '断言对象 = submodule 钉身份（副本不含 submodule 内容，基线即红）' },
  { gate: 'vendor-clean', reason: '断言对象 = submodule 的 git status（副本无此仓库）' },
  { gate: 'pin-agreement', reason: '真串读取在 submodule 一步 fail-loud，注入的伪串永不到达扫描步' },
  { gate: 'staged-change-pairing', reason: '断言对象 = git 暂存区；gates.e2e 的注入副本不建立暂存索引，副本基线无对象' },
  { gate: 'hooks-active', reason: '断言对象 = 本机 git config core.hooksPath（副本 git init 后本就未设）' },
  { gate: 'dist-tarball', reason: '断言对象 = gitignored _dist 制品与 build-manifest（含原 dist-freshness 合并校验）；gates.e2e 副本不含 tarball，注入会落缺席 note 分支' },
]

export const CONTROLS = [
  // 搬家 + 登记 → 旧链接必须仍可解析（正向：缺登记仍红，登记后绿）。
  { id: 'md-links-redirected', gate: 'md-links', mutate: (dir: string) => {
    // 自造探针：不依赖任何真实 spec 的当前位置（真实文件会搬家，案例曾因此失效——2026-11-15）。
    const from = 'tests/run/__redirect-probe.spec.mjs'
    const to = 'tests/run/gates/__redirect-probe.spec.mjs'
    mkdirSync(dirname(join(dir, to)), { recursive: true })
    writeFileSync(join(dir, from), '// md-links redirect probe\n')
    // 账本只服务冻结/历史层：控制组把链接放在归档层（_backlog/_archived/）里，证明「搬家+登记」仍可解析。
    appendFileSync(join(dir, '_backlog/_archived/settled_issues/README.md'), '\n[redirect probe](../../../tests/run/__redirect-probe.spec.mjs)\n')
    writeFileSync(join(dir, to), readFileSync(join(dir, from)))
    rmSync(join(dir, from))
    writeRedirectRegistry([{ from, to, reason: '注入：搬家 + 登记' }])(dir)
  } },
  { id: 'backlog-active-issue', gate: 'backlog-liveness', mutate: backlogIssue() },
  { id: 'backlog-ready-issue', gate: 'backlog-liveness', mutate: backlogReadyIssue() },
  { id: 'backlog-ready-bug', gate: 'backlog-liveness', mutate: (dir: string) => { fixtureFile(dir, '_backlog/bugs/BUG-995-ready.md', READY_BUG_TEXT) } },
  { id: 'backlog-fix-bug-with-evidence', gate: 'backlog-liveness', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tests', 'probe.test.mjs'), "test('probe', () => {});\n")
    fixtureFile(dir, '_backlog/bugs/BUG-994-fix.md', FIXED_BUG_WITH_EVIDENCE)
  } },
  { id: 'backlog-research-thread', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT) },
  // guard-red-record 双址正向：活跃 bugs/ 卡 + 带留证的标题声明 → 门禁照常 PASS
  //（活跃址解析；CONTROLS 断言目标门禁 PASS，其他门禁红不拦——活跃探针卡不满足
  //  全部门禁形状属预期）。
  { id: 'guard-red-record-active-bug', gate: 'guard-red-record', mutate: (dir: string) => {
    writeFileSync(join(dir, '_backlog', 'bugs', 'BUG-991-probe.md'),
      '---\nstatus: 排查中\nseverity: P2\nopened: 2099-01-01\n---\n\n# Probe\n> 严重级别：P2（次要）｜发现：2099-01-01｜状态：排查中\n')
    appendFileSync(join(dir, '_backlog', 'bugs', 'README.md'), '\n[BUG-991-probe](BUG-991-probe.md)\n')
    appendFileSync(join(dir, 'tests', 'run', 'shared', 'local-date.spec.ts'),
      "\n// 负例留证 2099-01-01：BUG-991——探针负例正本 = 本行（改判据 → 红；还原 → 绿）。\ntest('探针：活跃卡声明 BUG-991', () => {});\n")
  } },
  { id: 'guard-red-record-pruned-bug', gate: 'guard-red-record', mutate: (dir: string) => {
    withMutatedBacklogLedger(dir, (base) => {
      const has988 = base.epochs.some(ep => ep.fixed_bugs.some(([s, e]) => 988 >= s && 988 <= e))
      const epochs = has988 ? base.epochs : [...base.epochs, {
        id: 'epoch-probe-988',
        date: '2099-01-01',
        parentSha: '0'.repeat(40),
        fixed_bugs: mergeBugRanges([988]),
        settled_issues: [],
        research: [],
      }]
      return formatBacklogLedger({
        schema: 1,
        watermark: { nextBugIdFloor: Math.max(base.watermark.nextBugIdFloor, 988) },
        permanentGuards: base.permanentGuards,
        epochs,
      })
    })
    appendFileSync(join(dir, 'tests', 'run', 'shared', 'local-date.spec.ts'),
      "\n// 负例留证 2099-01-01：BUG-988——冷归档账本放行探针。\ntest('探针：冷归档声明 BUG-988', () => {});\n")
  } },
  { id: 'client-keys-ignore-node-modules-and-directory-symlink', gate: 'client-keys', mutate: addIgnoredClientPaths() },
  { id: 'cockpit-doc-registry-ignore-node-modules-and-directory-symlink', gate: 'cockpit-doc-registry', mutate: addIgnoredClientPaths() },
  // BUG-175 正向控制：围栏里的引用状态行不夺权；真实证据 + 否定节并存仍合格；非 .md 点文件仍忽略。
  { id: 'note-format-quoted-status', gate: 'note-format', mutate: fencedQuotedStatus },
  { id: 'note-tree-dot-store', gate: 'note-tree', mutate: dotStoreIgnored },
  { id: 'release-vocab-product-content', gate: 'release-vocab', mutate: (dir: string) => {
    const p = join(dir, 'README.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n本节说明产品内容的边界。\n`)
  } },
  // notes/archived/ 出链与锚点免扫：冻结历史记忆不应因活文档重排/改标题被逼回改或逼补重定向账本。
  // class 轴落地后冻结件住 `notes/archived/<class>/`，目录根下是宪章：取篇必须走 lifecycle walker，
  // 否则注入会落到 `AGENTS.md`（宪章不免扫）→ 对照假红（2026-11-30 全量 gates.e2e 实测）。
  { id: 'md-links-archived-exempt', gate: 'md-links', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'archived'), '\n[archived broken ref](../__nonexistent_archived_target.md)\n')
  } },
  { id: 'md-anchors-archived-exempt', gate: 'md-anchors', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'archived'), '\n[archived broken anchor](../AGENTS.md#__nonexistent_archived_anchor_xyz)\n')
  } },
  // root-layout 正向控制：批准路径必须真的走得通——新增根文件 + 同变更登记（批准日期 > freeze）
  // + 点名该路径的 Note，门禁须 PASS。只证"登记就在流程里"，不证"人类真的点头了"。
  { id: 'root-layout-approved-addition', gate: 'root-layout', mutate: (dir: string) => {
    const noteRel = 'notes/implemented/process/2026-12-09-probe-root-addition.md'
    writeFileSync(join(dir, noteRel), '# Agent Note: probe\n\nStatus: implemented\n\n## Problem\n\n`PROBE-ROOT.md`\n')
    writeFileSync(join(dir, 'PROBE-ROOT.md'), '# probe\n')
    const registryPath = join(dir, 'checks', 'root-layout.json')
    const registry = readJsonObject(registryPath)
    jsonArrayOf(registry, 'entries').push({ path: 'PROBE-ROOT.md', kind: 'file', role: 'probe', approved: '2026-12-10', note: noteRel })
    writeJsonObject(registryPath, registry)
  } },
  { id: 'client-vocab-comment-and-allowed', gate: 'client-vocab', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/client/locales/zh-cockpit.ts')
    writeFileSync(p, `// 注释允许说明历史禁用词「研究工作台」曾被淘汰\n${readFileSync(p, 'utf8')}`)
  } },
]
