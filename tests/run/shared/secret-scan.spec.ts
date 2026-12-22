// secret-scan 纯函数回归 — 交付物里的高置信凭据形态（不拿泛化 token= 误伤安全题材）。
// 负例留证 2026-10-27：删掉 PATTERNS 里的 private-key / aws-access-key 分支 → 对应正例红；
//   把报告结构改成回显命中原文 → 「不回显秘密」测红。
import { onTestFinished, test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { collectSecretScanFiles, evaluateSecretScan, findSecrets, scanSecrets } from '../../../checks/lib/shared/secret-scan.ts'

test('findSecrets：sk-/ghp_/AKIA/PRIVATE KEY/Bearer 命中，prose 与短串不命中', () => {
  const text = [
    '普通文本：token 只是词，不是值。',
    'key = ' + 'sk-' + 'abcdefghijklmnopqrstuvwx123456',
    'github ' + 'ghp_' + 'abcdefghijklmnopqrstuvwxyz0123456789',
    'AWS ' + 'AKIA' + 'IOSFODNN7EXAMPLE',
    '-----BEGIN ' + 'OPENSSH PRIVATE KEY-----',
    'Google AIza' + 'A'.repeat(35),
    'Slack ' + 'xoxb-' + '123456789012-abcdefghijklmnop',
    'Authorization: Bearer ' + 'eyJhbGciOiJIUzI1NiJ9' + '.payload.sig',
    '短串 sk-short / AIza-short / xoxo 不算',
  ].join('\n')
  const found = findSecrets(text)
  assert.deepEqual(found.map(f => f.kind).sort(), ['aws-access-key', 'bearer-token', 'github-token', 'google-api-key', 'private-key', 'provider-key', 'slack-token'].sort())
  assert.deepEqual(found.map(f => f.line), [2, 3, 4, 5, 6, 7, 8])
})

test('findSecrets：报告只有 kind/line，不回显命中原文', () => {
  const found = findSecrets('x ' + 'sk-' + 'abcdefghijklmnopqrstuvwx123456' + ' y')
  assert.equal(found.length, 1)
  const firstSecret = found[0]
  assert.ok(firstSecret !== undefined)
  assert.deepEqual(Object.keys(firstSecret).sort(), ['kind', 'line'])
  assert.equal(JSON.stringify(found).includes('abcdefghijklmnopqrstuvwx'), false)
})

test('scanSecrets：逐文件汇总，干净文件零 finding', () => {
  const found = scanSecrets([
    { path: 'final/v1.md', text: 'see [来源: evidence/a.md]\n' },
    { path: 'audit.md', text: 'AKIA' + 'IOSFODNN7EXAMPLE\n' },
  ])
  assert.equal(found.length, 1)
  const first = found[0]
  assert.ok(first !== undefined)
  assert.equal(first.path, 'audit.md')
  assert.equal(first.kind, 'aws-access-key')
})

test('evaluateSecretScan（下沉自 secret-scan.e2e）：默认只扫交付物、--all 扫证据不回显、--allow-legacy 豁免、缺目录 exit 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'secret-scan-scope-'))
  onTestFinished(() =>{  rmSync(dir, { recursive: true, force: true }) })
  const bundle = join(dir, 'drt_x')
  mkdirSync(join(bundle, 'final'), { recursive: true })
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  const KEY = 'AKIA' + 'IOSFODNN7EXAMPLE'
  writeFileSync(join(bundle, 'final', 'v1.md'), '# v1\nclean\n')
  writeFileSync(join(bundle, 'evidence', 'leak.md'), `# E\n${KEY}\n`)

  assert.deepEqual(collectSecretScanFiles(bundle, { all: false }), ['final/v1.md'])
  assert.deepEqual(collectSecretScanFiles(bundle, { all: true }), ['final/v1.md', 'evidence/leak.md'])

  const delivered = evaluateSecretScan(bundle, { all: false, allowLegacy: false })
  assert.equal(delivered.exitCode, 0, '默认只扫交付物：evidence 命中不红')

  const all = evaluateSecretScan(bundle, { all: true, allowLegacy: false })
  assert.equal(all.exitCode, 1, '--all 扫证据：命中红')
  assert.equal(all.lines.join('\n').includes(KEY), false, '扫描输出不回显命中原文')
  assert.equal(all.summary.includes(KEY), false)

  const legacy = evaluateSecretScan(bundle, { all: true, allowLegacy: true })
  assert.equal(legacy.exitCode, 0, '--allow-legacy 只报告不判红')
  assert.equal(legacy.findings.length, 1)

  const missing = evaluateSecretScan(join(dir, 'nonexistent'))
  assert.equal(missing.exitCode, 2, 'bundle 不存在 exit 2')
})

test('EXP-064 secret-scan：覆盖 sk-proj/sk-ant 带连字符密钥，且 evidence 子目录不引发 EISDIR', () => {
  assert.equal(findSecrets('OPENAI=sk-proj-abcdefghijklmnopqrstuvwxyz123456').length, 1)
  assert.equal(findSecrets('ANTHROPIC=sk-ant-api03-abcdefghijklmnopqrstuvwx').length, 1)

  const dir = mkdtempSync(join(tmpdir(), 'secret-subdir-'))
  try {
    mkdirSync(join(dir, 'final'), { recursive: true })
    mkdirSync(join(dir, 'evidence', 'sub'), { recursive: true })
    writeFileSync(join(dir, 'final', 'v1.md'), '# ok\n')
    writeFileSync(join(dir, 'evidence', 'e1.md'), '# e1\n')
    const res = evaluateSecretScan(dir, { all: true })
    assert.equal(res.exitCode, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-868——修复前 collectSecretScanFiles 对 final/ 只收 endsWith('.md')：
// final/report.html、final/brief.json、final/NOTES.MD 都是 0 个文件、scan 全干净；修复后递归纳入。
test('BUG-868 secret-scan：final/ 的 html / brief.json / 大写 .MD 全部进交付物扫描面', () => {
  const dir = mkdtempSync(join(tmpdir(), 'secret-scan-868-'))
  try {
    mkdirSync(join(dir, 'final'), { recursive: true })
    const KEY = 'AKIA' + 'IOSFODNN7EXAMPLE'
    writeFileSync(join(dir, 'final', 'report.html'), `<h1>${KEY}</h1>\n`)
    writeFileSync(join(dir, 'final', 'brief-expanded.json'), JSON.stringify({ leak: KEY }) + '\n')
    writeFileSync(join(dir, 'final', 'NOTES.MD'), `notes ${KEY}\n`)
    const files = collectSecretScanFiles(dir, { all: false })
    assert.deepEqual(files.sort(), ['final/NOTES.MD', 'final/brief-expanded.json', 'final/report.html'])
    const r = evaluateSecretScan(dir, { all: false, allowLegacy: false })
    assert.equal(r.exitCode, 1, '三份正式交付物里的凭据都必须被扫到')
    assert.equal(r.fileCount, 3)
    assert.equal(r.findings.length, 3, '三文件各一处 AKIA 命中')
    assert.equal(r.lines.join('\n').includes(KEY), false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-21：BUG-895——--all 只枚举 PROCESS_FILES + evidence/provenance，review/*.json 不进扫描面；
// 且 0 文件仍 exit 0「干净」（防空语料纪律）。
test('BUG-895 secret-scan --all：枚举 review/*.json，0 文件不再报干净', () => {
  const dir = mkdtempSync(join(tmpdir(), 'secret-scan-895-'))
  try {
    const bundle = join(dir, 'drt_x')
    mkdirSync(join(bundle, 'review'), { recursive: true })
    const KEY = 'AKIA' + 'IOSFODNN7EXAMPLE'
    writeFileSync(join(bundle, 'review', 'claims.json'), `{"leak":"${KEY}"}`)
    writeFileSync(join(bundle, 'review', 'readiness.json'), '{"x":1}')
    writeFileSync(join(bundle, 'review', 'verdicts-r1.json'), '{"x":1}')
    assert.ok(collectSecretScanFiles(bundle, { all: true }).includes('review/claims.json'), 'review json 必须进 --all 面')
    const r = evaluateSecretScan(bundle, { all: true })
    assert.equal(r.exitCode, 1, 'review 里的凭据必须被扫到')
    assert.ok(r.findings.some(f => f.path === 'review/claims.json'))
    const empty = join(dir, 'empty')
    mkdirSync(empty, { recursive: true })
    assert.equal(evaluateSecretScan(empty, { all: true }).exitCode, 1, '0 文件 = 扫描面为空，不得 exit 0 说干净')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-22：BUG-1005 — 白名单交付/过程文件穿透 symlink，且 bearer-token 大小写敏感。
test('BUG-1005 secret-scan：白名单文件拒绝 symlink 读取，且 bearer-token 大小写不敏感', () => {
  const dir = mkdtempSync(join(tmpdir(), 'secret-scan-1005-'))
  try {
    const outside = join(dir, 'outside.txt')
    writeFileSync(outside, 'sk-' + '123456789012345678901234567890')
    const bundle = join(dir, 'drt_demo')
    mkdirSync(bundle, { recursive: true })
    symlinkSync(outside, join(bundle, 'final.md'))
    assert.equal(collectSecretScanFiles(bundle).includes('final.md'), false, 'symlinked final.md 不得进扫描面')
    rmSync(join(bundle, 'final.md'))
    writeFileSync(join(bundle, 'final.md'), 'Authorization: bearer ' + 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9abc')
    const lowerHit = evaluateSecretScan(bundle)
    assert.equal(lowerHit.exitCode, 1, '小写 bearer token 必须被检出')
    assert.ok(lowerHit.findings.some(f => f.kind === 'bearer-token'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
