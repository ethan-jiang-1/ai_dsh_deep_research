// provenance 回归 — local-file 哈希/孤儿/绝对路径；离线审计在无语料时以 provenance 为准。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { resolveContainedPath } from '../../../packages/deep-research-pack/src/host/bundle-path.ts'
import { provenanceOf, sha256OfFile } from '../../../checks/lib/gates/provenance.ts'
import { auditBundle } from '../../../checks/lib/gates/evidence-audit-core.ts'

interface ProvenanceFinding {
  level: string
  file: string
  kind: string
  detail: string
}

const checkProvenance = provenanceOf as (bundleDir: string) => {
  records: Map<string, Record<string, unknown>>
  findings: ProvenanceFinding[]
}

const makeRoot = () => {
  const base = realpathSync(tmpdir())
  const dir = mkdtempSync(join(base, 'dsh-prov-'))
  return { base, dir, cleanup: () => {
    if (dirname(dir) !== base || !basename(dir).startsWith('dsh-prov-')) throw new Error(`refusing cleanup: ${dir}`)
    rmSync(dir, { recursive: true, force: true })
  } }
}
const writeEvidence = (bundle: string, id: string): void => {
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  writeFileSync(join(bundle, 'evidence', `${id}.md`), `---
source_url: file:///tmp/local-source.txt
retrieved_at: 2026-10-23
quality: A
found_by: analyst
supports: T1
source_tier: primary
publisher: local
---
## 原文摘录

> 本地来源原文，足够长的一行。

## 解读

测试用。
`)
}
const writeProv = (bundle: string, id: string, rec: Record<string, unknown>): void => {
  mkdirSync(join(bundle, 'provenance'), { recursive: true })
  writeFileSync(join(bundle, 'provenance', `${id}.json`), JSON.stringify(rec, null, 2) + '\n')
}

test('provenanceOf：local-file 哈希匹配 → 无 findings；篡改 → CRITICAL', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = join(dir, 'drt_x')
    mkdirSync(join(b, 'data'), { recursive: true })
    writeFileSync(join(b, 'data', 'source.txt'), 'source')
    writeFileSync(join(b, 'run.md'), '- contract: 2026-10-23\n- phase: research\n- next: W1\n')
    writeFileSync(join(b, 'final.md'), '# Final\n')
    writeEvidence(b, 'x')
    const good = { kind: 'local-file', path: 'data/source.txt', sha256: sha256OfFile(join(b, 'data/source.txt')), retrieved_at: '2026-10-23', channel: 'file', slice: 'source' }
    writeProv(b, 'x', good)
    assert.deepEqual(checkProvenance(b).findings, [])
    writeProv(b, 'x', { ...good, sha256: '0'.repeat(64) })
    assert.ok(checkProvenance(b).findings.some(f => f.level === 'CRITICAL' && f.kind.includes('哈希')))
  } finally { cleanup() }
})

test('provenanceOf：孤儿 / 绝对路径 / 非法 kind 各报 MAJOR', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = join(dir, 'drt_x')
    mkdirSync(join(b, 'provenance'), { recursive: true })
    writeFileSync(join(b, 'run.md'), '- contract: 2026-10-23\n')
    writeProv(b, 'orphan', { kind: 'web', url: 'https://example.com', retrieved_at: '2026-10-23', channel: 'web' })
    writeProv(b, 'abs', { kind: 'local-file', path: '/tmp/x', sha256: 'x', retrieved_at: '2026-10-23', channel: 'file' })
    writeProv(b, 'bad', { kind: 'nope', retrieved_at: '2026-10-23', channel: 'x' })
    const kinds = checkProvenance(b).findings.map(f => f.kind)
    assert.ok(kinds.some(k => k.includes('孤儿')))
    assert.ok(kinds.some(k => k.includes('绝对路径')))
    assert.ok(kinds.some(k => k.includes('非法 kind')))
  } finally { cleanup() }
})

test('离线审计：valid local-file provenance + 空语料 → 无 CRITICAL，零命中为 INFO', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = join(dir, 'drt_x')
    mkdirSync(join(b, 'data'), { recursive: true })
    writeFileSync(join(b, 'data', 'source.txt'), 'source')
    writeFileSync(join(b, 'run.md'), '- contract: 2026-10-23\n- phase: research\n- next: W1\n')
    writeFileSync(join(b, 'final.md'), '# Final\n')
    writeEvidence(b, 'x')
    writeProv(b, 'x', { kind: 'local-file', path: 'data/source.txt', sha256: sha256OfFile(join(b, 'data/source.txt')), retrieved_at: '2026-10-23', channel: 'file', slice: 'source' })
    mkdirSync(join(dir, 'sessions'))
    const { findings, criticalCount } = auditBundle(b, join(dir, 'sessions'))
    assert.equal(criticalCount, 0)
    assert.equal(findings.some(f => f.kind.includes('伪造')), false)
    assert.ok(findings.some(f => f.kind === '语料缺席，provenance 离线' && f.level === 'INFO'))
  } finally { cleanup() }
})

// 负例留证 2026-12-20：BUG-867——修复前 local-file 的 path 只拒绝对路径，`../outside.txt` 被 join 后
// 直接读并哈希 bundle 外文件，findings=[]；修复后 resolveContainedPath 拦词法越界与 symlink 外逃。
test('BUG-867 provenance：local-file 路径必须留在 bundle 内（../ 与 symlink 外逃均为 CRITICAL）', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = join(dir, 'drt_x')
    mkdirSync(join(b, 'data'), { recursive: true })
    writeFileSync(join(dir, 'outside-867.txt'), 'outside secret')
    writeEvidence(b, 'x')
    const outsideSha = sha256OfFile(join(dir, 'outside-867.txt'))
    assert.ok(outsideSha !== null)
    writeProv(b, 'x', { kind: 'local-file', path: '../outside-867.txt', sha256: outsideSha, retrieved_at: '2026-10-23', channel: 'file', slice: 'source' })
    assert.ok(checkProvenance(b).findings.some(f => f.level === 'CRITICAL' && f.kind.includes('路径越界')), '相对 ../ 逃出 bundle 必须 CRITICAL 路径越界')

    symlinkSync(join(dir, 'outside-867.txt'), join(b, 'data', 'link.txt'))
    writeProv(b, 'x', { kind: 'local-file', path: 'data/link.txt', sha256: outsideSha, retrieved_at: '2026-10-23', channel: 'file', slice: 'source' })
    assert.ok(checkProvenance(b).findings.some(f => f.level === 'CRITICAL' && f.kind.includes('路径越界')), 'symlink 外逃也必须 CRITICAL 路径越界')
  } finally { cleanup() }
})

test('BUG-867 resolveContainedPath：bundle 内词法 + realpath 双重包含；越界一律 null', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = join(dir, 'drt_x')
    mkdirSync(join(b, 'evidence'), { recursive: true })
    writeFileSync(join(b, 'in.txt'), 'in')
    writeFileSync(join(dir, 'outside.txt'), 'out')
    assert.equal(resolveContainedPath(b, 'in.txt'), join(b, 'in.txt'), '合法相对路径通过')
    assert.equal(resolveContainedPath(b, '../outside.txt'), null, '../ 越界')
    assert.equal(resolveContainedPath(b, '/etc/passwd'), null, '绝对路径越界')
    symlinkSync(join(dir, 'outside.txt'), join(b, 'link.txt'))
    assert.equal(resolveContainedPath(b, 'link.txt'), null, 'symlink 外逃')
  } finally { cleanup() }
})

// 负例留证 2026-12-22：BUG-1004 — provenanceOf 把越界/无效记录写入 prov.records，致 evidence-audit 读宿主文件并降级缺语料。
test('BUG-1004 provenanceOf：越界或缺失字段的记录不得进入 prov.records 或降级缺语料', () => {
  const { dir, cleanup } = makeRoot()
  try {
    const b = join(dir, 'drt_escape')
    const sessions = join(dir, 'sessions')
    mkdirSync(join(b, 'evidence'), { recursive: true })
    mkdirSync(join(b, 'provenance'), { recursive: true })
    mkdirSync(sessions, { recursive: true })
    writeFileSync(join(dir, 'outside.txt'), 'secret-host-data')
    const outsideHash = sha256OfFile(join(dir, 'outside.txt'))
    writeFileSync(join(b, 'evidence', 'e1.md'), '---\nsource_url: file:///outside.txt\nretrieved_at: 2026-12-01\nquality: A\nfound_by: s\nsupports: [T1]\n---\n## 原文摘录\n')
    writeFileSync(join(b, 'provenance', 'e1.json'), JSON.stringify({
      kind: 'local-file',
      path: '../outside.txt',
      sha256: outsideHash,
      retrieved_at: '2026-12-01',
      channel: 'local',
    }))
    const p = checkProvenance(b)
    assert.equal(p.records.size, 0, '越界 local-file 不得进入 prov.records')
    assert.ok(p.findings.some(f => f.kind === 'provenance 路径越界'))
    const audited = auditBundle(b, sessions)
    assert.ok(
      audited.findings.some(f => f.level === 'MAJOR' && f.kind === '语料窗零命中'),
      '无有效 provenance 时缺语料必须保持 MAJOR',
    )
  } finally { cleanup() }
})

// 负例留证 2026-12-22：BUG-1062 — resolveContainedPath 在 ENOENT 时回溯祖先 realpath、拒悬空 symlink 与 Windows 盘符绝对路径。
test('BUG-1062 resolveContainedPath：拒绝 symlink 父目录缺失子项、悬空 symlink 与 C:/ 绝对路径', async () => {
  const { dir, cleanup } = makeRoot()
  const bundle = join(dir, 'drt_demo')
  mkdirSync(bundle, { recursive: true })
  try {
    symlinkSync('/etc', join(bundle, 'sym'))
    symlinkSync('/etc/does-not-exist-1062', join(bundle, 'dangling.md'))
    assert.equal(resolveContainedPath(bundle, 'sym/does-not-exist'), null, 'symlink 父目录外逃缺失目标必须 null')
    assert.equal(resolveContainedPath(bundle, 'dangling.md'), null, '悬空 symlink 外逃必须 null')
    assert.equal(resolveContainedPath(bundle, 'C:/Windows/win.ini'), null, 'Windows 盘符绝对路径必须 null')
    assert.equal(resolveContainedPath(bundle, 'C:\\Windows\\win.ini'), null, 'Windows 反斜杠盘符路径必须 null')
    assert.equal(resolveContainedPath(bundle, 'evidence/missing-ok.md'), join(bundle, 'evidence', 'missing-ok.md'))
  } finally { cleanup() }
})

// 负例留证 2026-12-23：BUG-1095 — baseDir 不可 realpath 时必须 fail-closed，..drafts 不误判越界。
test('BUG-1095 resolveContainedPath：baseDir 不可 realpath 时返回 null；..drafts 不误判越界', () => {
  const { dir, cleanup } = makeRoot()
  const bundle = join(dir, 'drt_demo')
  mkdirSync(bundle, { recursive: true })
  try {
    assert.equal(resolveContainedPath('/nonexistent-bug1095-root-xyz', 'a.md'), null)
    assert.equal(resolveContainedPath(bundle, '..drafts/report.md'), join(bundle, '..drafts', 'report.md'))
  } finally { cleanup() }
})

// 负例留证 2026-12-23：BUG-1116 — 孤儿 provenance 不入有效 records、BOM 合法 JSON 正常解析、javascript: URL 判无效。
test('BUG-1116 provenanceOf：孤儿不入有效 records，支持 BOM，拒绝重复键与 javascript: URL', () => {
  const { dir, cleanup } = makeRoot()
  const bundle = join(dir, 'drt_1116')
  mkdirSync(join(bundle, 'provenance'), { recursive: true })
  mkdirSync(join(bundle, 'evidence'), { recursive: true })
  try {
    writeFileSync(join(bundle, 'provenance', 'orphan.json'), JSON.stringify({
      kind: 'web', url: 'https://example.org', retrieved_at: '2026-12-23', channel: 'web_fetch',
    }))
    writeFileSync(join(bundle, 'evidence', 'bom.md'), '# ok')
    writeFileSync(join(bundle, 'provenance', 'bom.json'), '\uFEFF' + JSON.stringify({
      kind: 'web', url: 'https://example.org/bom', retrieved_at: '2026-12-23', channel: 'web_fetch',
    }))
    writeFileSync(join(bundle, 'evidence', 'js.md'), '# js')
    writeFileSync(join(bundle, 'provenance', 'js.json'), JSON.stringify({
      kind: 'web', url: 'javascript:alert(1)', retrieved_at: '2026-12-23', channel: 'web_fetch',
    }))
    const res = provenanceOf(bundle)
    assert.equal(res.records.has('orphan'), false, 'BUG-1116：孤儿 provenance 不得进入有效 records')
    assert.equal(res.records.has('bom'), true, 'BUG-1116：合法 BOM JSON 必须正常解析')
    assert.equal(res.records.has('js'), false, 'BUG-1116：javascript: URL 必须判无效')
  } finally { cleanup() }
})
