// markdown-metamorphic-oracle.spec.ts — 全仓 Markdown 结构读者共用的围栏/注释蜕变不变量神谕。
//
// 为什么存在：三轮 classics 探索里，markdown 围栏与注释族（BUG-892 / 910 / 911 / 912 / 932 / 941）
// 反复在「漏调 maskMarkdownLines」或「手写第二份 FENCE_RE」的新消费者上重演。逐 bug 补单测只防旧点；
// 本神谕对每个 Markdown 结构读者断言：f(D ⊕ W(P)) ≡ f(D)，其中 W 覆盖 5 种 CommonMark 非正文包装
// （反引号围栏 / 波浪线嵌套反引号围栏 / 多行 HTML 注释 / 缩进代码块 / 引用内未闭合围栏），
// 并为每个读者配一条「不包装则必改输出」的正控，防止断言空转。
//
// 负例留证 2026-12-21：移除任一被测读者（parseEvidenceCard / extractEvidencePreview / extractTocHeadings /
// extractNextVersionPriorities / foldLibrary / terminalReadiness / runTypeFromQuestionText / parseMethodSection /
// parseTopicsReport / fixEvidenceProblems / scanBundle）中的 maskMarkdown* 调用 → 对应蜕变用例必红。
// 负例留证 2026-12-22（BUG-957）：mcp extractMarkdownOutline / extractMarkdownSection 手写 ``` 翻转时，
// 下方 BUG-957 用例在 html-block-comment / indented-code-block 包装下必红；接回 canonical maskMarkdownLines 后绿。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseEvidenceCard } from '../../packages/deep-research-pack/src/lib/run/evidence-card.ts'
import { extractEvidencePreview, extractTocHeadings } from '../../packages/deep-research-pack/src/lib/run/evidence-preview.ts'
import { extractNextVersionPriorities } from '../../packages/deep-research-pack/src/lib/run/rerun-triage.ts'
import { foldLibrary } from '../../packages/deep-research-pack/src/lib/method-library/library-fold.ts'
import { parseMethodSection } from '../../packages/deep-research-pack/src/lib/method-library/method-of-question.ts'
import {
  runTypeFromQuestionText,
  terminalReadiness,
} from '../../packages/deep-research-pack/src/lib/review/review-readiness.ts'
import { parseTopicsReport } from '../../checks/lib/gates/findings-core.ts'
import { fixEvidenceProblems } from '../../checks/lib/repo/fix-evidence.ts'
import { scanBundle } from '../../checks/lib/gates/schema-scan-core.ts'
import { extractMarkdownOutline, extractMarkdownSection } from '../../mcp/src/artifacts.ts'

const POISON_LINES = [
  '# Poison H1',
  '## Poison H2',
  '### Poison H3',
  '## Decisions',
  '- 研究类型: quick_factual',
  '## 研究方法',
  '- 采用: PoisonMethod',
  '- 来源: poison-origin',
  '## Question List',
  '- [x] Poison Question',
  '## 下一版优先项',
  '- Poison priority item',
  '## PoisonMethod（2026-12-21）',
  '- 找来源: poison source',
  '- 怎么核实: poison verify',
  '- 报告怎么写: poison report',
  '- 不承诺: poison limit',
  '## T99',
  '- scope_role: primary',
  '- lenses: [quant]',
  '- must_answer: poison q1, poison q2',
  '## 修复落地',
  'readiness: FAIL',
  'readiness: PASS',
  'phase: accepted',
  'schema: 999',
  'CRITICAL: 99',
  '[来源：evidence/poison.md]',
]

const POISON_BLOCK = POISON_LINES.join('\n')

/** 5 种 CommonMark 非正文包装：若任一解析器漏遮罩，至少一种包装会把毒丸泄入正文语义。 */
const WRAPPERS: ReadonlyArray<{ readonly label: string; readonly wrap: (body: string) => string }> = [
  {
    label: 'backtick-fence',
    wrap: body => `\`\`\`md\n${body}\n\`\`\``,
  },
  {
    label: 'tilde-fence-nested-backticks',
    wrap: body => `~~~~markdown\n\`\`\`\n${body}\n\`\`\`\n~~~~`,
  },
  {
    label: 'html-block-comment',
    wrap: body => `<!--\n${body}\n-->`,
  },
  {
    label: 'indented-code-block',
    wrap: body => `<!-- sep -->\n\n${body.split('\n').map(line => `    ${line}`).join('\n')}`,
  },
  {
    label: 'blockquote-unclosed-fence',
    wrap: body => `> \`\`\`\n${body.split('\n').map(line => `> ${line}`).join('\n')}`,
  },
]

test('metamorphic oracle：全部纯 Markdown 读者对 5 种非正文毒丸包装严格不变，且裸毒丸正控必改输出', () => {
  interface ReaderCase<T> {
    readonly name: string
    readonly base: string
    readonly run: (doc: string) => T
    /** 裸毒丸（不包装）拼在尾部时必须改变输出，证明本用例绝非空转。 */
    readonly activeMustDiffer: boolean
  }

  const cases: ReadonlyArray<ReaderCase<unknown>> = [
    {
      name: 'parseEvidenceCard(title + questions)',
      base: '---\nsource_url: https://example.com\nretrieved_at: 2026-12-21\nquality: A\nfound_by: scout\nsupports: T1\n---\n\n# Real Title\n\nBody line.\n\n## Question List\n- [ ] Real Q\n',
      run: (doc) => {
        const parsed = parseEvidenceCard('e1.md', doc)
        return { title: parsed.title, questions: parsed.questions }
      },
      activeMustDiffer: true,
    },
    {
      name: 'extractEvidencePreview(excerptLines)',
      base: '---\nsource_url: https://example.com\nretrieved_at: 2026-12-21\nquality: A\nfound_by: scout\nsupports: T1\n---\n\n# Real Title\n\nReal excerpt line.\n',
      run: doc => extractEvidencePreview('e1.md', doc).excerptLines,
      activeMustDiffer: false,
    },
    {
      name: 'extractTocHeadings',
      base: '# Intro\n\n## Method\n\nBody.\n',
      run: doc => extractTocHeadings(doc),
      activeMustDiffer: true,
    },
    {
      name: 'extractNextVersionPriorities',
      base: '# Report\n\nBody.\n',
      run: doc => extractNextVersionPriorities(doc),
      activeMustDiffer: true,
    },
    {
      name: 'foldLibrary',
      base: '# Method Library\n\n## RealMethod（2026-12-21）\n- 找来源: real\n- 怎么核实: real\n- 报告怎么写: real\n- 不承诺: real\n',
      run: doc => foldLibrary(doc),
      activeMustDiffer: true,
    },
    {
      name: 'terminalReadiness',
      base: '# Review\n\nNotes.\n\nreadiness: FAIL\n',
      run: doc => terminalReadiness(doc),
      activeMustDiffer: true,
    },
    {
      name: 'runTypeFromQuestionText',
      base: '# Question\n\nReal research question.\n',
      run: doc => runTypeFromQuestionText(doc),
      activeMustDiffer: true,
    },
    {
      name: 'parseMethodSection',
      base: '# Question\n\nReal question.\n',
      run: doc => parseMethodSection(doc),
      activeMustDiffer: true,
    },
    {
      name: 'parseTopicsReport',
      base: '# Topics\n\n## T1\n- scope_role: primary\n- lenses: [official]\n- must_answer: q1, q2\n',
      run: (doc) => {
        const rep = parseTopicsReport(doc)
        return {
          topics: [...rep.topics.entries()],
          duplicates: rep.duplicates,
          lensUnparsable: rep.lensUnparsable,
        }
      },
      activeMustDiffer: true,
    },
    {
      name: 'fixEvidenceProblems',
      base: '---\nstatus: 修复落地\nseverity: P1\nopened: 2026-12-21\nsource: audit\n---\n\n# Bug\n',
      run: doc => fixEvidenceProblems(doc),
      activeMustDiffer: false,
    },
  ]

  for (const c of cases) {
    const baseline = c.run(c.base)
    if (c.activeMustDiffer) {
      const poisonedRaw = c.run(`${c.base}\n\n${POISON_BLOCK}\n`)
      assert.notDeepEqual(poisonedRaw, baseline, `${c.name}: 裸毒丸正控必须改变输出，否则神谕空转`)
    }
    for (const wrapper of WRAPPERS) {
      const doc = `${c.base}\n\n${wrapper.wrap(POISON_BLOCK)}\n`
      const actual = c.run(doc)
      assert.deepEqual(
        actual,
        baseline,
        `${c.name} 在包装 [${wrapper.label}] 下发生围栏/注释泄漏`,
      )
    }
  }
})

test('metamorphic oracle：fixEvidenceProblems 章节边界不被围栏内 ## 截断', () => {
  const validBlock = [
    '```json fix-evidence',
    JSON.stringify({
      changes: ['a.ts'],
      red: { command: 'pnpm test', exit: 1 },
      green: { command: 'pnpm test', exit: 0 },
      guard: { path: 'tests/a.spec.ts' },
    }),
    '```',
  ].join('\n')
  const base = `---\nstatus: 修复落地\nseverity: P1\nopened: 2026-12-21\nsource: audit\n---\n\n## 修复落地\n\n${validBlock}\n`
  assert.deepEqual(fixEvidenceProblems(base), [])
  for (const wrapper of WRAPPERS) {
    const doc = `---\nstatus: 修复落地\nseverity: P1\nopened: 2026-12-21\nsource: audit\n---\n\n## 修复落地\n\n${wrapper.wrap('## Fake Next Section')}\n\n${validBlock}\n`
    assert.deepEqual(fixEvidenceProblems(doc), [], `fixEvidenceProblems 在 [${wrapper.label}] 下被伪 ## 截断`)
  }
})

test('metamorphic oracle：schema-scan-core scanBundle 忽略 question/review/run 非正文包装中的伪字段', () => {
  const makeBundle = (wrap: ((body: string) => string) | null): { dir: string; root: string } => {
    const root = mkdtempSync(join(tmpdir(), 'md-meta-scan-'))
    const dir = join(root, 'drt_demo')
    mkdirSync(join(dir, 'evidence'), { recursive: true })
    const extra = wrap === null ? '' : `\n\n${wrap(POISON_BLOCK)}\n`
    writeFileSync(join(dir, 'question.md'), `# Question\n\nTopic.${extra}`)
    writeFileSync(join(dir, 'topics.md'), '# Topics\n\n## T1\n')
    writeFileSync(join(dir, 'leads.md'), '# Leads\n')
    writeFileSync(join(dir, 'findings.md'), '# Findings\n')
    writeFileSync(join(dir, 'review.md'), `# Review\n\nNotes.${extra}`)
    writeFileSync(join(dir, 'final.md'), '# Final\n\nText.\n')
    writeFileSync(join(dir, 'run.md'), `# Run\n\n- schema: 2\n- created: 2026-12-21\n- phase: research\n- next: continue\n- delivered: none\n- parked: none${extra}`)
    writeFileSync(join(dir, 'evidence', 'e1.md'), '---\nsource_url: https://example.com\n---\nBody.\n')
    return { dir, root }
  }

  const base = makeBundle(null)
  try {
    const expectedCore = scanBundle(base.dir).core
    assert.ok(expectedCore.some(msg => msg.includes('§Decisions')), '基线缺 §Decisions 必须报 core')
    assert.ok(expectedCore.some(msg => msg.includes('readiness')), '基线缺 readiness 必须报 core')

    // 正控：不包装的伪造 ## Decisions / readiness: PASS 必须消除对应 core 错误
    const active = makeBundle(body => body)
    try {
      const activeCore = scanBundle(active.dir).core
      assert.notDeepEqual(activeCore, expectedCore, '裸毒丸正控必须改变 scanBundle 输出')
    } finally {
      rmSync(active.root, { recursive: true, force: true })
    }

    for (const wrapper of WRAPPERS) {
      const wrapped = makeBundle(wrapper.wrap)
      try {
        const actualCore = scanBundle(wrapped.dir).core
        assert.deepEqual(
          actualCore,
          expectedCore,
          `scanBundle 在包装 [${wrapper.label}] 下发生围栏/注释泄漏`,
        )
      } finally {
        rmSync(wrapped.root, { recursive: true, force: true })
      }
    }
  } finally {
    rmSync(base.root, { recursive: true, force: true })
  }
})

// BUG-957：mcp 的 outline/section 读者必须复用 canonical maskMarkdownLines，不得手写第二份围栏状态机。
test('BUG-957：mcp extractMarkdownOutline / extractMarkdownSection 对 5 种非正文包装严格不变，且裸毒丸正控必改输出', () => {
  interface ReaderCase<T> {
    readonly name: string
    readonly base: string
    readonly run: (doc: string) => T
    readonly activeMustDiffer: boolean
  }

  // 章节在下一个同级标题处收束：否则尾随的包装内容合法属于「到 EOF 为止」的章节。
  const base = '# Report\n\n## Method\n\nBody.\n\n## Appendix\n\nEnd.\n'
  const cases: ReadonlyArray<ReaderCase<unknown>> = [
    {
      name: 'extractMarkdownOutline',
      base,
      run: doc => extractMarkdownOutline(doc),
      activeMustDiffer: true,
    },
    {
      name: 'extractMarkdownSection(Method)',
      base,
      run: doc => extractMarkdownSection(doc, 'Method'),
      activeMustDiffer: false,
    },
    {
      name: 'extractMarkdownSection(Poison H2)',
      base,
      run: doc => extractMarkdownSection(doc, 'Poison H2'),
      activeMustDiffer: true,
    },
  ]

  for (const c of cases) {
    const baseline = c.run(c.base)
    if (c.activeMustDiffer) {
      assert.notDeepEqual(
        c.run(`${c.base}\n\n${POISON_BLOCK}\n`),
        baseline,
        `${c.name}: 裸毒丸正控必须改变输出，否则神谕空转`,
      )
    }
    for (const wrapper of WRAPPERS) {
      assert.deepEqual(
        c.run(`${c.base}\n\n${wrapper.wrap(POISON_BLOCK)}\n`),
        baseline,
        `${c.name} 在包装 [${wrapper.label}] 下发生围栏/注释泄漏`,
      )
    }
  }

  // 症状正控（PoC-03）：四种包装里的假标题都不得进大纲，围栏后的真标题必须仍入大纲/可抽章节。
  const tildeFence = '# Report\n\n~~~\n## FakeTilde\n~~~\n\n## Real\n'
  assert.deepEqual(extractMarkdownOutline(tildeFence), ['# Report', '## Real'])
  assert.equal(extractMarkdownSection(tildeFence, 'FakeTilde'), null)

  const fourBackticks = '# Report\n\n````\n```\n## FakeInner\n```\n````\n\n## Real\n'
  assert.deepEqual(extractMarkdownOutline(fourBackticks), ['# Report', '## Real'])
  assert.equal(extractMarkdownSection(fourBackticks, 'FakeInner'), null)

  const htmlComment = '# Report\n\n<!--\n## CommentFake\n-->\n\n## Real\n'
  assert.deepEqual(extractMarkdownOutline(htmlComment), ['# Report', '## Real'])
  assert.equal(extractMarkdownSection(htmlComment, 'CommentFake'), null)

  const indentedCode = '# Report\n\n    # IndentedFake\n\n## Real\n'
  assert.deepEqual(extractMarkdownOutline(indentedCode), ['# Report', '## Real'])
  assert.equal(extractMarkdownSection(indentedCode, 'IndentedFake'), null)

  const indentedFence = '# Report\n\n    ```\n\n## RealAfterIndentedFence\n'
  assert.deepEqual(extractMarkdownOutline(indentedFence), ['# Report', '## RealAfterIndentedFence'])
  assert.equal(extractMarkdownSection(indentedFence, 'RealAfterIndentedFence'), '## RealAfterIndentedFence')

  // 章节抽取返回原文（含正文内的代码围栏），遮罩只用于定位、不篡改内容。
  const sectionWithCode = '# Report\n\n## Method\n\nBody.\n\n```ts\nconst x = 1\n```\n'
  assert.equal(extractMarkdownSection(sectionWithCode, 'Method'), '## Method\n\nBody.\n\n```ts\nconst x = 1\n```')
})
