// gates-cases.ts — 门禁自测的注入案例表（纯 fs 注入手法 + CASES/NO_CASE_GATES/CONTROLS）。
// 消费方：checks/smoke/gates.e2e.ts（真执行体）+ tests/checks/harness/verify-gates.test.ts（静态对账）。
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import {
  type BacklogArchiveLedger,
  formatBacklogLedger,
  parseBacklogLedger,
} from '../repo/backlog-archive-ledger.ts'

interface RedirectEntry {
  from: string
  to: string
  reason?: string
}

interface RedirectRegistry {
  comment: string
  redirects: RedirectEntry[]
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readJsonObject(path: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
  if (!isJsonObject(parsed)) throw new Error(`夹具 ${path} 不是 JSON 对象——案例失效`)
  return parsed
}

function writeJsonObject(path: string, doc: Record<string, unknown>): void {
  writeFileSync(path, `${JSON.stringify(doc, null, 2)}\n`)
}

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

function jsonObjectAt(doc: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  let cursor = doc
  for (const key of keys) {
    const next = cursor[key]
    if (!isJsonObject(next)) throw new Error(`夹具 JSON 缺对象路径 ${keys.join('.')}——案例失效`)
    cursor = next
  }
  return cursor
}

function jsonArrayOf(doc: Record<string, unknown>, key: string): unknown[] {
  const value = doc[key]
  if (!Array.isArray(value)) throw new Error(`夹具 JSON 缺数组字段 ${key}——案例失效`)
  const items: unknown[] = value
  return items
}

function withoutEntryContaining(entries: readonly unknown[], needle: string): unknown[] {
  return entries.filter((entry) => {
    if (typeof entry !== 'string') throw new Error('夹具 JSON 字符串数组含非字符串条目——案例失效')
    return !entry.includes(needle)
  })
}

function enginesRangeOf(packageJsonPath: string): string {
  const range = jsonObjectAt(readJsonObject(packageJsonPath), ['engines']).dsh
  if (typeof range !== 'string') throw new Error('夹具 package.json 缺 engines.dsh——案例失效')
  return range
}

function nodeRangeOf(dir: string): string {
  const pkg = readJsonObject(join(dir, 'packages', 'deep-research-pack', 'package.json'))
  const range = jsonObjectAt(pkg, ['engines']).node
  if (typeof range !== 'string') throw new Error('夹具缺 engines.node——案例失效')
  return range
}

const appendTo = (rel: string, text: string) => (dir: string) => { appendFileSync(join(dir, rel), text) }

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
}

const firstNoteOfLifecycle = (dir: string, lifecycle: string): string => {
  const [first] = notesOfLifecycle(dir, lifecycle)
  if (first === undefined) throw new Error(`note case: notes/${lifecycle}/ 下没有 Note`)
  return first
}

const injectIntoSection = (dir: string, heading: string, text: string) => {
  const p = firstNoteOfLifecycle(dir, 'implemented')
  const lines = readFileSync(p, 'utf8').split('\n')
  const start = lines.indexOf(heading)
  if (start === -1) throw new Error(`注入目标缺节：${heading}`)
  let end = lines.findIndex((l, i) => i > start && l.startsWith('## '))
  if (end === -1) end = lines.length
  while (end > start + 1 && (lines[end - 1] ?? '').trim() === '') end--
  lines.splice(end, 0, text)
  writeFileSync(p, lines.join('\n'))
}

const nestedNote = (dir: string) => {
  const d = join(dir, 'notes', 'implemented', 'probe-nested')
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, 'README.md'), '# probe nested\n')
  writeFileSync(join(d, '2099-01-01-probe.md'), '# probe\n')
}

const unknownLifecycle = (dir: string) => {
  const d = join(dir, 'notes', 'probe-layer')
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, 'README.md'), '# probe layer\n')
  writeFileSync(join(d, '2099-01-01-probe.md'), '# probe\n')
}

const hiddenNestedNote = (dir: string) => {
  const d = join(dir, 'notes', 'implemented', '.probe-hidden')
  mkdirSync(d, { recursive: true })
  writeFileSync(join(d, '2099-01-01-probe.md'), '# probe\n')
}

const hiddenNoteFile = (dir: string) => {
  writeFileSync(join(dir, 'notes', 'implemented', '.hidden-note.md'), '# probe\n')
}

const dotStoreIgnored = (dir: string) => {
  writeFileSync(join(dir, 'notes', 'implemented', '.DS_Store'), 'not a note\n')
}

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

const RESEARCH_TEXT = '---\ntopic: Probe\nintent: "Evidence"\n---\n\n# Probe\n'
const RESEARCH_BANNER = '---\nstatus: 调研中\nopened: 2099-01-01\n---\n\n# Probe\n> 状态：调研中\n'
  + '> 问题：Why?\n> 消费者：none\n> 产出的卡：—\n> 结论：—\n\n'
  + '## 材料\n| [2099-01-01-evidence.md](2099-01-01-evidence.md) | probe |\n'
const researchThread = (text: string, { banner = RESEARCH_BANNER, index = 'topic/' }: { banner?: string; index?: string } = {}) => (dir: string) => {
  fixtureFile(dir, '_backlog/research/topic/README.md', banner, false)
  fixtureFile(dir, '_backlog/research/topic/2099-01-01-evidence.md', text, false)
  if (index) appendFileSync(join(dir, '_backlog/research/README.md'), `\n${index}\n`)
}

const removeLedgerRow = (gateName: string) => (dir: string) => {
  const p = join(dir, 'docs', 'reference', 'gates-ledger.generated.md')
  writeFileSync(p, readFileSync(p, 'utf8').split('\n').filter(l => !l.startsWith(`| \`${gateName}\``)).join('\n'))
}

const linkUntrackedTarget = () => (dir: string) => {
  mkdirSync(join(dir, 'runtime', 'smoke-workspace'), { recursive: true })
  writeFileSync(join(dir, 'runtime', 'smoke-workspace', 'orphan-probe.md'), '# 孤儿目标\n')
  appendFileSync(join(dir, 'README.md'), '\n[孤儿探针](runtime/smoke-workspace/orphan-probe.md)\n')
}

const addNestedClientKey = (subdir = 'research-status') => (dir: string) => {
  const target = join(dir, 'packages/deep-research-pack/src/client', subdir, 'probe-key.ts')
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, "export const probe = 'sidebar.right.pane.tab'\n")
}

const addSymlinkClientKey = () => (dir: string) => {
  const source = join(dir, 'packages/deep-research-pack/src/probe-key-target.ts')
  const link = join(dir, 'packages/deep-research-pack/src/client/research-status/probe-key-link.ts')
  mkdirSync(dirname(source), { recursive: true })
  mkdirSync(dirname(link), { recursive: true })
  writeFileSync(source, "export const probe = 'sidebar.right.pane.tab'\n")
  symlinkSync(relative(dirname(link), source), link)
}

const addIgnoredClientPaths = () => (dir: string) => {
  const ignored = join(dir, 'packages/deep-research-pack/src/client/node_modules/probe.ts')
  const targetDir = join(dir, 'packages/deep-research-pack/src/external-client-probe')
  const linkDir = join(dir, 'packages/deep-research-pack/src/client/external-probe')
  mkdirSync(dirname(ignored), { recursive: true })
  mkdirSync(targetDir, { recursive: true })
  writeFileSync(ignored, "export const probe = 'sidebar.right.pane.tab'\n")
  writeFileSync(join(targetDir, 'probe.ts'), "export const probe = 'sidebar.right.pane.tab'\n")
  symlinkSync(relative(dirname(linkDir), targetDir), linkDir, 'dir')
}

const writeRedirectRegistry = (entries: RedirectEntry[]) => (dir: string) => {
  const path = join(dir, 'checks', 'test-path-redirects.json')
  let base: RedirectRegistry = { comment: 'gates.e2e 注入', redirects: [] }
  try { base = JSON.parse(readFileSync(path, 'utf8')) as RedirectRegistry } catch { /* 缺席或坏 JSON：从空开始 */ }
  const map = new Map((Array.isArray(base.redirects) ? base.redirects : []).map(r => [r.from, r]))
  for (const entry of entries) map.set(entry.from, entry)
  writeFileSync(path, `${JSON.stringify({ ...base, redirects: [...map.values()] }, null, 2)}\n`)
}

export const CASES = [
  // ── Domain A ──
  { id: 'md-utf8-newline-nonascii-path', gate: 'md-utf8-newline', mutate: (dir: string) => {
    const p = join(dir, '_dist', '安装手册.md')
    if (!existsSync(p)) throw new Error('夹具缺 _dist/安装手册.md')
    writeFileSync(p, readFileSync(p, 'utf8').replace(/\n$/, ''))
  } },
  { id: 'md-utf8-newline-invalid-bytes', gate: 'md-utf8-newline', mutate: (dir: string) => {
    const p = join(dir, 'README.md')
    writeFileSync(p, Buffer.concat([readFileSync(p), Buffer.from([0xff, 0xfe]), Buffer.from('\n')]))
  } },
  { id: 'md-links-dead', gate: 'md-links', mutate: appendTo('README.md', '\n[死链探针](./definitely-missing-file.md)\n') },
  { id: 'md-links-untracked', gate: 'md-links', mutate: linkUntrackedTarget() },
  { id: 'md-links-external-abs', gate: 'md-links', mutate: appendTo('README.md', '\n[仓外绝对路径探针](/etc/hosts)\n') },
  { id: 'md-links-redirect-stale', gate: 'md-links',
    mutate: writeRedirectRegistry([{ from: 'README.md', to: 'AGENTS.md', reason: '注入：from 仍在盘上' }]) },
  { id: 'md-links-redirect-dangling', gate: 'md-links',
    mutate: writeRedirectRegistry([{ from: 'tests/run/__moved-probe.spec.mjs', to: 'tests/run/__nowhere.spec.mjs', reason: '注入：to 不存在' }]) },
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
  { id: 'md-links-chain-cycle', gate: 'md-links',
    mutate: writeRedirectRegistry([
      { from: 'checks/lib/__cycle-a.mjs', to: 'checks/lib/__cycle-b.mjs' },
      { from: 'checks/lib/__cycle-b.mjs', to: 'checks/lib/__cycle-a.mjs' },
    ]) },
  { id: 'md-anchors-missing', gate: 'md-anchors', mutate: appendTo('README.md', '\n[坏锚探针](AGENTS.md#这个锚点肯定不存在xyz)\n') },
  { id: 'md-anchors-malformed-uri', gate: 'md-anchors', mutate: appendTo('README.md', '\n[坏编码锚探针](AGENTS.md#100%)\n') },
  { id: 'md-anchors-nonascii-path', gate: 'md-anchors', mutate: appendTo(join('_dist', '安装手册.md'), '\n[坏锚探针](../README.md#这个锚点肯定不存在xyz)\n') },
  { id: 'doc-paths-dangling', gate: 'doc-paths', expect: 'checks/__missing-probe.mjs',
    mutate: appendTo('docs/guides/run-ops.md', '\n路径探针：`checks/__missing-probe.mjs` 与 `packages/deep-research-pack/__missing__/`\n') },
  { id: 'doc-paths-prose-dangling', gate: 'doc-paths', expect: '散文路径 checks/lib/__gone__.mjs',
    mutate: appendTo('docs/guides/run-ops.md', '\n散文路径探针：checks/lib/__gone__.mjs\n') },
  { id: 'doc-paths-retired-root', gate: 'doc-paths', expect: '退役根名 `scripts/__retired__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n退役根探针：`scripts/__retired__.mjs` 放行对照：`scripts/AGENTS.md`\n') },
  { id: 'doc-paths-retired-label', gate: 'doc-paths', expect: '链接文字是退役根名 `probes/run`',
    mutate: appendTo('docs/guides/run-ops.md', '\n标签探针：[probes/run](../probes/README.md)\n') },
  { id: 'doc-paths-table-retired-root', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n| 形态探针 | scripts/__gone__.mjs | 说明 |\n') },
  { id: 'doc-paths-fenced-path-line', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n```sh\nscripts/__gone__.mjs\n```\n') },
  { id: 'doc-paths-html-href', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('docs/guides/run-ops.md', '\n<a href="scripts/__gone__.mjs">形态探针</a>\n') },
  { id: 'doc-paths-live-methods', gate: 'doc-paths', expect: '退役根名 `scripts/__gone__.mjs`',
    mutate: appendTo('_backlog/methods/bug-to-fix.md', '\n活指令探针：`scripts/__gone__.mjs`\n') },
  { id: 'doc-paths-brace-expansion', gate: 'doc-paths', expect: 'checks/verify/gates/__missing__.mjs',
    mutate: appendTo('docs/guides/run-ops.md', '\n花括号探针：`checks/verify/gates/{a-docs,__missing__}.mjs`\n') },
  { id: 'doc-paths-note-present-tense', gate: 'doc-paths', expect: 'notes/implemented/',
    mutate: (dir: string) => { injectIntoSection(dir, '## Decision', '\n- 注入探针：`checks/lib/__note_probe__.mjs` 须可解析。\n') } },
  { id: 'doc-paths-note-retired-unregistered', gate: 'doc-paths', expect: '搬家簿未登记',
    mutate: (dir: string) => { injectIntoSection(dir, '## Decision', '\n- 注入探针：消费方读 `scripts/__gone__.mjs`。\n') } },
  { id: 'doc-budgets-underscore-file', gate: 'doc-budgets', mutate: (dir: string) => {
    const p = join(dir, '_backlog', 'AGENTS.md')
    writeFileSync(p, `${readFileSync(p, 'utf8')}${'x'.repeat(4000)}\n`)
  } },
  { id: 'doc-budgets-margin', gate: 'doc-budgets', mutate: (dir: string) => {
    const cap = readJsonObject(join(dir, 'checks', 'doc-budgets.json'))['_backlog/AGENTS.md']
    if (typeof cap !== 'number') throw new Error('doc-budgets-margin: 夹具缺 _backlog/AGENTS.md 预算')
    const target = Math.floor(cap * 0.96)
    const p = join(dir, '_backlog', 'AGENTS.md')
    const text = readFileSync(p, 'utf8')
    const bytes = Buffer.byteLength(text, 'utf8')
    if (bytes >= target) throw new Error(`doc-budgets-margin: 夹具已 ${bytes}B ≥ ${target}B`)
    writeFileSync(p, `${text}${'x'.repeat(target - bytes)}\n`)
  } },
  { id: 'docs-reference-fresh-catalog-drift', gate: 'docs-reference-fresh',
    mutate: appendTo('docs/reference/package-catalog.generated.md', '\n<!-- drift-probe -->\n') },
  { id: 'docs-reference-fresh-cockpit-drift', gate: 'docs-reference-fresh',
    mutate: appendTo('docs/reference/cockpit-registry.generated.md', '\n<!-- stale-probe -->\n') },
  { id: 'docs-reference-fresh-gates-drift', gate: 'docs-reference-fresh', mutate: removeLedgerRow('dist-manual-version') },
  { id: 'docs-reference-fresh-commands-drift', gate: 'docs-reference-fresh', mutate: (dir: string) => {
    const p = join(dir, 'docs', 'reference', 'commands.md')
    writeFileSync(p, readFileSync(p, 'utf8').split('\n').filter(l => !l.startsWith('| `pnpm verify` |')).join('\n'))
  } },

  // ── Domain B ──
  { id: 'preset-structure-field-missing', gate: 'preset-structure', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead.patch.yml')
    writeFileSync(p, readFileSync(p, 'utf8').replace(/\n\s*order: \d+/, ''))
  } },
  { id: 'preset-structure-clock-missing', gate: 'preset-structure', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead.patch.yml')
    writeFileSync(p, readFileSync(p, 'utf8').replace(/\n\s*- id: time-context\n\s*name: '@deepseek-ai\/dsh-time-context'/, ''))
  } },
  { id: 'preset-structure-skill-over-pruner-cap', gate: 'preset-structure', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'SKILL.md')
    appendFileSync(p, `\n${'x'.repeat(8500)}\n`)
  } },
  { id: 'preset-structure-orphan-skill-reference', gate: 'preset-structure', mutate: (dir: string) => {
    const refsDir = join(dir, 'packages', 'deep-research-pack', 'presets', 'lead', 'skills', 'research-brief', 'references')
    mkdirSync(refsDir, { recursive: true })
    writeFileSync(join(refsDir, 'orphan.md'), '# Orphan Reference\n')
  } },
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
  { id: 'pack-bundle-compat-engines-drift', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    const doc = readJsonObject(p)
    delete jsonObjectAt(doc, ['engines']).dsh
    writeJsonObject(p, doc)
  } },
  { id: 'pack-bundle-compat-engines-copy-drift', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const expected = enginesRangeOf(join(dir, 'packages', 'deep-research-pack', 'package.json'))
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes(expected)) throw new Error('夹具包 README 无 engines 范围')
    writeFileSync(p, text.replace(expected, '>=0.2.1-rc.2 <=0.2.1-rc.4'))
  } },
  { id: 'pack-bundle-compat-engines-zh-drift', gate: 'pack-bundle-compat', mutate: (dir: string) => {
    const expected = enginesRangeOf(join(dir, 'packages', 'deep-research-pack', 'package.json'))
    const p = join(dir, 'packages', 'deep-research-pack', 'README.zh.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes(expected)) throw new Error('夹具中文 README 无 engines 范围')
    writeFileSync(p, text.replace(expected, '>=0.2.1-rc.2 <=0.2.1-rc.3'))
  } },
  { id: 'prereq-sync-node-copy-drift', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const range = nodeRangeOf(dir)
    const text = readFileSync(p, 'utf8')
    const needle = text.includes(range.replaceAll('|', '\\|')) ? range.replaceAll('|', '\\|') : range
    if (!text.includes(needle)) throw new Error('夹具包 README 无 Node 下限')
    writeFileSync(p, text.replace(needle, '>=24.9.0'))
  } },
  { id: 'prereq-sync-node-table-unescaped', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const range = nodeRangeOf(dir)
    const cell = `| Node | \`${range.replaceAll('|', '\\|')}\` |`
    const text = readFileSync(p, 'utf8')
    if (!text.includes(cell)) throw new Error('夹具包 README 无已转义的 Node 表格行')
    writeFileSync(p, text.replace(cell, `| Node | \`${range}\` |`))
  } },
  { id: 'prereq-sync-bootstrap-hardcoded', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'build', 'bootstrap.sh')
    const call = 'if (!satisfiesVersion(process.versions.node, pkg.engines.node)) process.exit(1);'
    const text = readFileSync(p, 'utf8')
    if (!text.includes(call)) throw new Error('夹具 bootstrap 无 SemVer 调用')
    writeFileSync(p, text.replace(call, 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1);'))
  } },
  { id: 'prereq-sync-manual-placeholder', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'release', 'product-manual.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('{{nodeEngineTable}}')) throw new Error('夹具手册源无 {{nodeEngineTable}}')
    writeFileSync(p, text.replaceAll('{{nodeEngineTable}}', ''))
  } },
  { id: 'prereq-sync-dsh-baseline-drift', gate: 'prereq-sync', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'README.md')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('DSH 0.3.0')) throw new Error('夹具包 README 无 DSH 0.3.0 基线文本')
    writeFileSync(p, text.replace('DSH 0.3.0', 'DSH 0.2.2'))
  } },
  { id: 'client-half-no-export', gate: 'client-half', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    writeFileSync(p, readFileSync(p, 'utf8').replace('"./client": {', '"./client-probe": {'))
  } },
  { id: 'client-half-no-decl', gate: 'client-half', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/package.json')
    writeFileSync(p, readFileSync(p, 'utf8').replace('"client": {', '"client-probe": {'))
  } },
  { id: 'row-deps-peer-missing', gate: 'row-deps', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
    writeFileSync(p, readFileSync(p, 'utf8').replace(/.*"@deepseek-ai\/dsh-agent-preset": "[^"]*",\n/, ''))
  } },
  { id: 'pack-deps-client-inject-missing', gate: 'pack-deps', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
    const next = readFileSync(p, 'utf8')
      .replace(/^\s*"@deepseek-ai\/dsh-client-ui-slots":\s*"[^"]*",?\n/m, '')
      .replace(/^\s*"@deepseek-ai\/dsh-client-ui-slots",?\n/m, '')
    writeFileSync(p, next)
  } },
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
    const parsed = readJsonObject(pkgPath)
    const rawPeers = jsonObjectAt(parsed, ['peerDependencies'])
    const range = rawPeers['@deepseek-ai/dsh-tool-session-query']
    if (typeof range !== 'string') throw new Error('session-query peer 缺席')
    rawPeers['@deepseek-ai/dsh-cua'] = range
    writeJsonObject(pkgPath, parsed)
    appendFileSync(join(dir, 'packages', 'deep-research-pack', 'src', 'index.ts'), "\nimport '@deepseek-ai/dsh-cua'\n")
  } },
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
  { id: 'pack-contract-sync-runs-path', gate: 'pack-contract-sync',
    mutate: appendTo(join('packages', 'deep-research-pack', 'README.md'), '\n旧契约探针：runs/<slug>/\n') },
  { id: 'role-list-sync-roster-literal', gate: 'role-list-sync', mutate: (dir: string) => {
    const roles = readdirSync(join(dir, 'packages', 'deep-research-pack', 'presets'))
      .filter(f => f.endsWith('.patch.yml')).map(f => f.replace(/\.patch\.yml$/, '')).sort()
    if (roles.length < 3) throw new Error('presets/ 角色不足')
    appendFileSync(join(dir, 'checks', 'lib', 'roles.ts'), `\nexport const probeRoster = [${roles.map(r => `'${r}'`).join(', ')}]\n`)
  } },
  { id: 'role-list-sync-src-object-literal', gate: 'role-list-sync', mutate: (dir: string) => {
    const roles = readdirSync(join(dir, 'packages', 'deep-research-pack', 'presets'))
      .filter(f => f.endsWith('.patch.yml')).map(f => f.replace(/\.patch\.yml$/, '')).sort()
    if (roles.length < 3) throw new Error('presets/ 角色不足')
    appendFileSync(join(dir, 'packages', 'deep-research-pack', 'src', 'session-title-fallback.ts'),
      `\nconst DUP_ROLES = {\n${roles.map(r => `  '${r}': '${r}',`).join('\n')}\n}\n`)
  } },
  { id: 'client-keys-nested-client-key-literal', gate: 'client-keys', mutate: addNestedClientKey() },
  { id: 'client-keys-nested-spaced-client-key', gate: 'client-keys', mutate: addNestedClientKey('research status') },
  { id: 'client-keys-symlink-module-key-literal', gate: 'client-keys', mutate: addSymlinkClientKey() },
  { id: 'client-effect-wrap-bare-register', gate: 'client-effect-wrap',
    mutate: appendTo(join('packages', 'deep-research-pack', 'src', 'client', 'start-and-chrome', 'preset-surface.ts'),
      "\nscoped.slots.inject('probe-slot', () => [])\n") },
  { id: 'pack-lint-missing-config', gate: 'pack-lint', mutate: (dir: string) => {
    const p = join(dir, '.oxlintrc.json')
    if (!existsSync(p)) throw new Error('夹具缺 .oxlintrc.json')
    rmSync(p)
  } },
  { id: 'client-tokens-raw-hex', gate: 'client-tokens', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/client/start-and-chrome/StartCard.module.css')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n.badHex { color: #123456; }\n`)
  } },
  { id: 'client-tokens-phantom-dsh-var', gate: 'client-tokens', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/client/start-and-chrome/StartCard.module.css')
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n.badVar { border-color: var(--dsh-border); }\n`)
  } },
  { id: 'client-vocab-banned-zh', gate: 'client-vocab', mutate: (dir: string) => {
    const p = join(dir, 'packages/deep-research-pack/src/client/locales/zh-cockpit.ts')
    writeFileSync(p, readFileSync(p, 'utf8').replace("hubPanelLabel: '方法与档案'", "hubPanelLabel: '研究工作台'"))
  } },
  { id: 'run-context-single-source-client-chain', gate: 'run-context-single-source', mutate: (dir: string) => {
    appendFileSync(join(dir, 'packages', 'deep-research-pack', 'src', 'client', 'research-status', 'ResearchStatusTab.tsx'),
      "\nconst __probe = ['drt_x', 'archive/drt_x', '_abandoned/drt_x'];\n")
  } },
  { id: 'pack-manifest-invented-key', gate: 'pack-manifest', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
    const pkg = readJsonObject(p)
    jsonObjectAt(pkg, ['dsh']).compatibility = { dshReleases: ['0.2.1-rc.2'] }
    writeJsonObject(p, pkg)
  } },
  { id: 'pack-manifest-subpath-display-missing', gate: 'pack-manifest', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'package.json')
    const pkg = readJsonObject(p)
    delete jsonObjectAt(pkg, ['exports'])['./defaults/locale/*.json']
    writeJsonObject(p, pkg)
  } },
  { id: 'market-index-staged-claim', gate: 'market-index', mutate: (dir: string) => {
    const p = join(dir, '_dist', 'market.json')
    const doc = readJsonObject(p)
    jsonArrayOf(doc, 'plugins').push({ name: 'probe', versions: [] })
    writeJsonObject(p, doc)
  } },

  // ── Domain C ──
  { id: 'note-tree-nested-dir', gate: 'note-integrity', mutate: nestedNote },
  { id: 'note-tree-hidden-dir', gate: 'note-integrity', mutate: hiddenNestedNote },
  { id: 'note-tree-hidden-note-file', gate: 'note-integrity', mutate: hiddenNoteFile },
  { id: 'note-tree-unknown-lifecycle', gate: 'note-integrity', mutate: unknownLifecycle },
  { id: 'note-tree-nondated-filename', gate: 'note-integrity', mutate: (dir: string) => {
    writeFileSync(join(dir, 'notes', 'implemented', 'notadate.md'), '# probe\n')
  } },
  { id: 'note-tree-index-file', gate: 'note-integrity', mutate: (dir: string) => {
    writeFileSync(join(dir, 'notes', 'INDEX.md'), '# index\n')
  } },
  { id: 'note-status-charter-missing', gate: 'note-integrity', mutate: (dir: string) => {
    rmSync(join(dir, 'notes', 'implemented', 'AGENTS.md'))
  } },
  { id: 'note-seal-tamper', gate: 'note-integrity', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'archived'), '\n篡改探针\n')
  } },
  { id: 'note-seal-manifest-missing', gate: 'note-integrity', mutate: (dir: string) => {
    rmSync(join(dir, 'notes', 'archived', 'manifest.json'))
  } },
  { id: 'dev-skill-format-name-mismatch', gate: 'dev-skill-format', mutate: (dir: string) => {
    const p = join(dir, '.agents', 'skills', 'writing-a-gate', 'SKILL.md')
    const t = readFileSync(p, 'utf8')
    if (!/^name:\s*writing-a-gate\s*$/m.test(t)) throw new Error('夹具 SKILL.md frontmatter 形态变了')
    writeFileSync(p, t.replace(/^name:\s*writing-a-gate\s*$/m, 'name: writing-a-gate-probe'))
  } },

  // ── Domain D ──
  { id: 'repo-conventions-editorconfig-root-missing', gate: 'repo-conventions', expect: '.editorconfig 缺 "root = true"',
    mutate: (dir: string) => {
      const p = join(dir, '.editorconfig')
      writeFileSync(p, readFileSync(p, 'utf8').replace('root = true', 'root = false'))
    } },
  { id: 'repo-conventions-dev-script-path', gate: 'repo-conventions', expect: '引用不存在的 checks/lib/__moved-probe__.mjs',
    mutate: appendTo(join('tools', 'build', 'bootstrap.sh'), '\nnode "$ROOT/checks/lib/__moved-probe__.mjs"\n') },
  { id: 'repo-conventions-dev-hook-path', gate: 'repo-conventions', expect: '引用不存在的 checks/lib/__moved-probe__.mjs',
    mutate: appendTo(join('tools', 'hooks', 'pre-commit'), '\nnode "$ROOT/checks/lib/__moved-probe__.mjs"\n') },
  { id: 'repo-conventions-pre-push-missing', gate: 'repo-conventions', expect: 'tools/hooks/pre-push 缺席',
    mutate: (dir: string) => { rmSync(join(dir, 'tools', 'hooks', 'pre-push')) } },
  { id: 'repo-conventions-pre-push-typecheck-missing', gate: 'repo-conventions', expect: 'pre-push 缺 `pnpm typecheck` 调用',
    mutate: (dir: string) => {
      const p = join(dir, 'tools', 'hooks', 'pre-push')
      writeFileSync(p, readFileSync(p, 'utf8').replace('pnpm typecheck', 'true'))
    } },
  { id: 'vendor-links-registry-version', gate: 'vendor-links', mutate: (dir: string) => {
    const lockPath = join(dir, 'pnpm-lock.yaml')
    const devDeps = readJsonObject(join(dir, 'package.json')).devDependencies
    const dep = isJsonObject(devDeps) ? Object.keys(devDeps).find(d => d.startsWith('@deepseek-ai/')) : undefined
    if (!dep) throw new Error('夹具 package.json 无 @deepseek-ai devDependency')
    const lines = readFileSync(lockPath, 'utf8').split('\n')
    const i = lines.findIndex(l => l.trim() === `'${dep}':`)
    if (i === -1) throw new Error('夹具 lockfile 无该依赖条目')
    const j = lines.findIndex((l, k) => k >= i && k < i + 5 && /version:\s*link:vendor\/dsh\//.test(l))
    if (j === -1) throw new Error('夹具该依赖未解析为 link:vendor/dsh/')
    lines[j] = (lines[j] ?? '').replace(/version:\s*link:vendor\/dsh\/\S+/, 'version: 1999.0.0')
    writeFileSync(lockPath, lines.join('\n'))
  } },

  // ── Domain E ──
  { id: 'content-shape-seed-return', gate: 'content-shape', mutate: (dir: string) => {
    mkdirSync(join(dir, 'packages', 'deep-research-pack', 'workspace'), { recursive: true })
    writeFileSync(join(dir, 'packages', 'deep-research-pack', 'workspace', 'seed.json'), '{}\n')
  } },
  { id: 'content-shape-manual-over-budget', gate: 'content-shape', mutate: (dir: string) => {
    appendFileSync(join(dir, 'packages', 'deep-research-pack', 'content', 'manual.md'), `\n${'x'.repeat(20_000)}\n`)
  } },
  { id: 'dev-runtime-clean-stray', gate: 'dev-runtime-clean', mutate: (dir: string) => {
    mkdirSync(join(dir, 'tools', 'harness-home', 'drt_probe'), { recursive: true })
    writeFileSync(join(dir, 'tools', 'harness-home', 'drt_probe', 'final.md'), '# probe\n')
  } },
  { id: 'dev-runtime-clean-corpus-shrunk', gate: 'dev-runtime-clean', mutate: (dir: string) => {
    const cleanDir = join(dir, 'tools', 'clean')
    for (const ent of readdirSync(cleanDir, { withFileTypes: true })) {
      rmSync(join(cleanDir, ent.name), { recursive: true, force: true })
    }
  } },
  { id: 'overlay-fresh-corpus-empty', gate: 'overlay-fresh', mutate: (dir: string) => {
    writeFileSync(join(dir, 'tools', 'record', 'research.overlay.yml'), '')
  } },
  { id: 'overlay-fresh-stale-byte', gate: 'overlay-fresh', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'record', 'research.overlay.yml')
    writeFileSync(p, readFileSync(p, 'utf8').replace('default: lead', 'default: probe'))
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
    if (!/\|\s*版本\s*\|\s*\S+\s*\|/.test(t)) throw new Error('夹具手册无版本行')
    writeFileSync(p, t.replace(/(\|\s*版本\s*\|\s*)\S+(\s*\|)/, (_m, a, b) => `${a}9.9.9${b}`))
  } },
  { id: 'dist-manual-fresh-body', gate: 'dist-manual-version', mutate: (dir: string) => {
    writeFileSync(join(dir, '_dist', '安装手册.md'), `${readFileSync(join(dir, '_dist', '安装手册.md'), 'utf8')}\n<!-- drift -->\n`)
  } },
  { id: 'dist-manual-marker-missing', gate: 'dist-manual-version', expect: '缺正文锚点', mutate: (dir: string) => {
    for (const p of [join(dir, 'tools', 'release', 'product-manual.md'), join(dir, '_dist', '安装手册.md')]) {
      const text = readFileSync(p, 'utf8')
      if (!text.includes('## 一、')) throw new Error('夹具缺正文锚点')
      writeFileSync(p, text.replaceAll('## 一、', '## 1. 这是什么'))
    }
  } },
  { id: 'dist-manual-source-missing', gate: 'dist-manual-version', expect: 'product-manual.md 缺席', mutate: (dir: string) => {
    rmSync(join(dir, 'tools', 'release', 'product-manual.md'))
  } },

  // ── Domain F ──
  { id: 'secrets-untracked-claude-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    mkdirSync(join(dir, '.claude'), { recursive: true })
    writeFileSync(join(dir, '.claude', 'hooks.json'), '{}\n')
    writeFileSync(join(dir, 'CLAUDE.md'), '# stray\n')
  } },
  { id: 'secrets-untracked-log-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    appendFileSync(join(dir, '.gitignore'), '\n!probe-leak.log\n')
    writeFileSync(join(dir, 'probe-leak.log'), 'probe\n')
  } },
  { id: 'secrets-untracked-tmp-dir-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    mkdirSync(join(dir, 'tests', '.tmp-probe'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!tests/.tmp-probe/\n!tests/.tmp-probe/probe.txt\n')
    writeFileSync(join(dir, 'tests', '.tmp-probe', 'probe.txt'), 'probe\n')
  } },
  { id: 'secrets-untracked-underscore-tmp-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    mkdirSync(join(dir, 'tests', '_tmp'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!tests/_tmp/\n!tests/_tmp/probe.txt\n')
    writeFileSync(join(dir, 'tests', '_tmp', 'probe.txt'), 'probe\n')
  } },
  { id: 'secrets-untracked-pack-lib-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    mkdirSync(join(dir, 'packages', 'deep-research-pack', 'lib'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!packages/deep-research-pack/lib/\n!packages/deep-research-pack/lib/probe.js\n')
    writeFileSync(join(dir, 'packages', 'deep-research-pack', 'lib', 'probe.js'), 'module.exports = {}\n')
  } },
  { id: 'secrets-untracked-editor-state-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    mkdirSync(join(dir, '.cursor'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!.cursor/\n!.cursor/probe\n')
    writeFileSync(join(dir, '.cursor', 'probe'), 'probe\n')
  } },
  { id: 'secrets-untracked-workspace-leak', gate: 'secrets-untracked', mutate: (dir: string) => {
    mkdirSync(join(dir, 'research-workspace', 'drafts'), { recursive: true })
    appendFileSync(join(dir, '.gitignore'), '\n!research-workspace/\n!research-workspace/drafts/probe.md\n')
    writeFileSync(join(dir, 'research-workspace', 'drafts', 'probe.md'), 'probe\n')
  } },
  { id: 'root-layout-unregistered-root-dir', gate: 'root-layout', mutate: (dir: string) => {
    mkdirSync(join(dir, 'zz-root-probe'), { recursive: true })
    writeFileSync(join(dir, 'zz-root-probe', 'notes.md'), '# probe\n')
  } },
  { id: 'root-layout-unregistered-root-file', gate: 'root-layout', mutate: (dir: string) => {
    writeFileSync(join(dir, 'PROBE-ROOT-NOTES.md'), '# probe\n')
  } },
  { id: 'root-layout-untracked-root-dir', gate: 'root-layout', mutate: (dir: string) => {
    mkdirSync(join(dir, 'zz-root-untracked-scratch'), { recursive: true })
  } },
  { id: 'root-layout-note-unrelated', gate: 'root-layout', mutate: (dir: string) => {
    const noteRel = 'notes/implemented/process/2026-12-09-probe-root-layout.md'
    writeFileSync(join(dir, noteRel), '# Agent Note: probe\n\nStatus: implemented\n\n## Problem\n\nprobe\n')
    const registryPath = join(dir, 'checks', 'root-layout.json')
    const registry = readJsonObject(registryPath)
    const target = jsonArrayOf(registry, 'entries').find(entry => isJsonObject(entry) && entry.path === 'docs')
    if (!isJsonObject(target)) throw new Error('root-layout.json 缺 docs 条目')
    target.note = noteRel
    writeJsonObject(registryPath, registry)
  } },
  { id: 'root-layout-ghost-entry', gate: 'root-layout', mutate: (dir: string) => {
    const noteRel = 'notes/implemented/process/2026-12-09-probe-root-ghost.md'
    writeFileSync(join(dir, noteRel), '# Agent Note: probe\n\nStatus: implemented\n\n## Problem\n\n`zz-ghost/`\n')
    const registryPath = join(dir, 'checks', 'root-layout.json')
    const registry = readJsonObject(registryPath)
    jsonArrayOf(registry, 'entries').push({ path: 'zz-ghost', kind: 'dir', role: 'probe', note: noteRel })
    writeJsonObject(registryPath, registry)
  } },
  { id: 'root-layout-kind-mismatch', gate: 'root-layout', mutate: (dir: string) => {
    const registryPath = join(dir, 'checks', 'root-layout.json')
    const registry = readJsonObject(registryPath)
    const target = jsonArrayOf(registry, 'entries').find(entry => isJsonObject(entry) && entry.path === 'docs')
    if (!isJsonObject(target)) throw new Error('root-layout.json 缺 docs 条目')
    target.kind = 'file'
    writeJsonObject(registryPath, registry)
  } },
  { id: 'dev-parity-driver-profile', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'run-driver.ts')
    const text = readFileSync(p, 'utf8')
    if (!text.includes("|| 'deep-research'")) throw new Error('夹具 run-driver 默认 profile 不是 deep-research')
    writeFileSync(p, text.replace("|| 'deep-research'", "|| 'research'"))
  } },
  { id: 'dev-parity-body-profile', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const before = 'PROFILE="${DSH_RUN_PROFILE:-deep-research}"'
    const text = readFileSync(p, 'utf8')
    if (!text.includes(before)) throw new Error('夹具 body 缺默认 profile')
    writeFileSync(p, text.replace(before, 'PROFILE="${DSH_RUN_PROFILE:-research}"'))
  } },
  { id: 'dev-parity-body-runtime-version', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const before = /^RUNTIME_VER=.*$/m
    const text = readFileSync(p, 'utf8')
    if (!before.test(text)) throw new Error('夹具 body 缺 runtime 版本派生')
    writeFileSync(p, text.replace(before, 'RUNTIME_VER="0.0.0"'))
  } },
  { id: 'dev-parity-body-deleted-version-field', gate: 'dev-parity',
    mutate: appendTo(join('tools', 'channel', 'boot-run-body.sh'),
      '\nLAYER_VER="$(node -p \'require(process.env.PACKDIR + "/package.json").dsh.compatibility.dshReleases[0]\')"\n') },
  { id: 'dev-parity-body-overlay-path', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const before = 'DEV_OVERLAY="$STATE_DIR/dev-overlay.yml"'
    const text = readFileSync(p, 'utf8')
    if (!text.includes(before)) throw new Error('夹具 body 缺 dev overlay 路径')
    writeFileSync(p, text.replace(before, 'DEV_OVERLAY="$PROFDIR/cordis.patch.yml"'))
  } },
  { id: 'dev-parity-body-patch-args', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run-body.sh')
    const before = 'PATCH_ARGS=(--patch "$DEV_OVERLAY")'
    const text = readFileSync(p, 'utf8')
    if (!text.includes(before)) throw new Error('夹具 body 缺 --patch 委托')
    writeFileSync(p, text.replace(before, 'PATCH_ARGS=()'))
  } },
  { id: 'dev-parity-body-profile-write', gate: 'dev-parity',
    mutate: appendTo(join('tools', 'channel', 'boot-run-body.sh'),
      '\ncat >> "$PROFDIR/cordis.patch.yml" <<\'YAML\'\n- id: dev-only\nYAML\n') },
  { id: 'dev-parity-wrapper-bypass-owner', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'boot-run.sh')
    const before = 'exec node "$SCRIPT_DIR/start-channel.ts" "$@"'
    const text = readFileSync(p, 'utf8')
    if (!text.includes(before)) throw new Error('夹具 wrapper 缺 exec owner')
    writeFileSync(p, text.replace(before, '# bypassed\nsource "$SCRIPT_DIR/boot-run-body.sh"\nrunBootBody "$@"'))
  } },
  { id: 'dev-parity-owner-body-missing', gate: 'dev-parity', mutate: (dir: string) => {
    const p = join(dir, 'tools', 'channel', 'start-channel.ts')
    const text = readFileSync(p, 'utf8')
    if (!text.includes('boot-run-body.sh')) throw new Error('夹具 owner 缺 body 委托')
    writeFileSync(p, text.replaceAll('boot-run-body.sh', 'boot-run-missing.sh'))
  } },
  { id: 'host-paths-home-leak', gate: 'host-paths', mutate: (dir: string) => {
    const hostPath = ['', 'Users', 'probe', 'private'].join('/')
    writeFileSync(join(dir, 'docs', 'probe-host-path.md'), `# probe\n\n本机路径：${hostPath}\n`)
  } },
  { id: 'backlog-issue-no-frontmatter', gate: 'backlog-liveness', mutate: backlogIssue(() => '# Probe\n> 状态：推敲中｜可关闭：否\n') },
  { id: 'backlog-issue-closeable', gate: 'backlog-liveness', mutate: backlogIssue(text => text.replace('可关闭：否', '可关闭：是')) },
  { id: 'backlog-issue-orphan', gate: 'backlog-liveness', mutate: backlogIssue(text => text, false) },
  { id: 'backlog-bug-severity', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/bugs/BUG-999-probe.md', '---\nstatus: 排查中\nseverity: P3\nopened: 2099-01-01\n---\n\n# Probe\n> 严重级别：P3｜发现：2099-01-01｜状态：排查中\n')
  } },
  { id: 'backlog-issue-graduation-open', gate: 'backlog-liveness', mutate: backlogIssue(text => text.replace('结论倾向：未定', '结论倾向：尽快给个说法')) },
  { id: 'backlog-issue-mirror-drift', gate: 'backlog-liveness', mutate: backlogIssue(text => text.replace('> 状态：推敲中｜', '> 状态：等人拍板｜')) },
  { id: 'backlog-bug-enum-invalid', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/bugs/BUG-998-probe.md', '---\nstatus: 修复中\nseverity: P1\nopened: 2099-01-01\n---\n\n# Probe\n> 严重级别：P1｜发现：2099-01-01｜状态：修复中\n')
  } },
  { id: 'backlog-liveness-hard-cap', gate: 'backlog-liveness', mutate: (dir: string) => {
    const p = join(dir, 'checks', 'lib', 'repo', 'backlog-archive-ledger.ts')
    const text = readFileSync(p, 'utf8')
    const patched = text.replace('totalArchivedFiles: 260', 'totalArchivedFiles: 1').replace('fixedBugs: 120', 'fixedBugs: 1')
    if (patched === text) throw new Error('backlog-liveness-hard-cap: 未命中容量常量')
    writeFileSync(p, patched)
  } },
  { id: 'backlog-active-index-ghost', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/_archived/settled_issues/2099-01-01-probe.md', '---\nstatus: 已结\nopened: 2099-01-01\n---\n\n# Probe\n> 状态：已结 ｜ 可关闭：是\n', true)
    const p = join(dir, '_backlog', 'issues', 'README.md')
    writeFileSync(p, readFileSync(p, 'utf8').replace(/^## 活跃清单\n/m, '## 活跃清单\n\n| [幽灵](../_archived/settled_issues/2099-01-01-probe.md) | 已归档 |\n'))
  } },
  { id: 'backlog-archived-closeable-no', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/_archived/settled_issues/2099-01-01-probe.md', '---\nstatus: 已结\nopened: 2099-01-01\n---\n\n# Probe\n> 状态：已结 ｜ 可关闭：否\n', true)
  } },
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
  { id: 'backlog-bug-mirror-drift', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/bugs/BUG-997-probe.md', '---\nstatus: 排查中\nseverity: P1\nopened: 2099-01-01\n---\n\n# Probe\n> 严重级别：P1｜发现：2099-01-01｜状态：修复就绪\n')
  } },
  { id: 'backlog-research-status', gate: 'backlog-liveness', mutate: researchThread('---\ntopic: Probe\nintent: "Evidence"\nstatus: 活跃\n---\n\n# Probe\n') },
  { id: 'backlog-research-flat', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/research/2099-01-01-flat.md', RESEARCH_TEXT, true)
  } },
  { id: 'backlog-research-thread-no-banner', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/research/topic/2099-01-01-evidence.md', RESEARCH_TEXT, false)
    appendFileSync(join(dir, '_backlog/research/README.md'), '\ntopic/\n')
  } },
  { id: 'backlog-research-thread-unindexed', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT, { index: '' }) },
  { id: 'backlog-issue-ready-no-acceptance', gate: 'backlog-liveness',
    mutate: backlogReadyIssue(text => text.replace('## 验收标准\n1. Probe.\n', '')) },
  { id: 'backlog-bug-ready-no-criteria', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/bugs/BUG-996-ready.md', READY_BUG_TEXT.replace('## 修复判据\n1. Probe.\n', ''))
  } },
  { id: 'backlog-bug-ready-no-repro', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/bugs/BUG-994-ready.md', READY_BUG_TEXT.replace('node --test tests/probe.test.mjs', '# 读码结论：见源码分支'))
  } },
  { id: 'backlog-bug-fix-no-evidence', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/bugs/BUG-995-fix.md', FIXED_BUG_NO_EVIDENCE)
  } },
  { id: 'backlog-research-material-unindexed', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: RESEARCH_BANNER.replace('| [2099-01-01-evidence.md](2099-01-01-evidence.md) | probe |\n', '| [other.md](other.md) |\n') }) },
  { id: 'backlog-research-banner-fields', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: RESEARCH_BANNER.replace('> 产出的卡：—\n', '') }) },
  { id: 'backlog-research-topic-no-status', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: '# Probe\n> 状态：调研中\n> 问题：Why?\n> 消费者：none\n> 产出的卡：—\n\n## 材料\n| [2099-01-01-evidence.md](2099-01-01-evidence.md) | probe |\n' }) },
  { id: 'backlog-research-topic-qualified-no-conclusion', gate: 'backlog-liveness', mutate: researchThread(RESEARCH_TEXT,
    { banner: RESEARCH_BANNER.replace('status: 调研中', 'status: 已定性').replace('状态：调研中', '状态：已定性') }) },
  { id: 'backlog-research-archived-flat', gate: 'backlog-liveness', mutate: (dir: string) => {
    fixtureFile(dir, '_backlog/_archived/research/2099-01-01-flat.md', '# Frozen\n', true)
  } },
  { id: 'backlog-method-no-trigger', gate: 'backlog-liveness', mutate: (dir: string) => {
    const path = join(dir, '_backlog/methods/issue-to-note.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace(/^whenToUse:.*\n/m, ''))
  } },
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
  { id: 'port-exclusive-double-claim', gate: 'port-exclusive', mutate: (dir: string) => {
    const src = readFileSync(join(dir, 'checks', 'smoke', 'l4-lite.e2e.ts'), 'utf8')
    const m = /'port',\s*'(\d{4,5})'/.exec(src)
    if (!m) throw new Error('夹具 l4-lite.e2e 的端口声明形态变了')
    appendFileSync(join(dir, 'checks', 'lib', 'roles.ts'), `\nconst PORT = ${m[1]};\n`)
  } },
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
  { id: 'call-surface-heredoc', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', "\n```sh\nbash -s <<'EOF'\nnode ./checks/__missing-probe.mjs\nEOF\n```\n") },
  { id: 'call-surface-indented-command', gate: 'call-surface',
    mutate: appendTo('docs/guides/run-ops.md', '\n\n    缩进块说明文字不参与判据。\n\n    node ./checks/__missing-probe.mjs\n') },
  { id: 'call-surface-ci-folded-run', gate: 'call-surface', mutate: (dir: string) => {
    appendFileSync(join(dir, '.github', 'workflows', 'ci.yml'),
      '\n  folded-probe:\n    runs-on: ubuntu-latest\n    steps:\n      - run: >-\n          node checks/__missing-probe.mjs\n')
  } },
  { id: 'no-wide-suppress-lint', gate: 'no-wide-suppress', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'src', 'index.ts')
    writeFileSync(p, readFileSync(p, 'utf8') + '\n/' + '* oxlint-disable *' + '/\n')
  } },
  { id: 'no-wide-suppress-ts', gate: 'no-wide-suppress', mutate: (dir: string) => {
    const p = join(dir, 'packages', 'deep-research-pack', 'src', 'index.ts')
    writeFileSync(p, '// @ts-' + 'nocheck\n' + readFileSync(p, 'utf8'))
  } },
]

export const NO_CASE_GATES = [
  { gate: 'vendor-pin', reason: '断言对象 = submodule 钉身份（副本不含 submodule 内容，基线即红）' },
  { gate: 'vendor-clean', reason: '断言对象 = submodule 的 git status（副本无此仓库）' },
  { gate: 'staged-change-pairing', reason: '断言对象 = git 暂存区；gates.e2e 的注入副本不建立暂存索引，副本基线无对象' },
  { gate: 'hooks-active', reason: '断言对象 = 本机 git config core.hooksPath（副本 git init 后本就未设）' },
  { gate: 'dist-tarball', reason: '断言对象 = gitignored _dist 制品与 build-manifest；gates.e2e 副本不含 tarball，注入会落缺席 note 分支' },
]

export const CONTROLS = [
  { id: 'md-links-redirected', gate: 'md-links', mutate: (dir: string) => {
    const from = 'tests/run/__redirect-probe.spec.mjs'
    const to = 'tests/run/gates/__redirect-probe.spec.mjs'
    mkdirSync(dirname(join(dir, to)), { recursive: true })
    writeFileSync(join(dir, from), '// md-links redirect probe\n')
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
  { id: 'client-keys-ignore-node-modules-and-directory-symlink', gate: 'client-keys', mutate: addIgnoredClientPaths() },
  { id: 'note-tree-dot-store', gate: 'note-integrity', mutate: dotStoreIgnored },
  { id: 'md-links-archived-exempt', gate: 'md-links', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'archived'), '\n[archived broken ref](../__nonexistent_archived_target.md)\n')
  } },
  { id: 'md-anchors-archived-exempt', gate: 'md-anchors', mutate: (dir: string) => {
    appendFileSync(firstNoteOfLifecycle(dir, 'archived'), '\n[archived broken anchor](../AGENTS.md#__nonexistent_archived_anchor_xyz)\n')
  } },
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
