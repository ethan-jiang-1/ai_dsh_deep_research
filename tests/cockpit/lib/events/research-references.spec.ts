import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildLensDraftInstruction,
  buildMethodDraftInstruction,
  defaultsCommandLineForOption,
  findNextResearchRef,
  formatEvidenceMention,
  formatPlanNodeMention,
  interpretDefaultsCommandResult,
  parseResearchRefToken,
} from '../../../../packages/deep-research-pack/src/lib/events/research-references.ts'
import { runDefaultsCommand } from '../../../../packages/deep-research-pack/src/defaults/command.ts'
import type { DefaultsValue } from '../../../../packages/deep-research-pack/src/lib/workspace/research-defaults.ts'
import { translateZh } from '../../../../packages/deep-research-pack/src/lib/shared/i18n.ts'

test('parseResearchRefToken：识别证据卡与计划节点，拒绝路径穿越与 _failed.md', () => {
  assert.deepEqual(parseResearchRefToken('@drt_ai-2026/evidence/sec-10k.md'), {
    kind: 'evidence',
    runDir: 'drt_ai-2026',
    slug: 'ai-2026',
    cardName: 'sec-10k.md',
    relPath: 'evidence/sec-10k.md',
    raw: '@drt_ai-2026/evidence/sec-10k.md',
  })
  assert.deepEqual(parseResearchRefToken('archive/drt_ai-2026/W2.1'), {
    kind: 'plan_node',
    runDir: 'archive/drt_ai-2026',
    slug: 'ai-2026',
    nodeId: 'W2.1',
    raw: 'archive/drt_ai-2026/W2.1',
  })
  assert.equal(parseResearchRefToken('@drt_ai-2026/evidence/_failed.md'), null)
  assert.equal(parseResearchRefToken('@drt_ai-2026/evidence/../secret.md'), null)
  assert.equal(parseResearchRefToken('random/path.md'), null)
})

test('findNextResearchRef：在用户文本中准确切分研究引用并忽略粘连路径', () => {
  const text = '请对照 @drt_demo/evidence/un-charter.md 复核 drt_demo/W3.2 的边界，不要碰 foo/drt_demo/W1。'
  const first = findNextResearchRef(text, 0)
  assert.ok(first !== undefined)
  assert.equal(first.target.kind, 'evidence')
  assert.equal(first.target.cardName, 'un-charter.md')

  const second = findNextResearchRef(text, first.end)
  assert.ok(second !== undefined)
  assert.equal(second.target.kind, 'plan_node')
  assert.equal(second.target.nodeId, 'W3.2')

  const third = findNextResearchRef(text, second.end)
  assert.equal(third, undefined)
})

test('formatEvidenceMention / formatPlanNodeMention：生成稳定双向可解析引用', () => {
  const ev = formatEvidenceMention('unsc-p5', 'un-charter.md')
  assert.equal(ev, '@drt_unsc-p5/evidence/un-charter.md')
  assert.equal(parseResearchRefToken(ev)?.kind, 'evidence')

  const node = formatPlanNodeMention('unsc-p5', 'W2.1')
  assert.equal(node, '@drt_unsc-p5/W2.1')
  assert.equal(parseResearchRefToken(node)?.kind, 'plan_node')
})

// 负例留证 2026-12-04：BUG-577——research-references 正则写死 `W` 前缀，导致 `N` 系列计划节点 @ 引用无法解析与点开。
test('BUG-577 research-references：同时支持 W 与 N 系列计划节点 ID', () => {
  assert.deepEqual(parseResearchRefToken('@drt_ai-2026/N2.1'), {
    kind: 'plan_node',
    runDir: 'drt_ai-2026',
    slug: 'ai-2026',
    nodeId: 'N2.1',
    raw: '@drt_ai-2026/N2.1',
  })
  const first = findNextResearchRef('核对 @drt_demo/N1 与 drt_demo/N3.2 边界', 0)
  assert.equal(first?.target.kind, 'plan_node')
  assert.equal(first?.target.nodeId, 'N1')
  const second = findNextResearchRef('核对 @drt_demo/N1 与 drt_demo/N3.2 边界', first.end)
  assert.equal(second?.target.kind, 'plan_node')
  assert.equal(second?.target.nodeId, 'N3.2')
})

// 负例留证 2026-11-28：BUG-470——defaultsCommandLineForOption 对全部 12 项 set 选项未包 {"patch":...} 外壳，
// 直接喂给真 Host runDefaultsCommand 100% 触发 error bad-request patch。
// 红配方：把 set 选项改回裸 patch（如 {"effort":"deep"}）→ 本例红（kind='error', text='error bad-request patch'）。
test('BUG-470 defaultsCommandLineForOption：全部 15 个 optionId 直连真 Host runDefaultsCommand 均成功落盘且携带 revision', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-bug470-'))
  try {
    const allOptions: readonly [string, ((d: DefaultsValue) => boolean) | null][] = [
      ['depth:quick', d => d.effort === 'quick'],
      ['depth:standard', d => d.effort === 'standard'],
      ['depth:deep', d => d.effort === 'deep'],
      ['depth:auto', d => d.effort === undefined],
      ['output:full_report', d => d.output?.shape === 'full_report'],
      ['output:one_page_memo', d => d.output?.shape === 'one_page_memo'],
      ['output:comparison_table', d => d.output?.shape === 'comparison_table'],
      ['output:landscape_map', d => d.output?.shape === 'landscape_map'],
      ['output:timeline', d => d.output?.shape === 'timeline'],
      ['output:quick_answer', d => d.output?.shape === 'quick_answer'],
      ['output:auto', d => d.output === undefined],
      ['source:primary', d => d.source?.authority === 'primary'],
      ['source:secondary', d => d.source?.authority === 'secondary'],
      ['source:any', d => d.source?.authority === 'any'],
      ['reset:clear', null],
    ]
    let rev = 0
    for (const [optId, verify] of allOptions) {
      const line = defaultsCommandLineForOption(optId, rev)
      assert.ok(line !== null && line.startsWith('/research-defaults '), `${optId} 应产出合法命令行`)
      const rawInput = line.replace(/^\/research-defaults\s+/, '')
      const res = runDefaultsCommand({ cwd: dir, rawInput })
      assert.equal(res.kind, 'success', `${optId} 执行失败：${res.text}`)
      if (verify !== null) {
        const disk = JSON.parse(readFileSync(join(dir, 'research-defaults.json'), 'utf8')) as DefaultsValue
        assert.ok(verify(disk), `${optId} 落盘值不符：${JSON.stringify(disk)}`)
        rev = disk.revision
      }
    }
    // 负控：过期 revision 必须被 Host 拒写（证明 expectedRevision 已真正送达 CAS），且客户端解释器不吞错
    runDefaultsCommand({ cwd: dir, rawInput: 'set {"patch":{"effort":"quick"}}' })
    const staleLine = defaultsCommandLineForOption('depth:deep', 0)
    assert.ok(staleLine !== null)
    const staleRes = runDefaultsCommand({ cwd: dir, rawInput: staleLine.replace(/^\/research-defaults\s+/, '') })
    assert.equal(staleRes.kind, 'error')
    assert.match(staleRes.text, /stale/)
    const interpretedErr = interpretDefaultsCommandResult({ ok: true, value: { result: staleRes } })
    assert.equal(interpretedErr.ok, false, 'RPC 成功但命令返回 kind=error 时不得折成 ok=true')
    assert.match(interpretedErr.error ?? '', /stale/)
    const interpretedOk = interpretDefaultsCommandResult({ ok: true, value: { result: { kind: 'success', text: 'ok revision=2' } } })
    assert.equal(interpretedOk.ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('defaultsCommandLineForOption：映射深度/输出/来源/重置并携带 revision 乐观锁', () => {
  assert.equal(defaultsCommandLineForOption('depth:deep', 3), '/research-defaults set {"patch":{"effort":"deep"},"expectedRevision":3}')
  assert.equal(defaultsCommandLineForOption('depth:auto', 3), '/research-defaults unset effort revision=3')
  assert.equal(defaultsCommandLineForOption('output:one_page_memo', null), '/research-defaults set {"patch":{"output":{"shape":"one_page_memo"}}}')
  assert.equal(defaultsCommandLineForOption('source:primary', 1), '/research-defaults set {"patch":{"source":{"authority":"primary"}},"expectedRevision":1}')
  assert.equal(defaultsCommandLineForOption('reset:clear', 5), '/research-defaults clear revision=5')
  assert.equal(defaultsCommandLineForOption('unknown:id', 5), null)
})

// 负例留证 2026-12-04：BUG-559——defaultsCommandLineForOption 漏掉 source:auto 映射。
// 红配方：删除 case 'source:auto' → 本例红（line === null）。
test('BUG-559 defaultsCommandLineForOption：source:auto 映射到 unset source 并可在真 Host 清空 source', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dr-bug559-'))
  try {
    const setup = runDefaultsCommand({ cwd: dir, rawInput: 'set {"patch":{"source":{"authority":"primary"}}}' })
    assert.equal(setup.kind, 'success')
    const line = defaultsCommandLineForOption('source:auto', 1)
    assert.equal(line, '/research-defaults unset source revision=1')
    const res = runDefaultsCommand({ cwd: dir, rawInput: line.replace(/^\/research-defaults\s+/, '') })
    assert.equal(res.kind, 'success', res.text)
    const disk = JSON.parse(readFileSync(join(dir, 'research-defaults.json'), 'utf8')) as { readonly source?: unknown }
    assert.equal(disk.source, undefined, 'source:auto 必须清掉 source 约束')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('buildLensDraftInstruction / buildMethodDraftInstruction：生成非空双语草稿指令', () => {
  const lensText = buildLensDraftInstruction('adversarial', '反例 / 对抗', translateZh)
  assert.match(lensText, /adversarial/)
  assert.match(lensText, /反例/)
  const methodText = buildMethodDraftInstruction('方案比较', translateZh)
  assert.match(methodText, /方案比较/)
})

// 负例留证 2026-12-05：BUG-630——parseResearchRefToken 用非捕获分组丢弃 archive/ / _abandoned/ 前缀，
// 且 INLINE_REF_RE 禁止主干含 `.`，导致 ev-1.2.md 正文匹配失败。
test('BUG-630 research-references：完整保留 archive/ / _abandoned/ runDir 且正文匹配含点号证据卡', () => {
  const archived = parseResearchRefToken('@archive/drt_topic/evidence/ev-01.md')
  assert.equal(archived?.runDir, 'archive/drt_topic')
  const abandoned = parseResearchRefToken('@_abandoned/drt_topic/evidence/ev-1.2.md')
  assert.ok(abandoned !== null && abandoned.kind === 'evidence')
  assert.equal(abandoned.runDir, '_abandoned/drt_topic')
  assert.equal(abandoned.cardName, 'ev-1.2.md')

  const hit = findNextResearchRef('See @drt_topic/evidence/ev-1.2.md for details', 0)
  assert.ok(hit, 'BUG-630：必须匹配正文中的 ev-1.2.md')
  assert.equal(hit.target.kind, 'evidence')
  assert.equal(hit.target.cardName, 'ev-1.2.md')
  assert.equal(hit.target.runDir, 'drt_topic')

  const withPeriod = findNextResearchRef('见 @_abandoned/drt_topic/evidence/ev-1.2.md。', 0)
  assert.ok(withPeriod && withPeriod.target.kind === 'evidence')
  assert.equal(withPeriod.target.runDir, '_abandoned/drt_topic')
  assert.equal(withPeriod.target.cardName, 'ev-1.2.md')
})

// 负例留证 2026-12-05：BUG-628——defaultsCommandLineForOption 对 output:* / source:* 只发单字段 patch，
// 触发 mergeDefaults 整块替换清空 output.audience 与 source.families / source.recency。
test('BUG-628 defaultsCommandLineForOption：传入现值时保留同组 output/source 兄弟字段', () => {
  const current: DefaultsValue = {
    schema: 1,
    revision: 3,
    effort: 'deep',
    output: { shape: 'full_report', audience: 'executives' },
    source: {
      authority: 'primary',
      families: ['official', 'regulatory'],
      recency: '12m',
    },
  }
  const dir = mkdtempSync(join(tmpdir(), 'dr-defaults-628-'))
  try {
    const setup = runDefaultsCommand({
      cwd: dir,
      rawInput: `set ${JSON.stringify({ patch: { effort: current.effort, output: current.output, source: current.source } })}`,
    })
    assert.equal(setup.kind, 'success', setup.text)

    const outLine = defaultsCommandLineForOption('output:one_page_memo', 1, current)
    assert.ok(outLine !== null && outLine.includes('"audience":"executives"'), 'BUG-628：切换 output.shape 时必须保留 audience')
    const r1 = runDefaultsCommand({ cwd: dir, rawInput: outLine.replace(/^\/research-defaults\s+/, '') })
    assert.equal(r1.kind, 'success', r1.text)

    const srcLine = defaultsCommandLineForOption('source:secondary', 2, current)
    assert.ok(srcLine !== null && srcLine.includes('"families":["official","regulatory"]'), 'BUG-628：切换 source.authority 时必须保留 families')
    assert.ok(srcLine.includes('"recency":"12m"'), 'BUG-628：切换 source.authority 时必须保留 recency')
    const r2 = runDefaultsCommand({ cwd: dir, rawInput: srcLine.replace(/^\/research-defaults\s+/, '') })
    assert.equal(r2.kind, 'success', r2.text)

    const disk = JSON.parse(readFileSync(join(dir, 'research-defaults.json'), 'utf8')) as {
      readonly output: { readonly shape?: string; readonly audience?: string }
      readonly source: { readonly authority?: string; readonly families?: readonly string[]; readonly recency?: string }
    }
    assert.equal(disk.output.shape, 'one_page_memo')
    assert.equal(disk.output.audience, 'executives')
    assert.equal(disk.source.authority, 'secondary')
    assert.deepEqual(disk.source.families, ['official', 'regulatory'])
    assert.equal(disk.source.recency, '12m')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-21：BUG-928——research-references 的 `.md` 后缀大小写敏感，Evidence.MD 被发现/可读但 @ 引用解析不出。
// 红配方：去掉 `.md` 的 i/字符类 → parse 返回 null 红。
test('BUG-928 research-references：大写 .MD 证据卡引用可解析并命中 findNextResearchRef', () => {
  const mention = formatEvidenceMention('demo', 'Evidence.MD')
  assert.equal(mention, '@drt_demo/evidence/Evidence.MD')
  const parsed = parseResearchRefToken(mention)
  assert.ok(parsed !== null && parsed.kind === 'evidence')
  assert.equal(parsed.cardName, 'Evidence.MD')
  assert.equal(parsed.relPath, 'evidence/Evidence.MD')
  const hit = findNextResearchRef(`看 ${mention} 这张卡`, 0)
  assert.ok(hit !== undefined)
  assert.equal(hit.target.kind, 'evidence')
  assert.equal(hit.target.cardName, 'Evidence.MD')
  assert.equal(parseResearchRefToken('@drt_demo/evidence/evidence.md')?.kind, 'evidence', '小写负控')
  assert.equal(parseResearchRefToken('@drt_demo/evidence/notes.txt'), null, '非证据卡文件名仍拒')
  assert.equal(parseResearchRefToken('@drt_demo/evidence/_failed.MD'), null)
})
