// doc-surface-shapes.test.mjs — 文档/命令形态台账 ↔ 枚举器 ↔ gates.e2e 案例的三向对账（类级守卫）。
//
// 为什么：门禁的判据面曾经小于承诺面，且没有任何机械事实阻止它继续收窄。本文件把「哪些写法算
// 合同」钉成三件事同时成立：
//   ① 台账里每种形态都有合成样本，能被枚举器真的产出（形态被删/改名 = 红）；
//   ② 每种形态/命令变体都有一条 gates.e2e 注入案例，且案例的 gate = 台账的 owner（案例被删 = 红）；
//   ③ 两个门禁名下的每条案例都能映射回台账（偷偷加案例但不声明形态 = 红；反向防"台账空转"）。
// 负例留证 2026-11-17：BUG-211——从 SHAPES 删掉 table 行 → 本文件红；把 scanDocument 的 table
// 分支去掉 → 合成样本红。BUG-210——从 COMMAND_FORMS 删掉 env-prefix → 本文件红。
import { test } from 'vitest'
import assert from 'node:assert/strict'
import {
  ASSERTION_CASES,
  COMMAND_FORMS,
  SHAPES,
  commandPathsAnywhere,
  commandPathsOf,
  expandBracePath,
  presentTenseLines,
  scanCiCommands,
  scanDocument,
} from '../../../checks/lib/repo/doc-surface.mjs'
import { CASES } from '../../../checks/lib/harness/gates-cases.mjs'

interface SurfaceShape {
  form: string
  producer: string
  owner: string
  case: string
  note: string
}
interface SurfaceToken {
  line?: number
  form: string
  kind: string
  text?: string
  path?: string
  paths?: string[]
  command?: string
}

const PATH = 'checks/x.mjs'
const DOC_SAMPLES: Record<string, string> = {
  backtick: `看 \`${PATH}\``,
  prose: `读 ${PATH}`,
  table: `| ${PATH} | 说明 |`,
  'fence-path': `\`\`\`sh\n${PATH}\n\`\`\``,
  'html-href': `<a href="${PATH}">x</a>`,
  'link-label': '[checks/x](checks/README.md)',
  'fence-command': `\`\`\`sh\nnode ${PATH}\n\`\`\``,
  'indented-command': `    node ${PATH}`,
  'ci-run': `run: node ${PATH}`,
  'probe-header': `// 何时跑：\`node ${PATH}\``,
}
const COMMAND_SAMPLES: Record<string, string> = {
  'env-prefix': `FOO=1 node ${PATH}`,
  'dot-slash': `node ./${PATH}`,
  wrapper: `sudo node ${PATH}`,
  'and-chain': `echo x && node ${PATH}`,
  'require-qualifier': `NODE_OPTIONS=--require=checks/x.cjs node ${PATH}`,
  heredoc: `\`\`\`sh\nbash -s <<'EOF'\nnode ./${PATH}\nEOF\n\`\`\``,
  indented: `    node ./${PATH}`,
  'yaml-folded': `run: >-\n  node ${PATH}`,
}

const tokensOf = (shape: SurfaceShape): SurfaceToken[] => {
  const sample = DOC_SAMPLES[shape.form]
  assert.ok(sample !== undefined, `形态 ${shape.form} 缺合成样本`)
  if (shape.producer === 'document') return scanDocument(sample)
  if (shape.producer === 'ci') return scanCiCommands(sample)
  if (shape.producer === 'comment') return commandPathsAnywhere(sample).map(path => ({ kind: 'command', form: shape.form, paths: [path] }))
  throw new Error(`未知 producer：${shape.producer}`)
}
const pathPayload = (token: SurfaceToken): string[] => token.paths ?? (token.path === undefined ? [] : [token.path])

test('台账形态都能被枚举器产出（合成样本；形态被删/改名即红）', () => {
  assert.ok(SHAPES.length >= 9, `防空语料：形态台账过短（${SHAPES.length}）`)
  for (const shape of SHAPES) {
    assert.equal(typeof DOC_SAMPLES[shape.form], 'string', `形态 ${shape.form} 缺合成样本——新增形态必须同时给样本与案例`)
    const produced = tokensOf(shape).filter(token => token.form === shape.form)
    assert.ok(produced.length > 0, `枚举器不产出形态 ${shape.form}——台账承诺的写法会静默逃检`)
    if (shape.form === 'link-label') {
      const first = produced[0]
      assert.ok(first !== undefined)
      assert.equal(first.text, 'checks/x', '链接标签的 payload = 标签文字')
    } else assert.ok(produced.some(token => pathPayload(token).includes(PATH)), `形态 ${shape.form} 的样本没有产出 ${PATH}`)
  }
})

test('命令变体都能归一到同一判据（env 前缀 / ./ / 包装器 / && / require / heredoc / 缩进 / 折叠块）', () => {
  assert.ok(COMMAND_FORMS.length >= 7, `防空语料：命令形态台账过短（${COMMAND_FORMS.length}）`)
  for (const form of COMMAND_FORMS) {
    const sample = COMMAND_SAMPLES[form.form]
    assert.equal(typeof sample, 'string', `命令变体 ${form.form} 缺合成样本`)
    assert.ok(sample !== undefined)
    let paths: string[]
    if (form.form === 'heredoc' || form.form === 'indented') {
      paths = scanDocument(sample).flatMap(token => token.paths ?? [])
    } else if (form.form === 'yaml-folded') {
      paths = scanCiCommands(sample).flatMap(token => token.paths ?? [])
    } else {
      paths = commandPathsOf(sample).paths
    }
    assert.ok(paths.includes(PATH), `命令变体 ${form.form} 没有归一出 ${PATH}（收到 ${JSON.stringify(paths)}）`)
  }
})

test('台账案例 ↔ gates.e2e CASES 双向对账（案例被删 / 偷偷加案例都红）', () => {
  const casesById = new Map(CASES.map(entry => [entry.id, entry]))
  for (const decl of [...SHAPES, ...COMMAND_FORMS.map(form => ({ ...form, owner: 'call-surface' })), ...ASSERTION_CASES]) {
    const found = casesById.get(decl.case)
    assert.ok(found, `台账案例 ${decl.case} 不在 gates.e2e CASES——形态承诺的注入不存在`)
    assert.equal(found.gate, decl.owner, `案例 ${decl.case} 的 gate 必须是 ${decl.owner}（台账与案例错位）`)
  }
  const declared = new Set([...SHAPES, ...COMMAND_FORMS, ...ASSERTION_CASES].map(decl => decl.case))
  const owned = CASES.filter(entry => ['doc-paths', 'call-surface'].includes(entry.gate)).map(entry => entry.id)
  assert.deepEqual(owned.filter(id => !declared.has(id)), [],
    'doc-paths / call-surface 名下出现未声明形态的案例——先登记形态，再写注入（否则台账不覆盖实际判据面）')
})

test('花括号展开路径：{a,b} 逐项展开；单占位 {x} 与含 * glob 不误展开', () => {
  assert.deepEqual(
    expandBracePath('tests/pack/contract/{presets-wiring,content-coverage}.spec.ts'),
    ['tests/pack/contract/presets-wiring.spec.ts', 'tests/pack/contract/content-coverage.spec.ts'],
  )
  assert.deepEqual(expandBracePath('tests/pack/{single}.spec.mjs'), [])
  assert.deepEqual(expandBracePath('tests/{run,cockpit}/**/*.spec.mjs'), [])
  const tokens = scanDocument('守卫 = `tests/pack/contract/{a,b}.spec.mjs`；模板 = `tests/{x}.mjs`；glob = `tests/{a,b}/**/*.spec.mjs`')
    .filter(t => t.kind === 'path')
    .map(t => t.path)
  assert.deepEqual(tokens, ['tests/pack/contract/a.spec.mjs', 'tests/pack/contract/b.spec.mjs'])
})

test('Agent Note 现在时段：历史证据节不读、现在时节全读、围栏/自定义带日期节各按边界判（纳入/排除形态各一条）', () => {
  const doc = [
    '# Agent Note: x', '', 'Status: implemented', '',
    '## Problem', 'L7 现在时', '',
    '## Decision', 'L10 现在时', '```', '## Verification', '```', 'L13 围栏内伪装标题（不计）', 'L14 现在时', '',
    '## Consequences', 'L17 现在时', '',
    '## Alternatives considered', 'L20 输掉的方案（历史）', '',
    '## 复核轮（2026-09-25 二轮）', 'L23 带日期（历史）', '',
    '## Testing', 'L26 历史', '',
    '## Verification', 'L29 历史', '',
    '## Deferred', 'L32 历史', '',
    '## Related', 'L35 历史', '',
    '## 实施记录（Stage 0）', 'L38 记录性质（历史）', '',
    '## 残余风险', 'L41 现在时', '',
  ].join('\n')
  const keep = presentTenseLines(doc)
  const kept = [...keep].sort((a, b) => a - b)
  // 纳入：头部四行、Problem 正文、Decision 正文、围栏伪装标题之后的正文、Consequences 正文、残余风险正文
  // （标题行与围栏行本身不入集合——scanDocument 对标题行不产 token，围栏行由它自己处理）
  assert.deepEqual(kept, [1, 2, 3, 4, 6, 7, 9, 13, 14, 15, 17, 18, 41, 42])
  // 排除：五个闭集历史节 + 带日期节 + 记录性质节，逐一不在集合里
  for (const ln of [11, 20, 23, 26, 29, 32, 35, 38]) assert.equal(keep.has(ln), false, `第 ${ln} 行属历史证据节，不该进现在时段`)
  // 边界：围栏内的 "## Verification"（第 11 行）不翻转历史态——否则围栏后正文被整段误排除
  assert.equal(keep.has(13), true)
  assert.equal(keep.has(17), true)
})

test('EXP-004 doc-surface：行首内联 ```foo``` 不得把后续整篇当作围栏，且 ~~~ 围栏正确遮罩', () => {
  const inlineDoc = '```checks/a.mjs``` inline\n\n`checks/dead.mjs`\n'
  const tokens = scanDocument(inlineDoc).filter(t => t.kind === 'path').map(t => t.path)
  assert.ok(tokens.includes('checks/dead.mjs'), '行首内联三反引号不得锁死后续路径扫描')

  const tildeDoc = [
    '# Agent Note: t', '', 'Status: implemented', '',
    '## Decision', '', '~~~', '## Testing', '~~~', '', '`checks/dead.mjs`',
  ].join('\n')
  const keep = presentTenseLines(tildeDoc)
  assert.equal(keep.has(11), true, '~~~ 围栏内的 ## Testing 不得把后续正文切入历史态')
  const tildeShell = scanDocument('~~~\nchecks/dead.mjs\n~~~\n').filter(t => t.kind === 'path')
  assert.equal(tildeShell[0]?.form, 'fence-path', '~~~ 无语言围栏里的裸路径须按 fence-path 处理')
  const tildeJson = scanDocument('~~~json\nchecks/dead.mjs\n~~~\n').filter(t => t.kind === 'path')
  assert.deepEqual(tildeJson, [], '~~~json 非 shell 围栏里的路径须被遮罩，不得被当散文路径')
})
