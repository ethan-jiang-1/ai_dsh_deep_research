// path-hygiene 纯函数回归 — run bundle 移交前的本机 home 路径检测。
// 反证：删 `/home/` 分支或把行号/上下文判断改坏 → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { canonicalPathBestEffort, findHomePaths, portableBundlePath, scanHomePaths } from '../../../checks/lib/shared/path-hygiene.ts'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BUNDLE = join('/ws', 'research-workspace', 'drt_x')

interface HomePathFinding {
  readonly path: string
  readonly line: number
  readonly text: string
}

test('findHomePaths：Unix / macOS / Windows home 前缀都命中，并给行号', () => {
  const text = [
    '相对路径 evidence/a.md 不命中',
    '抓取于 /Users/alice/tmp/page.html',
    '本地文件 /home/bob/data.csv',
    String.raw`Windows C:\Users\carol\file.txt`,
    'URL https://example.com/Users/not-a-path 不命中',
  ].join('\n')
  const findings = findHomePaths(text)
  assert.deepEqual(findings.map(f => f.line), [2, 3, 4])
  assert.ok(findings[0] !== undefined && findings[2] !== undefined)
  assert.ok(findings[0].text.includes('/Users/alice'))
  assert.ok(findings[2].text.includes(String.raw`C:\Users\carol`))
})

test('scanHomePaths：逐文件带路径汇总；相对路径与普通 URL 零 finding', () => {
  const findings = scanHomePaths([
    { path: 'final/v1.md', text: '[来源: evidence/a.md]\n' },
    { path: 'provenance/x.json', text: '{"path":"/Users/dan/raw.html"}' },
    { path: 'final/readable-v1.md', text: '见 https://example.com/home/page 与 ./relative' },
  ]) as HomePathFinding[]
  assert.equal(findings.length, 1)
  const hit0 = findings[0]
  assert.ok(hit0 !== undefined)
  assert.equal(hit0.path, 'provenance/x.json')
  assert.equal(hit0.line, 1)
})

test('交付门覆盖面：递归扫描全部文本件（含 leads/journal 分片），不再靠固定文件名表', () => {
  const base = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'checks')
  const src = [readFileSync(join(base, 'run-gates', 'path-hygiene.ts'), 'utf8'), readFileSync(join(base, 'lib', 'shared', 'path-hygiene.ts'), 'utf8')].join('\n')
  for (const token of ['walk(root)', 'PATH_HYGIENE_TEXT_EXT', 'collectPathHygieneFiles', 'readdirSync(dir, { withFileTypes: true })']) {
    assert.ok(src.includes(token), `path-hygiene 递归扫描入口缺 ${token}`)
  }
})

test('portableBundlePath：bundle 内绝对路径 → drt_<slug>/ 相对标签（回执/门禁的可移植形态）', () => {
  assert.equal(portableBundlePath(join(BUNDLE, 'final', 'v1.md'), BUNDLE), 'drt_x/final/v1.md')
  assert.equal(portableBundlePath(join(BUNDLE, 'final', 'readable-v1.md'), BUNDLE), 'drt_x/final/readable-v1.md')
})

test('portableBundlePath：已是 drt_<slug>/ 标签幂等；bundle 内相对路径归一成标签', () => {
  assert.equal(portableBundlePath('drt_x/final/v1.md', BUNDLE), 'drt_x/final/v1.md')
  assert.equal(portableBundlePath('final/v1.md', BUNDLE), 'drt_x/final/v1.md')
})

// 负例留证 2026-11-12：BUG-078——修复前相对路径原样返回，`../` 逃逸被门②当可移植 PASS。
// 还原法 = 相对分支直接 `return raw.replace(/\\/g,'/')`，不做 resolve/包含性检查。
test('BUG-078 portableBundlePath：相对 `..` 一律 null（含绕回本 bundle 的形态）', () => {
  assert.equal(portableBundlePath('../drt_x/final/v1.md', BUNDLE), null)
  assert.equal(portableBundlePath('../other/final/v1.md', BUNDLE), null)
  assert.equal(portableBundlePath('a/../../drt_x/final/v1.md', BUNDLE), null)
})

test('portableBundlePath：bundle 外绝对路径 → null（不得把本机路径写进回执）', () => {
  assert.equal(portableBundlePath('/tmp/report.md', BUNDLE), null)
  assert.equal(portableBundlePath(join(BUNDLE, '..', 'drt_y', 'final', 'v1.md'), BUNDLE), null)
  assert.equal(portableBundlePath(join(BUNDLE, '..', 'drt_x-extra', 'final', 'v1.md'), BUNDLE), null)
})

test('portableBundlePath：bundleDir 经 symlink、相对/绝对/未落盘路径均统一归约到 realpath base（不产出两套标签）', () => {
  const base = realpathSync(mkdtempSync(`${tmpdir()}/dsh-link-`))
  const real = `${base}/drt_x`
  mkdirSync(`${real}/final`, { recursive: true })
  writeFileSync(`${real}/final/v1.md`, '# v1\n')
  const link = `${base}/link-x`
  symlinkSync(real, link)
  try {
    assert.equal(portableBundlePath(`${real}/final/v1.md`, link), 'drt_x/final/v1.md')
    assert.equal(portableBundlePath(`${link}/final/v1.md`, link), 'drt_x/final/v1.md')
    assert.equal(portableBundlePath('final/v1.md', link), 'drt_x/final/v1.md')
    assert.equal(portableBundlePath('link-x/final/v1.md', link), 'drt_x/final/v1.md')
    assert.equal(portableBundlePath('drt_x/final/v1.md', link), 'drt_x/final/v1.md')
    assert.equal(portableBundlePath(`${link}/final/uncreated/v2.md`, link), 'drt_x/final/uncreated/v2.md')
    assert.equal(canonicalPathBestEffort(`${link}/final/uncreated/v2.md`), `${real}/final/uncreated/v2.md`)
  } finally {
    rmSync(base, { recursive: true, force: true })
  }
})

// 负例留证 2026-11-28：BUG-483——evidence/*.md `## 原文摘录` 的逐字外部报错栈（/home/mtp/...）被
// path-hygiene 误判为本机宿主泄露；红配方：删去 scanHomePaths 对 evidence 原文摘录块豁免 → 本例红。
test('BUG-483 scanHomePaths：豁免 evidence/*.md `## 原文摘录` 外部引文块，但仍拦截解读节与其它文件的本机路径', () => {
  const quoteTraceback = [
    '---',
    'source_url: https://github.com/Ascend/pytorch/issues/99',
    '---',
    '## 原文摘录',
    '',
    '> OSError: /home/mtp/Ascend/nnal/atb/latest/libtbe_adapter.so: undefined symbol',
    '',
    '## 解读',
    '',
    '正常解读无宿主路径。',
  ].join('\n')
  assert.deepEqual(scanHomePaths([{ path: 'evidence/t4-cann.md', text: quoteTraceback }]), [])

  // 负控1：evidence/*.md 的 ## 解读 节（agent 自写）出现 /Users/... 必须仍红
  const badAnalysis = quoteTraceback.replace('正常解读无宿主路径。', '本地副本见 /Users/alice/tmp/debug.txt')
  const analysisHits = scanHomePaths([{ path: 'evidence/t4-cann.md', text: badAnalysis }]) as HomePathFinding[]
  assert.equal(analysisHits.length, 1)
  const analysisHit0 = analysisHits[0]
  assert.ok(analysisHit0 !== undefined)
  assert.equal(analysisHit0.line, 10)

  // 负控2：final.md 的 blockquote 出现 /home/... 必须仍红（只豁免 evidence/*.md 的原文摘录）
  const finalHits = scanHomePaths([{ path: 'final.md', text: '## 原文摘录\n> /home/alice/secret\n' }]) as HomePathFinding[]
  assert.equal(finalHits.length, 1)
})

test('EXP-054/069 path-hygiene：drt_x/.. 穿越须判 null，且反引号/file:///与赋值里的宿主路径须命中', () => {
  assert.equal(portableBundlePath('drt_x/../../etc/passwd', BUNDLE), null, 'drt_x/ 前缀不得绕过 .. 穿越检查')
  assert.equal(portableBundlePath('drt_x/final/v1.md', BUNDLE), 'drt_x/final/v1.md')

  assert.equal(findHomePaths('see `/Users/alice/secret.txt`').length, 1, '反引号内宿主路径须命中')
  assert.equal(findHomePaths('see file:///Users/alice/secret.txt').length, 1, 'file:/// URI 宿主路径须命中')
  assert.equal(findHomePaths('HOME=/home/alice/work').length, 1, '赋值右侧宿主路径须命中')
})

// 负例留证 2026-12-20：BUG-868——修复前 TEXT_EXT 不含 html，final/report.html 里有 /Users 路径仍报干净；
// 修复后 collectPathHygieneFiles 递归纳入 html（含大写 .MD / JSON），scanHomePaths 照常命中。
test('BUG-868 path-hygiene：HTML / JSON / 大写 .MD 交付物进入文本扫描面', async () => {
  const { collectPathHygieneFiles } = await import('../../../checks/lib/shared/path-hygiene.ts')
  const dir = mkdtempSync(join(tmpdir(), 'path-hygiene-868-'))
  try {
    mkdirSync(join(dir, 'final'), { recursive: true })
    writeFileSync(join(dir, 'final', 'report.html'), '<p> /Users/alice/report</p>\n')
    writeFileSync(join(dir, 'final', 'brief.json'), '{"note":"/Users/alice/brief"}\n')
    writeFileSync(join(dir, 'final', 'NOTES.MD'), 'note /Users/alice/notes\n')
    const files = collectPathHygieneFiles(dir)
    assert.deepEqual(files.sort(), ['final/NOTES.MD', 'final/brief.json', 'final/report.html'])
    const findings = scanHomePaths(files.map(rel => ({ path: rel, text: readFileSync(join(dir, rel), 'utf8') })))
    assert.deepEqual(findings.map(f => f.path).sort(), ['final/NOTES.MD', 'final/brief.json', 'final/report.html'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-21：BUG-893——HOME_PATH 不认 JSON 转义后的 Windows 路径（\\ 双反斜杠）与 < / [ 边界。
test('BUG-893 findHomePaths：JSON 转义 Windows 路径与 < / [ 边界都命中', () => {
  assert.equal(findHomePaths('{"path":"C:\\\\Users\\\\alice\\\\file.txt"}').length, 1, 'JSON 转义形态')
  assert.equal(findHomePaths('<path>C:\\Users\\alice\\file.txt</path>').length, 1, '< 边界')
  assert.equal(findHomePaths('[C:\\Users\\alice\\file.txt]').length, 1, '[ 边界')
  assert.equal(findHomePaths('"C:/Users/alice/file.txt"').length, 1, '正斜杠形态')
})

// 负例留证 2026-12-21：BUG-894——bundle 目录自身是 symlink（drt_x -> data-v2）时 portableBundlePath
// 用 realpath basename（data-v2）当标签，finalPathOf 拒收 → 交付门永远过不了。
test('BUG-894 symlink bundle：标签取词法 drt_x 名，不取 realpath basename', () => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-894-')))
  try {
    mkdirSync(join(base, 'data-v2', 'final'), { recursive: true })
    writeFileSync(join(base, 'data-v2', 'final', 'v1.md'), '# v1\n')
    symlinkSync(join(base, 'data-v2'), join(base, 'drt_x'))
    const link = join(base, 'drt_x')
    const real = join(base, 'data-v2')
    assert.equal(portableBundlePath(join(real, 'final', 'v1.md'), link), 'drt_x/final/v1.md')
    assert.equal(portableBundlePath(join(link, 'final', 'v1.md'), link), 'drt_x/final/v1.md')
  } finally { rmSync(base, { recursive: true, force: true }) }
})

// 负例留证 2026-12-21：BUG-941——stripEvidenceVerbatimQuotes 未掩码：原文摘录内围栏的 `## 其他`
// 让豁免提前结束，其后真实摘录里的 /home/... 被误报。红配方：scan 改回 raw.split('\n') 直扫。
test('BUG-941 path-hygiene：原文摘录内围栏的 ## 其他 不得提前结束引文豁免', () => {
  const text = [
    '## 原文摘录',
    '',
    '```md',
    '## 其他',
    '示例',
    '```',
    '',
    '> OSError: /home/mtp/lib/libtbe_adapter.so: undefined symbol',
    '',
    '## 解读',
    '',
    '正常解读。',
  ].join('\n')
  assert.deepEqual(scanHomePaths([{ path: 'evidence/t4-cann.md', text }]), [])

  // 负控：围栏外的解读节路径仍红
  const bad = text.replace('正常解读。', '本地副本 /Users/alice/tmp/debug.txt')
  assert.equal(scanHomePaths([{ path: 'evidence/t4-cann.md', text: bad }]).length, 1)
})

// 负例留证 2026-12-22：BUG-1063 — HOME_PATH 覆正斜杠 C:/Users/，portableBundlePath 拒绝 Windows 盘符绝对路径。
test('BUG-1063 path-hygiene：拦截正斜杠 C:/Users/ 与 file:///C:/Users/，portableBundlePath 拒盘符路径', () => {
  assert.equal(findHomePaths('path C:/Users/alice/doc.md').length, 1)
  assert.equal(findHomePaths('see file:///C:/Users/alice/doc.md').length, 1)
  assert.equal(portableBundlePath('C:\\Users\\alice\\x.md', '/ws/drt_x'), null)
  assert.equal(portableBundlePath('C:/Users/alice/x.md', '/ws/drt_x'), null)
})

// 负例留证 2026-12-23：BUG-1118 — HOME_PATH 大小写无关与 file://localhost/；secret-scan 校验 final/ symlink；path-hygiene 空语料非 0。
test('BUG-1118 path-hygiene & secret-scan：/users/ 与 file://localhost/ 命中，空目录 path-hygiene exit!=0', async () => {
  const { execFileSync } = await import('node:child_process')
  assert.equal(findHomePaths('see /users/alice/doc.md').length, 1, 'BUG-1118：小写 /users/ 必须命中')
  assert.equal(findHomePaths('see file://localhost/Users/alice/doc.md').length, 1, 'BUG-1118：file://localhost/Users/ 必须命中')
  const emptyDir = mkdtempSync(join(tmpdir(), 'ph-empty-1118-'))
  try {
    let status = 0
    try {
      execFileSync(process.execPath, ['checks/run-gates/path-hygiene.ts', emptyDir], { stdio: 'pipe' })
    } catch (e) {
      status = (e as { status?: number }).status ?? 1
    }
    assert.notEqual(status, 0, 'BUG-1118：空目录 path-hygiene 必须非 0（空语料 ≠ 通过）')
  } finally { rmSync(emptyDir, { recursive: true, force: true }) }
})
